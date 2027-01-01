"""Runtime identity checks shared by ordinary recovery and managed-attempt fencing."""

from __future__ import annotations

import sys
import time
from pathlib import Path
from typing import Any, Mapping

from cli_agent_orchestrator.clients.tmux import PaneTargetError, tmux_client
from cli_agent_orchestrator.services.terminal_service import SHELL_COMMANDS


def _proc_stat_identity(path: Path) -> tuple[str, int, int, int]:
    text = path.read_text(encoding="utf-8")
    suffix = text[text.rfind(")") + 2 :].split()
    return suffix[0], int(suffix[2]), int(suffix[3]), int(suffix[19])


def _runtime_process_tree_absent(
    metadata: Mapping[str, Any], *, proc_root: Path = Path("/proc")
) -> tuple[bool, str | None]:
    """Prove the persisted pane process group/session has no live writer."""
    pane_pid = metadata.get("runtime_pane_pid")
    start_ticks = metadata.get("runtime_process_start_ticks")
    process_group_id = metadata.get("runtime_process_group_id")
    process_session_id = metadata.get("runtime_process_session_id")
    if sys.platform == "win32":
        import psutil

        # Every host and its descendants belong to one kill-on-close Job.
        # The desktop session ID is shared by unrelated apps and is not a
        # process group. Validate the private host's lifetime instead.
        if not (
            isinstance(pane_pid, int)
            and pane_pid > 1
            and process_group_id == pane_pid
            and isinstance(start_ticks, int)
            and start_ticks > 0
            and isinstance(process_session_id, int)
            and process_session_id >= 0
        ):
            return False, "RECOVERY_RUNTIME_AUTHORITY_AMBIGUOUS"
        try:
            observed = int(psutil.Process(pane_pid).create_time() * 1_000_000)
        except psutil.NoSuchProcess:
            return True, None
        except psutil.Error:
            return False, "RECOVERY_RUNTIME_INVENTORY_UNAVAILABLE"
        if observed == start_ticks:
            return False, "RECOVERY_RUNTIME_PROCESS_TREE_ACTIVE"
        return True, None
    if not all(
        isinstance(value, int) and value > 1
        for value in (pane_pid, start_ticks, process_group_id, process_session_id)
    ):
        return False, "RECOVERY_RUNTIME_AUTHORITY_AMBIGUOUS"
    try:
        state, _group, _session, observed_ticks = _proc_stat_identity(
            proc_root / str(pane_pid) / "stat"
        )
    except FileNotFoundError:
        pass
    except (OSError, ValueError, IndexError):
        return False, "RECOVERY_RUNTIME_INVENTORY_UNAVAILABLE"
    else:
        if observed_ticks == start_ticks and state != "Z":
            return False, "RECOVERY_RUNTIME_PROCESS_TREE_ACTIVE"
    try:
        processes = list(proc_root.iterdir())
    except OSError:
        return False, "RECOVERY_RUNTIME_INVENTORY_UNAVAILABLE"
    for process in processes:
        if not process.name.isdigit():
            continue
        try:
            state, group_id, session_id, _ticks = _proc_stat_identity(process / "stat")
        except FileNotFoundError:
            continue
        except (OSError, ValueError, IndexError):
            return False, "RECOVERY_RUNTIME_INVENTORY_UNAVAILABLE"
        if state != "Z" and (group_id == process_group_id or session_id == process_session_id):
            return False, "RECOVERY_RUNTIME_PROCESS_TREE_ACTIVE"
    return True, None


def _retire_recovery_runtime(
    metadata: Mapping[str, Any], *, proc_root: Path = Path("/proc")
) -> tuple[bool, str | None]:
    """Permanently remove the exact idle old pane before writer-lease fencing."""
    session_name = str(metadata.get("tmux_session") or "")
    window_name = str(metadata.get("tmux_window") or "")
    exists = tmux_client.window_exists(session_name, window_name)
    if exists is False:
        return _runtime_process_tree_absent(metadata, proc_root=proc_root)
    if exists is None:
        return False, "RECOVERY_RUNTIME_INVENTORY_UNAVAILABLE"
    try:
        target = tmux_client.exact_runtime_target(session_name, window_name)
    except PaneTargetError as exc:
        if exc.reason_code in {
            "EXIT_SESSION_MISSING",
            "EXIT_WINDOW_MISSING",
            "EXIT_PANE_MISSING",
            "EXIT_PANE_DEAD",
        }:
            return _runtime_process_tree_absent(metadata, proc_root=proc_root)
        return False, "RECOVERY_RUNTIME_AUTHORITY_AMBIGUOUS"
    except Exception:
        return False, "RECOVERY_RUNTIME_INVENTORY_UNAVAILABLE"
    durable = (
        metadata.get("id"),
        metadata.get("runtime_pane_id"),
        metadata.get("runtime_pane_pid"),
        metadata.get("runtime_generation"),
        metadata.get("runtime_process_start_ticks"),
        metadata.get("runtime_process_group_id"),
        metadata.get("runtime_process_session_id"),
    )
    observed = (
        target.terminal_id,
        target.pane_id,
        target.pane_pid,
        target.runtime_generation,
        target.process_start_ticks,
        target.process_group_id,
        target.process_session_id,
    )
    origin = metadata.get("runtime_generation_origin")
    if (
        any(value in (None, "") for value in durable)
        or durable != observed
        or origin not in {"launch", "reconciled"}
        or ((origin == "launch") != bool(target.generation_inherited))
    ):
        return False, "RECOVERY_RUNTIME_AUTHORITY_AMBIGUOUS"
    if target.current_command not in SHELL_COMMANDS and target.current_command != "":
        return False, "RECOVERY_HEALTHY_RUNTIME_ACTIVE"
    if not tmux_client.retire_runtime_pane(target):
        return False, "RECOVERY_RUNTIME_RETIREMENT_FAILED"
    for _attempt in range(20):
        absent, reason = _runtime_process_tree_absent(metadata, proc_root=proc_root)
        if absent:
            return True, None
        if reason != "RECOVERY_RUNTIME_PROCESS_TREE_ACTIVE":
            return False, reason
        time.sleep(0.05)
    return False, "RECOVERY_RUNTIME_PROCESS_TREE_ACTIVE"

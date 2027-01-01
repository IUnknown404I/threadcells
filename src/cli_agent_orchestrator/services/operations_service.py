"""Deterministic operational capacity, resource health, and heavy execution."""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from contextlib import contextmanager
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Callable, Iterator, Mapping, Sequence, cast

from cli_agent_orchestrator.utils.platform_locks import lock_exclusive, open_lock, unlock

if sys.platform == "win32":
    import psutil

    from cli_agent_orchestrator.constants import CAO_HOME_DIR

    SYSTEM_CONFIG = CAO_HOME_DIR / "cao-operations.json"
else:
    SYSTEM_CONFIG = Path("/etc/agent-control/cao-operations.json")

PACKAGE_CONFIG = Path(__file__).parents[1] / "config" / "cao-operations.json"
_ROOT_DISK_PRESSURE_REASON = "ROOT_DISK_PRESSURE"
_DISK_CRITICAL_REASON = "DISK_CRITICAL"
_ROOT_FREE_BELOW_GREEN_REASON = "root_free_below_green"
_DISK_RESOURCE_HEALTH_REASONS = frozenset(
    {
        _ROOT_DISK_PRESSURE_REASON,
        _DISK_CRITICAL_REASON,
        _ROOT_FREE_BELOW_GREEN_REASON,
    }
)
_workflow_execution_fence_local = threading.local()


class AdmissionDenied(RuntimeError):
    """A deterministic capacity or health gate rejected new work."""

    def __init__(self, reason_code: str, status: Mapping[str, Any]):
        self.reason_code = reason_code
        self.status = dict(status)
        super().__init__(f"{reason_code}: operational admission denied")


def _canonical_capacity_config(config: Mapping[str, Any]) -> dict[str, Any]:
    cfg = dict(config)
    cfg.setdefault("max_resident_supervisors", 5)
    if "max_provider_executions" not in cfg and "max_total_provider_contexts" in cfg:
        cfg["max_provider_executions"] = cfg["max_total_provider_contexts"]
    if "max_work_contexts" not in cfg and "max_active_work_contexts" in cfg:
        cfg["max_work_contexts"] = cfg["max_active_work_contexts"]
    return cfg


def _load_legacy_operations_config(path: Path | None = None) -> dict[str, Any]:
    """Load the deployment policy used to seed canonical capacity exactly once."""
    selected = path
    if selected is None:
        override = os.environ.get("CAO_OPERATIONS_CONFIG")
        selected = Path(override) if override else SYSTEM_CONFIG
        if not selected.is_file():
            selected = PACKAGE_CONFIG
    data = cast(dict[str, Any], json.loads(PACKAGE_CONFIG.read_text(encoding="utf-8")))
    if selected != PACKAGE_CONFIG:
        override_data = _canonical_capacity_config(
            cast(dict[str, Any], json.loads(selected.read_text(encoding="utf-8")))
        )
        data.update(override_data)
    # Desktop state and admission locks always belong to this installation.
    if sys.platform == "win32":
        data.update(root=str(CAO_HOME_DIR), lock_dir=str(CAO_HOME_DIR / "runtime" / "locks"))
    # Rolling-upgrade aliases are input compatibility only. Every projection
    # and new deployment uses the execution/residency terminology below.
    data = _canonical_capacity_config(data)
    # Persisted disk policy takes precedence over these legacy defaults.
    # Ignore legacy 80/85 files during rolling upgrade and project 70/85/92.
    data.update(
        root_used_yellow_percent=70,
        root_used_red_percent=85,
        root_used_critical_percent=92,
    )
    integer_keys = (
        "max_resident_supervisors",
        "max_provider_executions",
        "max_work_contexts",
        "max_heavy_execution_slots",
        "memory_green_mib",
        "memory_red_mib",
        "root_used_yellow_percent",
        "root_used_red_percent",
        "root_used_critical_percent",
        "root_free_green_gib",
        "log_compress_after_minutes",
        "retention_minutes",
        "pressure_recovery_timeout_seconds",
        "subprocess_timeout_seconds",
        "context_launch_lock_timeout_seconds",
        "heavy_slot_wait_timeout_seconds",
        "full_cleanup_helper_timeout_seconds",
    )
    if any(not isinstance(data.get(key), int) or data[key] < 1 for key in integer_keys):
        raise ValueError("operations config contains an invalid positive integer")
    if data["memory_red_mib"] >= data["memory_green_mib"]:
        raise ValueError("memory_red_mib must be lower than memory_green_mib")
    if data["root_used_yellow_percent"] >= data["root_used_red_percent"]:
        raise ValueError("root disk yellow threshold must be lower than red")
    if data["root_used_red_percent"] >= data["root_used_critical_percent"]:
        raise ValueError("root disk critical threshold must be higher than red")
    return data


def load_operations_config(path: Path | None = None) -> dict[str, Any]:
    """Load non-capacity policy plus dynamically persisted canonical limits."""
    data = _load_legacy_operations_config(path)
    from cli_agent_orchestrator.clients.database import ensure_capacity_settings

    persisted = ensure_capacity_settings(data)
    if "disk_policy" in persisted:
        data["disk_policy"] = persisted["disk_policy"]
    for key in (
        "max_resident_supervisors",
        "max_provider_executions",
        "max_work_contexts",
        "max_heavy_execution_slots",
    ):
        data[key] = persisted[key]
    return data


def _parse_meminfo(text: str) -> dict[str, int]:
    values: dict[str, int] = {}
    for line in text.splitlines():
        match = re.fullmatch(r"([A-Za-z_()]+):\s+(\d+)\s+kB", line.strip())
        if match:
            values[match.group(1)] = int(match.group(2)) * 1024
    return values


def _parse_pressure(text: str) -> dict[str, float]:
    result: dict[str, float] = {}
    for line in text.splitlines():
        parts = line.split()
        if not parts:
            continue
        prefix = parts[0]
        for item in parts[1:]:
            if item.startswith("avg10="):
                result[f"{prefix}_avg10"] = float(item.split("=", 1)[1])
    return result


def _parse_loadavg(text: str) -> float:
    """Read the explicit one-minute Linux load average from /proc/loadavg."""
    first_field = text.split(maxsplit=1)[0] if text.strip() else "0"
    return float(first_field)


def _available_cpu_count() -> int:
    """Return CPUs available to this process, respecting Linux affinity when present."""
    if sys.platform == "win32":
        try:
            return len(psutil.Process().cpu_affinity()) or 1
        except (psutil.Error, OSError):
            return os.cpu_count() or 1
    if hasattr(os, "sched_getaffinity"):
        return len(os.sched_getaffinity(0))
    return os.cpu_count() or 1


def _context_is_active(terminal: Mapping[str, Any]) -> bool | None:
    session = str(terminal["tmux_session"])
    window = str(terminal["tmux_window"])
    if sys.platform == "win32":
        from cli_agent_orchestrator.clients.tmux import tmux_client

        if tmux_client.window_exists(session, window):
            command = tmux_client.get_pane_current_command(session, window)
            if not command:
                return None
            return command != "threadcells-idle"
        # The standalone CLI has no access to the server's in-memory panes.
        # PID alone is not evidence that a process still owns its context.
        pid = terminal.get("runtime_pane_pid")
        ticks = terminal.get("runtime_process_start_ticks")
        if not isinstance(pid, int) or pid <= 1 or not isinstance(ticks, int) or ticks <= 0:
            return None
        try:
            return int(psutil.Process(pid).create_time() * 1_000_000) == ticks
        except psutil.NoSuchProcess:
            return False
        except (psutil.Error, OSError, ValueError, OverflowError):
            return None
    completed = subprocess.run(
        [
            "tmux",
            "list-panes",
            "-t",
            f"{session}:{window}",
            "-F",
            "#{pane_dead} #{pane_current_command}",
        ],
        capture_output=True,
        text=True,
        check=False,
        timeout=10,
    )
    return completed.returncode == 0 and any(
        len(parts := line.split(maxsplit=1)) == 2
        and parts[0] == "0"
        and parts[1].strip() not in {"bash", "sh", "dash", "zsh", "fish"}
        for line in completed.stdout.splitlines()
    )


def _active_contexts() -> list[dict[str, str]] | None:
    """Inventory live resident/work contexts, not post-exit login shells.

    A provider may leave its tmux window at a shell after it has exited.  That
    shell is neither an agent context nor a writer owner, and counting it here
    would permanently consume admission capacity until an operator intervenes.
    """
    try:
        from cli_agent_orchestrator.clients.database import list_all_terminals
    except Exception:
        return None
    active: list[dict[str, str]] = []
    try:
        terminals = list_all_terminals()
    except Exception:
        return None
    for terminal in terminals:
        if terminal.get("runtime_lifecycle") in {
            "exited",
            "recovery_fenced",
            "recovery_required",
        }:
            continue
        live_agent = _context_is_active(terminal)
        if live_agent is None:
            return None
        if live_agent:
            role = terminal.get("context_role")
            active.append(
                {
                    "id": str(terminal["id"]),
                    # Unknown legacy roles consume work capacity fail-closed.
                    "context_role": "supervisor" if role == "supervisor" else "work",
                    "project_id": str(terminal["project_id"]) if terminal.get("project_id") else "",
                }
            )
    return active


def _active_context_ids() -> list[str]:
    """Compatibility projection for callers that only need provider IDs."""
    return [context["id"] for context in (_active_contexts() or [])]


def _heavy_utilization(config: Mapping[str, Any]) -> tuple[int, int]:
    limit = int(config["max_heavy_execution_slots"])
    lock_dir = Path(str(config["lock_dir"]))
    lock_dir.mkdir(parents=True, exist_ok=True)
    slots = set(range(limit))
    for path in lock_dir.glob("heavy-*.lock"):
        match = re.fullmatch(r"heavy-(\d+)\.lock", path.name)
        if match:
            slot = int(match.group(1))
            if 0 <= slot < 50:
                slots.add(slot)
    active = 0
    for slot in sorted(slots):
        with open_lock(lock_dir / f"heavy-{slot}.lock") as handle:
            try:
                lock_exclusive(handle)
            except BlockingIOError:
                active += 1
            else:
                unlock(handle)
    return active, limit


def _runtime_disk_usage(config: Mapping[str, Any]) -> shutil._ntuple_diskusage:
    if sys.platform != "win32":
        return shutil.disk_usage("/")
    else:
        root = Path(str(config.get("root") or CAO_HOME_DIR)).absolute()
        while not root.exists() and root.parent != root:
            root = root.parent
        return shutil.disk_usage(root)


def _root_disk_status(
    config: Mapping[str, Any],
    *,
    disk_usage: shutil._ntuple_diskusage | None = None,
) -> dict[str, Any]:
    """Return the canonical rounded root-disk health projection."""
    disk = disk_usage or _runtime_disk_usage(config)
    used_percent = round((disk.used * 100 / disk.total) if disk.total else 100.0, 1)
    from cli_agent_orchestrator.models.disk_policy import DiskPolicy

    policy = DiskPolicy.model_validate(
        config.get("disk_policy")
        or {
            "mode": "used_percent",
            "warning": config.get("root_used_yellow_percent", 70),
            "danger": config.get("root_used_red_percent", 85),
            "critical": config.get("root_used_critical_percent", 92),
        }
    )
    state = policy.state(used_percent, disk.free) if disk.total else "CRITICAL"
    if (
        state == "GREEN"
        and policy.mode == "used_percent"
        and disk.free < int(config.get("root_free_green_gib", 10)) * 1024**3
    ):
        state = "YELLOW"
    return {
        "state": state,
        "used_percent": used_percent,
        "free_bytes": disk.free,
        "total_bytes": disk.total,
        "free_gib": round(disk.free / (1024**3), 2),
    }


def get_resource_status(
    config: Mapping[str, Any] | None = None,
    *,
    meminfo_text: str | None = None,
    pressure_text: str | None = None,
    loadavg_text: str | None = None,
    cpu_count: int | None = None,
    disk_usage: shutil._ntuple_diskusage | None = None,
    active_context_ids: Sequence[str] | None = None,
    active_contexts: Sequence[Mapping[str, str]] | None = None,
    provider_execution_ids: Sequence[str] | None = None,
    heavy_utilization: tuple[int, int] | None = None,
) -> dict[str, Any]:
    """Return the single machine-readable operational truth projection."""
    from cli_agent_orchestrator.models.disk_policy import DEFAULT_DISK_POLICY

    cfg = _canonical_capacity_config(config or load_operations_config())
    if sys.platform == "win32" and meminfo_text is None:
        swap = psutil.swap_memory()
        memory = {
            "MemAvailable": int(psutil.virtual_memory().available),
            "SwapTotal": int(swap.total),
            "SwapFree": int(swap.free),
        }
    else:
        if meminfo_text is None:
            meminfo_text = Path("/proc/meminfo").read_text(encoding="utf-8")
        memory = _parse_meminfo(meminfo_text)
    if pressure_text is None and sys.platform != "win32":
        pressure_path = Path("/proc/pressure/memory")
        pressure_text = pressure_path.read_text(encoding="utf-8") if pressure_path.exists() else ""
    pressure = _parse_pressure(pressure_text or "")
    if loadavg_text is None and sys.platform == "win32":
        one_minute_load = float(psutil.getloadavg()[0])
    else:
        if loadavg_text is None:
            loadavg_text = Path("/proc/loadavg").read_text(encoding="utf-8")
        one_minute_load = _parse_loadavg(loadavg_text)
    available_cpus = cpu_count if cpu_count is not None else _available_cpu_count()
    disk = disk_usage or _runtime_disk_usage(cfg)
    mem_available_mib = memory.get("MemAvailable", 0) // (1024 * 1024)
    root_disk = _root_disk_status(cfg, disk_usage=disk)
    root_used_percent = float(root_disk["used_percent"])
    root_free_gib = float(root_disk["free_gib"])
    full_avg10 = pressure.get("full_avg10", 0.0)
    some_avg10 = pressure.get("some_avg10", 0.0)

    red_reasons: list[str] = []
    yellow_reasons: list[str] = []
    if mem_available_mib < int(cfg["memory_red_mib"]):
        red_reasons.append("memory_below_red")
    elif mem_available_mib < int(cfg["memory_green_mib"]):
        yellow_reasons.append("memory_below_green")
    if root_disk["state"] == "CRITICAL":
        red_reasons.extend((_ROOT_DISK_PRESSURE_REASON, _DISK_CRITICAL_REASON))
    elif root_disk["state"] == "RED":
        red_reasons.append(_ROOT_DISK_PRESSURE_REASON)
    elif root_disk["state"] == "YELLOW":
        yellow_reasons.append(_ROOT_DISK_PRESSURE_REASON)
    if (cfg.get("disk_policy") or {}).get("mode") != "free_gib" and disk.free < int(
        cfg["root_free_green_gib"]
    ) * 1024**3:
        yellow_reasons.append(_ROOT_FREE_BELOW_GREEN_REASON)
    if full_avg10 >= float(cfg["memory_pressure_full_red_avg10"]):
        red_reasons.append("critical_memory_pressure")
    elif some_avg10 >= float(cfg["memory_pressure_some_yellow_avg10"]):
        yellow_reasons.append("sustained_memory_pressure")
    state = "RED" if red_reasons else "YELLOW" if yellow_reasons else "GREEN"

    if active_contexts is not None:
        contexts = [dict(context) for context in active_contexts]
        context_inventory_certain = True
    elif active_context_ids is not None:
        # Legacy test/probe callers provide no role authority and therefore
        # consume work slots conservatively.
        contexts = [
            {"id": item, "context_role": "work", "project_id": ""} for item in active_context_ids
        ]
        context_inventory_certain = True
    else:
        observed_contexts = _active_contexts()
        context_inventory_certain = observed_contexts is not None
        contexts = observed_contexts or []
    active_heavy, heavy_limit = heavy_utilization or _heavy_utilization(cfg)
    if provider_execution_ids is None:
        try:
            from cli_agent_orchestrator.clients.database import list_provider_execution_leases

            provider_execution_ids = [
                str(lease["terminal_id"]) for lease in list_provider_execution_leases()
            ]
            execution_inventory_certain = True
        except Exception:
            provider_execution_ids = []
            execution_inventory_certain = False
    else:
        execution_inventory_certain = True
    resident_limit = int(cfg["max_resident_supervisors"])
    provider_limit = int(cfg["max_provider_executions"])
    work_limit = int(cfg["max_work_contexts"])
    active_resident = sum(context.get("context_role") == "supervisor" for context in contexts)
    active_work = sum(context.get("context_role") != "supervisor" for context in contexts)
    active_provider = len(provider_execution_ids)
    status_path = Path(str(cfg["root"])) / "state" / "cao" / "housekeeping-status.json"
    housekeeping = None
    if status_path.is_file():
        try:
            housekeeping = json.loads(status_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            housekeeping = {"ok": False, "error": "status_unreadable"}
    return {
        "resource_state": state,
        "reasons": red_reasons + yellow_reasons,
        "resident_supervisors": {
            "active": active_resident,
            "limit": resident_limit,
            "draining": active_resident > resident_limit,
            "available": (
                max(0, resident_limit - active_resident) if context_inventory_certain else 0
            ),
            "certain": context_inventory_certain,
        },
        "provider_executions": {
            "active": active_provider,
            "limit": provider_limit,
            "draining": active_provider > provider_limit,
            "available": (
                max(0, provider_limit - active_provider) if execution_inventory_certain else 0
            ),
            "certain": execution_inventory_certain,
        },
        # Compatibility alias: this now intentionally carries provider-turn
        # execution semantics, never live-process/context semantics.
        "provider_contexts": {
            "active": active_provider,
            "limit": provider_limit,
            "draining": active_provider > provider_limit,
            "available": (
                max(0, provider_limit - active_provider) if execution_inventory_certain else 0
            ),
            "certain": execution_inventory_certain,
        },
        "work_contexts": {
            "active": active_work,
            "limit": work_limit,
            "draining": active_work > work_limit,
            "available": max(0, work_limit - active_work) if context_inventory_certain else 0,
            "certain": context_inventory_certain,
        },
        "heavy_executions": {
            "active": active_heavy,
            "limit": heavy_limit,
            "draining": active_heavy > heavy_limit,
            "available": max(0, heavy_limit - active_heavy),
            "waiting": None,
        },
        "memory": {
            "available_mib": mem_available_mib,
            "swap_total_mib": memory.get("SwapTotal", 0) // (1024 * 1024),
            "swap_free_mib": memory.get("SwapFree", 0) // (1024 * 1024),
        },
        "disk_policy": cfg.get("disk_policy") or DEFAULT_DISK_POLICY.model_dump(),
        "root_disk": {
            "state": root_disk["state"],
            "used_percent": root_used_percent,
            "free_gib": root_free_gib,
        },
        "memory_pressure": {
            "some_avg10": some_avg10,
            "full_avg10": full_avg10,
            "supported": bool(pressure),
        },
        "cpu_load": {"one_minute": one_minute_load, "cpu_count": available_cpus},
        "housekeeping": housekeeping,
        "capacity_settings": {
            "schema_version": 1,
            "configured": {
                "resident_supervisors": resident_limit,
                "provider_executions": provider_limit,
                "work_contexts": work_limit,
                "heavy_executions": heavy_limit,
            },
            "recommended": {
                "resident_supervisors": 5,
                "provider_executions": 3,
                "work_contexts": 2,
                "heavy_executions": 1,
            },
        },
    }


def _attempt_pressure_recovery(config: Mapping[str, Any]) -> None:
    """Run one recovery attempt without allowing it to pin an admission fence."""
    if sys.platform == "win32":
        # Host cleanup requires Linux process, mount and ownership evidence.
        # Keep the mandatory resource recheck and reject if still under pressure.
        return
    temporary: Path | None = None
    try:
        lock_dir = Path(str(config["lock_dir"]))
        lock_dir.mkdir(parents=True, exist_ok=True)
        fd, name = tempfile.mkstemp(prefix="pressure-recovery-", suffix=".json", dir=lock_dir)
        temporary = Path(name)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(dict(config), handle)
        environment = dict(os.environ)
        environment["CAO_OPERATIONS_CONFIG"] = str(temporary)
        subprocess.run(
            [
                sys.executable,
                "-c",
                "from cli_agent_orchestrator.services.housekeeping_service import run_pressure_recovery; run_pressure_recovery()",
            ],
            check=False,
            capture_output=True,
            text=True,
            timeout=float(config["pressure_recovery_timeout_seconds"]),
            env=environment,
        )
    except Exception:
        # Admission remains fail-closed on the mandatory recheck.
        return
    finally:
        if temporary is not None:
            try:
                temporary.unlink()
            except FileNotFoundError:
                pass


def require_resource_admission(
    config: Mapping[str, Any] | None = None,
    *,
    include_provider_capacity: bool = False,
    include_work_capacity: bool = False,
    include_context_capacity: bool | None = None,
    status_probe: Callable[[], dict[str, Any]] | None = None,
    attempt_pressure_recovery: bool = True,
) -> dict[str, Any]:
    """Recover once from RED, recheck, then enforce health and optional capacity."""
    cfg = _canonical_capacity_config(config or load_operations_config())
    from cli_agent_orchestrator.services.full_cleanup_operation_service import (
        require_no_active_full_cleanup_operation,
    )

    try:
        require_no_active_full_cleanup_operation()
    except RuntimeError as exc:
        if str(exc) == "FULL_CLEANUP_OPERATION_ACTIVE":
            raise AdmissionDenied("FULL_CLEANUP_OPERATION_ACTIVE", {}) from exc
        raise
    probe = status_probe or (lambda: get_resource_status(cfg))
    status = probe()
    if status["resource_state"] == "RED" and attempt_pressure_recovery:
        _attempt_pressure_recovery(cfg)
        status = probe()
    if status["resource_state"] == "RED":
        raise AdmissionDenied("RESOURCE_HEALTH_REJECTED", status)
    if include_context_capacity is not None:
        include_provider_capacity = include_provider_capacity or include_context_capacity
    provider_capacity = status.get("provider_executions", status.get("provider_contexts", {}))
    if include_provider_capacity and not provider_capacity.get("certain", True):
        raise AdmissionDenied("CONTEXT_INVENTORY_UNAVAILABLE", status)
    if include_work_capacity and not status["work_contexts"].get("certain", True):
        raise AdmissionDenied("CONTEXT_INVENTORY_UNAVAILABLE", status)
    if include_provider_capacity and provider_capacity.get("available", 0) < 1:
        raise AdmissionDenied("PROVIDER_EXECUTION_CAPACITY_EXHAUSTED", status)
    if include_work_capacity and status["work_contexts"]["available"] < 1:
        raise AdmissionDenied("WORK_CONTEXT_CAPACITY_EXHAUSTED", status)
    return status


def _lock_with_timeout(handle: Any, timeout_seconds: float) -> None:
    deadline = time.monotonic() + timeout_seconds
    while True:
        try:
            lock_exclusive(handle)
            return
        except BlockingIOError:
            if time.monotonic() >= deadline:
                raise AdmissionDenied("ADMISSION_FENCE_TIMEOUT", {})
            time.sleep(min(0.05, max(0.0, deadline - time.monotonic())))


@contextmanager
def context_lifecycle_fence(
    config: Mapping[str, Any] | None = None,
    *,
    nonblocking: bool = False,
) -> Iterator[bool]:
    """Serialize authorities which can acquire or retire a worktree.

    ``False`` is yielded only for a requested non-blocking acquisition.  This
    is the same canonical fence used by context launch; it is intentionally
    narrower than capacity admission so registry maintenance remains possible
    while the host is under disk pressure.
    """
    cfg = _canonical_capacity_config(config or load_operations_config())
    lock_dir = Path(str(cfg["lock_dir"]))
    lock_dir.mkdir(parents=True, exist_ok=True)
    with open_lock(lock_dir / "context-launch.lock") as handle:
        if nonblocking:
            try:
                lock_exclusive(handle)
            except BlockingIOError:
                yield False
                return
        else:
            _lock_with_timeout(handle, float(cfg["context_launch_lock_timeout_seconds"]))
        yield True


@contextmanager
def workflow_execution_admission_fence(
    config: Mapping[str, Any] | None = None,
    *,
    nonblocking: bool = False,
) -> Iterator[bool]:
    """Serialize every durable transition which can make an agent execute.

    Full Cleanup owns this fence from its final idle check through the last
    destructive mutation.  Workflow input creation, queued-turn activation,
    Inbox delivery, and provider reconnect acquisition use the same boundary,
    so either their durable non-idle state wins first or cleanup does.  The
    small thread-local depth makes service-layer composition re-entrant while
    retaining process-wide ``flock`` exclusion.
    """
    depth = int(getattr(_workflow_execution_fence_local, "depth", 0))
    if depth:
        _workflow_execution_fence_local.depth = depth + 1
        try:
            yield True
        finally:
            _workflow_execution_fence_local.depth = depth
        return

    cfg = _canonical_capacity_config(config or load_operations_config())
    lock_dir = Path(str(cfg["lock_dir"]))
    lock_dir.mkdir(parents=True, exist_ok=True)
    with open_lock(lock_dir / "workflow-execution-admission.lock") as handle:
        if nonblocking:
            try:
                lock_exclusive(handle)
            except BlockingIOError:
                yield False
                return
        else:
            _lock_with_timeout(handle, float(cfg["context_launch_lock_timeout_seconds"]))
        # The filesystem lock covers the ordinary request lifetime. A root
        # helper may legitimately outlive an API restart, so its durable row
        # is the cross-process continuation fence.
        from cli_agent_orchestrator.services.full_cleanup_operation_service import (
            require_no_active_full_cleanup_operation,
        )

        try:
            require_no_active_full_cleanup_operation()
        except RuntimeError as exc:
            if str(exc) != "FULL_CLEANUP_OPERATION_ACTIVE":
                raise
            if nonblocking:
                yield False
                return
            raise AdmissionDenied("FULL_CLEANUP_OPERATION_ACTIVE", {}) from exc
        _workflow_execution_fence_local.depth = 1
        try:
            yield True
        finally:
            _workflow_execution_fence_local.depth = 0


@contextmanager
def context_launch_admission(
    config: Mapping[str, Any] | None = None,
    *,
    canonical_worktree: str | None = None,
    write_enabled: bool = False,
    context_role: str = "work",
    project_id: str | None = None,
    active_worktree_lanes_probe: Callable[[], Sequence[tuple[str, bool]] | None] | None = None,
) -> Iterator[dict[str, Any]]:
    """Atomically admit host capacity before terminal construction.

    Writer exclusivity is deliberately not decided from a read-then-act
    terminal inventory here.  Terminal metadata creation acquires the durable
    database uniqueness lease in the same transaction before provider start.
    """
    cfg = _canonical_capacity_config(config or load_operations_config())
    lock_dir = Path(str(cfg["lock_dir"]))
    lock_dir.mkdir(parents=True, exist_ok=True)
    with open_lock(lock_dir / "context-launch.lock") as handle:
        _lock_with_timeout(handle, float(cfg["context_launch_lock_timeout_seconds"]))
        if config is None:
            cfg = _canonical_capacity_config(load_operations_config())
        status = require_resource_admission(cfg, include_work_capacity=context_role == "work")
        if context_role == "supervisor":
            residents = status["resident_supervisors"]
            if not residents.get("certain", True):
                raise AdmissionDenied("CONTEXT_INVENTORY_UNAVAILABLE", status)
            if residents["available"] < 1:
                raise AdmissionDenied("RESIDENT_SUPERVISOR_CAPACITY_EXHAUSTED", status)
        yield status


def acquire_provider_execution_slot(
    terminal_id: str,
    workflow_turn_id: int,
    config: Mapping[str, Any] | None = None,
) -> None:
    """Acquire provider-turn authority immediately before physical transport."""
    cfg = _canonical_capacity_config(config or load_operations_config())
    from cli_agent_orchestrator.clients.database import (
        acquire_provider_execution_decision,
        is_owner_gate_resume_turn,
    )

    # An explicit owner decision for an already-resident workflow is the
    # recovery channel for disk pressure itself.  It consumes no new Work
    # context and remains subject to the provider limit.  Only disk-derived
    # RED is bypassed; memory, PSI, unknown health, and mixed RED fail closed.
    status = (
        _recovery_safe_resource_status(cfg)
        if is_owner_gate_resume_turn(terminal_id, workflow_turn_id)
        else require_resource_admission(cfg)
    )

    lock_dir = Path(str(cfg["lock_dir"]))
    lock_dir.mkdir(parents=True, exist_ok=True)
    with open_lock(lock_dir / "provider-execution-admission.lock") as handle:
        _lock_with_timeout(handle, float(cfg["context_launch_lock_timeout_seconds"]))
        from cli_agent_orchestrator.services.full_cleanup_operation_service import (
            require_no_active_full_cleanup_operation,
        )

        try:
            require_no_active_full_cleanup_operation()
        except RuntimeError as exc:
            if str(exc) == "FULL_CLEANUP_OPERATION_ACTIVE":
                raise AdmissionDenied("FULL_CLEANUP_OPERATION_ACTIVE", status) from exc
            raise
        if config is None:
            from cli_agent_orchestrator.clients.database import ensure_capacity_settings

            ensure_capacity_settings(cfg)

        decision = acquire_provider_execution_decision(
            terminal_id,
            workflow_turn_id,
            int(cfg["max_provider_executions"]) if config is not None else None,
        )
    status["provider_executions"] = {
        key: decision[key] for key in ("active", "limit", "draining", "available", "certain")
    }
    if not decision["acquired"]:
        raise AdmissionDenied(str(decision["reason_code"]), status)


def set_capacity_settings(values: Mapping[str, Any], *, actor: str) -> dict[str, Any]:
    """Serialize policy changes with context and heavy admission boundaries."""
    cfg = load_operations_config()
    lock_dir = Path(str(cfg["lock_dir"]))
    lock_dir.mkdir(parents=True, exist_ok=True)
    with (
        open_lock(lock_dir / "context-launch.lock") as context_handle,
        open_lock(lock_dir / "heavy-admission.lock") as heavy_handle,
    ):
        _lock_with_timeout(context_handle, float(cfg["context_launch_lock_timeout_seconds"]))
        _lock_with_timeout(heavy_handle, float(cfg["context_launch_lock_timeout_seconds"]))
        from cli_agent_orchestrator.clients.database import update_capacity_settings

        updated = update_capacity_settings(values, actor=actor)
    return updated


def _recovery_safe_resource_status(config: Mapping[str, Any]) -> dict[str, Any]:
    """Admit only a disk-pressure recovery exception without recursion.

    Housekeeping or an explicit resident owner continuation may be needed
    precisely while the root filesystem is RED.  That exception must not turn
    memory, PSI, unknown, or mixed RED into a global bypass.
    Calling ``require_resource_admission`` here would recursively launch the
    same pressure recovery, so inspect the current projection directly.
    """
    status = get_resource_status(config)
    reasons = status.get("reasons")
    if not isinstance(reasons, list):
        reasons = []
    non_disk_reasons = [reason for reason in reasons if reason not in _DISK_RESOURCE_HEALTH_REASONS]
    if status.get("resource_state") == "RED" and (not reasons or non_disk_reasons):
        raise AdmissionDenied("RESOURCE_HEALTH_REJECTED", status)
    return status


def _recovery_safe_heavy_status(config: Mapping[str, Any]) -> dict[str, Any]:
    """Compatibility name for the recovery-safe Housekeeping admission."""
    return _recovery_safe_resource_status(config)


@contextmanager
def acquire_heavy_slot(
    config: Mapping[str, Any] | None = None,
    *,
    inherit_on_exec: bool = False,
    recovery_safe: bool = False,
) -> Iterator[int]:
    """Acquire one crash-safe flock slot, with an explicit RED-recovery mode."""
    cfg = _canonical_capacity_config(config or load_operations_config())
    lock_dir = Path(str(cfg["lock_dir"]))
    lock_dir.mkdir(parents=True, exist_ok=True)
    acquired: tuple[int, Any] | None = None
    deadline = time.monotonic() + float(cfg["heavy_slot_wait_timeout_seconds"])
    handles: list[Any] = []
    try:
        while acquired is None:
            # Pressure recovery itself needs a recovery-safe heavy slot.  Run
            # the recovering admission probe before taking the serialization
            # lock so the recovery child can acquire that lock and slot.
            if recovery_safe:
                _recovery_safe_heavy_status(cfg)
            else:
                require_resource_admission(cfg)
            with open_lock(lock_dir / "heavy-admission.lock") as admission_handle:
                _lock_with_timeout(
                    admission_handle, float(cfg["context_launch_lock_timeout_seconds"])
                )
                if config is None:
                    cfg = _canonical_capacity_config(load_operations_config())
                if recovery_safe:
                    status = _recovery_safe_heavy_status(cfg)
                    heavy = status.get("heavy_executions", {})
                else:
                    # Revalidate while serialized, but never launch recovery
                    # while holding the lock it must acquire.
                    status = require_resource_admission(cfg, attempt_pressure_recovery=False)
                    heavy = status.get("heavy_executions", {})
                active_heavy, configured_heavy = _heavy_utilization(cfg)
                if not isinstance(heavy.get("active"), int):
                    heavy = {"active": active_heavy, "limit": configured_heavy}
                limit = int(cfg["max_heavy_execution_slots"])
                # Inventory includes active high-numbered slots from the old
                # limit.  While draining, do not reuse a low slot merely
                # because one happens to be free.
                if heavy.get("active", 0) < limit:
                    handles = [open_lock(lock_dir / f"heavy-{slot}.lock") for slot in range(limit)]
                    for slot, handle in enumerate(handles):
                        try:
                            lock_exclusive(handle)
                        except BlockingIOError:
                            continue
                        acquired = (slot, handle)
                        if inherit_on_exec:
                            os.set_inheritable(handle.fileno(), True)
                        break
            if acquired is None:
                for handle in handles:
                    handle.close()
                handles = []
                if time.monotonic() >= deadline:
                    raise AdmissionDenied("HEAVY_SLOT_WAIT_TIMEOUT", {})
                time.sleep(min(0.1, max(0.0, deadline - time.monotonic())))
        yield acquired[0]
    finally:
        if acquired is not None:
            unlock(acquired[1])
        for handle in handles:
            handle.close()


def resource_status_main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="threadcells-resource-status")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    status = get_resource_status()
    if args.json:
        print(json.dumps(status, sort_keys=True, separators=(",", ":")))
    else:
        residents = status["resident_supervisors"]
        providers = status["provider_executions"]
        work = status["work_contexts"]
        heavy = status["heavy_executions"]
        print(f"RESOURCE={status['resource_state']}")
        print(
            f"RESIDENT_SUPERVISORS={residents['active']}/{residents['limit']} "
            f"available={residents['available']}"
        )
        print(
            f"PROVIDER_EXECUTIONS={providers['active']}/{providers['limit']} "
            f"available={providers['available']}"
        )
        print(f"WORK={work['active']}/{work['limit']} available={work['available']}")
        print(f"HEAVY={heavy['active']}/{heavy['limit']} available={heavy['available']}")
        print(f"MEM_AVAILABLE_MIB={status['memory']['available_mib']}")
        print(
            f"ROOT_DISK_USED_PERCENT={status['root_disk']['used_percent']} "
            f"ROOT_FREE_GIB={status['root_disk']['free_gib']}"
        )
        print(
            f"MEMORY_PRESSURE_SOME_AVG10={status['memory_pressure']['some_avg10']} "
            f"FULL_AVG10={status['memory_pressure']['full_avg10']}"
        )
    return 0 if status["resource_state"] != "RED" else 2


def heavy_run_main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="threadcells-heavy-run")
    parser.add_argument(
        "--recovery-safe",
        action="store_true",
        help="count heavy capacity but bypass only the RED health rejection for recovery",
    )
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args(argv)
    command = list(args.command)
    if command[:1] == ["--"]:
        command = command[1:]
    if not command:
        parser.error("a command is required after --")
    try:
        if sys.platform == "win32":
            # exec on Windows launches a new process. The supervising process
            # must retain its own byte-range lock until the command exits.
            with acquire_heavy_slot(recovery_safe=args.recovery_safe):
                return subprocess.run(command, check=False).returncode
        # Keep the flock descriptor inherited while replacing the wrapper.
        # The command therefore owns the slot until its own exit/crash and the
        # kernel releases it without a cleanup callback or surviving wrapper.
        with acquire_heavy_slot(inherit_on_exec=True, recovery_safe=args.recovery_safe):
            os.execvp(command[0], command)
        return 127
    except AdmissionDenied as exc:
        print(f"CAO_HEAVY_DENIED reason={exc.reason_code}", file=sys.stderr)
        return 75
    except OSError as exc:
        print(f"CAO_HEAVY_EXEC_FAILED error={exc}", file=sys.stderr)
        return 127

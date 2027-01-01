"""Conservative, marker-aware CAO housekeeping with a mandatory dry-run mode."""

from __future__ import annotations

import argparse
import gzip
import json
import math
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager, nullcontext
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import TYPE_CHECKING, Any, Callable, Iterable, Mapping, Sequence, cast

from cli_agent_orchestrator.services.operations_service import (
    _root_disk_status,
    load_operations_config,
)
from cli_agent_orchestrator.utils.platform_locks import lock_exclusive, open_lock, unlock

if TYPE_CHECKING:
    from cli_agent_orchestrator.services.housekeeping.models import HousekeepingPlan


@dataclass
class HousekeepingSummary:
    ok: bool = True
    dry_run: bool = False
    mode: str = "frequent"
    disk_before: int = 0
    disk_after: int = 0
    freed_bytes: int = 0
    observed_disk_free_delta: int = 0
    logs_compressed: int = 0
    logs_deleted: int = 0
    attachments_deleted: int = 0
    orphan_processes_closed: int = 0
    ephemeral_resources_removed: int = 0
    browser_revisions_removed: int = 0
    browser_revision_candidates: int = 0
    writer_leases_reconciled: int = 0
    provider_executions_reconciled: int = 0
    retirement_cleanups_reconciled: int = 0
    terminal_runtimes_retired: int = 0
    legacy_authority_reconciled: int = 0
    supervisor_roles_reconciled: int = 0
    cache_pruned: int = 0
    worktrees_retired: int = 0
    reproducible_caches_removed: int = 0
    build_artifacts_removed: int = 0
    skipped_open: int = 0
    skipped_unknown: int = 0
    plan_id: str | None = None
    planned_candidates: int = 0
    reclaimable_bytes: int = 0
    reclaimable_bytes_by_class: dict[str, int] = field(default_factory=dict)
    preserved_bytes_by_class: dict[str, int] = field(default_factory=dict)
    reclaimed_bytes_by_class: dict[str, int] = field(default_factory=dict)
    protected_resources: list[dict[str, Any]] = field(default_factory=list)
    execution_skips: list[dict[str, str]] = field(default_factory=list)
    execution_failures: list[dict[str, str]] = field(default_factory=list)
    completed_with_issues: bool = False
    full_cleanup: bool = False
    releases_removed: int = 0
    active_release: str | None = None
    rollback_available: bool | None = None
    idle_gate: dict[str, Any] | None = None
    warnings: list[str] = field(default_factory=list)
    started_at: str | None = None
    completed_at: str | None = None
    duration_seconds: float | None = None
    final_status: str | None = None
    post_disk_state: dict[str, Any] | None = None

    def as_dict(self) -> dict[str, Any]:
        return dict(self.__dict__)


def _tree_size(root: Path) -> int:
    total = 0
    if not root.exists():
        return 0
    for directory, _, files in os.walk(root):
        for name in files:
            try:
                total += (Path(directory) / name).lstat().st_size
            except OSError:
                continue
    return total


def _open_paths_inventory(
    proc_root: Path = Path("/proc"), *, runtime_uid: int | None = None
) -> tuple[set[Path], bool]:
    """Return paths opened by the ThreadCells runtime user's processes.

    Disposable ThreadCells state is owned by the configured runtime account.
    Processes owned by another host account cannot own that active state and
    are outside this protected-set boundary. Requiring their private ``/proc``
    entries to be readable would make an unprivileged production Housekeeping
    service permanently preserve every candidate on a normal multi-user host.
    """
    if sys.platform == "win32":
        return set(), False
    result: set[Path] = set()
    owner_uid = os.geteuid() if runtime_uid is None else runtime_uid
    try:
        processes = list(proc_root.iterdir())
    except OSError:
        return result, False
    for process in processes:
        if not process.name.isdigit():
            continue
        try:
            if process.stat().st_uid != owner_uid:
                continue
        except FileNotFoundError:
            continue
        except OSError:
            return result, False
        fd_root = process / "fd"
        try:
            descriptors = list(fd_root.iterdir())
        except FileNotFoundError:
            continue
        except OSError:
            return result, False
        for descriptor in descriptors:
            try:
                target = os.readlink(descriptor)
            except FileNotFoundError:
                continue
            except OSError:
                return result, False
            if target.startswith("/"):
                result.add(Path(target.removesuffix(" (deleted)")))
        try:
            executable = os.readlink(process / "exe")
            if executable.startswith("/"):
                result.add(Path(executable.removesuffix(" (deleted)")))
        except FileNotFoundError:
            pass
        except OSError:
            return result, False
        try:
            working_directory = os.readlink(process / "cwd")
            if working_directory.startswith("/"):
                result.add(Path(working_directory.removesuffix(" (deleted)")))
        except FileNotFoundError:
            pass
        except OSError:
            return result, False
        try:
            for line in (process / "maps").read_text(encoding="utf-8").splitlines():
                fields = line.split(maxsplit=5)
                if len(fields) == 6 and fields[5].startswith("/"):
                    result.add(Path(fields[5].removesuffix(" (deleted)")))
        except FileNotFoundError:
            pass
        except OSError:
            return result, False
    return result, True


def _runtime_open_paths_inventory(
    config: Mapping[str, Any], proc_root: Path = Path("/proc")
) -> tuple[set[Path], bool]:
    """Inventory the configured runtime owner, independent of caller identity."""
    if sys.platform == "win32":
        return set(), False
    try:
        import pwd

        runtime_uid = pwd.getpwnam(str(config["runtime_user"])).pw_uid
    except (KeyError, TypeError):
        return set(), False
    return _open_paths_inventory(proc_root, runtime_uid=runtime_uid)


def _open_paths(proc_root: Path = Path("/proc")) -> set[Path]:
    """Compatibility projection for non-destructive callers."""
    return _open_paths_inventory(proc_root)[0]


def _older_than(path: Path, now: float, minutes: int) -> bool:
    return path.lstat().st_mtime <= now - minutes * 60


def _safe_unlink(path: Path, *, dry_run: bool) -> int:
    size = path.lstat().st_size
    if not dry_run:
        path.unlink()
    return size


def _compress_log(path: Path, *, dry_run: bool) -> int:
    """Compress unchanged input and preserve its source timestamp."""
    source = path.lstat()
    destination = path.with_suffix(path.suffix + ".gz")
    if destination.exists():
        return 0
    if dry_run:
        return 0
    temporary: Path | None = None
    try:
        fd, temporary_name = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
        temporary = Path(temporary_name)
        with (
            os.fdopen(fd, "wb") as raw,
            gzip.GzipFile(
                filename=path.name, mode="wb", fileobj=raw, mtime=int(source.st_mtime)
            ) as compressed,
            path.open("rb") as original,
        ):
            shutil.copyfileobj(original, compressed)
        current = path.lstat()
        if (current.st_ino, current.st_size, current.st_mtime_ns) != (
            source.st_ino,
            source.st_size,
            source.st_mtime_ns,
        ):
            raise RuntimeError(f"log changed during compression: {path}")
        os.chmod(temporary, source.st_mode & 0o777)
        os.utime(temporary, ns=(source.st_atime_ns, source.st_mtime_ns))
        os.replace(temporary, destination)
        temporary = None
        path.unlink()
        return max(0, source.st_size - destination.lstat().st_size)
    finally:
        if temporary is not None:
            try:
                temporary.unlink()
            except FileNotFoundError:
                pass


def _cleanup_logs(
    root: Path,
    config: Mapping[str, Any],
    summary: HousekeepingSummary,
    *,
    now: float,
    open_paths: set[Path],
    open_paths_certain: bool = True,
) -> None:
    if not open_paths_certain:
        summary.skipped_unknown += 1
        summary.warnings.append("log_attachment_process_inventory_uncertain")
        return
    logs = root / "state" / "cao" / "logs"
    compress_minutes = int(config["log_compress_after_minutes"])
    retention_minutes = int(config["retention_minutes"])
    if logs.is_dir():
        for candidate in sorted(logs.glob("cao_*.log")):
            try:
                resolved = candidate.resolve()
                if resolved in open_paths:
                    summary.skipped_open += 1
                elif _older_than(candidate, now, retention_minutes):
                    summary.freed_bytes += _safe_unlink(candidate, dry_run=summary.dry_run)
                    summary.logs_deleted += 1
                elif _older_than(candidate, now, compress_minutes):
                    summary.freed_bytes += _compress_log(candidate, dry_run=summary.dry_run)
                    summary.logs_compressed += 1
            except FileNotFoundError:
                continue
        for candidate in sorted(logs.glob("cao_*.log.gz")):
            try:
                if candidate.resolve() in open_paths:
                    summary.skipped_open += 1
                elif _older_than(candidate, now, retention_minutes):
                    summary.freed_bytes += _safe_unlink(candidate, dry_run=summary.dry_run)
                    summary.logs_deleted += 1
            except FileNotFoundError:
                continue
        terminal_logs = logs / "terminal"
        if terminal_logs.is_dir():
            for candidate in sorted(terminal_logs.glob("*.log*")):
                try:
                    if candidate.resolve() in open_paths:
                        summary.skipped_open += 1
                    elif _older_than(candidate, now, retention_minutes):
                        summary.freed_bytes += _safe_unlink(candidate, dry_run=summary.dry_run)
                        summary.logs_deleted += 1
                except FileNotFoundError:
                    continue

    attachments = root / "state" / "cao" / "runtime" / "terminal-attachments"
    if attachments.is_dir():
        for candidate in sorted(attachments.glob("*/*")):
            try:
                metadata = candidate.lstat()
                if not candidate.is_file() or candidate.is_symlink():
                    continue
                if candidate.resolve() in open_paths:
                    summary.skipped_open += 1
                elif _older_than(candidate, now, retention_minutes):
                    summary.freed_bytes += _safe_unlink(candidate, dry_run=summary.dry_run)
                    summary.attachments_deleted += 1
            except FileNotFoundError:
                continue


def _pid_alive(pid: int, proc_root: Path = Path("/proc")) -> bool:
    return pid > 1 and (proc_root / str(pid)).exists()


def _ephemeral_marker(directory: Path) -> dict[str, Any] | None:
    marker = directory / ".cao-ephemeral.json"
    try:
        if marker.is_symlink() or not marker.is_file():
            return None
        data = cast(dict[str, Any], json.loads(marker.read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return None
    if data.get("version") != 1 or not isinstance(data.get("expires_at"), (int, float)):
        return None
    if not isinstance(data.get("owner_pid"), int):
        return None
    return data


def _cleanup_ephemeral_dirs(
    root: Path,
    summary: HousekeepingSummary,
    *,
    now: float,
    proc_root: Path = Path("/proc"),
) -> None:
    temp_root = root / "tmp"
    if not temp_root.is_dir():
        return
    for directory in sorted(temp_root.iterdir()):
        try:
            if directory.is_symlink() or not directory.is_dir():
                continue
            marker = _ephemeral_marker(directory)
            if marker is None:
                summary.skipped_unknown += 1
                continue
            if float(marker["expires_at"]) > now or _pid_alive(int(marker["owner_pid"]), proc_root):
                continue
            summary.ephemeral_resources_removed += 1
            summary.freed_bytes += _tree_size(directory)
            if not summary.dry_run:
                shutil.rmtree(directory)
        except FileNotFoundError:
            continue


def _process_start_epoch(process: Path, proc_root: Path = Path("/proc")) -> float | None:
    if sys.platform == "win32":
        return None
    try:
        fields = (process / "stat").read_text(encoding="utf-8").split()
        ticks = int(fields[21])
        uptime = float((proc_root / "uptime").read_text(encoding="utf-8").split()[0])
        return time.time() - uptime + ticks / os.sysconf(os.sysconf_names["SC_CLK_TCK"])
    except (OSError, ValueError, IndexError):
        return None


def _process_group_id(process: Path) -> int | None:
    try:
        return int((process / "stat").read_text(encoding="utf-8").split()[4])
    except (OSError, ValueError, IndexError):
        return None


def _cleanup_marked_orphan_browsers(
    config: Mapping[str, Any],
    summary: HousekeepingSummary,
    *,
    now: float,
    proc_root: Path = Path("/proc"),
    sleeper: Callable[[float], None] = time.sleep,
) -> None:
    """Terminate only expired, marker-owned Playwright process groups."""
    if sys.platform == "win32":
        raise RuntimeError("HOUSEKEEPING_UNSUPPORTED_PLATFORM")
    try:
        import pwd

        runtime_uid = pwd.getpwnam(str(config["runtime_user"])).pw_uid
    except KeyError:
        return
    minimum_age = int(config["orphan_browser_age_minutes"]) * 60
    for process in sorted(proc_root.iterdir()) if proc_root.exists() else ():
        if not process.name.isdigit():
            continue
        pid = int(process.name)
        try:
            if process.stat().st_uid != runtime_uid:
                continue
            cmdline = (
                (process / "cmdline").read_bytes().replace(b"\0", b" ").decode(errors="replace")
            )
            status = (process / "status").read_text(encoding="utf-8")
            parent_match = re.search(r"^PPid:\s+(\d+)$", status, re.MULTILINE)
            profile_match = re.search(r"--user-data-dir=(/tmp/(?:playwright|pw-)[^ ]+)", cmdline)
            started = _process_start_epoch(process, proc_root)
            if (
                not parent_match
                or int(parent_match.group(1)) != 1
                or not profile_match
                or started is None
            ):
                continue
            profile = Path(profile_match.group(1))
            marker = _ephemeral_marker(profile)
            process_group = _process_group_id(process)
            if (
                marker is None
                or marker.get("kind") != "playwright"
                or _pid_alive(int(marker["owner_pid"]), proc_root)
                or float(marker["expires_at"]) > now
                or now - started < minimum_age
                or process_group != pid
            ):
                continue
            summary.orphan_processes_closed += 1
            if summary.dry_run:
                continue
            os.killpg(process_group, signal.SIGTERM)
            sleeper(5)
            if _pid_alive(pid, proc_root):
                os.killpg(process_group, signal.SIGKILL)
                sleeper(1)
            if not _pid_alive(pid, proc_root) and profile.is_dir() and not profile.is_symlink():
                shutil.rmtree(profile)
        except (FileNotFoundError, PermissionError, ProcessLookupError, ValueError):
            continue


def _referenced_browser_revisions(manifest_roots: Iterable[str]) -> tuple[set[str], bool]:
    """Return revisions and whether every configured manifest inventory was trustworthy."""
    revisions: set[str] = set()
    manifests_found = 0
    for root_name in manifest_roots:
        root = Path(root_name)
        if not root.is_dir():
            return revisions, False
        try:
            manifests = list(root.rglob("browsers.json"))
        except OSError:
            return revisions, False
        for manifest in manifests:
            if "playwright-core" not in manifest.parts:
                continue
            manifests_found += 1
            try:
                data = json.loads(manifest.read_text(encoding="utf-8"))
                browsers = data.get("browsers")
                if not isinstance(browsers, list):
                    return revisions, False
                for browser in browsers:
                    if not isinstance(browser, dict):
                        return revisions, False
                    revision = browser.get("revision")
                    if isinstance(revision, str):
                        revisions.add(revision)
                    else:
                        return revisions, False
            except (OSError, ValueError):
                return revisions, False
    return revisions, manifests_found > 0


def _cleanup_browser_cache(
    config: Mapping[str, Any],
    summary: HousekeepingSummary,
    *,
    now: float,
    proc_root: Path = Path("/proc"),
    inventory_probe: Callable[[Path], tuple[set[Path], bool]] = _open_paths_inventory,
) -> None:
    """Inventory stale unreferenced browser revisions without deleting them."""
    cache = Path(str(config["playwright_browser_cache"]))
    if not cache.is_dir():
        return
    referenced, manifest_certain = _referenced_browser_revisions(
        config.get("playwright_manifest_roots", [])
    )
    if not manifest_certain:
        summary.skipped_unknown += 1
        summary.warnings.append("browser_manifest_inventory_uncertain")
        return
    open_paths, process_inventory_certain = inventory_probe(proc_root)
    if not process_inventory_certain:
        summary.skipped_unknown += 1
        summary.warnings.append("browser_process_inventory_uncertain")
        return
    retention = int(config["retention_minutes"])
    for candidate in sorted(cache.iterdir()):
        match = re.fullmatch(r"[a-zA-Z_-]+-(\d+)", candidate.name)
        if not match or candidate.is_symlink() or not candidate.is_dir():
            continue
        if match.group(1) in referenced or not _older_than(candidate, now, retention):
            continue
        summary.browser_revision_candidates += 1
        resolved = candidate.resolve()
        if any(path == resolved or resolved in path.parents for path in open_paths):
            summary.skipped_open += 1
    if summary.browser_revision_candidates:
        summary.warnings.append(
            f"browser_revision_cleanup_candidates:{summary.browser_revision_candidates}"
        )


def _reconcile_writer_leases(
    summary: HousekeepingSummary, *, proc_root: Path = Path("/proc")
) -> None:
    """Retire runtimes only after exact positive process/tmux death evidence."""
    from cli_agent_orchestrator.clients.database import (
        get_terminal_metadata,
        list_worktree_writer_leases,
    )
    from cli_agent_orchestrator.clients.tmux import tmux_client
    from cli_agent_orchestrator.services.terminal_service import reconcile_terminal_runtime

    try:
        leases = list_worktree_writer_leases()
    except Exception:
        summary.skipped_unknown += 1
        summary.warnings.append("writer_lease_inventory_uncertain")
        return
    for lease in leases:
        session_name = lease.get("tmux_session")
        window_name = lease.get("tmux_window")
        if not isinstance(session_name, str) or not isinstance(window_name, str):
            summary.skipped_unknown += 1
            summary.warnings.append(f"writer_lease_target_unknown:{lease['terminal_id']}")
            continue
        exists = tmux_client.window_exists(session_name, window_name)
        if exists is None:
            summary.skipped_unknown += 1
            summary.warnings.append(f"writer_lease_tmux_inventory_uncertain:{lease['terminal_id']}")
            continue
        positively_dead = exists is False
        if exists and lease.get("runtime_lifecycle") != "starting":
            command = tmux_client.get_pane_current_command(session_name, window_name)
            positively_dead = isinstance(command, str) and (
                command == ""
                or command in {"bash", "sh", "dash", "zsh", "fish", "threadcells-idle"}
            )
        if not positively_dead:
            continue
        terminal_id = str(lease["terminal_id"])
        if summary.dry_run:
            summary.writer_leases_reconciled += 1
            continue
        reconciled = reconcile_terminal_runtime(terminal_id, proc_root=proc_root)
        if reconciled is True:
            summary.writer_leases_reconciled += 1
            continue
        current = get_terminal_metadata(terminal_id)
        if current and current.get("runtime_lifecycle") == "recovery_required":
            # Recovery-required is also a completed lease reconciliation: the
            # old runtime/writer are fenced and no longer consume capacity,
            # while its work-context generation remains available to #95.
            summary.writer_leases_reconciled += 1
        elif reconciled is None:
            summary.skipped_unknown += 1
            summary.warnings.append(f"runtime_history_finalization_failed:{terminal_id}")


def _reconcile_provider_executions(
    summary: HousekeepingSummary, *, proc_root: Path = Path("/proc")
) -> None:
    """Reuse canonical runtime-exit reconciliation for stale provider turns."""
    from cli_agent_orchestrator.services.terminal_service import (
        reconcile_exited_terminal_provider_execution_authorities,
    )

    try:
        summary.provider_executions_reconciled += (
            reconcile_exited_terminal_provider_execution_authorities(proc_root=proc_root)
        )
    except Exception:
        summary.skipped_unknown += 1
        summary.warnings.append("provider_execution_reconciliation_uncertain")


def _reconcile_supervisor_context_roles(summary: HousekeepingSummary) -> None:
    """Run the same exact-profile role repair used during API startup."""
    from cli_agent_orchestrator.services.terminal_service import (
        reconcile_terminal_context_roles,
    )

    try:
        repaired = reconcile_terminal_context_roles(dry_run=summary.dry_run)
    except Exception:
        summary.skipped_unknown += 1
        summary.warnings.append("supervisor_role_reconciliation_uncertain")
        return
    summary.supervisor_roles_reconciled += repaired


def _reconcile_retirement_cleanups(summary: HousekeepingSummary) -> None:
    """Resume exact post-exit cleanup intents without redispatching provider exit."""
    from cli_agent_orchestrator.clients.database import (
        claim_completed_child_retirement,
        complete_child_retirement,
        list_legacy_child_retirements_for_cleanup,
        list_pending_child_retirement_cleanups,
    )
    from cli_agent_orchestrator.services.terminal_service import cleanup_managed_worktree

    try:
        legacy = list_legacy_child_retirements_for_cleanup()
    except Exception:
        summary.skipped_unknown += 1
        summary.warnings.append("retirement_cleanup_inventory_uncertain")
        return
    for item in legacy:
        child = str(item["child_terminal_id"])
        if not item["identity_proven"]:
            summary.skipped_unknown += 1
            summary.warnings.append(f"retirement_cleanup_identity_unproven:{child}")
            continue
        if summary.dry_run:
            summary.retirement_cleanups_reconciled += 1
            continue
        claimed = claim_completed_child_retirement(
            str(item["parent_terminal_id"]),
            child,
            str(item["delegation_kind"]),
        )
        if not claimed.get("eligible"):
            summary.skipped_unknown += 1
            summary.warnings.append(f"retirement_cleanup_legacy_claim_failed:{child}")
    try:
        pending = list_pending_child_retirement_cleanups()
    except Exception:
        summary.skipped_unknown += 1
        summary.warnings.append("retirement_cleanup_pending_inventory_uncertain")
        return
    for item in pending:
        child = str(item["child_terminal_id"])
        token = item.get("claim_token")
        if not isinstance(token, str) or not token:
            summary.skipped_unknown += 1
            summary.warnings.append(f"retirement_cleanup_claim_unknown:{child}")
            continue
        if summary.dry_run:
            summary.retirement_cleanups_reconciled += 1
            continue
        try:
            cleanup_managed_worktree(item["intent"])
        except Exception:
            summary.skipped_unknown += 1
            summary.warnings.append(f"retirement_cleanup_unconfirmed:{child}")
            continue
        if complete_child_retirement(child, token, item["intent"], str(item["delegation_kind"])):
            summary.retirement_cleanups_reconciled += 1
        else:
            summary.skipped_unknown += 1
            summary.warnings.append(f"retirement_cleanup_finalization_raced:{child}")


def _reconcile_legacy_terminal_authority(summary: HousekeepingSummary) -> None:
    """Retire UNKNOWN rows only after their exact tmux target is proven absent."""
    from cli_agent_orchestrator.clients.database import (
        list_unreconciled_terminal_authorities,
        retire_unreconciled_terminal_authority,
    )
    from cli_agent_orchestrator.clients.tmux import tmux_client

    try:
        terminals = list_unreconciled_terminal_authorities()
    except Exception:
        summary.skipped_unknown += 1
        summary.warnings.append("legacy_authority_inventory_uncertain")
        return
    for terminal in terminals:
        terminal_id = str(terminal["id"])
        session_name = terminal.get("tmux_session")
        window_name = terminal.get("tmux_window")
        if not isinstance(session_name, str) or not isinstance(window_name, str):
            summary.skipped_unknown += 1
            summary.warnings.append(f"legacy_authority_target_unknown:{terminal_id}")
            continue
        exists = tmux_client.window_exists(session_name, window_name)
        if exists is None:
            summary.skipped_unknown += 1
            summary.warnings.append(f"legacy_authority_tmux_inventory_uncertain:{terminal_id}")
            continue
        if exists:
            summary.skipped_open += 1
            continue
        if summary.dry_run or retire_unreconciled_terminal_authority(terminal_id):
            summary.legacy_authority_reconciled += 1


def _command_running(name: str, proc_root: Path = Path("/proc")) -> bool:
    needle = name.encode()
    for process in proc_root.iterdir() if proc_root.exists() else ():
        if not process.name.isdigit():
            continue
        try:
            command = (process / "cmdline").read_bytes().split(b"\0", 1)[0]
            if Path(os.fsdecode(command)).name.encode() == needle:
                return True
        except OSError:
            continue
    return False


def _cleanup_labelled_docker_resources(
    summary: HousekeepingSummary,
    *,
    now: float,
    proc_root: Path = Path("/proc"),
    runner: Callable[..., subprocess.CompletedProcess[str]] = subprocess.run,
    timeout_seconds: float = 20,
) -> None:
    """Remove only explicitly labelled, expired resources with a dead owner."""
    docker = shutil.which("docker")
    if docker is None:
        return
    catalogs = (
        (
            "container",
            [docker, "ps", "-a", "--filter", "label=cao.ephemeral=true", "--format", "{{.ID}}"],
        ),
        (
            "volume",
            [
                docker,
                "volume",
                "ls",
                "--filter",
                "label=cao.ephemeral=true",
                "--format",
                "{{.Name}}",
            ],
        ),
    )
    for kind, list_command in catalogs:
        try:
            listed = runner(
                list_command,
                capture_output=True,
                text=True,
                check=False,
                timeout=timeout_seconds,
            )
        except subprocess.TimeoutExpired:
            summary.warnings.append(f"docker_{kind}_inventory_timeout")
            continue
        if listed.returncode:
            summary.warnings.append(f"docker_{kind}_inventory_failed")
            continue
        for identifier in filter(None, (line.strip() for line in listed.stdout.splitlines())):
            inspect_command = (
                [docker, "inspect", "--format", "{{json .Config.Labels}}", identifier]
                if kind == "container"
                else [docker, "volume", "inspect", "--format", "{{json .Labels}}", identifier]
            )
            try:
                inspected = runner(
                    inspect_command,
                    capture_output=True,
                    text=True,
                    check=False,
                    timeout=timeout_seconds,
                )
            except subprocess.TimeoutExpired:
                summary.skipped_unknown += 1
                continue
            try:
                labels = json.loads(inspected.stdout) if inspected.returncode == 0 else {}
                expires_at = float(labels.get("cao.expires_at", "inf"))
                owner_pid = int(labels.get("cao.owner_pid", "-1"))
            except (TypeError, ValueError, json.JSONDecodeError):
                summary.skipped_unknown += 1
                continue
            if (
                labels.get("cao.ephemeral") != "true"
                or expires_at > now
                or _pid_alive(owner_pid, proc_root)
            ):
                continue
            if kind == "container":
                try:
                    running = runner(
                        [docker, "inspect", "--format", "{{.State.Running}}", identifier],
                        capture_output=True,
                        text=True,
                        check=False,
                        timeout=timeout_seconds,
                    )
                except subprocess.TimeoutExpired:
                    summary.skipped_unknown += 1
                    continue
                if running.returncode != 0 or running.stdout.strip().lower() != "false":
                    summary.skipped_unknown += 1
                    continue
            else:
                try:
                    references = runner(
                        [
                            docker,
                            "ps",
                            "-a",
                            "--filter",
                            f"volume={identifier}",
                            "--format",
                            "{{.ID}}",
                        ],
                        capture_output=True,
                        text=True,
                        check=False,
                        timeout=timeout_seconds,
                    )
                except subprocess.TimeoutExpired:
                    summary.skipped_unknown += 1
                    continue
                if references.returncode != 0 or references.stdout.strip():
                    summary.skipped_unknown += 1
                    continue
            summary.ephemeral_resources_removed += 1
            if summary.dry_run:
                continue
            remove_command = (
                [docker, "rm", identifier]
                if kind == "container"
                else [docker, "volume", "rm", identifier]
            )
            try:
                removed = runner(
                    remove_command,
                    capture_output=True,
                    text=True,
                    check=False,
                    timeout=timeout_seconds,
                )
            except subprocess.TimeoutExpired:
                summary.ok = False
                summary.warnings.append(f"docker_{kind}_remove_timeout:{identifier}")
                continue
            if removed.returncode:
                summary.ok = False
                summary.warnings.append(f"docker_{kind}_remove_failed:{identifier}")


def _maintain_package_caches(config: Mapping[str, Any], summary: HousekeepingSummary) -> None:
    threshold = int(config["cache_prune_threshold_gib"]) * 1024**3
    for entry in config.get("package_caches", []):
        path = Path(str(entry.get("path", "")))
        command = entry.get("command")
        if not isinstance(command, list) or not command or _tree_size(path) < threshold:
            continue
        executable = shutil.which(str(command[0]))
        name = str(entry.get("name", Path(str(command[0])).name))
        if executable is None or _command_running(name):
            summary.warnings.append(f"cache_prune_skipped:{name}")
            continue
        summary.cache_pruned += 1
        if not summary.dry_run:
            try:
                completed = subprocess.run(
                    [executable, *map(str, command[1:])],
                    check=False,
                    timeout=float(config["subprocess_timeout_seconds"]),
                )
            except subprocess.TimeoutExpired:
                summary.ok = False
                summary.warnings.append(f"cache_prune_timeout:{name}")
                continue
            if completed.returncode:
                summary.ok = False
                summary.warnings.append(f"cache_prune_failed:{name}:{completed.returncode}")


def _inventory_warnings(
    root: Path, config: Mapping[str, Any], summary: HousekeepingSummary
) -> None:
    gib = 1024**3
    if _tree_size(root / "state" / "cao" / "logs") > int(config["log_tree_warning_gib"]) * gib:
        summary.warnings.append("cao_log_tree_over_threshold")
    backup_size = summary.preserved_bytes_by_class.get("backups")
    if backup_size is None:
        backup_size = _tree_size(root / "backups")
    if backup_size > int(config["backup_tree_warning_gib"]) * gib:
        summary.warnings.append("backups_over_threshold_preserved")
    # Deployment cleanup is intentionally inventory-only until active and rollback
    # identities are represented by explicit metadata. Unknown deployments are recovery assets.
    tools = root / "tools"
    if tools.is_dir() and len(list(tools.glob("cli-agent-orchestrator*"))) > 2:
        summary.warnings.append("deployment_inventory_requires_retention_metadata")


def _write_status(root: Path, summary: HousekeepingSummary) -> None:
    status_path = root / "state" / "cao" / "housekeeping-status.json"
    status_path.parent.mkdir(parents=True, exist_ok=True)
    temporary = status_path.with_name(f".{status_path.name}.{os.getpid()}")
    temporary.write_text(json.dumps(summary.as_dict(), sort_keys=True), encoding="utf-8")
    os.replace(temporary, status_path)


def _schedule_receipt_path(root: Path) -> Path:
    if sys.platform == "win32":
        return root / "housekeeping-schedule-receipts.json"
    return root / "state" / "cao" / "housekeeping-schedule-receipts.json"


def _read_schedule_receipts(root: Path) -> tuple[dict[str, float], bool]:
    path = _schedule_receipt_path(root)
    try:
        if sys.platform == "win32":
            from cli_agent_orchestrator.utils.windows_files import open_file

            with os.fdopen(open_file(path, owned=True), "rb") as stream:
                value = json.loads(stream.read(4097))
        else:
            value = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(value, dict):
            raise ValueError("invalid schedule receipt")
        runs = value.get("last_successful_run")
        if value.get("schema_version") != 1 or not isinstance(runs, dict):
            raise ValueError("invalid schedule receipt")
        result: dict[str, float] = {}
        for mode in ("frequent", "weekly"):
            item = runs.get(mode)
            if item is not None:
                if (
                    isinstance(item, bool)
                    or not isinstance(item, (int, float))
                    or item < 0
                    or not math.isfinite(item)
                ):
                    raise ValueError("invalid schedule receipt time")
                result[mode] = float(item)
        return result, True
    except FileNotFoundError:
        return {}, True
    except (OSError, TypeError, ValueError, OverflowError, json.JSONDecodeError):
        # Running a safely planned cleanup is preferable to silently disabling
        # maintenance forever because scheduling metadata became unreadable.
        return {}, False


def _write_schedule_receipt(root: Path, mode: str, completed_at: float) -> None:
    receipts, _certain = _read_schedule_receipts(root)
    receipts[mode] = completed_at
    path = _schedule_receipt_path(root)
    if sys.platform == "win32":
        from cli_agent_orchestrator.utils.windows_files import directory_guard

        with directory_guard(root, owned=True):
            with tempfile.NamedTemporaryFile(dir=root, delete=False) as handle:
                temporary = Path(handle.name)
                handle.write(
                    json.dumps({"schema_version": 1, "last_successful_run": receipts}).encode()
                )
            try:
                os.replace(temporary, path)
            finally:
                temporary.unlink(missing_ok=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}")
    temporary.write_text(
        json.dumps(
            {"schema_version": 1, "last_successful_run": receipts},
            sort_keys=True,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    os.replace(temporary, path)


def _scheduled_mode_due(
    root: Path, mode: str, schedule: Mapping[str, str], *, now: float
) -> tuple[bool, str | None]:
    receipts, certain = _read_schedule_receipts(root)
    warning = None if certain else "schedule_receipt_inventory_uncertain"
    previous = receipts.get(mode)
    if mode == "frequent":
        value = schedule["frequent"]
        amount = int(value[:-1])
        seconds = amount * {"m": 60, "h": 3600, "d": 86400}[value[-1]]
        return previous is None or now - previous >= seconds, warning
    if mode == "weekly":
        day_text, clock, _utc = schedule["weekly"].split()
        hour, minute = (int(part) for part in clock.split(":"))
        weekday = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun").index(day_text)
        current = datetime.fromtimestamp(now, tz=timezone.utc)
        most_recent = current.replace(hour=hour, minute=minute, second=0, microsecond=0)
        most_recent -= timedelta(days=(current.weekday() - weekday) % 7)
        if most_recent > current:
            most_recent -= timedelta(days=7)
        boundary = most_recent.timestamp()
        return previous is None or previous < boundary, warning
    return False, "pressure_schedule_is_event_driven"


def _scheduled_effective_mode(
    requested_mode: str,
    config: Mapping[str, Any],
    *,
    disk_usage: Callable[[str], Any] | None = None,
) -> str:
    """Promote the frequent poll to pressure recovery when disk is RED.

    The frequent timer is the canonical event poller for the ``on_red``
    schedule.  Resolve the mode before Heavy admission so an otherwise idle
    RED host can recover without waiting for a new user/provider request.
    Weekly ticks keep their own retention boundary and must not create a
    second pressure poller.
    """
    if requested_mode != "frequent":
        return requested_mode
    disk = (disk_usage or shutil.disk_usage)("/")
    if _root_disk_status(config, disk_usage=disk)["state"] in {"RED", "CRITICAL"}:
        return "pressure"
    return requested_mode


@contextmanager
def _housekeeping_execution_lock(lock_dir: Path):
    """Own the canonical Housekeeping mutation boundary for one operation."""
    with open_lock(lock_dir / "housekeeping.lock") as handle:
        try:
            lock_exclusive(handle)
        except BlockingIOError as exc:
            raise RuntimeError("HOUSEKEEPING_BUSY") from exc
        yield


@contextmanager
def housekeeping_mutation_fence(config: Mapping[str, Any] | None = None):
    """Serialize an external exact cleanup with every Housekeeping mutation."""
    cfg = dict(config or load_operations_config())
    lock_dir = Path(str(cfg["lock_dir"]))
    lock_dir.mkdir(parents=True, exist_ok=True)
    with _housekeeping_execution_lock(lock_dir):
        yield


@contextmanager
def _full_cleanup_execution_fence(config: Mapping[str, Any]):
    """Prevent new context, provider-turn, or Heavy admission during Full Cleanup."""
    lock_dir = Path(str(config["lock_dir"]))
    handles = []
    try:
        for name in (
            "context-launch.lock",
            "workflow-execution-admission.lock",
            "provider-execution-admission.lock",
            "heavy-admission.lock",
        ):
            handle = open_lock(lock_dir / name)
            try:
                lock_exclusive(handle)
            except BlockingIOError as exc:
                handle.close()
                raise RuntimeError("FULL_CLEANUP_ADMISSION_BUSY") from exc
            except BaseException:
                handle.close()
                raise
            handles.append(handle)
        yield
    finally:
        for handle in reversed(handles):
            try:
                unlock(handle)
            finally:
                handle.close()


def full_cleanup_idle_gate(
    config: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """Return fail-closed lifecycle truth for the destructive idle boundary."""
    if sys.platform == "win32":
        return {
            "eligible": False,
            "reason_code": "HOUSEKEEPING_UNSUPPORTED_PLATFORM",
            "blockers": [],
            "ready_agents": 0,
            "exited_agents": 0,
        }
    cfg = dict(config or load_operations_config())
    blockers: list[dict[str, str]] = []
    try:
        from cli_agent_orchestrator.clients.database import (
            get_provider_execution_admission_queue,
            list_all_terminals,
            list_provider_execution_leases,
        )
        from cli_agent_orchestrator.services import ui_read_model_service
        from cli_agent_orchestrator.services.operations_service import _heavy_utilization

        terminals = list_all_terminals()
        by_id = {str(item["id"]): item for item in terminals}
        offset = 0
        projected: list[dict[str, Any]] = []
        while True:
            page = ui_read_model_service.list_agent_summaries(limit=100, offset=offset)
            projected.extend(page["items"])
            next_offset = page.get("next_offset")
            if next_offset is None:
                break
            offset = int(next_offset)
        projected_ids = {str(item["id"]) for item in projected}
        for terminal_id, terminal in by_id.items():
            # Logically deleted retained metadata is historical cleanup
            # authority and does not represent a usable agent.
            if terminal_id not in projected_ids and terminal.get("runtime_lifecycle") == "exited":
                continue
            lifecycle = str(terminal.get("runtime_lifecycle") or "starting")
            operation = terminal.get("runtime_operation_kind")
            if terminal_id not in projected_ids:
                blockers.append(
                    {
                        "terminal_id": terminal_id,
                        "reason_code": "AGENT_EXECUTION_STATE_UNKNOWN",
                    }
                )
            if lifecycle not in {"running", "exited"}:
                blockers.append(
                    {"terminal_id": terminal_id, "reason_code": "AGENT_LIFECYCLE_NOT_IDLE"}
                )
            if operation:
                blockers.append(
                    {"terminal_id": terminal_id, "reason_code": "AGENT_RUNTIME_OPERATION_ACTIVE"}
                )
        for item in projected:
            if str(item["id"]) not in by_id:
                blockers.append(
                    {
                        "terminal_id": str(item["id"]),
                        "reason_code": "AGENT_LIFECYCLE_UNKNOWN",
                    }
                )
            if item.get("execution_state") not in {"ready", "exited"}:
                blockers.append(
                    {
                        "terminal_id": str(item["id"]),
                        "reason_code": "AGENT_EXECUTION_NOT_IDLE",
                    }
                )
        for lease in list_provider_execution_leases():
            blockers.append(
                {
                    "terminal_id": str(lease["terminal_id"]),
                    "reason_code": "PROVIDER_EXECUTION_ACTIVE",
                }
            )
        for queued in get_provider_execution_admission_queue():
            blockers.append(
                {
                    "terminal_id": str(queued["terminal_id"]),
                    "reason_code": "PROVIDER_EXECUTION_QUEUED",
                }
            )
        heavy_active, _heavy_limit = _heavy_utilization(cfg)
        if heavy_active:
            blockers.append({"terminal_id": "", "reason_code": "HEAVY_EXECUTION_ACTIVE"})
    except Exception:
        return {
            "eligible": False,
            "reason_code": "FULL_CLEANUP_IDLE_INVENTORY_UNKNOWN",
            "blockers": [],
            "ready_agents": 0,
            "exited_agents": 0,
        }
    unique = sorted(
        {tuple(sorted(item.items())) for item in blockers},
        key=lambda item: dict(item).get("terminal_id", ""),
    )
    blockers = [dict(item) for item in unique]
    return {
        "eligible": not blockers,
        "reason_code": None if not blockers else "FULL_CLEANUP_NOT_IDLE",
        "blockers": blockers,
        "ready_agents": sum(item.get("execution_state") == "ready" for item in projected),
        "exited_agents": sum(item.get("execution_state") == "exited" for item in projected),
    }


def get_housekeeping_settings(config: Mapping[str, Any] | None = None) -> dict[str, Any]:
    from cli_agent_orchestrator.clients.database import (
        ensure_housekeeping_settings,
        update_housekeeping_settings,
    )
    from cli_agent_orchestrator.services.housekeeping.models import (
        default_settings,
        validate_settings,
    )

    if sys.platform == "win32":
        from .housekeeping.windows import settings

        return settings()

    cfg = dict(config or load_operations_config())
    stored = ensure_housekeeping_settings(default_settings(cfg))
    if stored.get("schedule") == {
        "frequent": "every 6 hours",
        "weekly": "weekly",
        "pressure": "on RED disk recovery",
    }:
        stored = update_housekeeping_settings(
            {**stored, "schedule": default_settings(cfg)["schedule"]},
            actor="migration:housekeeping-schedule-v1",
            reason="normalize_legacy_schedule",
        )
    return validate_settings(stored)


def set_housekeeping_settings(values: Mapping[str, Any], *, actor: str) -> dict[str, Any]:
    from cli_agent_orchestrator.clients.database import (
        ensure_housekeeping_settings,
        update_housekeeping_settings,
    )
    from cli_agent_orchestrator.services.housekeeping.models import (
        default_settings,
        validate_settings,
    )

    if sys.platform == "win32":
        from .housekeeping.windows import settings, validate

        values = validate(values)
        with housekeeping_mutation_fence():
            settings()
            return validate(update_housekeeping_settings(values, actor=actor))

    cfg = load_operations_config()
    ensure_housekeeping_settings(default_settings(cfg))
    validated = validate_settings(values)
    return validate_settings(update_housekeeping_settings(validated, actor=actor))


def plan_housekeeping(
    *,
    config: Mapping[str, Any] | None = None,
    mode: str,
    now: float | None = None,
    proc_root: Path = Path("/proc"),
) -> HousekeepingPlan:
    from cli_agent_orchestrator.services.housekeeping.models import HousekeepingMode

    if mode not in {"frequent", "weekly", "pressure", "full"}:
        raise ValueError("invalid housekeeping mode")
    cfg = dict(config or load_operations_config())
    current = time.time() if now is None else now
    if sys.platform == "win32":
        from cli_agent_orchestrator.services.housekeeping.models import finalize_plan

        if mode == "frequent":
            from .housekeeping.windows import build

            return build(Path(str(cfg["root"])), current, get_housekeeping_settings(cfg)["policy"])

        # A missing Linux process inventory never makes a file eligible for removal.
        return finalize_plan(
            generated_at=current,
            mode=cast(HousekeepingMode, mode),
            root=Path(str(cfg["root"])),
            candidates=[],
            warnings=["HOUSEKEEPING_UNSUPPORTED_PLATFORM"],
        )
    from cli_agent_orchestrator.services.housekeeping.planner import build_plan

    settings = get_housekeeping_settings(cfg)
    return build_plan(
        root=Path(str(cfg["root"])),
        config=cfg,
        settings=settings,
        mode=cast(HousekeepingMode, mode),
        now=current,
        open_inventory=lambda: _runtime_open_paths_inventory(cfg, proc_root),
        proc_root=proc_root,
    )


def plan_housekeeping_serialized(
    *,
    config: Mapping[str, Any] | None = None,
    mode: str,
    now: float | None = None,
    proc_root: Path = Path("/proc"),
) -> HousekeepingPlan:
    """Build one read-only plan without competing with another planner or execution."""
    cfg = dict(config or load_operations_config())
    lock_dir = Path(str(cfg["lock_dir"]))
    lock_dir.mkdir(parents=True, exist_ok=True)
    with _housekeeping_execution_lock(lock_dir):
        return plan_housekeeping(config=cfg, mode=mode, now=now, proc_root=proc_root)


def _full_cleanup_release_state(plan) -> dict[str, Any]:
    releases = [item for item in plan.candidates if item.category == "releases"]
    roles = {item.path: dict(item.attributes).get("release_role") for item in releases}
    active = [
        item.path
        for item in releases
        if item.protection_reason == "ACTIVE_RELEASE" or roles.get(item.path) == "ACTIVE_RELEASE"
    ]
    rollback_roles = {"CANONICAL_ROLLBACK_RELEASE", "RECOVERY_RELEASE"}
    metadata_certain = not {
        "release_metadata_inventory_uncertain",
        "HOUSEKEEPING_UNSUPPORTED_PLATFORM",
    }.intersection(plan.warnings)
    protected_non_active = sum(
        item.action == "preserve" and item.path not in active for item in releases
    )
    return {
        "metadata_certain": metadata_certain,
        "active_release": active[0] if len(active) == 1 else None,
        "active_release_candidates": active,
        "protected_non_active_releases": protected_non_active,
        "active_only_expected": (
            metadata_certain and len(active) == 1 and protected_non_active == 0
        ),
        "releases_to_delete": sum(item.action == "delete" for item in releases),
        "rollback_releases_to_delete": sum(
            item.action == "delete" and roles.get(item.path) in rollback_roles for item in releases
        ),
        "rollback_available": any(roles.get(item.path) in rollback_roles for item in releases),
    }


def plan_full_cleanup(
    *,
    config: Mapping[str, Any] | None = None,
    now: float | None = None,
    proc_root: Path = Path("/proc"),
    retire_dirty_worktrees: bool = False,
) -> dict[str, Any]:
    """Build the canonical maximum proven-safe cleanup preview."""
    cfg = dict(config or load_operations_config())
    cfg["_retire_dirty_session_workspaces"] = retire_dirty_worktrees
    plan = plan_housekeeping(config=cfg, mode="full", now=now, proc_root=proc_root)
    result = plan.as_dict()
    result["idle_gate"] = full_cleanup_idle_gate(cfg)
    result["release_state"] = _full_cleanup_release_state(plan)
    return result


def plan_full_cleanup_serialized(
    *,
    config: Mapping[str, Any] | None = None,
    now: float | None = None,
    proc_root: Path = Path("/proc"),
    retire_dirty_worktrees: bool = False,
) -> dict[str, Any]:
    """Build one Full Cleanup preview under the canonical Housekeeping lock."""
    cfg = dict(config or load_operations_config())
    lock_dir = Path(str(cfg["lock_dir"]))
    lock_dir.mkdir(parents=True, exist_ok=True)
    with _housekeeping_execution_lock(lock_dir):
        return plan_full_cleanup(
            config=cfg,
            now=now,
            proc_root=proc_root,
            retire_dirty_worktrees=retire_dirty_worktrees,
        )


def run_full_cleanup(
    *,
    expected_plan_id: str,
    confirmed: bool,
    config: Mapping[str, Any] | None = None,
    now: float | None = None,
    proc_root: Path = Path("/proc"),
    privileged_cleanup_executor: Callable[..., Any] | None = None,
    retire_dirty_worktrees: bool = False,
) -> HousekeepingSummary:
    """Execute one confirmed Full Cleanup through canonical Housekeeping."""
    if confirmed is not True:
        raise RuntimeError("FULL_CLEANUP_CONFIRMATION_REQUIRED")
    cfg = dict(config or load_operations_config())
    cfg["_retire_dirty_session_workspaces"] = retire_dirty_worktrees
    return run_housekeeping(
        config=cfg,
        dry_run=False,
        mode="full",
        now=now,
        proc_root=proc_root,
        expected_plan_id=expected_plan_id,
        privileged_cleanup_executor=privileged_cleanup_executor,
    )


def run_pressure_recovery(
    config: Mapping[str, Any] | None = None,
    *,
    now: float | None = None,
    proc_root: Path = Path("/proc"),
) -> HousekeepingSummary:
    """Build and execute one content-bound automatic disk-pressure plan."""
    if sys.platform == "win32":
        raise RuntimeError("HOUSEKEEPING_UNSUPPORTED_PLATFORM")
    cfg = dict(config or load_operations_config())
    if not cfg.get("_housekeeping_heavy_slot"):
        from cli_agent_orchestrator.services.operations_service import acquire_heavy_slot

        with acquire_heavy_slot(cfg, recovery_safe=True):
            nested = dict(cfg)
            nested["_housekeeping_heavy_slot"] = True
            return run_pressure_recovery(nested, now=now, proc_root=proc_root)
    plan = plan_housekeeping(config=cfg, mode="pressure", now=now, proc_root=proc_root)
    return run_housekeeping(
        config=cfg,
        dry_run=False,
        mode="pressure",
        now=now,
        proc_root=proc_root,
        expected_plan_id=plan.plan_id,
    )


def _prepare_housekeeping_summary(summary: HousekeepingSummary, plan: Any) -> list[Any]:
    """Project one exact immutable plan into its execution summary."""
    summary.plan_id = plan.plan_id
    summary.planned_candidates = len(plan.candidates)
    summary.reclaimable_bytes = plan.reclaimable_bytes
    class_summaries = getattr(plan, "class_summaries", {})
    summary.reclaimable_bytes_by_class = {
        category: int(values["reclaimable_bytes"])
        for category, values in class_summaries.items()
        if values["reclaimable_bytes"]
    }
    summary.preserved_bytes_by_class = {
        category: int(values["preserved_bytes"])
        for category, values in class_summaries.items()
        if values["preserved_bytes"]
    }
    summary.protected_resources = [
        {
            "canonical_identity": candidate.canonical_identity,
            "category": candidate.category,
            "bytes": candidate.bytes,
            "reason": candidate.protection_reason or candidate.retention_reason,
        }
        for candidate in plan.candidates
        if candidate.action == "preserve"
    ]
    summary.warnings.extend(plan.warnings)
    return [candidate for candidate in plan.candidates if candidate.action != "preserve"]


def _apply_execution_report_to_summary(
    summary: HousekeepingSummary, report: Any, actionable: Sequence[Any]
) -> None:
    """Apply a helper/local execution report using the canonical public counters."""
    summary.ok = summary.ok and report.ok
    summary.freed_bytes += report.freed_bytes
    summary.reclaimed_bytes_by_class = dict(getattr(report, "reclaimed_bytes_by_class", {}))
    summary.execution_skips.extend(getattr(report, "skipped", []))
    summary.execution_failures.extend(report.failures)
    summary.completed_with_issues = bool(getattr(report, "skipped", []) or report.failures)
    summary.active_release = getattr(report, "active_release", None)
    summary.rollback_available = getattr(report, "rollback_available", None)
    executed = set(report.executed)
    summary.logs_compressed += sum(
        candidate.canonical_identity in executed
        and candidate.category == "logs"
        and candidate.action == "compress"
        for candidate in actionable
    )
    summary.logs_deleted += sum(
        candidate.canonical_identity in executed
        and candidate.category == "logs"
        and candidate.action == "delete"
        for candidate in actionable
    )
    summary.attachments_deleted += sum(
        candidate.canonical_identity in executed and candidate.category == "attachments"
        for candidate in actionable
    )
    summary.orphan_processes_closed += sum(
        candidate.canonical_identity in executed
        and candidate.resource_kind == "browser_process_group"
        for candidate in actionable
    )
    summary.terminal_runtimes_retired += sum(
        candidate.canonical_identity in executed and candidate.resource_kind == "terminal_runtime"
        for candidate in actionable
    )
    summary.retirement_cleanups_reconciled += sum(
        candidate.canonical_identity in executed
        and candidate.resource_kind in {"retirement_cleanup", "workflow_authority"}
        for candidate in actionable
    )
    summary.ephemeral_resources_removed += sum(
        candidate.canonical_identity in executed
        and candidate.category == "ephemeral"
        and candidate.resource_kind != "browser_process_group"
        for candidate in actionable
    )
    summary.browser_revision_candidates += sum(
        candidate.category == "browser_cache" for candidate in actionable
    )
    summary.browser_revisions_removed += sum(
        candidate.canonical_identity in executed and candidate.category == "browser_cache"
        for candidate in actionable
    )
    summary.releases_removed += sum(
        candidate.canonical_identity in executed and candidate.category == "releases"
        for candidate in actionable
    )
    summary.cache_pruned += sum(
        candidate.canonical_identity in executed and candidate.category == "package_cache"
        for candidate in actionable
    )
    summary.worktrees_retired += sum(
        candidate.canonical_identity in executed
        and candidate.resource_kind in {"git_worktree", "session_workspace"}
        for candidate in actionable
    )
    summary.reproducible_caches_removed += sum(
        candidate.canonical_identity in executed and candidate.resource_kind == "reproducible_cache"
        for candidate in actionable
    )
    summary.build_artifacts_removed += sum(
        candidate.canonical_identity in executed and candidate.category == "build_artifact"
        for candidate in actionable
    )


def _finalize_housekeeping_summary(
    summary: HousekeepingSummary,
    *,
    root: Path,
    config: Mapping[str, Any],
    proc_root: Path,
    completed_at: float,
    write_status: bool = True,
) -> HousekeepingSummary:
    """Finish reconciliation and publish the ordinary bounded status document."""
    _reconcile_supervisor_context_roles(summary)
    _reconcile_writer_leases(summary)
    _reconcile_provider_executions(summary, proc_root=proc_root)
    _reconcile_legacy_terminal_authority(summary)
    _inventory_warnings(root, config, summary)
    _complete_housekeeping_summary(summary, config=config, completed_at=completed_at)
    if summary.ok and summary.mode in {"frequent", "weekly"}:
        _write_schedule_receipt(root, summary.mode, completed_at)
    if write_status:
        _write_status(root, summary)
    return summary


def _complete_housekeeping_summary(
    summary: HousekeepingSummary,
    *,
    config: Mapping[str, Any],
    completed_at: float,
) -> HousekeepingSummary:
    """Attach immutable timing, outcome, and post-run disk evidence."""
    disk = shutil.disk_usage(str(config["root"]) if sys.platform == "win32" else "/")
    root_disk = _root_disk_status(config, disk_usage=disk)
    summary.disk_after = disk.free
    summary.observed_disk_free_delta = summary.disk_after - summary.disk_before
    summary.post_disk_state = {
        "state": root_disk["state"],
        "used_percent": root_disk["used_percent"],
        "free_bytes": disk.free,
        "total_bytes": disk.total,
    }
    summary.completed_at = datetime.fromtimestamp(completed_at, timezone.utc).isoformat()
    if summary.started_at is not None:
        try:
            started = datetime.fromisoformat(summary.started_at).timestamp()
        except ValueError:
            started = completed_at
        summary.duration_seconds = round(max(0.0, completed_at - started), 3)
    summary.completed_with_issues = bool(
        summary.completed_with_issues
        or summary.warnings
        or summary.execution_skips
        or summary.execution_failures
    )
    summary.final_status = (
        "failed"
        if not summary.ok
        else (
            "preview"
            if summary.dry_run
            else "completed_with_issues" if summary.completed_with_issues else "completed"
        )
    )
    return summary


def _finalize_zero_work_housekeeping_summary(
    summary: HousekeepingSummary,
    *,
    root: Path,
    config: Mapping[str, Any],
    completed_at: float,
) -> HousekeepingSummary:
    """Publish a truthful no-op result without acquiring resource authority."""
    _complete_housekeeping_summary(summary, config=config, completed_at=completed_at)
    _write_status(root, summary)
    return summary


def _run_housekeeping_impl(
    *,
    config: Mapping[str, Any] | None = None,
    dry_run: bool,
    mode: str,
    now: float | None = None,
    proc_root: Path = Path("/proc"),
    scheduled: bool = False,
    expected_plan_id: str | None = None,
    privileged_cleanup_executor: Callable[..., Any] | None = None,
    _automatic_on_red: bool = False,
) -> HousekeepingSummary:
    if mode not in {"frequent", "weekly", "pressure", "full"}:
        raise ValueError("invalid housekeeping mode")
    if not dry_run and not scheduled and expected_plan_id is None:
        raise RuntimeError("HOUSEKEEPING_PLAN_REQUIRED")
    cfg = dict(config or load_operations_config())
    if scheduled:
        requested_mode = mode
        mode = _scheduled_effective_mode(requested_mode, cfg)
        if requested_mode == "frequent" and mode == "pressure":
            _automatic_on_red = True
    if mode in {"weekly", "pressure"} and not cfg.get("_housekeeping_heavy_slot"):
        from cli_agent_orchestrator.services.operations_service import acquire_heavy_slot

        with acquire_heavy_slot(cfg, recovery_safe=True):
            nested = dict(cfg)
            nested["_housekeeping_heavy_slot"] = True
            return _run_housekeeping_impl(
                config=nested,
                dry_run=dry_run,
                mode=mode,
                now=now,
                proc_root=proc_root,
                scheduled=scheduled,
                expected_plan_id=expected_plan_id,
                _automatic_on_red=_automatic_on_red,
            )
    root = Path(str(cfg["root"]))
    lock_dir = Path(str(cfg["lock_dir"]))
    lock_dir.mkdir(parents=True, exist_ok=True)
    summary = HousekeepingSummary(
        dry_run=dry_run,
        mode=mode,
        full_cleanup=mode == "full",
    )
    current = time.time() if now is None else now
    summary.started_at = datetime.fromtimestamp(current, timezone.utc).isoformat()
    started_monotonic = time.monotonic()
    with (
        _housekeeping_execution_lock(lock_dir),
        _full_cleanup_execution_fence(cfg) if mode == "full" else nullcontext(),
    ):
        from cli_agent_orchestrator.services.full_cleanup_operation_service import (
            require_no_active_full_cleanup_operation,
        )

        require_no_active_full_cleanup_operation()
        if _automatic_on_red:
            root_disk = _root_disk_status(cfg)
            if root_disk["state"] not in {"RED", "CRITICAL"}:
                summary.disk_before = int(root_disk["free_bytes"])
                summary.execution_skips.append(
                    {
                        "candidate": "root_disk:/",
                        "reason_code": "ROOT_DISK_PRESSURE_CLEARED",
                    }
                )
                return _finalize_zero_work_housekeeping_summary(
                    summary,
                    root=root,
                    config=cfg,
                    completed_at=(
                        time.time()
                        if now is None
                        else current + max(0.0, time.monotonic() - started_monotonic)
                    ),
                )
        if mode == "full":
            summary.idle_gate = full_cleanup_idle_gate(cfg)
            if not summary.idle_gate["eligible"]:
                raise RuntimeError(str(summary.idle_gate["reason_code"]))
        settings = get_housekeeping_settings(cfg)
        if scheduled and mode != "pressure":
            due, schedule_warning = _scheduled_mode_due(
                root, mode, settings["schedule"], now=current
            )
            if schedule_warning:
                summary.warnings.append(schedule_warning)
            if not due:
                summary.warnings.append("schedule_not_due")
                summary.disk_before = shutil.disk_usage("/").free
                return _complete_housekeeping_summary(
                    summary,
                    config=cfg,
                    completed_at=(
                        time.time()
                        if now is None
                        else current + max(0.0, time.monotonic() - started_monotonic)
                    ),
                )
        summary.disk_before = shutil.disk_usage("/").free
        from cli_agent_orchestrator.services.housekeeping.executor import (
            execute_plan,
        )

        plan = plan_housekeeping(config=cfg, mode=mode, now=current, proc_root=proc_root)
        if expected_plan_id is not None and plan.plan_id != expected_plan_id:
            raise RuntimeError("HOUSEKEEPING_PLAN_CHANGED")
        actionable = _prepare_housekeeping_summary(summary, plan)
        if not dry_run:
            if mode == "full" and privileged_cleanup_executor is not None:
                durable_summary = privileged_cleanup_executor(
                    plan=plan,
                    config=cfg,
                    settings=settings,
                    proc_root=proc_root,
                )
                if not isinstance(durable_summary, HousekeepingSummary):
                    raise RuntimeError("FULL_CLEANUP_HELPER_RESPONSE_INVALID")
                if durable_summary.plan_id != plan.plan_id:
                    raise RuntimeError("HOUSEKEEPING_REPORT_PLAN_MISMATCH")
                return durable_summary
            else:
                report = execute_plan(
                    plan,
                    config=cfg,
                    open_inventory=lambda: _runtime_open_paths_inventory(cfg, proc_root),
                    settings=settings,
                    proc_root=proc_root,
                    full_cleanup=mode == "full",
                    lifecycle_fence_held=mode == "full",
                )
            _apply_execution_report_to_summary(summary, report, actionable)
        if not dry_run:
            return _finalize_housekeeping_summary(
                summary,
                root=root,
                config=cfg,
                proc_root=proc_root,
                completed_at=(
                    time.time()
                    if now is None
                    else current + max(0.0, time.monotonic() - started_monotonic)
                ),
            )
        _inventory_warnings(root, cfg, summary)
        return _complete_housekeeping_summary(
            summary,
            config=cfg,
            completed_at=(
                time.time()
                if now is None
                else current + max(0.0, time.monotonic() - started_monotonic)
            ),
        )


def run_housekeeping(
    *,
    config: Mapping[str, Any] | None = None,
    dry_run: bool,
    mode: str,
    now: float | None = None,
    proc_root: Path = Path("/proc"),
    scheduled: bool = False,
    expected_plan_id: str | None = None,
    privileged_cleanup_executor: Callable[..., Any] | None = None,
) -> HousekeepingSummary:
    """Run maintenance and persist exactly one bounded non-preview history row."""
    started = time.time() if now is None else now
    try:
        if sys.platform == "win32":
            from .housekeeping.windows import run

            if mode != "frequent":
                raise RuntimeError("HOUSEKEEPING_UNSUPPORTED_PLATFORM")
            summary = run(
                config or load_operations_config(),
                dry_run=dry_run,
                scheduled=scheduled,
                expected_plan_id=expected_plan_id,
                now=now,
            )
            if summary.final_status == "skipped":
                return summary
        else:
            summary = _run_housekeeping_impl(
                config=config,
                dry_run=dry_run,
                mode=mode,
                now=now,
                proc_root=proc_root,
                scheduled=scheduled,
                expected_plan_id=expected_plan_id,
                privileged_cleanup_executor=privileged_cleanup_executor,
            )
    except Exception as exc:
        if not dry_run:
            from cli_agent_orchestrator.clients.database import record_housekeeping_run

            completed = time.time()
            record_housekeeping_run(
                {
                    "ok": False,
                    "dry_run": False,
                    "mode": mode,
                    "full_cleanup": mode == "full",
                    "started_at": datetime.fromtimestamp(started, timezone.utc).isoformat(),
                    "completed_at": datetime.fromtimestamp(completed, timezone.utc).isoformat(),
                    "duration_seconds": round(max(0.0, completed - started), 3),
                    "final_status": "failed",
                    "freed_bytes": 0,
                    "completed_with_issues": True,
                    "warnings": [f"run_failed:{type(exc).__name__}"],
                    "execution_failures": [{"reason_code": str(exc)[:256]}],
                }
            )
        raise
    if not dry_run:
        from cli_agent_orchestrator.clients.database import record_housekeeping_run

        record_housekeeping_run(summary.as_dict())
    return summary


def _render_cli_value(value: Any) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, list) and all(isinstance(item, str) for item in value):
        return ",".join(value)
    if value is None:
        return ""
    if isinstance(value, (dict, list)):
        return json.dumps(value, sort_keys=True, separators=(",", ":"))
    return str(value)


def housekeeping_main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="threadcells-housekeeping")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--mode", choices=("frequent", "weekly", "pressure"), default="frequent")
    parser.add_argument(
        "--plan-id",
        help="content-addressed plan ID from an inspected --dry-run",
    )
    parser.add_argument("--json", action="store_true")
    parser.add_argument(
        "--scheduled",
        action="store_true",
        help="honour the canonical persisted schedule before running",
    )
    args = parser.parse_args(argv)
    if sys.platform == "win32" and not args.dry_run:
        # Only the server owns the native terminal inventory and desktop consent.
        print("Use Settings > Maintenance in the running Windows app")
        return 1
    invoked_at = time.time()
    try:
        summary = run_housekeeping(
            dry_run=args.dry_run,
            mode=args.mode,
            scheduled=args.scheduled,
            expected_plan_id=args.plan_id,
        )
    except Exception as exc:
        if args.scheduled and str(exc) == "HOUSEKEEPING_BUSY":
            print("HOUSEKEEPING_SKIPPED reason=HOUSEKEEPING_BUSY")
            return 0
        try:
            config = load_operations_config()
            failed = HousekeepingSummary(ok=False, dry_run=args.dry_run, mode=args.mode)
            failed.started_at = datetime.fromtimestamp(invoked_at, timezone.utc).isoformat()
            failed.disk_before = shutil.disk_usage("/").free
            failed.warnings.append(f"{type(exc).__name__}:{exc}")
            _complete_housekeeping_summary(
                failed,
                config=config,
                completed_at=time.time(),
            )
            if not args.dry_run and str(exc) not in {
                "HOUSEKEEPING_PLAN_REQUIRED",
                "HOUSEKEEPING_PLAN_CHANGED",
            }:
                _write_status(Path(str(config["root"])), failed)
        except Exception:
            pass
        print(f"HOUSEKEEPING_FAILED error={type(exc).__name__}:{exc}")
        return 1
    data = summary.as_dict()
    if args.json:
        print(json.dumps(data, sort_keys=True, separators=(",", ":")))
    else:
        print("HOUSEKEEPING_OK" if summary.ok else "HOUSEKEEPING_FAILED")
        for key, value in data.items():
            if key != "ok":
                rendered = _render_cli_value(value)
                print(f"{key}={rendered}")
    return 0 if summary.ok else 1

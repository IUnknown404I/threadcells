"""Native desktop maintenance. Never dispatch Windows paths to the Linux executor."""

from __future__ import annotations

import asyncio
import logging
import re
import shutil
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import TYPE_CHECKING, Any, Mapping

if TYPE_CHECKING:
    from ..housekeeping_service import HousekeepingSummary

from .models import HousekeepingPlan, finalize_plan

RETENTION = {"logs": 10080, "ephemeral": 1440, "worktrees": 10080}


def defaults() -> dict[str, Any]:
    return {
        "schema_version": 1,
        "schedule": {"enabled": "off", "frequent": "6h"},
        "policy": {
            # External editors do not participate in the app's lifecycle locks.
            key: {"enabled": key != "worktrees", "retain_minutes": minutes}
            for key, minutes in RETENTION.items()
        },
    }


def validate(values: Mapping[str, Any]) -> dict[str, Any]:
    schedule = values.get("schedule")
    policy = values.get("policy")
    if (
        values.get("schema_version", 1) != 1
        or not isinstance(policy, dict)
        or policy.keys() != RETENTION.keys()
    ):
        raise ValueError("Invalid desktop maintenance policy")
    if (
        not isinstance(schedule, dict)
        or set(schedule) != {"frequent", "enabled"}
        or schedule["enabled"] not in ("on", "off")
    ):
        raise ValueError("Invalid desktop schedule")
    interval = schedule["frequent"]
    if (
        not isinstance(interval, str)
        or not re.fullmatch(r"[1-9][0-9]{0,3}[mhd]", interval)
        or not 15 <= int(interval[:-1]) * {"m": 1, "h": 60, "d": 1440}[interval[-1]] <= 525600
    ):
        raise ValueError("Invalid maintenance interval")
    for key, item in policy.items():
        if (
            not isinstance(item, dict)
            or set(item) != {"enabled", "retain_minutes"}
            or type(item["enabled"]) is not bool
        ):
            raise ValueError("Invalid maintenance class")
        minutes = item["retain_minutes"]
        if (
            type(minutes) is not int
            or not (1440 if key == "worktrees" else 60) <= minutes <= 525600
        ):
            raise ValueError("Invalid retention period")
    return {"schema_version": 1, "policy": policy, "schedule": schedule}


def settings() -> dict[str, Any]:
    from cli_agent_orchestrator.clients.database import (
        ensure_housekeeping_settings,
        update_housekeeping_settings,
    )

    from .models import DEFAULT_POLICY

    stored = ensure_housekeeping_settings(defaults())
    # Earlier previews seeded the Linux policy, even on unsupported Windows hosts.
    if set(stored["policy"]) == set(DEFAULT_POLICY):
        stored = update_housekeeping_settings(defaults(), actor="migration:desktop-maintenance-v1")
    return validate(stored)


def build(root: Path, current: float, policy: dict[str, Any]) -> HousekeepingPlan:
    if sys.platform != "win32":
        raise RuntimeError("HOUSEKEEPING_UNSUPPORTED_PLATFORM")
    from . import windows_files, windows_worktrees

    files = windows_files.inventory(root, now=current, policy=policy)
    warnings: list[str] = []
    if policy["worktrees"]["enabled"]:
        trees, warnings = windows_worktrees.plan_windows_worktrees(
            dict(home=str(root), now=current, policy=policy)
        )
        files.extend(trees)
    return finalize_plan(
        generated_at=current, mode="frequent", root=root, candidates=files, warnings=warnings
    )


def run(
    cfg: Mapping[str, Any],
    *,
    dry_run: bool,
    scheduled: bool,
    expected_plan_id: str | None,
    now: float | None,
) -> HousekeepingSummary:
    from .. import housekeeping_service as service

    if sys.platform != "win32":
        raise RuntimeError("HOUSEKEEPING_UNSUPPORTED_PLATFORM")
    from . import windows_files, windows_worktrees

    root = Path(str(cfg["root"]))
    with service.housekeeping_mutation_fence(cfg):
        values = settings()
        current = time.time() if now is None else now
        schedule = values["schedule"]
        if scheduled and (
            schedule["enabled"] != "on"
            or not service._scheduled_mode_due(root, "frequent", schedule, now=current)[0]
        ):
            return service.HousekeepingSummary(dry_run=dry_run, final_status="skipped")
        if not scheduled and not dry_run and not expected_plan_id:
            raise RuntimeError("HOUSEKEEPING_PLAN_REQUIRED")
        summary = service.HousekeepingSummary(
            dry_run=dry_run,
            started_at=datetime.fromtimestamp(current, timezone.utc).isoformat(),
            disk_before=shutil.disk_usage(root).free,
        )
        plan = build(root, current, values["policy"])
        if expected_plan_id is not None and plan.plan_id != expected_plan_id:
            raise RuntimeError("HOUSEKEEPING_PLAN_CHANGED")
        items = service._prepare_housekeeping_summary(summary, plan)
        if scheduled and not dry_run:
            # Persist admission first so a crashed or interrupted run cannot loop every minute.
            service._write_schedule_receipt(root, "frequent", current)
        if not dry_run:
            for item in items:
                try:
                    if item.action == "retire" and item.resource_kind == "git_worktree":
                        with service._full_cleanup_execution_fence(cfg):
                            windows_worktrees.execute_windows_worktree(
                                item, dict(home=str(root), now=current, policy=values["policy"])
                            )
                        summary.worktrees_retired += 1
                        reclaimed = item.estimated_reclaim_bytes
                    elif item.action == "delete" and item.category in ("logs", "ephemeral"):
                        reclaimed = windows_files.delete(root, item)
                        if item.category == "logs":
                            summary.logs_deleted += 1
                        else:
                            summary.ephemeral_resources_removed += 1
                    else:
                        raise RuntimeError("UNSUPPORTED_ACTION")
                    summary.freed_bytes += reclaimed
                    totals = summary.reclaimed_bytes_by_class
                    totals[item.category] = totals.get(item.category, 0) + reclaimed
                except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
                    reason = (
                        str(exc)
                        if isinstance(exc, RuntimeError)
                        and re.fullmatch("[A-Z0-9_]{1,80}", str(exc))
                        else "HOUSEKEEPING_RESOURCE_UNAVAILABLE"
                    )
                    summary.execution_skips.append(
                        {"candidate": item.canonical_identity, "reason_code": reason}
                    )
        completed = time.time() if now is None else now
        return service._complete_housekeeping_summary(summary, config=cfg, completed_at=completed)


def tick() -> None:
    from cli_agent_orchestrator.clients.database import get_housekeeping_settings
    from cli_agent_orchestrator.constants import CAO_HOME_DIR

    from .. import housekeeping_service as service

    try:
        values = get_housekeeping_settings()
    except RuntimeError:
        values = settings()
    if (
        values["schedule"].get("enabled") == "on"
        and service._scheduled_mode_due(
            CAO_HOME_DIR, "frequent", values["schedule"], now=time.time()
        )[0]
    ):
        service.run_housekeeping(dry_run=False, scheduled=True, mode="frequent")


async def scheduler(stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            await asyncio.wait_for(stop.wait(), timeout=60)
        except asyncio.TimeoutError:
            try:
                await asyncio.to_thread(tick)
            except Exception:
                logging.getLogger(__name__).exception("Desktop maintenance poll failed")

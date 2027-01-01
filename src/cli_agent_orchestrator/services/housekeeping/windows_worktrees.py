"""Windows retirement of completed ThreadCells child checkouts under the desktop state root."""

from __future__ import annotations

import json
import os
import stat
import sys
import time
from pathlib import Path
from typing import Any, Mapping

from cli_agent_orchestrator.clients import database as db
from cli_agent_orchestrator.services import managed_worktree_service as managed

from .models import HousekeepingCandidate, resource_fingerprint
from .worktrees import WorktreeAuthority, authority_inventory, remove_worktree

if sys.platform == "win32":
    from cli_agent_orchestrator.clients.windows_terminal import native_terminals
    from cli_agent_orchestrator.utils.windows_files import directory_guard

    class _Protected(RuntimeError):
        """A stable public reason to preserve one checkout."""

    def _eligibility(child: str, cutoff: float) -> tuple[dict[str, Any], dict[str, str]]:
        """Mirror the retirement claim's read-only gates, including interrupted cleanup."""
        with db.SessionLocal() as session:
            terminal = session.get(db.TerminalModel, child)
            if terminal is None or terminal.runtime_lifecycle != "exited":
                raise _Protected("ACTIVE_TERMINAL_WORKTREE")
            if terminal.managed_worktree_kind not in ("task", "reviewer"):
                raise _Protected("DURABLE_WORK_CONTEXT")
            if terminal.writable_work_context_id or not db._workspace_accepts_new_work(
                session, child
            ):
                raise _Protected("DURABLE_WORK_CONTEXT")
            if terminal.runtime_operation_kind or session.get(
                db.ProviderExecutionLeaseModel, child
            ):
                raise _Protected("PROVIDER_EXECUTION_ACTIVE")
            assignment = db._latest_child_assignment(session, child)
            if (
                assignment is None
                or assignment.retirement_cleanup_completed_at is not None
                or assignment.review_superseded_at is not None
                or (
                    assignment.retirement_claim_token
                    and not assignment.retirement_exit_dispatched_at
                )
            ):
                raise _Protected("RETIREMENT_AUTHORITY_UNKNOWN")
            kind = "handoff" if assignment.status.startswith("handoff_") else "assign"
            result = db._completed_retirement_result(session, assignment, kind)
            if result is None or result.finalized_at is None:
                raise _Protected("RETIREMENT_RESULT_UNCONFIRMED")
            if kind == "handoff":
                if not db._handoff_retirement_eligible(session, assignment, terminal)[0]:
                    raise _Protected("RETIREMENT_RESULT_UNCONFIRMED")
            elif (
                assignment.status != db.ChildAssignmentStatus.RESULT_ACKNOWLEDGED.value
                or db._reviewer_reuse_window_open(session, assignment, terminal)
            ):
                raise _Protected("RETIREMENT_RESULT_UNCONFIRMED")
            workflow = db._open_workflow(session, child, create=False)
            if (
                workflow is None
                or workflow.status != db.WORKFLOW_TERMINAL
                or session.query(db.ChildAssignmentModel.id)
                .filter(
                    db.ChildAssignmentModel.parent_terminal_id == child,
                    db.ChildAssignmentModel.status.in_(db._active_child_assignment_statuses()),
                )
                .first()
            ):
                raise _Protected("ACTIVE_OR_RECOVERY_WORKFLOW")
            if (
                terminal.runtime_exited_at is None
                or max(result.finalized_at.timestamp(), terminal.runtime_exited_at.timestamp())
                > cutoff
            ):
                raise _Protected("WORKTREE_RETENTION")
            encoded = db._exact_retirement_cleanup_intent(
                terminal, legacy_completed_at=assignment.retirement_completed_at
            )
            if not encoded or assignment.retirement_cleanup_intent not in (None, encoded):
                raise _Protected("RETIREMENT_CLEANUP_IDENTITY_UNPROVEN")
            return json.loads(encoded), {
                "child": child,
                "parent": assignment.parent_terminal_id,
                "kind": kind,
                "assignment": str(assignment.id),
                "result": result.id,
            }

    def _size(path: Path) -> int:
        """Reject reparse points, external hard links and incomplete inventories."""
        pending = [path]
        deadline = time.monotonic() + 20
        total = 0
        while pending:
            with (
                directory_guard(pending.pop(), owned=True) as folder,
                os.scandir(folder) as entries,
            ):
                for item in entries:
                    if time.monotonic() > deadline:
                        raise _Protected("WORKTREE_SIZE_INVENTORY_UNKNOWN")
                    info = Path(item.path).lstat()
                    if info.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                        raise _Protected("WORKTREE_PATH_INVALID")
                    if stat.S_ISDIR(info.st_mode):
                        pending.append(Path(item.path))
                    elif stat.S_ISREG(info.st_mode) and info.st_nlink == 1:
                        total += info.st_size
                    else:
                        raise _Protected("WORKTREE_PATH_INVALID")
        return total

    def _git_status(path: Path, intent: dict[str, Any]) -> tuple[dict[str, Any], dict[str, str]]:
        if any(
            os.environ.get(k)
            for k in ("GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE")
        ):
            raise _Protected("WORKTREE_GIT_IDENTITY_UNKNOWN")
        if not path.exists():
            # A crash may have happened after Git removal but before the
            # retirement commit. Never infer a claim from absence alone.
            pending = db.get_child_retirement_cleanup_intent(intent["id"])
            if not pending or not pending["claim_token"] or pending["intent"] != intent:
                raise _Protected("RETIREMENT_AUTHORITY_UNKNOWN")
            status = managed.managed_worktree_status(intent)
            if not status.get("safe") or not status.get("absent"):
                raise _Protected("WORKTREE_GIT_IDENTITY_UNKNOWN")
            return status, {"common_dir": status["git_common_dir"], "absent": "true"}
        # Before running Git inside a checkout, establish its registration
        # from the source repository. Never follow a substituted .git file.
        source = Path(intent["managed_worktree_source"])
        common = Path(managed._repository_authority(source)["git_common_dir"])
        admin = common / "worktrees" / path.name
        _size(admin)
        if not managed._worktree_registration_link_matches(path, admin):
            raise _Protected("WORKTREE_GIT_IDENTITY_UNKNOWN")
        # Plain git status overlooks ignored files as well as assume-unchanged
        # and skip-worktree entries. Git removal would discard those too.
        flags = ("--no-optional-locks", "-c", "core.fsmonitor=false")
        dirty = managed._bounded_git_output(
            *flags,
            "status",
            "--porcelain",
            "--ignored=matching",
            "--untracked-files=all",
            "--ignore-submodules=none",
            cwd=path,
            maximum_bytes=1024 * 1024,
        )
        if dirty:
            raise _Protected("WORKTREE_DIRTY")
        index = managed._bounded_git_output(
            *flags, "ls-files", "-v", "-z", cwd=path, maximum_bytes=16 * 1024 * 1024
        )
        if any(entry and not entry.startswith("H ") for entry in index.split("\0")):
            raise _Protected("WORKTREE_DIRTY")
        status = managed.managed_worktree_status(intent)
        if (
            not status.get("safe")
            or not status.get("registered")
            or not status.get("clean")
            or status["branch"] != intent["managed_worktree_branch"]
            or (status["kind"] == "reviewer" and status["commit"] != status["expected_commit"])
        ):
            raise _Protected("WORKTREE_GIT_IDENTITY_UNKNOWN")
        if Path(status["git_common_dir"]) != common or Path(status["git_dir"]) != admin:
            raise _Protected("WORKTREE_GIT_IDENTITY_UNKNOWN")
        # A private task branch is not evidence of integration.
        for ref in ("refs/heads/main", "refs/heads/master"):
            target = managed._owned_ref_object(source, ref)
            if not target:
                continue
            if (
                managed._git(
                    "--no-replace-objects",
                    "merge-base",
                    "--is-ancestor",
                    status["commit"],
                    target,
                    cwd=source,
                    check=False,
                ).returncode
                == 0
            ):
                return status, {
                    "common_dir": str(common),
                    "head": status["commit"],
                    "durable_ref": ref,
                    "durable_ref_target": target,
                }
            break
        raise _Protected("WORKTREE_HEAD_NOT_DURABLE")

    def _candidate(
        path: Path, owners: list[str], authority: WorktreeAuthority, cutoff: float, live: bool
    ) -> HousekeepingCandidate:
        reason = authority.reason(path) or ("ACTIVE_TERMINAL_WORKTREE" if live else None)
        size = 0
        details: dict[str, Any] = {"path": str(path)}
        attributes: dict[str, str] = {}
        try:
            if reason:
                raise _Protected(reason)
            if len(owners) != 1:
                raise _Protected("WORKTREE_AUTHORITY_INVENTORY_UNKNOWN")
            intent, attributes = _eligibility(owners[0], cutoff)
            source = Path(intent["managed_worktree_source"])
            if path != Path(intent["launch_worktree"]) or not managed._safe_windows_target(path):
                raise _Protected("WORKTREE_PATH_INVALID")
            with directory_guard(source), directory_guard(path.parent, owned=True):
                if managed._redirected(source / ".git") or path != managed._managed_path(
                    source.resolve(strict=True), intent["id"], intent["managed_worktree_kind"]
                ):
                    raise _Protected("WORKTREE_PATH_INVALID")
                if path.exists():
                    size = _size(path)
                status, refs = _git_status(path, intent)
            attributes.update(refs)
            details.update(intent=intent, status=status, refs=attributes)
        except _Protected as exc:
            reason = str(exc)
        except Exception:
            reason = "WORKTREE_INVENTORY_UNKNOWN"
        return HousekeepingCandidate(
            category="worktrees",
            path=str(path),
            canonical_identity=f"worktrees:{path}",
            fingerprint=resource_fingerprint(details),
            bytes=size,
            estimated_reclaim_bytes=0 if reason else size,
            action="preserve" if reason else "retire",
            retention_reason=reason or "clean_inactive_head_durable",
            protection_reason=reason,
            resource_kind="git_worktree",
            attributes=tuple(sorted(attributes.items())),
        )

    def _inventory(
        config: Mapping[str, Any],
        target: Path | None = None,
    ) -> tuple[list[HousekeepingCandidate], list[str]]:
        """Only inspect direct managed checkouts, never arbitrary user repositories."""
        rule = config.get("policy", {}).get("worktrees", {})
        if not rule.get("enabled", True):
            return [], []
        cutoff = config.get("now", time.time()) - 60 * max(1440, rule.get("retain_minutes", 10080))
        root = Path(config["home"]) / "worktrees"
        if root != managed.MANAGED_WORKTREE_DIR:
            return [], ["worktree_root_invalid"]
        if not root.exists() and not managed._redirected(root):
            return [], []
        try:
            authority = authority_inventory()
            owners: dict[Path, list[str]] = {}
            for row in db.list_all_terminals():
                if row.get("launch_worktree"):
                    owners.setdefault(Path(row["launch_worktree"]), []).append(row["id"])
            paths: set[Path] = set()
            with directory_guard(root, owned=True):
                if target is not None:
                    if target.parent.parent != root:
                        return [], ["worktree_root_invalid"]
                    paths.add(target)
                else:
                    for group in root.iterdir():
                        with directory_guard(group, owned=True):
                            paths.update(group.iterdir())
                    for pending in db.list_pending_child_retirement_cleanups():
                        location = pending["intent"].get("launch_worktree")
                        if (
                            pending["claim_token"]
                            and location
                            and Path(location).parent.parent == root
                        ):
                            paths.add(Path(location))
            live = bool(native_terminals.live_count())
            return [
                _candidate(path, owners.get(path, []), authority, cutoff, live)
                for path in sorted(paths)
            ], list(authority.warnings)
        except Exception:
            return [], ["worktree_authority_inventory_uncertain"]

    def plan_windows_worktrees(
        config: Mapping[str, Any],
    ) -> tuple[list[HousekeepingCandidate], list[str]]:
        return _inventory(config)

    def execute_windows_worktree(
        candidate: HousekeepingCandidate, config: Mapping[str, Any]
    ) -> None:
        """Revalidate under the caller's lifecycle fence and claim exact post-exit cleanup."""
        if candidate.action != "retire" or candidate.protection_reason:
            raise RuntimeError("WORKTREE_NOT_RETIRABLE")
        path = Path(candidate.path)
        if _inventory(config, path)[0] != [candidate]:
            raise RuntimeError("WORKTREE_AUTHORITY_CHANGED")
        attrs = dict(candidate.attributes)
        parent, child, kind = attrs["parent"], attrs["child"], attrs["kind"]
        claim = db.claim_completed_child_retirement(
            parent, child, kind, require_exited_runtime=True
        )
        token = claim.get("claim_token")
        if not claim.get("eligible") or not token:
            raise RuntimeError("RETIREMENT_AUTHORITY_UNKNOWN")
        state = db.get_child_retirement_cleanup_intent(child, token)
        if not state or state["cleanup_completed"]:
            raise RuntimeError("RETIREMENT_AUTHORITY_UNKNOWN")
        with directory_guard(path.parent, owned=True), directory_guard(Path(attrs["common_dir"])):
            if _inventory(config, path)[0] != [candidate]:
                raise RuntimeError("WORKTREE_AUTHORITY_CHANGED")
            if attrs.get("absent") != "true":
                remove_worktree(candidate, prune=False)
        if not db.complete_child_retirement(child, token, state["intent"], kind):
            raise RuntimeError("RETIREMENT_CLEANUP_FINALIZATION_NOT_CONFIRMED")

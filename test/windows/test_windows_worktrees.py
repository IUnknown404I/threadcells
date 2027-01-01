"""Real Git on disposable NTFS paths and private SQLite authority records."""

import subprocess
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from cli_agent_orchestrator.clients import database as db
from cli_agent_orchestrator.services import managed_worktree_service as managed

if sys.platform != "win32":
    pytest.skip("Windows file handles required", allow_module_level=True)

from cli_agent_orchestrator.services.housekeeping.windows_worktrees import (
    execute_windows_worktree,
    plan_windows_worktrees,
)

CHILD = "aabb1234"


def test_fresh_install_has_no_worktree_root(tmp_path, monkeypatch):
    root = tmp_path / "worktrees"
    monkeypatch.setattr(managed, "MANAGED_WORKTREE_DIR", root)
    assert plan_windows_worktrees({"home": str(tmp_path)}) == ([], [])
    assert not root.exists()


def git(folder, *args):
    return subprocess.run(["git", "-C", str(folder), *args], check=True, capture_output=True).stdout


@pytest.fixture
def checkout(tmp_path, monkeypatch, request):
    engine = create_engine(f"sqlite:///{tmp_path / 'private.db'}")
    request.addfinalizer(engine.dispose)
    monkeypatch.setattr(db, "engine", engine)
    monkeypatch.setattr(db, "SessionLocal", sessionmaker(bind=engine))
    db.Base.metadata.create_all(engine)
    monkeypatch.setattr(managed, "MANAGED_WORKTREE_DIR", tmp_path / "worktrees")
    monkeypatch.setenv("GIT_CONFIG_NOSYSTEM", "1")
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", "nul")
    source = tmp_path / "Репозиторий"
    source.mkdir()
    git(source, "init", "-q", "-b", "main")
    git(source, "config", "user.email", "qa@example.invalid")
    git(source, "config", "user.name", "QA")
    (source / "sample").write_text("base")
    (source / ".gitignore").write_text("ignored\n")
    git(source, "add", ".")
    git(source, "commit", "-qm", "base")
    kind = getattr(request, "param", "task")
    tree = managed.create_managed_worktree(str(source), CHILD, kind)
    old = datetime.now() - timedelta(days=10)
    with db.SessionLocal() as session:
        session.add(
            db.TerminalModel(
                id=CHILD,
                tmux_session="test",
                tmux_window="test",
                provider="codex",
                runtime_lifecycle="exited",
                runtime_exited_at=old,
                launch_worktree=tree.path,
                managed_worktree_source=tree.source,
                managed_worktree_kind=tree.kind,
                managed_worktree_branch=tree.branch,
                managed_worktree_commit=tree.commit,
            )
        )
        session.add(db.WorkflowModel(root_terminal_id=CHILD, status="terminal"))
        relation = db.ChildAssignmentModel(
            child_terminal_id=CHILD,
            parent_terminal_id="parent",
            status="result_acknowledged",
        )
        session.add(relation)
        session.flush()
        session.add(
            db.DelegationResultModel(
                id="result",
                child_assignment_id=relation.id,
                schema_version=1,
                delegation_kind="assign",
                parent_terminal_id="parent",
                child_terminal_id=CHILD,
                authorship="child_terminal_capture",
                status="complete",
                finalized_at=old,
            )
        )
        session.commit()
    return {"home": str(tmp_path), "now": time.time()}, source, Path(tree.path)


def candidate(config):
    items, warnings = plan_windows_worktrees(config)
    assert not warnings
    assert len(items) == 1
    return items[0]


@pytest.mark.parametrize("checkout", ["task", "reviewer"], indirect=True)
def test_retire_only_managed_checkout_keep_result_source_and_branch(checkout):
    config, source, path = checkout
    planned = candidate(config)
    assert planned.action == "retire", planned
    assert planned.estimated_reclaim_bytes > 0
    assert path.is_dir() and not db.get_child_retirement_cleanup_intent(CHILD)
    execute_windows_worktree(planned, config)
    assert not path.exists()
    assert (source / "sample").read_text() == "base"
    assert db.get_child_retirement_cleanup_intent(CHILD)["retirement_completed"]
    if path.name.startswith("task"):
        assert git(source, "rev-parse", "refs/heads/cao/task/" + CHILD) == git(
            source, "rev-parse", "HEAD"
        )
    assert not git(source, "for-each-ref", "refs/threadcells/housekeeping-pins")
    assert plan_windows_worktrees(config) == ([], [])


@pytest.mark.parametrize(
    "mutation",
    [
        "ignored",
        "dirty",
        "untracked",
        "unmerged",
        "assumed",
        "junction",
        "marker",
        "active",
        "result",
        "lease",
    ],
)
def test_preview_and_stale_execution_protect_changed_worktree(checkout, mutation):
    config, source, path = checkout
    planned = candidate(config)
    assert planned.action == "retire", planned
    if mutation == "junction":
        subprocess.run(
            ["cmd.exe", "/c", "mklink", "/J", str(path / "redirect"), str(source)],
            check=True,
            capture_output=True,
        )
    elif mutation == "marker":
        with (path / ".git").open("r+", encoding="utf-8") as marker:
            marker.write(f"gitdir: {source.as_posix()}/.git\n")
            marker.truncate()
    elif mutation in ("ignored", "untracked"):
        (path / mutation).write_text("retain")
    elif mutation in ("dirty", "assumed", "unmerged"):
        if mutation == "assumed":
            git(path, "update-index", "--assume-unchanged", "sample")
        (path / "sample").write_text("retain")
        if mutation == "unmerged":
            git(path, "commit", "-qam", "unique work")
    else:
        with db.SessionLocal() as session:
            if mutation == "active":
                session.get(db.TerminalModel, CHILD).runtime_lifecycle = "running"
            elif mutation == "lease":
                session.add(
                    db.WorktreeWriterLeaseModel(terminal_id=CHILD, canonical_worktree=str(path))
                )
            elif mutation == "result":
                session.get(db.DelegationResultModel, "result").status = "incomplete"
            session.commit()
    current = candidate(config)
    assert current.action == "preserve" and current.estimated_reclaim_bytes == 0
    if mutation in ("ignored", "dirty", "untracked", "assumed"):
        assert current.protection_reason == "WORKTREE_DIRTY"
    if mutation == "unmerged":
        assert current.protection_reason == "WORKTREE_HEAD_NOT_DURABLE"
    if mutation == "marker":
        assert current.protection_reason == "WORKTREE_GIT_IDENTITY_UNKNOWN"
    with pytest.raises(RuntimeError, match="WORKTREE_AUTHORITY_CHANGED"):
        execute_windows_worktree(planned, config)
    assert path.is_dir() and (source / "sample").read_text() == "base"
    assert not db.get_child_retirement_cleanup_intent(CHILD)


def test_retention_and_disabled_policy(checkout):
    config, _, _ = checkout
    config["policy"] = {"worktrees": {"retain_minutes": 11 * 1440}}
    assert candidate(config).protection_reason == "WORKTREE_RETENTION"
    config["policy"]["worktrees"]["enabled"] = False
    assert plan_windows_worktrees(config) == ([], [])


def test_restart_after_git_removal_only_finishes_the_same_retirement(checkout, monkeypatch):
    config, source, path = checkout
    planned = candidate(config)
    with monkeypatch.context() as patch:
        patch.setattr(db, "complete_child_retirement", lambda *args: False)
        with pytest.raises(RuntimeError, match="FINALIZATION_NOT_CONFIRMED"):
            execute_windows_worktree(planned, config)
    assert not path.exists()
    retry = candidate(config)
    assert retry.estimated_reclaim_bytes == 0 and retry.action == "retire"
    execute_windows_worktree(retry, config)
    assert db.get_child_retirement_cleanup_intent(CHILD)["retirement_completed"]
    assert (source / "sample").read_text() == "base"
    assert plan_windows_worktrees(config) == ([], [])


def test_unowned_checkout_is_preserved_and_never_blocks_targeted_revalidation(checkout):
    config, source, path = checkout
    planned = candidate(config)
    unrelated = path.parent / "unknown"
    unrelated.mkdir()
    (unrelated / "private.txt").write_text("retain")
    items, warnings = plan_windows_worktrees(config)
    assert not warnings
    assert [item.action for item in items if item.path == str(unrelated)] == ["preserve"]
    execute_windows_worktree(planned, config)
    assert (unrelated / "private.txt").read_text() == "retain"

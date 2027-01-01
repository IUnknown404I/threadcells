from __future__ import annotations

import uuid
from datetime import datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from cli_agent_orchestrator.clients import database

OLD_ID = "a11ce001"
WRITER_GENERATION = "a" * 32
RUNTIME_GENERATION = "11111111-1111-4111-8111-111111111111"


@pytest.fixture()
def takeover_db(monkeypatch, tmp_path, request):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'takeover.db'}",
        connect_args={"check_same_thread": False},
    )
    database.Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine)
    monkeypatch.setattr(database, "engine", engine)
    monkeypatch.setattr(database, "SessionLocal", sessions)
    monkeypatch.setattr(database, "_ensure_terminal_worktree_authority_schema", lambda: None)
    monkeypatch.setattr(database, "_ensure_provider_execution_schema", lambda: None)
    monkeypatch.setattr(database, "_ensure_child_assignment_schema", lambda: None)
    monkeypatch.setattr(database, "_ensure_workflow_schema", lambda: None)
    monkeypatch.setattr(database, "_ensure_control_plane_schema", lambda: None)
    monkeypatch.setattr(database, "_ensure_usage_schema", lambda: None)
    project = tmp_path / getattr(request, "param", "repo")
    project.mkdir()
    worktree = str(project)
    with sessions() as db:
        db.add(
            database.TerminalModel(
                id=OLD_ID,
                tmux_session="cao-old",
                session_id=str(uuid.uuid4()),
                tmux_window="old-window",
                provider="codex",
                agent_profile="critical_sol_xhigh_owner",
                launch_worktree=worktree,
                write_enabled=True,
                writer_authority_generation=WRITER_GENERATION,
                context_role="supervisor",
                project_id="project-1",
                project_name="Recovery test",
                project_path=worktree,
                runtime_lifecycle="running",
                runtime_pane_id="%1",
                runtime_pane_pid=1234,
                runtime_generation=RUNTIME_GENERATION,
                runtime_generation_origin="launch",
                runtime_process_start_ticks=5678,
                runtime_process_group_id=1234,
                runtime_process_session_id=1234,
                creation_order=1,
                last_active=datetime.now(),
            )
        )
        db.add(
            database.WorktreeWriterLeaseModel(
                canonical_worktree=worktree,
                terminal_id=OLD_ID,
                authority_generation=WRITER_GENERATION,
            )
        )
        db.commit()
    return sessions, worktree


def _runtime_authority(terminal_id: str = OLD_ID):
    metadata = database.get_terminal_metadata(terminal_id)
    assert metadata is not None
    return {
        field: metadata.get(field) for field in database.TERMINAL_RUNTIME_DEATH_AUTHORITY_FIELDS
    }


@pytest.mark.parametrize("takeover_db", ["repo", "Проект café"], indirect=True)
def test_runtime_death_enters_non_writable_recovery_without_leaking_writer(takeover_db):
    sessions, worktree = takeover_db

    state, workflows = database.mark_terminal_runtime_recovery_required_with_workflow_ids(
        OLD_ID,
        expected_runtime_authority=_runtime_authority(),
    )

    assert state == "recovery_required"
    assert workflows == []
    assert database.acquire_terminal_runtime_transport(OLD_ID) is None
    assert database.mark_terminal_runtime_running(OLD_ID) is False
    with sessions() as db:
        old = db.get(database.TerminalModel, OLD_ID)
        assert old.runtime_lifecycle == "recovery_required"
        assert old.writer_authority_generation == WRITER_GENERATION
        assert db.get(database.WorktreeWriterLeaseModel, worktree) is None


def test_unclaimed_recovery_can_converge_to_idempotent_exit(takeover_db):
    sessions, worktree = takeover_db
    state, _workflows = database.mark_terminal_runtime_recovery_required_with_workflow_ids(
        OLD_ID,
        expected_runtime_authority=_runtime_authority(),
    )
    assert state == "recovery_required"

    assert database.abandon_terminal_runtime_recovery(OLD_ID)[0] == "exited"
    assert database.abandon_terminal_runtime_recovery(OLD_ID)[0] == "exited"
    with sessions() as db:
        assert db.get(database.TerminalModel, OLD_ID).runtime_lifecycle == "exited"
        assert db.get(database.WorktreeWriterLeaseModel, worktree) is None

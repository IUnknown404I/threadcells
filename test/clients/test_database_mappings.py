"""SQLite mapping and public model compatibility across persisted releases."""

from datetime import datetime
from typing import get_args, get_origin, get_type_hints

import pytest
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Mapped, Session

from cli_agent_orchestrator.clients import database as db


def test_mapper_types_match_the_sqlite_columns():
    for mapper in db.Base.registry.mappers:
        annotations = get_type_hints(mapper.class_)
        for attr in mapper.column_attrs:
            column = attr.columns[0]
            mapped = annotations[attr.key]
            assert get_origin(mapped) is Mapped, column
            python_type = column.type.python_type
            expected = python_type | None if column.nullable else python_type
            assert get_args(mapped) == (expected,), column


def test_implicit_nullable_columns_with_python_defaults_remain_nullable():
    # A Python default applies to inserts. It does not update old SQLite rows.
    for model, field in (
        (db.TerminalModel, "agent_profile"),
        (db.TerminalModel, "last_active"),
        (db.InboxModel, "created_at"),
        (db.ChildAssignmentModel, "created_at"),
        (db.ChildAssignmentModel, "updated_at"),
        (db.FlowModel, "enabled"),
        (db.WorkflowModel, "created_at"),
        (db.WorkflowModel, "updated_at"),
        (db.WorkflowTurnModel, "created_at"),
        (db.WorkflowTurnModel, "updated_at"),
    ):
        assert model.__table__.c[field].nullable, (model, field)


def test_session_receipts_do_not_merge_reused_names():
    engine = create_engine("sqlite://")
    db.TerminalDeletionReceiptModel.__table__.create(engine)
    with Session(engine) as session:
        for ident, lifetime in (("old", None), ("bound", "legacy:demo"), ("new", "demo")):
            session.add(
                db.TerminalDeletionReceiptModel(
                    terminal_id=ident,
                    session_name="demo",
                    session_id=lifetime,
                    window_name="review",
                )
            )
        session.commit()
        exact = db._session_historical_terminal_receipts(session, "demo")
        legacy = db._session_historical_terminal_receipts(session, "legacy:demo")
        assert [row.terminal_id for row in exact] == ["new"]
        assert [row.terminal_id for row in legacy] == ["bound", "old"]
    engine.dispose()


def test_flow_preserves_aliases_defaults_and_rejects_an_unknown_enabled_flag():
    row = db.FlowModel(
        name="review",
        file_path="review.yaml",
        schedule="0 * * * *",
        agent_profile="reviewer",
        provider="codex",
        script="",
        enabled=False,
        project_id="demo",
    )
    flow = db._flow_to_model(row)
    assert flow.model_dump(by_alias=True)["projectId"] == "demo"
    assert flow.script == ""
    assert flow.enabled is False
    assert flow.prompt_template is None
    assert "prompt_template" not in flow.model_fields_set
    row.enabled = None
    with pytest.raises(ValidationError) as error:
        db._flow_to_model(row)
    assert error.value.errors()[0]["loc"] == ("enabled",)


def test_inbox_keeps_legacy_default_kind_and_requires_an_actual_timestamp():
    stamp = datetime(2026, 8, 10, 13, 15)
    row = db.InboxModel(
        id=1,
        sender_id="one",
        receiver_id="two",
        message="hello",
        status="pending",
        created_at=stamp,
    )
    message = db._inbox_model_to_message(row)
    assert message.kind == "message"
    assert message.created_at == stamp
    assert message.result_id is None
    row.created_at = None
    with pytest.raises(ValidationError) as error:
        db._inbox_model_to_message(row)
    assert error.value.errors()[0]["loc"] == ("created_at",)


def test_flow_selection_migration_keeps_existing_schedule_and_project(tmp_path, monkeypatch):
    from cli_agent_orchestrator import constants

    old = tmp_path / "legacy.db"
    engine = create_engine(f"sqlite:///{old}")
    monkeypatch.setattr(db, "engine", engine)
    monkeypatch.setattr(constants, "DATABASE_FILE", old)
    with engine.begin() as conn:
        conn.exec_driver_sql("CREATE TABLE terminals (id TEXT PRIMARY KEY)")
        conn.exec_driver_sql(
            "CREATE TABLE flows (name TEXT PRIMARY KEY, file_path TEXT, schedule TEXT, agent_profile TEXT, provider TEXT, script TEXT, last_run DATETIME, next_run DATETIME, enabled BOOLEAN, project_id TEXT, project_path TEXT)"
        )
        conn.exec_driver_sql(
            "INSERT INTO flows VALUES ('old','old.md','0 9 * * mon','developer','codex',NULL,NULL,'2026-01-05 09:00:00',0,'demo','/repo')"
        )
    db._ensure_project_schema()
    db._ensure_project_schema()
    with Session(engine) as session:
        flow = db._flow_to_model(session.get(db.FlowModel, "old"))
        assert flow.selection is None and flow.script == ""
        assert flow.schedule == "0 9 * * mon" and not flow.enabled
        assert flow.next_run == datetime(2026, 1, 5, 9)
        assert (flow.project_id, flow.project_path) == ("demo", "/repo")
    engine.dispose()

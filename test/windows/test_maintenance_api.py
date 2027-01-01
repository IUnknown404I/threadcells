"""Integration checks against a disposable SQLite database and real Windows files."""

import os
import sys
import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from cli_agent_orchestrator.api import main
from cli_agent_orchestrator.clients import database
from cli_agent_orchestrator.services import housekeeping_service as service
from cli_agent_orchestrator.services.housekeeping import desktop_confirmation, windows
from cli_agent_orchestrator.services.housekeeping.models import default_settings
from cli_agent_orchestrator.services.housekeeping.storage import storage_inventory

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="Native Windows maintenance")
URL = "/api/v1/housekeeping"
ORIGIN = "http://127.0.0.1:8778"


@pytest.fixture
def desktop(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{tmp_path / 'test.db'}")
    database.Base.metadata.create_all(engine)
    monkeypatch.setattr(database, "engine", engine)
    monkeypatch.setattr(database, "SessionLocal", sessionmaker(bind=engine))
    monkeypatch.setattr(main, "CAO_HOME_DIR", tmp_path)
    monkeypatch.setattr(
        service,
        "load_operations_config",
        lambda: dict(root=str(tmp_path), lock_dir=str(tmp_path / "locks")),
    )
    monkeypatch.setenv("CAO_API_PORT", "8778")
    monkeypatch.setenv("THREADCELLS_DESKTOP_PID", str(os.getpid()))
    for name in ("THREADCELLS_OPERATOR_VERIFIER_FILE", "THREADMESH_OPERATOR_VERIFIER_FILE"):
        monkeypatch.delenv(name, raising=False)
    try:
        yield TestClient(
            main.app, base_url=ORIGIN, client=("127.0.0.1", 1234), headers={"origin": ORIGIN}
        )
    finally:
        engine.dispose()


def expired(tmp_path):
    logs = tmp_path / "logs"
    logs.mkdir(exist_ok=True)
    log = logs / "cao_2023-01-01_01-01-01.log"
    log.write_bytes(b"old")
    old = time.time() - 86400 * 10
    os.utime(log, (old, old))
    return log


def test_desktop_cleanup(desktop, tmp_path, monkeypatch):
    import ctypes

    database.ensure_housekeeping_settings(default_settings({}))
    data = desktop.get(URL).json()
    assert data["desktop_confirmation"] and data["schedule"]["enabled"] == "off"
    assert not data["policy"]["worktrees"]["enabled"]
    log = expired(tmp_path)
    history = log.parent / "terminal"
    history.mkdir()
    output = history / log.name
    output.write_bytes(b"keep")
    sizes = desktop.get(URL + "/storage").json()
    groups = {row["category"]: row["bytes"] for row in sizes["categories"]}
    assert groups["logs"] == 3 and groups["output"] == 4
    assert storage_inventory(tmp_path, limit=1)["partial"]
    assert desktop.get(URL + "/report").json() == {"status": "never_run"}
    plan = desktop.get(URL + "/plan").json()
    body = dict(dry_run=False, expected_plan_id=plan["plan_id"])
    assert desktop.post(URL + "/run", json={"dry_run": False}).status_code == 422
    assert (
        desktop.post(URL + "/run", json=body, headers={"origin": "https://example.org"}).status_code
        == 403
    )
    monkeypatch.setattr(ctypes.windll.user32, "MessageBoxTimeoutW", lambda *args: 7)
    assert desktop.post(URL + "/run", json=body).status_code == 403
    monkeypatch.setattr(ctypes.windll.user32, "MessageBoxTimeoutW", lambda *args: 6)
    log.write_bytes(b"new")
    assert desktop.post(URL + "/run", json=body).status_code == 409
    assert log.exists()
    expired(tmp_path)
    body["expected_plan_id"] = desktop.get(URL + "/plan").json()["plan_id"]
    result = desktop.post(URL + "/run", json=body)
    assert result.status_code == 200, result.text
    assert result.json()["freed_bytes"] == 3
    assert not log.exists() and output.read_bytes() == b"keep"
    assert desktop.get(URL + "/report").json()["freed_bytes"] == 3
    assert len(desktop.get(URL + "/history").json()["items"]) == 1


def test_opt_in_and_receipts(desktop, tmp_path, monkeypatch):
    log = expired(tmp_path)
    monkeypatch.setattr(desktop_confirmation, "confirm", lambda **kw: True)
    assert (
        service.run_housekeeping(scheduled=True, dry_run=False, mode="frequent").final_status
        == "skipped"
    )
    assert log.exists()
    values = windows.defaults()
    values["schedule"].update(enabled="on", frequent="5m")
    assert desktop.put(URL, json=values).status_code == 422
    values["schedule"]["frequent"] = "1h"
    assert desktop.put(URL, json=values).status_code == 200
    now = time.time()

    def run(delta):
        return service.run_housekeeping(
            scheduled=True, dry_run=False, mode="frequent", now=now + delta
        )

    assert run(0).freed_bytes == 3
    expired(tmp_path)
    assert run(3599).final_status == "skipped" and log.exists()
    assert run(3600).freed_bytes == 3
    assert len(desktop.get(URL + "/history").json()["items"]) == 2


def test_desktop_policy_does_not_redirect_state(tmp_path):
    from cli_agent_orchestrator.constants import CAO_HOME_DIR
    from cli_agent_orchestrator.services.operations_service import _load_legacy_operations_config

    override = tmp_path / "config.json"
    override.write_text('{"root":"outside","lock_dir":"elsewhere"}')
    config = _load_legacy_operations_config(override)
    assert config["root"] == str(CAO_HOME_DIR)
    assert config["lock_dir"] == str(CAO_HOME_DIR / "runtime" / "locks")


def test_confirmation_locales():
    values = windows.defaults()
    values["schedule"]["enabled"] = "on"
    messages = {
        desktop_confirmation._message(lang, values, None)
        for lang in ("en", "ru", "de", "es", "pt-BR", "zh-CN", "ja")
    }
    assert len(messages) == 7
    assert all("6h" in message and "10080" in message for message in messages)

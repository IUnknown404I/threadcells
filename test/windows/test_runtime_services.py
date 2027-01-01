"""Windows-only integration tests, isolated from the installed desktop runtime."""

import json
import shutil
import subprocess
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from cli_agent_orchestrator.clients import database
from cli_agent_orchestrator.services import housekeeping_service as maintenance
from cli_agent_orchestrator.services import inbox_service
from cli_agent_orchestrator.services import managed_worktree_service as worktrees
from cli_agent_orchestrator.services import operations_service as operations
from cli_agent_orchestrator.services import operator_auth_service as operator
from cli_agent_orchestrator.services import telegram_notification_service as telegram
from cli_agent_orchestrator.services import terminal_artifact_service as artifacts
from cli_agent_orchestrator.services import terminal_attachments as attachments
from cli_agent_orchestrator.services import terminal_service
from cli_agent_orchestrator.services import workspace_retirement_service as retirement
from cli_agent_orchestrator.services.ui_read_model_service import list_agent_summaries
from cli_agent_orchestrator.utils import platform_files

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="Uses native Windows runtime APIs")


@pytest.fixture
def native_db(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{tmp_path / 'restart.db'}")
    database.Base.metadata.create_all(engine)
    monkeypatch.setattr(database, "engine", engine)
    monkeypatch.setattr(database, "SessionLocal", sessionmaker(bind=engine))
    try:
        yield
    finally:
        engine.dispose()


def _add_runtime(process, *, identifier="1234abcd", lifecycle="running", session_id=1):
    with database.SessionLocal() as session:
        session.add(
            database.TerminalModel(
                id=identifier,
                tmux_session=f"cao-native-{identifier}",
                tmux_window="synthetic",
                provider="codex",
                agent_profile="supervisor_terra_medium",
                runtime_lifecycle=lifecycle,
                runtime_pane_id=uuid.uuid4().hex,
                runtime_generation=uuid.uuid4().hex,
                runtime_generation_origin="launch",
                runtime_pane_pid=process.pid,
                runtime_process_start_ticks=int(process.create_time() * 1_000_000),
                runtime_process_group_id=process.pid,
                runtime_process_session_id=session_id,
                write_enabled=False,
            )
        )
        session.commit()
    return identifier


def _add_stale_runtime():
    import psutil

    with subprocess.Popen(
        [sys.executable, "-c", "import sys; sys.stdin.read(1)"], stdin=subprocess.PIPE
    ) as process:
        try:
            identifier = _add_runtime(psutil.Process(process.pid))
        finally:
            process.communicate(input=b"x", timeout=15)
    return identifier


def test_desktop_counts_transitions_without_replaying_or_returning_task_data(native_db):
    import os

    import psutil

    from cli_agent_orchestrator.windows_desktop import DesktopStatus

    process = psutil.Process()
    first = _add_runtime(process)
    second = _add_runtime(process, identifier="5678efab")
    old = _add_runtime(process, identifier="9999abcd", lifecycle="exited")
    _add_runtime(process, identifier="8888abcd", lifecycle="recovery_fenced")
    tray = DesktopStatus()

    def transition(*changes):
        with database.SessionLocal() as db:
            for agent, status in changes:
                db.add(
                    database.WorkflowModel(
                        root_terminal_id=agent, status=status, terminal_reason="Private decision"
                    )
                )
            db.commit()

    transition((old, "terminal"), (first, "owner_gate"))
    assert tray.snapshot() == {
        "pid": os.getpid(),
        "active": 2,
        "terminals": 0,
        "attention": 1,
        "requests": 0,
        "completed": 0,
    }
    # One user decision is resolved as another opens. An agent also finishes
    # work and immediately starts a queued successor between two polls.
    transition((first, "terminal"), (first, "open"), (second, "owner_gate"))
    with database.SessionLocal() as db:
        db.query(database.TerminalModel).filter_by(id=old).delete()
        db.commit()
    changed = tray.snapshot()
    assert changed["attention"] == changed["requests"] == changed["completed"] == 1
    assert changed == tray.snapshot()
    transition((second, "cancelled"), (first, "terminal"))
    final = tray.snapshot()
    assert final["completed"] == 2 and final["requests"] == 1 and final["attention"] == 0
    assert final == tray.snapshot()


def test_startup_retires_stale_native_row_before_it_can_be_offered_as_recipient(
    native_db, monkeypatch
):
    identifier = _add_stale_runtime()
    monkeypatch.setattr(
        terminal_service,
        "_wake_queued_provider_execution",
        lambda *args, **kwargs: pytest.fail("Queue replay before startup barrier"),
    )
    assert list_agent_summaries(lifecycle="running")["total"] == 1
    terminal_service.reconcile_native_startup()
    assert list_agent_summaries(lifecycle="running")["total"] == 0
    assert database.get_terminal_metadata(identifier)["runtime_lifecycle"] == "exited"
    terminal_service.reconcile_native_startup()
    assert list_agent_summaries(terminal_id=identifier)["items"][0]["lifecycle"] == "exited"


def test_refused_second_startup_never_partially_retires_an_earlier_dead_row(native_db, monkeypatch):
    import psutil

    stale = _add_stale_runtime()
    live = _add_runtime(psutil.Process(), identifier="5678efab")
    rows = sorted(database.list_all_terminals(), key=lambda row: row["id"])
    assert [row["id"] for row in rows] == [stale, live]
    monkeypatch.setattr(terminal_service, "list_all_terminals", lambda: rows)
    with pytest.raises(RuntimeError, match="RECOVERY_RUNTIME_PROCESS_TREE_ACTIVE"):
        terminal_service.reconcile_native_startup()
    assert database.get_terminal_metadata(stale)["runtime_lifecycle"] == "running"
    assert database.get_terminal_metadata(live)["runtime_lifecycle"] == "running"


@pytest.mark.parametrize("session_id", [0, 1])
def test_startup_refuses_a_second_instance_with_live_host(native_db, session_id):
    import psutil

    identifier = _add_runtime(psutil.Process(), session_id=session_id)
    before = database.get_terminal_metadata(identifier)
    with pytest.raises(RuntimeError, match="RECOVERY_RUNTIME_PROCESS_TREE_ACTIVE"):
        terminal_service.reconcile_native_startup()
    assert database.get_terminal_metadata(identifier) == before


def test_startup_preserves_unconfirmed_native_identity_when_inventory_denied(
    native_db, monkeypatch
):
    import psutil

    identifier = _add_runtime(psutil.Process())
    before = database.get_terminal_metadata(identifier)

    def unavailable(_pid):
        raise psutil.AccessDenied(_pid)

    monkeypatch.setattr(psutil, "Process", unavailable)
    with pytest.raises(RuntimeError, match="RECOVERY_RUNTIME_INVENTORY_UNAVAILABLE"):
        terminal_service.reconcile_native_startup()
    assert database.get_terminal_metadata(identifier) == before


def test_startup_preserves_partial_and_foreign_runtime_metadata(native_db):
    import psutil

    identifier = _add_runtime(psutil.Process())
    with database.SessionLocal() as session:
        row = session.get(database.TerminalModel, identifier)
        row.runtime_process_start_ticks = None
        session.commit()
    with pytest.raises(RuntimeError, match="RECOVERY_RUNTIME_AUTHORITY_AMBIGUOUS"):
        terminal_service.reconcile_native_startup()
    assert database.get_terminal_metadata(identifier)["runtime_lifecycle"] == "running"
    with database.SessionLocal() as session:
        row = session.get(database.TerminalModel, identifier)
        row.runtime_pane_id = "%4"
        session.commit()
    terminal_service.reconcile_native_startup()
    assert database.get_terminal_metadata(identifier)["runtime_lifecycle"] == "running"


def test_retry_uses_native_pane_identity_and_session_one_only_while_starting(native_db):
    import psutil

    process = psutil.Process()
    identifier = _add_runtime(process, lifecycle="starting")
    pane = uuid.uuid4().hex
    assert database._valid_runtime_pane_id(pane)
    assert not any(database._valid_runtime_pane_id(value) for value in ("%5", "0", "x" * 32))
    args = {
        "pane_id": pane,
        "pane_pid": process.pid,
        "runtime_generation": uuid.uuid4().hex,
        "process_start_ticks": int(process.create_time() * 1_000_000),
        "process_group_id": process.pid,
        "process_session_id": 1,
    }
    for override in ({"pane_id": "%5"}, {"process_session_id": -1}):
        assert not database.replace_starting_terminal_runtime_identity(
            identifier, **{**args, **override}
        )
    assert database.replace_starting_terminal_runtime_identity(identifier, **args)
    updated = database.get_terminal_metadata(identifier)
    assert updated["runtime_pane_id"] == pane
    assert updated["runtime_generation"] == args["runtime_generation"]
    assert updated["runtime_process_session_id"] == 1
    with database.SessionLocal() as session:
        row = session.get(database.TerminalModel, identifier)
        row.runtime_lifecycle = "running"
        session.commit()
    args["pane_id"] = uuid.uuid4().hex
    assert not database.replace_starting_terminal_runtime_identity(identifier, **args)
    assert database.get_terminal_metadata(identifier)["runtime_pane_id"] == pane


def test_default_policy_and_native_metrics_use_the_runtime_volume(tmp_path, monkeypatch):
    monkeypatch.delenv("CAO_OPERATIONS_CONFIG", raising=False)
    monkeypatch.setattr(operations, "CAO_HOME_DIR", tmp_path)
    monkeypatch.setattr(operations, "SYSTEM_CONFIG", tmp_path / "missing.json")
    config = operations._load_legacy_operations_config()
    assert Path(config["root"]) == tmp_path
    assert Path(config["lock_dir"]) == tmp_path / "runtime" / "locks"
    volumes = []

    def disk_usage(path):
        volumes.append(path)
        return shutil._ntuple_diskusage(100 << 30, 25 << 30, 75 << 30)

    monkeypatch.setattr(shutil, "disk_usage", disk_usage)
    monkeypatch.setattr(operations.psutil, "getloadavg", lambda: (1.5, 0.0, 0.0))
    monkeypatch.setattr(
        operations.psutil, "virtual_memory", lambda: SimpleNamespace(available=640 << 20)
    )
    status = operations.get_resource_status(
        config, active_context_ids=[], provider_execution_ids=[]
    )
    assert volumes == [tmp_path]
    assert status["memory"]["available_mib"] == 640
    assert status["memory_pressure"]["supported"] is False
    assert status["cpu_load"]["one_minute"] == 1.5
    assert status["resource_state"] == "RED"
    assert status["reasons"] == ["memory_below_red"]
    monkeypatch.setattr(operations.subprocess, "run", lambda *a, **kw: pytest.fail("Linux cleanup"))
    with pytest.raises(operations.AdmissionDenied, match="RESOURCE_HEALTH_REJECTED"):
        operations.require_resource_admission(config, status_probe=lambda: status)


def test_inventory_counts_real_process_identity_and_distinguishes_idle(monkeypatch):
    import psutil

    from cli_agent_orchestrator.clients.tmux import tmux_client

    current = psutil.Process()
    ticks = int(current.create_time() * 1_000_000)
    rows = [
        {"id": name, "tmux_session": "s", "tmux_window": name, "runtime_lifecycle": "running"}
        for name in ("idle", "provider", "detached", "reused")
    ]
    rows[1]["context_role"] = "supervisor"
    rows[2].update(runtime_pane_pid=current.pid, runtime_process_start_ticks=ticks)
    rows[3].update(runtime_pane_pid=current.pid, runtime_process_start_ticks=ticks - 1)
    monkeypatch.setattr(database, "list_all_terminals", lambda: rows)
    monkeypatch.setattr(tmux_client, "window_exists", lambda s, w: w in ("idle", "provider"))
    monkeypatch.setattr(
        tmux_client,
        "get_pane_current_command",
        lambda s, w: "threadcells-idle" if w == "idle" else "agent",
    )
    assert operations._active_contexts() == [
        {"id": "provider", "project_id": "", "context_role": "supervisor"},
        {"id": "detached", "project_id": "", "context_role": "work"},
    ]
    rows[2].pop("runtime_process_start_ticks")
    assert operations._active_contexts() is None


def test_lock_fences_and_unsupported_host_cleanup(tmp_path):
    cfg = dict(
        operations._load_legacy_operations_config(),
        root=str(tmp_path),
        lock_dir=str(tmp_path / "locks"),
    )
    with operations.context_lifecycle_fence(cfg, nonblocking=True) as acquired:
        assert acquired
        with operations.context_lifecycle_fence(cfg, nonblocking=True) as other:
            assert not other
        with pytest.raises(RuntimeError, match="FULL_CLEANUP_ADMISSION_BUSY"):
            with maintenance._full_cleanup_execution_fence(cfg):
                pytest.fail("Unexpected admission")
    with maintenance.housekeeping_mutation_fence(cfg):
        with pytest.raises(RuntimeError, match="HOUSEKEEPING_BUSY"):
            maintenance.plan_full_cleanup_serialized(config=cfg)
    preview = maintenance.plan_full_cleanup_serialized(config=cfg)
    assert preview["warnings"] == ["HOUSEKEEPING_UNSUPPORTED_PLATFORM"]
    assert preview["idle_gate"]["eligible"] is False
    assert preview["release_state"]["metadata_certain"] is False
    assert preview["candidates"] == []
    assert (
        maintenance.run_housekeeping(
            config=cfg, scheduled=True, mode="frequent", dry_run=False
        ).final_status
        == "skipped"
    )
    with pytest.raises(RuntimeError, match="HOUSEKEEPING_UNSUPPORTED_PLATFORM"):
        maintenance.run_full_cleanup(
            config=cfg, confirmed=True, expected_plan_id=preview["plan_id"]
        )


def test_protected_token_acl_rejects_an_untrusted_reader(tmp_path, monkeypatch):
    import ntsecuritycon
    import win32security

    directory = tmp_path / "secrets"
    path = directory / "token"
    monkeypatch.setattr(telegram, "TELEGRAM_SECRET_DIR", directory)
    monkeypatch.setattr(telegram, "TELEGRAM_TOKEN_FILE", path)
    token = "534563431:abcdefghijklmnopqrstuvwxyz"
    telegram._write_token(token)
    assert telegram._load_token() == token
    acl = win32security.GetFileSecurity(
        str(path), win32security.DACL_SECURITY_INFORMATION
    ).GetSecurityDescriptorDacl()
    assert acl.GetAceCount() == 1
    acl.AddAccessAllowedAce(
        win32security.ACL_REVISION,
        ntsecuritycon.FILE_GENERIC_READ,
        win32security.CreateWellKnownSid(win32security.WinWorldSid),
    )
    win32security.SetNamedSecurityInfo(
        str(path),
        win32security.SE_FILE_OBJECT,
        win32security.DACL_SECURITY_INFORMATION,
        None,
        None,
        acl,
        None,
    )
    with pytest.raises(telegram.TelegramSecretError):
        telegram._load_token()


def test_operator_requires_os_provisioning(tmp_path, monkeypatch):
    document = operator.build_operator_verifier("test-only-verifier")
    path = tmp_path / "verifier.json"
    path.write_text(json.dumps(document), encoding="utf-8")
    monkeypatch.setenv(operator.OPERATOR_VERIFIER_FILE_ENV, str(path))
    with pytest.raises(operator.OperatorAuthUnavailable, match="OS-provisioned"):
        operator.load_operator_verifier()


def test_only_trusted_principals_can_modify_verifier_or_ancestors(tmp_path, monkeypatch):
    """Use in-memory ACLs. The test account never needs elevation."""
    import ntsecuritycon
    import win32security as security

    path = tmp_path / "verifier.json"
    document = operator.build_operator_verifier("test-only-verifier")
    path.write_text(json.dumps(document), encoding="utf-8")
    monkeypatch.setenv(operator.OPERATOR_VERIFIER_FILE_ENV, str(path))
    monkeypatch.setattr(security, "CheckTokenMembership", lambda _token, _sid: False)
    principal = security.CreateWellKnownSid(security.WinBuiltinAdministratorsSid)
    readers = security.CreateWellKnownSid(security.WinWorldSid)
    permissions = security.ACL()
    permissions.AddAccessAllowedAce(security.ACL_REVISION, ntsecuritycon.FILE_ALL_ACCESS, principal)
    permissions.AddAccessAllowedAce(security.ACL_REVISION, ntsecuritycon.FILE_GENERIC_READ, readers)
    descriptor = security.SECURITY_DESCRIPTOR()
    descriptor.SetSecurityDescriptorOwner(principal, False)
    descriptor.SetSecurityDescriptorDacl(True, permissions, False)
    metadata = []

    def query(_handle, _kind, _flags):
        metadata.append(1)
        return descriptor

    monkeypatch.setattr(security, "GetSecurityInfo", query)
    assert operator.load_operator_verifier() == document
    assert len(metadata) == len(path.parents) + 1
    permissions.AddAccessAllowedAce(security.ACL_REVISION, ntsecuritycon.FILE_DELETE_CHILD, readers)
    descriptor.SetSecurityDescriptorDacl(True, permissions, False)
    with pytest.raises(operator.OperatorAuthUnavailable, match="OS-provisioned"):
        operator.load_operator_verifier()


def test_git_worktree_inventory_pipe_supports_unicode_and_caps_output(tmp_path):
    repository = tmp_path / "проект тест"
    repository.mkdir()
    subprocess.run(["git", "init", "--quiet", str(repository)], check=True, timeout=15)
    inventory = worktrees._load_worktree_inventory(repository)
    assert str(repository.resolve()) in inventory["registrations"]
    with pytest.raises(worktrees.ManagedWorktreeError, match="INVENTORY_LIMIT"):
        worktrees._bounded_git_output(
            "worktree", "list", "--porcelain", cwd=repository, maximum_bytes=4
        )


def test_inbox_log_suffix_is_utf8_and_needs_no_unix_tools(tmp_path, monkeypatch):
    monkeypatch.setattr(inbox_service, "TERMINAL_LOG_DIR", tmp_path)
    monkeypatch.setattr(inbox_service.subprocess, "run", lambda *a, **kw: pytest.fail("tail"))
    (tmp_path / "abcd1234.log").write_bytes(b"a" * (1024 * 1024) + "\r\nготово\r\n> ".encode())
    assert inbox_service._get_log_tail("abcd1234", 2) == "готово\r\n> "
    assert inbox_service._get_log_tail("abcd1234", 0) == ""
    assert inbox_service._get_log_tail("missing") == ""


def test_short_state_path_preserves_worktree_identity_and_rejects_junctions(tmp_path, monkeypatch):
    import _winapi
    import win32api

    from cli_agent_orchestrator.constants import _data_directory

    parent = tmp_path / "Long user directory"
    parent.mkdir()
    alias = Path(win32api.GetShortPathName(str(parent)))
    if alias == parent:
        pytest.skip("Volume does not generate 8.3 names")
    monkeypatch.setenv("CAO_HOME_DIR", str(alias / "Состояние"))
    home = _data_directory()
    assert home == parent.resolve() / "Состояние"
    assert not home.exists()
    home.mkdir()
    assert _data_directory() == home
    root = home / "worktrees"
    monkeypatch.setattr(worktrees, "MANAGED_WORKTREE_DIR", root)
    assert worktrees._safe_windows_target(root / "repo" / "session")

    outside = tmp_path / "outside"
    outside.mkdir()
    _winapi.CreateJunction(str(outside), str(parent / "link"))
    monkeypatch.setenv("CAO_HOME_DIR", str(alias / "link"))
    root = _data_directory() / "worktrees"
    monkeypatch.setattr(worktrees, "MANAGED_WORKTREE_DIR", root)
    assert not worktrees._safe_windows_target(root / "repo" / "session")


def test_junction_and_hardlink_cannot_redirect_cleanup(tmp_path, monkeypatch):
    import _winapi

    root = tmp_path / "attachments"
    root.mkdir()
    logs = tmp_path / "logs"
    logs.mkdir()
    outside = tmp_path / "outside"
    outside.mkdir()
    preserved = outside / "important.txt"
    preserved.write_bytes(b"keep")
    monkeypatch.setattr(artifacts, "TERMINAL_LOG_DIR", logs)
    monkeypatch.setattr(artifacts, "TERMINAL_ATTACHMENTS_DIR", root)
    monkeypatch.setattr(attachments, "TERMINAL_ATTACHMENTS_DIR", root)
    _winapi.CreateJunction(str(outside), str(root / "abcd1234"))
    assert retirement._tree_size(root) == 0
    monkeypatch.setattr(worktrees, "MANAGED_WORKTREE_DIR", root)
    assert not worktrees._safe_windows_target(root / "abcd1234" / "target")
    with pytest.raises(OSError):
        platform_files.open_regular(root / "abcd1234" / "important.txt")
    with pytest.raises(RuntimeError):
        attachments.store_terminal_file("abcd1234", "test.txt", b"x")
    assert attachments.cleanup_expired_terminal_attachments(now=10**10) == 0
    with pytest.raises(artifacts.TerminalArtifactCleanupError, match="DIRECTORY_UNSAFE"):
        artifacts.purge_session_terminal_artifacts(["abcd1234"])
    (logs / "abcd1234.log").hardlink_to(preserved)
    with pytest.raises(artifacts.TerminalArtifactCleanupError, match="LOG_IDENTITY_UNSAFE"):
        artifacts.purge_session_terminal_artifacts(["abcd1234"])
    assert preserved.read_bytes() == b"keep"
    assert list(outside.iterdir()) == [preserved]

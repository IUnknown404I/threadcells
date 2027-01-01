"""Exercise uninstall against disposable Windows state and an external project."""

import os
import sys

import pytest

from cli_agent_orchestrator.utils import windows_files

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="Windows desktop storage")


@pytest.fixture(params=["State", "ThreadCellsData"])
def store(tmp_path, request):
    home = tmp_path / request.param
    (home / "db").mkdir(parents=True)
    (home / "db" / "cli-agent-orchestrator.db").write_bytes(b"history")
    (home / "worktrees" / "agent").mkdir(parents=True)
    (home / "worktrees" / "agent" / "changes").write_bytes(b"data")
    (tmp_path / "project").write_bytes(b"external")
    return home


def test_uninstall_removes_only_managed_state(store):
    windows_files.remove_desktop_state(store)
    assert not store.exists()
    assert (store.parent / "project").read_bytes() == b"external"


def test_uninstall_refuses_unidentified_data(store):
    (store / "db" / "cli-agent-orchestrator.db").unlink()
    with pytest.raises(OSError):
        windows_files.remove_desktop_state(store)
    assert (store / "worktrees" / "agent" / "changes").exists()


def test_uninstall_rejects_hardlinks_before_removing_history(store):
    os.link(store.parent / "project", store / "worktrees" / "external")
    with pytest.raises(OSError):
        windows_files.remove_desktop_state(store)
    assert (store / "db" / "cli-agent-orchestrator.db").exists()
    assert (store.parent / "project").read_bytes() == b"external"


def test_uninstall_rejects_junctions(store):
    import _winapi

    target = store.parent / "outside"
    target.mkdir()
    (target / "project").write_bytes(b"external")
    link = store / "worktrees" / "linked"
    _winapi.CreateJunction(str(target), str(link))
    try:
        with pytest.raises(OSError):
            windows_files.remove_desktop_state(store)
        assert (store / "db" / "cli-agent-orchestrator.db").exists()
        assert (target / "project").read_bytes() == b"external"
    finally:
        link.rmdir()


def test_uninstall_rejects_busy_files_before_deleting(store):
    with (store / "worktrees" / "agent" / "changes").open("rb"), pytest.raises(OSError):
        windows_files.remove_desktop_state(store)
    assert (store / "db" / "cli-agent-orchestrator.db").exists()


def test_uninstall_can_retry_after_interrupted_deletion(store, monkeypatch):
    import win32file

    with monkeypatch.context() as patch:

        def interrupt(*args):
            raise PermissionError("Temporary sharing failure")

        patch.setattr(win32file, "SetFileInformationByHandle", interrupt)
        with pytest.raises(PermissionError, match="Temporary sharing failure"):
            windows_files.remove_desktop_state(store)
    assert (store / "db" / "cli-agent-orchestrator.db").exists()
    windows_files.remove_desktop_state(store)
    assert not store.exists()

"""Desktop cleanup tests use disposable directories, never the installed profile."""

import os
import subprocess
import sys
import time
from dataclasses import replace

import pytest

from cli_agent_orchestrator.services.housekeeping import windows_files as files

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="Requires Windows file handles")


@pytest.fixture
def old_log(tmp_path):
    path = tmp_path / "logs" / "cao_2025-02-05_12-30-10.log"
    path.parent.mkdir()
    path.write_bytes(b"data")
    os.utime(path, (1_730_000_000, 1_730_000_000))
    return path


def test_only_allowlisted_files_and_exact_preview_are_deleted(tmp_path, old_log):
    for name in ("logs/other.log", "window.log", "desktop-settings.json", "server.tmp"):
        (tmp_path / name).write_bytes(b"unchanged")
    temp = tmp_path / ("desktop-settings.json." + "f" * 32 + ".tmp")
    temp.write_bytes(b"recent")
    now = time.time()
    assert not files.inventory(
        tmp_path, now=now, policy={"logs": {"enabled": False}, "ephemeral": {"enabled": False}}
    )
    ephemeral, log = files.inventory(tmp_path, now=now, full_cleanup=True)
    assert ephemeral.protection_reason == "WITHIN_RETENTION"
    with pytest.raises(PermissionError):
        files.delete(tmp_path, ephemeral)
    assert log.action == "delete"
    assert files.delete(tmp_path, log) == 4
    assert not old_log.exists()
    with pytest.raises(FileNotFoundError):
        files.delete(tmp_path, log)
    with pytest.raises(PermissionError):
        files.delete(tmp_path, replace(log, path=str(tmp_path / "logs/other.log")))
    assert (tmp_path / "logs/other.log").read_bytes() == b"unchanged"
    (pending,) = files.inventory(tmp_path, now=now + 3601, full_cleanup=True)
    assert files.delete(tmp_path, pending) == 6


def test_replaced_modified_open_and_linked_files_are_preserved(tmp_path, old_log):
    (log,) = files.inventory(tmp_path, now=time.time())
    with old_log.open("rb"):
        (busy,) = files.inventory(tmp_path, now=time.time())
        assert busy.protection_reason == "WINDOWS_FILE_BUSY_OR_UNSAFE"
        with pytest.raises(OSError):
            files.delete(tmp_path, log)
    old_log.write_bytes(b"same")
    os.utime(old_log, (1_730_000_000, 1_730_000_000))
    with pytest.raises(PermissionError):
        files.delete(tmp_path, log)
    (changed,) = files.inventory(tmp_path, now=time.time())
    old_log.rename(tmp_path / "original")
    old_log.write_bytes(b"same")
    os.utime(old_log, (1_730_000_000, 1_730_000_000))
    with pytest.raises(PermissionError):
        files.delete(tmp_path, changed)
    (other,) = files.inventory(tmp_path, now=time.time())
    os.link(old_log, tmp_path / "link")
    with pytest.raises(PermissionError):
        files.delete(tmp_path, other)
    assert old_log.read_bytes() == b"same"


def test_replaced_logs_directory_is_not_followed(tmp_path, old_log):
    (log,) = files.inventory(tmp_path, now=time.time())
    moved = tmp_path / "moved"
    old_log.parent.rename(moved)
    subprocess.run(
        ["cmd.exe", "/d", "/c", "mklink", "/J", "logs", "moved"], cwd=tmp_path, check=True
    )
    try:
        with pytest.raises(PermissionError):
            files.inventory(tmp_path, now=time.time())
        with pytest.raises(PermissionError):
            files.delete(tmp_path, log)
        assert (moved / old_log.name).read_bytes() == b"data"
    finally:
        old_log.parent.rmdir()


def test_webview_cache_is_inventory_only(tmp_path):
    cache = tmp_path / "WebView2/EBWebView/Default/Cache/Cache_Data"
    cache.mkdir(parents=True)
    (cache / "index").write_bytes(b"123")
    (cache / "f_000aaa").write_bytes(b"45")
    (cache / "other").write_bytes(b"untouched")
    (cache.parent.parent / "Cookies").write_bytes(b"untouched")
    (entry,) = files.inventory(tmp_path, now=time.time(), full_cleanup=True)
    assert entry.bytes == 5
    assert entry.protection_reason == "WEBVIEW2_MANAGED_CACHE"
    with pytest.raises(PermissionError):
        files.delete(tmp_path, replace(entry, action="delete", protection_reason=None))
    assert (cache / "index").read_bytes() == b"123"

"""First install, repeat launch and offline build policy."""

from __future__ import annotations

import json
import os
import socket
import sys
from pathlib import Path
from unittest.mock import Mock

import pytest

from scripts import build_local_candidate, quickstart


@pytest.mark.parametrize("fetch", [False, True])
def test_build_is_offline_unless_explicitly_enabled(tmp_path, monkeypatch, fetch):
    command = Mock()
    monkeypatch.setattr(build_local_candidate, "command", command)
    monkeypatch.setenv("THREADCELLS_FETCH_BUILD_DEPS", "1")
    if fetch:
        build_local_candidate.build_wheel(tmp_path, "a" * 40, fetch=True)
    else:
        build_local_candidate.build_wheel(tmp_path, "a" * 40)
    command.assert_called_once()
    args, kwargs = command.call_args
    assert args[:2] == ("uv", "build")
    assert ("--offline" in args) is (not fetch)
    assert kwargs["env"]["THREADCELLS_FETCH_BUILD_DEPS"] == str(int(fetch))
    assert kwargs["env"]["THREADCELLS_SOURCE_REVISION"] == "a" * 40


@pytest.fixture
def checkout(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(quickstart, "ROOT", tmp_path)
    monkeypatch.setattr(quickstart, "PREFIX", tmp_path / ".threadcells")
    monkeypatch.setenv("CAO_HOME_DIR", str(tmp_path / "isolated-state"))
    monkeypatch.delenv("THREADCELLS_MCP_SERVER_COMMAND", raising=False)
    monkeypatch.delenv("THREADMESH_MCP_SERVER_COMMAND", raising=False)
    monkeypatch.setattr(sys, "platform", "linux")
    monkeypatch.setattr(quickstart.shutil, "which", lambda name: name)
    monkeypatch.setattr(
        quickstart,
        "output",
        lambda command, *args: {
            "git": "" if "status" in args else "a" * 40,
            "node": "24.0.0",
            "uv": "--relocatable",
        }[command],
    )
    return quickstart.PREFIX


def fake_install(prefix: Path, revision: str) -> None:
    marker = prefix / "etc/candidate-manifest.json"
    marker.parent.mkdir(parents=True)
    marker.write_text(
        json.dumps({"kind": "threadcells-local-source-candidate", "source_revision": revision}),
        encoding="utf-8",
    )
    server = prefix / "venv/bin/threadcells-server"
    server.parent.mkdir(parents=True)
    server.touch(mode=0o700)
    (server.parent / "python").touch(mode=0o700)
    (server.parent / "threadcells-mcp-server").touch(mode=0o700)


def test_check_does_not_build_or_start(checkout, monkeypatch):
    launch = Mock()
    install = Mock()
    monkeypatch.setattr(os, "execve", launch)
    monkeypatch.setattr(quickstart, "install", install)
    monkeypatch.setattr(quickstart, "check_port", Mock())
    monkeypatch.setattr(sys, "argv", ["quickstart", "--check"])
    quickstart.main()
    assert not checkout.exists()
    install.assert_not_called()
    launch.assert_not_called()


@pytest.mark.parametrize("configured", ["", "  ", ".", "relative/state"])
def test_invalid_state_directory_fails_before_install(checkout, monkeypatch, configured):
    monkeypatch.setenv("CAO_HOME_DIR", configured)
    monkeypatch.setattr(sys, "argv", ["quickstart", "--check"])
    with pytest.raises(SystemExit, match="CAO_HOME_DIR"):
        quickstart.main()
    assert not checkout.exists()


def test_check_missing_dependencies_and_dirty_tree(checkout, monkeypatch):
    with monkeypatch.context() as context:
        context.setattr(
            quickstart.shutil, "which", lambda name: None if name in {"node", "uv"} else name
        )
        with pytest.raises(SystemExit, match="uv, node"):
            quickstart.check_host(building=True)
    monkeypatch.setattr(quickstart, "output", lambda *args: "local changes")
    with pytest.raises(SystemExit, match="clean checkout"):
        quickstart.check_host(building=True)


@pytest.mark.parametrize(
    ("version", "supported"),
    [
        ("18.20.8", False),
        ("20.18.3", False),
        ("20.19.0", True),
        ("21.7.3", False),
        ("22.11.0", False),
        ("22.12.0", True),
        ("23.11.1", False),
        ("24.0.0", True),
        ("26.0.0", True),
    ],
)
def test_build_checks_node_engines(checkout, monkeypatch, version, supported):
    output = quickstart.output
    monkeypatch.setattr(
        quickstart,
        "output",
        lambda command, *args: version if command == "node" else output(command, *args),
    )
    if supported:
        assert quickstart.check_host(building=True) == "a" * 40
    else:
        with pytest.raises(SystemExit, match="Install Node.js 24"):
            quickstart.check_host(building=True)
    assert quickstart.check_host(building=False) == "a" * 40


@pytest.mark.skipif(sys.platform != "linux", reason="server startup uses Linux file locking")
def test_install_only_then_reuse_same_revision_on_loopback(checkout, monkeypatch):
    launch = Mock()
    install = Mock(side_effect=lambda revision: fake_install(checkout, revision))
    probe = Mock()
    monkeypatch.setattr(os, "execve", launch)
    monkeypatch.setattr(quickstart, "install", install)
    monkeypatch.setattr(quickstart, "check_port", probe)
    monkeypatch.setattr(sys, "argv", ["quickstart", "--install-only"])
    quickstart.main()
    launch.assert_not_called()
    probe.assert_not_called()
    monkeypatch.setattr(sys, "argv", ["quickstart", "--port", "11989"])
    monkeypatch.setenv("CAO_API_HOST", "0.0.0.0")
    monkeypatch.setenv("HOME", str(checkout.parent))
    monkeypatch.setenv("CAO_HOME_DIR", "~/isolated-state")
    quickstart.main()
    probe.assert_called_once_with(11989)
    install.assert_called_once_with("a" * 40)
    launch.assert_called_once()
    server, command, environment = launch.call_args.args
    assert command == [str(server), "--host", "127.0.0.1", "--port", "11989"]
    assert environment["CAO_API_HOST"] == "127.0.0.1"
    assert environment["CAO_API_PORT"] == "11989"
    assert environment["CAO_HOME_DIR"] == str((checkout.parent / "isolated-state").resolve())
    assert environment["PATH"].split(os.pathsep)[0] == str(server.parent)
    assert environment["THREADCELLS_MCP_SERVER_COMMAND"] == str(
        server.parent / "threadcells-mcp-server"
    )


@pytest.mark.skipif(sys.platform != "linux", reason="server startup uses Linux file locking")
@pytest.mark.parametrize(
    "name", ["THREADCELLS_MCP_SERVER_COMMAND", "THREADMESH_MCP_SERVER_COMMAND"]
)
def test_respects_explicit_mcp_command(checkout, monkeypatch, name):
    launch = Mock()
    monkeypatch.setattr(os, "execve", launch)
    monkeypatch.setenv(name, "/opt/example/bin/threadcells-mcp-server")
    quickstart.start(11989)
    assert launch.call_args.args[2]["THREADCELLS_MCP_SERVER_COMMAND"] == os.environ[name]


@pytest.mark.parametrize("missing", ["python", "threadcells-server", "threadcells-mcp-server"])
def test_unknown_or_stale_install_is_preserved(checkout, monkeypatch, missing):
    monkeypatch.setattr(sys, "argv", ["quickstart", "--install-only"])
    checkout.mkdir()
    with pytest.raises(SystemExit, match="Unrecognized"):
        quickstart.main()
    fake_install(checkout, "b" * 40)
    with pytest.raises(SystemExit, match="differs from HEAD"):
        quickstart.main()
    quickstart.check_install("b" * 40)
    (checkout / "venv/bin" / missing).unlink()
    with pytest.raises(SystemExit, match="Unrecognized"):
        quickstart.check_install("b" * 40)


@pytest.mark.skipif(sys.platform != "linux", reason="server startup uses Linux file locking")
def test_cannot_start_two_quickstart_servers_on_one_database(checkout, monkeypatch):
    def launch(*_args):
        with pytest.raises(SystemExit, match="already uses this state directory"):
            quickstart.start(10002)

    monkeypatch.setattr(os, "execve", launch)
    quickstart.start(10001)
    quickstart.start(10001)


def test_busy_or_invalid_port_is_refused():
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        with pytest.raises(SystemExit, match="unavailable"):
            quickstart.check_port(listener.getsockname()[1])
    for port in (0, -1, 65536):
        with pytest.raises(SystemExit, match="65535"):
            quickstart.check_port(port)

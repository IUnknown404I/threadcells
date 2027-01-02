"""Native Windows terminal contract, no account, network, WSL or Docker required."""

import asyncio
import dataclasses
import os
import sys
import threading
import time
from pathlib import Path
from unittest.mock import AsyncMock, Mock

import pytest

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="Native ConPTY requires Windows")


@pytest.fixture
def client():
    from cli_agent_orchestrator.clients.windows_terminal import WindowsTerminals

    manager = WindowsTerminals()
    try:
        yield manager
    finally:
        manager.shutdown()


def eventually(condition):
    deadline = time.monotonic() + 10
    while not condition():
        if time.monotonic() > deadline:
            pytest.fail("Native terminal did not reach the expected state")
        time.sleep(0.05)


def test_real_input_capture_replay_exit_and_reconnect(client, tmp_path, monkeypatch):
    monkeypatch.setenv("THREADCELLS_OPERATOR_SECRET_FILE", "never-inherit")
    project = tmp_path / "Проект 1"
    project.mkdir()
    window = client.create_session("a", "one", "id-1", str(project), "test-token", "gen-1")
    key = ("a", window)
    target = client.exact_runtime_target(*key)
    assert target.process_start_ticks > 0
    assert client.get_session_root_working_directory("a") == str(project)
    path = tmp_path / "log"
    path.touch()
    client.pipe_pane(*key, str(path))
    script = """
import os,sys
assert os.environ["CAO_TERMINAL_ID"]=="id-1"
assert os.environ["CAO_TERMINAL_AUTH_TOKEN"]=="test-token"
assert os.environ["CAO_RUNTIME_GENERATION"]=="gen-1"
assert "THREADCELLS_OPERATOR_SECRET_FILE" not in os.environ
print("prompt")
response=input()
print("size",os.get_terminal_size().columns)
print("received",response[::-1])
"""
    client.launch_provider(*key, [sys.executable, "-u", "-I", "-c", script], exit_marker="EXIT")
    pane = client._get(*key)
    eventually(lambda: "prompt" in client.get_history(*key))
    position, first = pane.output_since(0)
    assert b"prompt" in first
    pane.resize(97, 31)
    with pytest.raises(Exception, match="no longer live"):
        client.send_keys(*key, "discard", pane_id="invalid")
    client.send_keys(*key, "Привет", pane_id=target.pane_id)
    eventually(lambda: "EXIT:0" in client.get_history(*key))
    assert "received тевирП" in client.get_history(*key)
    assert "size 97" in client.get_history(*key)
    assert "тевирП".encode() in pane.output_since(position)[1]
    assert "тевирП".encode() in path.read_bytes()
    assert not client.retire_runtime_pane(dataclasses.replace(target, runtime_generation="stale"))
    client.launch_provider(*key, [sys.executable, "-c", "print(1234)"], exit_marker="REDO")
    eventually(lambda: "REDO:0" in client.get_history(*key))
    assert target == client.exact_runtime_target(*key)
    assert client.retire_runtime_pane(target)
    assert client.list_sessions() == []


def test_windows_session_isolation_and_stale_identity(client, tmp_path):
    from cli_agent_orchestrator.clients.terminal_types import PaneTargetError

    root = str(tmp_path)
    first = client.create_session("session", "owner", "first", root)
    previous = client.exact_runtime_target("session", first)
    assert client.create_window("session", "review", "second", root) == "review"
    assert len(client.get_session_windows("session")) == 2
    assert client.kill_window("session", first)
    client.create_window("session", first, "replacement", root)
    assert not client.retire_runtime_pane(previous)
    with pytest.raises(PaneTargetError):
        client.send_special_key("session", first, "C-c", pane_id=previous.pane_id)
    assert client.window_exists("session", "review")
    assert client.kill_session("session")
    assert not client.session_exists("session")


def test_windows_job_reaps_real_descendants(client, tmp_path):
    import psutil

    key = ("key", "window")
    client.create_session(*key, "id", str(tmp_path))
    client.launch_provider(
        *key,
        [
            sys.executable,
            "-I",
            "-c",
            "import subprocess,sys,time;child=subprocess.Popen([sys.executable,'-I','-c','import time;time.sleep(45)']);print('child ready',flush=True);time.sleep(45)",
        ],
    )
    eventually(lambda: "child ready" in client.get_history(*key))
    target = client.exact_runtime_target(*key)
    host = psutil.Process(target.pane_pid)
    children = host.children(recursive=True)
    assert len(children) >= 2
    assert not client.retire_runtime_pane(target)
    assert client.kill_session("key")
    assert not psutil.wait_procs([host, *children], timeout=6)[1]


def test_windows_rejects_nonlocal_or_system_cwd(client):
    for name in (
        "relative",
        r"C:relative",
        r"\\host\share",
        os.environ["SystemRoot"],
        Path(os.environ["SystemRoot"]).anchor,
    ):
        with pytest.raises(ValueError):
            client.create_session("bad", "test", "term", name)
    assert client.list_sessions() == []


def test_no_implicit_shell_or_bat_launch(client, tmp_path):
    key = ("a", "b")
    client.create_session(*key, "id", str(tmp_path))
    cmd = tmp_path / "example.cmd"
    cmd.write_text("echo unsafe>bad.txt")
    with pytest.raises(ValueError):
        client.launch_provider(*key, [str(cmd)])
    with pytest.raises(RuntimeError):
        client.send_raw_keys(*key, "echo unsafe>bad.txt\r")
    assert not (tmp_path / "bad.txt").exists()


@pytest.mark.asyncio
async def test_detach_during_input_acquisition_releases_the_lease(monkeypatch):
    from cli_agent_orchestrator.clients.windows_terminal import native_terminals, serve_terminal

    waiting, detached, released = threading.Event(), threading.Event(), threading.Event()
    pane = Mock(terminal="id", identity="pane", generation="gen", clients=0)
    pane.lock = threading.RLock()
    pane.output_since.return_value = (0, b"")
    monkeypatch.setattr(native_terminals, "_get", lambda *_: pane)
    ws = AsyncMock()
    ws.receive_text.return_value = '{"type":"input","data":"x"}'
    metadata = dict(
        tmux_session="s", tmux_window="w", runtime_pane_id="pane", runtime_generation="gen"
    )

    def acquire(terminal_id):
        waiting.set()
        assert detached.wait(5)
        return "lease"

    def release(terminal_id, token):
        assert (terminal_id, token) == ("id", "lease")
        released.set()

    connection = asyncio.create_task(serve_terminal(ws, metadata, "id", 256, acquire, release))
    try:
        assert await asyncio.to_thread(waiting.wait, 5)
        connection.cancel()
        with pytest.raises(asyncio.CancelledError):
            await connection
        assert pane.clients == 0
    finally:
        detached.set()
    assert await asyncio.to_thread(released.wait, 5)
    pane.request.assert_called_once_with("write", data="x")


@pytest.mark.asyncio
async def test_reconnect_does_not_answer_earlier_probes_in_the_current_prompt(monkeypatch):
    from starlette.websockets import WebSocketDisconnect

    from cli_agent_orchestrator.clients.windows_terminal import native_terminals, serve_terminal

    probes = b"\x1b[c\x1b[>0c\x1b[6n\x1b]10;?\x1b\\\x1b]11;?\x07"
    prompt = b"\x1b[?2004h\x1b[32mReady\x1b[0m"
    pane = Mock(terminal="id", identity="pane", generation="gen", clients=0, lock=threading.RLock())
    pane.output_since.side_effect = [(2, probes + prompt), (3, probes)]
    monkeypatch.setattr(native_terminals, "_get", lambda *_: pane)
    ws = AsyncMock()
    live = asyncio.Event()

    async def sent(data):
        if data == probes:
            live.set()

    async def disconnect():
        await live.wait()
        raise WebSocketDisconnect()

    ws.send_bytes.side_effect = sent
    ws.receive_text.side_effect = disconnect
    metadata = dict(
        tmux_session="s", tmux_window="w", runtime_pane_id="pane", runtime_generation="gen"
    )
    await asyncio.wait_for(serve_terminal(ws, metadata, "id", 256, Mock(), Mock()), 2)
    assert [args[0][0] for args in ws.send_bytes.await_args_list] == [prompt, probes]
    assert pane.clients == 0
    pane.request.assert_not_called()


def test_private_cursor_query_keeps_the_reader_alive():
    import pyte

    from cli_agent_orchestrator.clients.windows_pane import _Screen

    screen = _Screen()
    stream = pyte.Stream(screen)
    stream.feed("\x1b[4;7H\x1b[?6n\x1b[6n\x1b[?5nnext")
    assert screen.responses == ["\x1b[?4;7R", "\x1b[4;7R"]
    assert "next" in screen.display[3]


def test_stop_fences_new_panes_and_rejects_replacement_server(client, tmp_path, monkeypatch):
    from cli_agent_orchestrator import windows_desktop

    client.begin_shutdown()
    with pytest.raises(RuntimeError, match="stopping"):
        client.create_session("late", "late", "0123abcd", str(tmp_path))
    assert client.live_count() == 0
    monkeypatch.setattr(windows_desktop, "_running", lambda _: (125, 9889, "replacement"))
    with pytest.raises(RuntimeError, match="server changed"):
        windows_desktop._stop(tmp_path, expected_pid=124)

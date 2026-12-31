"""Isolated DeepSeek transport, permissions and official SDK regression tests."""

from __future__ import annotations

import asyncio
import json
import os
import shlex
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from test.e2e.fixtures.deepseek_messages import reply

import pytest

from cli_agent_orchestrator import constants
from cli_agent_orchestrator.clients.tmux import tmux_client
from cli_agent_orchestrator.models.agent_profile import AgentProfile
from cli_agent_orchestrator.models.terminal import TerminalStatus
from cli_agent_orchestrator.providers import connections
from cli_agent_orchestrator.providers import deepseek_harness as harness
from cli_agent_orchestrator.providers import deepseek_terminal as terminal
from cli_agent_orchestrator.providers.contracts import (
    AdapterSettings,
    AuthenticationState,
    ProviderConfiguration,
    ProviderLaunchContext,
)

_KEY = "sk-synthetic-local-testing-only"
_TOKEN = "synthetic-terminal-auth"
_SESSION = "1" * 32


@pytest.fixture
def isolated(monkeypatch, tmp_path):
    root = tmp_path / "state"
    root.mkdir()
    monkeypatch.setenv("CAO_HOME_DIR", str(root))
    monkeypatch.setattr(constants, "CAO_HOME_DIR", root)
    monkeypatch.setattr(connections, "CAO_HOME_DIR", root)
    monkeypatch.setenv("THREADCELLS_DEEPSEEK_API_KEY", _KEY)
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    return root


def launch(role="reviewer", allowed=None, sandbox="workspace-write"):
    profile = AgentProfile(
        name="fixture",
        description="Offline profile",
        role=role,
        system_prompt="Synthetic prompt",
        model="deepseek-flash",
        codexConfig={"sandbox_mode": sandbox, "model_reasoning_effort": "high"},
        mcpServers={"cao-mcp-server": {"command": "not-a-trusted-command"}},
    )
    return ProviderLaunchContext(
        terminal_id="ee99aacc",
        tmux_session="test",
        tmux_window="offline",
        allowed_tools=["fs_*", "@cao-mcp-server"] if allowed is None else allowed,
        resolved_profile=profile,
        skill_prompt="Synthetic skills",
    )


def context(tmp_path):
    return terminal.TurnContext(
        terminal_id="ee99aacc",
        session_id=_SESSION,
        workspace=tmp_path,
        role="reviewer",
        model="deepseek-flash",
        reasoning_effort=None,
        sandbox_mode="read-only",
        system_prompt="Fixture",
        allowed_tools=frozenset({"fs_*"}),
        mcp_methods=frozenset(),
        mcp_command=None,
        mcp_env={"CAO_HOME_DIR": str(tmp_path), "CAO_TERMINAL_AUTH_TOKEN": _TOKEN},
        api_key=_KEY,
    )


@pytest.mark.parametrize(
    ("role", "sandbox", "expected", "child"),
    [
        ("developer", "workspace-write", "workspace-write", True),
        ("worker", "read-only", "read-only", True),
        ("reviewer", "danger-full-access", "read-only", True),
        ("supervisor", "workspace-write", "read-only", False),
    ],
)
def test_scope_binds_to_role_and_trusted_command(
    monkeypatch, isolated, role, sandbox, expected, child
):
    monkeypatch.setattr(terminal, "_mcp_command", lambda: sys.executable)
    data = terminal._settings(launch(role, sandbox=sandbox), "deepseek-flash")
    assert data["sandbox_mode"] == expected
    assert data["mcp_command"] == sys.executable
    assert "claim_workflow_turn_receipt" in data["mcp_methods"]
    assert ("submit_handoff_result_v1" in data["mcp_methods"]) == child
    assert ("handoff" in data["mcp_methods"]) != child
    assert "send_message" not in data["mcp_methods"]
    assert data["system_prompt"] == "Synthetic prompt\n\nSynthetic skills"
    assert data["mcp_env"]["CAO_HOME_DIR"] == str(isolated)
    assert data["mcp_env"]["CAO_RUNTIME_GENERATION"]
    assert _KEY not in json.dumps(data)
    denied = terminal._settings(launch(role, allowed=[]), "deepseek-flash")
    assert denied["mcp_methods"] == [] and denied["mcp_command"] is None
    assert denied["allowed_tools"] == []


def test_private_profile_and_no_ambient_credentials(monkeypatch, tmp_path):
    ctx = context(tmp_path)
    for variable in (
        "DEEPSEEK_BASE_URL",
        "NODE_OPTIONS",
        "DSH_HOME",
        "OPENAI_API_KEY",
        "THREADCELLS_DEEPSEEK_API_KEY",
        "CAO_HOME_DIR",
        "GITHUB_TOKEN",
    ):
        monkeypatch.setenv(variable, "unsafe")
    env = harness._environment(tmp_path, ctx)
    assert "unsafe" not in env.values()
    assert env["DEEPSEEK_API_KEY"] == _KEY
    assert env["DSH_HOME"] == str(tmp_path / "dsh")
    assert _KEY not in repr(ctx) and _TOKEN not in repr(ctx)
    projection = harness._projection(tmp_path, ctx).read_text(encoding="utf-8")
    for item in ("persistent-pwsh", "persistent-bash", "terminal-bash", "terminal-pwsh", "tool-fs"):
        assert f"- id: {item}\n  disabled: true" in projection
    assert "mode: read-only" in projection and "failOnStartupError: true" in projection
    config = terminal._read(tmp_path / "tools.json")
    for value in (_TOKEN, _KEY):
        assert value not in projection and value not in json.dumps(config)


def test_preflight_requires_reviewed_sdk_and_does_not_assume_a_key_works(
    isolated, monkeypatch, tmp_path
):
    settings = AdapterSettings()
    config = ProviderConfiguration(
        config_id="test", adapter_id="deepseek_harness", display_name="Test"
    )

    def check():
        return harness.preflight(config, settings)

    monkeypatch.setattr(harness, "resolve_cli", lambda name: None)
    assert not check().installed
    binary = tmp_path / "lib" / "bin.js"
    binary.parent.mkdir()
    binary.touch()
    monkeypatch.setattr(harness, "resolve_cli", lambda name: [str(binary)])
    package = tmp_path / "package.json"
    for version in ("other", harness.DSH_VERSION):
        package.write_text(json.dumps({"name": "@deepseek-ai/dsh", "version": version}))
        result = check()
        assert result.installed and result.compatible == (version == harness.DSH_VERSION)
    assert check().authentication == AuthenticationState.UNKNOWN
    monkeypatch.delenv("THREADCELLS_DEEPSEEK_API_KEY")
    assert check().authentication == AuthenticationState.NOT_AUTHENTICATED


def test_terminal_input_frame_may_be_split_or_contain_newlines(monkeypatch):
    data = iter([b"\x1b[20", b"0~/test\r\n", b"abc\x1b[201", b"~", b"\r\n", b"Hi\x08!\n", b""])
    monkeypatch.setattr(os, "read", lambda *_: next(data))
    assert list(terminal._inputs()) == ["/test\nabc", "H!", None]


def test_harness_final_text_usage_and_error_require_matching_session(monkeypatch, tmp_path):
    ctx = context(tmp_path)
    driver = harness.create_driver(ctx)

    def notification(name, data, session=_SESSION):
        driver._event({"sessionId": session, "event": {"type": name, "data": data}})

    def message(text):
        return {
            "message": {
                "role": "assistant",
                "content": [
                    {"type": "thinking", "text": "private"},
                    {"type": "text", "text": text},
                ],
            },
            "usage": {"inputTokens": 10, "outputTokens": 3},
        }

    async def success(method, params):
        if method == "session/prompt":
            assert params["contentBlocks"] == [{"type": "text", "text": "/clear"}]
            notification("assistant/message", message("first"))
            return {"messageId": "12"}
        assert method == "session/wait"
        notification("assistant/message", message("final"))
        notification("assistant/message", message("foreign"), session="another")
        notification("turn/end", {"reason": {"kind": "completed"}})
        return {}

    monkeypatch.setattr(driver, "_request", success)
    assert asyncio.run(driver.handle_turn("/clear")) == "final"
    assert ctx._usage == (20, 6)

    async def failed(method, params):
        if method == "session/prompt":
            return {"messageId": "13"}
        notification(
            "turn/end", {"reason": {"kind": "error", "error": {"status": 401, "message": _KEY}}}
        )
        return {}

    monkeypatch.setattr(driver, "_request", failed)
    with pytest.raises(connections.ConnectionFailure, match="^DEEPSEEK_KEY_INVALID$"):
        asyncio.run(driver.handle_turn("second"))

    async def incomplete(method, params):
        return {"messageId": "14"}

    monkeypatch.setattr(driver, "_request", incomplete)
    with pytest.raises(connections.ConnectionFailure, match="^DEEPSEEK_INCOMPLETE_RESPONSE$"):
        asyncio.run(driver.handle_turn("third"))


def test_no_secret_or_untrusted_failure_detail_reaches_terminal(tmp_path):
    clean = terminal._safe_output(context(tmp_path), f"{_KEY} {_TOKEN}\x1b[2J")
    assert clean == "[redacted] [redacted][2J"
    assert (
        terminal._error_code(
            ExceptionGroup("group", [connections.ConnectionFailure("DEEPSEEK_RATE_LIMIT")])
        )
        == "DEEPSEEK_RATE_LIMIT"
    )
    assert terminal._error_code(connections.ConnectionFailure(_KEY)) == "DEEPSEEK_REQUEST_FAILED"


def bind_launcher(monkeypatch, callback):
    if sys.platform == "win32":
        monkeypatch.setattr(tmux_client, "launch_provider", lambda s, w, argv: callback(argv))
    else:
        from cli_agent_orchestrator.utils import terminal as tty

        monkeypatch.setattr(tty, "wait_for_shell", lambda *args, **kwargs: True)
        monkeypatch.setattr(
            tmux_client, "send_keys", lambda s, w, command: callback(shlex.split(command))
        )


def test_failure_or_missing_key_never_leaves_a_pending_ticket(isolated, monkeypatch):
    attempted = []

    def fail(argv):
        attempted.append(argv)
        data = terminal._read(Path(argv[-1]))
        assert _KEY not in json.dumps(data)
        assert data["ticket"] not in " ".join(argv)
        raise OSError("unavailable")

    bind_launcher(monkeypatch, fail)
    adapter = terminal.create_provider(launch(allowed=[]), "deepseek_api")
    with pytest.raises(OSError):
        adapter.initialize()
    assert not list(isolated.rglob("*.ticket")) and not list(isolated.rglob("launch.json"))
    monkeypatch.delenv("THREADCELLS_DEEPSEEK_API_KEY")
    with pytest.raises(connections.ConnectionFailure):
        adapter.initialize()
    assert len(attempted) == 1


@pytest.mark.parametrize("command", [None, "sh", "unrecognized", "python"])
def test_only_confirmed_driver_shutdown_is_authoritative(monkeypatch, isolated, command):
    adapter = terminal.DeepSeekProvider(launch(), "deepseek_harness", "deepseek-flash")
    monkeypatch.setattr(tmux_client, "get_pane_current_command", lambda *_: command)
    assert adapter.is_process_alive()
    folder = adapter.directory / _SESSION
    folder.mkdir(parents=True)
    terminal._write(adapter.directory / "current.json", {"session_id": _SESSION})
    terminal._write(folder / "state.json", {"status": "idle"})
    assert adapter.is_process_alive()
    terminal._write(folder / "state.json", {"status": "completed", "stopped": True})
    assert not adapter.is_process_alive()


def test_shared_driver_cancellation_on_quit(monkeypatch, isolated):
    started = threading.Event()
    stopped = threading.Event()

    def lines():
        yield "task"
        assert started.wait(3)
        yield "/exit"

    class Waiting:
        async def handle_turn(self, text):
            started.set()
            try:
                await asyncio.sleep(60)
            finally:
                stopped.set()

    monkeypatch.setattr(terminal, "_inputs", lines)
    asyncio.run(terminal._interactive(context(isolated), Waiting(), isolated / "state.json"))
    assert stopped.is_set()
    assert not (isolated / "answer.json").exists()


@pytest.mark.skipif(
    not os.environ.get("THREADCELLS_TEST_DSH_BIN")
    or not os.environ.get("THREADCELLS_TEST_DSH_NODE"),
    reason="Set the official Harness bin.js and Node paths for isolated SDK integration",
)
def test_official_sdk_conversation_mcp_and_launch_ticket(isolated, monkeypatch, tmp_path):
    """Real Harness and local MCP subprocesses. Only the upstream model HTTP service is a fixture."""
    calls = []

    class API(BaseHTTPRequestHandler):
        def do_POST(self):
            assert self.path == "/v1/messages"
            assert self.headers["x-api-key"] == _KEY
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            calls.append(body)
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            if len(calls) == 1:
                reply(
                    self.wfile,
                    body,
                    tool="mcp__threadcells__read_file",
                    arguments={"path": "code.txt"},
                )
            else:
                reply(self.wfile, body, text=f"Reply {len(calls)}")

    project = tmp_path / "project"
    project.mkdir()
    (project / "code.txt").write_text("Synthetic workspace marker", encoding="utf-8")
    server = ThreadingHTTPServer(("127.0.0.1", 0), API)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    child = None
    output = tmp_path / "output.txt"
    command = Path(sys.executable).with_name(
        "threadcells-mcp-server.exe" if sys.platform == "win32" else "threadcells-mcp-server"
    )
    assert command.is_file()
    monkeypatch.setattr(terminal, "_mcp_command", lambda: str(command))

    def start(argv):
        nonlocal child
        config = Path(argv[-1])
        env = {
            k: v
            for k, v in os.environ.items()
            if k.upper()
            in {
                "PATH",
                "SYSTEMROOT",
                "COMSPEC",
                "WINDIR",
                "PATHEXT",
                "TEMP",
                "TMP",
                "TMPDIR",
                "LANG",
                "THREADCELLS_TEST_DSH_NODE",
                "THREADCELLS_TEST_DSH_BIN",
            }
        }
        env.update(
            HOME=str(isolated),
            USERPROFILE=str(isolated),
            CAO_HOME_DIR=str(isolated),
            CAO_TERMINAL_ID="ee99aacc",
            CAO_TERMINAL_AUTH_TOKEN=_TOKEN,
            PORT=str(server.server_port),
        )
        # The endpoint override exists only in this child test process.
        bootstrap = """
import os,sys
from cli_agent_orchestrator.providers import deepseek_terminal as terminal
from cli_agent_orchestrator.providers import deepseek_harness as sdk
sdk.resolve_cli=lambda name:[os.environ["THREADCELLS_TEST_DSH_NODE"],os.environ["THREADCELLS_TEST_DSH_BIN"]]
prepare=sdk._environment
sdk._environment=lambda home,ctx:{**prepare(home,ctx),"DEEPSEEK_BASE_URL":"http://127.0.0.1:"+os.environ["PORT"]}
raise SystemExit(terminal.main())
"""
        assert _KEY not in str(argv) and _KEY not in str(terminal._read(config))
        with output.open("wb") as log:
            child = subprocess.Popen(
                [*argv[:-3], "-c", bootstrap, str(config)],
                cwd=project,
                stdin=subprocess.PIPE,
                stdout=log,
                stderr=log,
                env=env,
            )

    bind_launcher(monkeypatch, start)
    adapter = harness.factory(launch(), AdapterSettings())
    try:
        assert adapter.initialize()
        assert not list(isolated.rglob("*.ticket")) and not list(isolated.rglob("launch.json"))
        assert child and child.stdin
        for text, expected in (("Fixture\nfirst", "Reply 2"), ("second", "Reply 3")):
            child.stdin.write(("\x1b[200~" + text + "\x1b[201~\r").encode())
            child.stdin.flush()
            deadline = time.monotonic() + 20
            while adapter.get_durable_last_response() != expected:
                assert child.poll() is None and time.monotonic() < deadline, output.read_text(
                    "utf-8"
                )
                time.sleep(0.05)
            assert adapter.get_status() == TerminalStatus.COMPLETED
            usage = adapter.extract_usage_observation("")
            assert usage and usage.total_tokens == (30 if text.startswith("Fixture") else 15)
        child.stdin.write(b"\x1b[200~/exit\x1b[201~\r")
        child.stdin.flush()
        assert child.wait(12) == 0
        assert not adapter.is_process_alive()
        assert len(calls) == 3
        assert "Synthetic workspace marker" in json.dumps(calls[1])
        assert "Reply 2" in json.dumps(calls[2])
        assert {d["name"] for d in calls[0]["tools"]} == {
            "mcp__threadcells__" + n for n in (*terminal._WORKER, "list_files", "read_file")
        }
        for private in (_KEY, _TOKEN):
            assert private not in output.read_text("utf-8") and private not in json.dumps(calls)
        reconstructed = harness.factory(launch(), AdapterSettings())
        assert reconstructed.get_durable_last_response() == "Reply 3"
    finally:
        if child and child.poll() is None:
            child.terminate()
            child.wait(10)
        server.shutdown()
        server.server_close()

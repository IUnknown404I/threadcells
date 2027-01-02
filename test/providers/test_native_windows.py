"""Native launch contracts. Do not invoke a CLI, inspect a login or use a real profile."""

import json
import os
import sys
import tomllib
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from cli_agent_orchestrator.models.terminal import TerminalStatus
from cli_agent_orchestrator.providers import (
    builtin_adapters,
    claude_code,
    codex,
    copilot_cli,
    gemini_cli,
    kimi_cli,
    kiro_cli,
    native_windows,
    opencode_cli,
    q_cli,
)
from cli_agent_orchestrator.services import codex_usage_service
from cli_agent_orchestrator.utils import mcp_runtime

SESSION = "82abdd44-abac-4bdd-b7f8-db3374688aaa"
PROMPT = 'Проверь "каталог" & C:\\work\\test\\\r\n$HOME %USERPROFILE% ! /'


@pytest.fixture
def native(tmp_path, monkeypatch):
    binary = tmp_path / "install O'Neil & tools"
    binary.mkdir()
    monkeypatch.setenv("PATH", str(binary))
    monkeypatch.setenv("CODEX_HOME", str(tmp_path))
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("USERPROFILE", str(tmp_path))
    return binary


def fake_windows(monkeypatch, module):
    # Only select the provider's transport. Keep the host OS and pathlib unchanged.
    monkeypatch.setattr(module, "sys", SimpleNamespace(platform="win32", executable=sys.executable))


@pytest.mark.parametrize(
    "machine,arch,target", [("AMD64", "x64", "x86_64"), ("ARM64", "arm64", "aarch64")]
)
def test_codex_npm_uses_native_provider_pid_and_ignores_shim(
    native, monkeypatch, machine, arch, target
):
    monkeypatch.setattr(native_windows.platform, "machine", lambda: machine)
    (native / "codex.cmd").write_text("exit /b 77")
    modules = native / "node_modules" / "@openai" / "codex" / "node_modules"
    binary = (
        modules
        / "@openai"
        / f"codex-win32-{arch}"
        / "vendor"
        / f"{target}-pc-windows-msvc"
        / "bin"
        / "codex.exe"
    )
    binary.parent.mkdir(parents=True)
    binary.touch()
    later = native / "later"
    later.mkdir()
    (later / "codex.exe").touch()
    monkeypatch.setenv("PATH", os.pathsep.join([f'"{native}"', str(later)]))
    assert native_windows.provider_argv(["codex", PROMPT]) == [str(binary), PROMPT]


def test_path_lookup_never_falls_back_to_project_or_an_unknown_shim(native, monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    (tmp_path / "codex.exe").touch()
    (native / "codex.cmd").write_text("exit /b 77")
    monkeypatch.setenv("PATH", os.pathsep.join([".", "", str(native)]))
    assert native_windows.resolve_program("codex") is None
    assert native_windows.resolve_program("../codex") is None
    with pytest.raises(FileNotFoundError):
        native_windows.provider_argv(["codex"])


def test_npm_node_entrypoint_and_preflight_use_identical_verified_program(native, monkeypatch):
    fake_windows(monkeypatch, builtin_adapters)
    (native / "claude.cmd").touch()
    node = native / "node.exe"
    node.touch()
    package = "@anthropic-ai/claude-code"
    root = native / "node_modules" / package
    root.mkdir(parents=True)
    script = root / "cli.js"
    script.touch()
    manifest = root / "package.json"
    manifest.write_text(json.dumps({"name": package, "bin": {"claude": "./cli.js"}}))
    command = [str(node), str(script)]
    assert native_windows.provider_argv(["claude", PROMPT]) == [*command, PROMPT]
    result = Mock(
        side_effect=[
            SimpleNamespace(returncode=0, stdout="1.2.3"),
            SimpleNamespace(returncode=0, stdout='{"loggedIn": true}'),
        ]
    )
    monkeypatch.setattr(builtin_adapters.subprocess, "run", result)
    report = builtin_adapters._cli_preflight("claude", "claude_code")(Mock(), Mock())
    assert report.installed and report.version == "1.2.3"
    assert [call.args[0] for call in result.call_args_list] == [
        [*command, "--version"],
        [*command, "auth", "status", "--json"],
    ]
    for item in result.call_args_list:
        assert not item.kwargs.get("shell")
    (root.parent / "outside.js").touch()
    manifest.write_text(json.dumps({"name": package, "bin": "../outside.js"}))
    assert native_windows.resolve_program("claude") is None


@pytest.mark.parametrize("argument", ["invalid\0value", "😀" * 16400], ids=["nul", "too-long"])
def test_invalid_windows_argv_rejected_before_spawn(native, argument):
    (native / "codex.exe").touch()
    with pytest.raises(ValueError):
        native_windows.provider_argv(["codex", argument])


@pytest.mark.parametrize("effort", ["low", "medium", "high", "xhigh", "max", "ultra", "persistent"])
def test_codex_direct_launch_preserves_toml_and_keeps_capability_out_of_argv(
    native, monkeypatch, effort
):
    fake_windows(monkeypatch, codex)
    binary = native / "codex.exe"
    binary.touch()
    mcp = str(native / "threadcells-mcp-server.exe")
    monkeypatch.setattr(mcp_runtime, "CAO_MCP_SERVER_COMMAND", mcp)
    monkeypatch.setenv("CAO_TERMINAL_AUTH_TOKEN", "fictional-capability")
    client = Mock()
    monkeypatch.setattr(codex, "tmux_client", client)
    monkeypatch.setattr(codex, "wait_for_shell", Mock(side_effect=AssertionError))
    profile = SimpleNamespace(
        model="chosen",
        system_prompt=PROMPT,
        mcpServers={"cao-mcp-server": {}},
        codexConfig={"model_reasoning_effort": effort, "plan_mode_reasoning_effort": effort},
    )
    provider = codex.CodexProvider("abcdef12", "session", "win", "dev", resolved_profile=profile)
    monkeypatch.setattr(provider, "_handle_trust_prompt", Mock())
    monkeypatch.setattr(provider, "_wait_for_startup_ready", Mock())
    assert provider.initialize()
    call = client.launch_provider.call_args
    args = call.args[2]
    assert call.args[:2] == ("session", "win")
    assert args[0] == str(binary)
    assert call.kwargs["env"] == {"CODEX_HOME": str(native.parent)}
    assert "fictional-capability" not in str(call)
    config = tomllib.loads("\n".join(args[i + 1] for i, val in enumerate(args) if val == "-c"))
    assert args[args.index("--model") + 1] == "chosen"
    assert config["model_reasoning_effort"] == config["plan_mode_reasoning_effort"] == effort
    assert config["developer_instructions"] == PROMPT
    assert config["mcp_servers"]["cao-mcp-server"]["command"] == mcp
    assert "CAO_TERMINAL_AUTH_TOKEN" in config["mcp_servers"]["cao-mcp-server"]["env_vars"]
    for name, module in [("SessionStart", "codex_session_hook"), ("Stop", "codex_completion_hook")]:
        assert config["hooks"][name][0]["hooks"][0]["command"] == native_windows.codex_hook(module)
    marker = call.kwargs["exit_marker"]
    client.get_history.return_value = f"{marker}:0\n"
    client.get_pane_current_command.return_value = "codex"
    assert not provider._has_clean_codex_exit_to_shell(client.get_history.return_value)
    client.get_pane_current_command.return_value = "threadcells-idle"
    assert provider.get_status() == TerminalStatus.COMPLETED
    assert not provider.is_process_alive()
    client.send_keys.assert_not_called()


@pytest.mark.parametrize("role", ["supervisor", "reviewer", "worker", "developer"])
def test_desktop_protocol_permission_is_limited_to_role_and_bundled_sidecar(
    native, monkeypatch, role
):
    runtime = native / "runtime"
    runtime.mkdir()
    sidecar = native / "bin" / "threadcells-mcp-server.exe"
    sidecar.parent.mkdir()
    sidecar.touch()
    monkeypatch.setattr(
        native_windows, "sys", SimpleNamespace(executable=str(runtime / "python.exe"))
    )
    opts = native_windows.managed_mcp_options
    allowed = ["@cao-mcp-server", "fs_read"]
    args = opts(str(sidecar), role, "never", allowed)
    parsed = tomllib.loads("\n".join(args[1::2]))
    assert set(parsed) == {"mcp_servers"}
    assert set(parsed["mcp_servers"]) == {"cao-mcp-server"}
    server = parsed["mcp_servers"]["cao-mcp-server"]
    assert server["args"] == []
    methods = server["tools"]
    assert methods["claim_workflow_turn_receipt"] == {"approval_mode": "approve"}
    assert methods["load_skill"] == {"approval_mode": "approve"}
    assert ("handoff" in methods) == (role == "supervisor")
    assert ("submit_handoff_result_v1" in methods) == (role != "supervisor")
    assert "send_message" not in methods
    assert opts(str(sidecar), role, "on-request", allowed) == []
    assert opts(str(sidecar), role, "never", ["fs_read"]) == []
    assert opts(str(sidecar), None, "never", allowed) == []
    assert opts(sidecar.name, role, "never", allowed) == []
    assert opts(str(native / "other.exe"), role, "never", allowed) == []


def test_profile_mcp_override_suppresses_desktop_approval_options(native, monkeypatch):
    fake_windows(monkeypatch, codex)
    grant = Mock(return_value=[])
    monkeypatch.setattr(native_windows, "managed_mcp_options", grant)
    key = "mcp_servers.cao-mcp-server.tools.handoff.approval_mode"
    profile = SimpleNamespace(
        model=None,
        role="supervisor",
        system_prompt=PROMPT,
        mcpServers={"cao-mcp-server": {}},
        codexConfig={"approval_policy": "never", key: "prompt"},
    )
    provider = codex.CodexProvider(
        "abcdef12", "session", "win", "dev", ["@cao-mcp-server"], resolved_profile=profile
    )
    args = provider._build_codex_argv()
    grant.assert_not_called()
    assert f'{key}="prompt"' in args
    del profile.codexConfig[key]
    provider._build_codex_argv()
    grant.assert_called_once()


def test_codex_login_menu_is_reported_without_retry_or_automatic_input(native, monkeypatch):
    fake_windows(monkeypatch, codex)
    (native / "codex.exe").touch()
    client = Mock()
    monkeypatch.setattr(codex, "tmux_client", client)
    client.get_history.return_value = (
        "  Welcome to Codex, OpenAI's command-line coding agent\r\n\r\n"
        "> 1. Sign in with ChatGPT\r\n"
        "  2. Sign in with Device Code\r\n"
        "  3. Provide your own API key\r\n\r\n"
        "  Press enter to continue"
    )
    provider = codex.CodexProvider("abcdef12", "session", "win")
    with pytest.raises(codex.CodexStartupError, match="Sign in to Codex") as failure:
        provider.initialize()
    assert not isinstance(failure.value, codex.CodexStartupNoReadyError)
    client.get_history.assert_called_once()
    assert provider.get_status() == TerminalStatus.ERROR
    client.send_raw_keys.assert_not_called()
    client.send_keys.assert_not_called()
    provider._raise_if_startup_failed("Sign in with ChatGPT or provide your own API key")


def test_codex_resume_launches_the_exact_identity_and_persists_byte_boundary(native, monkeypatch):
    fake_windows(monkeypatch, codex)
    (native / "codex.exe").touch()
    log = native / "abcdef12.log"
    log.write_bytes("раньше\r\n".encode())
    monkeypatch.setattr(codex, "TERMINAL_LOG_DIR", native)
    monkeypatch.setattr(codex, "_durable_reconnect_output_boundary", lambda _: None)
    monkeypatch.setenv("CAO_API_PORT", "1234")
    client = Mock()
    client.get_pane_current_command.return_value = "threadcells-idle"
    monkeypatch.setattr(codex, "tmux_client", client)
    provider = codex.CodexProvider("abcdef12", "session", "win")
    monkeypatch.setattr(provider, "_wait_for_reconnected_runtime", Mock())
    record = Mock(return_value=True)
    token = "b" * 32
    provider.reconnect_runtime_sidecar(
        SESSION,
        attempt_token=token,
        attempt_state="reserved",
        mark_launch_dispatched=lambda: True,
        runtime_ready=lambda: None,
        record_output_boundary=record,
    )
    call = client.launch_provider.call_args
    assert call.args[2][-2:] == ["resume", SESSION]
    assert token in call.kwargs["startup_lines"][1]
    assert token in call.kwargs["exit_marker"]
    assert call.kwargs["env"]["CAO_API_PORT"] == "1234"
    assert record.call_args.args[2] == log.stat().st_size
    assert log.read_bytes().startswith("раньше\r\n".encode())
    client.send_keys.assert_not_called()


def test_exact_native_pane_selects_only_its_open_rollout_and_usage(native, monkeypatch):
    fake_windows(monkeypatch, codex)
    fake_windows(monkeypatch, codex_usage_service)
    client = Mock()
    client.get_pane_current_command.return_value = "codex"
    client.get_pane_process_id.return_value = 4455
    client.get_pane_working_directory.return_value = str(native)
    monkeypatch.setattr(codex, "tmux_client", client)
    monkeypatch.setattr(codex_usage_service, "tmux_client", client)
    path = native.parent / "sessions" / "2026" / "03" / "22" / f"rollout-time-{SESSION}.jsonl"
    path.parent.mkdir(parents=True)
    rows = [
        {
            "type": "session_meta",
            "payload": {
                "source": "cli",
                "id": SESSION,
                "cwd": str(native),
                "timestamp": "2026-03-22T00:00:00Z",
            },
        },
        {"type": "turn_context", "payload": {"model": "test"}},
        {
            "type": "event_msg",
            "payload": {
                "type": "token_count",
                "info": {"total_token_usage": {"total_tokens": 123}},
            },
        },
    ]
    complete = b"".join((json.dumps(row) + "\r\n").encode() for row in rows)
    path.write_bytes(complete + b'{"pending":')
    inventory = Mock(return_value={path})
    monkeypatch.setattr(native_windows, "open_codex_rollouts", inventory)
    provider = codex.CodexProvider("abcdef12", "session", "win")
    assert (
        provider.runtime_sidecar_resume_identity(
            expected_identity=SESSION, expected_rollout_path=path
        )
        == SESSION
    )
    inventory.assert_called_once_with(4455, native.parent / "sessions")
    assert (
        codex_usage_service._live_root_rollout({"tmux_session": "session", "tmux_window": "win"})[0]
        == path
    )
    chunk = codex_usage_service.read_codex_usage_chunk(
        path, provider_session_id=SESSION, byte_offset=0, byte_budget=65536
    )
    assert chunk.next_byte_offset == len(complete)
    assert chunk.observation.total_tokens == 123
    client.get_pane_process_id.side_effect = [4455, 4456]
    with pytest.raises(codex.ProviderError, match="pane changed"):
        provider.runtime_sidecar_resume_identity()


@pytest.mark.skipif(sys.platform != "win32", reason="Win32 sharing modes")
def test_native_rollout_writer_detection(native):
    path = native / "rollout.jsonl"
    path.touch()
    with path.open("rb"):
        assert not native_windows._has_writer(path)
    with path.open("ab"):
        assert native_windows._has_writer(path)


@pytest.mark.parametrize(
    "module,klass,name",
    [
        (claude_code, claude_code.ClaudeCodeProvider, "claude"),
        (gemini_cli, gemini_cli.GeminiCliProvider, "gemini"),
        (copilot_cli, copilot_cli.CopilotCliProvider, "copilot"),
        (kimi_cli, kimi_cli.KimiCliProvider, "kimi"),
        (opencode_cli, opencode_cli.OpenCodeCliProvider, "opencode"),
        (kiro_cli, kiro_cli.KiroCliProvider, "kiro-cli"),
        (q_cli, q_cli.QCliProvider, "q"),
    ],
)
@pytest.mark.parametrize("with_model", [False, True])
def test_direct_launch_skips_shell_and_keeps_environment_separate(
    native, monkeypatch, module, klass, name, with_model
):
    binary = native / f"{name}.exe"
    binary.touch()
    fake_windows(monkeypatch, module)
    client = Mock()
    client.get_history.return_value = "Claude Code"
    monkeypatch.setattr(module, "tmux_client", client)
    monkeypatch.setattr(module, "wait_for_shell", Mock(side_effect=AssertionError))
    if hasattr(module, "wait_until_status"):
        monkeypatch.setattr(module, "wait_until_status", Mock(return_value=True))
    profile = "worker & review" if name in {"q", "kiro-cli", "opencode"} else None
    kwargs = {}
    if with_model:
        if name in {"gemini", "kimi"}:
            from cli_agent_orchestrator.models.agent_profile import AgentProfile

            profile = "developer"
            kwargs["resolved_profile"] = AgentProfile(
                name=profile, description="Demo", system_prompt="Check", model="chosen"
            )
        else:
            kwargs["model"] = "chosen"
            if name == "copilot":
                profile = "developer"
    provider = klass("abcdef12", "session", "win", agent_profile=profile, **kwargs)
    monkeypatch.setattr(provider, "get_status", lambda: TerminalStatus.IDLE)
    if name == "claude":
        monkeypatch.setattr(provider, "_handle_startup_prompts", Mock())
    elif name == "copilot":
        monkeypatch.setattr(provider, "_accept_trust_prompts", Mock())
        monkeypatch.setattr(provider, "_supports_flag", lambda _: False)
    elif name == "kiro-cli":
        monkeypatch.setattr(provider, "_get_profile_model", lambda: None)
    elif name == "kimi":
        monkeypatch.setattr(kimi_cli.tempfile, "mkdtemp", lambda **kwargs: str(native))
    assert provider.initialize()
    call = client.launch_provider.call_args
    argv = call.args[2]
    assert argv[0] == str(binary)
    if with_model:
        assert argv[argv.index("--model") + 1] == "chosen"
    if profile and name not in {"gemini", "kimi"}:
        assert argv[argv.index("--agent") + 1] == profile
    if name == "opencode":
        assert call.kwargs["env"]["OPENCODE_CLIENT"] == "cao"
    if name == "kimi":
        assert call.kwargs["cwd"] == str(native)
        assert call.kwargs["env"]["TERM"] == "xterm-256color"
    client.send_keys.assert_not_called()

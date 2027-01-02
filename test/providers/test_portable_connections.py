"""Verify native launch preparation without signing into external accounts."""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import get_args

import pytest
from pydantic import ValidationError

from cli_agent_orchestrator import constants
from cli_agent_orchestrator.models.agent_profile import AgentProfile
from cli_agent_orchestrator.models.provider_selection import AgentChoice
from cli_agent_orchestrator.providers import builtin_adapters, portable_roles
from cli_agent_orchestrator.providers.contracts import ProviderLaunchContext
from cli_agent_orchestrator.providers.gemini_cli import GeminiCliProvider
from cli_agent_orchestrator.services import provider_connections


def context(adapter: str) -> ProviderLaunchContext:
    profile = AgentProfile(
        name="developer",
        description="Test role",
        provider=adapter,
        system_prompt="Build and verify",
        model="selected-model",
        allowedTools=["fs_read", "@cao-mcp-server"],
        mcpServers={"cao-mcp-server": {"command": "threadcells-mcp-server"}},
    )
    return ProviderLaunchContext(
        terminal_id="aa123456",
        tmux_session="test",
        tmux_window="test",
        agent_profile=profile.name,
        resolved_profile=profile,
        allowed_tools=profile.allowedTools,
        model=profile.model,
    )


@pytest.mark.parametrize(
    "adapter,directory",
    [
        ("kiro_cli", "KIRO_AGENTS_DIR"),
        ("q_cli", "Q_AGENTS_DIR"),
        ("opencode_cli", "CAO_HOME_DIR"),
        ("copilot_cli", "COPILOT_AGENTS_DIR"),
    ],
)
def test_parallel_role_publication_is_private_and_never_overwrites(
    adapter, directory, tmp_path, monkeypatch
):
    monkeypatch.setattr(constants, directory, tmp_path)
    monkeypatch.setenv("CAO_TERMINAL_AUTH_TOKEN", "test-secret-value")
    old = tmp_path / "developer.json"
    old.write_text("user profile")
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(
            pool.map(lambda _: portable_roles.native_role(context(adapter), adapter), range(8))
        )
    assert len(set(results)) == 1
    name, path = results[0]
    assert name.startswith("threadcells-developer-")
    agent = path or next(tmp_path.glob(name + ".*"))
    body = agent.read_text(encoding="utf-8")
    assert "Build and verify" in body and "test-secret-value" not in body
    assert old.read_text() == "user profile"
    agent.write_text("edited")
    with pytest.raises(ValueError):
        portable_roles.native_role(context(adapter), adapter)
    assert agent.read_text() == "edited"


def test_gemini_isolated_per_terminal(tmp_path, monkeypatch):
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    launch = context("gemini_cli")
    provider = GeminiCliProvider(
        "abc12345",
        "test",
        "test",
        "developer",
        launch.allowed_tools,
        resolved_profile=launch.resolved_profile,
    )
    try:
        argv = provider._build_gemini_argv()
        assert "--yolo" not in argv and "selected-model" in argv
        prompt = Path(provider._role_env["GEMINI_SYSTEM_MD"])
        assert prompt.read_text() == "Build and verify"
        settings = Path(provider._role_env["GEMINI_CLI_SYSTEM_DEFAULTS_PATH"])
        assert "cao-mcp-server" in json.loads(settings.read_text())["mcpServers"]
        assert not (tmp_path / ".gemini").exists()
    finally:
        provider.cleanup()
    assert not prompt.exists()


def test_connection_catalog_matches_portable_choices():
    assert set(get_args(AgentChoice.model_fields["provider"].annotation)) == set(
        provider_connections.NAMES
    )
    for name in provider_connections.NAMES:
        if name == "model_api":
            with pytest.raises(ValidationError):
                AgentChoice(provider=name)
            assert AgentChoice(provider=name, model="model-" + "1" * 24).provider == name
        elif name == "kimi_cli" and sys.platform != "linux":
            with pytest.raises(ValidationError):
                AgentChoice(provider=name)
        else:
            assert AgentChoice(provider=name).provider == name


def test_unknown_auth_is_not_connected(monkeypatch):
    for name in ("gemini_cli", "copilot_cli", "kimi_cli"):
        assert builtin_adapters._auth_command(["cli"], name).value == "unknown"


@pytest.mark.parametrize("role", ["reviewer", "investigator", "architect", "supervisor"])
def test_read_only_role_cannot_gain_write_from_builtin(role, tmp_path, monkeypatch):
    from dataclasses import replace

    monkeypatch.setattr(constants, "CAO_HOME_DIR", tmp_path)
    launch = context("opencode_cli")
    tools = constants.ROLE_TOOL_DEFAULTS["supervisor" if role == "supervisor" else "reviewer"]
    profile = launch.resolved_profile.model_copy(update={"name": role})
    launch = replace(launch, resolved_profile=profile, agent_profile=role, allowed_tools=tools)
    name, file = portable_roles.native_role(launch, "opencode_cli")
    config = json.loads(file.read_text())
    agent = config["agent"][name]
    assert all(agent["permission"][tool] == "deny" for tool in ["edit", "write", "bash"])
    assert agent["permission"]["read"] == "allow"
    assert config["tools"]["cao-mcp-server*"] is False
    assert agent["tools"]["cao-mcp-server*"] is True


def test_interactive_approval_detection():
    assert portable_roles.waiting_for_permission("Do you trust this folder?\n1. Yes\n2. No")
    assert not portable_roles.waiting_for_permission("Approve this? [y/n]\n" + "working\n" * 20)

"""Built-in provider adapter definitions behind the public V1 contract."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from importlib import metadata
from pathlib import Path
from typing import Callable, Optional

from pydantic import ConfigDict

from cli_agent_orchestrator.providers import native_windows
from cli_agent_orchestrator.providers.base import BaseProvider
from cli_agent_orchestrator.providers.connections import managed_program
from cli_agent_orchestrator.providers.contracts import (
    AdapterCapabilities,
    AdapterManifest,
    AdapterSettings,
    AuthenticationState,
    CapabilitySupport,
    ProviderAdapterDefinition,
    ProviderAdapterError,
    ProviderConfiguration,
    ProviderFactory,
    ProviderLaunchContext,
    ProviderPreflight,
    ProviderState,
)
from cli_agent_orchestrator.providers.portable_roles import native_role

try:
    IMPLEMENTATION_VERSION = metadata.version("threadcells")
except metadata.PackageNotFoundError:  # source-tree execution before installation
    IMPLEMENTATION_VERSION = "0+source"


class NoAdapterSettings(AdapterSettings):
    """Built-ins currently use profile/provider-native configuration only."""

    model_config = ConfigDict(extra="forbid")


def _manifest(
    adapter_id: str,
    display_name: str,
    description: str,
    capabilities: AdapterCapabilities,
) -> AdapterManifest:
    return AdapterManifest(
        adapter_id=adapter_id,
        display_name=display_name,
        implementation_version=IMPLEMENTATION_VERSION,
        description=description,
        capabilities=capabilities,
        configuration_schema=NoAdapterSettings.model_json_schema(),
    )


def probe_environment(adapter_id: str) -> dict[str, str]:
    allowed = {
        "PATH",
        "HOME",
        "USERPROFILE",
        "APPDATA",
        "LOCALAPPDATA",
        "TEMP",
        "TMP",
        "TMPDIR",
        "SYSTEMROOT",
        "WINDIR",
        "SYSTEMDRIVE",
        "COMSPEC",
        "PATHEXT",
        "HTTP_PROXY",
        "HTTPS_PROXY",
        "NO_PROXY",
        "SSL_CERT_FILE",
        "SSL_CERT_DIR",
        "NODE_EXTRA_CA_CERTS",
        "LANG",
        "LC_ALL",
        "XDG_CONFIG_HOME",
        "XDG_CACHE_HOME",
        "XDG_DATA_HOME",
        "BROWSER",
        "TERM",
        "SHELL",
        "PROGRAMFILES",
        "PROGRAMFILES(X86)",
    }
    if adapter_id == "claude_code":
        allowed.update(
            {
                "CLAUDE_CONFIG_DIR",
                "ANTHROPIC_BASE_URL",
                "ANTHROPIC_API_KEY",
                "ANTHROPIC_AUTH_TOKEN",
                "CLAUDE_CODE_USE_VERTEX",
                "CLAUDE_CODE_USE_FOUNDRY",
                "CLAUDE_CODE_USE_BEDROCK",
            }
        )
        if sys.platform == "win32":
            allowed.add("CLAUDE_CODE_OAUTH_TOKEN")
    if adapter_id == "codex":
        allowed.update({"CODEX_HOME", "OPENAI_API_KEY", "OPENAI_BASE_URL"})
    env = {k: v for k, v in os.environ.items() if k.upper() in allowed}
    env["DISABLE_AUTOUPDATER"] = "1"
    return env


def _safe_version(program: list[str]) -> Optional[str]:
    try:
        completed = subprocess.run(
            [*program, "--version"],
            check=False,
            capture_output=True,
            cwd=Path.home(),
            env=probe_environment(""),
            stdin=subprocess.DEVNULL,
            encoding="utf-8",
            errors="replace",
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            timeout=5,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    if completed.returncode:
        return None
    first_line = (completed.stdout or completed.stderr).splitlines()
    if not first_line:
        return None
    # Versions are public metadata, but discard unexpected terminal/control
    # output rather than reflecting arbitrary CLI text into the API.
    clean = re.sub(r"[^A-Za-z0-9 ._+()/:-]", "", first_line[0]).strip()
    return clean[:120] or None


def _auth_command(program: list[str], adapter_id: str) -> AuthenticationState:
    commands = {
        "antigravity": [*program, "models"],
        "codex": [*program, "login", "status"],
        "kiro_cli": [*program, "whoami"],
        "q_cli": [*program, "whoami"],
        "opencode_cli": [*program, "auth", "list", "--format", "json"],
        "claude_code": [*program, "auth", "status", "--json"],
    }
    command = commands.get(adapter_id)
    if command is None:
        return AuthenticationState.UNKNOWN
    try:
        completed = subprocess.run(
            command,
            check=False,
            capture_output=True,
            env=probe_environment(adapter_id),
            cwd=Path.home(),
            stdin=subprocess.DEVNULL,
            encoding="utf-8",
            errors="replace",
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            timeout=8,
        )
    except (OSError, subprocess.TimeoutExpired):
        return AuthenticationState.UNKNOWN
    if adapter_id == "antigravity" and completed.returncode:
        if "sign in" in (completed.stdout + completed.stderr).lower():
            return AuthenticationState.NOT_AUTHENTICATED
        return AuthenticationState.UNKNOWN
    if adapter_id == "opencode_cli":
        if completed.returncode:
            return AuthenticationState.UNKNOWN
        try:
            accounts = json.loads(completed.stdout or "null")
        except ValueError:
            return AuthenticationState.UNKNOWN
        # Local models also work without any stored cloud accounts.
        if isinstance(accounts, list) and accounts:
            return AuthenticationState.AUTHENTICATED
        return AuthenticationState.UNKNOWN
    if adapter_id == "claude_code":
        try:
            status = json.loads(completed.stdout or "{}")
        except json.JSONDecodeError:
            return AuthenticationState.UNKNOWN
        if not isinstance(status, dict):
            return AuthenticationState.UNKNOWN
        if status.get("loggedIn") is True and completed.returncode == 0:
            return AuthenticationState.AUTHENTICATED
        if status.get("loggedIn") is False and completed.returncode in (0, 1):
            return AuthenticationState.NOT_AUTHENTICATED
        return AuthenticationState.UNKNOWN
    return (
        AuthenticationState.NOT_AUTHENTICATED
        if completed.returncode
        else AuthenticationState.AUTHENTICATED
    )


def _cli_preflight(
    binary_name: str, adapter_id: str
) -> Callable[[ProviderConfiguration, AdapterSettings], ProviderPreflight]:
    def run(_artifact: ProviderConfiguration, _settings: AdapterSettings) -> ProviderPreflight:
        program = managed_program(binary_name)
        if program is None:
            if sys.platform == "win32":
                program = native_windows.resolve_program(binary_name)
            else:
                binary = shutil.which(binary_name)
                program = [binary] if binary else None
        if not program:
            return ProviderPreflight(
                state=ProviderState.NOT_CONFIGURED,
                installed=False,
                authentication=AuthenticationState.UNKNOWN,
                compatible=False,
                reason_code="EXECUTABLE_NOT_FOUND",
                message=f"Install {binary_name} and configure its authentication",
            )
        version = _safe_version(program)
        # Claude auth status can create a profile on a pristine PC. Do not
        # bootstrap global user state while simply browsing the catalog.
        config = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
        fresh = (
            adapter_id == "claude_code"
            and managed_program("claude") is not None
            and not config.exists()
            and not config.with_suffix(".json").exists()
            and not any(
                k.startswith(("ANTHROPIC_", "CLAUDE_CODE_USE_", "CLAUDE_CODE_OAUTH_TOKEN"))
                for k in os.environ
            )
        )
        authentication = (
            AuthenticationState.NOT_AUTHENTICATED if fresh else _auth_command(program, adapter_id)
        )
        state = (
            ProviderState.CONNECTED
            if authentication
            in {AuthenticationState.AUTHENTICATED, AuthenticationState.NOT_APPLICABLE}
            else ProviderState.NOT_CONFIGURED
        )
        reason = None
        if authentication == AuthenticationState.NOT_AUTHENTICATED:
            reason = "AUTHENTICATION_REQUIRED"
        elif authentication == AuthenticationState.UNKNOWN:
            reason = "AUTHENTICATION_UNVERIFIED"
        return ProviderPreflight(
            state=state,
            installed=True,
            authentication=authentication,
            version=version,
            compatible=True,
            reason_code=reason,
            message=(
                "Adapter runtime is available"
                if state == ProviderState.CONNECTED
                else f"Verify {binary_name} authentication using its normal operator workflow"
            ),
        )

    return run


def _require_profile(context: ProviderLaunchContext, adapter_id: str) -> str:
    if not context.agent_profile:
        raise ProviderAdapterError("PROFILE_REQUIRED", f"{adapter_id} requires an agent profile")
    return context.agent_profile


def _factory_q(context: ProviderLaunchContext, _settings: AdapterSettings) -> BaseProvider:
    from cli_agent_orchestrator.providers.q_cli import QCliProvider

    _require_profile(context, "q_cli")
    return QCliProvider(
        context.terminal_id,
        context.tmux_session,
        context.tmux_window,
        native_role(context, "q_cli")[0],
        context.allowed_tools,
        model=context.model,
    )


def _factory_kiro(context: ProviderLaunchContext, _settings: AdapterSettings) -> BaseProvider:
    from cli_agent_orchestrator.providers.kiro_cli import KiroCliProvider

    _require_profile(context, "kiro_cli")
    return KiroCliProvider(
        context.terminal_id,
        context.tmux_session,
        context.tmux_window,
        native_role(context, "kiro_cli")[0],
        context.allowed_tools,
        model=context.model,
    )


def _factory_claude(context: ProviderLaunchContext, _settings: AdapterSettings) -> BaseProvider:
    from cli_agent_orchestrator.providers.claude_code import ClaudeCodeProvider

    return ClaudeCodeProvider(
        context.terminal_id,
        context.tmux_session,
        context.tmux_window,
        context.agent_profile,
        context.allowed_tools,
        skill_prompt=context.skill_prompt,
        resolved_profile=context.resolved_profile,
        model=context.model,
    )


def _factory_codex(context: ProviderLaunchContext, _settings: AdapterSettings) -> BaseProvider:
    from cli_agent_orchestrator.providers.codex import CodexProvider

    return CodexProvider(
        context.terminal_id,
        context.tmux_session,
        context.tmux_window,
        context.agent_profile,
        context.allowed_tools,
        skill_prompt=context.skill_prompt,
        resolved_profile=context.resolved_profile,
    )


def _factory_copilot(context: ProviderLaunchContext, _settings: AdapterSettings) -> BaseProvider:
    from cli_agent_orchestrator.providers.copilot_cli import CopilotCliProvider

    return CopilotCliProvider(
        context.terminal_id,
        context.tmux_session,
        context.tmux_window,
        native_role(context, "copilot_cli")[0] or None,
        context.allowed_tools,
        model=context.model,
        interactive_permissions=context.resolved_profile is not None,
    )


def _factory_gemini(context: ProviderLaunchContext, _settings: AdapterSettings) -> BaseProvider:
    from cli_agent_orchestrator.providers.gemini_cli import GeminiCliProvider

    return GeminiCliProvider(
        context.terminal_id,
        context.tmux_session,
        context.tmux_window,
        context.agent_profile,
        context.allowed_tools,
        skill_prompt=context.skill_prompt,
        resolved_profile=context.resolved_profile,
    )


def _factory_kimi(context: ProviderLaunchContext, _settings: AdapterSettings) -> BaseProvider:
    from cli_agent_orchestrator.providers.kimi_cli import KimiCliProvider

    return KimiCliProvider(
        context.terminal_id,
        context.tmux_session,
        context.tmux_window,
        context.agent_profile,
        context.allowed_tools,
        skill_prompt=context.skill_prompt,
        resolved_profile=context.resolved_profile,
    )


def _factory_opencode(context: ProviderLaunchContext, _settings: AdapterSettings) -> BaseProvider:
    from cli_agent_orchestrator.providers.opencode_cli import OpenCodeCliProvider

    agent_name, config_path = native_role(context, "opencode_cli")
    return OpenCodeCliProvider(
        context.terminal_id,
        context.tmux_session,
        context.tmux_window,
        agent_name or None,
        context.allowed_tools,
        model=context.model,
        config_path=config_path,
    )


def _definition(
    adapter_id: str,
    display_name: str,
    binary: str,
    description: str,
    factory: ProviderFactory,
    capabilities: AdapterCapabilities,
) -> ProviderAdapterDefinition:
    return ProviderAdapterDefinition(
        manifest=_manifest(adapter_id, display_name, description, capabilities),
        settings_model=NoAdapterSettings,
        factory=factory,
        preflight=_cli_preflight(binary, adapter_id),
    )


def _managed_definition(adapter_id: str, title: str, description: str) -> ProviderAdapterDefinition:
    def preflight(config: ProviderConfiguration, settings: AdapterSettings) -> ProviderPreflight:
        if adapter_id == "antigravity":
            return _cli_preflight("agy", adapter_id)(config, settings)
        if adapter_id == "model_api":
            from cli_agent_orchestrator.providers.model_api import status

            return status()
        if adapter_id == "deepseek_api":
            from cli_agent_orchestrator.providers.deepseek_api import preflight as check_api

            return check_api(config, settings)
        from cli_agent_orchestrator.providers.deepseek_harness import preflight as check_harness

        return check_harness(config, settings)

    def factory(context: ProviderLaunchContext, settings: AdapterSettings) -> BaseProvider:
        if adapter_id in {"model_api", "antigravity"}:
            from cli_agent_orchestrator.providers.deepseek_terminal import create_provider

            return create_provider(context, adapter_id, default_model="")
        if adapter_id == "deepseek_api":
            from cli_agent_orchestrator.providers.deepseek_api import factory as api_factory

            return api_factory(context, settings)
        from cli_agent_orchestrator.providers.deepseek_harness import factory as harness_factory

        return harness_factory(context, settings)

    usage = (
        CapabilitySupport.UNSUPPORTED
        if adapter_id == "antigravity"
        else CapabilitySupport.CONDITIONAL
    )
    cap = AdapterCapabilities(
        reasoning_controls=(
            CapabilitySupport.UNSUPPORTED
            if adapter_id == "model_api"
            else CapabilitySupport.CONDITIONAL
        ),
        model_selection=CapabilitySupport.SUPPORTED,
        resume_turn=CapabilitySupport.UNSUPPORTED,
        session_persistence=CapabilitySupport.UNSUPPORTED,
        usage=usage,
        input_tokens=usage,
        output_tokens=usage,
    )
    return ProviderAdapterDefinition(
        manifest=_manifest(adapter_id, title, description, cap),
        settings_model=NoAdapterSettings,
        factory=factory,
        preflight=preflight,
    )


def builtin_adapter_definitions() -> tuple[ProviderAdapterDefinition, ...]:
    common = AdapterCapabilities(model_selection=CapabilitySupport.CONDITIONAL)
    codex = AdapterCapabilities(
        usage=CapabilitySupport.SUPPORTED,
        input_tokens=CapabilitySupport.SUPPORTED,
        output_tokens=CapabilitySupport.SUPPORTED,
        cached_input_tokens=CapabilitySupport.SUPPORTED,
        session_persistence=CapabilitySupport.SUPPORTED,
        model_selection=CapabilitySupport.SUPPORTED,
        reasoning_controls=CapabilitySupport.SUPPORTED,
    )
    claude = AdapterCapabilities(
        reasoning_controls=CapabilitySupport.CONDITIONAL,
        structured_completion=CapabilitySupport.CONDITIONAL,
        usage=CapabilitySupport.CONDITIONAL,
        cached_input_tokens=CapabilitySupport.CONDITIONAL,
        input_tokens=CapabilitySupport.CONDITIONAL,
        output_tokens=CapabilitySupport.CONDITIONAL,
        session_persistence=CapabilitySupport.CONDITIONAL,
        model_selection=CapabilitySupport.SUPPORTED,
    )
    return (
        _managed_definition("antigravity", "Antigravity CLI", "Google Antigravity over ACP"),
        _managed_definition(
            "model_api", "Model API", "Direct cloud and local models with tool calling"
        ),
        _managed_definition(
            "deepseek_api",
            "DeepSeek API",
            "DeepSeek chat completions with workspace and delegation tools",
        ),
        _managed_definition(
            "deepseek_harness", "DeepSeek Harness", "Isolated DeepSeek Harness SDK session"
        ),
        _definition(
            "q_cli", "Amazon Q Developer", "q", "Amazon Q CLI adapter.", _factory_q, common
        ),
        _definition("kiro_cli", "Kiro CLI", "kiro-cli", "Kiro CLI adapter.", _factory_kiro, common),
        _definition(
            "claude_code",
            "Claude Code",
            "claude",
            "Claude Code CLI adapter.",
            _factory_claude,
            claude,
        ),
        _definition(
            "codex", "Codex", "codex", "Reference Codex CLI adapter.", _factory_codex, codex
        ),
        _definition(
            "kimi_cli", "Kimi CLI", "kimi", "Kimi coding-agent CLI adapter.", _factory_kimi, common
        ),
        _definition(
            "gemini_cli", "Gemini CLI", "gemini", "Gemini CLI adapter.", _factory_gemini, common
        ),
        _definition(
            "copilot_cli",
            "GitHub Copilot CLI",
            "copilot",
            "GitHub Copilot CLI adapter.",
            _factory_copilot,
            common,
        ),
        _definition(
            "opencode_cli",
            "OpenCode CLI",
            "opencode",
            "OpenCode CLI adapter.",
            _factory_opencode,
            common,
        ),
    )

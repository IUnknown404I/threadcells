"""Claude Code interactive adapter. Operator decisions always stay in the CLI."""

from __future__ import annotations

import json
import os
import re
import shlex
import sys
import time
import uuid
from pathlib import Path
from typing import Any, Optional

from cli_agent_orchestrator.clients.tmux import tmux_client
from cli_agent_orchestrator.models.terminal import TerminalStatus
from cli_agent_orchestrator.models.usage import UsageObservation
from cli_agent_orchestrator.providers import native_windows
from cli_agent_orchestrator.providers.base import BaseProvider
from cli_agent_orchestrator.providers.claude_usage import read_completed_usage
from cli_agent_orchestrator.providers.connections import managed_program, resolve_cli
from cli_agent_orchestrator.utils.agent_profiles import load_agent_profile
from cli_agent_orchestrator.utils.mcp_runtime import CAO_MCP_SERVER_NAME, managed_stdio_config
from cli_agent_orchestrator.utils.terminal import wait_for_shell
from cli_agent_orchestrator.utils.tool_mapping import TOOL_MAPPING


class ProviderError(Exception):
    """A startup error safe to expose without the command or terminal contents."""


_ANSI = re.compile(r"\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\))")
_RESPONSE = re.compile(r"(?m)^[ \t]*[⏺●](?:[ \t]+|$)")
_PROMPT = re.compile(r"(?m)^[ \t]*[>❯](?:[ \t]|$)")
_SEPARATOR = re.compile(r"(?m)^[ \t]*─{8,}")
_SPINNER = re.compile(r"(?m)^[ \t]*[✶✢✽✻✳·✼✸✹✺][^\n]*…")
_DONE = re.compile(r"^[✶✢✽✻✳·✼✸✹✺] .+(?: for \d| · done )")
_DECISION = re.compile(
    r"↑/↓ to navigate|enter to (?:select|confirm|submit|continue|retry|accept)|"
    r"esc to (?:cancel|deny|decline|exit|go back)|"
    r"yes, i trust this folder|yes, i accept|"
    r"do you (?:want to (?:proceed|allow)|trust (?:the files|this folder))|"
    r"choose the text style|select login method|choose a login method|"
    r"paste (?:the )?(?:authorization )?code|press enter to (?:continue|confirm)|"
    r"browser (?:didn't|did not) open|waiting for (?:login|authentication)|"
    r"not logged in .{0,8}(?:please )?run /login|"
    r"^[ \t]*❯[ \t]*(?:\d+[.)][ \t]*)?(?:yes|no|allow|deny)(?:[., ]|$)",
    re.I | re.M,
)
_FAILURE = re.compile(
    r"(?im)^\s*(?:unable to connect to anthropic services|failed to connect to "
    r"api\.anthropic\.com|invalid api key|error: (?:unknown option|option |invalid )|"
    r"error parsing --mcp-config|invalid mcp configuration)"
)
_MODEL = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9./:+_\[\]-]{0,255}")
_IDLE_COMMANDS = {"threadcells-idle", "bash", "sh", "dash", "zsh", "fish", "ksh", "ash"}


def _clean(text: str) -> str:
    return _ANSI.sub("", text).replace("\r", "").replace("\xa0", " ").rstrip()


def _screen_status(screen: str) -> TerminalStatus:
    """Only a current menu can suspend input. Discard old scrollback above the composer."""
    prompts = list(_PROMPT.finditer(screen))
    prompt = prompts[-1] if prompts else None
    before = screen[: prompt.start()] if prompt else screen
    # Claude draws an input line between two rules even while it's running.
    # The rule *above* that input is the boundary for the active spinner.
    separators = list(_SEPARATOR.finditer(before))
    start = separators[-1].start() if separators else 0
    if prompt and not screen[prompt.end() :].partition("\n")[0].strip():
        start = prompt.start()
    tail = "\n".join(screen[start:].splitlines()[-25:])
    if _DECISION.search(tail):
        return TerminalStatus.WAITING_USER_ANSWER
    if _FAILURE.search(tail):
        return TerminalStatus.ERROR
    if "esc to interrupt" in tail.lower():
        return TerminalStatus.PROCESSING
    if prompt and separators:
        previous = separators[-2].end() if len(separators) > 1 else 0
        live = before[previous : separators[-1].start()]
        if _SPINNER.search(live):
            return TerminalStatus.PROCESSING
    if _SPINNER.search(screen[prompt.end() if prompt else 0 :]):
        return TerminalStatus.PROCESSING
    if not prompt:
        return TerminalStatus.ERROR
    # A previous turn's output is not a completed response to newer input.
    after_input = prompts[-2].end() if len(prompts) > 1 else 0
    if _RESPONSE.search(before, after_input):
        return TerminalStatus.COMPLETED
    return TerminalStatus.IDLE


def _mcp_config(servers: dict[str, Any], terminal_id: str) -> str:
    """Use the installed sidecar and leave its token for Claude to expand at launch."""
    configured: dict[str, Any] = {}
    for name, source in servers.items():
        if name == CAO_MCP_SERVER_NAME:
            configured[name] = managed_stdio_config(terminal_id)
            continue
        server = dict(source) if isinstance(source, dict) else source.model_dump(exclude_none=True)
        if server.get("command"):
            # Current Claude also inherits parent variables into child processes.
            # An additional profile server does not own this terminal's authority.
            env = dict(server.get("env") or {})
            env.setdefault("CAO_TERMINAL_ID", terminal_id)
            env["CAO_TERMINAL_AUTH_TOKEN"] = ""
            server["env"] = env
        if "${CAO_TERMINAL_AUTH_TOKEN" in json.dumps(server):
            raise ProviderError("Terminal credentials are reserved for the ThreadCells server")
        configured[name] = server
    return json.dumps({"mcpServers": configured}, ensure_ascii=False)


class ClaudeCodeProvider(BaseProvider):
    """One interactive CLI and one fresh provider-native session per launch."""

    def __init__(
        self,
        terminal_id: str,
        session_name: str,
        window_name: str,
        agent_profile: Optional[str] = None,
        allowed_tools: Optional[list[str]] = None,
        skill_prompt: Optional[str] = None,
        resolved_profile: Any | None = None,
        structured_owner_authorized: bool = False,
        model: str | None = None,
    ):
        super().__init__(terminal_id, session_name, window_name, allowed_tools, skill_prompt)
        self._initialized = False
        self._agent_profile = agent_profile
        self._resolved_profile = resolved_profile
        self._structured_owner_authorized = structured_owner_authorized
        self._model = model
        self._session_id = str(uuid.uuid4())
        identity = f"threadcells:claude:{terminal_id}:{session_name}:{window_name}"
        self._exit_prefix = f"__TC_CLAUDE_{uuid.uuid5(uuid.NAMESPACE_URL, identity).hex[:12]}_"
        self._exit_marker: str | None = None
        self._exit_status: TerminalStatus | None = None
        self._directory: Path | None = None

    @property
    def paste_enter_count(self) -> int:
        # One Enter submits bracketed paste in the native CLI. An additional
        # Enter could confirm an immediately following permission dialog.
        return 1

    def _build_claude_argv(self) -> list[str]:
        # --allowedTools grants permission without asking. --tools limits
        # availability and leaves every permission decision to the operator.
        args = [
            "claude",
            "--permission-mode",
            "default",
            "--strict-mcp-config",
            "--session-id",
            self._session_id,
        ]
        profile = self._resolved_profile
        if profile is None and self._agent_profile:
            try:
                profile = load_agent_profile(self._agent_profile)
            except Exception as exc:
                raise ProviderError("Failed to load agent profile for Claude Code") from exc

        model = self._model or (profile.model if profile else None)
        if model:
            if not _MODEL.fullmatch(model):
                raise ProviderError("Invalid Claude Code model identifier")
            args.extend(["--model", model])

        prompt = (profile.system_prompt or "") if profile else ""
        if self._structured_owner_authorized:
            from cli_agent_orchestrator.services.launch_authority import (
                STRUCTURED_OWNER_AUTHORIZATION_INSTRUCTION,
            )

            prompt = STRUCTURED_OWNER_AUTHORIZATION_INSTRUCTION + "\n" + prompt
        prompt = self._apply_skill_prompt(prompt)
        if prompt:
            if "\0" in prompt or "\x1b" in prompt:
                raise ProviderError("Invalid control character in Claude Code instructions")
            # Do not let option-like prompt content be interpreted as a CLI switch.
            args.extend(
                ["--append-system-prompt", " " + prompt if prompt.startswith("-") else prompt]
            )
        if self._allowed_tools is not None and "*" not in self._allowed_tools:
            allowed = {
                tool
                for reference in self._allowed_tools
                for tool in TOOL_MAPPING["claude_code"].get(reference, ())
            }
            args.extend(["--tools", ",".join(sorted(allowed))])
        if profile and profile.mcpServers:
            args.extend(["--mcp-config", _mcp_config(profile.mcpServers, self.terminal_id)])
        return args

    def _build_claude_command(self) -> str:
        """Encode multiline instructions as one paste-safe POSIX shell command."""
        args = self._build_claude_argv()
        # A login shell can replace PATH. Prefer the same absolute executable
        # that was checked during preflight, including managed installations.
        program = resolve_cli("claude") or ["claude"]
        parts = ["env -u CLAUDECODE -u CLAUDE_CODE_ENTRYPOINT"]
        if program == managed_program("claude"):
            parts.append("DISABLE_AUTOUPDATER=1")
        config = os.environ.get("CLAUDE_CONFIG_DIR")
        if config:
            if not Path(config).is_absolute() or not config.isprintable():
                raise ProviderError("Claude Code requires an absolute configuration directory")
            parts.append(shlex.quote("CLAUDE_CONFIG_DIR=" + config))
        parts.append(shlex.join(program))
        for arg in args[1:]:
            if any(ord(char) < 32 or ord(char) == 127 for char in arg):
                # Convert control bytes to printf octal escapes, never shell input.
                encoded = "".join(
                    (
                        f"\\0{ord(char):03o}"
                        if ord(char) < 32 or ord(char) == 127
                        else "\\\\" if char == "\\" else char
                    )
                    for char in arg
                )
                parts.append(f"\"$(printf '%b' {shlex.quote(encoded)})\"")
            else:
                parts.append(shlex.quote(arg))
        # Scope cleanup to this child; retain the operator's authentication,
        # network, configuration directory and enterprise policy variables.
        return " ".join(parts)

    def _handle_startup_prompts(self, snapshot: str = "", timeout: float = 30.0) -> None:
        """Observe readiness or an interactive decision. Never send an answer."""
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            output = tmux_client.get_history(self.session_name, self.window_name) or ""
            current = _clean(output.removeprefix(snapshot))
            if current:
                status = self._classify(current)
                if self._exit_status is not None:
                    raise ProviderError("Claude Code closed before it was ready")
                if status == TerminalStatus.WAITING_USER_ANSWER:
                    return
                if _FAILURE.search("\n".join(current.splitlines()[-15:])):
                    raise ProviderError(
                        "Claude Code startup failed. Check connectivity and sign-in."
                    )
                if status in {TerminalStatus.IDLE, TerminalStatus.COMPLETED} and (
                    _SEPARATOR.search(current) or re.search(r"Claude Code v\d+", current)
                ):
                    return
            time.sleep(0.25)
        raise TimeoutError("Claude Code initialization timed out")

    def initialize(self) -> bool:
        if self._initialized:
            return self.is_process_alive()
        self._exit_status = None
        self._exit_marker = f"{self._exit_prefix}{uuid.uuid4().hex[:12]}__"
        directory = tmux_client.get_pane_working_directory(self.session_name, self.window_name)
        self._directory = Path(directory) if isinstance(directory, str) and directory else None
        snapshot = ""
        if sys.platform == "win32":
            env = {
                name: os.environ[name]
                for name in ("CLAUDE_CONFIG_DIR", "CLAUDE_CODE_OAUTH_TOKEN")
                if name in os.environ
            }
            if managed_program("claude"):
                env["DISABLE_AUTOUPDATER"] = "1"
            tmux_client.launch_provider(
                self.session_name,
                self.window_name,
                native_windows.provider_argv(self._build_claude_argv()),
                env=env,
                exit_marker=self._exit_marker,
            )
        else:
            if not wait_for_shell(tmux_client, self.session_name, self.window_name, timeout=10.0):
                raise TimeoutError("Shell initialization timed out after 10 seconds")
            command = self._build_claude_command()
            snapshot = tmux_client.get_history(self.session_name, self.window_name) or ""
            tmux_client.send_keys(
                self.session_name,
                self.window_name,
                f"{command}; printf '\\n{self._exit_marker}:%s\\n' \"$?\"",
            )
        self._handle_startup_prompts(snapshot)
        self._initialized = True
        return True

    def _classify(self, screen: str) -> TerminalStatus:
        if self._exit_status is not None:
            return self._exit_status
        # After a server restart tmux can still own the pane. Only accept
        # this terminal's sentinel when the foreground process has returned
        # to the shell (or the Windows host has observed process exit).
        marker = self._exit_marker or self._exit_prefix + r"[a-f0-9]{12}__"
        matches = list(re.finditer(rf"(?m)^{marker}:(\d+)[ \t]*$", screen))
        if (
            matches
            and tmux_client.get_pane_current_command(self.session_name, self.window_name)
            in _IDLE_COMMANDS
        ):
            self._exit_status = (
                TerminalStatus.COMPLETED if matches[-1][1] == "0" else TerminalStatus.ERROR
            )
            return self._exit_status
        return _screen_status(screen)

    def get_status(self, tail_lines: Optional[int] = None) -> TerminalStatus:
        output = tmux_client.get_history(self.session_name, self.window_name, tail_lines=tail_lines)
        return self._classify(_clean(output or ""))

    def is_process_alive(self) -> bool:
        return self._exit_status is None

    def get_idle_pattern_for_log(self) -> str:
        return r"[>❯][\s\xa0]"

    def extract_last_message_from_script(self, script_output: str) -> str:
        screen = _clean(script_output)
        matches = list(_RESPONSE.finditer(screen))
        if not matches:
            raise ValueError("No Claude Code response found")
        lines = []
        for line in screen[matches[-1].end() :].splitlines():
            if _PROMPT.match(line) or _SEPARATOR.match(line) or _DONE.match(line.strip()):
                break
            lines.append(line.rstrip())
        response = "\n".join(lines).strip()
        if not response:
            raise ValueError("Empty Claude Code response")
        return response

    def extract_usage_observation(self, script_output: str) -> UsageObservation | None:
        if not self._initialized or self._directory is None:
            return None
        return read_completed_usage(self._session_id, self._directory)

    def exit_cli(self) -> str:
        return "/exit"

    def cleanup(self) -> None:
        self._directory = None
        self._initialized = False
        self._session_id = str(uuid.uuid4())

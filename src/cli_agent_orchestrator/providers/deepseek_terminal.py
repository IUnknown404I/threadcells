"""Single-terminal transport for managed model drivers.

The terminal process owns the driver for the entire conversation. Commands, user
input and model output never share a control channel. State is scoped to a fresh
launch, and completion is read from that launch instead of parsing rendered text.
"""

from __future__ import annotations

import asyncio
import codecs
import json
import os
import re
import shlex
import shutil
import sys
import threading
import time
import uuid
from contextlib import contextmanager, suppress
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterator, Protocol

from cli_agent_orchestrator.models.terminal import TerminalStatus
from cli_agent_orchestrator.models.usage import UsageObservation
from cli_agent_orchestrator.providers.base import BaseProvider
from cli_agent_orchestrator.providers.contracts import ProviderLaunchContext
from cli_agent_orchestrator.utils.platform_files import read_text

_READY = "ThreadCells ready"
_KEYS = ("DEEPSEEK_API_KEY", "THREADCELLS_DEEPSEEK_API_KEY")
_COMMON = frozenset({"claim_workflow_turn_receipt", "complete_workflow", "owner_gate_workflow"})
_SUPERVISOR = _COMMON | {
    "assign",
    "handoff",
    "await_handoff",
    "read_delegation_result",
    "acknowledge_assigned_result",
    "retire_completed_child",
}
_WORKER = _COMMON | {"submit_handoff_result_v1"}
_MAX_INPUT = 1024 * 1024
_MAX_TURN_SECONDS = 1800
_START_SECONDS = 60
_MODULE = "cli_agent_orchestrator.providers.deepseek_terminal"
_PUBLIC_ERRORS = {
    "AUTHENTICATION_REQUIRED",
    "ANTIGRAVITY_PERMISSION_REQUIRED",
    "ANTIGRAVITY_REQUEST_FAILED",
    "DEEPSEEK_KEY_INVALID",
    "DEEPSEEK_INSUFFICIENT_BALANCE",
    "DEEPSEEK_RATE_LIMIT",
    "DEEPSEEK_REQUEST_FAILED",
    "DEEPSEEK_INCOMPLETE_RESPONSE",
    "DEEPSEEK_CONTEXT_LIMIT",
    "DEEPSEEK_TOOL_LIMIT",
    "INVALID_PROVIDER_SELECTION",
    "DSH_NOT_INSTALLED",
    "DSH_INCOMPATIBLE",
    "DSH_MCP_UNAVAILABLE",
    "DSH_REQUEST_FAILED",
    "DSH_PROTOCOL_ERROR",
    "DSH_UNAVAILABLE",
    "PROVIDER_STORAGE_FAILED",
}


@dataclass
class TurnContext:
    terminal_id: str
    session_id: str
    workspace: Path
    role: str
    model: str
    reasoning_effort: str | None
    sandbox_mode: str
    system_prompt: str = field(repr=False)
    allowed_tools: frozenset[str]
    mcp_methods: frozenset[str]
    mcp_command: str | None
    mcp_env: dict[str, str] = field(repr=False)
    api_key: str = field(repr=False)
    _usage: tuple[int, int] | None = field(default=None, init=False)

    def record_usage(self, *, input_tokens: int, output_tokens: int) -> None:
        if not all(type(n) is int and n >= 0 for n in (input_tokens, output_tokens)):
            return
        prompt, answer = self._usage or (0, 0)
        self._usage = (prompt + input_tokens, answer + output_tokens)


class Driver(Protocol):
    async def handle_turn(self, text: str) -> str: ...


def _write(path: Path, data: dict[str, Any]) -> None:
    tmp = path.with_name(uuid.uuid4().hex + ".tmp")
    if sys.platform == "win32":
        from cli_agent_orchestrator.utils.windows_files import open_file

        fd = open_file(tmp, create=True, private=True, owned=True)
    else:
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as output:
            json.dump(data, output, ensure_ascii=False)
        # A concurrent Windows reader may hold the previous file briefly.
        for attempt in range(8):
            try:
                os.replace(tmp, path)
                break
            except PermissionError:
                if sys.platform != "win32" or attempt == 7:
                    raise
                time.sleep(0.01)
    finally:
        tmp.unlink(missing_ok=True)


def _read(path: Path) -> dict[str, Any]:
    data = json.loads(read_text(path, private=True, owned=True))
    if not isinstance(data, dict):
        raise ValueError("Invalid terminal state")
    return data


def _private_directory(path: Path) -> None:
    path.mkdir(mode=0o700, exist_ok=True)
    if path.is_symlink() or path.resolve() != path.absolute():
        raise PermissionError("Invalid DeepSeek runtime location")
    if sys.platform != "win32":
        st = path.stat()
        if st.st_uid != os.geteuid() or st.st_mode & 0o077:
            raise PermissionError("Private runtime directory required")


def _mcp_command() -> str:
    from cli_agent_orchestrator.utils.mcp_runtime import CAO_MCP_SERVER_COMMAND

    command = Path(CAO_MCP_SERVER_COMMAND)
    if not command.is_absolute():
        if command.name != str(command):
            raise ValueError("Invalid ThreadCells sidecar")
        paths = [Path(p) for p in os.get_exec_path() if Path(p).is_absolute()]
        resolved = shutil.which(str(command), path=os.pathsep.join(map(str, paths)))
        if not resolved or Path(resolved).parent not in paths:
            raise FileNotFoundError("ThreadCells MCP sidecar is unavailable")
        command = Path(resolved)
    if not command.is_file():
        raise FileNotFoundError("Missing ThreadCells MCP sidecar")
    return str(command)


def _settings(launch: ProviderLaunchContext, model: str, *, adapter: str = "") -> dict[str, Any]:
    from cli_agent_orchestrator.constants import CAO_HOME_DIR, SERVER_HOST, SERVER_PORT
    from cli_agent_orchestrator.runtime_generation import ACTIVE_RUNTIME_GENERATION
    from cli_agent_orchestrator.utils.agent_profiles import load_agent_profile
    from cli_agent_orchestrator.utils.mcp_runtime import CAO_MCP_SERVER_NAME
    from cli_agent_orchestrator.utils.tool_mapping import resolve_allowed_tools

    profile = launch.resolved_profile
    if profile is None and launch.agent_profile:
        profile = load_agent_profile(launch.agent_profile)
    role = (profile.role if profile else None) or ""
    options = (profile.codexConfig if profile else None) or {}
    tools = launch.allowed_tools
    if tools is None:
        tools = resolve_allowed_tools(profile.allowedTools if profile else None, role)
    methods: frozenset[str] = frozenset()
    if (
        profile
        and CAO_MCP_SERVER_NAME in (profile.mcpServers or {})
        and (f"@{CAO_MCP_SERVER_NAME}" in tools or "*" in tools)
    ):
        if role == "supervisor":
            methods = _SUPERVISOR
        elif role in {"worker", "developer", "reviewer"}:
            methods = _WORKER
    sandbox = "read-only"
    if role in {"developer", "worker"} and options.get("sandbox_mode") in {
        "workspace-write",
        "danger-full-access",
    }:
        sandbox = "workspace-write"
    effort = options.get("model_reasoning_effort")
    if adapter != "antigravity":
        if effort == "xhigh":
            effort = "max"
        if effort not in {"off", "low", "high", "max"}:
            effort = None
    return dict(
        role=role,
        sandbox_mode=sandbox,
        model=launch.model or (profile.model if profile else None) or model,
        reasoning_effort=effort,
        system_prompt="\n\n".join(
            part
            for part in (
                profile.system_prompt if profile else None,
                launch.skill_prompt,
            )
            if part
        ),
        allowed_tools=sorted(tools),
        mcp_methods=sorted(methods),
        mcp_command=_mcp_command() if methods else None,
        mcp_env=dict(
            CAO_TERMINAL_ID=launch.terminal_id,
            CAO_API_HOST=SERVER_HOST,
            CAO_API_PORT=str(SERVER_PORT),
            CAO_HOME_DIR=str(CAO_HOME_DIR.absolute()),
            CAO_RUNTIME_GENERATION=ACTIVE_RUNTIME_GENERATION,
        ),
    )


def python_argv(module: str, path: Path) -> list[str]:
    python = Path(sys.executable)
    if sys.platform == "win32":
        python = python.with_name("python.exe")
    return [str(python), "-I", "-B", "-X", "utf8", "-u", "-m", module, str(path)]


def projected_tools(home: Path, ctx: TurnContext) -> list[str]:
    """Project only this role's approved tools, without credentials on disk."""
    config = home / "tools.json"
    _write(
        config,
        dict(
            terminal_id=ctx.terminal_id,
            session_id=ctx.session_id,
            workspace=str(ctx.workspace),
            role=ctx.role,
            model=ctx.model,
            sandbox_mode=ctx.sandbox_mode,
            allowed_tools=sorted(ctx.allowed_tools),
            mcp_methods=sorted(ctx.mcp_methods),
            mcp_command=ctx.mcp_command,
            mcp_env={
                k: v
                for k, v in ctx.mcp_env.items()
                if k
                in (
                    "CAO_HOME_DIR",
                    "CAO_API_HOST",
                    "CAO_API_PORT",
                    "CAO_TERMINAL_ID",
                    "CAO_RUNTIME_GENERATION",
                )
            },
        ),
    )
    return python_argv("cli_agent_orchestrator.providers.deepseek_harness_tools", config)


class DeepSeekProvider(BaseProvider):
    def __init__(self, launch: ProviderLaunchContext, adapter_id: str, default_model: str):
        from cli_agent_orchestrator.constants import CAO_HOME_DIR
        from cli_agent_orchestrator.providers.connections import DEEPSEEK_IDS

        if adapter_id not in DEEPSEEK_IDS | {"model_api", "antigravity"} or not re.fullmatch(
            r"[A-Za-z0-9_-]{1,96}", launch.terminal_id
        ):
            raise ValueError("Invalid terminal identity")
        super().__init__(
            launch.terminal_id,
            launch.tmux_session,
            launch.tmux_window,
            launch.allowed_tools,
            launch.skill_prompt,
        )
        self.launch = launch
        self.adapter_id = adapter_id
        self.default_model = default_model
        self.directory = CAO_HOME_DIR.absolute() / ".deepseek" / launch.terminal_id
        self._session: str | None = None

    @property
    def paste_enter_count(self) -> int:
        return 1

    def _state(self) -> dict[str, Any]:
        try:
            session = self._session or _read(self.directory / "current.json")["session_id"]
            if isinstance(session, str) and re.fullmatch("[0-9a-f]{32}", session):
                return _read(self.directory / session / "state.json")
        except (OSError, KeyError, ValueError):
            pass
        return {}

    def initialize(self) -> bool:
        from cli_agent_orchestrator.clients.tmux import tmux_client
        from cli_agent_orchestrator.providers.connections import (
            cleanup_deepseek_ticket,
            make_deepseek_ticket,
        )
        from cli_agent_orchestrator.utils.terminal import wait_for_shell

        params = _settings(self.launch, self.default_model, adapter=self.adapter_id)
        self._session = uuid.uuid4().hex
        folder = self.directory / self._session
        _private_directory(self.directory.parent)
        _private_directory(self.directory)
        folder.mkdir(mode=0o700)
        config = folder / "launch.json"
        if self.adapter_id == "antigravity":
            ticket = ""
        elif self.adapter_id == "model_api":
            from cli_agent_orchestrator.providers.model_api import load

            load(params["model"])
            ticket = make_deepseek_ticket(self.terminal_id, connection_id=params["model"])
        else:
            ticket = make_deepseek_ticket(self.terminal_id)
        try:
            _write(config, dict(**params, ticket=ticket, adapter_id=self.adapter_id))
            argv = python_argv(_MODULE, config)
            if sys.platform == "win32":
                tmux_client.launch_provider(self.session_name, self.window_name, argv)
            else:
                if not wait_for_shell(tmux_client, self.session_name, self.window_name, timeout=10):
                    raise TimeoutError("Terminal shell unavailable")
                tmux_client.send_keys(self.session_name, self.window_name, shlex.join(argv))
            deadline = time.monotonic() + _START_SECONDS
            while time.monotonic() < deadline:
                state = self._state()
                if state.get("stopped") is True or state.get("status") == TerminalStatus.ERROR:
                    raise RuntimeError("Provider could not start. Check the provider connection.")
                if state.get("status") == TerminalStatus.IDLE:
                    _write(self.directory / "current.json", {"session_id": self._session})
                    self._update_status(TerminalStatus.IDLE)
                    return True
                time.sleep(0.1)
            raise TimeoutError("Provider did not start in time")
        finally:
            if ticket:
                cleanup_deepseek_ticket(ticket)
            config.unlink(missing_ok=True)

    def get_status(self, tail_lines: int | None = None) -> TerminalStatus:
        self._update_status(TerminalStatus(self._state().get("status", TerminalStatus.ERROR)))
        return self.status

    def get_idle_pattern_for_log(self) -> str:
        return _READY

    def extract_last_message_from_script(self, script_output: str) -> str:
        return self.get_durable_last_response() or ""

    def durable_last_response_is_authoritative(self) -> bool:
        return True

    def get_durable_last_response(self) -> str | None:
        state = self._state()
        if state.get("status") != TerminalStatus.COMPLETED:
            return None
        try:
            session = state.get("session")
            if not isinstance(session, str) or not re.fullmatch("[0-9a-f]{32}", session):
                return None
            data = _read(self.directory / session / "answer.json")
            answer = data.get("text")
            if data.get("invocation") == state["invocation"] and isinstance(answer, str):
                return answer
        except (OSError, KeyError, ValueError):
            pass
        return None

    def extract_usage_observation(self, script_output: str) -> UsageObservation | None:
        state = self._state()
        usage = state.get("usage")
        if state.get("status") != TerminalStatus.COMPLETED or not usage:
            return None
        return UsageObservation(
            source_run_identity=state["invocation"],
            extractor=self.adapter_id,
            model=state["model"],
            input_tokens=usage[0],
            output_tokens=usage[1],
            total_tokens=usage[0] + usage[1],
        )

    def is_process_alive(self) -> bool:
        # A transiently missing or unfamiliar foreground command is not death.
        # The runtime service separately reconciles a confirmed dead pane or shell.
        return self._state().get("stopped") is not True

    def exit_cli(self) -> str:
        return "/exit"

    def cleanup(self) -> None:
        # The driver owns its own children. Terminal teardown owns the pane.
        self._session = None


def create_provider(
    context: ProviderLaunchContext, adapter_id: str, default_model: str = "deepseek-flash"
) -> BaseProvider:
    return DeepSeekProvider(context, adapter_id, default_model)


def _load_driver(config: Path) -> tuple[TurnContext, Driver]:
    os.environ["CAO_HOME_DIR"] = str(config.parents[3])
    for name in _KEYS:
        os.environ.pop(name, None)
    from cli_agent_orchestrator.providers import connections

    options = _read(config)
    folder = config.parent
    terminal_id = folder.parent.name
    if os.environ.get("CAO_TERMINAL_ID") != terminal_id:
        raise ValueError("Unexpected terminal")
    adapter = options.pop("adapter_id")
    ticket = options.pop("ticket")
    spec = None
    if adapter == "antigravity":
        key = ""
    elif adapter == "model_api":
        from cli_agent_orchestrator.providers.model_api import load

        model_id = options["model"]
        spec = load(model_id)
        connections.consume_deepseek_ticket(terminal_id, ticket, connection_id=model_id)
        options["model"] = spec.model
        key = spec.api_key.get_secret_value()
    else:
        key = connections.consume_deepseek_ticket(terminal_id, ticket)
    for name in ("allowed_tools", "mcp_methods"):
        options[name] = frozenset(options[name])
    if options["mcp_methods"]:
        options["mcp_env"]["CAO_TERMINAL_AUTH_TOKEN"] = os.environ["CAO_TERMINAL_AUTH_TOKEN"]
    context = TurnContext(
        terminal_id=terminal_id,
        session_id=folder.name,
        workspace=Path.cwd().resolve(),
        api_key=key,
        **options,
    )
    if spec is not None:
        from cli_agent_orchestrator.providers.deepseek_api import DeepSeekDriver

        return context, DeepSeekDriver(context, connection=spec)
    if adapter == "antigravity":
        from cli_agent_orchestrator.providers.antigravity import Antigravity

        return context, Antigravity(context)
    if adapter == "deepseek_harness":
        from cli_agent_orchestrator.providers import deepseek_harness

        return context, deepseek_harness.create_driver(context)
    if adapter == "deepseek_api":
        from cli_agent_orchestrator.providers import deepseek_api

        return context, deepseek_api.create_driver(context)
    raise ValueError("Unknown DeepSeek driver")


@contextmanager
def _terminal() -> Iterator[None]:
    if not sys.stdin.isatty():
        yield
    elif sys.platform == "win32":
        import win32console

        console = win32console.GetStdHandle(win32console.STD_INPUT_HANDLE)
        mode = console.GetConsoleMode()
        console.SetConsoleMode((mode & ~7) | 0x0200)
        try:
            yield
        finally:
            console.SetConsoleMode(mode)
    else:
        import termios
        import tty

        original = termios.tcgetattr(sys.stdin)
        tty.setcbreak(sys.stdin, termios.TCSANOW)
        try:
            # Deliver Ctrl+C as input so we can shut down the driver and MCP.
            mode = termios.tcgetattr(sys.stdin)
            mode[3] &= ~termios.ISIG
            termios.tcsetattr(sys.stdin, termios.TCSANOW, mode)
            yield
        finally:
            termios.tcsetattr(sys.stdin, termios.TCSADRAIN, original)


def _inputs() -> Iterator[str | None]:
    """Handle bracketed paste and typed lines without treating pasted newlines as Enter."""
    decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
    parts: list[str] = []
    escape = ""
    paste = False
    while chunk := os.read(0, 8192):
        for char in decoder.decode(chunk):
            if escape or char == "\x1b":
                escape += char
                if escape == "\x1b[200~":
                    paste = True
                elif escape == "\x1b[201~":
                    paste = False
                elif escape in {"\x1b", "\x1b["} or (
                    escape.startswith("\x1b[") and char.isdigit() and len(escape) < 16
                ):
                    continue
                escape = ""
            elif not paste and char in "\r\n":
                line = "".join(parts).replace("\r\n", "\n").replace("\r", "\n")
                parts.clear()
                if line.strip():
                    yield line
            elif not paste and char in "\x03\x04":
                if parts and char == "\x03":
                    parts.clear()
                    print("^C")
                else:
                    yield None
            elif not paste and char in "\x08\x7f":
                if parts:
                    parts.pop()
                    print("\b \b", end="")
            elif char.isprintable() or (paste and char in "\r\n\t"):
                if len(parts) >= _MAX_INPUT:
                    raise ValueError("Terminal input is too large")
                parts.append(char)
                if not paste:
                    print(char, end="")
    yield None


def _safe_output(context: TurnContext, answer: str) -> str:
    for secret in (context.api_key, context.mcp_env.get("CAO_TERMINAL_AUTH_TOKEN")):
        if secret:
            answer = answer.replace(secret, "[redacted]")
    return "".join(char for char in answer if char.isprintable() or char in "\n\t")


async def _interactive(context: TurnContext, driver: Driver, state: Path) -> None:
    """Receive control keys during a turn and cancel before releasing driver resources."""
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[str | None] = asyncio.Queue(maxsize=8)

    def reader() -> None:
        try:
            for line in _inputs():
                if loop.is_closed():
                    break
                asyncio.run_coroutine_threadsafe(queue.put(line), loop).result()
        except (OSError, ValueError):
            if not loop.is_closed():
                asyncio.run_coroutine_threadsafe(queue.put(None), loop)

    threading.Thread(target=reader, name="DeepSeek input", daemon=True).start()
    print(f"Agent · {context.model}\nCtrl+C or /exit to stop\n{_READY}", flush=True)
    _write(state, {"status": TerminalStatus.IDLE})
    pending = asyncio.create_task(queue.get())
    task: asyncio.Task[str] | None = None
    try:
        while True:
            if task is not None:
                await asyncio.wait((task, pending), return_when=asyncio.FIRST_COMPLETED)
                if task.done():
                    response = _safe_output(context, task.result())
                    if not response.strip():
                        raise ValueError("No text response")
                    invocation = uuid.uuid4().hex
                    _write(
                        state.with_name("answer.json"), dict(invocation=invocation, text=response)
                    )
                    _write(
                        state,
                        dict(
                            status=TerminalStatus.COMPLETED,
                            session=context.session_id,
                            usage=context._usage,
                            model=context.model,
                            invocation=invocation,
                        ),
                    )
                    print(f"\n{response}\n{_READY}", flush=True)
                    task = None
                if not pending.done():
                    continue
            text = await pending
            if text is None or text.strip() == "/exit":
                return
            pending = asyncio.create_task(queue.get())
            if task is not None:
                print("\nAgent is busy. Wait for the current reply.", flush=True)
                continue
            context._usage = None
            _write(state, {"status": TerminalStatus.PROCESSING})
            print("\nAgent is working", flush=True)
            task = asyncio.create_task(
                asyncio.wait_for(driver.handle_turn(text), _MAX_TURN_SECONDS)
            )
    finally:
        pending.cancel()
        if task is not None:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)


async def _run(config: Path) -> None:
    context, driver = _load_driver(config)
    try:
        start = getattr(driver, "start", None)
        if start:
            async with asyncio.timeout(_START_SECONDS - 10):
                await start()
        await _interactive(context, driver, config.with_name("state.json"))
    finally:
        close = getattr(driver, "close", None)
        if close:
            async with asyncio.timeout(10):
                await close()


def _error_code(error: BaseException) -> str:
    from cli_agent_orchestrator.providers.connections import ConnectionFailure

    if isinstance(error, ConnectionFailure) and error.code in _PUBLIC_ERRORS:
        return error.code
    if isinstance(error, BaseExceptionGroup):
        for nested in error.exceptions:
            code = _error_code(nested)
            if code != "DEEPSEEK_REQUEST_FAILED":
                return code
    return "DEEPSEEK_REQUEST_FAILED"


def main() -> int:
    config = Path(sys.argv[1])
    state_file = config.with_name("state.json")
    adapter = None
    try:
        adapter = _read(config).get("adapter_id")
        with _terminal():
            print("\033[?2004hStarting agent", flush=True)
            asyncio.run(_run(config))
        state = _read(state_file)
        if state.get("status") == TerminalStatus.PROCESSING:
            state = {"status": TerminalStatus.ERROR}
        _write(state_file, {**state, "stopped": True})
        return 0
    except (Exception, KeyboardInterrupt) as error:
        code = _error_code(error)
        if adapter == "antigravity" and code.startswith("DEEPSEEK_"):
            code = "ANTIGRAVITY_REQUEST_FAILED"
        if adapter == "model_api":
            code = code.replace("DEEPSEEK_", "MODEL_")
        with suppress(OSError):
            _write(state_file, {"status": TerminalStatus.ERROR, "reason": code, "stopped": True})
        print(f"\nAgent stopped ({code}). Check the connection, model and terminal settings.")
        return 1
    finally:
        print("\033[?2004l", flush=True)


if __name__ == "__main__":
    raise SystemExit(main())

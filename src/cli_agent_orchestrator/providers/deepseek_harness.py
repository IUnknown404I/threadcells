"""Official DeepSeek Harness SDK profile, using its stdio JSON-RPC protocol.

A fresh profile per launch prevents an existing web profile, plugins, local
configuration or past conversations from becoming part of a ThreadCells task.
The only model-facing tools come from the same role-bound projection as the
direct API driver. We pin the profile version because its default shell and
filesystem plugin names are part of that boundary.
"""

from __future__ import annotations

import asyncio
import json
import os
import tempfile
from contextlib import suppress
from pathlib import Path
from typing import Any

from cli_agent_orchestrator.providers.base import BaseProvider
from cli_agent_orchestrator.providers.connections import (
    DEEPSEEK_MODELS,
    ConnectionFailure,
    deepseek_key,
    resolve_cli,
)
from cli_agent_orchestrator.providers.contracts import (
    AdapterSettings,
    AuthenticationState,
    ProviderConfiguration,
    ProviderLaunchContext,
    ProviderPreflight,
    ProviderState,
)
from cli_agent_orchestrator.providers.deepseek_terminal import (
    TurnContext,
    _read,
    _write,
    create_provider,
    python_argv,
)

DSH_VERSION = "0.4.0-rc.2"
_MAX_STEPS = 16
_MAX_LINE = 16 * 1024 * 1024
_SDK_NAME = "deepseek-harness-sdk-runtime"
_DISABLED = (
    "persistent-bash",
    "persistent-pwsh",
    "terminal-bash",
    "terminal-pwsh",
    "tool-fs",
    "working-directory-context",
    "llm-retry",
    "mcp-resources",
)
_SYSTEM_ENV = {
    "PATH",
    "SYSTEMROOT",
    "COMSPEC",
    "WINDIR",
    "PATHEXT",
    "LANG",
    "LC_ALL",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
}


def _program() -> list[str]:
    argv = resolve_cli("dsh")
    if not argv:
        raise ConnectionFailure("DSH_NOT_INSTALLED")
    try:
        path = Path(argv[-1]).resolve(strict=True)
        root = path.parent.parent
        manifest = json.loads((root / "package.json").read_text(encoding="utf-8"))
        if (
            path != root / "lib" / "bin.js"
            or manifest.get("name") != "@deepseek-ai/dsh"
            or manifest.get("version") != DSH_VERSION
        ):
            raise ValueError
    except (OSError, ValueError, RuntimeError, AttributeError):
        raise ConnectionFailure("DSH_INCOMPATIBLE") from None
    return argv


def preflight(configuration: ProviderConfiguration, settings: AdapterSettings) -> ProviderPreflight:
    try:
        _program()
        present = bool(deepseek_key())
    except ConnectionFailure as exc:
        missing = exc.code == "DSH_NOT_INSTALLED"
        message = (
            f"Install DeepSeek Harness {DSH_VERSION} in Providers"
            if exc.code.startswith("DSH_")
            else "Check the local DeepSeek connection"
        )
        return ProviderPreflight(
            installed=not missing,
            state=ProviderState.ERROR,
            compatible=False,
            reason_code=exc.code,
            message=message,
        )
    return ProviderPreflight(
        installed=True,
        state=ProviderState.NOT_CONFIGURED,
        version=DSH_VERSION,
        authentication=(
            AuthenticationState.UNKNOWN if present else AuthenticationState.NOT_AUTHENTICATED
        ),
        models=DEEPSEEK_MODELS,
        reason_code="AUTHENTICATION_UNVERIFIED" if present else "AUTHENTICATION_REQUIRED",
        message="Check this key in Providers" if present else "Add a DeepSeek API key in Providers",
    )


def factory(context: ProviderLaunchContext, settings: AdapterSettings) -> BaseProvider:
    return create_provider(context, "deepseek_harness", DEEPSEEK_MODELS[0])


def _projection(home: Path, ctx: TurnContext) -> Path:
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
    argv = python_argv("cli_agent_orchestrator.providers.deepseek_harness_tools", config)
    overlay = "".join(f"- id: {row}\n  disabled: true\n" for row in _DISABLED)
    # JSON strings ensure that Windows paths cannot become YAML syntax.
    overlay += f"""- id: sandbox-policy
  config:
    mode: read-only
    workspaceRoot: !!js process.cwd()
- insert:
    - id: threadcells
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: threadcells
        transport: stdio
        command: {json.dumps(argv[0])}
        args: {json.dumps(argv[1:])}
        env:
          CAO_TERMINAL_AUTH_TOKEN: !!js process.env.CAO_TERMINAL_AUTH_TOKEN ?? ''
        startupTimeoutMs: 40000
        toolCallTimeoutMs: 620000
        failOnStartupError: true
        reconnect:
          enabled: false
"""
    patch = home / "threadcells.yml"
    patch.write_text(overlay, encoding="utf-8")
    return patch


def _environment(home: Path, ctx: TurnContext) -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if k.upper() in _SYSTEM_ENV}
    for name in ("HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TMP", "TEMP", "TMPDIR"):
        env[name] = str(home)
    # No ambient DSH profile, alternate endpoint, NODE_OPTIONS or npm plugins.
    prompt = ctx.system_prompt
    if ctx.allowed_tools or ctx.mcp_methods:
        prompt += (
            "\nThreadCells tools use the mcp__threadcells__ prefix. Use their exact names. "
            "Claim required workflow receipts before performing work. Use "
            "mcp__threadcells__submit_handoff_result_v1 for a requested delegation result."
        )
    env.update(
        DSH_HOME=str(home / "dsh"),
        DEEPSEEK_API_KEY=ctx.api_key,
        DSH_SYSTEM_PROMPT=prompt,
        CAO_TERMINAL_AUTH_TOKEN=ctx.mcp_env.get("CAO_TERMINAL_AUTH_TOKEN", ""),
    )
    return env


class HarnessDriver:
    def __init__(self, context: TurnContext):
        self.context = context
        self._home: tempfile.TemporaryDirectory[str] | None = None
        self._process: asyncio.subprocess.Process | None = None
        self._id = 0
        self._answer = ""
        self._ended = False
        self._steps = 0
        self._failure: str | None = None

    async def start(self) -> None:
        if self.context.model not in DEEPSEEK_MODELS:
            raise ConnectionFailure("INVALID_PROVIDER_SELECTION")
        argv = _program()
        self._home = tempfile.TemporaryDirectory(prefix="threadcells-harness-")
        home = Path(self._home.name).resolve()
        patch = _projection(home, self.context)
        # Launch outside the project, including for npm package resolution.
        self._process = await asyncio.create_subprocess_exec(
            *argv,
            "--profile",
            "sdk-minimal",
            "--patch",
            str(patch),
            cwd=home,
            env=_environment(home, self.context),
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
            limit=_MAX_LINE,
        )
        params: dict[str, Any] = dict(
            cwd=str(home),
            provider="deepseek-official",
            model=self.context.model,
            maxTokens=8192,
            approvalRequests=True,
        )
        if self.context.reasoning_effort:
            params["reasoningEffort"] = self.context.reasoning_effort
        result = await self._request("initialize", params)
        if result.get("serverInfo", {}).get("name") != _SDK_NAME:
            raise ConnectionFailure("DSH_INCOMPATIBLE")
        if _read(home / "tools-ready.json").get("session_id") != self.context.session_id:
            raise ConnectionFailure("DSH_MCP_UNAVAILABLE")

    async def _send(self, message: dict[str, Any]) -> None:
        if not self._process or not self._process.stdin:
            raise ConnectionFailure("DSH_UNAVAILABLE")
        self._process.stdin.write(json.dumps(message, ensure_ascii=False).encode() + b"\n")
        await self._process.stdin.drain()

    async def _request(self, method: str, params: dict[str, Any]) -> dict[str, Any]:
        if not self._process or not self._process.stdout:
            raise ConnectionFailure("DSH_UNAVAILABLE")
        self._id += 1
        await self._send(dict(jsonrpc="2.0", id=self._id, method=method, params=params))
        while raw := await self._process.stdout.readline():
            msg = json.loads(raw)
            if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0":
                raise ConnectionFailure("DSH_PROTOCOL_ERROR")
            if "method" in msg:
                if "id" in msg:
                    # Never grant shell, approval or additional permission requests.
                    await self._send(
                        dict(jsonrpc="2.0", id=msg["id"], result={"outcome": "rejected"})
                    )
                elif msg["method"] == "session.event":
                    self._event(msg["params"])
                continue
            result = msg.get("result")
            if msg.get("id") != self._id or not isinstance(result, dict):
                raise ConnectionFailure("DSH_REQUEST_FAILED")
            return result
        raise ConnectionFailure("DSH_UNAVAILABLE")

    def _event(self, params: dict[str, Any]) -> None:
        if params.get("sessionId") != self.context.session_id:
            return
        event = params["event"]
        data = event.get("data") or {}
        if event["type"] == "step/start":
            self._steps += 1
            if self._steps > _MAX_STEPS:
                raise ConnectionFailure("DEEPSEEK_TOOL_LIMIT")
        elif event["type"] == "assistant/message":
            usage = data.get("usage") or {}
            prompt, output = usage.get("inputTokens"), usage.get("outputTokens")
            if type(prompt) is int and type(output) is int:
                self.context.record_usage(input_tokens=prompt, output_tokens=output)
            message = data.get("message") or {}
            if message.get("role") != "assistant":
                raise ConnectionFailure("DSH_PROTOCOL_ERROR")
            self._answer = "".join(
                block["text"] for block in message["content"] if block["type"] == "text"
            )
        elif event["type"] == "turn/end":
            reason = data["reason"]
            self._ended = reason["kind"] == "completed"
            if reason["kind"] == "error":
                status = (reason.get("error") or {}).get("status")
                self._failure = {
                    401: "DEEPSEEK_KEY_INVALID",
                    402: "DEEPSEEK_INSUFFICIENT_BALANCE",
                    429: "DEEPSEEK_RATE_LIMIT",
                }.get(status if type(status) is int else 0, "DEEPSEEK_REQUEST_FAILED")

    async def handle_turn(self, text: str) -> str:
        self._answer = ""
        self._ended = False
        self._steps = 0
        self._failure = None
        session = {"sessionId": self.context.session_id}
        # Ordinary input only. Never execute a slash command from a workflow.
        receipt = await self._request(
            "session/prompt",
            {
                **session,
                "contentBlocks": [{"type": "text", "text": text}],
            },
        )
        if not receipt.get("messageId"):
            raise ConnectionFailure("DSH_PROTOCOL_ERROR")
        await self._request("session/wait", session)
        if self._failure:
            raise ConnectionFailure(self._failure)
        if not self._ended or not self._answer.strip():
            raise ConnectionFailure("DEEPSEEK_INCOMPLETE_RESPONSE")
        return self._answer

    async def close(self) -> None:
        process = self._process
        try:
            if process and process.returncode is None:
                with suppress(Exception):
                    async with asyncio.timeout(3):
                        await self._request("shutdown", {})
                        await process.wait()
                if process.returncode is None:
                    with suppress(ProcessLookupError):
                        process.kill()
                    await process.communicate()
        finally:
            self._process = None
            if self._home:
                self._home.cleanup()
                self._home = None


def create_driver(context: TurnContext) -> HarnessDriver:
    return HarnessDriver(context)

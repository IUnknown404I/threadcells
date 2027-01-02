"""Google Antigravity CLI via its stdio Agent Client Protocol."""

from __future__ import annotations

import asyncio
import json
import re
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any

from cli_agent_orchestrator.models.provider_selection import MODEL_ID
from cli_agent_orchestrator.providers.connections import ConnectionFailure, resolve_cli
from cli_agent_orchestrator.providers.deepseek_terminal import TurnContext, projected_tools

_LEVELS = {
    "none": "none",
    "low": "low",
    "medium": "medium",
    "high": "high",
    "extra": "xhigh",
    "extrahigh": "xhigh",
    "xhigh": "xhigh",
    "max": "max",
}
_cache: tuple[float, dict[str, Any]] | None = None


def _choices(options: list[dict[str, Any]], key: str) -> dict[str, str]:
    field = next((o for o in options if o.get("id") == key), {})
    result = {}
    for item in field.get("options", []):
        for entry in item.get("options", [item]):
            value = entry.get("value")
            if (
                isinstance(value, str)
                and re.fullmatch(MODEL_ID, value)
                and ".." not in value
                and "://" not in value
            ):
                result[value] = str(entry.get("name") or value)[:96]
    return result


def _levels(options: list[dict[str, Any]]) -> dict[str, str]:
    mapping = {}
    for value, label in _choices(options, "thought_level").items():
        level = _LEVELS.get(re.sub("[^a-z]", "", label.lower())) or _LEVELS.get(value.lower())
        if level:
            mapping[level] = value
    return mapping


def catalog() -> dict[str, Any]:
    return _cache[1] if _cache and _cache[0] > time.monotonic() else {}


class Antigravity:
    def __init__(self, context: TurnContext | None = None):
        self.context = context
        self.child: asyncio.subprocess.Process | None = None
        self.serial = 0
        self.session = ""
        self.options: list[dict[str, Any]] = []
        self.answer: list[str] = []
        self.size = 0
        self.denied = False

    async def send(self, message: dict[str, Any]) -> None:
        assert self.child and self.child.stdin
        self.child.stdin.write((json.dumps({"jsonrpc": "2.0", **message}) + "\n").encode())
        await self.child.stdin.drain()

    async def call(self, method: str, **params: Any) -> dict[str, Any]:
        assert self.child and self.child.stdout
        self.serial += 1
        await self.send({"id": self.serial, "method": method, "params": params})
        while raw := await self.child.stdout.readline():
            msg = json.loads(raw)
            if "method" in msg:
                if "id" in msg:
                    if msg["method"] == "session/request_permission":
                        self.denied = True
                        await self.send(
                            {"id": msg["id"], "result": {"outcome": {"outcome": "cancelled"}}}
                        )
                    else:
                        await self.send(
                            {
                                "id": msg["id"],
                                "error": {"code": -32601, "message": "Unsupported client request"},
                            }
                        )
                elif (
                    msg["method"] == "session/update"
                    and msg["params"].get("sessionId") == self.session
                ):
                    update = msg["params"]["update"]
                    if update["sessionUpdate"] == "agent_message_chunk":
                        content = update["content"]
                        if content["type"] == "text":
                            self.size += len(content["text"])
                            if self.size > 1_048_576:
                                raise ValueError("Antigravity answer too large")
                            self.answer.append(content["text"])
                    elif update["sessionUpdate"] == "config_option_update":
                        self.options = update["configOptions"]
                continue
            if isinstance(msg.get("error"), dict) and msg["error"].get("code") == -32000:
                raise ConnectionFailure("AUTHENTICATION_REQUIRED")
            if msg.get("id") != self.serial or not isinstance(msg.get("result"), dict):
                raise ConnectionFailure("ANTIGRAVITY_REQUEST_FAILED")
            result: dict[str, Any] = msg["result"]
            if "configOptions" in result:
                self.options = result["configOptions"]
            return result
        raise ConnectionFailure("ANTIGRAVITY_REQUEST_FAILED")

    async def choose(self, key: str, value: str) -> None:
        if value not in _choices(self.options, key):
            raise ConnectionFailure("INVALID_PROVIDER_SELECTION")
        await self.call(
            "session/set_config_option", sessionId=self.session, configId=key, value=value
        )
        if not any(o.get("id") == key and o.get("currentValue") == value for o in self.options):
            raise ConnectionFailure("INVALID_PROVIDER_SELECTION")

    async def connect(self, cwd: Path) -> None:
        from cli_agent_orchestrator.providers.builtin_adapters import probe_environment

        program = resolve_cli("agy")
        if not program:
            raise FileNotFoundError("Install Antigravity CLI")
        self.child = await asyncio.create_subprocess_exec(
            *program,
            "acp",
            "--include-default-customizations=false",
            "--disable-telemetry",
            "--sandbox",
            cwd=cwd,
            env=probe_environment("antigravity"),
            stdin=-1,
            stdout=-1,
            stderr=subprocess.DEVNULL,
            limit=2_097_152,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        await self.call(
            "initialize",
            protocolVersion=1,
            clientCapabilities={},
            clientInfo={"name": "ThreadCells", "version": "1"},
        )
        servers = []
        ctx = self.context
        if ctx and ctx.mcp_command and ctx.mcp_methods:
            directory = (
                Path(ctx.mcp_env["CAO_HOME_DIR"]) / ".deepseek" / ctx.terminal_id / ctx.session_id
            )
            argv = projected_tools(directory, ctx)
            servers.append(
                {
                    "name": "cao-mcp-server",
                    "command": argv[0],
                    "args": argv[1:],
                    "env": [
                        {
                            "name": "CAO_TERMINAL_AUTH_TOKEN",
                            "value": ctx.mcp_env["CAO_TERMINAL_AUTH_TOKEN"],
                        }
                    ],
                }
            )
        result = await self.call("session/new", cwd=str(cwd), mcpServers=servers)
        self.session = result["sessionId"]

    async def start(self) -> None:
        ctx = self.context
        assert ctx
        await self.connect(ctx.workspace)
        if ctx.model:
            await self.choose("model", ctx.model)
        else:
            ctx.model = next(
                (o["currentValue"] for o in self.options if o["id"] == "model"), "Antigravity"
            )
        if ctx.reasoning_effort:
            effort = _levels(self.options).get(ctx.reasoning_effort)
            if not effort:
                raise ConnectionFailure("INVALID_PROVIDER_SELECTION")
            await self.choose("thought_level", effort)
        if ctx.sandbox_mode == "read-only":
            await self.call("session/set_mode", sessionId=self.session, modeId="plan")

    async def handle_turn(self, text: str) -> str:
        assert self.context
        self.answer = []
        self.size = 0
        self.denied = False
        prompt = self.context.system_prompt + "\n\n" + text
        result = await self.call(
            "session/prompt", sessionId=self.session, prompt=[{"type": "text", "text": prompt}]
        )
        if self.denied or result.get("stopReason") != "end_turn":
            raise ConnectionFailure(
                "ANTIGRAVITY_PERMISSION_REQUIRED" if self.denied else "ANTIGRAVITY_REQUEST_FAILED"
            )
        return "".join(self.answer)

    async def close(self) -> None:
        child = self.child
        if child and child.returncode is None:
            if child.stdin:
                child.stdin.close()
            try:
                await asyncio.wait_for(child.wait(), 2)
            except TimeoutError:
                child.kill()
                await child.wait()


async def _discover() -> dict[str, Any]:
    client = Antigravity()
    with tempfile.TemporaryDirectory(prefix="threadcells-models-") as folder:
        try:
            async with asyncio.timeout(18):
                await client.connect(Path(folder))
                default = next(
                    (o.get("currentValue") for o in client.options if o["id"] == "model"), None
                )
                models: list[dict[str, Any]] = []
                for value, label in list(_choices(client.options, "model").items())[:40]:
                    if value != default or models:
                        await client.choose("model", value)
                    models.append(
                        {
                            "id": value,
                            "label": label,
                            "reasoning_levels": list(_levels(client.options)),
                        }
                    )
                if not models:
                    raise ValueError("No models advertised")
                return {
                    "models": models,
                    "default_model": default if any(m["id"] == default for m in models) else None,
                }
        finally:
            await client.close()


def refresh() -> None:
    global _cache
    _cache = None
    try:
        result = asyncio.run(_discover())
    except (OSError, ValueError, KeyError, TypeError, ConnectionFailure) as exc:
        raise ConnectionFailure("PROVIDER_ACTION_UNAVAILABLE") from exc
    _cache = (time.monotonic() + 900, result)

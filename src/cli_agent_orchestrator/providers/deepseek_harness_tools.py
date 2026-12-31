"""Stdio MCP projection for the Harness's isolated, built-in SDK profile."""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path
from typing import Any

from cli_agent_orchestrator.providers.deepseek_terminal import (
    _KEYS,
    TurnContext,
    _read,
    _write,
)


async def serve(config: Path) -> None:
    for variable in _KEYS:
        os.environ.pop(variable, None)
    params = _read(config)
    os.environ["CAO_HOME_DIR"] = params["mcp_env"]["CAO_HOME_DIR"]
    if params["mcp_methods"]:
        params["mcp_env"]["CAO_TERMINAL_AUTH_TOKEN"] = os.environ.pop("CAO_TERMINAL_AUTH_TOKEN")
    for field in ("allowed_tools", "mcp_methods"):
        params[field] = frozenset(params[field])
    params["workspace"] = Path(params["workspace"])
    ctx = TurnContext(**params, api_key="", system_prompt="", reasoning_effort=None)
    from mcp import types
    from mcp.server.lowlevel import Server
    from mcp.server.stdio import stdio_server

    from cli_agent_orchestrator.providers.deepseek_tools import AgentTools

    tools = AgentTools(ctx)
    server: Server = Server("threadcells")
    try:
        await tools.start()
        schema = [row["function"] for row in tools.schemas]
        allowed = {item["name"] for item in schema}
        if not ctx.mcp_methods.issubset(allowed):
            raise RuntimeError("Missing workflow tools")

        @server.list_tools()
        async def list_tools() -> list[types.Tool]:
            _write(config.with_name("tools-ready.json"), {"session_id": ctx.session_id})
            return [
                types.Tool(
                    name=item["name"],
                    description=item["description"],
                    inputSchema=item["parameters"],
                )
                for item in schema
            ]

        @server.call_tool()
        async def call_tool(name: str, arguments: dict[str, Any]) -> list[types.TextContent]:
            if name not in allowed:
                raise ValueError("Tool not available")
            try:
                text = await tools.call(name, arguments)
            except Exception:
                raise RuntimeError("ThreadCells tool failed") from None
            return [types.TextContent(type="text", text=text)]

        async with stdio_server() as (reader, writer):
            await server.run(reader, writer, server.create_initialization_options())
    finally:
        await tools.close()


if __name__ == "__main__":
    try:
        asyncio.run(serve(Path(sys.argv[1])))
    except Exception:
        raise SystemExit(1) from None

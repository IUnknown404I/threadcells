"""Launch Kimi with the managed MCP environment in an anonymous Linux file."""

import json
import os
import sys
from pathlib import Path

from cli_agent_orchestrator.utils.mcp_runtime import (
    CAO_MCP_SERVER_COMMAND,
    CAO_MCP_SERVER_NAME,
    MCP_RUNTIME_ENV,
)


def main() -> None:
    # Kimi takes literal env values. Keep the per-terminal capability out of
    # command arguments, provider transcripts and persistent settings.
    names = ("CAO_TERMINAL_ID", "CAO_TERMINAL_AUTH_TOKEN", *MCP_RUNTIME_ENV)
    server = {
        "command": CAO_MCP_SERVER_COMMAND,
        "env": {name: os.environ[name] for name in names if name in os.environ},
    }
    if not hasattr(os, "memfd_create"):
        raise RuntimeError("Managed Kimi MCP requires an anonymous Linux descriptor")
    fd = os.memfd_create("threadcells-kimi-mcp")
    with os.fdopen(fd, "w+", encoding="utf-8") as config:
        json.dump({"mcpServers": {CAO_MCP_SERVER_NAME: server}}, config)
        config.flush()
        config.seek(0)
        os.set_inheritable(fd, True)
        # Supplying a file disables Kimi's implicit global config. Keep its normal
        # precedence ahead of the per-terminal config without reading user secrets.
        share = os.environ.get("KIMI_SHARE_DIR")
        global_config = (Path(share) if share else Path.home() / ".kimi") / "mcp.json"
        args = ["kimi", *sys.argv[1:]]
        if global_config.is_file():
            args.extend(["--mcp-config-file", str(global_config)])
        args.extend(["--mcp-config-file", f"/proc/self/fd/{fd}"])
        os.execvp("kimi", args)


if __name__ == "__main__":
    main()

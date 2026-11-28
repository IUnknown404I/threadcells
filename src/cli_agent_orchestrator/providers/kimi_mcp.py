"""Launch Kimi with the managed MCP environment in an anonymous Linux file."""

import json
import os
import sys

from cli_agent_orchestrator.utils.mcp_runtime import CAO_MCP_SERVER_COMMAND, CAO_MCP_SERVER_NAME


def main() -> None:
    # Kimi takes literal env values. Keep the per-terminal capability out of
    # command arguments, provider transcripts and persistent settings.
    names = ("CAO_TERMINAL_ID", "CAO_TERMINAL_AUTH_TOKEN")
    server = {
        "command": CAO_MCP_SERVER_COMMAND,
        "env": {name: os.environ[name] for name in names if name in os.environ},
    }
    fd = os.memfd_create("threadcells-kimi-mcp")
    with os.fdopen(fd, "w+", encoding="utf-8") as config:
        json.dump({"mcpServers": {CAO_MCP_SERVER_NAME: server}}, config)
        config.flush()
        config.seek(0)
        os.set_inheritable(fd, True)
        os.execvp("kimi", ["kimi", *sys.argv[1:], "--mcp-config-file", f"/proc/self/fd/{fd}"])


if __name__ == "__main__":
    main()

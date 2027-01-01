"""Materialize immutable role definitions for CLIs that require named agents."""

import hashlib
import json
import os
import re
import tempfile
from pathlib import Path

import frontmatter

from cli_agent_orchestrator import constants
from cli_agent_orchestrator.models.provider_selection import PORTABLE_PROFILES
from cli_agent_orchestrator.providers.contracts import ProviderLaunchContext
from cli_agent_orchestrator.utils.mcp_runtime import CAO_MCP_SERVER_NAME, managed_stdio_config
from cli_agent_orchestrator.utils.opencode_permissions import cao_tools_to_opencode_permission


def _publish(directory: Path, name: str, content: str) -> Path:
    """Never replace an existing agent, even on simultaneous launches."""
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    dest = directory / name
    if directory.is_symlink() or directory.resolve() != directory.absolute():
        raise ValueError("Unsafe CLI agent directory")
    payload = content.encode("utf-8")
    # Link the finished file atomically. Other sessions must never read a partial role.
    with tempfile.NamedTemporaryFile(dir=directory, delete=False) as stream:
        temporary = Path(stream.name)
    try:
        temporary.write_bytes(payload)
        try:
            os.link(temporary, dest)
        except FileExistsError:
            if dest.is_symlink() or not dest.is_file() or dest.read_bytes() != payload:
                raise ValueError("Conflicting CLI agent definition") from None
    finally:
        temporary.unlink(missing_ok=True)
    return dest


def native_role(context: ProviderLaunchContext, adapter: str) -> tuple[str, Path | None]:
    """Create only shipped roles. No project context or credential values on disk."""
    profile = context.resolved_profile
    role = context.agent_profile or ""
    if not profile or role not in PORTABLE_PROFILES or role != profile.name:
        return role, None

    prompt = profile.system_prompt or ""
    tools = (
        context.allowed_tools if context.allowed_tools is not None else profile.allowedTools or []
    )
    # @builtin is a category marker in ThreadCells, but enables every tool in
    # several CLIs. Publish only the concrete permissions of this role.
    tools = [tool for tool in tools if tool != "@builtin"]
    if "fs_*" in tools:
        tools = list(
            dict.fromkeys([t for t in tools if t != "fs_*"] + ["fs_read", "fs_list", "fs_write"])
        )
    mcp = (
        {CAO_MCP_SERVER_NAME: managed_stdio_config()}
        if CAO_MCP_SERVER_NAME in (profile.mcpServers or {})
        else {}
    )
    identity = json.dumps(
        [1, role, prompt, profile.description, tools, mcp, context.model], sort_keys=True
    )
    name = f"threadcells-{role}-{hashlib.sha256(identity.encode()).hexdigest()[:12]}"
    if adapter == "copilot_cli":
        agent = frontmatter.Post(prompt, name=name, description=profile.description)
        _publish(constants.COPILOT_AGENTS_DIR, name + ".agent.md", frontmatter.dumps(agent))
    elif adapter in ("kiro_cli", "q_cli"):
        directory = constants.KIRO_AGENTS_DIR if adapter == "kiro_cli" else constants.Q_AGENTS_DIR
        agent_json = dict(
            name=name,
            description=profile.description,
            prompt=prompt,
            tools=tools,
            allowedTools=tools,
            mcpServers=mcp,
        )
        if context.model:
            agent_json["model"] = context.model
        _publish(directory, name + ".json", json.dumps(agent_json, sort_keys=True))
    elif adapter == "opencode_cli":
        authorized = {f"{key}*": True for key in mcp if "*" in tools or f"@{key}" in tools}
        config = {
            "tools": {f"{key}*": False for key in mcp},
            "agent": {
                name: {
                    "description": profile.description,
                    "mode": "primary",
                    "tools": authorized,
                    "prompt": prompt,
                    "permission": cao_tools_to_opencode_permission(tools),
                }
            },
            "mcp": {
                key: {"type": "local", "command": [server["command"]], "enabled": True}
                for key, server in mcp.items()
            },
        }
        path = _publish(
            constants.CAO_HOME_DIR / "opencode" / name,
            "opencode.json",
            json.dumps(config, sort_keys=True),
        )
        return name, path
    else:
        raise ValueError("Unsupported native agent")
    return name, None


def waiting_for_permission(output: str) -> bool:
    """Identify a live approval menu without answering it for the user."""
    tail = "\n".join(output.rstrip().splitlines()[-14:]).lower()
    return bool(
        re.search(
            r"trust (?:this|the) (?:folder|directory|workspace)|allow (?:execution|this|once)|approve (?:this|the)|do you want to (?:proceed|allow)|permission required",
            tail,
        )
        and re.search(r"\[y/n\]|\(y/n\)|\b(?:deny|reject|cancel|no|esc)\b", tail)
    )

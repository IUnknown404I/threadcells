"""Bounded tools shared by the DeepSeek API loop and the Harness MCP bridge."""

from __future__ import annotations

import asyncio
import json
import os
import re
import secrets
import stat
import sys
import threading
from contextlib import AsyncExitStack, ExitStack
from datetime import timedelta
from pathlib import Path, PureWindowsPath
from typing import TYPE_CHECKING, Any

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

if TYPE_CHECKING:
    from cli_agent_orchestrator.providers.deepseek_terminal import TurnContext

MAX_FILE_BYTES = 64 * 1024
_PRIVATE = re.compile(
    r"(?:^\.|^id_(?:rsa|ed25519)|credential|password|secret|(?:^|[-_.])token(?:[-_.]|$)|"
    r"\.(?:pem|key|pfx|p12|kdbx|db|sqlite3?|log|env)$)",
    re.I,
)


def _child(name: str) -> bool:
    return (
        bool(name.strip())
        and len(name) <= 240
        and not _PRIVATE.search(name)
        and name == name.rstrip(" .")
        and not re.search(r'[\\/:*?"<>|\x00-\x1f]', name)
        and not PureWindowsPath(name).is_reserved()
    )


def _parts(path: str) -> list[str]:
    parts = path.split("/")
    if len(parts) > 24 or not all(_child(p) for p in parts):
        raise ValueError("Invalid path")
    return parts


def _read(path: Path, directory: int | None) -> bytes:
    if sys.platform == "win32":
        from cli_agent_orchestrator.utils.windows_files import open_file

        fd = open_file(path)
    else:
        fd = os.open(path.name, os.O_NOFOLLOW | os.O_RDONLY | os.O_NONBLOCK, dir_fd=directory)
    with os.fdopen(fd, "rb") as handle:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > MAX_FILE_BYTES:
            raise ValueError("Not a small regular file")
        data = handle.read(MAX_FILE_BYTES + 1)
        if len(data) > MAX_FILE_BYTES or b"\x00" in data:
            raise ValueError("Not UTF-8 text")
        return data


class Workspace:
    """Pin ancestors, reject links, and never overwrite an unseen or changed file."""

    def __init__(self, root: Path):
        self.root = root.resolve(strict=True)
        from cli_agent_orchestrator.constants import CAO_HOME_DIR

        self.protected = CAO_HOME_DIR.resolve()
        self.lock = threading.Lock()
        self.seen: dict[Path, bytes] = {}

    def run(self, name: str, args: dict[str, Any]) -> str:
        with self.lock:
            return self._run(name, args)

    def _run(self, name: str, args: dict[str, Any]) -> str:
        path = args.get("path", "")
        if not isinstance(path, str):
            raise ValueError("Path required")
        listing = name == "list_files"
        parts = [] if listing and path in ("", ".") else _parts(path)
        parent_parts = parts if listing else parts[:-1]
        parent = self.root.joinpath(*parent_parts)
        local = self.root.joinpath(*parts)
        if self.protected.is_relative_to(self.root) and local.is_relative_to(self.protected):
            raise PermissionError("ThreadCells state is private")
        with ExitStack() as stack:
            directory = None
            if sys.platform == "win32":
                from cli_agent_orchestrator.utils.windows_files import directory_guard

                stack.enter_context(directory_guard(parent))
            else:
                for component in (str(self.root), *parent_parts):
                    directory = os.open(
                        component, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=directory
                    )
                    stack.callback(os.close, directory)
            if listing:
                items = []
                with os.scandir(directory if directory is not None else parent) as entries:
                    for item in entries:
                        if (
                            not _child(item.name)
                            or item.is_symlink()
                            or local / item.name == self.protected
                        ):
                            continue
                        items.append(
                            item.name + ("/" if item.is_dir(follow_symlinks=False) else "")
                        )
                        if len(items) >= 256:
                            break
                return json.dumps(sorted(items), ensure_ascii=False)
            if name == "read_file":
                data = _read(local, directory)
                result = data.decode("utf-8")
                if len(self.seen) >= 64:
                    self.seen.pop(next(iter(self.seen)))
                self.seen[local] = data
                return result
            if name != "write_file" or not isinstance(args.get("content"), str):
                raise ValueError("Unsupported operation")
            payload = args["content"].encode("utf-8")
            if len(payload) > MAX_FILE_BYTES or b"\0" in payload:
                raise ValueError("Text too large")
            try:
                current = _read(local, directory)
            except FileNotFoundError:
                current = None
            if self.seen.get(local) != current:
                return "Read the current file before replacing it"
            # Write through a sibling, preserving an existing file's executable bit.
            temp = parent / (".threadcells-" + secrets.token_hex(16))
            if sys.platform == "win32":
                from cli_agent_orchestrator.utils.windows_files import open_file

                fd = open_file(temp, create=True)
            else:
                mode = 0o600
                if current is not None:
                    mode = (
                        os.stat(local.name, dir_fd=directory, follow_symlinks=False).st_mode & 0o777
                    )
                fd = os.open(
                    temp.name,
                    os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,
                    mode,
                    dir_fd=directory,
                )
            try:
                with os.fdopen(fd, "wb") as handle:
                    handle.write(payload)
                if current is not None and _read(local, directory) != current:
                    return "Read the file again before replacing it"
                if directory is None:
                    if current is None:
                        os.rename(temp, local)
                    else:
                        os.replace(temp, local)
                elif current is None:
                    os.link(
                        temp.name,
                        local.name,
                        src_dir_fd=directory,
                        dst_dir_fd=directory,
                        follow_symlinks=False,
                    )
                else:
                    os.replace(temp.name, local.name, src_dir_fd=directory, dst_dir_fd=directory)
            finally:
                try:
                    if directory is None:
                        temp.unlink()
                    else:
                        os.unlink(temp.name, dir_fd=directory)
                except FileNotFoundError:
                    pass
            self.seen[local] = payload
            return "Saved"


class AgentTools:
    def __init__(self, context: TurnContext):
        self.context = context
        self.workspace = Workspace(context.workspace)
        self.stack = AsyncExitStack()
        self.session: ClientSession | None = None
        self.schemas: list[dict[str, Any]] = []
        self.local: set[str] = set()
        for name, permission, description in (
            ("list_files", "fs_list", "List files in one directory. Use . for the workspace root."),
            ("read_file", "fs_read", "Read a UTF-8 file up to 64 KiB, relative to the workspace."),
            (
                "write_file",
                "fs_write",
                "Write UTF-8 text up to 64 KiB. Read an existing file before replacing it.",
            ),
        ):
            if not ({"*", "fs_*", permission} & context.allowed_tools):
                continue
            if name == "write_file" and (
                context.role not in ("developer", "worker")
                or context.sandbox_mode != "workspace-write"
            ):
                continue
            props = {"path": {"type": "string", "description": "Relative path with / separators"}}
            if name == "write_file":
                props["content"] = {"type": "string", "description": "Complete updated text"}
            self.local.add(name)
            self.schemas.append(
                {
                    "type": "function",
                    "function": {
                        "name": name,
                        "description": description,
                        "parameters": {
                            "type": "object",
                            "properties": props,
                            "required": list(props),
                            "additionalProperties": False,
                        },
                    },
                }
            )

    async def start(self) -> None:
        c = self.context
        if not c.mcp_methods or not c.mcp_command:
            return
        server = StdioServerParameters(command=c.mcp_command, env=c.mcp_env, cwd=str(Path.home()))
        try:
            err = self.stack.enter_context(open(os.devnull, "w", encoding="utf-8"))
            read, write = await self.stack.enter_async_context(stdio_client(server, errlog=err))
            self.session = await self.stack.enter_async_context(ClientSession(read, write))
            async with asyncio.timeout(20):
                await self.session.initialize()
                tools = await self.session.list_tools()
            if not c.mcp_methods.issubset({tool.name for tool in tools.tools}):
                raise RuntimeError("Incompatible ThreadCells MCP server")
            for tool in tools.tools:
                if tool.name in c.mcp_methods:
                    self.schemas.append(
                        {
                            "type": "function",
                            "function": {
                                "name": tool.name,
                                "description": tool.description or tool.name,
                                "parameters": tool.inputSchema,
                            },
                        }
                    )
        except BaseException:
            await self.close()
            raise

    async def close(self) -> None:
        await self.stack.aclose()
        self.session = None

    async def call(self, name: str, arguments: dict[str, Any]) -> str:
        if name in self.local:
            try:
                return await asyncio.to_thread(self.workspace.run, name, arguments)
            except (OSError, ValueError, UnicodeError):
                return "Workspace operation rejected. Check permissions, relative path, file type and size."
        if self.session is None or name not in self.context.mcp_methods:
            return "Tool is not available for this role"
        response = await self.session.call_tool(
            name, arguments, read_timeout_seconds=timedelta(seconds=610)
        )
        result = "\n".join(x.text for x in response.content if x.type == "text")
        return result[:65536] or ("Tool failed" if response.isError else "OK")

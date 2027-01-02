"""Resolve native provider entry points without executing a shell or an npm shim."""

from __future__ import annotations

import json
import os
import platform
import subprocess
import sys
from pathlib import Path
from typing import Collection

if sys.platform == "win32":
    import psutil
    import pywintypes
    import win32con
    import win32file
    import winerror

_NPM_PACKAGES = {
    "dsh": "@deepseek-ai/dsh",
    "claude": "@anthropic-ai/claude-code",
    "gemini": "@google/gemini-cli",
    "copilot": "@github/copilot",
    "opencode": "opencode-ai",
}


def _path_directories() -> list[Path]:
    # Python 3.11 shutil.which can implicitly search the working directory
    # before PATH on Windows. A project must not select the provider program.
    directories = [Path(entry.strip('"')) for entry in os.get_exec_path()]
    return [directory for directory in directories if directory.is_absolute()]


def _codex_executable(modules: Path) -> Path | None:
    # Use the native process directly so the ConPTY PID owns its transcript.
    arch = "arm64" if platform.machine().lower() in {"arm64", "aarch64"} else "x64"
    target = ("aarch64" if arch == "arm64" else "x86_64") + "-pc-windows-msvc"
    package = modules / "@openai" / "codex"
    native = Path("@openai") / f"codex-win32-{arch}"
    for root in (package / "node_modules" / native, modules / native, package):
        for folder in ("bin", "codex"):
            executable = root / "vendor" / target / folder / "codex.exe"
            if executable.is_file():
                return executable
    return None


def _npm_entrypoint(name: str, modules: Path, node: Path | None) -> list[str] | None:
    """Read the known package's bin declaration, never shell source."""
    if name == "codex":
        binary = _codex_executable(modules)
        return [str(binary)] if binary else None
    package = _NPM_PACKAGES.get(name)
    if not package:
        return None
    try:
        root = (modules / package).resolve(strict=True)
        manifest: object = json.loads((root / "package.json").read_text(encoding="utf-8"))
        if not isinstance(manifest, dict) or manifest.get("name") != package:
            return None
        entry = manifest.get("bin")
        if isinstance(entry, dict):
            entry = entry.get(name)
        if not isinstance(entry, str) or not entry or Path(entry).anchor:
            return None
        target = (root / entry).resolve(strict=True)
        if not target.is_relative_to(root) or not target.is_file():
            return None
        if target.suffix.lower() == ".exe":
            return [str(target)]
        if target.suffix.lower() in {"", ".js", ".cjs", ".mjs"} and node:
            return [str(node), str(target)]
    except (OSError, ValueError, RuntimeError):
        return None
    return None


def resolve_program(name: str) -> list[str] | None:
    """Return a native executable and optional Node entry point in PATH order."""
    if not name or not name.isascii() or not name.replace("-", "").isalnum():
        return None
    from cli_agent_orchestrator.providers.connections import managed_program

    managed = managed_program(name)
    if managed:
        return managed
    directories = _path_directories()
    # The running desktop can predate the PATH change made by Google's installer.
    if name == "agy" and (local := os.environ.get("LOCALAPPDATA")) and Path(local).is_absolute():
        directories.append(Path(local) / "agy" / "bin")
    for directory in directories:
        binary = directory / f"{name}.exe"
        if binary.is_file():
            return [str(binary)]
        if (directory / f"{name}.cmd").is_file():
            # Both npm's global prefix and a project's node_modules/.bin
            # place shims next to a known package installation.
            modules = directory.parent if directory.name == ".bin" else directory / "node_modules"
            node = next(
                (d / "node.exe" for d in (directory, *directories) if (d / "node.exe").is_file()),
                None,
            )
            command = _npm_entrypoint(name, modules, node)
            if command:
                return command
    return None


def provider_argv(argv: list[str]) -> list[str]:
    """Keep each provider argument literal through Windows process creation."""
    prefix = resolve_program(argv[0])
    if not prefix:
        raise FileNotFoundError(f"No native Windows installation of {argv[0]} found on PATH")
    command = [*prefix, *argv[1:]]
    if any("\0" in arg for arg in command):
        raise ValueError("Provider arguments cannot contain NUL characters")
    if len(subprocess.list2cmdline(command).encode("utf-16-le")) > 2 * 32766:
        raise ValueError("Provider command exceeds the Windows limit. Shorten the agent profile.")
    return command


def codex_hook(module: str) -> str:
    """Codex invokes its hooks in PowerShell, independently of the provider PTY."""
    python = str(Path(sys.executable).with_name("python.exe")).replace("'", "''")
    return f"& '{python}' -I -X utf8 -m cli_agent_orchestrator.{module}"


def codex_environment() -> dict[str, str]:
    """Use the same rollout root as the server without inheriting desktop process flags."""
    return {"CODEX_HOME": os.environ["CODEX_HOME"]} if os.environ.get("CODEX_HOME") else {}


def managed_mcp_options(
    command: str, role: str | None, policy: str | None, tools: Collection[str] | None
) -> list[str]:
    """Grant noninteractive profiles only their local workflow protocol calls.

    Codex rejects calls requiring a prompt under the 'never' policy. Scope
    these settings to this invocation and the sidecar shipped in this app.
    External adapters, PATH lookups and other MCP servers receive no grant.
    """
    if policy != "never" or not tools or "@cao-mcp-server" not in tools:
        return []
    runtime = Path(sys.executable).parent
    sidecar = runtime.parent / "bin" / "threadcells-mcp-server.exe"
    if (
        runtime.name.lower() != "runtime"
        or not sidecar.is_file()
        or Path(command) != sidecar
        or sidecar.resolve() != sidecar
    ):
        return []
    common = (
        "claim_workflow_turn_receipt",
        "complete_workflow",
        "owner_gate_workflow",
        "load_skill",
    )
    methods: tuple[str, ...]
    if role == "supervisor":
        methods = common + (
            "assign",
            "handoff",
            "await_handoff",
            "read_delegation_result",
            "acknowledge_assigned_result",
            "retire_completed_child",
        )
    elif role in {"worker", "developer", "reviewer"}:
        methods = common + ("submit_handoff_result_v1",)
    else:
        return []
    prefix = "mcp_servers.cao-mcp-server"
    options = ["-c", f"{prefix}.args=[]"]
    for method in methods:
        options.extend(["-c", f'{prefix}.tools.{method}.approval_mode="approve"'])
    return options


def _has_writer(path: Path) -> bool:
    """Check Windows sharing rules because psutil omits the file mode on Windows."""
    if sys.platform == "win32":
        try:
            handle = win32file.CreateFile(
                str(path),
                win32con.GENERIC_READ,
                win32con.FILE_SHARE_READ | win32con.FILE_SHARE_DELETE,
                None,
                win32con.OPEN_EXISTING,
                win32file.FILE_FLAG_OPEN_REPARSE_POINT,
                None,
            )
        except pywintypes.error as exc:
            return exc.winerror == winerror.ERROR_SHARING_VIOLATION
        handle.Close()
        return False
    return False


def open_codex_rollouts(pid: int, sessions_root: Path) -> set[Path]:
    """Only consider active files of the exact native pane process."""
    if sys.platform == "win32":
        if pid <= 1:
            return set()

        try:
            process = psutil.Process(pid)
            if process.name().lower() != "codex.exe":
                return set()
            paths: set[Path] = set()
            for item in process.open_files():
                path = Path(item.path)
                if path.suffix != ".jsonl" or not path.is_absolute():
                    continue
                try:
                    resolved = path.resolve(strict=True)
                except (OSError, ValueError, RuntimeError):
                    continue
                if (
                    resolved.is_relative_to(sessions_root)
                    and resolved == path
                    and _has_writer(path)
                ):
                    paths.add(resolved)
            # psutil checks both PID and creation time for process reuse here.
            return paths if process.is_running() else set()
        except (OSError, psutil.Error):
            return set()
    return set()

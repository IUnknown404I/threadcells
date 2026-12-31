"""Install an exact release in ThreadCells storage without running npm scripts."""

from __future__ import annotations

import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import httpx

from cli_agent_orchestrator.constants import CAO_HOME_DIR
from cli_agent_orchestrator.providers.connections import ConnectionFailure, managed_program

CLAUDE_VERSION = "2.1.352"
# https://downloads.claude.ai/claude-code-releases/2.1.352/manifest.json
CLAUDE_SHA256 = {
    "win32-x64": "4302cbd6697cfa9e0d91c268092968c0b1b0b4e4a3865000d87e0d8c8381a7e7",
    "win32-arm64": "5ef1ffd5b1f2db85d5e26724dfc2e931635e8c28be4782b21c3279ffe89f5a14",
    "linux-x64": "8bc94a846d365351c589c3e249b3c15de0f4fa7b17e32b903ad137d9cfdfa2fa",
    "linux-arm64": "c8cb45c2b0d99c8ff8c8d5c82bee3164a367da500de74635afb656278edf8588",
}
_PACKAGES = Path(__file__).with_name("tool_packages")


def _platform() -> str:
    arch = platform.machine().lower()
    return (
        sys.platform + "-" + {"amd64": "x64", "x86_64": "x64", "aarch64": "arm64"}.get(arch, arch)
    )


def _npm() -> list[str] | None:
    if sys.platform == "win32":
        from cli_agent_orchestrator.providers.native_windows import resolve_program

        program = resolve_program("node")
        node = program[0] if program else None
    else:
        node = shutil.which("node")
    if not node or not Path(node).is_absolute():
        return None
    if sys.platform == "win32":
        script = Path(node).parent / "node_modules/npm/bin/npm-cli.js"
    else:
        npm = shutil.which("npm")
        if not npm:
            return None
        script = Path(npm).resolve()
    return [node, str(script)] if script.is_file() else None


def installable(name: str) -> bool:
    return bool(
        name in {"claude", "codex", "dsh"}
        and _platform() in CLAUDE_SHA256
        and not managed_program(name)
        and (name == "claude" or _npm() is not None)
    )


def _claude(directory: Path) -> None:
    tag = _platform()
    binary = "claude.exe" if sys.platform == "win32" else "claude"
    target = directory / binary
    digest = hashlib.sha256()
    url = f"https://downloads.claude.ai/claude-code-releases/{CLAUDE_VERSION}/{tag}/{binary}"
    with (
        httpx.stream("GET", url, timeout=45, follow_redirects=True) as response,
        target.open("xb") as stream,
    ):
        response.raise_for_status()
        for chunk in response.iter_bytes(256 * 1024):
            if stream.tell() + len(chunk) > 400_000_000:
                raise ConnectionFailure("PROVIDER_INSTALL_FAILED")
            digest.update(chunk)
            stream.write(chunk)
    if digest.hexdigest() != CLAUDE_SHA256[tag]:
        raise ConnectionFailure("PROVIDER_INSTALL_FAILED")
    target.chmod(0o700)


def _npm_install(directory: Path, name: str) -> None:
    npm = _npm()
    if not npm:
        raise ConnectionFailure("PROVIDER_INSTALL_FAILED")
    for filename in ("package.json", "package-lock.json"):
        shutil.copyfile(_PACKAGES / name / filename, directory / filename)
    lock = json.loads((directory / "package-lock.json").read_bytes())
    if not all(
        not k
        or (
            v.get("resolved", "").startswith("https://registry.npmjs.org/")
            and v.get("integrity", "").startswith("sha512-")
        )
        for k, v in lock["packages"].items()
    ):
        raise ConnectionFailure("PROVIDER_INSTALL_FAILED")
    env = {
        k: v
        for k, v in os.environ.items()
        if k.upper()
        in {
            "HOME",
            "USERPROFILE",
            "APPDATA",
            "LOCALAPPDATA",
            "TEMP",
            "TMP",
            "TMPDIR",
            "SYSTEMROOT",
            "COMSPEC",
            "WINDIR",
            "PATH",
            "PATHEXT",
            "HTTP_PROXY",
            "HTTPS_PROXY",
            "NO_PROXY",
            "NODE_EXTRA_CA_CERTS",
        }
    }
    subprocess.run(
        [
            *npm,
            "ci",
            "--ignore-scripts",
            "--no-bin-links",
            "--no-fund",
            "--no-audit",
            "--include=optional",
            "--userconfig=" + os.devnull,
            "--registry=https://registry.npmjs.org",
        ],
        cwd=directory,
        env=env,
        timeout=480,
        check=True,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    modules = directory / "node_modules"
    tag = _platform()
    exe = ".exe" if sys.platform == "win32" else ""
    if name == "dsh":
        if not (modules / "@deepseek-ai/dsh/lib/bin.js").is_file():
            raise ConnectionFailure("PROVIDER_INSTALL_FAILED")
        runtime = modules / ("node-" + tag.replace("win32", "win")) / "bin" / ("node" + exe)
        shutil.copy2(runtime, directory / runtime.name)
        (directory / runtime.name).chmod(0o700)
    else:
        vendor = modules / "@openai" / ("codex-" + tag) / "vendor"
        binaries = [p for p in vendor.rglob("codex" + exe) if p.is_file()]
        if len(binaries) != 1:
            raise ConnectionFailure("PROVIDER_INSTALL_FAILED")
        for dep in binaries[0].parent.iterdir():
            if dep.is_file():
                shutil.copy2(dep, directory / dep.name)
        (directory / ("codex" + exe)).chmod(0o700)


def install(name: str) -> None:
    if not installable(name):
        raise ConnectionFailure("PROVIDER_ACTION_UNAVAILABLE")
    root = CAO_HOME_DIR / "provider-tools"
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if root.resolve() != root.absolute() or (root / name).exists():
        raise ConnectionFailure("PROVIDER_INSTALL_FAILED")
    try:
        with tempfile.TemporaryDirectory(
            dir=root, prefix=".install-", ignore_cleanup_errors=True
        ) as stage:
            folder = Path(stage) / name
            folder.mkdir(mode=0o700)
            if name == "claude":
                _claude(folder)
            else:
                _npm_install(folder, name)
            folder.rename(root / name)
    except (OSError, subprocess.SubprocessError, httpx.HTTPError, ValueError):
        raise ConnectionFailure("PROVIDER_INSTALL_FAILED") from None

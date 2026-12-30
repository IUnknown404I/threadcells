#!/usr/bin/env python3
"""Build, verify and run ThreadCells on loopback from a trusted Linux checkout."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PREFIX = ROOT / ".threadcells"
HOST = "127.0.0.1"


def output(*command: str) -> str:
    return subprocess.check_output(command, cwd=ROOT, text=True).strip()


def state_directory() -> Path:
    configured = os.environ.get("CAO_HOME_DIR", "~/.aws/cli-agent-orchestrator")
    path = Path(configured).expanduser()
    if not path.is_absolute():
        raise SystemExit("Set CAO_HOME_DIR to an absolute directory or unset it for the default.")
    return path.resolve()


def check_host(*, building: bool) -> str:
    if sys.platform != "linux" or sys.version_info < (3, 11):
        raise SystemExit("Run on Ubuntu or Debian Linux with Python 3.11 or newer.")
    state_directory()
    tools = ["git", "tmux"]
    if building:
        tools.extend(["bash", "python3", "uv", "node", "npm"])
    missing = [name for name in tools if not shutil.which(name)]
    if missing:
        raise SystemExit(f"Missing commands: {', '.join(missing)}. See docs/INSTALLATION.md.")
    revision = output("git", "rev-parse", "--verify", "HEAD")
    if building:
        if output("git", "--no-optional-locks", "status", "--porcelain"):
            raise SystemExit(
                "Build requires a clean checkout. Keep local work and use a fresh clone."
            )
        # npm ci includes dev dependencies for the web build. jsdom and
        # html-encoding-sniffer have a narrower support window than Vite.
        node = output("node", "-p", "process.versions.node")
        major, minor, _ = map(int, node.split("."))
        if not ((major == 20 and minor >= 19) or (major == 22 and minor >= 12) or major >= 24):
            raise SystemExit(
                f"Found Node.js {node}. Install Node.js 24 with npm. "
                "The web build requires ^20.19.0, ^22.12.0 or >=24.0.0."
            )
        if "--relocatable" not in output("uv", "venv", "--help"):
            raise SystemExit("Update uv to a version with 'uv venv --relocatable'.")
    if not shutil.which("codex"):
        print("Codex is optional for browsing. Install and sign in to a provider to start agents.")
    return revision


def check_port(port: int) -> None:
    if not 1 <= port <= 65535:
        raise SystemExit("Choose a port between 1 and 65535.")
    with socket.socket() as probe:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            probe.bind((HOST, port))
        except OSError as exc:
            raise SystemExit(
                f"{HOST}:{port} unavailable. Check for an existing server before changing --port. "
                "Do not run two instances with the same state directory."
            ) from exc


def check_install(revision: str) -> None:
    marker = PREFIX / "etc/candidate-manifest.json"
    commands = [
        PREFIX / "venv/bin" / name
        for name in ("python", "threadcells-server", "threadcells-mcp-server")
    ]
    if (
        PREFIX.is_symlink()
        or not marker.is_file()
        or any(not path.is_file() or not os.access(path, os.X_OK) for path in commands)
    ):
        raise SystemExit("Unrecognized .threadcells installation. Use a fresh checkout.")
    manifest = json.loads(marker.read_text(encoding="utf-8"))
    if (
        not isinstance(manifest, dict)
        or manifest.get("kind") != "threadcells-local-source-candidate"
        or manifest.get("source_revision") != revision
    ):
        raise SystemExit("Installed revision differs from HEAD. See docs/UPGRADING.md.")


def install(revision: str) -> None:
    with tempfile.TemporaryDirectory(prefix="threadcells-build-") as work:
        artifacts = Path(work) / "artifacts"
        subprocess.run(
            [sys.executable, "scripts/build_local_candidate.py", "--fetch", "--output", artifacts],
            cwd=ROOT,
            check=True,
        )
        candidates = list(artifacts.glob("threadcells-*-local"))
        if len(candidates) != 1:
            raise SystemExit("Expected exactly one local candidate.")
        candidate = candidates[0]
        manifest = json.loads((candidate / "candidate-manifest.json").read_text(encoding="utf-8"))
        if manifest["source_revision"] != revision:
            raise SystemExit("Source revision changed during setup. Run setup again.")
        # Use the checkout's verifier before uv installs anything from the candidate.
        subprocess.run(
            ["bash", "scripts/install-threadcells.sh", "--source", candidate, "--prefix", PREFIX],
            cwd=ROOT,
            check=True,
        )


def start(port: int) -> None:
    import fcntl

    state = state_directory()
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    # Keep the advisory lock across exec, even when a second quickstart uses
    # another checkout or port. Manual invocations must still stop the old server.
    fd = os.open(state, os.O_RDONLY | os.O_DIRECTORY)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise SystemExit("A quickstart server already uses this state directory.") from exc
        os.set_inheritable(fd, True)
        bin_dir = PREFIX / "venv/bin"
        server = bin_dir / "threadcells-server"
        environment = {
            **os.environ,
            "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}",
            # A tmux login shell can reset PATH in /etc/profile. Keep the
            # sidecar tied to this installation unless explicitly configured.
            "THREADCELLS_MCP_SERVER_COMMAND": os.environ.get("THREADCELLS_MCP_SERVER_COMMAND")
            or os.environ.get("THREADMESH_MCP_SERVER_COMMAND")
            or str(bin_dir / "threadcells-mcp-server"),
            "CAO_HOME_DIR": str(state),
            "CAO_API_HOST": HOST,
            "CAO_API_PORT": str(port),
        }
        print(f"Starting ThreadCells at http://{HOST}:{port} (Ctrl-C to stop)", flush=True)
        os.execve(server, [str(server), "--host", HOST, "--port", str(port)], environment)
    finally:
        os.close(fd)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument(
        "--check", action="store_true", help="check prerequisites without installing"
    )
    modes.add_argument("--install-only", action="store_true", help="install without starting")
    parser.add_argument("--port", type=int, default=9889, help="loopback port (default 9889)")
    args = parser.parse_args()
    building = not (PREFIX.exists() or PREFIX.is_symlink())
    revision = check_host(building=building)
    if not building:
        check_install(revision)
    if not args.install_only:
        check_port(args.port)
    action = "Build and verify" if building else "Reuse installation"
    print(f"{action} for {revision[:12]} in .threadcells", flush=True)
    if args.check:
        port_flag = f" --port {args.port}" if args.port != 9889 else ""
        print(f"Checks passed. Run python3 scripts/quickstart.py{port_flag} to start ThreadCells.")
        return
    if building:
        install(revision)
        check_install(revision)
    if not args.install_only:
        start(args.port)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as exc:
        raise SystemExit(
            f"{exc.cmd[0]} failed. See the error above and docs/INSTALLATION.md."
        ) from exc
    except (OSError, ValueError) as exc:
        raise SystemExit(f"ThreadCells setup failed: {exc}") from exc

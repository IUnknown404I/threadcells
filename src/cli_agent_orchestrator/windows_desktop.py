"""Per-user Windows launcher for the installed ThreadCells server."""

from __future__ import annotations

import argparse
import hashlib
import importlib
import json
import os
import secrets
import shutil
import socket
import subprocess
import sys
import threading
import time
from contextlib import contextmanager
from http.client import HTTPConnection, HTTPException
from pathlib import Path
from typing import Iterator

HOST = "127.0.0.1"
MODULE = "cli_agent_orchestrator.windows_desktop"
RECORD = "desktop-server.json"
START_SECONDS = 90
STOP_SECONDS = 45


class DesktopStatus:
    """Track transitions between snapshots without persisting user activity."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._previous: dict[str, tuple[bool, int | None, int, bool]] | None = None
        self._completed = 0
        self._requests = 0

    def snapshot(self) -> dict[str, int]:
        from cli_agent_orchestrator.clients.database import desktop_agent_activity
        from cli_agent_orchestrator.clients.windows_terminal import native_terminals

        terminals = native_terminals.live_count()
        with self._lock:
            agents = desktop_agent_activity()
            # Establish a baseline without replaying historical outcomes. Comparing
            # by agent keeps concurrent deletions from hiding another agent's event.
            if self._previous is not None:
                for key, (_, gate, completed, _) in agents.items():
                    _, old_gate, old_completed, _ = self._previous.get(key, (False, None, 0, False))
                    self._completed += max(0, completed - old_completed)
                    self._requests += int(gate is not None and gate != old_gate)
            self._previous = agents
            return {
                "pid": os.getpid(),
                "active": sum(active for active, _, _, _ in agents.values()),
                "recovery": sum(recovery for _, _, _, recovery in agents.values()),
                "attention": sum(gate is not None for _, gate, _, _ in agents.values()),
                "terminals": terminals,
                "completed": self._completed,
                "requests": self._requests,
            }


def _healthy(port: int) -> bool:
    connection = HTTPConnection(HOST, port, timeout=1)
    try:
        connection.request("GET", "/health")
        response = connection.getresponse()
        return response.status == 200 and json.loads(response.read(2048)) == {
            "status": "ok",
            "service": "cli-agent-orchestrator",
        }
    except (OSError, HTTPException, ValueError):
        return False
    finally:
        connection.close()


@contextmanager
def _exclusive(home: Path) -> Iterator[None]:
    events = importlib.import_module("win32event")
    identifier = hashlib.sha256(os.path.normcase(str(home)).encode()).hexdigest()
    mutex = events.CreateMutex(None, False, "Local\\ThreadCells.Desktop." + identifier)
    if events.WaitForSingleObject(mutex, (START_SECONDS + 5) * 1000) not in (0, 128):
        raise RuntimeError("Another ThreadCells action has not completed.")
    try:
        yield
    finally:
        events.ReleaseMutex(mutex)
        mutex.Close()


def _serve(home: Path, port: int) -> None:
    """Bind before declaring readiness. Never adopt a different local HTTP listener."""
    import uvicorn

    events = importlib.import_module("win32event")
    psutil = importlib.import_module("psutil")
    stop_id = "Local\\ThreadCells.Stop." + secrets.token_hex(24)
    stop = events.CreateEvent(None, True, False, stop_id)
    record = home / RECORD
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.setsockopt(socket.SOL_SOCKET, getattr(socket, "SO_EXCLUSIVEADDRUSE"), 1)
        listener.bind((HOST, port))
        os.environ.update(
            CAO_API_HOST=HOST,
            CAO_API_PORT=str(port),
            CAO_HOME_DIR=str(home),
            THREADCELLS_DESKTOP_PID=str(os.getpid()),
        )
        from cli_agent_orchestrator.api.main import app, seed_default_skills

        seed_default_skills()
        server = uvicorn.Server(uvicorn.Config(app, host=HOST, port=port))

        def wait_for_stop() -> None:
            events.WaitForSingleObject(stop, events.INFINITE)
            from cli_agent_orchestrator.clients.windows_terminal import native_terminals

            native_terminals.begin_shutdown()
            server.should_exit = True

        process = psutil.Process()
        details = {
            "pid": os.getpid(),
            "created": process.create_time(),
            "port": port,
            "stop": stop_id,
        }
        temp = record.with_suffix(".tmp")
        temp.write_text(json.dumps(details), encoding="utf-8")
        temp.replace(record)
        threading.Thread(target=wait_for_stop, daemon=True).start()
        try:
            server.run(sockets=[listener])
        finally:
            # Do not remove the marker of a replacement launched during teardown.
            if record.exists() and json.loads(record.read_bytes()) == details:
                record.unlink()


def _running(home: Path) -> tuple[int, int, str] | None:
    """Check process creation time, executable and module before reusing or stopping it."""
    record = home / RECORD
    if not record.is_file():
        return None
    psutil = importlib.import_module("psutil")
    try:
        data = json.loads(record.read_bytes())
        pid, port = int(data["pid"]), int(data["port"])
        process = psutil.Process(pid)
        if process.create_time() != data["created"]:
            return None
        if (
            Path(process.exe()) != Path(sys.executable)
            or MODULE not in process.cmdline()
            or "--serve" not in process.cmdline()
            or not isinstance(data["stop"], str)
            or not data["stop"].startswith("Local\\ThreadCells.Stop.")
        ):
            raise RuntimeError("Another installation owns this ThreadCells data folder.")
        return pid, port, data["stop"]
    except psutil.NoSuchProcess:
        return None


def _stop(home: Path, expected_pid: int | None = None) -> None:
    current = _running(home)
    if current is None:
        return
    pid, _, name = current
    if expected_pid is not None and pid != expected_pid:
        raise RuntimeError("The local server changed. Reopen ThreadCells.")
    events = importlib.import_module("win32event")
    psutil = importlib.import_module("psutil")
    try:
        process = psutil.Process(pid)
        if _running(home) != current:
            return
        handle = events.OpenEvent(0x0002, False, name)  # EVENT_MODIFY_STATE
        events.SetEvent(handle)
        handle.Close()
        process.wait(timeout=STOP_SECONDS)
    except psutil.NoSuchProcess:
        return
    except psutil.TimeoutExpired as exc:
        raise RuntimeError("ThreadCells is still shutting down. Retry in a moment.") from exc


def _start(home: Path, port: int) -> int:
    current = _running(home)
    if current is not None:
        if _healthy(current[1]):
            return current[1]
        raise RuntimeError("ThreadCells is running but not responding. Stop it before restarting.")
    if not shutil.which("git"):
        raise RuntimeError("Git for Windows is required. Install Git, then reopen ThreadCells.")
    log = home / "logs" / "desktop.log"
    log.parent.mkdir(exist_ok=True)
    with log.open("ab") as output:
        process = subprocess.Popen(
            [
                sys.executable,
                "-I",
                "-X",
                "utf8",
                "-B",
                "-u",
                "-m",
                MODULE,
                "--serve",
                "--port",
                str(port),
            ],
            stdin=subprocess.DEVNULL,
            stdout=output,
            stderr=subprocess.STDOUT,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW"),
        )
    deadline = time.monotonic() + START_SECONDS
    while process.poll() is None and time.monotonic() < deadline:
        current = _running(home)
        if current and current[0] == process.pid and _healthy(port):
            return port
        time.sleep(0.2)
    if process.poll() is None:
        # Only the child we just created can be signalled here.
        current = _running(home)
        if current is not None and current[0] == process.pid:
            _stop(home)
        else:
            process.terminate()
            process.wait(timeout=5)
    raise RuntimeError(f"Could not start ThreadCells at {HOST}:{port}. Check {log}.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--stop", action="store_true")
    parser.add_argument(
        "--purge-desktop-data", choices=("portable", "user"), help=argparse.SUPPRESS
    )
    action.add_argument("--serve", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--expected-pid", type=int, help=argparse.SUPPRESS)
    parser.add_argument("--quiet", action="store_true", help="Do not show desktop error dialogs.")
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--port", type=int, default=9889)
    args = parser.parse_args()
    if sys.platform != "win32":
        parser.error("The desktop launcher requires Windows.")
    try:
        default = Path(os.environ["LOCALAPPDATA"]) / "ThreadCells" / "State"
        home = Path(os.environ.get("CAO_HOME_DIR") or default)
        if sys.platform == "win32" and args.purge_desktop_data:
            from cli_agent_orchestrator.utils.windows_files import (
                directory_guard,
                remove_desktop_state,
            )

            # Only the embedded interpreter can select its matching installation.
            root = Path(sys.executable).parents[2]
            portable = (root / "portable.ini").is_file()
            if args.purge_desktop_data != ("portable" if portable else "user"):
                raise ValueError("Installation mode changed")
            expected = root / "ThreadCellsData" if portable else default
            if not args.stop or home != expected or not (root / "install.ini").is_file():
                raise ValueError("Unrecognized desktop installation")
            if not os.path.lexists(home):
                return 0
            with _exclusive(home):
                with directory_guard(home, owned=True):
                    _stop(home)
                remove_desktop_state(home)
            return 0
        home = home.resolve()
        if args.stop and not home.exists():
            return 0
        home.mkdir(parents=True, exist_ok=True)
        if not 1 <= args.port <= 65535:
            raise ValueError("Choose a port between 1 and 65535.")
        if args.serve:
            if _running(home) is not None:
                raise RuntimeError("ThreadCells is already running for this user.")
            _serve(home, args.port)
            return 0
        with _exclusive(home):
            if args.stop:
                _stop(home, args.expected_pid)
                return 0
            port = _start(home, args.port)
        if args.no_browser:
            # The native shell can attach to an instance on a non-default port.
            if sys.stdout is not None:
                print(port, flush=True)
        else:
            url = f"http://{HOST}:{port}/"
            try:
                getattr(os, "startfile")(url)
            except OSError as exc:
                raise RuntimeError(f"Open {url} in your browser.") from exc
        return 0
    except Exception as exc:
        if args.serve:
            raise
        if not args.quiet:
            api = importlib.import_module("win32api")
            api.MessageBox(0, str(exc), "ThreadCells", 0x10)
        print(exc, file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

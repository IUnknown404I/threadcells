"""Native terminal service. Session membership is independent of browser connections."""

from __future__ import annotations

import asyncio
import json
import os
import re
import shutil
import threading
import time
import uuid
from pathlib import Path

from starlette.websockets import WebSocket, WebSocketDisconnect

from cli_agent_orchestrator.clients.terminal_types import (
    PaneDeliveryTarget,
    PaneTargetError,
    RuntimePaneTarget,
)
from cli_agent_orchestrator.clients.windows_pane import IDLE, WindowsPane

_KEYS = {
    "Enter": "\r",
    "Escape": "\x1b",
    "Esc": "\x1b",
    "Tab": "\t",
    "BSpace": "\x7f",
    "Up": "\x1b[A",
    "Down": "\x1b[B",
    "Right": "\x1b[C",
    "Left": "\x1b[D",
    "Home": "\x1b[H",
    "End": "\x1b[F",
    "Space": " ",
}
_KEYS.update({f"C-{chr(96+i)}": chr(i) for i in range(1, 27)})


def _directory(value: str | None) -> str:
    path = Path(value or os.getcwd()).expanduser()
    if not path.is_absolute() or not path.drive.endswith(":"):
        raise ValueError("Select a local Windows project folder using its absolute path")
    path = path.resolve(strict=True)
    protected = [
        Path(os.environ[key]).resolve()
        for key in ("SystemRoot", "ProgramFiles", "ProgramFiles(x86)", "ProgramData")
        if key in os.environ
    ]
    if (
        not path.is_dir()
        or path == Path(path.anchor)
        or not path.drive.endswith(":")
        or any(path.is_relative_to(parent) for parent in protected)
    ):
        raise ValueError("Choose a project folder outside Windows system directories")
    return str(path)


class WindowsTerminals:
    def __init__(self) -> None:
        self._panes: dict[tuple[str, str], WindowsPane] = {}
        self._lock = threading.RLock()
        self._closing = False

    def begin_shutdown(self) -> None:
        with self._lock:
            self._closing = True

    def _create(
        self,
        new: bool,
        session_name: str,
        window_name: str,
        terminal_id: str,
        working_directory: str | None,
        terminal_auth_token: str | None,
        runtime_generation: str | None,
    ) -> str:
        path = _directory(working_directory)
        with self._lock:
            if self._closing:
                raise RuntimeError("The desktop server is stopping")
            if self.session_exists(session_name) == new:
                raise ValueError("Session state changed before launch")
            name = window_name
            while self.window_exists(session_name, name):
                name = f"{window_name}-{uuid.uuid4().hex[:6]}"
            self._panes[session_name, name] = WindowsPane(
                path, terminal_id, runtime_generation or uuid.uuid4().hex, terminal_auth_token
            )
            return name

    def create_session(
        self,
        session_name: str,
        window_name: str,
        terminal_id: str,
        working_directory: str | None = None,
        terminal_auth_token: str | None = None,
        runtime_generation: str | None = None,
    ) -> str:
        return self._create(
            True,
            session_name,
            window_name,
            terminal_id,
            working_directory,
            terminal_auth_token,
            runtime_generation,
        )

    def create_window(
        self,
        session_name: str,
        window_name: str,
        terminal_id: str,
        working_directory: str | None = None,
        terminal_auth_token: str | None = None,
        runtime_generation: str | None = None,
    ) -> str:
        return self._create(
            False,
            session_name,
            window_name,
            terminal_id,
            working_directory,
            terminal_auth_token,
            runtime_generation,
        )

    def _live(self) -> dict[tuple[str, str], WindowsPane]:
        with self._lock:
            for key, pane in list(self._panes.items()):
                if not pane.alive():
                    self._panes.pop(key).close()
            return dict(self._panes)

    def _get(self, session: str, window: str, pane_id: str | None = None) -> WindowsPane:
        pane = self._live().get((session, window))
        if not pane or (pane_id and pane.identity != pane_id):
            raise PaneTargetError("EXIT_WINDOW_MISSING", "The selected terminal is no longer live")
        return pane

    def launch_provider(
        self,
        session_name: str,
        window_name: str,
        argv: list[str],
        *,
        env: dict[str, str] | None = None,
        cwd: str | None = None,
        exit_marker: str | None = None,
        startup_lines: tuple[str, ...] = (),
    ) -> None:
        pane = self._get(session_name, window_name)
        # Never search the project directory for an executable.
        binary = Path(argv[0])
        if not binary.is_absolute():
            if binary.name != argv[0]:
                raise ValueError("Invalid provider executable")
            search = [item for item in os.get_exec_path() if os.path.isabs(item)]
            match = shutil.which(argv[0], path=os.pathsep.join(search))
            if not match or Path(match).parent not in [Path(d) for d in search]:
                raise FileNotFoundError("Install the Windows provider CLI first")
            binary = Path(match)
        if not binary.is_file() or binary.suffix.lower() not in (".exe", ".com"):
            raise ValueError("A native provider executable is required")
        for line in startup_lines:
            pane.record(line + "\r\n")
        pane.launch(
            [str(binary), *argv[1:]], env or {}, _directory(cwd or pane.directory), exit_marker
        )

    def send_raw_keys(self, session_name: str, window_name: str, keys: str) -> None:
        self._get(session_name, window_name).request("write", data=keys)

    def send_keys(
        self,
        session_name: str,
        window_name: str,
        keys: str,
        enter_count: int = 1,
        *,
        pane_id: str | None = None,
    ) -> None:
        pane = self._get(session_name, window_name, pane_id)
        with pane.transport:
            if "\x1b" in keys or "\0" in keys:
                raise ValueError("Control characters are not allowed in a message")
            paste = pane.bracketed
            if not paste and any(c in keys for c in "\r\n"):
                raise ValueError("The active terminal does not support multi-line paste")
            pane.request("write", data=f"\x1b[200~{keys}\x1b[201~" if paste else keys)
            for idx in range(enter_count):
                if paste or idx:
                    time.sleep(0.5 if idx else 0.3)
                pane.request("write", data="\r")

    def send_keys_via_paste(self, session_name: str, window_name: str, text: str) -> None:
        self.send_keys(session_name, window_name, text, 0)

    def send_special_key(
        self, session_name: str, window_name: str, key: str, *, pane_id: str | None = None
    ) -> None:
        if key not in _KEYS:
            raise ValueError("Unsupported terminal key")
        self._get(session_name, window_name, pane_id).request("write", data=_KEYS[key])

    def exact_runtime_target(
        self, session_name: str, window_name: str, *, proc_root: Path | None = None
    ) -> RuntimePaneTarget:
        return self._get(session_name, window_name).target()

    def exact_pane_target(self, session_name: str, window_name: str) -> PaneDeliveryTarget:
        target = self.exact_runtime_target(session_name, window_name)
        return PaneDeliveryTarget(target.pane_id, target.current_command)

    def bind_legacy_runtime_generation(
        self,
        session_name: str,
        window_name: str,
        expected_terminal_id: str,
        runtime_generation: str,
        *,
        proc_root: Path | None = None,
    ) -> RuntimePaneTarget:
        raise PaneTargetError(
            "RUNTIME_IDENTITY_UNKNOWN", "Windows requires a fresh launch generation"
        )

    def retire_runtime_pane(
        self, target: RuntimePaneTarget, *, proc_root: Path | None = None
    ) -> bool:
        with self._lock:
            for key, pane in self._live().items():
                if pane.identity == target.pane_id:
                    with pane.transport:
                        if target.current_command != IDLE or target != pane.target():
                            return False
                        self._panes.pop(key).close()
                        return True
        return False

    def get_history(
        self, session_name: str, window_name: str, tail_lines: int | None = None
    ) -> str:
        return self._get(session_name, window_name).history(tail_lines)

    def list_sessions(self) -> list[dict[str, str]]:
        result: dict[str, dict[str, str]] = {}
        for (session, _), pane in self._live().items():
            row = result.setdefault(
                session,
                {
                    "id": session,
                    "name": session,
                    "status": "detached",
                    "created_at": str(pane.created),
                },
            )
            if pane.clients:
                row["status"] = "active"
        return list(result.values())

    def get_session_windows(self, session_name: str) -> list[dict[str, str]]:
        names = [name for session, name in self._live() if session == session_name]
        return [{"name": name, "index": str(idx)} for idx, name in enumerate(names)]

    def session_exists(self, session_name: str) -> bool:
        return any(session == session_name for session, _ in self._live())

    def window_exists(self, session_name: str, window_name: str) -> bool:
        return (session_name, window_name) in self._live()

    def kill_session(self, session_name: str) -> bool:
        with self._lock:
            keys = [key for key in self._panes if key[0] == session_name]
            for key in keys:
                self._panes.pop(key).close()
            return bool(keys)

    def kill_window(self, session_name: str, window_name: str) -> bool:
        with self._lock:
            pane = self._panes.pop((session_name, window_name), None)
            if pane:
                pane.close()
            return pane is not None

    def get_pane_current_command(self, session_name: str, window_name: str) -> str | None:
        pane = self._live().get((session_name, window_name))
        return pane.command if pane else None

    def get_pane_process_id(self, session_name: str, window_name: str) -> int | None:
        pane = self._live().get((session_name, window_name))
        return pane.provider_pid if pane else None

    def get_pane_working_directory(self, session_name: str, window_name: str) -> str | None:
        pane = self._live().get((session_name, window_name))
        return pane.directory if pane else None

    def get_session_root_working_directory(self, session_name: str) -> str | None:
        return next((p.directory for (s, _), p in self._live().items() if s == session_name), None)

    def pipe_pane(self, session_name: str, window_name: str, file_path: str) -> None:
        self._get(session_name, window_name).capture(file_path)

    def stop_pipe_pane(self, session_name: str, window_name: str) -> None:
        self._get(session_name, window_name).capture(None)

    def live_count(self) -> int:
        """Count native panes without reaping a pane from a read-only status request."""
        with self._lock:
            return sum(pane.alive() for pane in self._panes.values())

    def shutdown(self) -> None:
        with self._lock:
            while self._panes:
                self._panes.popitem()[1].close()


native_terminals = WindowsTerminals()


# A new xterm parses stored output as if the program had just written it.
# Queries in that history have already run. Replaying them makes xterm type
# DA, cursor or colour reports into the *current* prompt. Strip only requests
# from the initial snapshot, never input (CPR can also be Shift+F3) or live VT.
_REPLAY_QUERY = re.compile(
    rb"\x1b(?:\[(?:[>=]?0?c|\??[56]n|\??[0-9]{1,6}\$p|(?:14|16|18)t)"
    rb"|\](?:(?:1[0-9]|4;[0-9]{1,3});\?)(?:;\?)*(?:\x07|\x1b\\))"
)


async def serve_terminal(
    websocket: WebSocket, metadata: dict, terminal_id: str, max_bytes: int, acquire, release
) -> None:
    try:
        pane = native_terminals._get(metadata["tmux_session"], metadata["tmux_window"])
        if (
            pane.terminal != terminal_id
            or pane.identity != metadata.get("runtime_pane_id")
            or pane.generation != metadata.get("runtime_generation")
        ):
            raise PaneTargetError("RUNTIME_IDENTITY_UNKNOWN", "Expired session")
    except PaneTargetError:
        await websocket.close(code=4004, reason="This terminal is no longer running")
        return

    async def transmit(position: int, snapshot: bytes) -> None:
        replay = _REPLAY_QUERY.sub(b"", snapshot)
        if replay:
            await websocket.send_bytes(replay)
        while pane.alive():
            position, chunk = pane.output_since(position)
            if chunk:
                await websocket.send_bytes(chunk)
            await asyncio.sleep(0.04)

    def write_input(data: str) -> bool:
        # Cancelling an asyncio task doesn't stop an in-flight worker thread.
        # The same worker must release the lease, even after the tab detaches.
        token = acquire(terminal_id)
        if token is None:
            return False
        try:
            pane.request("write", data=data)
            return True
        finally:
            release(terminal_id, token)

    async def receive() -> None:
        while True:
            message = json.loads(await websocket.receive_text())
            if not isinstance(message, dict):
                raise ValueError("Invalid terminal frame")
            if message.get("type") == "resize":
                await asyncio.to_thread(pane.resize, int(message["cols"]), int(message["rows"]))
            elif message.get("type") == "input":
                data = message["data"]
                if not isinstance(data, str) or len(data.encode()) > max_bytes:
                    await websocket.close(code=1009, reason="Invalid terminal input frame")
                    return
                if not await asyncio.to_thread(write_input, data):
                    await websocket.close(code=4011, reason="Terminal is busy")
                    return

    # Capture and attach under the same lock used for headless query replies.
    with pane.lock:
        position, snapshot = pane.output_since(0)
        pane.clients += 1
    tasks = [asyncio.create_task(transmit(position, snapshot)), asyncio.create_task(receive())]
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
        if tasks[0] in done:
            await websocket.close()
    except WebSocketDisconnect:
        pass
    except (OSError, RuntimeError, ValueError, KeyError, TypeError):
        await websocket.close(code=1011, reason="Terminal stream stopped")
    finally:
        with pane.lock:
            pane.clients -= 1
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

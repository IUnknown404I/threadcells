"""A single, generation-bound Windows terminal. The browser never owns its lifetime."""

from __future__ import annotations

import ctypes
import json
import logging
import os
import queue
import subprocess
import sys
import threading
import time
import uuid
from collections import deque
from pathlib import Path
from typing import BinaryIO

import psutil
import pyte
import win32api
import win32con
import win32job
import win32ts

from cli_agent_orchestrator.clients.terminal_types import PaneTargetError, RuntimePaneTarget
from cli_agent_orchestrator.constants import TMUX_HISTORY_LINES
from cli_agent_orchestrator.utils.platform_files import open_regular

logger = logging.getLogger(__name__)
IDLE = "threadcells-idle"
MAX_REPLAY_BYTES = 1024 * 1024


def _environment(terminal: str, generation: str, token: str | None) -> dict[str, str]:
    allowed = {
        "CLAUDE_CODE_USE_BEDROCK",
        "CLAUDE_CODE_USE_VERTEX",
        "CLAUDE_CODE_USE_FOUNDRY",
        "CLAUDE_CODE_SKIP_BEDROCK_AUTH",
        "CLAUDE_CODE_SKIP_VERTEX_AUTH",
        "CLAUDE_CODE_SKIP_FOUNDRY_AUTH",
    }
    env = {
        key: value
        for key, value in os.environ.items()
        if key in allowed
        or not key.upper().startswith(
            (
                "THREADCELLS_DEEPSEEK_API_KEY",
                "DEEPSEEK_API_KEY",
                "CLAUDE",
                "CODEX_",
                "THREADCELLS_OPERATOR_",
                "THREADMESH_OPERATOR_",
                "CAO_TERMINAL_",
                "CAO_RUNTIME_GENERATION",
            )
        )
    }
    env.update(CAO_TERMINAL_ID=terminal, CAO_RUNTIME_GENERATION=generation, TERM="xterm-256color")
    if token:
        env["CAO_TERMINAL_AUTH_TOKEN"] = token
    return env


def _new_job() -> int:
    # Use the wide API directly for an unnamed Job. Only the current process
    # holds this handle, and console children must never inherit it.
    if sys.platform == "win32":
        create = ctypes.WinDLL("kernel32", use_last_error=True).CreateJobObjectW
        create.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p]
        create.restype = ctypes.c_void_p
        handle = create(None, None)
        if not handle:
            raise ctypes.WinError(ctypes.get_last_error())
        job = int(handle)
        try:
            limits = win32job.QueryInformationJobObject(
                job, win32job.JobObjectExtendedLimitInformation
            )
            limits["BasicLimitInformation"][
                "LimitFlags"
            ] |= win32job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            win32job.SetInformationJobObject(
                job, win32job.JobObjectExtendedLimitInformation, limits
            )
            return job
        except BaseException:
            win32api.CloseHandle(job)
            raise
    raise OSError("ConPTY requires Windows")


class _Screen(pyte.HistoryScreen):
    def __init__(self) -> None:
        self.responses: list[str] = []
        super().__init__(120, 32, history=TMUX_HISTORY_LINES)

    def write_process_input(self, data: str) -> None:
        self.responses.append(data)

    def report_device_status(self, mode: int, *, private: bool = False) -> None:
        # pyte dispatches DEC private queries with a keyword that its own
        # Screen does not accept. Reuse its origin-aware CPR calculation.
        if private and mode != 6:
            return
        super().report_device_status(mode)
        if private:
            self.responses[-1] = self.responses[-1].replace("\x1b[", "\x1b[?", 1)


class WindowsPane:
    """ConPTY host identity is stable across provider reconnects.

    The parent holds the sole, non-inheritable Job handle. No provider starts
    before the host joins the Job. Never signal a process by a saved PID.
    """

    def __init__(self, directory: str, terminal: str, generation: str, token: str | None):
        self.directory = directory
        self.terminal = terminal
        self.generation = generation
        self.identity = uuid.uuid4().hex
        self.created = int(time.time())
        self.command = IDLE
        self.provider_pid: int | None = None
        self.clients = 0
        self.sequence = 0
        self.replay: deque[tuple[int, bytes]] = deque()
        self.replay_size = 0
        self.log: BinaryIO | None = None
        self.lock = threading.RLock()
        self.transport = threading.RLock()
        self.events: queue.Queue[dict] = queue.Queue()
        self.closed = threading.Event()
        self.screen = _Screen()
        self.stream = pyte.Stream(self.screen)
        self.writes: queue.Queue[bytes | None] = queue.Queue(64)
        self.job: int | None = None
        executable = Path(sys.executable).with_name("python.exe")
        self.process = subprocess.Popen(
            [
                str(executable),
                "-I",
                "-B",
                "-u",
                "-m",
                "cli_agent_orchestrator.clients.windows_host",
            ],
            env=_environment(terminal, generation, token),
            cwd=directory,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            creationflags=win32con.CREATE_NO_WINDOW,
        )
        try:
            self.job = _new_job()
            self.reader = threading.Thread(
                target=self._receive, daemon=True, name="native-terminal"
            )
            self.writer = threading.Thread(
                target=self._write, daemon=True, name="native-terminal-input"
            )
            self.reader.start()
            self.writer.start()
            ready = self.events.get(timeout=10)
            self.pid = int(ready["ready"])
            # The venv redirector can be the direct parent of the interpreter.
            if self.pid != self.process.pid and psutil.Process(self.pid).ppid() != self.process.pid:
                raise RuntimeError("Unexpected host process")
            handle = win32api.OpenProcess(
                win32con.PROCESS_SET_QUOTA | win32con.PROCESS_TERMINATE, False, self.pid
            )
            try:
                win32job.AssignProcessToJobObject(self.job, handle)
            finally:
                win32api.CloseHandle(handle)
            self.ticks = int(psutil.Process(self.pid).create_time() * 1_000_000)
            self.desktop_session = win32ts.ProcessIdToSessionId(self.pid)
        except BaseException:
            self.close()
            raise

    def target(self) -> RuntimePaneTarget:
        if not self.alive():
            raise PaneTargetError("EXIT_PANE_DEAD", "Terminal host exited")
        return RuntimePaneTarget(
            pane_id=self.identity,
            pane_pid=self.pid,
            current_command=self.command,
            terminal_id=self.terminal,
            runtime_generation=self.generation,
            process_start_ticks=self.ticks,
            process_group_id=self.pid,
            process_session_id=self.desktop_session,
        )

    @property
    def bracketed(self) -> bool:
        # pyte shifts private (DEC) modes by five bits.
        with self.lock:
            return (2004 << 5) in self.screen.mode

    def alive(self) -> bool:
        return not self.closed.is_set() and self.process.poll() is None

    def _write(self) -> None:
        # A stalled child must not block the API or prevent kill-on-close.
        assert self.process.stdin is not None
        try:
            while (packet := self.writes.get()) is not None:
                self.process.stdin.write(packet + b"\n")
                self.process.stdin.flush()
        except (OSError, ValueError):
            self.closed.set()
            self.events.put({"error": "Terminal input disconnected"})

    def _receive(self) -> None:
        assert self.process.stdout is not None
        try:
            for line in self.process.stdout:
                message = json.loads(line)
                if "data" in message:
                    self.record(message["data"])
                elif "exited" in message:
                    with self.lock:
                        self.command = IDLE
                        self.provider_pid = None
                        if message.get("marker"):
                            self.record(f"\r\n{message['marker']}:{message['exited']}\r\n")
                else:
                    self.events.put(message)
        except Exception as error:
            logger.error("Terminal stream closed (%s)", type(error).__name__)
        finally:
            self.closed.set()
            self.events.put({"error": "Terminal disconnected"})
            try:
                self.writes.put_nowait(None)
            except queue.Full:
                pass

    def request(self, op: str, **fields: object) -> dict:
        with self.transport:
            if not self.alive() or not self.process.stdin:
                raise RuntimeError("Terminal disconnected")
            nonce = uuid.uuid4().hex
            encoded = json.dumps(dict(fields, op=op, id=nonce), ensure_ascii=True).encode("ascii")
            self.writes.put(encoded, timeout=1)
            try:
                response = self.events.get(timeout=12)
            except queue.Empty:
                self.close()
                raise TimeoutError("Terminal command timed out") from None
            if response.get("error") or response.get("ack") != nonce:
                raise RuntimeError(response.get("error", "Terminal response mismatch"))
            return response

    def launch(self, argv: list[str], env: dict[str, str], cwd: str, marker: str | None) -> None:
        with self.transport:
            if self.command != IDLE:
                raise RuntimeError("A provider is already active")
            self.command = Path(argv[0]).stem.lower()
            try:
                ack = self.request("launch", argv=argv, env=env, cwd=cwd, marker=marker)
            except BaseException:
                self.command = IDLE
                raise
            with self.lock:
                if self.command != IDLE:
                    self.provider_pid = ack["pid"]

    def record(self, data: str) -> None:
        raw = data.encode("utf-8")
        with self.lock:
            if self.log:
                self.log.write(raw)
            self.stream.feed(data)
            # Answer VT status/cursor queries for headless agents. This is the
            # reader thread, so these writes cannot wait for acknowledgements.
            if self.screen.responses and not self.clients and self.process.stdin:
                frame = json.dumps({"op": "reply", "data": "".join(self.screen.responses)}).encode(
                    "ascii"
                )
                self.writes.put_nowait(frame)
            self.screen.responses.clear()
            self.sequence += 1
            self.replay.append((self.sequence, raw))
            self.replay_size += len(raw)
            while self.replay_size > MAX_REPLAY_BYTES and len(self.replay) > 1:
                self.replay_size -= len(self.replay.popleft()[1])

    def output_since(self, index: int) -> tuple[int, bytes]:
        with self.lock:
            if index == self.sequence:
                return index, b""
            return self.sequence, b"".join(data for seq, data in self.replay if seq > index)

    def history(self, limit: int | None) -> str:
        with self.lock:
            lines = [
                "".join(row[n].data for n in sorted(row)).rstrip()
                for row in self.screen.history.top
            ]
            lines.extend(line.rstrip() for line in self.screen.display)
            while lines and not lines[-1]:
                lines.pop()
            return "\n".join(lines[-(limit or TMUX_HISTORY_LINES) :])

    def resize(self, cols: int, rows: int) -> None:
        if not (1 <= cols <= 500 and 1 <= rows <= 300):
            raise ValueError("Invalid terminal size")
        self.request("resize", cols=cols, rows=rows)
        with self.lock:
            self.screen.resize(rows, cols)

    def capture(self, path: str | None) -> None:
        with self.lock:
            if self.log:
                self.log.close()
                self.log = None
            if path:
                self.log = os.fdopen(open_regular(Path(path), append=True), "ab", buffering=0)

    def close(self) -> None:
        with self.transport:
            if self.job is not None:
                self.closed.set()
                win32api.CloseHandle(self.job)
                self.job = None
            if self.process.stdin and not self.process.stdin.closed:
                self.process.stdin.close()
            try:
                self.process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=3)
            if hasattr(self, "reader") and self.reader.is_alive():
                self.reader.join(timeout=2)
            if self.process.stdout:
                self.process.stdout.close()
            if hasattr(self, "writer") and self.writer.is_alive():
                self.writer.join(timeout=2)
            self.capture(None)

"""One native ConPTY control process per pane. Only inherited pipes carry control data."""

from __future__ import annotations

import json
import os
import queue
import subprocess
import sys
import threading
from pathlib import Path


def _send(**fields: object) -> None:
    sys.stdout.buffer.write(json.dumps(fields, ensure_ascii=True).encode("ascii") + b"\n")
    sys.stdout.buffer.flush()


def _input(requests: queue.Queue[dict | None]) -> None:
    try:
        for line in sys.stdin.buffer:
            requests.put(json.loads(line))
    finally:
        requests.put(None)


def _new_terminal(cols: int, rows: int):
    if sys.platform == "win32":
        from winpty import PTY, Backend

        return PTY(cols, rows, backend=Backend.ConPTY)
    raise RuntimeError("The native console host requires Windows")


def _start(message: dict, cols: int, rows: int):
    argv = message["argv"]
    command = Path(argv[0])
    if not command.is_absolute() or command.suffix.lower() not in {".exe", ".com"}:
        raise ValueError("Provider requires an absolute native executable")
    env = {**os.environ, **message["env"]}
    if any("\0" in key + value or "=" in key for key, value in env.items()):
        raise ValueError("Invalid terminal environment")
    block = "".join(f"{key}={value}\0" for key, value in sorted(env.items()))
    terminal = _new_terminal(cols, rows)
    terminal.spawn(
        str(command), cwd=message["cwd"], env=block, cmdline=" " + subprocess.list2cmdline(argv[1:])
    )
    if not terminal.pid:
        raise OSError("Provider did not start")
    return terminal


def main() -> None:
    requests: queue.Queue[dict | None] = queue.Queue(32)
    threading.Thread(target=_input, args=(requests,), daemon=True).start()
    _send(ready=os.getpid())
    cols, rows = 120, 32
    terminal = None
    marker = None
    # Only this thread touches the native object. Do not block a reader while
    # a provider is waiting for keyboard input or a cursor position response.
    while True:
        delay = None
        if terminal is not None:
            for _ in range(32):
                try:
                    data = terminal.read(blocking=False)
                except Exception:
                    if terminal.isalive():
                        raise
                    data = ""
                if data:
                    _send(data=data)
                else:
                    if not terminal.isalive():
                        code = terminal.get_exitstatus()
                        _send(exited=code, marker=marker)
                        terminal = None
                    break
            else:
                delay = 0.0
            if delay is None and terminal is not None:
                delay = 0.016
        try:
            message = requests.get(timeout=delay)
        except queue.Empty:
            continue
        if message is None:
            return
        try:
            operation = message["op"]
            if operation == "reply":
                if terminal is not None and terminal.isalive():
                    terminal.write(message["data"])
                continue
            if operation == "launch" and terminal is None:
                terminal = _start(message, cols, rows)
                marker = message["marker"]
                _send(ack=message["id"], pid=terminal.pid)
            elif operation == "resize":
                cols, rows = message["cols"], message["rows"]
                if terminal is not None:
                    terminal.set_size(cols, rows)
                _send(ack=message["id"])
            elif operation == "write" and terminal is not None and terminal.isalive():
                terminal.write(message["data"])
                _send(ack=message["id"])
            else:
                _send(ack=message["id"], error="Provider is not in the requested state")
        except Exception as error:
            # Provider arguments, environment and input can contain credentials.
            if "id" in message:
                _send(ack=message["id"], error=type(error).__name__)


if __name__ == "__main__":
    main()

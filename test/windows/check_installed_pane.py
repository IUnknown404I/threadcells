"""Executed only under the installed runtime by install_smoke.py."""

from __future__ import annotations

import ctypes
import os
import sys
import time
from ctypes import wintypes
from pathlib import Path

import psutil
import win32api
import win32con

from cli_agent_orchestrator.clients.windows_pane import WindowsPane


def require_job(pid: int, job: int) -> None:
    member = wintypes.BOOL()
    test = ctypes.WinDLL("kernel32", use_last_error=True).IsProcessInJob
    test.argtypes = (wintypes.HANDLE, wintypes.HANDLE, ctypes.POINTER(wintypes.BOOL))
    test.restype = wintypes.BOOL
    handle = win32api.OpenProcess(win32con.PROCESS_QUERY_INFORMATION, False, pid)
    try:
        if not test(int(handle), job, ctypes.byref(member)):
            raise ctypes.WinError(ctypes.get_last_error())
        if not member.value:
            raise RuntimeError("A terminal process escaped the pane Job")
    finally:
        handle.Close()


def main() -> None:
    cli = """
import os,subprocess,sys,time
assert sys.argv[1:] == ['spaces in argument', 'a"b', 'Привет']
assert os.environ['TEST_SPACE'] == 'два слова'
helper = subprocess.Popen([sys.executable, '-I', '-c', 'import time;time.sleep(50)'])
print('CLI-READY')
print('ECHO-' + input())
time.sleep(45)
"""
    workspace = Path.cwd() / "Проект с пробелом"
    workspace.mkdir()
    directory = str(workspace)
    pane = WindowsPane(directory, "test", "test-generation", None)

    def wait_for(text: str) -> None:
        deadline = time.monotonic() + 12
        while time.monotonic() < deadline:
            if text in pane.history(40):
                return
            time.sleep(0.1)
        raise RuntimeError(f"Missing {text!r} in isolated CLI output: {pane.history(40)!r}")

    try:
        pane.launch(
            [sys.executable, "-I", "-u", "-c", cli, "spaces in argument", 'a"b', "Привет"],
            {"TEST_SPACE": "два слова"},
            directory,
            None,
        )
        wait_for("CLI-READY")
        if not pane.provider_pid:
            raise RuntimeError("Provider closed unexpectedly")
        provider = psutil.Process(pane.provider_pid)
        children = provider.children(recursive=True)
        if not children:
            raise RuntimeError("No helper process to verify")
        processes = [psutil.Process(pane.pid), provider, *children]
        for process in processes:
            require_job(process.pid, int(pane.job))
        pane.request("write", data="message from UI\r")
        wait_for("ECHO-message from UI")
    finally:
        pane.close()
    _, left = psutil.wait_procs(processes, timeout=4)
    if left:
        raise RuntimeError("Pane close left a running terminal process")


if __name__ == "__main__":
    main()

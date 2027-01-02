"""Exercise a complete offline Windows install and upgrade without changing registered apps."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from http.client import HTTPConnection
from pathlib import Path


def check(ok: object, error: str) -> None:
    if not ok:
        raise RuntimeError(error)


def registration() -> tuple[int, int, int] | None:
    import winreg

    key = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\ThreadCells"
    try:
        with winreg.OpenKey(
            winreg.HKEY_CURRENT_USER, key, 0, winreg.KEY_READ | winreg.KEY_WOW64_64KEY
        ) as handle:
            return winreg.QueryInfoKey(handle)
    except FileNotFoundError:
        return None


def check_desktop_window(launcher: Path, record: Path, port: int) -> None:
    """Exercise the real WebView2 and tray on an interactive Windows desktop."""
    import win32con
    import win32gui
    import win32process

    def handles(parent: int = 0) -> list[int]:
        result: list[int] = []

        def collect(hwnd: int, _: None) -> None:
            if win32gui.IsWindowVisible(hwnd) and (
                parent or win32process.GetWindowThreadProcessId(hwnd)[1] == shell.pid
            ):
                result.append(hwnd)

        if parent:
            win32gui.EnumChildWindows(parent, collect, None)
        else:
            win32gui.EnumWindows(collect, None)
        return result

    def wait_for_ui(*, browser: bool) -> int:
        deadline = time.monotonic() + 100
        while time.monotonic() < deadline:
            check(shell.poll() is None, "Desktop window exited prematurely")
            for window in handles():
                if win32gui.GetWindowText(window) != "ThreadCells":
                    continue
                if not browser:
                    return window
                for child in handles(window):
                    if win32gui.GetClassName(child) == "Chrome_WidgetWin_1" and (
                        win32gui.GetWindowText(child) == "ThreadCells"
                    ):
                        # The WebView must sit below the server controls.
                        top = win32gui.ClientToScreen(window, (0, 0))[1]
                        check(win32gui.GetWindowRect(child)[1] > top, "Toolbar obscures WebView2")
                        return window
            time.sleep(0.1)
        raise TimeoutError("Could not open the installed ThreadCells workspace")

    check((launcher.parents[1] / "portable.ini").is_file(), "Expected portable test data")
    preferences = record.parent / "desktop-settings.json"
    preferences.write_text('{"close":"tray"}', encoding="utf-8")
    start_args = [launcher, "--port", str(port)]
    shell = subprocess.Popen(start_args)
    try:
        window = wait_for_ui(browser=False)
        subprocess.run(start_args, timeout=10, check=True)
        check(wait_for_ui(browser=True) == window, "Duplicate launch replaced the window")
        initial = record.read_bytes()
        win32gui.PostMessage(window, win32con.WM_CLOSE, 0, 0)
        for _ in range(50):
            if not win32gui.IsWindowVisible(window):
                break
            time.sleep(0.1)
        check(not win32gui.IsWindowVisible(window), "Window did not minimize to tray")
        subprocess.run(start_args, timeout=10, check=True)
        check(wait_for_ui(browser=True) == window, "Tray restore replaced the window")
        check(record.read_bytes() == initial, "Tray restore replaced the server")
    finally:
        subprocess.run([launcher, "--stop", "--quiet"], timeout=150, check=True)
        check(shell.wait(timeout=10) == 0, "Desktop shell failed to exit")
        preferences.unlink(missing_ok=True)
    check(not record.exists(), "Desktop server survived shutdown")
    print("WebView2, duplicate launch, tray restore and exit OK", flush=True)


def run_installer(installer: Path, *, desktop: bool = False) -> None:
    check(sys.platform == "win32", "The installer test requires x64 Windows")
    original = registration()
    checksum = installer.with_suffix(".exe.sha256").read_text("ascii").split()[0]
    with installer.open("rb") as binary:
        check(
            hashlib.file_digest(binary, "sha256").hexdigest() == checksum,
            "Installer checksum mismatch",
        )
    git = shutil.which("git")
    if git is None:
        raise RuntimeError("Git for Windows required for this test")
    with tempfile.TemporaryDirectory(prefix="tc-test-", dir=installer.parent) as temporary:
        scratch = Path(temporary).resolve()
        home = scratch / "Test User"
        target = scratch / "Пример с пробелом"
        launcher = target / "app" / "ThreadCells.exe"
        state = target / "ThreadCellsData"
        record = state / "desktop-server.json"
        uninstall = target / "Uninstall.exe"
        home.mkdir()
        env = {
            key: value
            for key, value in os.environ.items()
            if key.upper()
            in {
                "SYSTEMROOT",
                "COMSPEC",
                "PATHEXT",
                "SYSTEMDRIVE",
                "WINDIR",
                "PROCESSOR_ARCHITECTURE",
                "NUMBER_OF_PROCESSORS",
                "PROGRAMFILES",
                "PROGRAMFILES(X86)",
                "PROGRAMW6432",
            }
        }
        env.update(
            HOME=str(home),
            USERPROFILE=str(home),
            APPDATA=str(home / "Roaming"),
            LOCALAPPDATA=str(home / "Local"),
            TEMP=str(home),
            TMP=str(home),
            CAO_HOME_DIR=str(state),
            PATH=os.pathsep.join(
                [str(Path(git).parent), str(Path(os.environ["WINDIR"]) / "System32")]
            ),
        )
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]

        def run(
            command: list[Path | str] | str,
            *,
            timeout: int = 150,
            success: bool = True,
            stdin: bytes | None = None,
        ) -> subprocess.CompletedProcess[bytes]:
            result = subprocess.run(
                command,
                cwd=scratch,
                env=env,
                capture_output=True,
                timeout=timeout,
                input=stdin,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
            if (result.returncode == 0) != success:
                log = state / "logs/desktop.log"
                if log.is_file():
                    print(log.read_bytes()[-2400:].decode("utf-8", errors="replace"))
                raise RuntimeError(
                    f"Unexpected result {result.returncode}: {result.stderr[-600:]!r}"
                )
            return result

        def install(path: Path, *, success: bool = True) -> None:
            # NSIS treats the final /D=... literally up to the end of the command line.
            run(
                subprocess.list2cmdline([str(installer), "/S", "/PORTABLE"]) + f" /D={path}",
                success=success,
            )
            check(registration() == original, "Portable installation changed user registration")
            if success:
                check(
                    "Language=1033" in (path / "install.ini").read_text("utf-8").splitlines(),
                    "A silent fresh install or update did not use English",
                )

        def fetch(route: str) -> bytes:
            connection = HTTPConnection("127.0.0.1", port, timeout=10)
            try:
                connection.request("GET", route)
                response = connection.getresponse()
                check(response.status == 200, f"{route} returned HTTP {response.status}")
                return response.read()
            finally:
                connection.close()

        def start() -> int:
            run([launcher, "--quiet", "--no-browser", "--port", str(port)])
            check(record.exists(), "Launcher did not create a private state record")
            data = json.loads(record.read_bytes())
            check(
                data["port"] == port and json.loads(fetch("/health"))["status"] == "ok",
                "Health check failed",
            )
            check(
                json.loads(fetch("/desktop/status"))
                == {
                    "pid": data["pid"],
                    "active": 0,
                    "recovery": 0,
                    "terminals": 0,
                    "attention": 0,
                    "requests": 0,
                    "completed": 0,
                },
                "Desktop shell could not identify the idle server",
            )
            check(b'id="root"' in fetch("/"), "Missing compiled UI")
            info = json.loads((target / "app/distribution.json").read_bytes())
            check(
                json.loads(fetch("/docs-bundle.json"))["commit"] == info["revision"],
                "Docs revision mismatch",
            )
            return int(data["pid"])

        protected = scratch / "Other program"
        protected.mkdir()
        sentinel = protected / "keep.txt"
        sentinel.write_text("keep", encoding="utf-8")
        install(protected, success=False)
        check(
            sentinel.read_text("utf-8") == "keep", "Installer changed a nonempty unrelated folder"
        )
        try:
            install(target)
            check(
                launcher.exists() and uninstall.exists() and (target / "portable.ini").is_file(),
                "Missing portable installation",
            )
            marker = target / "portable.ini"
            backup = target / "portable.saved"
            marker.rename(backup)
            try:
                run([target / "app/bin/threadcells.exe", "--help"], success=False)
            finally:
                backup.rename(marker)
            python = target / "app/runtime/python.exe"
            check(not shutil.which("python", path=env["PATH"]), "Host Python leaked into test PATH")
            run(
                [
                    python,
                    "-I",
                    "-B",
                    "-c",
                    "import pyte,winpty,psutil,win32security,win32job,win32event; "
                    "import cli_agent_orchestrator.clients.windows_host; "
                    "from importlib import metadata; assert metadata.version('threadcells')",
                ]
            )
            check(
                b"Usage:" in run([target / "app/bin/threadcells.exe", "--help"]).stdout,
                "CLI shim did not run",
            )
            print("Isolated install, embedded runtime, Windows dependencies, CLI OK", flush=True)
            site = target / "app/runtime/Lib/site-packages"
            check(
                (site / "pyte/screens.py").exists() and list(site.glob("pyte-*.dist-info/LICENSE")),
                "Missing pyte source or license",
            )
            licenses = (target / "app/WEB-LICENSES.txt").read_text(encoding="utf-8")
            check("manrope" in licenses and "@xterm/xterm" in licenses, "Missing web notices")
            request = {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {},
                    "clientInfo": {"name": "installer-check", "version": "1"},
                },
            }
            result = run(
                [target / "app/bin/threadcells-mcp-server.exe"],
                stdin=(json.dumps(request) + "\n").encode(),
                timeout=30,
            )
            replies = [json.loads(line) for line in result.stdout.splitlines()]
            check(
                any(
                    reply.get("id") == 1 and "serverInfo" in reply.get("result", {})
                    for reply in replies
                ),
                "Installed MCP initializer failed",
            )
            print("MCP stdio handshake OK", flush=True)
            run(
                [
                    python,
                    "-I",
                    "-X",
                    "utf8",
                    "-B",
                    Path(__file__).with_name("check_installed_pane.py").resolve(),
                ],
                timeout=45,
            )
            print(
                "ConPTY input, quoted arguments, Unicode, Job containment and teardown OK",
                flush=True,
            )
            with socket.socket() as busy:
                busy.bind(("127.0.0.1", port))
                busy.listen(1)
                run(
                    [launcher, "--quiet", "--no-browser", "--port", str(port)],
                    success=False,
                    timeout=20,
                )
                check(not record.exists(), "The launcher took ownership of another listener")
            print("Busy loopback port refused without adopting another process", flush=True)
            first = start()
            check(start() == first, "A duplicate launch started a second server")
            check(
                (state / "db/cli-agent-orchestrator.db").is_file(), "Missing application database"
            )
            profiles = json.loads(fetch("/agents/profiles"))
            check(
                {item["name"] for item in profiles if item["built_in"]}
                == {"supervisor", "developer", "reviewer", "frontend", "architect", "investigator"},
                "Missing portable roles or retired profile visible",
            )
            check(
                "/operator/xhigh-grants"
                not in json.loads(fetch("/_internal/openapi.json"))["paths"],
                "Retired agent authorization route is still installed",
            )
            print("Six portable roles and retired launch API OK", flush=True)
            settings = json.loads(fetch("/api/v1/housekeeping"))
            check(
                settings["platform"] == "windows" and settings["schedule"]["enabled"] == "off",
                "A fresh desktop must expose opt-in maintenance",
            )
            expired = state / "logs/cao_2021-01-01_00-00-00.log"
            expired.write_bytes(b"expired")
            os.utime(expired, (1609459200, 1609459200))
            plan = json.loads(fetch("/api/v1/housekeeping/plan"))
            check(
                any(
                    item["path"] == str(expired) and item["action"] == "delete"
                    for item in plan["candidates"]
                )
                and expired.exists(),
                "Installed maintenance preview failed",
            )
            check(
                json.loads(fetch("/api/v1/housekeeping/storage"))["total_bytes"] > 0,
                "Installed storage inventory failed",
            )
            print("Maintenance inventory and read-only preview OK", flush=True)
            durable = state / "user-test.txt"
            durable.write_text("retained", encoding="utf-8")
            print("Health, packaged UI and Docs, duplicate launch OK", flush=True)
            install(target)
            check(
                not record.exists() and durable.read_text("utf-8") == "retained",
                "Upgrade did not stop and preserve state",
            )
            start()
            run([launcher, "--stop", "--quiet"])
            check(not record.exists(), "Desktop stop did not finish")
            if desktop:
                check_desktop_window(launcher, record, port)
            check(
                b"GET /desktop/status " not in (state / "logs/desktop.log").read_bytes(),
                "Successful tray polling filled the desktop log",
            )
            run([launcher, "--stop", "--quiet", "--purge-desktop-data", "user"], success=False)
            check(durable.exists(), "Mode mismatch removed portable data")
            run([launcher, "--stop", "--quiet", "--purge-desktop-data", "portable"])
            check(not state.exists(), "Explicit desktop data cleanup left files behind")
            start()
            durable.write_text("retained", encoding="utf-8")
            print("Upgrade, restart and explicit data removal OK", flush=True)
            start()
            run(subprocess.list2cmdline([str(uninstall), "/S"]) + f" _?={target}")
            deadline = time.monotonic() + 15
            while launcher.exists() and time.monotonic() < deadline:
                time.sleep(0.2)
            check(
                not launcher.exists() and not record.exists(),
                "Application still present or running",
            )
            check(durable.read_text("utf-8") == "retained", "Uninstall deleted user data")
            check(registration() == original, "Uninstall changed user registration")
            print("Uninstall preserved user state and stopped only the test instance", flush=True)
        finally:
            if launcher.is_file() and record.is_file():
                run([launcher, "--stop", "--quiet"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("installer", type=Path)
    parser.add_argument(
        "--desktop", action="store_true", help="Exercise WebView2 on a visible Windows desktop"
    )
    args = parser.parse_args()
    run_installer(args.installer.resolve(), desktop=args.desktop)

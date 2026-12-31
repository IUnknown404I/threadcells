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


def run_installer(installer: Path) -> None:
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
            print("Upgrade, restart and stop OK", flush=True)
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
    run_installer(parser.parse_args().installer.resolve())

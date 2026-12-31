"""Run Windows CI tests with the same file ownership as a desktop user."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import win32api
import win32con
import win32security as security


def main() -> int:
    if len(sys.argv) < 2:
        raise SystemExit("Expected Python test arguments")
    # On elevated hosted runners the primary token defaults to group ownership.
    # Keep the application checks intact. Only adjust the default for new objects
    # during this test process tree, without changing privileges or existing ACLs.
    token = security.OpenProcessToken(
        win32api.GetCurrentProcess(), win32con.TOKEN_QUERY | win32con.TOKEN_ADJUST_DEFAULT
    )
    try:
        user = security.GetTokenInformation(token, security.TokenUser)[0]
        original = security.GetTokenInformation(token, security.TokenOwner)
        if original != user:
            if os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted" or original != (
                security.CreateWellKnownSid(security.WinBuiltinAdministratorsSid)
            ):
                raise PermissionError("Unexpected Windows test account configuration")
            print("Using the runner user as the default file owner for these tests", flush=True)
            security.SetTokenInformation(token, security.TokenOwner, user)
        try:
            with TemporaryDirectory() as root:
                probe = Path(root) / "probe"
                subprocess.run(
                    [
                        sys.executable,
                        "-I",
                        "-c",
                        "import sys; open(sys.argv[1], 'xb').close()",
                        probe,
                    ],
                    check=True,
                    timeout=15,
                )
                for path in (root, str(probe)):
                    descriptor = security.GetNamedSecurityInfo(
                        path, security.SE_FILE_OBJECT, security.OWNER_SECURITY_INFORMATION
                    )
                    if descriptor.GetSecurityDescriptorOwner() != user:
                        raise PermissionError("Test files must be owned by the runner user")
            # Isolated Python ignores PYTHONUTF8. Wizard logs include all seven
            # languages, even when the runner redirects stdout to a legacy code page.
            return subprocess.call([sys.executable, "-X", "utf8", *sys.argv[1:]])
        finally:
            if original != user:
                security.SetTokenInformation(token, security.TokenOwner, original)
    finally:
        win32api.CloseHandle(token)


if __name__ == "__main__":
    sys.exit(main())

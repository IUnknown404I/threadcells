"""Read-only local prerequisite check for ThreadCells."""

from __future__ import annotations

import json
import platform
import shutil
import sys
from importlib.metadata import PackageNotFoundError, version
from typing import TypedDict

import click


class PrerequisiteCheck(TypedDict):
    name: str
    ok: bool
    detail: str


class DoctorReport(TypedDict):
    product: str
    version: str
    read_only: bool
    checks: list[PrerequisiteCheck]
    ready: bool


def _package_version() -> str:
    try:
        return version("threadcells")
    except PackageNotFoundError:
        return "source checkout"


def _command_check(name: str) -> PrerequisiteCheck:
    if sys.platform == "win32" and name == "codex":
        from cli_agent_orchestrator.providers.native_windows import resolve_program

        ready = bool(resolve_program(name))
        return {
            "name": name,
            "ok": ready,
            "detail": "native CLI found" if ready else "native CLI not found",
        }
    path = shutil.which(name)
    return {
        "name": name,
        "ok": path is not None,
        "detail": "found on PATH" if path else "missing from PATH",
    }


def doctor_report() -> DoctorReport:
    """Return deterministic, non-mutating local prerequisite evidence."""
    checks: list[PrerequisiteCheck] = [
        {
            "name": "platform",
            "ok": platform.system() in {"Linux", "Windows"},
            "detail": platform.system(),
        },
        {
            "name": "python",
            "ok": sys.version_info >= (3, 11),
            "detail": ".".join(map(str, sys.version_info[:3])),
        },
        _command_check("codex"),
        _command_check("git"),
        *(
            [_command_check("tmux"), _command_check("uv")]
            if platform.system() != "Windows"
            else [
                {
                    "name": "ConPTY",
                    "ok": sys.platform == "win32" and sys.getwindowsversion().build >= 17763,
                    "detail": "Windows pseudoconsole",
                }
            ]
        ),
    ]
    return {
        "product": "ThreadCells",
        "version": _package_version(),
        "read_only": True,
        "checks": checks,
        "ready": all(check["ok"] for check in checks),
    }


@click.command()
@click.option("--json", "as_json", is_flag=True, help="Emit machine-readable evidence.")
def doctor(as_json: bool) -> None:
    """Check local prerequisites without starting or changing anything."""
    report = doctor_report()
    if as_json:
        click.echo(json.dumps(report, sort_keys=True))
    else:
        click.echo(f"{report['product']} doctor ({report['version']})")
        for check in report["checks"]:
            state = "ok" if check["ok"] else "missing"
            click.echo(f"{state:7} {check['name']}: {check['detail']}")
        click.echo("read-only: no service, state, credential, or network change was made")
    if not report["ready"]:
        raise click.exceptions.Exit(1)

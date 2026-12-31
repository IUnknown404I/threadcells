"""Check the real installer UI with a disposable payload on private Windows desktops."""

from __future__ import annotations

import argparse
import json
import os
import re
import runpy
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BUILD = runpy.run_path(str(ROOT / "scripts/windows/build.py"))
HELPERS = runpy.run_path(str(ROOT / "test/windows/install_smoke.py"))
registration, check = HELPERS["registration"], HELPERS["check"]
LANGUAGES = [
    ("English", 1033),
    ("Русский", 1049),
    ("Deutsch", 1031),
    ("Español", 1034),
    ("Português (Brasil)", 1046),
    ("日本語", 1041),
    ("简体中文", 2052),
]


def compile_wizard(
    scratch: Path, cache: Path, capture_version: str | None = None
) -> dict[str, list[str]]:
    stage = scratch / "source"
    for name in (
        "web/public/favicon.ico",
        "web/public/android-chrome-512x512.png",
        "scripts/windows/setup.nsi",
        "scripts/windows/strings.nsh",
        "scripts/windows/WizardBanner.cs",
    ):
        (stage / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / name, stage / name)
    if capture_version:
        # The tiny stand-in's disk usage and this machine's free space are
        # not product information. Omit both in the documentation wizard.
        check(re.fullmatch(r"[0-9A-Za-z.-]+", capture_version), "Invalid version")
        with (stage / "scripts/windows/setup.nsi").open("a", encoding="utf-8") as script:
            script.write("\nSpaceTexts none\n")
    BUILD["unpack"](BUILD["NSIS_URL"], BUILD["NSIS_SHA"], cache, scratch)
    compiler = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    app = scratch / "payload"
    app.mkdir()
    (app / "distribution.json").write_text("{}", encoding="ascii")
    stub = scratch / "Stub.cs"
    stub.write_text(
        'class Stub { static int Main(string[] args) { return args.Length==2 && args[0]=="--stop" && args[1]=="--quiet" ? 0 : 1; } }',
        encoding="ascii",
    )
    subprocess.run(
        [compiler, "/nologo", "/target:winexe", f"/out:{app / 'ThreadCells.exe'}", stub], check=True
    )
    subprocess.run(
        [
            compiler,
            "/nologo",
            "/reference:System.Drawing.dll",
            f"/out:{scratch / 'Driver.exe'}",
            Path(__file__).with_name("InstallerDialog.cs").resolve(),
        ],
        check=True,
    )
    BUILD["package_installer"](
        stage,
        compiler,
        app,
        capture_version or "test",
        scratch / "WizardTest.exe",
        dict(os.environ),
    )
    catalog = (stage / "scripts/windows/strings.nsh").read_text("utf-8")
    translations = {}
    for part in catalog.split("!insertmacro Localized ")[1:]:
        key = part.split()[0]
        values = re.findall(r'^  "(.+)"', part, re.MULTILINE)
        check(len(values) == len(LANGUAGES), f"Incomplete translation: {key}")
        translations[key] = [v.replace(r"$\r$\n", "\n") for v in values]
    return translations


def capture_directory(scratch: Path, cache: Path, version: str) -> None:
    original = registration()
    strings = compile_wizard(scratch, cache, version)
    target = scratch / "Preview"
    result = subprocess.run(
        [scratch / "Driver.exe", target, "capture", "0", "0", scratch / "public"],
        cwd=scratch,
        env={**os.environ, "TMP": str(scratch), "TEMP": str(scratch)},
        timeout=30,
        capture_output=True,
        encoding="utf-8",
    )
    check(result.returncode == 0, "Could not capture the installer on a private desktop")
    check(not target.exists() and registration() == original, "Unexpected installation")
    page = result.stdout.partition("=== directory ===")[2]
    check(version in page and strings["FolderText"][0] in page, "Unexpected wizard page")
    output = ROOT / "docs/assets/windows-installer.png"
    check(output.resolve() == output, "Unexpected screenshot destination")
    # Never follow an existing link or leave a partially written public image.
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        staged = Path(temp) / output.name
        shutil.copyfile(scratch / "public-directory.png", staged)
        os.replace(staged, output)
    print(f"Captured English folder page for ThreadCells {version}", flush=True)


def exercise(
    scratch: Path, images: Path | None, strings: dict[str, list[str]], allow_headless: bool
) -> None:
    original = registration()

    def visit(action: str, target: Path, choice: int, expected: int = 0) -> None:
        args = [str(scratch / "Driver.exe"), str(target), action, str(choice), str(expected)]
        if images:
            args.append(str(images / f"{choice}-{action}"))
        result = subprocess.run(
            args, cwd=scratch, timeout=50, capture_output=True, encoding="utf-8"
        )
        check(result.returncode == 0, result.stdout + result.stderr)
        text = result.stdout
        if action != "uninstall":
            for index, (label, _) in enumerate(LANGUAGES):
                check(f"Option {index}: {index+1}. {label}" in text, "Wrong language order")
        wizard = (
            "WelcomeTitle",
            "WelcomeText",
            "FolderText",
            "FinishTitle",
            "PortableInfo",
            "OpenApp",
        )
        fields = {
            "install": wizard,
            "update": wizard,
            "error": ("NonemptyFolder",),
            "uninstall": ("RemoveText",),
        }
        for field in fields[action]:
            check(strings[field][choice] in text, f"Wrong {field} in {action} for {choice}: {text}")
        check(registration() == original, "The wizard changed the registered installation")

    def saved(target: Path, choice: int) -> None:
        marker = (target / "install.ini").read_text("utf-8").splitlines()
        check(
            "Mode=portable" in marker and f"Language={LANGUAGES[choice][1]}" in marker,
            "Wrong saved mode or language",
        )
        check(registration() == original, "The wizard changed the registered installation")

    def silent(target: Path) -> None:
        command = subprocess.list2cmdline([str(scratch / "WizardTest.exe"), "/S", "/PORTABLE"])
        subprocess.run(command + f" /D={target}", cwd=scratch, timeout=15, check=True)

    if allow_headless:
        probe = subprocess.run([scratch / "Driver.exe", "--probe"], cwd=scratch, timeout=15)
        if probe.returncode == 77:
            # Only an explicit OS refusal to create a desktop may select this branch.
            # A failed GUI assertion always fails the test, including in CI.
            print(
                "::warning::Private desktop denied by Windows. Testing silent language persistence only.",
                flush=True,
            )
            target = scratch / "Silent test"
            silent(target)
            saved(target, 0)
            for i, (_, code) in enumerate(LANGUAGES):
                (target / "install.ini").write_text(
                    f"[ThreadCells]\nOwner=ThreadCells.Desktop.v1\nMode=portable\nLanguage={code}\n",
                    encoding="ascii",
                )
                silent(target)
                saved(target, i)
            command = subprocess.list2cmdline([str(target / "Uninstall.exe"), "/S"])
            subprocess.run(command + f" _?={target}", cwd=scratch, timeout=15, check=True)
            check(
                not (target / "app").exists() and registration() == original,
                "Silent removal failed",
            )
            print("Silent installation, seven saved languages and removal OK", flush=True)
            return
        probe.check_returncode()

    for i, (language, _) in enumerate(LANGUAGES):
        folder = scratch / f"Копия {i}"
        folder.mkdir()
        keep = folder / "unrelated.txt"
        keep.write_bytes(b"unrelated")
        visit("error", folder, i)
        check(
            keep.read_bytes() == b"unrelated" and not (folder / "app").exists(),
            "Overwrote foreign files",
        )
        keep.unlink()
        visit("install", folder, i)
        saved(folder, i)
        data = folder / "ThreadCellsData"
        data.mkdir()
        sentinel = data / "keep.txt"
        sentinel.write_bytes(b"keep")
        silent(folder)
        saved(folder, i)
        changed = (i + 1) % len(LANGUAGES)
        visit("update", folder, changed, i)
        saved(folder, changed)
        visit("uninstall", folder, changed)
        check(
            not (folder / "app").exists() and sentinel.read_bytes() == b"keep",
            "Incorrect uninstall",
        )
        print(
            f"{language}: selection, localized wizard, error, silent update, language change and uninstall OK",
            flush=True,
        )

    # The initial preview had Owner and Mode only. A silent update must migrate it.
    legacy = scratch / "Previous build"
    silent(legacy)
    saved(legacy, 0)
    marker = legacy / "install.ini"
    marker.write_text(
        "[ThreadCells]\nOwner=ThreadCells.Desktop.v1\nMode=portable\n", encoding="ascii"
    )
    silent(legacy)
    saved(legacy, 0)
    visit("uninstall", legacy, 0)
    print("Upgrade of a previous build without a language setting OK", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=ROOT / "work/windows/cache")
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument(
        "--capture-directory",
        action="store_true",
        help="Capture only the English directory page for docs, without installing.",
    )
    parser.add_argument(
        "--allow-headless",
        action="store_true",
        help="CI only. If Windows denies private desktop creation, check silent updates instead.",
    )
    args = parser.parse_args()
    if args.capture_directory and (args.screenshots or args.allow_headless):
        parser.error("--capture-directory requires a private desktop and runs by itself")
    check(sys.platform == "win32", "Run on Windows")
    cache = args.cache.resolve()
    cache.mkdir(parents=True, exist_ok=True)
    screenshots = args.screenshots.resolve() if args.screenshots else None
    if screenshots:
        screenshots.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory(prefix="wizard-", dir=cache.parent) as name:
        directory = Path(name)
        if args.capture_directory:
            version = json.loads((ROOT / "web/package.json").read_bytes())["version"]
            capture_directory(directory, cache, version)
        else:
            exercise(directory, screenshots, compile_wizard(directory, cache), args.allow_headless)

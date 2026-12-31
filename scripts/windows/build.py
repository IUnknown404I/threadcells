"""Build the self-contained x64 desktop installer without changing a user's Python installation."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import tomllib
import urllib.request
import zipfile
from importlib import metadata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PYTHON = "3.13.17"
NSIS = "3.13"
PYTHON_URL = f"https://www.python.org/ftp/python/{PYTHON}/python-{PYTHON}-embed-amd64.zip"
PYTHON_SHA = "9e35319bffedab8b36ad44d8f377cb4f1733bcec257a0b6d04d94f01486ddb38"
NSIS_URL = f"https://downloads.sourceforge.net/project/nsis/NSIS%203/{NSIS}/nsis-{NSIS}.zip"
NSIS_SHA = "ba63dffc4410ee89193e1cb5a41989991bd77c61068da17e3156d136b7b0b3d8"


def check(condition: object, message: str) -> None:
    if not condition:
        raise RuntimeError(message)


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def unpack(url: str, expected: str, cache: Path, target: Path) -> None:
    archive = cache / url.rsplit("/", 1)[1]
    if not archive.is_file():
        print("Downloading", archive.name, flush=True)
        with urllib.request.urlopen(url, timeout=90) as request:
            data = request.read()
            check(hashlib.sha256(data).hexdigest() == expected, "Unexpected toolchain download")
            archive.write_bytes(data)
    check(digest(archive) == expected, f"Checksum mismatch for {archive.name}")
    with zipfile.ZipFile(archive) as package:
        package.extractall(target)


def git(*args: str) -> bytes:
    return subprocess.check_output(["git", *args], cwd=ROOT)


def stage_source(stage: Path, include_untracked: bool) -> str:
    # Never copy local state, .git, node_modules, .env or an existing build.
    roots = [
        "pyproject.toml",
        "uv.lock",
        "README.md",
        "LICENSE",
        "NOTICE",
        "hatch_build.py",
        "QUICK_SETUP.md",
        "downloads.json",
        "CONTRIBUTING.md",
        "SECURITY.md",
        "examples/threadcells-starter/README.md",
        "src",
        "docs",
        "web",
        "scripts/build_docs_bundle.py",
    ]
    files = set(git("ls-files", "-z", "--", *roots).decode().split("\0")) - {""}
    scripts = {
        "scripts/windows/build.py",
        "scripts/windows/Launcher.cs",
        "scripts/windows/WizardBanner.cs",
        "scripts/windows/setup.nsi",
        "scripts/windows/strings.nsh",
    }
    new_scripts = scripts - set(git("ls-files", "-z", "--", "scripts/windows").decode().split("\0"))
    files.update(scripts)
    for tool in ("dsh", "codex"):
        for file in ("package.json", "package-lock.json"):
            files.add(f"src/cli_agent_orchestrator/providers/tool_packages/{tool}/{file}")
    extras = set(
        git(
            "ls-files",
            "-z",
            "--others",
            "--exclude-standard",
            "--",
            "src/cli_agent_orchestrator",
            "web/src",
        )
        .decode()
        .split("\0")
    ) - {""}
    for name in sorted(extras):
        if Path(name).suffix.lower() in {".py", ".ts", ".tsx", ".css", ".svg"}:
            check(
                include_untracked,
                f"Review {name} and commit it or explicitly pass --include-untracked for a local preview.",
            )
            print("Including untracked source:", name, flush=True)
            files.add(name)
    if include_untracked:
        files.update(
            (
                "docs/assets/windows-installer.png",
                "docs/assets/provider-connections.png",
                "downloads.json",
            )
        )
    manifest = json.loads((ROOT / "docs/DOCS_MANIFEST.json").read_text("utf-8"))
    files.update(item["source"] for item in manifest["documents"])
    snapshot = hashlib.sha256()
    for name in sorted(files):
        source = ROOT / name
        if not source.exists() and not source.is_symlink():
            continue
        check(
            source.resolve().is_relative_to(ROOT) and not source.is_symlink(),
            f"Unsafe input {name}",
        )
        check(not Path(name).anchor and ".." not in Path(name).parts, "Invalid input path")
        target = stage / name
        target.parent.mkdir(parents=True, exist_ok=True)
        data = source.read_bytes()
        if source.suffix in {
            ".py",
            ".md",
            ".toml",
            ".json",
            ".ts",
            ".tsx",
            ".css",
            ".mjs",
            ".lock",
        }:
            data = data.replace(b"\r\n", b"\n")
        target.write_bytes(data)
        snapshot.update(name.encode() + b"\0" + hashlib.sha256(data).digest())
    if extras or new_scripts or git("status", "--porcelain", "--untracked-files=no"):
        # A 64-hex snapshot fingerprint is distinct from the repository's SHA-1 commit IDs.
        return snapshot.hexdigest()
    return git("rev-parse", "HEAD").decode().strip()


def prepare_runtime(app: Path, cache: Path, stage: Path, uv: str, env: dict[str, str]) -> None:
    runtime = app / "runtime"
    site = runtime / "Lib/site-packages"
    unpack(PYTHON_URL, PYTHON_SHA, cache, runtime)
    (runtime / "python313._pth").write_text(
        "python313.zip\n.\nLib\nLib\\site-packages\nimport site\n", encoding="ascii"
    )
    requirements = stage.parent / "requirements.txt"
    subprocess.run(
        [
            uv,
            "export",
            "--locked",
            "--no-dev",
            "--no-emit-project",
            "--no-editable",
            "--no-header",
            "--no-annotate",
            "--output-file",
            requirements,
        ],
        cwd=stage,
        env=env,
        stdout=subprocess.DEVNULL,
        check=True,
    )
    subprocess.run(
        [
            uv,
            "pip",
            "install",
            "--require-hashes",
            "--no-deps",
            "--only-binary",
            ":all:",
            "--python",
            runtime / "python.exe",
            "--target",
            site,
            "-r",
            requirements,
        ],
        cwd=stage,
        env=env,
        check=True,
    )
    # Keep original .py, license texts and dist-info. Generated entry points
    # belong to the build machine, so only ship our relocatable launchers.
    for name in ("Scripts", "bin"):
        if (site / name).is_dir():
            shutil.rmtree(site / name)
    for item in site.glob("*.dist-info/direct_url.json"):
        item.unlink()
    subprocess.run(
        [
            runtime / "python.exe",
            "-I",
            "-B",
            "-c",
            "import pyte, winpty, psutil, win32event, win32job, win32security, fastmcp, uvicorn, sqlalchemy",
        ],
        cwd=app,
        env=env,
        check=True,
    )
    check((site / "pyte/screens.py").is_file(), "pyte source missing")
    check(any(site.glob("pyte-*.dist-info/LICENSE")), "pyte license missing")


def compile_launchers(app: Path, stage: Path, compiler: Path) -> None:
    (app / "bin").mkdir()
    icon = stage / "web/public/favicon.ico"
    source = stage / "scripts/windows/Launcher.cs"
    for mode, output in (("winexe", app / "ThreadCells.exe"), ("exe", app / "bin/threadcells.exe")):
        subprocess.run(
            [
                compiler,
                "/nologo",
                "/optimize+",
                "/platform:x64",
                f"/target:{mode}",
                f"/out:{output}",
                f"/win32icon:{icon}",
                "/reference:System.Windows.Forms.dll",
                "/define:DESKTOP" if mode == "winexe" else "/define:CLI",
                source,
            ],
            check=True,
        )
    for name in (
        "threadcells-server",
        "threadcells-mcp-server",
        "cao",
        "cao-server",
        "cao-mcp-server",
    ):
        shutil.copyfile(app / "bin/threadcells.exe", app / f"bin/{name}.exe")


def wizard_banner(stage: Path, compiler: Path) -> Path:
    renderer = stage.parent / "WizardBanner.exe"
    output = stage.parent / "WizardBanner.bmp"
    subprocess.run(
        [
            compiler,
            "/nologo",
            "/reference:System.Drawing.dll",
            f"/out:{renderer}",
            stage / "scripts/windows/WizardBanner.cs",
        ],
        check=True,
    )
    subprocess.run([renderer, stage / "web/public/android-chrome-512x512.png", output], check=True)
    return output


def copy_ui_licenses(web: Path, app: Path) -> None:
    packages = json.loads((web / "package-lock.json").read_bytes())["packages"]
    notices = []
    for name, package in sorted(packages.items()):
        if not name or package.get("dev") and name != "node_modules/@fontsource-variable/manrope":
            continue
        root = (web / name).resolve()
        check(root.is_relative_to(web / "node_modules"), "Unexpected web package path")
        text = (root / "LICENSE").read_text(encoding="utf-8")
        notices.append(f"{name.removeprefix('node_modules/')} {package['version']}\n\n{text}")
    (app / "WEB-LICENSES.txt").write_text("\n\n".join(notices), encoding="utf-8")


def package_installer(
    stage: Path, compiler: Path, app: Path, version: str, output: Path, env: dict[str, str]
) -> None:
    subprocess.run(
        [
            stage.parent / f"nsis-{NSIS}/makensis.exe",
            "/V2",
            "/INPUTCHARSET",
            "UTF8",
            f"/DAPPDIR={app}",
            f"/DOUTFILE={output}",
            f"/DAPPVERSION={version}",
            f"/DAPPICON={stage / 'web/public/favicon.ico'}",
            f"/DWIZARDBANNER={wizard_banner(stage,compiler)}",
            stage / "scripts/windows/setup.nsi",
        ],
        cwd=stage.parent,
        env=env,
        check=True,
    )


def build(out: Path, uv: str, cache: Path, include_untracked: bool) -> None:
    check(sys.platform == "win32" and platform.machine() == "AMD64", "Run on x64 Windows")
    compiler = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    check(compiler.is_file(), "Enable .NET Framework 4.x to compile the Windows launchers")
    check(shutil.which("npm") and shutil.which("git"), "Install Git for Windows and Node.js 24")
    out.mkdir(parents=True, exist_ok=True)
    cache.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="pack-", dir=out) as staging:
        tmp = Path(staging)
        stage, app = tmp / "src", tmp / "app"
        revision = stage_source(stage, include_untracked)
        version = tomllib.loads((stage / "pyproject.toml").read_text("utf-8"))["project"]["version"]
        display = json.loads((stage / "web/package.json").read_bytes())["version"]
        check(
            display.isascii() and display.replace("-", "").replace(".", "").isalnum(),
            "Invalid web version",
        )
        output = out / f"ThreadCells-{display}-windows-x64-preview-setup.exe"
        check(
            not output.exists() and not output.with_suffix(".exe.sha256").exists(),
            f"Refusing to replace {output}. Select another --output directory.",
        )
        print(f"Packaging ThreadCells {version} from {revision}", flush=True)
        env = {
            key: value
            for key, value in os.environ.items()
            if key.upper()
            in {
                "PATH",
                "WINDIR",
                "SYSTEMROOT",
                "COMSPEC",
                "PATHEXT",
                "SYSTEMDRIVE",
                "PROCESSOR_ARCHITECTURE",
                "NUMBER_OF_PROCESSORS",
                "TEMP",
                "TMP",
                "PROGRAMFILES",
                "PROGRAMFILES(X86)",
                "PROGRAMW6432",
            }
        }
        home = tmp / "build-home"
        home.mkdir()
        env.update(
            HOME=str(home),
            USERPROFILE=str(home),
            LOCALAPPDATA=str(home / "Local"),
            APPDATA=str(home / "Roaming"),
            UV_CACHE_DIR=str(cache / "uv"),
            UV_NO_CONFIG="1",
            UV_NO_PROGRESS="1",
            UV_LINK_MODE="copy",
            UV_PYTHON=sys.executable,
            npm_config_cache=str(cache / "npm"),
            npm_config_userconfig=str(home / ".npmrc"),
            THREADCELLS_FETCH_BUILD_DEPS="1",
            THREADCELLS_SOURCE_REVISION=revision,
            PYTHONUTF8="1",
            PYTHONNOUSERSITE="1",
            CAO_HOME_DIR=str(home / "state"),
        )
        unpack(NSIS_URL, NSIS_SHA, cache, tmp)
        nsis = tmp / f"nsis-{NSIS}"
        prepare_runtime(app, cache, stage, uv, env)
        compile_launchers(app, stage, compiler)
        wheels = tmp / "wheel"
        subprocess.run(
            [uv, "build", "--wheel", "--out-dir", wheels], cwd=stage, env=env, check=True
        )
        (wheel,) = wheels.glob("threadcells-*.whl")
        site = app / "runtime/Lib/site-packages"
        with zipfile.ZipFile(wheel) as package:
            package.extractall(site)
        ui = site / "cli_agent_orchestrator/web_ui"
        docs = json.loads((ui / "docs-bundle.json").read_bytes())
        check(
            (ui / "index.html").is_file() and docs["commit"] == revision, "Missing or stale web UI"
        )
        check(
            (site / "cli_agent_orchestrator/windows_desktop.py").is_file(), "Desktop module missing"
        )
        for name in ("LICENSE", "NOTICE"):
            shutil.copyfile(stage / name, app / name)
        shutil.copyfile(nsis / "COPYING", app / "NSIS-LICENSE.txt")
        copy_ui_licenses(stage / "web", app)
        packages = {
            dist.metadata["Name"]: dist.version for dist in metadata.distributions(path=[str(site)])
        }
        (app / "distribution.json").write_text(
            json.dumps(
                {
                    "version": version,
                    "displayVersion": display,
                    "revision": revision,
                    "python": PYTHON,
                    "dependencies": packages,
                    "sourceKind": "snapshot-sha256" if len(revision) == 64 else "git-commit",
                },
                sort_keys=True,
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
        package_installer(stage, compiler, app, display, tmp / output.name, env)
        (tmp / output.name).rename(output)
        checksum = f"{digest(output)}  {output.name}\n"
        output.with_suffix(".exe.sha256").write_text(checksum, encoding="ascii", newline="\n")
        print(f"Verified {len(packages)} packages. Installer: {output}\n{checksum}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "work/windows")
    parser.add_argument("--cache", type=Path, default=ROOT / "work/windows/cache")
    parser.add_argument(
        "--include-untracked",
        action="store_true",
        help="Include reviewed local source files in a preview build.",
    )
    parser.add_argument("--uv", default=shutil.which("uv") or str(ROOT / ".venv/Scripts/uv.exe"))
    args = parser.parse_args()
    build(
        args.output.resolve(),
        shutil.which(args.uv) or str(Path(args.uv).resolve()),
        args.cache.resolve(),
        args.include_untracked,
    )

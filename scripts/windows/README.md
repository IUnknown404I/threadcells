# ThreadCells desktop preview for Windows x64

## Install and run

Use a current 64-bit Windows installation with ConPTY, .NET Framework 4.8 and [Git for Windows](https://gitforwindows.org/) on PATH. The installer carries the Python interpreter, server, native terminal host, CLI, MCP server, web application and documentation. Installation and startup do not require WSL, Python, Node.js or an administrator account. Connect an existing CLI or install one from [Settings > Providers](../../docs/PROVIDERS.md). Installing Codex or DeepSeek Harness from the console requires Node.js and npm. The built-in DeepSeek API client only needs a key. Provider charges and network use still apply.

Download **ThreadCells-1.1.0-beta-windows-x64-preview-setup.exe** and the matching **.exe.sha256** from the same version in [GitHub Releases](https://github.com/IUnknown404I/threadcells/releases). The Windows installer has its own checksum. The Linux archive and its checksums are separate downloads.

The preview installer is unsigned. Check that you trust the source, then open PowerShell in the download folder and verify the file before running it. A matching checksum detects a damaged or mismatched download. It does not establish who supplied both files.

```powershell
$setup = 'ThreadCells-1.1.0-beta-windows-x64-preview-setup.exe'
$expected = (Get-Content -Raw -LiteralPath "$setup.sha256" -ErrorAction Stop).Split(' ')[0]
$actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $setup -ErrorAction Stop).Hash
if ($expected -notmatch '^[0-9a-f]{64}$' -or $actual -ne $expected) { throw 'Installer checksum mismatch' }
Write-Output 'Installer checksum verified'
```

1. Run the verified installer as your normal Windows user and select the installer language.
2. Choose a private, empty folder on a local drive or accept `%LOCALAPPDATA%\Programs\ThreadCells`. Keep projects outside the `app` subfolder. Updates replace that subfolder.
3. Open **ThreadCells** from Start or the desktop. It starts the server at [127.0.0.1:9889](http://127.0.0.1:9889/) and opens the browser. Opening it again reuses the server. Closing a tab leaves active terminals running.
4. Select **Stop ThreadCells** in Start to end the server and its terminals. Finish any work first. Keep the server on loopback, since a local client can control the terminals.

The installer writes shortcuts and an uninstall entry for this user only. User state, including the database and logs, lives in `%LOCALAPPDATA%\ThreadCells\State`. Check `logs\desktop.log` there if startup fails. Back up this folder with ThreadCells stopped before updating. Rerun the installer in the same folder to update, or use **Settings → Apps → Installed apps → ThreadCells → Uninstall**. Updating and uninstalling stop a running desktop instance and retain its state.

The language list starts with **English**, selected on first use regardless of the Windows language. It also offers Русский, Deutsch, Español, Português (Brasil), 日本語 and 简体中文. Each installation saves its own choice in `install.ini`. Updates offer the saved language and let you change it. The uninstaller uses the most recent choice. Silent installations and updates skip the language dialog and use the saved language, or English if no preference exists. The browser interface has a separate language setting.

To choose a different local port, stop ThreadCells first, then run the launcher from PowerShell. For a custom installation adjust the first line.

```powershell
$app = Join-Path $env:LOCALAPPDATA 'Programs\ThreadCells\app'
& "$app\ThreadCells.exe" --port 9890
& "$app\bin\threadcells.exe" --help
```

The launcher also accepts `--no-browser`, `--stop` and `--quiet` (suppress error dialogs). The installed CLI and MCP executables sit under `app\bin`. The installer leaves the system and user PATH unchanged.

### Optional operator authorization

The installer does not create an operator secret. Everyday use does not require one. An administrator can provision the [operator verifier](../../docs/OPERATOR_AUTHORIZATION.md) JSON separately under `%ProgramFiles%\ThreadCells\operator-verifier.json` or another protected local folder. Set `THREADCELLS_OPERATOR_VERIFIER_FILE` to the full expanded drive-letter path and restart as your normal user. The file and every directory in the chain must belong to SYSTEM, Administrators or TrustedInstaller. Ordinary users may read the verifier but must have no rights to modify or delete it or the containing directories. Do not use symlinks, junctions or a hard-linked verifier.

## Build from a reviewed checkout

Use 64-bit Windows with Git, Python 3.13, uv, Node.js 24 and the .NET Framework 4.x C# compiler. Run from the repository root. Network access is needed on the first build. Use a fresh output path for each build.

```powershell
python -X utf8 -I -B scripts/windows/build.py --output work/windows/preview
Get-FileHash -Algorithm SHA256 work/windows/preview/*.exe
```

The builder verifies pinned downloads of the [CPython embeddable package](https://www.python.org/downloads/release/python-31317/) and [NSIS](https://nsis.sourceforge.io/Download), installs hashed wheels from `uv.lock`, then builds a fresh application wheel, web UI and docs in an isolated staging directory. To override the cache or uv executable use `--cache` or `--uv`. Only pass `--include-untracked` for a local preview after reviewing untracked Python and web sources under `src/cli_agent_orchestrator` and `web/src`. A changed checkout records a source snapshot digest in place of a Git revision.

The output contains an EXE and its `.exe.sha256` file. The installed `app\distribution.json` lists component versions. License notices for [NSIS](https://nsis.sourceforge.io/License), Python and ThreadCells ship in `app` and `app\runtime`. The original pyte Python sources and LGPL license remain available in `app\runtime\Lib\site-packages\pyte` and the adjacent `pyte-*.dist-info` directory.

## Run an isolated installation check

Check the seven wizard languages without building or running ThreadCells. This Windows-only test packages a small stand-in, drives the installer on a private desktop, and verifies the initial language, translated screens and errors, updates, language changes and removal. It uses the builder’s verified NSIS download. Add `--screenshots work/windows/wizard-review` for a new folder of local test captures. Directory screens can contain local paths.

```powershell
python -X utf8 -I -B test/windows/wizard_smoke.py
```

The Windows CI job adds `--allow-headless`. If Windows denies access to a private desktop, the job reports a warning and checks silent installation, preservation of all seven language settings across updates and silent removal. A failure during the interactive test still fails the job.

To refresh [the public installer screenshot](../../docs/assets/windows-installer.png), run the following command from a checkout of the version you want to show.

```powershell
python -X utf8 -I -B test/windows/wizard_smoke.py --capture-directory
```

This mode compiles just the wizard with the display version from `web/package.json`. It enters the example path `C:\Apps\ThreadCells` on a private desktop and closes the wizard before installation. The capture omits the stand-in’s disk size and the computer’s free space. It checks that the user’s installation registration is unchanged. It requires a working private desktop and cannot run with the other capture or headless options.

Run the mixed-team check on Windows or Linux with Node.js and npm available.

```bash
uv run --locked python test/e2e/mixed_providers.py --install
```

This downloads pinned packages into a temporary profile and uses local HTTP fixtures for model responses. It exercises a DeepSeek API supervisor handing a review to the real Harness SDK, the returned result, agent shutdown and history after restart.

Then check the complete installer with its embedded runtime.

```powershell
python -X utf8 -I -B test/windows/install_smoke.py work/windows/preview/ThreadCells-1.1.0-beta-windows-x64-preview-setup.exe
```

The check uses the installer's silent `/S /PORTABLE /D=<absolute folder>` mode inside a temporary directory. NSIS requires the unquoted `/D=` option last, including any spaces in the path. This mode skips shortcuts and registration and uses a separate `ThreadCellsData` folder next to `app`. The test checks the checksum, directory ownership, an occupied port, the embedded interpreter, MCP over standard input and output, a local ConPTY process tree, HTTP health, UI, docs, duplicate launch, update, stop and uninstall. It runs a synthetic local command without using credentials or a paid provider.

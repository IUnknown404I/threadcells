# ThreadCells desktop preview for Windows x64

## Install the published v1.2.1-beta preview

Use a current 64-bit Windows installation with ConPTY, .NET Framework 4.8 and [Git for Windows](https://gitforwindows.org/) on PATH. The installer carries the Python interpreter, server, native terminal host, CLI, MCP server, web application and documentation. Installation and startup do not require WSL, Python, Node.js or an administrator account. Connect an existing CLI or install one from [Settings > Providers](../../docs/PROVIDERS.md). Installing Codex or DeepSeek Harness from the console requires Node.js and npm. The built-in DeepSeek API client only needs a key. Provider charges and network use still apply.

Download **ThreadCells-1.2.1-beta-windows-x64-preview-setup.exe** and the matching **.exe.sha256** from the same version in [GitHub Releases](https://github.com/IUnknown404I/threadcells/releases). The Windows installer has its own checksum. The Linux archive and its checksums are separate downloads.

The preview installer is unsigned. Check that you trust the source, then open PowerShell in the download folder and verify the file before running it. A matching checksum detects a damaged or mismatched download. It does not establish who supplied both files.

```powershell
$setup = 'ThreadCells-1.2.1-beta-windows-x64-preview-setup.exe'
$expected = (Get-Content -Raw -LiteralPath "$setup.sha256" -ErrorAction Stop).Split(' ')[0]
$actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $setup -ErrorAction Stop).Hash
if ($expected -notmatch '^[0-9a-f]{64}$' -or $actual -ne $expected) { throw 'Installer checksum mismatch' }
Write-Output 'Installer checksum verified'
```

1. Run the verified installer as your normal Windows user and select the installer language.
2. Choose a private, empty folder on a local drive or accept `%LOCALAPPDATA%\Programs\ThreadCells`. Keep projects outside the `app` subfolder. Updates replace that subfolder.
3. Open ThreadCells from Start. Launch it again to return to the same workspace. Windows uses WebView2 and a native terminal.
4. Minimize to the tray to keep tasks running. From the tray menu you can restart the server or quit the app.

## Use the desktop window

The installer built from this checkout opens the workspace in a Windows window using [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Windows 11 normally includes the Evergreen Runtime. If the local server is running but the workspace fails to open, choose **Open in browser** or repair WebView2.

- Start ThreadCells from the desktop or Start. The window shows startup progress. Opening ThreadCells again brings the same window forward.
- Connect a provider in **Settings → Providers**. The default `supervisor` delegates work. To edit or review files directly, choose `developer` or `reviewer` from the [six built-in profiles](../../docs/PROFILES.md). Starting an agent does not require an operator password.
- Close the window and choose **Keep running in tray** to continue working in the background. Click the tray icon to restore the window. **Quit ThreadCells** ends the server and terminals. You can remember the close action and change it later.
- Use the gear button or right-click the tray icon to start, stop or restart the server. The window stays available after stopping the server. Finish active tasks before stopping, restarting or quitting.
- In desktop settings, choose a window language, close action, notifications and startup options. Starting at Windows sign-in is optional for regular installations. You can also check for updates and open the data folder or logs.
- Upgrading the browser preview removes its **Stop ThreadCells** shortcut. To quit the desktop build, right-click the tray icon and choose **Quit ThreadCells**.

## Data, updates and command-line options

The installer writes shortcuts and an uninstall entry for this user only. User state, including the database and logs, lives in `%LOCALAPPDATA%\ThreadCells\State`. Check `logs\desktop.log` there if startup fails. Back up this folder with ThreadCells stopped before updating. Rerun the installer in the same folder to update, or use **Settings → Apps → Installed apps → ThreadCells → Uninstall**. Run **Uninstall.exe** in the installation folder. By default it keeps your data. Select and confirm deletion to erase local history, settings and managed worktrees, including unsaved changes. External projects and separate backups remain. Silent uninstall (/S) always keeps state.

The language list starts with **English**, selected on first use regardless of the Windows language. It also offers Русский, Deutsch, Español, Português (Brasil), 日本語 and 简体中文. Each installation saves its own choice in `install.ini`. Updates offer the saved language and let you change it. The uninstaller uses the most recent choice. Silent installations and updates skip the language dialog and use the saved language, or English if no preference exists. The desktop window initially uses the installation language. The workspace has a separate language setting with English and Russian options.

To choose a different local port, stop ThreadCells first, then run the launcher from PowerShell. For a custom installation adjust the first line.

```powershell
$app = Join-Path $env:LOCALAPPDATA 'Programs\ThreadCells\app'
& "$app\ThreadCells.exe" --port 9890
& "$app\bin\threadcells.exe" --help
```

Use `--no-browser` to start or reuse the server without opening a window. Run `ThreadCells.exe --stop --quiet` to close the window and stop the server without error dialogs. These options are suitable for scripts and portable installations. The installed CLI and MCP executables sit under `app\bin`. The installer leaves the system and user PATH unchanged.

### Maintenance

Open Settings → Maintenance to compare space on the drive with the size of ThreadCells data. A partial scan is marked. Review the plan before starting cleanup. Changes to eligible files invalidate the preview.

On Windows, the default rules keep closed application logs and eligible child worktrees for seven days and temporary desktop files for one day. Terminal output, session workspaces, databases and modified or unconfirmed work stay protected. Clear the WebView2 disk cache separately in the desktop window settings. Worktree cleanup requires a separate opt-in. Close external editors and builds before enabling it.

Automatic cleanup is off by default. When enabled, the server checks every minute and runs overdue maintenance on the next check. The default interval is six hours. Confirm changes and manual cleanup in the Windows dialog or use operator authorization if configured. Check history for skipped items.

### Optional operator authorization

The installer does not create an operator secret. Everyday use does not require one. An administrator can provision the [operator verifier](../../docs/OPERATOR_AUTHORIZATION.md) JSON separately under `%ProgramFiles%\ThreadCells\operator-verifier.json` or another protected local folder. Set `THREADCELLS_OPERATOR_VERIFIER_FILE` to the full expanded drive-letter path and restart as your normal user. The file and every directory in the chain must belong to SYSTEM, Administrators or TrustedInstaller. Ordinary users may read the verifier but must have no rights to modify or delete it or the containing directories. Do not use symlinks, junctions or a hard-linked verifier.

## Build from a reviewed checkout

Use 64-bit Windows with Git, Python 3.13, uv, Node.js 24 and the .NET Framework 4.8 C# compiler. Run from the repository root. Network access is needed on the first build. Use a fresh output path for each build.

```powershell
python -X utf8 -I -B scripts/windows/build.py --output work/windows/preview
Get-FileHash -Algorithm SHA256 work/windows/preview/*.exe
```

The builder verifies pinned downloads of the [CPython embeddable package](https://www.python.org/downloads/release/python-31317/), [NSIS](https://nsis.sourceforge.io/Download) and the [WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2/), installs hashed wheels from `uv.lock`, then builds a fresh application wheel, web UI and docs in an isolated staging directory. To override the cache or uv executable use `--cache` or `--uv`. Only pass `--include-untracked` for a local preview after reviewing untracked files under `scripts/windows`, `src/cli_agent_orchestrator` and `web/src`. A changed checkout records a source snapshot digest in place of a Git revision.

The output contains an EXE and its `.exe.sha256` file. The installed `app\distribution.json` lists component versions. The desktop package includes the WinForms and Core assemblies, the x64 loader and SDK notices. It uses the shared Evergreen Runtime. License notices for [NSIS](https://nsis.sourceforge.io/License), Python and ThreadCells ship in `app` and `app\runtime`. The original pyte Python sources and LGPL license remain available in `app\runtime\Lib\site-packages\pyte` and the adjacent `pyte-*.dist-info` directory.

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
python -X utf8 -I -B test/windows/install_smoke.py work/windows/preview/ThreadCells-1.2.1-beta-windows-x64-preview-setup.exe
```

Add `--desktop` on an interactive Windows desktop with WebView2 and the project's Python environment. This also checks that the toolbar sits above the workspace, a second launch reuses the window, and restoring from the tray preserves the server process.

The check uses the installer's silent `/S /PORTABLE /D=<absolute folder>` mode inside a temporary directory. NSIS requires the unquoted `/D=` option last, including any spaces in the path. This mode skips shortcuts and registration and uses a separate `ThreadCellsData` folder next to `app`. The test checks the checksum, directory ownership, an occupied port, the embedded interpreter, MCP over standard input and output, a local ConPTY process tree, HTTP health, UI, docs, duplicate launch, update, stop and uninstall. It runs a synthetic local command without using credentials or a paid provider.

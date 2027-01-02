# Installation

This guide explains the supported local installation path and the reason ThreadCells installs from a verified candidate. If you want only the commands, use [Quick setup](../QUICK_SETUP.md).

## Windows x64 preview

**[Download for Windows 11 x64](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe.sha256)

Unsigned preview. Verify the checksum before running the installer. Install Git for Windows. Download the installer and its checksum into the same folder.

Open PowerShell in that folder and run the check below. Stop on any error. A match verifies the downloaded bytes against the release checksum. It does not verify the publisher’s identity. Follow your device’s security policy.

```powershell
& {
  $file = "ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe"
  $expected = ((Get-Content -LiteralPath "$file.sha256" -Raw -ErrorAction Stop).Trim() -split '\s+')[0]
  $actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256 -ErrorAction Stop).Hash
  if ($expected -notmatch '^[a-f0-9]{64}$' -or $actual -ne $expected) { throw "SHA-256 mismatch" }
  "SHA-256 OK"
}
```

![ThreadCells setup on Windows](assets/windows-installer.png)

1. After verification, open the installer as your Windows user. Select a language and an empty folder on a local drive. Launch ThreadCells from Start. Python and ConPTY are included. You can open the console without WSL, Docker or Node.js.
2. Open **Settings → General → Projects**. Register a trusted repository with its full local path, for example `D:\Projects\Storefront`.
3. In **Settings → Providers**, [connect](PROVIDERS.md) Codex, Claude Code, DeepSeek Harness or DeepSeek API. Installing Codex or Harness from this screen requires Node.js and npm. The direct API needs a DeepSeek key and runs without a CLI.
4. To delegate tasks, create a session with a supervisor. Under **Providers for delegated tasks**, keep the same provider and model or choose different ones for development and review.
5. Start an agent and open **History** to see tasks and results.

ThreadCells opens its own window using Microsoft Edge WebView2 Runtime. Launching again brings the same window forward. When closing it, choose **Keep running in tray** to leave agents working or **Quit ThreadCells** to stop the server and terminals. You can remember that choice.

Open the gear menu or right-click the tray icon to start, stop or restart the server. You can also open the console in your browser. In desktop settings, adjust the close action, language, notifications and startup options. If the workspace fails to load, check WebView2 Runtime and open the logs from settings.

### Windows data and updates

- The launcher starts a background process for your account. The program files go in your chosen folder. Normal installation keeps SQLite, history, logs and managed worktrees in `%LOCALAPPDATA%\ThreadCells\State`. Your original repositories stay where they are.
- Settings → About shows your version and links to GitHub when an update is available. You choose when to install it. Finish tasks, quit ThreadCells from the tray and back up your state and projects. Check the installer checksum and install in the same folder. Check History and provider connections after restarting.
- Run **Uninstall.exe** in the installation folder. By default it keeps your data. Select and confirm deletion to erase local history, settings and managed worktrees, including unsaved changes. External projects and separate backups remain. Silent uninstall (`/S`) always keeps data.
- With `/PORTABLE`, data stays in `ThreadCellsData` beside `app`. No shortcuts are created. Launch `app\ThreadCells.exe` and stop with `app\ThreadCells.exe --stop`. Worktree paths remain absolute.
- Private API and MCP traffic stays on loopback. Check your provider in PowerShell under the same VPN or proxy policy. A successful local connection does not establish which route a provider uses.
- Browser reconnection preserves live terminals while the background process runs. Stopping it ends the native terminal jobs. History remains searchable after restart. Native Windows does not run the privileged Linux cleanup helper.
- This preview uses local drive paths. Linux-only tools and provider integrations may need a Linux host. Test a non-critical repository first. Do not use a public listener.

## Linux workstation or server

Use Ubuntu or Debian with a regular account and a local Git checkout. macOS can connect to a remote host through a browser.

## Prerequisites

Install or verify:

- Python 3.11 or newer and `venv` support;
- Git;
- tmux;
- [Node.js 24 with npm](https://nodejs.org/en/download) and [uv](https://docs.astral.sh/uv/getting-started/installation/) with `uv venv --relocatable`.
- common POSIX utilities used by the release and service scripts;
- Connect at least one provider before launching an agent. The built-in DeepSeek API client needs a key and runs without a provider CLI.

Check the important commands:

```bash
python3 --version
git --version
tmux -V
uv --version
node --version
npm --version
```

ThreadCells can register adapters whose CLIs are absent. That is not an install failure; only providers you intend to launch must be ready. See [Providers](PROVIDERS.md).

## Where state lives

By default, operational state lives under:

```text
~/.aws/cli-agent-orchestrator/
```

The historic directory name is retained for compatibility. It can contain the SQLite database, logs, managed worktrees, agent context, attachments, provider artifacts, and other runtime state. Set `CAO_HOME_DIR` before first start to choose a different absolute location.

The installed application and its runtime state are different:

- the **candidate/install** contains versioned code and static Web assets;
- the **state root** contains the database, mutable operator data, and optional restrictive ThreadCells-owned secret files such as the Telegram bot token;
- provider CLIs may keep their own credentials and rollout history elsewhere.

Back up mutable state before replacing an installation. Never commit runtime state or provider credentials.

## Why a local candidate?

A candidate is a release-shaped directory built from one exact source revision. Its manifest and checksums let you verify what will run before touching an installation. Staging and promotion can then preserve the old candidate as rollback.

This discipline is more deliberate than running directly from a changing checkout, but it prevents the Web UI, Python code, docs, and build identity from silently coming from different revisions.

## Install the Linux archive

[Linux archive](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-1.2.3b0-local.tar.gz) · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-1.2.3b0-local.tar.gz.sha256)

Download both files into an empty folder. Open Bash there and run the checks below. Stop on any error. If verification succeeds, skip the build step and continue with the installation preview in the same shell.

```bash
candidate="$PWD/threadcells-1.2.3b0-local" &&
sha256sum -c threadcells-1.2.3b0-local.tar.gz.sha256 &&
tar -xzf threadcells-1.2.3b0-local.tar.gz &&
python3 "$candidate/scripts/verify_local_candidate.py" --candidate "$candidate"
```

## Build the candidate

Run these commands in a clean checkout. `--fetch` allows npm and uv to download build dependencies. Omit it when both caches are ready for an offline build. Installation can still download locked Python runtime packages.

```bash
output="$PWD/threadcells-candidate/$(git rev-parse HEAD)"
python3 scripts/build_local_candidate.py --fetch --output "$output"
candidate=$(find "$output" -maxdepth 1 -type d -name 'threadcells-*-local' -print -quit)
python3 scripts/verify_local_candidate.py --candidate "$candidate"
```

Expected result: the verifier accepts the manifest, checksums, packaged documentation, and application files. Do not install a candidate that fails verification.

## Preview and install

Choose an absolute prefix that the runtime account can execute. The repository-local prefix below is convenient for evaluation:

```bash
"$candidate/scripts/install-threadcells.sh" --source "$candidate" --prefix "$PWD/.threadcells" --dry-run
"$candidate/scripts/install-threadcells.sh" --source "$candidate" --prefix "$PWD/.threadcells"
```

The dry run is intentionally first. Review its source and target, then run the real installation.

## Verify the installed CLI

```bash
"$PWD/.threadcells/venv/bin/threadcells" info
"$PWD/.threadcells/venv/bin/threadcells" doctor
```

`doctor` checks local tools and also reports a missing Codex CLI. You can still browse the console. Run `providers list` after the server starts.

## Start locally

```bash
export PATH="$PWD/.threadcells/venv/bin:$PATH"
export THREADCELLS_MCP_SERVER_COMMAND="$PWD/.threadcells/venv/bin/threadcells-mcp-server"
threadcells-server --host 127.0.0.1 --port 9889
```

In another shell:

```bash
curl -fsS http://127.0.0.1:9889/health
"$PWD/.threadcells/venv/bin/threadcells" providers list
```

Open `http://127.0.0.1:9889`. Check Settings → About and confirm its version and revision match the candidate you verified.

For a manual install, keep the foreground process running. [Deployment](DEPLOYMENT.md) covers promotion on an already provisioned host. Quick setup does not install system services.

## Initial failures

- **`python3 -m venv` fails:** install the distribution's Python venv package.
- **`tmux` is missing:** install it before launching agents; terminal persistence depends on it.
- **Web assets fail to build:** use the supported Node/npm baseline, install locked dependencies, and rebuild the candidate.
- **Provider says CLI not installed:** install that provider's canonical command for the runtime user, or choose an already-ready provider.
- **Provider is installed but not authenticated:** complete the provider's own login flow as the runtime user, then repeat preflight.
- **Port 9889 is busy:** stop the conflicting local process or choose another loopback port and use it consistently.
- **Browser on another machine cannot connect:** this is expected for a loopback listener. Use [Remote access](REMOTE_ACCESS.md).

## Removal boundaries

Removing an install prefix does not safely remove operational state, provider credentials, Git repositories, worktrees, backups, or service definitions. Stop ThreadCells, make a verified backup, and identify each of those categories separately. Use Housekeeping for eligible runtime artifacts; do not recursively delete the state root as an uninstall shortcut.

Next, follow [Your first project and agent](FIRST_AGENT.md).

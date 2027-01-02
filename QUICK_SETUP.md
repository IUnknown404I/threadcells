# ThreadCells Quick Setup

[Release notes](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.3-beta) · First task · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-en.pdf) · [PDF Russian](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-ru.pdf)

## Windows x64 preview

**[Download for Windows 11 x64](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/ThreadCells-1.2.3-beta-windows-x64-preview-setup.exe.sha256)

Unsigned preview. Verify the checksum before running the installer. Install Git for Windows. Download the installer and its checksum into the same folder.

Compare the SHA-256 from `Get-FileHash` with the first value in the `.sha256` file. Stop if they differ.

1. After verification, open the installer as your Windows user. Select a language and an empty folder on a local drive. Launch ThreadCells from Start. Python and ConPTY are included. You can open the console without WSL, Docker or Node.js.
2. Open **Settings → General → Projects**. Register a trusted repository with its full local path, for example `D:\Projects\Storefront`.
3. In **Settings → Providers**, [connect](docs/PROVIDERS.md) Codex, Claude Code, DeepSeek Harness or DeepSeek API. Installing Codex or Harness from this screen requires Node.js and npm. The direct API needs a DeepSeek key and runs without a CLI.
4. To delegate tasks, create a session with a supervisor. Under **Providers for delegated tasks**, keep the same provider and model or choose different ones for development and review.
5. Start an agent and open **History** to see tasks and results.

ThreadCells opens its own window using Microsoft Edge WebView2 Runtime. Launching again brings the same window forward. When closing it, choose **Keep running in tray** to leave agents working or **Quit ThreadCells** to stop the server and terminals. You can remember that choice.

Before stopping, restarting or quitting from the window, check the agent and terminal counts in the confirmation dialog. Cancel to let work finish. Saved history remains available. Interrupted agents may need recovery and unsaved work can be lost. Restarting the server does not replay interrupted tasks.

See [Installation](docs/INSTALLATION.md) for data locations and limits.

## Linux workstation or server

Use a regular account on a trusted Ubuntu or Debian computer. Install Python 3.11+, Git, tmux, [uv](https://docs.astral.sh/uv/getting-started/installation/) and [Node.js 24 with npm](https://nodejs.org/en/download). You can explore the console before signing in to a provider.

## Clone and start

```bash
git clone --branch v1.2.3-beta https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

The check reports missing tools and a busy port without installing anything. The last command downloads dependencies, builds the UI and Python package from the current commit, verifies the files and installs them in `.threadcells`. It runs the server in the foreground. No system service or firewall rule changes.

Stop any other ThreadCells server using the same data directory first. Use `--install-only` to stop after installation or `--port 19889` to use another local port. For a manual build and troubleshooting, see [Installation](docs/INSTALLATION.md).

## Open the console

On the server, visit `http://127.0.0.1:9889`. From a laptop, replace `user@server` with your SSH destination and keep this tunnel open while you use that same address in the browser.

```bash
ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:9889:127.0.0.1:9889 user@server
```

Check the server from a second shell. The health endpoint should return HTTP 200.

```bash
curl -fsS http://127.0.0.1:9889/health
```

The console has no general login screen. Keep it on loopback. See [Remote access](docs/REMOTE_ACCESS.md) for other access options.

## Run an agent and resume work

Manage folders under Settings → Projects. Settings take effect without a separate password. Confirm sensitive actions in the Windows dialog when prompted.

In **Settings → Providers**, [connect](docs/PROVIDERS.md) a CLI such as Codex or Claude Code, or choose Model API for a cloud model or local server. For a mixed team, choose a provider for each role. In [Your first project and agent](docs/FIRST_AGENT.md), you will edit a sample README and send the diff to a second agent for review. The [starter example](examples/threadcells-starter/README.md) shows how a supervisor can delegate work instead.

Stop the server with `Ctrl-C`. Run `python3 scripts/quickstart.py` again to reuse the installed commit. Check Agents for terminals still running in tmux. The database and history live outside the checkout by default. Back them up before [upgrading](docs/UPGRADING.md).

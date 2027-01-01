# ThreadCells v1.2.2-beta

Start with one agent or coordinate a team on a Windows PC, Linux workstation or Linux server. The empty workspace now links directly to providers, profiles, projects and your first session.

**One-page guide** · [English PDF](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-en.pdf) · [Russian PDF](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-ru.pdf)

## What changed

- Choose a model at launch and adjust reasoning where supported. Codex reads the local model list. Other tools offer aliases, configured models or manual IDs. Availability depends on the account.
- Connect hosted APIs and local models through a compatible endpoint. Keep credentials on the computer running ThreadCells.
- Create profiles in a form, save provider preferences and select the new UX/UI designer role. Existing sessions retain their original instructions.
- Find Projects in its own Settings tab. Set disk warnings by percentage or by free space.
- Open the application folder, data folder or logs from Windows settings. Dismiss the server menu by clicking it again or clicking in the workspace.

**Before upgrading** · Settings no longer require a separate operator password. Keep the console private. On a server, use a local binding and an SSH tunnel.

## Windows 11 x64 preview

**[Download the Windows installer](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/ThreadCells-1.2.2-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/ThreadCells-1.2.2-beta-windows-x64-preview-setup.exe.sha256) · [Installation guide](https://github.com/IUnknown404I/threadcells/blob/v1.2.2-beta/docs/INSTALLATION.md)

Install Git for Windows and Microsoft Edge WebView2 Runtime. The installer is unsigned. Download both files and match the SHA-256 with `Get-FileHash` before running the EXE. Choose a language and installation folder, then open ThreadCells from Start. The installer includes Python and the native ConPTY terminal. You can start the console without WSL, Docker or administrator rights.

![Choose where to install ThreadCells](https://raw.githubusercontent.com/IUnknown404I/threadcells/v1.2.2-beta/docs/assets/windows-installer.png)

## Linux workstation or server

**[Download the Linux archive](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-1.2.2b0-local.tar.gz)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-1.2.2b0-local.tar.gz.sha256) · [Quick Setup](https://github.com/IUnknown404I/threadcells/blob/v1.2.2-beta/QUICK_SETUP.md)

On Ubuntu or Debian with Git, Python 3.11+, uv, Node.js 24, npm and tmux, you can also start from source as a regular user.

```bash
git clone --branch v1.2.2-beta --depth 1 https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

Open `http://127.0.0.1:9889` locally. Use the SSH tunnel in Quick Setup for a remote host. Keep the console on loopback.

## Connect your team

Open **Settings → Providers**. Reuse an installed CLI or install one for the current user. Codex and Claude Code use their own account sign-in. Installing Codex or Harness from this page requires Node.js and npm. DeepSeek Harness is a preview. It shares one API key with the built-in DeepSeek API client. Both use workspace tools without shell access. Model accounts, credits and API keys are separate from the installer.

Create a session with the `supervisor` profile and expand **Providers for delegated tasks**. For example, let Codex coordinate, DeepSeek API edit the workspace and Claude Code review the changes. New workers start on assignment. See [Providers](https://github.com/IUnknown404I/threadcells/blob/v1.2.2-beta/docs/PROVIDERS.md) for limits, model selection and key storage.

## Upgrades and automation

Finish work and back up your state and projects first. On Windows, quit from the tray (use the Stop shortcut for v1.1) and install in the original folder. For Linux follow [Upgrading](https://github.com/IUnknown404I/threadcells/blob/v1.2.2-beta/docs/UPGRADING.md).

[downloads.json](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/downloads.json) lists versioned URLs for tools and AI agents. From this tagged checkout run `python scripts/download_release.py windows --output downloads` or substitute `linux`. The command checks SHA-256 and leaves installation to the user.

The Linux bundle includes its wheel, candidate manifest and CycloneDX SBOM. `BUNDLE-SHA256SUMS` covers the Linux bundle files. The Windows EXE has its own checksum. The OCI package distributes the Linux bundle and cannot be run as a container.

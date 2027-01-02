**English** · [Русский](docs/ru/README.md) · [简体中文](docs/zh-CN/README.md) · [Español](docs/es/README.md) · [Português (Brasil)](docs/pt-BR/README.md) · [Deutsch](docs/de/README.md) · [日本語](docs/ja/README.md)

# ThreadCells

![ThreadCells](docs/assets/threadcells-logo-horizontal.png)

**Run coding agents as a system, not a pile of terminals**

Run coding agents on your Windows PC, Linux workstation or Linux server. Keep the terminal, assignments and review results together for each project. When an agent needs a decision, open its session to read the question and reply.

**[Website](https://iunknown404i.github.io/threadcells/)** ·
**[Documentation](https://iunknown404i.github.io/threadcells/docs/)** ·
**[GitHub](https://github.com/IUnknown404I/threadcells)** ·
**[Quick Setup](QUICK_SETUP.md)**

**v1.2.2-beta** · **[Download for Windows 11 x64](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/ThreadCells-1.2.2-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/ThreadCells-1.2.2-beta-windows-x64-preview-setup.exe.sha256) · [Linux archive](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-1.2.2b0-local.tar.gz) · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-1.2.2b0-local.tar.gz.sha256)

[Release notes](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.2-beta) · First task · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-en.pdf) · [PDF Russian](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-ru.pdf)

Unsigned preview. Verify the checksum before running the installer. For setup agents and scripts · [downloads.json](downloads.json)

![Sessions and work needing a decision](launch-media/output/screenshots/threadcells-home.png)

The videos use the actual console with sample data. [Forward a review from History](launch-media/output/demo/threadcells-demo.mp4) · [Message an agent from your phone](launch-media/output/demo/threadcells-inbox.mp4)

## Start the console

**[ThreadCells setup on Windows](docs/INSTALLATION.md)**

Install Git for Windows. Download the installer and its checksum into the same folder. Compare the SHA-256 from `Get-FileHash` with the first value in the `.sha256` file. Stop if they differ.

After verification, open the installer as your Windows user. Select a language and an empty folder on a local drive. Launch ThreadCells from Start. Python and ConPTY are included. You can open the console without WSL, Docker or Node.js.

![ThreadCells setup on Windows](docs/assets/windows-installer.png)

Open ThreadCells from Start. Launch it again to return to the same workspace. Windows uses WebView2 and a native terminal. Minimize to the tray to keep tasks running. From the tray menu you can restart the server or quit the app. Settings → About shows your version and links to GitHub when an update is available. You choose when to install it.

From the repository root, an agent can run `python scripts/download_release.py windows` or `python3 scripts/download_release.py linux`. The script checks SHA-256, saves the file and prints its path as JSON. It never starts the installer.

**Settings → [Providers](docs/PROVIDERS.md)**. Use an eligible subscription through the provider’s official CLI sign-in. For a connection without a CLI, select Model API. Choose a cloud service, enter the exact model ID and an API key billed separately, or use Ollama, LM Studio or a local Chat Completions server with tool support. Enter its base URL, for example `http://127.0.0.1:11434/v1`. The check sends a short tool request without project files. Select the saved model per role at launch.

To delegate tasks, create a session with a supervisor. Under **Providers for delegated tasks**, keep the same provider and model or choose different ones for development and review.

![Provider connections](docs/assets/provider-connections.png)

**Linux · Ubuntu / Debian**

On Ubuntu or Debian, install Git, Python 3.11+, uv, Node.js 24 with npm and tmux. As a regular user, run these commands from the directory where you want to keep the project.

```bash
git clone --branch v1.2.2-beta https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

Leave the terminal open and visit `http://127.0.0.1:9889`. On a remote server, set up the SSH tunnel in [Quick Setup](QUICK_SETUP.md) first. Then [run a task and send the diff to a second agent](docs/FIRST_AGENT.md).

<details>
<summary>Forward a review from History · Message an agent from your phone</summary>

![Forward a review from History](launch-media/output/demo/threadcells-history.gif)

![Message an agent from your phone](launch-media/output/demo/threadcells-inbox.gif)

</details>

## Why ThreadCells

- Give a supervisor one job. It can assign parts to workers and ask a reviewer to check their changes.
- Watch progress in a live terminal. Use Inbox to check delivery and History to find a saved review by task or terminal ID.
- Set separate limits for provider runs, work contexts and heavy jobs. Preview which files Housekeeping can remove before starting cleanup.
- Get Telegram notifications when a top-level task finishes, fails or needs your decision.

| Tasks and review results | Cleanup preview |
| --- | --- |
| ![A supervisor, developer and reviewer working on a sample checkout form](launch-media/output/screenshots/threadcells-session-workflow.png) | ![Cleanup settings and protected files in a sample workspace](launch-media/output/screenshots/threadcells-housekeeping.png) |

[Telegram before a bot or destination has been configured](launch-media/output/screenshots/threadcells-telegram.png)

Start with [What is ThreadCells?](docs/OVERVIEW.md), [Quick Setup](QUICK_SETUP.md), and [Your first project and agent](docs/FIRST_AGENT.md). The complete public guide covers [Installation](docs/INSTALLATION.md), [Core concepts](docs/CONCEPTS.md), [Telegram notifications](docs/TELEGRAM_NOTIFICATIONS.md), [Remote access](docs/REMOTE_ACCESS.md), [Security](SECURITY.md), and [Operations](docs/OPERATIONS.md). Open **Docs** (`/docs`) in the console to read the guides included with your version.

The [public website source](website/README.md) builds to static files for GitHub Pages or other static hosting. Provider and profile configuration live under `/settings/providers` and `/settings/profiles`; cleanup planning lives under `/settings/housekeeping`.

For a deliberately small first run, use the [safe starter example](examples/threadcells-starter/README.md). It gives a supervisor, developer, and reviewer a bounded documentation task; it does not ask agents to handle credentials, publish, or change services.

```mermaid
flowchart LR
  B[Browser] --> T[ThreadCells server]
  T --> M[ConPTY on Windows or tmux on Linux]
  M --> A[CLI and API agents]
  A --> W[Managed worktrees]
  T --> S[SQLite state]
  T --> R[Provider / Work / Heavy admission]
  A --> D[Durable results and owner gates]
```

## Safety and preview status

Keep the console on loopback. Agents can run commands with your account’s permissions. A Git worktree does not isolate them from the OS. Read the [limitations](docs/LIMITATIONS.md) before you start.

The public `ghcr.io/iunknown404i/threadcells-release-bundle` OCI package carries verified release archives and evidence. It is a distribution artifact, not a Docker image or a supported container deployment mode; see the [release process](docs/RELEASE_PROCESS.md).

## FAQ

**Does ThreadCells publish or expose anything during setup?** Quickstart downloads dependencies on the first run. It builds and verifies the selected commit, then starts a loopback listener. It does not publish the project.

**How do I check my environment?** On Windows, open **Settings → Providers** and check the connection you plan to use. After Linux quick setup, run `.threadcells/venv/bin/threadcells doctor` in the project directory to check Python and local commands.

**Can I access the UI remotely?** Yes, while keeping ThreadCells loopback-only. Use an SSH tunnel for occasional access or, after explicit host-owner approval of the access boundary, an authenticated Caddy/Authelia HTTPS proxy. Never expose the raw ThreadCells port to the public Internet; see [Remote access](docs/REMOTE_ACCESS.md).

**Can I install the Web UI as an app?** Yes. The production UI includes a basic PWA manifest and conservative service worker. It remains network-dependent and never caches operational APIs, authorization, terminals, workflows, or Statistics.

**What should I review before distribution?** Check the candidate manifest, checksums, SBOM, dependency review, branding provenance, security policy and release evidence. Publication needs a separate decision.

## Issues & contributing

Use [GitHub Discussions](https://github.com/IUnknown404I/threadcells/discussions) for questions, early ideas, and community setups. Use the curated [GitHub Issues](https://github.com/IUnknown404I/threadcells/issues) backlog for confirmed actionable public project work. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the quick routes, [the canonical Issue policy](docs/ISSUES.md) for eligibility and triage, and [SECURITY.md](SECURITY.md) for private vulnerability reporting.

## Maintainer

Created and maintained by [Subaev Ruslan](https://github.com/IUnknown404I), with contributions from the ThreadCells community.

## Provenance

ThreadCells is an independent, unofficial downstream of AWS Labs CLI Agent Orchestrator. It is not sponsored or endorsed by Amazon Web Services. Original upstream work is licensed under Apache License 2.0; see [NOTICE](NOTICE), [provenance](docs/PROVENANCE.md), and [changes from upstream](docs/CHANGES_FROM_UPSTREAM.md).

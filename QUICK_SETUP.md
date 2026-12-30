# ThreadCells Quick Setup

Use a regular account on a trusted Ubuntu or Debian server. Install Python 3.11+, Git, tmux, [uv](https://docs.astral.sh/uv/getting-started/installation/) and [Node.js 24 with npm](https://nodejs.org/en/download). You can explore the console before signing in to a provider.

## Clone and start

```bash
git clone https://github.com/IUnknown404I/threadcells.git &&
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

Install a [provider CLI](docs/PROVIDERS.md) and sign in with the account that runs ThreadCells. In [Your first project and agent](docs/FIRST_AGENT.md), you will edit a sample README and send the diff to a second agent for review. The [starter example](examples/threadcells-starter/README.md) shows how a supervisor can delegate work instead.

Stop the server with `Ctrl-C`. Run `python3 scripts/quickstart.py` again to reuse the installed commit. Check Agents for terminals still running in tmux. The database and history live outside the checkout by default. Back them up before [upgrading](docs/UPGRADING.md).

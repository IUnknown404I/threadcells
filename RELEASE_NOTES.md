# ThreadCells v0.8.0-alpha

Open **Needs attention** on Home to find agents waiting for your decision. The ring beside it shows the share of active agents. Select any count to open the matching view.

## From a session to a saved result

- Select the session title, project, date or status summary to expand it. Check when each agent started, how many agents share the workspace and who holds write access.
- Open **History** to read a saved answer. If the recipient has yet to confirm it, follow the link to the queue. Returning to History keeps your place.
- Choose **Forward result**, pick another agent in the session and edit the draft. Only **Send** delivers the message. The original result stays in history.

[Watch the walkthrough](https://iunknown404i.github.io/threadcells/) or try the [first project exercise](https://github.com/IUnknown404I/threadcells/blob/v0.8.0-alpha/docs/FIRST_AGENT.md).

## Reliability and compatibility

This release fixes delivery races when agents respond quickly or a message returns to the queue. ThreadCells checks the original assignment and live process before retiring a worker after an early acknowledgement. Previously stalled messages are not automatically resent. For older sessions without a recorded creation time, Home shows the last known activity when available.

Quick Setup now keeps the installed MCP command available when tmux starts a login shell. Browser terminals also work when the server starts without `TERM`.

## Start from a clean checkout

Follow [Quick Setup](https://github.com/IUnknown404I/threadcells/blob/v0.8.0-alpha/QUICK_SETUP.md) to install prerequisites on Ubuntu or Debian. As a regular user, run these commands.

```bash
git clone --branch v0.8.0-alpha --depth 1 https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

Open `http://127.0.0.1:9889` on the host or through an SSH tunnel. Keep the console on loopback. The console has no general login screen. [Review limitations](https://github.com/IUnknown404I/threadcells/blob/v0.8.0-alpha/docs/LIMITATIONS.md) before running an agent.

## Upgrade or install from the bundle

Verify a database backup and follow [Upgrading](https://github.com/IUnknown404I/threadcells/blob/v0.8.0-alpha/docs/UPGRADING.md) before replacing an existing installation.

The release includes the Python wheel, `threadcells-0.8.0a0-local.tar.gz`, manifests, checksums and a software bill of materials. Download all nine attached files to one directory and run `sha256sum -c BUNDLE-SHA256SUMS` there. The matching OCI bundle at `ghcr.io/iunknown404i/threadcells-release-bundle:v0.8.0-alpha` contains installation files. Use Quick Setup or the included installer to run the server.

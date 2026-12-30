# ThreadCells v0.7.0-alpha

ThreadCells runs coding agents on one trusted Linux host. This preview makes it easier to start from a checkout, find the last decision in a session and hand work back to an agent.

## What changed

- Open a session from Home to see active work, pending decisions and recent agents. Search history by text or event type, then open an entry for details.
- The Inbox keeps edits made while a message is being sent. It asks before discarding a draft. On small screens, use the status selector above the conversation.
- Keyboard users can move between tabs with arrow keys, close the top dialog with Escape and return to the control that opened it.
- New weekly schedules use named weekdays. Existing schedules are unchanged. Review any weekly or weekday preset saved with numeric days in an earlier version.
- Invalid and duplicate flows no longer replace an existing definition. Session deletion refreshes the confirmation plan after a rejected request.
- Updated `docutils` to 0.23.2 for [TeX injection in the LaTeX writer](https://github.com/advisories/GHSA-c3cf-rq9c-2hg9) and [unescaped image alt text in HTML writers](https://github.com/advisories/GHSA-v94f-35v7-v735).

## Start from a clean checkout

Follow [Quick Setup](https://github.com/IUnknown404I/threadcells/blob/v0.7.0-alpha/QUICK_SETUP.md) to install prerequisites on Ubuntu or Debian. As a regular user, run these commands.

```bash
git clone --branch v0.7.0-alpha --depth 1 https://github.com/IUnknown404I/threadcells.git
cd threadcells
python3 scripts/quickstart.py --check
python3 scripts/quickstart.py
```

Open `http://127.0.0.1:9889` on the host or through an SSH tunnel. Keep the console on loopback. The console has no general login screen. [Review limitations](https://github.com/IUnknown404I/threadcells/blob/v0.7.0-alpha/docs/LIMITATIONS.md) before running an agent.

## Upgrade or install from the bundle

Verify a database backup and follow [Upgrading](https://github.com/IUnknown404I/threadcells/blob/v0.7.0-alpha/docs/UPGRADING.md) before replacing an existing installation.

The release includes the Python wheel, `threadcells-0.7.0a0-local.tar.gz`, manifests, checksums and a software bill of materials. Download all nine attached files to one directory and run `sha256sum -c BUNDLE-SHA256SUMS` there. The matching OCI bundle is distributed as `ghcr.io/iunknown404i/threadcells-release-bundle:v0.7.0-alpha`. It contains installation files and is not a runnable server image.

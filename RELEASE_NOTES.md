# ThreadCells v1.0.0-beta

The first beta makes type checking a required part of Code Quality. It also fixes how ThreadCells reads launch grants, agent responses and saved settings.

## What changes for operators

- The CLI checks the launch ID and the one-use grant before it sends the session request. Invalid values stop the launch without printing the grant.
- Custom roles must map to lists of tool names. An invalid list stops role resolution. An empty list remains valid.
- Headless launches distinguish a queued message from a confirmed send. The CLI reports an error if the server does not confirm the request.
- Launch and recovery checks now support non-ASCII workspace paths and profile names.
- Session and handoff responses keep their optional fields. The database still uses the existing SQLite schema.

## What changes for contributors

Run `uv sync --locked --all-extras --dev` and `uv run --locked mypy src/` before submitting a change. The check covers all 114 source files, including functions without annotations. It also reports redundant casts and unused suppressions. Code Quality now fails on a type error.

## Start from a clean checkout

Follow [Quick Setup](https://github.com/IUnknown404I/threadcells/blob/v1.0.0-beta/QUICK_SETUP.md) to install prerequisites on Ubuntu or Debian. As a regular user, run these commands.

```bash
git clone --branch v1.0.0-beta --depth 1 https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

Open `http://127.0.0.1:9889` on the host or through an SSH tunnel. Keep the console on loopback. The console has no general login screen. [Review limitations](https://github.com/IUnknown404I/threadcells/blob/v1.0.0-beta/docs/LIMITATIONS.md) before running an agent.

## Upgrade or install from the bundle

Verify a database backup and follow [Upgrading](https://github.com/IUnknown404I/threadcells/blob/v1.0.0-beta/docs/UPGRADING.md) before replacing an existing installation.

The release includes the Python wheel, `threadcells-1.0.0b0-local.tar.gz`, manifests, checksums and a software bill of materials. Download all nine attached files to one directory and run `sha256sum -c BUNDLE-SHA256SUMS` there. The matching OCI bundle at `ghcr.io/iunknown404i/threadcells-release-bundle:v1.0.0-beta` contains installation files. The `latest-beta` alias tracks this channel. Use Quick Setup or the included installer to run the server.

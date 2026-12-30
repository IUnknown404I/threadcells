# Developing ThreadCells

For a first run or a server installation, follow [Quick Setup](QUICK_SETUP.md).
The instructions below run the source tree so you can test uncommitted edits.
Use a disposable Linux account with its own home directory, Git checkout and
tmux server. A local agent can read and change files accessible to that account.

## Set up a checkout

Start in the repository root on Ubuntu or Debian with Git, Python 3.11 or 3.12,
uv, tmux and Node.js 24 with npm. CI exercises both Python versions. Use a
feature branch for changes.

```bash
uv sync --locked --all-extras --dev
npm ci --prefix web
npm run build:docs --prefix web
```

For UI work follow the [web development guide](web/README.md). The
[website](website/README.md) is a separate static export with its own lockfile.
Use [the capture guide](launch-media/README.md) to record the console with
fictional data.

## Find the code

| Change | Start here |
| --- | --- |
| HTTP routes, validation and terminal sockets | `src/cli_agent_orchestrator/api/` |
| SQLite state and query indexes | `src/cli_agent_orchestrator/clients/database.py` |
| History, message delivery, workflows and housekeeping | `src/cli_agent_orchestrator/services/` |
| Provider adapters | `src/cli_agent_orchestrator/providers/` and `test/providers/` |
| Browser interaction and accessibility | `web/src/components/` and `web/e2e/` |
| Clean checkout, build and verification | `scripts/quickstart.py`, `scripts/build_local_candidate.py` and `hatch_build.py` |

Keep compatibility with existing `cao` commands, configuration keys and stored
state. Use ThreadCells for user-facing names. Keep examples free of real paths,
credentials, logs and personal data.

## Check a change

Run the smallest relevant test while iterating. For example, when changing
interaction history, run both the API and the browser checks.

```bash
uv run --locked pytest --no-cov -q test/api/test_interaction_read_model.py
npm test --prefix web -- src/test/interaction-history.test.tsx
(cd web && npx playwright install chromium)
npm run test:e2e:interaction-history-p1 --prefix web
```

The browser test below opens the production build with sample sessions. It checks
keyboard and touch navigation, the workspace writer link, history filters and
the editable draft before a result is sent. It runs in the Web UI Build job.

```bash
npm run build --prefix web
(cd web && npx playwright install chromium)
npm run test:e2e:first-journey --prefix web
```

For a complete handoff, use a disposable Linux clone as a regular user with
the [Quick Setup prerequisites](QUICK_SETUP.md). Run these commands before
editing the clone. The first step downloads the build dependencies.

```bash
python3 scripts/quickstart.py --install-only
python3 test/e2e/offline_handoff.py
```

The second command runs a local CLI fixture in two tmux terminals. It checks
the WebSocket, a delegated task through MCP, acknowledgement, Inbox delivery
and the saved result after restarting the API. No provider credentials are
needed. For a manual run, append `--serve` to that command and follow
[the fixture instructions](test/e2e/offline_handoff.py).

On a host managed by ThreadCells, put heavy operations through the configured
admission limit. For example, run `uv run --locked threadcells-heavy-run -- npm run build --prefix web`.
Avoid overlapping builds that write to the same output directory.

The main [CI workflow](.github/workflows/ci.yml) defines the version matrix,
time zones and coverage reports. Reproduce its unit-test scope and static checks
from the checkout root.

```bash
uv run --locked pytest test/ --ignore=test/e2e \
  --ignore=test/providers/test_q_cli_integration.py \
  --ignore=test/providers/test_kiro_cli_integration.py -m "not e2e"
uv run --locked black --check src/ test/
uv run --locked isort --check-only src/ test/
uv run --locked mypy src/
npm test --prefix web
npm run audit:i18n --prefix web
npm run build --prefix web
```

The required **Code Quality** job runs `uv run --locked mypy src/` from the
repository root. It uses `mypy.ini` and checks all application modules,
including function bodies without annotations. The target is Linux on Python
3.11, the oldest supported server runtime. This keeps checks of PTYs, file
descriptors and process APIs consistent across developer machines and CI.
When an external payload has an unknown shape, validate it before accessing
its fields. Cover behavior changes with regression tests.

To experiment with additional strict rules, use
`uv run --locked mypy --config-file pyproject.toml src/` separately.

Use `-x -vv` to stop at the first failure and `--lf` to rerun failures.
Check the tmux version and provider prerequisites before treating a skipped
integration test as coverage. Live provider tests require a dedicated authorized
account and can spend credits or start processes.

## Documentation and dependencies

Edit the canonical source linked in [the documentation manifest](docs/DOCS_MANIFEST.json).
Review all translated pages affected by the change, then update their source
fingerprints using `python3 scripts/validate_localizations.py --print-fingerprints`
as a reference. Keep the root README and the six localized READMEs aligned.
Generate the reader bundle from source.

```bash
python3 scripts/validate_localizations.py
python3 scripts/audit_public_surface.py
npm run build:docs --prefix web
python3 scripts/build_docs_bundle.py --output web/public/docs-bundle.json --check
```

Use `uv add` or `uv add --dev` for Python dependencies and run npm in the
relevant frontend directory. Inspect the manifest and lockfile diff together.
A lockfile audit covers known advisories for the resolved packages.

```bash
uv lock --check
uv audit --locked
npm audit --package-lock-only --prefix web
npm audit --package-lock-only --prefix website
```

Review [contribution guidance](CONTRIBUTING.md), [security reporting](SECURITY.md)
and [the release process](docs/RELEASE_PROCESS.md) before handing off a change.
A local build and its test evidence can be reviewed without publishing a release.

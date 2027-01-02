# Security model

ThreadCells is intended for one trusted Linux host operated by one person or a small trusted team. It coordinates powerful native coding agents; it is not a sandbox for hostile users, prompts, repositories, or provider plugins.

## Practical trust boundaries

### Host and runtime user

Anything readable or executable by the ThreadCells operating-system account may be reachable by a native agent. Use a dedicated account, minimum filesystem permissions, reviewed provider installations, and repositories appropriate for automation.

Managed worktrees separate writers but do not contain them. Do not give the runtime account credentials or host access an agent does not need.

### Web access

The ordinary UI and packaged Docs do not implement general user login. Bind to `127.0.0.1`. Use an SSH tunnel for occasional access or Caddy plus Authelia for an authenticated HTTPS URL. Never expose the raw ThreadCells port publicly.

An installed PWA retains the same network trust boundary. Its service worker cannot provide offline operational state and does not cache APIs, terminals, authorization, workflows, results, or Statistics.

### Local access

Settings take effect without a separate password. Confirm sensitive actions in the Windows dialog when prompted.

Open the console from its local address and keep the same host and port. Check the proxy settings if you see a 403 response.

Use a trusted PC or a private SSH tunnel. All local processes can control ThreadCells. Protect remote access with external authentication.

### Agent access

ThreadCells launches agents without an operator password. Sign in to your provider before the first launch. Protected changes in Settings still require authorization.

### Providers and imported artifacts

Provider adapters are executable trusted packages and require operator review. Provider/profile JSON is untrusted declarative input: executable paths, commands, shell flags, environments, raw secrets, arbitrary MCP commands, and ungranted wildcard authority are rejected.

Use the provider’s own sign-in method. Registry exports omit credentials.

Per-terminal control credentials are scoped to the terminal/provider process. ThreadCells starts the long-lived tmux server through a credential-free bootstrap, so its persistent process command line does not retain a terminal credential. Those credentials remain sensitive to processes running as the same trusted runtime account.

### Telegram notifications

Telegram · `0600`. Tokens are kept outside SQLite and never returned by the API.

Lifecycle messages use fixed safe summaries and omit prompts, terminal output, exception bodies, paths, and credentials. External delivery is fail-open for workflow execution and durably de-duplicated; enabling notifications does not replay events observed while disabled.

## Data sensitivity

Protect the state directory, backups and API keys. Never log credentials.

Do not put plaintext operator/provider/Telegram secrets in repositories, environment dumps, support bundles, telemetry, browser storage, API responses, or screenshots.

## Destructive operations

Housekeeping is plan-first and fails closed. Unknown, unreadable, open, active, referenced, identity-changed, or metadata-incomplete resources remain protected. Backups are never automatically deleted.

Full Cleanup · Review the preview and confirm the exact plan before deleting files. A new plan requires a new confirmation.

Only the Linux helper can delete approved paths. It checks the plan and idle state. Arbitrary paths are rejected.

Deployment preserves a rollback runtime and database backup. Publication, public network exposure, and destructive history changes remain separate owner decisions.

## Operator responsibilities

- Patch the OS, ThreadCells, provider CLIs, reverse proxy, and authentication layer.
- Review prompts, profiles, adapters, and repositories before granting write access.
- Keep the runtime user and service environment minimally privileged.
- Back up and test restore of durable state.
- Inspect diffs/results before merge, deployment, or publication.
- Preserve loopback or authenticated-proxy access controls.
- Check local access and confirm that the console is not publicly accessible.

## Reporting a security issue

Follow [SECURITY.md](../SECURITY.md). Do not include live credentials, private state, or public exploit detail beyond what maintainers need for safe reproduction.

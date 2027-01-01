# Security model

ThreadCells is intended for one trusted Linux host operated by one person or a small trusted team. It coordinates powerful native coding agents; it is not a sandbox for hostile users, prompts, repositories, or provider plugins.

## Practical trust boundaries

### Host and runtime user

Anything readable or executable by the ThreadCells operating-system account may be reachable by a native agent. Use a dedicated account, minimum filesystem permissions, reviewed provider installations, and repositories appropriate for automation.

Managed worktrees separate writers but do not contain them. Do not give the runtime account credentials or host access an agent does not need.

### Web access

The ordinary UI and packaged Docs do not implement general user login. Bind to `127.0.0.1`. Use an SSH tunnel for occasional access or Caddy plus Authelia for an authenticated HTTPS URL. Never expose the raw ThreadCells port publicly.

An installed PWA retains the same network trust boundary. Its service worker cannot provide offline operational state and does not cache APIs, terminals, authorization, workflows, results, or Statistics.

### Operator authorization

Sensitive control-plane mutations use a separate operator verifier provisioned by a distinct OS principal. The exact minimum secret length is five characters; longer randomly generated values are recommended.

ThreadCells stores a salted scrypt verifier and audit records. Protect the verifier and its parent directories from changes by the service account. The five-minute browser session uses an `HttpOnly`, `SameSite=Strict` cookie.

This boundary protects configured mutations. It does not turn the whole Web UI into a multi-user authenticated application.

### Agent access

ThreadCells launches agents without an operator password. Sign in to your provider before the first launch. Protected changes in Settings still require authorization.

### Providers and imported artifacts

Provider adapters are executable trusted packages and require operator review. Provider/profile JSON is untrusted declarative input: executable paths, commands, shell flags, environments, raw secrets, arbitrary MCP commands, and ungranted wildcard authority are rejected.

Use the provider’s own sign-in method. Registry exports omit credentials.

Per-terminal control credentials are scoped to the terminal/provider process. ThreadCells starts the long-lived tmux server through a credential-free bootstrap, so its persistent process command line does not retain a terminal credential. Those credentials remain sensitive to processes running as the same trusted runtime account.

### Telegram notifications

Telegram delivery is optional, disabled by default, installation-global, and independent of project configuration. Its bot token is a write-only Web setting stored outside SQLite in the private ThreadCells state root as a runtime-owned `0600` regular file. Read APIs expose only safe configuration state. Operator authorization protects updates and explicit connection/test actions.

Lifecycle messages use fixed safe summaries and omit prompts, terminal output, exception bodies, paths, and credentials. External delivery is fail-open for workflow execution and durably de-duplicated; enabling notifications does not replay events observed while disabled.

## Data sensitivity

Treat the SQLite database, terminal logs, prompts, results, attachments, managed worktrees, backups, operator verifier, and provider-native rollout history as sensitive. They may contain proprietary code or user-supplied content even when ThreadCells itself avoids logging credentials.

Do not put plaintext operator/provider/Telegram secrets in repositories, environment dumps, support bundles, telemetry, browser storage, API responses, or screenshots.

## Destructive operations

Housekeeping is plan-first and fails closed. Unknown, unreadable, open, active, referenced, identity-changed, or metadata-incomplete resources remain protected. Backups are never automatically deleted.

Full Cleanup is a more aggressive retention mode inside the same Housekeeping authority, not a separate deletion subsystem. It reuses the server-side operator session and permanent-action confirmation, accepts no caller-selected filesystem path, serializes with launch/provider/Heavy admission, and revalidates an all-idle lifecycle immediately before mutation. The active release, SQLite state, Ready-agent continuation authority, credentials/provider state, current source/tool authority, and ambiguous resources remain protected. Proven inactive local rollback releases are intentionally removed only by this explicit operation.

Pathname deletion is confined to the socket-activated root helper. It reauthenticates the same operator authority, accepts only an exact canonical plan ID, requires the control-plane process to hold every admission fence, and locks quarantined directory identities against runtime-user replacement before descriptor-relative deletion. The unprivileged API has no arbitrary-path or weaker fallback operation.

Deployment preserves a rollback runtime and database backup. Publication, public network exposure, and destructive history changes remain separate owner decisions.

## Operator responsibilities

- Patch the OS, ThreadCells, provider CLIs, reverse proxy, and authentication layer.
- Review prompts, profiles, adapters, and repositories before granting write access.
- Keep the runtime user and service environment minimally privileged.
- Back up and test restore of durable state.
- Inspect diffs/results before merge, deployment, or publication.
- Preserve loopback or authenticated-proxy access controls.
- Rotate provider credentials and replace the operator verifier through a safe administrative process.

## Reporting a security issue

Follow [SECURITY.md](../SECURITY.md). Do not include live credentials, private state, or public exploit detail beyond what maintainers need for safe reproduction.

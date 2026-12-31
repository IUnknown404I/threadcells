# Claude Code provider

Claude Code is a first-class ThreadCells provider adapter. Install and authenticate the Claude CLI through its normal operator workflow, then run preflight under **Settings → Providers**. Preflight reports executable availability, authentication, version, compatibility, and a stable reason code without exposing credentials.

On Windows the adapter uses ConPTY. On Linux it uses tmux. Select Claude Code and a model in the session form, then answer trust and permission prompts in the live terminal. ThreadCells reads usage only from a completed turn with a matching Claude session and working directory.

ThreadCells never changes Claude's settings during startup or preflight. If an operator chooses a permission-bypass mode, it must be configured explicitly through the provider's own trusted configuration and reviewed against the host/repository boundary.

New launches consume the exact immutable profile and provider configuration revisions snapshotted before provider start. An authenticated XHigh launch receives only a server-authored scoped attestation in system/developer instructions; no operator secret or grant reaches the provider.

## Launch

In **Settings → Providers**, open **Claude Code**. Install the CLI if needed, sign in and check the connection. When the provider is ready, create a session with the built-in supervisor, developer or reviewer. For a mixed team, expand **Providers for delegated tasks** when selecting the supervisor and choose Claude Code for the desired role.

See [Providers](PROVIDERS.md) for per-user installation, operator access on a server and model selection.

# Current limitations

ThreadCells coordinates coding agents on a single trusted computer. These boundaries are intentional product facts, not promises about unimplemented enterprise features.

## Platform and scale

- ThreadCells runs on Ubuntu and Debian. The unsigned Windows 11 x64 preview uses ConPTY and local fixed drives. Managed MCP for Kimi and privileged Linux cleanup are unavailable on Windows.
- Closing the browser leaves agents running. Stopping ThreadCells on Windows ends their processes. History persists. Unfinished tasks do not restart automatically.
- One local control plane and SQLite database coordinate a modest fleet on one host.
- Capacity limits reduce contention but do not create hard CPU/memory containers or guarantee throughput.
- Very large multi-host, highly available, or horizontally scaled installations are outside the current contract.

## Trust and isolation

- Native agents execute with the runtime user's operating-system access.
- Worktrees isolate Git checkouts, not filesystem or network security.
- Provider adapters are trusted executable packages.
- The system is not designed for hostile multi-tenancy or untrusted public sign-up.

## Web access

- The ordinary UI has no built-in general user login.
- The server must remain loopback-only unless protected by an external authenticated HTTPS proxy.
- Use a trusted PC or a private SSH tunnel. All local processes can control ThreadCells. Protect remote access with external authentication.
- The installable PWA is network-dependent and does not provide offline agent control.

## Providers and telemetry

- DeepSeek API and DeepSeek Harness share one API key. Neither can run shell commands. File edits require a write-enabled developer or worker profile and a writable workspace.
- Built-in adapter availability varies with CLI installation, compatibility, and provider authentication.
- Some providers cannot report authentication state non-interactively.
- Usage fields exist only when the provider supplies truthful telemetry.
- Statistics is operational telemetry, not a billing statement; historical unknowns remain unknown.

## Recovery and automation

- Recovery reconciles durable state with terminal and provider processes but cannot make a non-idempotent external command reversible.
- Backups and restore require operator discipline and should be rehearsed.
- Housekeeping intentionally leaves ambiguous artifacts in place.
- Full Cleanup is maximum proven-safe reclaim, not a guarantee that every large file is disposable. It requires all agents to be idle, may retain ambiguous tools/backups/worktrees, and deliberately leaves no local release rollback after successful inactive-release cleanup.
- Publication and remote release automation are intentionally not part of ordinary local deployment.

Evaluate ThreadCells on non-critical repositories first, keep verified backups, and inspect agent output before consequential actions.

# ThreadCells v0.5.0-alpha

This release improves managed delegation, reviewer lifecycle, profile permissions, and MCP connector configuration. It also includes the Housekeeping changes prepared for the unpublished v0.4.2-alpha candidate.

## Highlights

- Assigned workers keep the same result across follow-ups and delivery retries. If the parent starts another workflow before the child completes, ThreadCells preserves the late result on the original assignment.
- Completed reviewers stay available for focused rereview for 15 minutes. After expiry the supervisor can hand the corrected revision and original findings to a replacement reviewer.
- Managed workers connect to the active ThreadCells API. Codex profiles preserve their admitted permissions and reasoning level, including in plan mode. The Framer preflight runs with a read-only sandbox, and MCP connector arguments preserve quotes, backslashes, and line breaks.
- The frequent Housekeeping timer can trigger pressure recovery when the root disk is RED or CRITICAL. Cleanup still checks current disk health and resource ownership before acting.
- Updated Python and npm dependency locks address the alerts reported during stabilization. Python 3.11 or newer is required.

## Install and upgrade

ThreadCells remains a technical preview for a trusted operator on one Linux host. For a new installation, follow [Quick Setup](https://github.com/IUnknown404I/threadcells/blob/v0.5.0-alpha/QUICK_SETUP.md). Existing operators should follow [Upgrading](https://github.com/IUnknown404I/threadcells/blob/v0.5.0-alpha/docs/UPGRADING.md) and verify a database backup before activation.

The release includes a Python wheel, an installation archive, checksums, and an SBOM. The OCI distribution is available at `ghcr.io/iunknown404i/threadcells-release-bundle:v0.5.0-alpha`. Verify `BUNDLE-SHA256SUMS` and the archive checksum before installation.

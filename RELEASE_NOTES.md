# ThreadCells v0.6.0-alpha

This security maintenance release updates transitive npm development dependencies used by the Web console and the public website.

## Security fixes

- The public website uses `cross-spawn` 7.1.2 and `minimatch` 11.0.12. [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) and [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w).
- The Web console uses `ws` 8.23.2, and the public website updates its `ws` 7.x dependency to 7.5.15. [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr).

## Install and upgrade

ThreadCells is a technical preview for a trusted operator on one Linux host. New installations can follow [Quick Setup](https://github.com/IUnknown404I/threadcells/blob/v0.6.0-alpha/QUICK_SETUP.md). Before upgrading an existing installation, verify a database backup and follow [Upgrading](https://github.com/IUnknown404I/threadcells/blob/v0.6.0-alpha/docs/UPGRADING.md).

The release includes a Python wheel, an installation archive, checksums, and an SBOM. The OCI distribution is published as `ghcr.io/iunknown404i/threadcells-release-bundle:v0.6.0-alpha`. Verify `BUNDLE-SHA256SUMS` and the archive checksum before installation.

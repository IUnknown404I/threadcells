# Release process

Build an isolated local candidate from a clean committed tree with `scripts/build_local_candidate.py --output <new-directory>`. It packages the generated Docs/UI and a local wheel. Verify `SHA256SUMS`, inspect `candidate-manifest.json`, `sbom.cdx.json`, and `EVIDENCE.md`, then perform the documented clean install using a new prefix. Publishing a tag, remote branch, package, image, or public release is never an ordinary implementation action.

## Release checklist

1. Finish implementation and one independent integrated review.
2. Run focused tests plus one meaningful production build/browser contour.
3. Run `git diff --check` and the public-surface audit.
4. Commit the exact accepted tree.
5. Build the candidate from that commit, never from an uncommitted worktree.
6. Verify manifest, checksums, SBOM, build identity, Docs routes, and clean install.
7. Preserve the previous runtime and a database backup before local promotion.
8. Treat any public push, tag, package, image, or release as a separate owner-approved action.

Release evidence proves what was tested and packaged; it does not itself approve publication or certify every dependency license/security property.

## OCI release distribution

Approved published alpha and beta releases also have a public OCI distribution artifact at `ghcr.io/iunknown404i/threadcells-release-bundle`. It contains the verified release archive, Python wheel, checksum inventories, candidate manifest, SBOM, and release-bundle metadata for one exact release tag and source revision.

This package is a distribution bundle, not a Docker image or a supported container deployment environment. Use the normal candidate installation and deployment process after verifying its checksums; do not try to run the OCI artifact as a ThreadCells service.

`.github/workflows/publish-release-bundle.yml` runs after publication or a manual backfill. It verifies the annotated tag, checks the source revision against the GitHub prerelease and rebuilds the bundle. Each channel has its own alias.

- `v1.X.Y-beta` → `latest-beta`
- `v0.X.Y-alpha`, `v0.X.Y-alpha.N` → `latest-alpha`

Manual backfills restore the versioned bundle only. They leave both aliases unchanged. The unqualified `latest` tag is reserved for stable releases.

## Version-line convention

Python packages use `v1.0.0-beta` → `1.0.0b0`, `v0.3.3-alpha` → `0.3.3a0`.

- `v0.1.0-alpha.1` was the first public alpha.
- `v0.1.0-alpha.2` is an immutable published technical preview.
- `v0.2.0-alpha.1` is the consolidated multilingual and reliability release line.
- `v0.3.0-alpha.1` adds lifecycle consistency, durable creation order, Full Cleanup, and systemic routing policy.
- `v0.3.0-alpha.2` corrects Workflow Composer delivery and makes terminal exit final for executable workflow authority.
- `v0.3.3-alpha` adds English/Russian authenticated UI localization and one canonical locale-owned Docs corpus for both the app and public site.
- `v0.4.0-alpha` aligns durable workflow, recovery, deletion, and Housekeeping truth with the authenticated UI, public Docs, and release media.
- `v1.0.0-beta` requires the full `src` directory to pass `mypy` in the Code Quality job.
- `v1.1.0-beta` adds the Windows x64 installer, provider connections and mixed teams. Build both platforms from the same commit. Verify each archive and its checksum before publishing the files listed in [downloads.json](https://github.com/IUnknown404I/threadcells/blob/v1.1.0-beta/downloads.json).

Never move an existing tag. Repository-governance changes alone do not trigger a version bump or release. Update all canonical version-bearing surfaces together only when the next meaningful implementation contour is ready for publication.

# Releasing

For a Windows preview, use the [Windows build and installer checks](../scripts/windows/README.md) on a clean checkout of the exact release commit. Verify the embedded revision, test the setup and upload the installer and its adjacent SHA-256 file to the GitHub prerelease alongside the Linux bundle. Check both entries of [downloads.json](../downloads.json) against the public downloads. Archive checksums cover the corresponding platform only.

From the tagged checkout, run `python scripts/download_release.py windows --output downloads` and repeat with `linux`. Each command checks the file before it becomes available under its final name. Neither command runs the downloaded program.

Build and inspect a local candidate as described in [Release process](RELEASE_PROCESS.md); an owner must separately approve every tag, GitHub Release, package publication, and production activation. The repository workflow can publish the approved OCI release distribution for an existing immutable alpha or beta release, but it does not create releases, move tags, or deploy ThreadCells.

#!/usr/bin/env python3
"""Download a ThreadCells release file and verify SHA-256 without executing it."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
RELEASES = "https://github.com/IUnknown404I/threadcells/releases/download"


def artifact(index: dict, target: str) -> tuple[str, str]:
    tag = index["tag"]
    if (
        index.get("schema_version") != 1
        or not re.fullmatch(r"v1\.\d+\.\d+-beta", tag)
        or tag != "v" + index["version"]
    ):
        raise ValueError("Unsupported release index")
    version = tag[1:]
    names = {
        "windows": f"ThreadCells-{version}-windows-x64-preview-setup.exe",
        "linux": f"threadcells-{version.removesuffix('-beta')}b0-local.tar.gz",
    }
    name = names[target]
    url = f"{RELEASES}/{tag}/{name}"
    entry = index[target]
    if entry["filename"] != name or entry["url"] != url or entry["sha256_url"] != url + ".sha256":
        raise ValueError("Inconsistent release coordinates")
    return name, url


class ReleaseRedirect(HTTPRedirectHandler):
    """Keep both the installer and checksum on GitHub's HTTPS endpoints."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        destination = urlsplit(newurl)
        if destination.scheme != "https" or destination.netloc not in {
            "github.com",
            "release-assets.githubusercontent.com",
            "objects.githubusercontent.com",
        }:
            raise ValueError("Unexpected release redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url: str):
    request = Request(url, headers={"User-Agent": "ThreadCells-download"})
    return build_opener(ReleaseRedirect()).open(request, timeout=90)


def download(index: dict, target: str, directory: Path) -> tuple[Path, str]:
    name, url = artifact(index, target)
    with fetch(url + ".sha256") as response:
        raw = response.read(1025)
        if len(raw) > 1024:
            raise ValueError("Oversized checksum file")
        fields = raw.decode("ascii").split()
    if len(fields) != 2 or fields[1] != name or not re.fullmatch("[0-9a-f]{64}", fields[0]):
        raise ValueError("Unexpected checksum file")
    expected = fields[0]
    directory.mkdir(parents=True, exist_ok=True)
    output = directory / name
    if output.exists() or output.is_symlink():
        raise FileExistsError(f"Choose a directory without an existing {name}")
    with tempfile.TemporaryDirectory(dir=directory) as stage:
        temp = Path(stage) / "download.part"
        digest = hashlib.sha256()
        with fetch(url) as response, temp.open("xb") as handle:
            while block := response.read(1024 * 1024):
                if handle.tell() + len(block) > 512 * 1024 * 1024:
                    raise ValueError("Unexpected release file size")
                handle.write(block)
                digest.update(block)
        if digest.hexdigest() != expected:
            raise ValueError("SHA-256 mismatch, download discarded")
        # Publish a complete, verified file without overwriting a concurrent download.
        output.hardlink_to(temp)
    return output, expected


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=["windows", "linux"])
    parser.add_argument("--output", type=Path, default=Path.cwd(), help="Destination directory")
    args = parser.parse_args()
    try:
        index = json.loads((ROOT / "downloads.json").read_bytes())
        output, digest = download(index, args.target, args.output)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        parser.error(str(exc))
    print(json.dumps({"file": str(output), "sha256": digest, "tag": index["tag"]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())

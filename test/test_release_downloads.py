"""Download coordinates must match the app version and the actual package names."""

import hashlib
import io
import json
import tomllib
from pathlib import Path

import pytest

from cli_agent_orchestrator.constants import SERVER_VERSION
from scripts import download_release as releases
from scripts.prepare_release_bundle import expected_python_version

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def index():
    return json.loads((ROOT / "downloads.json").read_bytes())


def test_published_names_match_both_builds(index):
    assert index["version"] == SERVER_VERSION
    assert index["tag"] == "v" + SERVER_VERSION
    for manifest in ("web/package.json", "website/package.json"):
        assert json.loads((ROOT / manifest).read_bytes())["version"] == SERVER_VERSION
    version = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf8"))["project"][
        "version"
    ]
    assert version == expected_python_version(index["tag"])
    assert releases.artifact(index, "linux")[0] == f"threadcells-{version}-local.tar.gz"
    assert (
        releases.artifact(index, "windows")[0]
        == f"ThreadCells-{SERVER_VERSION}-windows-x64-preview-setup.exe"
    )


@pytest.mark.parametrize("target", ["windows", "linux"])
def test_download_checks_bytes_and_refuses_to_replace_files(index, target, tmp_path, monkeypatch):
    name, url = releases.artifact(index, target)
    content = b"sample distribution"
    digest = hashlib.sha256(content).hexdigest()
    responses = {url: b"corrupt", url + ".sha256": f"{digest}  {name}\n".encode()}
    monkeypatch.setattr(releases, "fetch", lambda address: io.BytesIO(responses[address]))
    with pytest.raises(ValueError, match="SHA-256"):
        releases.download(index, target, tmp_path)
    assert not list(tmp_path.iterdir())
    responses[url] = content
    output, sha256 = releases.download(index, target, tmp_path)
    assert sha256 == digest and output.read_bytes() == content
    with pytest.raises(FileExistsError):
        releases.download(index, target, tmp_path)
    index[target]["url"] = "https://example.invalid/other"
    with pytest.raises(ValueError, match="coordinates"):
        releases.download(index, target, tmp_path)


@pytest.mark.parametrize(
    "destination",
    ["http://github.com/file", "https://example.com/file", "https://github.com@localhost/file"],
)
def test_download_stops_before_following_unknown_redirects(destination):
    with pytest.raises(ValueError, match="redirect"):
        releases.ReleaseRedirect().redirect_request(None, None, 302, "", {}, destination)


def test_oversized_checksum_is_rejected(index, monkeypatch, tmp_path):
    monkeypatch.setattr(releases, "fetch", lambda url: io.BytesIO(b" " * 1025))
    with pytest.raises(ValueError, match="Oversized"):
        releases.download(index, "windows", tmp_path)
    assert not list(tmp_path.iterdir())

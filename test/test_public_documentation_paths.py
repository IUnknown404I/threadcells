"""The same article links must work in a checkout, the website and the installed UI."""

from pathlib import Path

import pytest

from scripts import build_docs_bundle, validate_localizations


def test_translated_links_preserve_guides_files_and_fragments() -> None:
    target = validate_localizations.translated_target
    slugs = {"QUICK_SETUP.md": "getting-started", "docs/FIRST_AGENT.md": "first-agent"}
    assert target("docs/FIRST_AGENT.md", "QUICK_SETUP.md", slugs) == "first-agent.md"
    assert target("../QUICK_SETUP.md", "docs/FIRST_AGENT.md", slugs) == "getting-started.md"
    assert target("../SECURITY.md#contact", "docs/ISSUES.md", slugs) == "../../SECURITY.md#contact"
    assert target("#local", "docs/ISSUES.md", slugs) == "#local"
    url = "https://github.com/IUnknown404I/threadcells"
    assert target(url, "docs/FIRST_AGENT.md", slugs) == url


def test_localized_markdown_cannot_use_the_english_source_path_as_its_base() -> None:
    check = validate_localizations.local_link_errors
    path = "docs/ru/getting-started.md"
    assert not check("[First agent](first-agent.md)", path)
    assert check("[First agent](docs/FIRST_AGENT.md)", path)
    assert check("![Home](/media/screenshots/threadcells-home.webp)", path)
    assert check("[First agent](First-Agent.md)", path)
    assert check("[First agent](Docs/FIRST_AGENT.md)", "QUICK_SETUP.md")


def test_readme_links_cannot_switch_to_another_valid_guide(monkeypatch: pytest.MonkeyPatch) -> None:
    slugs = {
        str(doc["source"]): str(doc["slug"]) for doc in validate_localizations.manifest_documents()
    }
    russian = validate_localizations.ROOT / "docs/ru/README.md"
    read = Path.read_text

    def wrong_guide(path: Path, **kwargs) -> str:
        text = read(path, **kwargs)
        return text.replace("](first-agent.md)", "](overview.md)") if path == russian else text

    monkeypatch.setattr(Path, "read_text", wrong_guide)
    errors = validate_localizations.validate_readmes(slugs)
    assert any("README link/media" in message and "first-agent.md" in message for message in errors)


def test_installed_first_run_links_and_screenshots_remain_local() -> None:
    for entries in build_docs_bundle.build()["locales"].values():
        documents = {entry["slug"]: entry["markdown"] for entry in entries}
        order = [entry["slug"] for entry in sorted(entries, key=lambda entry: entry["order"])]
        assert order[order.index("getting-started") + 1] == "first-agent"
        assert "](/docs/first-agent)" in documents["getting-started"]
        assert "](/docs/getting-started)" in documents["first-agent"]
        assert "](/docs/workflows-and-results)" in documents["first-agent"]
        assert "](/media/screenshots/threadcells-history.webp)" in documents["web-ui"]
        assert "github.com/IUnknown404I/threadcells/blob/main/docs/" not in "".join(
            documents.values()
        )


def test_interrupted_rebuild_preserves_previous_bundle(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    output = tmp_path / "public/docs-bundle.json"
    previous = '{"title": "Справка"}\n'
    build_docs_bundle.write_bundle(output, previous)

    def interrupted(staged: Path, destination: Path) -> None:
        assert destination == output
        assert staged.read_bytes() == b'{"title": "Docs"}\n'
        raise OSError("interrupted")

    monkeypatch.setattr(Path, "replace", interrupted)
    build_docs_bundle.write_bundle(output, previous)
    with pytest.raises(OSError, match="interrupted"):
        build_docs_bundle.write_bundle(output, '{"title": "Docs"}\n')
    assert output.read_bytes() == previous.encode()
    assert list(output.parent.iterdir()) == [output]

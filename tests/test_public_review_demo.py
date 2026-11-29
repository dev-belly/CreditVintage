"""The Pages build keeps published review archives and their receipts reproducible."""

from __future__ import annotations

import json
from importlib import import_module
from pathlib import Path
from shutil import copytree
from types import ModuleType

import pytest

from creditvintage.core import DataContractError

ROOT = Path(__file__).resolve().parents[1]
ARCHIVES = ROOT / "docs" / "review"


@pytest.fixture
def site_builder(monkeypatch: pytest.MonkeyPatch) -> ModuleType:
    monkeypatch.syspath_prepend(str(ROOT / "scripts"))
    return import_module("build_public_site")


def test_example_rebuild_preserves_published_archives(
    tmp_path: Path, site_builder: ModuleType
) -> None:
    builds = [tmp_path / "first", tmp_path / "second"]
    for destination in builds:
        copytree(ARCHIVES, destination)
        site_builder.build_review_demo(destination)
        for pair in site_builder.REVIEW_EXAMPLE_PAIRS:
            for digest in pair:
                archive = f"creditvintage-{digest}.zip"
                assert (destination / archive).read_bytes() == (ARCHIVES / archive).read_bytes()

    first, second = [(destination / "queue.json").read_bytes() for destination in builds]
    assert first == second
    queue = json.loads(first)
    baseline, current = site_builder.REVIEW_EXAMPLE_PAIRS[0]
    receipt = queue["example"]["comparison"]["receipt"]
    assert receipt["baseline"]["bundle_sha256"] == baseline
    assert receipt["current"]["bundle_sha256"] == current
    assert receipt["added_events"] == 1
    assert len(queue["cases"]) == 48
    assert all(case["status"] == "queued" and case["version"] == 0 for case in queue["cases"])


@pytest.mark.parametrize("pair", [0, 1])
def test_example_rejects_the_wrong_archive_at_a_published_url(
    tmp_path: Path, site_builder: ModuleType, pair: int
) -> None:
    destination = tmp_path / "review"
    copytree(ARCHIVES, destination)
    earlier, later = (
        destination / f"creditvintage-{digest}.zip"
        for digest in site_builder.REVIEW_EXAMPLE_PAIRS[pair]
    )
    later.write_bytes(earlier.read_bytes())
    with pytest.raises(DataContractError, match="checkpoint mismatch"):
        site_builder.build_review_demo(destination)
    assert not (destination / "queue.json").exists()

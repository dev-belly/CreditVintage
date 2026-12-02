"""Archived releases and the strict funding cutoff used by the SBA comparison."""

from __future__ import annotations

import csv
import json
from dataclasses import replace
from datetime import date

import pytest

from creditvintage.cli import main
from creditvintage.core import DataContractError
from creditvintage.sba_credit import seal_sba_evidence
from creditvintage.sba_source import load_sba
from creditvintage.sba_unemployment import (
    EVIDENCE_FILES,
    MANIFEST_SCHEMA,
    load_releases,
    unemployment_at_funding,
)


def test_delayed_bls_release_and_same_day_cutoff():
    releases = load_releases()
    assert len(releases) == 145
    loan = load_sba()[0]
    funding_dates = [date(2013, 10, 4), date(2013, 10, 22), date(2013, 10, 23)]
    matched = unemployment_at_funding(
        [replace(loan, funded_at=day) for day in funding_dates], releases
    )
    assert [(row.released_on, row.unemployment_rate_pct) for row in matched] == [
        (date(2013, 9, 6), "7.3"),
        (date(2013, 9, 6), "7.3"),
        (date(2013, 10, 22), "7.2"),
    ]
    assert matched[-1].month_end == date(2013, 9, 30)
    with pytest.raises(DataContractError, match="No prior BLS release"):
        unemployment_at_funding([replace(loan, funded_at=releases[0].released_on)], releases)


def test_frozen_releases_reject_replacement():
    with pytest.raises(DataContractError, match="release digest differs"):
        load_releases(b"month_end,released_on,unemployment_rate_pct,source_url\n")


def test_cli_refits_and_rejects_resealed_lookahead(tmp_path, capsys):
    output = tmp_path / "sba-unemployment"
    assert main(["sba-unemployment", "--out", str(output)]) == 0
    summary = json.loads((output / "summary.json").read_text(encoding="utf-8"))
    assert summary["test_metrics"]["logistic_base"]["roc_auc"] == pytest.approx(0.672341, abs=1e-6)
    assert summary["test_metrics"]["logistic_bls"] != summary["test_metrics"]["logistic_base"]
    assert summary["test_review_budget"]["slots"] == 1000
    assert set(summary["test_by_year"]) == {"2016", "2017"}
    assert len(summary["fit_audit"]["with_bls"]["numeric_medians"]) == 4
    assert summary["test_paired_bootstrap"]["requested_replicates"] == 300

    lineage = output / "feature_lineage.csv"
    with lineage.open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == 35000
    assert all(row["month_end"] < row["released_on"] < row["funded_at"] for row in rows)
    assert all(row["source_url"].startswith("https://www.bls.gov/") for row in rows)
    capsys.readouterr()
    assert main(["verify-sba-unemployment", str(output)]) == 0
    assert json.loads(capsys.readouterr().out) == {
        "status": "verified",
        "refitted": True,
        "matched_records": 35000,
        "archived_releases": 145,
        "test_records": 10000,
        "test_events": 89,
    }

    lines = lineage.read_text(encoding="utf-8").splitlines()
    first = lines[1].split(",")
    first[4] = first[2]
    lines[1] = ",".join(first)
    lineage.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="")
    seal_sba_evidence(output, EVIDENCE_FILES, MANIFEST_SCHEMA)
    assert main(["verify-sba-unemployment", str(output)]) == 2
    assert "feature_lineage.csv identity" in capsys.readouterr().err

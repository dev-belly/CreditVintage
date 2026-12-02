"""Compare SBA cohort scores with published U.S. unemployment rates at funding."""

from __future__ import annotations

import csv
import hashlib
import io
import math
import tempfile
from bisect import bisect_left
from calendar import monthrange
from dataclasses import dataclass
from datetime import date, timedelta
from importlib.resources import files
from pathlib import Path
from typing import Any

import numpy as np

from creditvintage.artifacts import _csv, _json
from creditvintage.core import DataContractError, parse_calendar_date
from creditvintage.sba_credit import (
    ITERATIONS,
    METRICS,
    NUMERICAL,
    SEED,
    _same,
    check_sba_csv,
    check_sba_manifest,
    check_sba_runtime,
    check_sba_zip,
    fit_scores,
    funding_month_resamples,
    metrics,
    seal_sba_evidence,
)
from creditvintage.sba_source import (
    DATA_SHA256,
    PROTOCOL_SHA256,
    WINDOWS,
    SbaLoan,
    frozen_json,
    load_sba,
    resource,
)
from creditvintage.validation import read_json_object

BLS_ARCHIVE = "https://www.bls.gov/bls/news-release/empsit.htm"
RELEASE_SHA256 = "b9f916a44eb4f861d3e13369ed9cd0efec3becae02edb6b31f00988ef4ed2b7f"
RELEASE_COLUMNS = ("month_end", "released_on", "unemployment_rate_pct", "source_url")
LINEAGE_COLUMNS = ("record_id", "stage", "funded_at", *RELEASE_COLUMNS)
METHODS = ("logistic_base", "logistic_bls", "isotonic_base", "isotonic_bls")
PREDICTION_COLUMNS = ("record_id", "funded_at", "chargeoff_24m", *METHODS)
SBA_SOURCE_FILES = ("source.csv.gz", "protocol.json", "audit.json", "SOURCE.md")
MANIFEST_SCHEMA = "creditvintage-sba-unemployment-manifest-v1"
EVIDENCE_FILES = (
    *SBA_SOURCE_FILES,
    "BLS_SOURCE.md",
    "releases.csv",
    "feature_lineage.csv",
    "predictions.csv",
    "summary.json",
)


@dataclass(frozen=True, slots=True)
class UnemploymentRelease:
    month_end: date
    released_on: date
    unemployment_rate_pct: str
    source_url: str


def _bls_resource(name: str) -> bytes:
    return files("creditvintage").joinpath("data/bls_unemployment", name).read_bytes()


def load_releases(payload: bytes | None = None) -> list[UnemploymentRelease]:
    raw = _bls_resource("releases.csv") if payload is None else payload
    if hashlib.sha256(raw).hexdigest() != RELEASE_SHA256:
        raise DataContractError("Frozen BLS unemployment release digest differs")
    reader = csv.DictReader(io.StringIO(raw.decode("utf-8"), newline=""))
    if tuple(reader.fieldnames or ()) != RELEASE_COLUMNS:
        raise DataContractError("BLS unemployment release columns differ")

    releases: list[UnemploymentRelease] = []
    expected_month = date(2005, 11, 1)
    previous_publication = date.min
    for row in reader:
        month_end = parse_calendar_date(row["month_end"], "BLS month end")
        released_on = parse_calendar_date(row["released_on"], "BLS publication date")
        rate = row["unemployment_rate_pct"]
        source_url = row["source_url"]
        issue = f"empsit_{released_on:%m%d%Y}"
        valid_urls = {
            f"https://www.bls.gov/news.release/archives/{issue}.htm",
            f"https://www.bls.gov/news.release/history/{issue}.txt",
        }
        expected_month_end = expected_month.replace(
            day=monthrange(expected_month.year, expected_month.month)[1]
        )
        if (
            month_end != expected_month_end
            or released_on <= max(month_end, previous_publication)
            or not 0 <= float(rate) <= 100
            or source_url not in valid_urls
        ):
            raise DataContractError(f"Invalid BLS unemployment release: {expected_month:%Y-%m}")
        releases.append(UnemploymentRelease(month_end, released_on, rate, source_url))
        expected_month = month_end + timedelta(days=1)
        previous_publication = released_on
    if expected_month != date(2017, 12, 1):
        raise DataContractError("BLS unemployment release coverage differs")
    return releases


def unemployment_at_funding(
    loans: list[SbaLoan], releases: list[UnemploymentRelease]
) -> list[UnemploymentRelease]:
    """Match the last publication strictly before funding, in loan order."""
    publication_days = [release.released_on for release in releases]
    matches = []
    for loan in loans:
        # load_releases enforces month_end < released_on, so this also bounds month_end.
        index = bisect_left(publication_days, loan.funded_at) - 1
        if index < 0:
            raise DataContractError(f"No prior BLS release for SBA record {loan.record_id}")
        matches.append(releases[index])
    return matches


def _paired_month_intervals(
    loans: list[SbaLoan], y: np.ndarray, baseline: np.ndarray, augmented: np.ndarray
) -> dict[str, Any]:
    months = [loan.funded_at.isoformat()[:7] for loan in loans]
    deltas: dict[str, list[float]] = {metric: [] for metric in METRICS}
    for indices in funding_month_resamples(months):
        left = metrics(y[indices], baseline[indices])
        right = metrics(y[indices], augmented[indices])
        for metric in METRICS:
            before, after = left[metric], right[metric]
            if before is not None and after is not None:
                deltas[metric].append(after - before)
    return {
        "contrast": "logistic_bls minus logistic_base",
        "unit": "test funding month",
        "months": len(set(months)),
        "seed": SEED,
        "requested_replicates": ITERATIONS,
        "metrics": {
            metric: {
                "valid_replicates": len(values),
                "interval_95": np.quantile(values, [0.025, 0.975]).tolist() if values else None,
            }
            for metric, values in deltas.items()
        },
    }


def _compare(loans: list[SbaLoan], releases: list[UnemploymentRelease]) -> dict[str, Any]:
    matched = unemployment_at_funding(loans, releases)
    baseline, baseline_audit = fit_scores(loans)
    augmented, augmented_audit = fit_scores(
        loans, unemployment_pct=[float(release.unemployment_rate_pct) for release in matched]
    )
    scores = {
        "logistic_base": baseline["logistic"],
        "logistic_bls": augmented["logistic"],
        "isotonic_base": baseline["isotonic"],
        "isotonic_bls": augmented["isotonic"],
    }
    test = [loan for loan in loans if loan.stage == "test"]
    y = np.asarray([loan.chargeoff_24m for loan in test], dtype=int)
    record_ids = np.asarray([loan.record_id for loan in test])
    reviewed = math.ceil(len(test) * 0.1)
    publication_days = {release.released_on for release in releases}
    cohorts = {}
    for stage in WINDOWS:
        pairs = [(loan, r) for loan, r in zip(loans, matched, strict=True) if loan.stage == stage]
        cohorts[stage] = {
            "records": len(pairs),
            "events": sum(loan.chargeoff_24m for loan, _ in pairs),
            "used_release_dates": len({release.released_on for _, release in pairs}),
            "release_day_loans_using_older_data": sum(
                loan.funded_at in publication_days for loan, _ in pairs
            ),
            "minimum_lag_days": min(
                (loan.funded_at - release.released_on).days for loan, release in pairs
            ),
            "maximum_lag_days": max(
                (loan.funded_at - release.released_on).days for loan, release in pairs
            ),
        }
    yearly = {}
    for year in sorted({loan.funded_at.year for loan in test}):
        indices = np.asarray([i for i, loan in enumerate(test) if loan.funded_at.year == year])
        yearly[str(year)] = {
            "records": len(indices),
            "events": int(sum(y[indices])),
            "metrics": {
                method: metrics(y[indices], values[indices]) for method, values in scores.items()
            },
        }
    summary = {
        "schema": "creditvintage-sba-unemployment-v1",
        "target": frozen_json("protocol.json", PROTOCOL_SHA256)["target"],
        "source": {
            "sba_csv_sha256": DATA_SHA256,
            "sba_protocol_sha256": PROTOCOL_SHA256,
            "bls_archive": BLS_ARCHIVE,
            "bls_releases_sha256": RELEASE_SHA256,
            "bls_releases": len(releases),
        },
        "funding_rule": "month_end < released_on < first_disbursement_date",
        "scope": "National unemployment as published before funding. SBA approval inputs "
        "and charge-offs still come from the retrospective final snapshot.",
        "cohorts": cohorts,
        "test_metrics": {method: metrics(y, values) for method, values in scores.items()},
        "test_by_year": yearly,
        "test_review_budget": {
            "slots": reviewed,
            "captured": {
                method: int(sum(y[np.lexsort((record_ids, -values))[:reviewed]]))
                for method, values in scores.items()
            },
        },
        "test_paired_bootstrap": _paired_month_intervals(
            test, y, scores["logistic_base"], scores["logistic_bls"]
        ),
        "fit_audit": {"base": baseline_audit, "with_bls": augmented_audit},
        "numerical_runtime": NUMERICAL,
    }
    return {
        "summary": summary,
        "lineage": [
            {
                "record_id": loan.record_id,
                "stage": loan.stage,
                "funded_at": loan.funded_at,
                "month_end": release.month_end,
                "released_on": release.released_on,
                "unemployment_rate_pct": release.unemployment_rate_pct,
                "source_url": release.source_url,
            }
            for loan, release in zip(loans, matched, strict=True)
        ],
        "predictions": [
            {
                "record_id": loan.record_id,
                "funded_at": loan.funded_at,
                "chargeoff_24m": loan.chargeoff_24m,
                **{method: float(values[i]) for method, values in scores.items()},
            }
            for i, loan in enumerate(test)
        ],
    }


def write_unemployment_benchmark(destination: Path) -> dict[str, Any]:
    if destination.exists():
        raise FileExistsError(f"Choose a new SBA unemployment destination: {destination}")
    releases_csv = _bls_resource("releases.csv")
    result = _compare(load_sba(), load_releases(releases_csv))
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".sba-unemployment-", dir=destination.parent) as tmp:
        staged = Path(tmp) / "bundle"
        staged.mkdir()
        for name in SBA_SOURCE_FILES:
            (staged / name).write_bytes(resource(name))
        (staged / "BLS_SOURCE.md").write_bytes(_bls_resource("SOURCE.md"))
        (staged / "releases.csv").write_bytes(releases_csv)
        _csv(staged / "feature_lineage.csv", result["lineage"], LINEAGE_COLUMNS)
        _csv(staged / "predictions.csv", result["predictions"], PREDICTION_COLUMNS)
        _json(staged / "summary.json", result["summary"])
        seal_sba_evidence(staged, EVIDENCE_FILES, MANIFEST_SCHEMA)
        staged.rename(destination)
    return dict(result["summary"])


def verify_unemployment_benchmark(directory: Path) -> dict[str, Any]:
    check_sba_runtime()
    check_sba_manifest(directory, EVIDENCE_FILES, MANIFEST_SCHEMA)
    for name in ("protocol.json", "audit.json", "SOURCE.md"):
        if (directory / name).read_bytes() != resource(name):
            raise DataContractError(f"SBA frozen {name} differs")
    if (directory / "BLS_SOURCE.md").read_bytes() != _bls_resource("SOURCE.md"):
        raise DataContractError("Frozen BLS source notice differs")

    loans = load_sba((directory / "source.csv.gz").read_bytes())
    releases = load_releases((directory / "releases.csv").read_bytes())
    result = _compare(loans, releases)
    check_sba_csv(directory / "feature_lineage.csv", LINEAGE_COLUMNS, result["lineage"])
    check_sba_csv(
        directory / "predictions.csv", PREDICTION_COLUMNS, result["predictions"], tolerance=1e-8
    )
    summary = read_json_object(directory / "summary.json")
    _same(summary, result["summary"], "unemployment summary")
    check_sba_zip(directory, EVIDENCE_FILES)
    return {
        "status": "verified",
        "refitted": True,
        "matched_records": len(loans),
        "archived_releases": len(releases),
        "test_records": summary["cohorts"]["test"]["records"],
        "test_events": summary["cohorts"]["test"]["events"],
    }

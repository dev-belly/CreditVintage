"""Portable, label-free review evidence with replay and optional checkpoint anchoring."""

from __future__ import annotations

import hashlib
import json
import sqlite3
from io import BytesIO
from pathlib import Path
from typing import Any
from zipfile import ZIP_DEFLATED, ZIP_STORED, BadZipFile, ZipFile, ZipInfo
from zlib import error as DeflateError

from creditvintage.core import DataContractError
from creditvintage.reviews import _connection, _load, _replay, _status
from creditvintage.validation import parse_json

FORMAT = "creditvintage.review-evidence.v1"
COMPARISON_RECEIPT_FORMAT = "creditvintage.review-comparison-receipt.v1"
FILES = ("source.json", "review_queue.csv", "events.json", "status.json")
type _ReviewSnapshot = tuple[dict[str, Any], list[dict[str, Any]]]


def _json(value: Any) -> bytes:
    return (json.dumps(value, sort_keys=True, indent=2, ensure_ascii=False) + "\n").encode("utf-8")


def _check_checkpoint(digest: str, expected_sha256: str | None) -> None:
    if expected_sha256 is not None and digest != expected_sha256:
        raise DataContractError("Review evidence checkpoint mismatch")


def _capture(
    database: Path, *, through_event: int | None = None, expected_sha256: str | None = None
) -> tuple[dict[str, bytes], _ReviewSnapshot]:
    with _connection(database) as connection:
        connection.execute("BEGIN")
        source, events, states = _load(connection)
        queue = connection.execute("SELECT queue_csv FROM source WHERE id=1").fetchone()[0]
    if through_event is not None:
        if type(through_event) is not int or not 0 <= through_event <= len(events):
            raise DataContractError(f"Review event must be an integer from 0 through {len(events)}")
        if through_event < len(events):
            events = events[:through_event]
            states = _replay(source, queue, events)
    status = _status(source, events, states)
    captured: dict[str, bytes] = {
        "source.json": _json(source),
        "review_queue.csv": queue,
        "events.json": _json(events),
        "status.json": _json(status),
    }
    manifest = _json(
        {
            "format": FORMAT,
            "files": {
                name: hashlib.sha256(content).hexdigest() for name, content in captured.items()
            },
        }
    )
    captured["manifest.json"] = manifest
    digest = hashlib.sha256(manifest).hexdigest()
    _check_checkpoint(digest, expected_sha256)
    snapshot = {
        **status,
        "bundle_sha256": digest,
        "checkpoint_matched": expected_sha256 is not None,
    }
    return captured, (snapshot, events)


def _receipt(status: dict[str, Any]) -> dict[str, Any]:
    return {
        "bundle_sha256": status["bundle_sha256"],
        "events": status["events"],
        "counts": status["counts"],
        "data_kind": status["source"]["data_kind"],
    }


def export_reviews(
    database: Path,
    directory: Path,
    *,
    through_event: int | None = None,
    expected_sha256: str | None = None,
) -> dict[str, Any]:
    """Export the captured journal or one of its prefixes to a new directory."""
    try:
        captured, (status, _) = _capture(
            database, through_event=through_event, expected_sha256=expected_sha256
        )
        # mkdir is exclusive. Cleanup below can only remove this new export, never an old one.
        directory.mkdir(parents=True, exist_ok=False)
        try:
            for name, content in captured.items():
                (directory / name).write_bytes(content)
        except BaseException:
            for name in (*FILES, "manifest.json"):
                (directory / name).unlink(missing_ok=True)
            directory.rmdir()
            raise
        return {"directory": str(directory), **_receipt(status)}
    except (sqlite3.Error, OSError, ValueError, TypeError, KeyError) as exc:
        raise DataContractError(f"Cannot export reviews: {exc}") from exc


def export_review_zip(
    database: Path, *, through_event: int | None = None, expected_sha256: str | None = None
) -> tuple[bytes, dict[str, Any]]:
    """Package the same evidence files as the directory export."""
    try:
        captured, (status, _) = _capture(
            database, through_event=through_event, expected_sha256=expected_sha256
        )
        buffer = BytesIO()
        with ZipFile(buffer, "w", compression=ZIP_DEFLATED) as archive:
            for name, content in captured.items():
                item = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
                archive.writestr(item, content, compress_type=ZIP_DEFLATED)
        return buffer.getvalue(), _receipt(status)
    except (sqlite3.Error, OSError, ValueError, TypeError, KeyError) as exc:
        raise DataContractError(f"Cannot export reviews: {exc}") from exc


def _read_evidence(path: Path | BytesIO, *, max_unpacked_bytes: int | None) -> dict[str, bytes]:
    expected_names = {*FILES, "manifest.json"}
    if isinstance(path, Path) and path.is_dir():
        names = {file.name for file in path.iterdir()}
        if names == expected_names:
            return {name: (path / name).read_bytes() for name in names}
    else:
        with ZipFile(path) as archive:
            entries = archive.infolist()
            if (
                len(entries) == len(expected_names)
                and {x.filename for x in entries} == expected_names
            ):
                if any(x.compress_type not in (ZIP_STORED, ZIP_DEFLATED) for x in entries):
                    raise DataContractError("Unsupported review ZIP compression")
                if max_unpacked_bytes is not None and (
                    sum(entry.file_size for entry in entries) > max_unpacked_bytes
                ):
                    raise DataContractError("Review ZIP contents exceed the workbench limit")
                return {entry.filename: archive.read(entry) for entry in entries}
    raise DataContractError("Unexpected or missing review evidence files")


def verify_review_bundle(directory: Path, *, expected_sha256: str | None = None) -> dict[str, Any]:
    """Recompute cases from captured evidence; a trusted external digest detects rewrites."""
    result, _ = _verify_review_evidence(directory, expected_sha256)
    return result


def replay_review_zip(
    data: bytes, *, expected_sha256: str | None, max_unpacked_bytes: int
) -> dict[str, Any]:
    """Return the verified queue and journal from a browser-supplied delivery."""
    snapshot, events = _verify_review_evidence(
        BytesIO(data), expected_sha256, max_unpacked_bytes=max_unpacked_bytes
    )
    return {**snapshot, "history": events}


def _verify_review_evidence(
    path: Path | BytesIO, expected_sha256: str | None, *, max_unpacked_bytes: int | None = None
) -> _ReviewSnapshot:
    try:
        # Parse and replay captured bytes, never re-read mutable files after checking them.
        captured = _read_evidence(path, max_unpacked_bytes=max_unpacked_bytes)
        digest = hashlib.sha256(captured["manifest.json"]).hexdigest()
        _check_checkpoint(digest, expected_sha256)
        manifest = parse_json(captured["manifest.json"], "manifest.json")
        expected = {
            "format": FORMAT,
            "files": {name: hashlib.sha256(captured[name]).hexdigest() for name in FILES},
        }
        if manifest != expected:
            raise DataContractError("Review evidence manifest or digest mismatch")
        source = parse_json(captured["source.json"], "source.json")
        events = parse_json(captured["events.json"], "events.json")
        if not isinstance(source, dict) or not isinstance(events, list):
            raise DataContractError("Invalid review evidence objects")
        if any(not isinstance(event, dict) for event in events):
            raise DataContractError("Invalid review event objects")
        states = _replay(source, captured["review_queue.csv"], events)
        status = _status(source, events, states)
        # Exact canonical bytes also reject extra fields and JSON's bool/int equality ambiguity.
        if captured["status.json"] != _json(status):
            raise DataContractError("Review status does not match event replay")
        return {
            **status,
            "bundle_sha256": digest,
            "checkpoint_matched": expected_sha256 is not None,
        }, events
    except (
        OSError,
        ValueError,
        TypeError,
        KeyError,
        BadZipFile,
        DeflateError,
        RuntimeError,
    ) as exc:
        raise DataContractError(f"Cannot verify review evidence: {exc}") from exc


def compare_review_bundles(
    baseline: Path | BytesIO,
    current: Path | BytesIO,
    *,
    baseline_sha256: str | None = None,
    current_sha256: str | None = None,
    include_actions: bool = False,
    max_unpacked_bytes: int | None = None,
) -> dict[str, Any]:
    """Compare two replayed deliveries from the same frozen source and journal."""
    try:
        before = _verify_review_evidence(
            baseline, baseline_sha256, max_unpacked_bytes=max_unpacked_bytes
        )
    except DataContractError as exc:
        raise DataContractError(f"Baseline evidence: {exc}") from exc
    try:
        after = _verify_review_evidence(
            current, current_sha256, max_unpacked_bytes=max_unpacked_bytes
        )
    except DataContractError as exc:
        raise DataContractError(f"Current evidence: {exc}") from exc

    return _compare_snapshots(before, after, include_actions=include_actions)


def compare_workspace_to_bundle(
    database: Path,
    baseline_zip: bytes,
    *,
    baseline_sha256: str | None,
    max_unpacked_bytes: int,
    include_actions: bool = False,
) -> dict[str, Any]:
    """Check an earlier download against one read transaction of the current workspace."""
    try:
        before = _verify_review_evidence(
            BytesIO(baseline_zip), baseline_sha256, max_unpacked_bytes=max_unpacked_bytes
        )
    except DataContractError as exc:
        raise DataContractError(f"Baseline evidence: {exc}") from exc
    try:
        _, after = _capture(database)
    except (sqlite3.Error, OSError, ValueError, TypeError, KeyError) as exc:
        raise DataContractError(f"Cannot capture the current workspace: {exc}") from exc
    return _compare_snapshots(before, after, include_actions=include_actions)


def _compare_snapshots(
    baseline: _ReviewSnapshot, current: _ReviewSnapshot, *, include_actions: bool
) -> dict[str, Any]:
    before, baseline_events = baseline
    after, current_events = current
    if before["source"] != after["source"]:
        raise DataContractError("Review deliveries have different frozen sources")
    if len(current_events) < len(baseline_events):
        raise DataContractError(
            "Current review history does not extend the baseline because it has fewer events"
        )
    for sequence, (earlier, later) in enumerate(
        zip(baseline_events, current_events, strict=False), 1
    ):
        if earlier != later:
            raise DataContractError(
                f"Current review history does not extend the baseline at event {sequence}"
            )

    # The verified source binds both snapshots to the same cases in the same order.
    case_fields = ("version", "status", "outcome")
    changed_cases = [
        {
            "application_id": earlier["application_id"],
            "before": {field: earlier[field] for field in case_fields},
            "after": {field: later[field] for field in case_fields},
        }
        for earlier, later in zip(before["cases"], after["cases"], strict=True)
        if earlier["version"] != later["version"]
    ]
    summary_fields = ("bundle_sha256", "checkpoint_matched", "events", "counts")
    comparison = {
        "status": "verified",
        "source": before["source"],
        "baseline": {field: before[field] for field in summary_fields},
        "current": {field: after[field] for field in summary_fields},
        "added_events": len(current_events) - len(baseline_events),
        "changed_cases": changed_cases,
    }
    if include_actions:
        comparison["new_actions"] = current_events[len(baseline_events) :]
    return comparison


def comparison_receipt(comparison: dict[str, Any]) -> dict[str, Any]:
    """Record the comparison fields that can be reproduced from the two deliveries."""
    snapshot_fields = ("bundle_sha256", "events", "counts")
    return {
        "format": COMPARISON_RECEIPT_FORMAT,
        "source": comparison["source"],
        "baseline": {field: comparison["baseline"][field] for field in snapshot_fields},
        "current": {field: comparison["current"][field] for field in snapshot_fields},
        "added_events": comparison["added_events"],
        "changed_cases": comparison["changed_cases"],
    }


def verify_comparison_receipt(path: Path, comparison: dict[str, Any]) -> None:
    """Check a saved receipt against a freshly replayed comparison."""
    receipt = parse_json(path.read_bytes(), "comparison receipt")
    expected = comparison_receipt(comparison)
    # JSON text comparison distinguishes integers from booleans and floats.
    if json.dumps(receipt, sort_keys=True) != json.dumps(expected, sort_keys=True):
        raise DataContractError("Comparison receipt does not match the verified deliveries")

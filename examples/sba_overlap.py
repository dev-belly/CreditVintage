"""Recount common loans using the published SBA scores and Python's standard library."""

import argparse
import csv
import sys
from pathlib import Path

BUDGETS = (500, 1000, 2000)


def compare(path: Path) -> list[tuple[int, int, int, int]]:
    """Return slots, shared IDs, and the selected/total counts at the calibrated cutoff."""
    scores: dict[str, tuple[float, float]] = {}
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source, strict=True)
        columns = reader.fieldnames or []
        if any(columns.count(name) != 1 for name in ("record_id", "logistic", "isotonic")):
            raise ValueError("Expected record_id, logistic and isotonic columns exactly once")
        for row in reader:
            if None in row or None in row.values():
                raise ValueError(f"Unexpected column count at line {reader.line_num}")
            key = row["record_id"]
            if not key.strip() or key in scores:
                raise ValueError(f"Empty or duplicate record ID at line {reader.line_num}")
            raw, calibrated = float(row["logistic"]), float(row["isotonic"])
            if not (0 <= raw <= 1 and 0 <= calibrated <= 1):
                raise ValueError(f"Invalid probability at line {reader.line_num}")
            scores[key] = raw, calibrated

    if len(scores) != 10_000:
        raise ValueError("Expected the 10,000 held-out SBA records")
    # Rank independently. A tie uses the same ID order as the browser's default.
    a = sorted(scores, key=lambda key: (-scores[key][0], key))
    b = sorted(scores, key=lambda key: (-scores[key][1], key))
    result = []
    for slots in BUDGETS:
        shared = len(set(a[:slots]).intersection(b[:slots]))
        cutoff = scores[b[slots - 1]][1]
        selected = sum(scores[key][1] == cutoff for key in b[:slots])
        tied = sum(pair[1] == cutoff for pair in scores.values())
        result.append((slots, shared, selected, tied))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("predictions", type=Path, help="SBA predictions.csv")
    try:
        rows = compare(parser.parse_args().predictions)
    except (OSError, ValueError, csv.Error) as exc:
        parser.error(str(exc))
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(("slots", "shared", "selected_at_cutoff", "tied_at_cutoff"))
    writer.writerows(rows)

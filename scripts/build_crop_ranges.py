"""Build per-crop usual ranges (5th to 95th percentile) from crop_recommendation.csv."""

from __future__ import annotations

import collections
import csv
import json
from pathlib import Path

FEATURES = ("N", "P", "K", "temperature", "humidity", "ph", "rainfall")


def percentile(sorted_vals: list[float], q: float) -> float:
    if not sorted_vals:
        raise ValueError("empty series")
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    pos = q * (len(sorted_vals) - 1)
    lo = int(pos)
    hi = min(lo + 1, len(sorted_vals) - 1)
    frac = pos - lo
    return sorted_vals[lo] + frac * (sorted_vals[hi] - sorted_vals[lo])


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    csv_path = root / "data" / "raw" / "crop_recommendation.csv"
    out_path = root / "frontend" / "src" / "lib" / "cropRanges.json"

    grouped: dict[str, dict[str, list[float]]] = collections.defaultdict(
        lambda: {feat: [] for feat in FEATURES}
    )
    with csv_path.open(newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            crop = row["label"].strip()
            for feat in FEATURES:
                grouped[crop][feat].append(float(row[feat]))

    ranges: dict[str, dict[str, list[float]]] = {}
    for crop in sorted(grouped):
        ranges[crop] = {}
        for feat in FEATURES:
            vals = sorted(grouped[crop][feat])
            p5 = round(percentile(vals, 0.05), 1)
            p95 = round(percentile(vals, 0.95), 1)
            ranges[crop][feat] = [p5, p95]

    out_path.write_text(json.dumps(ranges, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(ranges)} crop ranges to {out_path}")


if __name__ == "__main__":
    main()

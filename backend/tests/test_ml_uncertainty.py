"""Entropy normalization, abstention reasons, reliability bands and calibration fallback."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.ml.uncertainty import assess_uncertainty, calibrate, normalized_entropy  # noqa: E402

BANDS = {
    "high": {"min_prob": 0.85, "max_entropy": 0.25, "min_observed_ratio": 0.7},
    "medium": {"min_prob": 0.55, "max_entropy": 0.55, "min_observed_ratio": 0.4},
    "low": {"min_prob": 0.0, "max_entropy": 1.0, "min_observed_ratio": 0.0},
}


def test_normalized_entropy_bounds() -> None:
    assert np.isclose(normalized_entropy(np.ones(4) / 4), 1.0)
    assert np.isclose(normalized_entropy(np.array([1.0, 0.0, 0.0, 0.0])), 0.0)


def test_abstention_reasons_and_bands() -> None:
    proba = np.array([0.9, 0.05, 0.05, 0.0])
    abstained, reason, info = assess_uncertainty(proba, 0, 0, 7, 0.5, 0.8, 3, BANDS)
    assert abstained and reason == "all_features_missing"
    assert info.reliability_level == "insufficient"

    abstained, reason, _ = assess_uncertainty(proba, 7, 0, 7, 0.95, 0.8, 3, BANDS)
    assert abstained and reason == "low_confidence"

    confident = np.array([0.99, 0.005, 0.005, 0.0])
    abstained, reason, info = assess_uncertainty(confident, 7, 0, 7, 0.5, 0.8, 3, BANDS)
    assert not abstained and reason is None
    assert info.reliability_level == "high"


def test_calibration_feasible_and_fallback() -> None:
    rng = np.random.default_rng(0)
    n = 300
    P = np.full((n, 4), 0.01)
    P[:, 0] = 0.97
    counts = np.full(n, 7)
    y = np.zeros(n, dtype=int)
    result = calibrate(P, counts, y, 3)
    assert result.warning is None
    assert 0.0 <= result.tau <= 0.95 and 0.0 <= result.eps <= 1.0

    flat = np.full((n, 4), 0.25)
    fallback = calibrate(flat, counts, rng.integers(0, 4, n), 3)
    assert fallback.warning is not None

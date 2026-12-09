"""ImputerBank fits on train and returns (X_imputed, is_estimated) only."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.ml.imputers import ImputerBank  # noqa: E402

X_TRAIN = np.array([[1.0, 2.0, 3.0], [2.0, 4.0, 6.0], [3.0, 6.0, 9.0], [4.0, 8.0, 12.0]])


def test_mean_median_knn_fill_masked_cells() -> None:
    bank = ImputerBank().fit(X_TRAIN, seed=42)
    X_masked = np.array([[np.nan, 4.0, np.nan]])
    missing = np.array([[True, False, True]])
    for strategy in ("mean", "median", "knn"):
        Xi, est = bank.transform(X_masked, missing, strategy)
        assert Xi.shape == (1, 3)
        assert np.isfinite(Xi).all()
        assert est.tolist() == [[True, False, True]]
    mean_X, _ = bank.transform(X_masked, missing, "mean")
    assert np.isclose(mean_X[0, 0], X_TRAIN[:, 0].mean())
    assert np.isclose(bank.train_std[0], X_TRAIN[:, 0].std())


def test_available_only_is_passthrough() -> None:
    bank = ImputerBank().fit(X_TRAIN)
    X_masked = np.array([[np.nan, 4.0, 6.0]])
    missing = np.array([[True, False, False]])
    Xi, est = bank.transform(X_masked, missing, "available_only")
    assert np.isnan(Xi[0, 0])
    assert not est.any()


def test_non_finite_values_are_treated_as_missing() -> None:
    bank = ImputerBank().fit(X_TRAIN)
    Xi, est = bank.transform(np.array([[np.inf, 4.0, 6.0]]), np.zeros((1, 3), dtype=bool), "mean")
    assert est[0, 0]
    assert np.isfinite(Xi[0, 0])

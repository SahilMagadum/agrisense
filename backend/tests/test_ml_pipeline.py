"""Deterministic splits, dataset hashing and the frozen 'auto' strategy rule."""

from __future__ import annotations

import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.ml.classifier import predict_tabular  # noqa: E402
from app.ml.data import get_splits  # noqa: E402

CLASSES = [f"crop_{i:02d}" for i in range(22)]


def _write_csv(root: Path) -> None:
    frame = pd.DataFrame(
        {
            "N": np.tile(np.arange(10, dtype=float), 22) + 20,
            "P": 30.0,
            "K": 40.0,
            "temperature": 25.0,
            "humidity": 70.0,
            "ph": 6.5,
            "rainfall": 150.0,
            "label": np.repeat(CLASSES, 10),
        }
    )
    path = root / "data" / "raw" / "crop_recommendation.csv"
    path.parent.mkdir(parents=True, exist_ok=True)
    frame.to_csv(path, index=False)


def test_get_splits_is_deterministic_and_stratified(tmp_path: Path) -> None:
    _write_csv(tmp_path)
    cfg = {"root": str(tmp_path), "validation": {"split": {"train": 0.70, "val": 0.15, "test": 0.15}}}
    first = get_splits(cfg, seed=42)
    second = get_splits(cfg, seed=42)
    assert len(first.X_train) == 154
    assert len(first.X_val) + len(first.X_test) == 66  # stratification may shift 33/33 to 32/34
    assert first.feature_names == ["N", "P", "K", "temperature", "humidity", "ph", "rainfall"]
    assert first.class_names == CLASSES
    assert first.train_split_hash == second.train_split_hash
    assert first.dataset_sha256 == second.dataset_sha256
    assert np.array_equal(first.y_test, second.y_test)


def _fake_bundle(subset_result=np.array([0.2, 0.8])) -> SimpleNamespace:
    imputer = SimpleNamespace(
        transform=lambda X, M, strategy: (np.nan_to_num(X, nan=1.0), M)
    )
    rf = SimpleNamespace(predict_proba=lambda X: np.array([[0.9, 0.1]]))
    subset = SimpleNamespace(predict=lambda x, obs: subset_result)
    return SimpleNamespace(
        feature_names=["f0", "f1", "f2", "f3", "f4", "f5", "f6"],
        imputer_bank=imputer,
        rf_complete=rf,
        subset_bank=subset,
    )


def test_auto_resolves_by_observed_ratio() -> None:
    bundle = _fake_bundle()
    x = np.ones(7)
    mostly_observed = np.array([True, True, True, True, False, False, False])
    proba, used = predict_tabular(bundle, x, mostly_observed, "auto")
    assert used == "knn"
    assert np.allclose(proba, [0.9, 0.1])

    few_observed = np.array([True, True, False, False, False, False, False])
    proba, used = predict_tabular(bundle, x, few_observed, "auto")
    assert used == "available_only"
    assert np.allclose(proba, [0.2, 0.8])


def test_auto_falls_back_to_median_when_subset_missing() -> None:
    bundle = _fake_bundle(subset_result=None)
    few_observed = np.array([True, True, False, False, False, False, False])
    proba, used = predict_tabular(bundle, np.ones(7), few_observed, "auto")
    assert used == "median"
    assert np.allclose(proba, [0.9, 0.1])

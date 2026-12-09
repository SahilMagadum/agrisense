"""Tabular model bundle: fit-once cache, shared A1–A4 inference entrypoint."""

from __future__ import annotations

import hashlib
import json
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier

from .data import DatasetSplits, get_splits
from .imputers import ImputerBank
from .masking import generate_mask
from .subset_models import SubsetBank
from .uncertainty import CalibrationResult, calibrate

STRATEGIES = ("mean", "median", "knn", "available_only", "auto")
_RF_KEYS = {
    "n_estimators",
    "criterion",
    "max_depth",
    "min_samples_split",
    "min_samples_leaf",
    "max_features",
    "n_jobs",
    "random_state",
}


@dataclass
class TabularBundle:
    rf_complete: RandomForestClassifier
    imputer_bank: ImputerBank
    subset_bank: SubsetBank
    uncertainty_calibrator: CalibrationResult
    feature_importance: dict[str, Any] | None
    clustering: dict[str, Any] | None
    model_version: str
    config_hash: str
    dataset_sha256: str
    train_split_hash: str
    tau: float
    eps: float
    min_features: int
    reliability_bands: dict[str, dict[str, float]]
    class_names: list[str]
    feature_names: list[str]
    calibration_warning: str | None
    fit_ms_by_strategy: dict[str, float]
    seed: int


def config_hash(cfg: Mapping[str, Any]) -> str:
    payload = {k: cfg[k] for k in ("features", "validation", "models") if k in cfg}
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return "sha256:" + hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _rf_params(cfg: Mapping[str, Any], seed: int) -> dict[str, Any]:
    raw = cfg["models"]["tabular"]["random_forest"]
    params = {k: v for k, v in raw.items() if k in _RF_KEYS}
    params["random_state"] = seed
    return params


def _artifact_path(root: Path, digest: str) -> Path:
    return root / "data" / "artifacts" / f"tabular_bundle_{digest.replace('sha256:', '')[:16]}.joblib"


def _build_calibration_set(cfg: Mapping[str, Any], splits: DatasetSplits, bundle: TabularBundle) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    rules = cfg["validation"]
    levels = rules.get("missing_levels", [0, 10, 20, 40, 60, 80])
    mechanisms = rules.get("missing_mechanisms", ["mcar", "whole_feature_dropout"])
    d = len(splits.feature_names)
    y_idx = np.searchsorted(np.array(splits.class_names), splits.y_val)

    probas: list[np.ndarray] = []
    counts: list[int] = []
    truths: list[int] = []
    imputing = ("mean", "median", "knn")
    for mechanism in mechanisms:
        for pct in levels:
            mask, _, _ = generate_mask(len(splits.X_val), d, mechanism, int(pct), 0, bundle.seed + 17)
            X_masked = splits.X_val.copy()
            X_masked[mask] = np.nan
            observed = ~mask
            counts.extend(observed.sum(axis=1).astype(int).tolist() * 4)
            for strategy in imputing:
                X_imputed, _ = bundle.imputer_bank.transform(X_masked, mask, strategy)
                # ONE batched predict_proba call instead of one per row.
                probas.append(np.asarray(bundle.rf_complete.predict_proba(X_imputed), dtype=np.float64))
            probas.append(bundle.subset_bank.predict_batch(X_masked, observed))
            truths.extend(y_idx.tolist() * 4)
    return np.vstack(probas), np.asarray(counts, dtype=int), np.asarray(truths)


def load_or_fit_tabular_bundle(cfg: Mapping[str, Any], force: bool = False) -> TabularBundle:
    """Load the cached bundle or fit all train-only artifacts once and cache them."""
    root = Path(cfg.get("root") or Path(__file__).resolve().parents[3])
    digest = config_hash(cfg)
    artifact = _artifact_path(root, digest)
    if artifact.exists() and not force:
        return joblib.load(artifact)

    seed = int(cfg["validation"]["split"]["seed"])
    started = time.perf_counter()
    splits = get_splits(cfg, seed)
    imputer_bank = ImputerBank().fit(splits.X_train, seed)
    rf_params = _rf_params(cfg, seed)

    shared_start = time.perf_counter()
    rf_complete = RandomForestClassifier(**rf_params).fit(splits.X_train, splits.y_train)
    shared_ms = (time.perf_counter() - shared_start) * 1000.0

    subset_start = time.perf_counter()
    subset_bank = SubsetBank().fit(splits.X_train, splits.y_train, splits.feature_names, seed, rf_params)
    subset_ms = (time.perf_counter() - subset_start) * 1000.0

    min_features = int(cfg["validation"]["abstention"]["min_features"])
    cal_cfg = cfg["models"]["uncertainty"]["calibration"]
    initial = CalibrationResult(
        0.0, 1.0, None, 0, float(cal_cfg["target_selective_accuracy"]), float(cal_cfg["min_coverage"])
    )
    bundle = TabularBundle(
        rf_complete=rf_complete,
        imputer_bank=imputer_bank,
        subset_bank=subset_bank,
        uncertainty_calibrator=initial,
        feature_importance=None,
        clustering=None,
        model_version="tabular-v1.0.0",
        config_hash=digest,
        dataset_sha256=splits.dataset_sha256,
        train_split_hash=splits.train_split_hash,
        tau=0.0,
        eps=1.0,
        min_features=min_features,
        reliability_bands=dict(cfg["models"]["uncertainty"]["reliability_bands"]),
        class_names=splits.class_names,
        feature_names=splits.feature_names,
        calibration_warning=None,
        fit_ms_by_strategy={
            "mean": shared_ms,
            "median": shared_ms,
            "knn": shared_ms,
            "available_only": subset_ms,
            "auto": shared_ms + subset_ms,
        },
        seed=seed,
    )

    P, counts, truths = _build_calibration_set(cfg, splits, bundle)
    result = calibrate(
        P,
        counts,
        truths,
        min_features,
        float(cal_cfg["target_selective_accuracy"]),
        float(cal_cfg["min_coverage"]),
    )
    bundle.uncertainty_calibrator = result
    bundle.tau = result.tau
    bundle.eps = result.eps
    bundle.calibration_warning = result.warning

    bundle.fit_ms_by_strategy["total_fit_ms"] = (time.perf_counter() - started) * 1000.0
    artifact.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, artifact, compress=3)
    return bundle


def predict_tabular(
    bundle: TabularBundle,
    x_vec: np.ndarray,
    observed_mask: np.ndarray,
    strategy: str,
) -> tuple[np.ndarray, str]:
    """Return (probability vector, resolved strategy); never returns 'auto'."""
    if strategy not in STRATEGIES:
        raise ValueError(f"Unknown strategy {strategy!r}; expected {STRATEGIES}")
    x = np.asarray(x_vec, dtype=np.float64).reshape(-1)
    observed = np.asarray(observed_mask, dtype=bool).reshape(-1)
    if len(x) != len(bundle.feature_names) or len(observed) != len(x):
        raise ValueError("x_vec and observed_mask must match the bundle's feature count")
    missing = ~observed
    x[missing] = np.nan

    resolved = strategy
    if strategy == "auto":
        ratio = float(observed.sum()) / float(len(x)) if len(x) else 0.0
        resolved = "knn" if ratio >= 0.5 else "available_only"

    if resolved in ("mean", "median", "knn"):
        X_imputed, _ = bundle.imputer_bank.transform(x[None, :], missing[None, :], resolved)
        proba = np.asarray(bundle.rf_complete.predict_proba(X_imputed)[0], dtype=np.float64)
        return proba, resolved

    proba = bundle.subset_bank.predict(x, observed)
    if proba is None:
        X_imputed, _ = bundle.imputer_bank.transform(x[None, :], missing[None, :], "median")
        return np.asarray(bundle.rf_complete.predict_proba(X_imputed)[0], dtype=np.float64), "median"
    return proba, "available_only"

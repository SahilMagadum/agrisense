"""Benchmark orchestration across missing levels, algorithms and repeats.

Every mask is generated once per (mechanism, pct, repeat, seed) and shared by all
algorithms. Train-time artifacts are read from the cached bundle, never refitted here.
"""

from __future__ import annotations

import math
import time
from typing import Any, Callable, Mapping

import numpy as np

from .classifier import TabularBundle, load_or_fit_tabular_bundle
from .data import get_splits, load_configs
from .masking import generate_mask
from .metrics import classification_metrics, imputation_rmse, selective_metrics

IMPUTING = ("mean", "median", "knn")


def _request_dict(config: Any) -> dict[str, Any]:
    if hasattr(config, "model_dump"):
        return dict(config.model_dump(mode="json"))
    if isinstance(config, Mapping):
        return dict(config)
    raise TypeError("config must be an ExperimentCreateRequest or a dict")


def run_experiment(
    config: Any,
    progress_cb: Callable[[int, int], None] | None = None,
    bundle: TabularBundle | None = None,
) -> list[dict[str, Any]]:
    req = _request_dict(config)
    cfg = load_configs()
    if bundle is None:
        bundle = load_or_fit_tabular_bundle(cfg)

    seed = int(req.get("seed", cfg["validation"]["split"]["seed"]))
    splits = get_splits(cfg, seed)
    levels = [int(v) for v in req.get("missing_levels", cfg["validation"]["missing_levels"])]
    algorithms = list(req.get("algorithms", cfg["validation"]["experiments"]["algorithms"]))
    repeats = int(req.get("n_repeats", cfg["validation"]["experiments"]["n_repeats_default"]))
    mechanism = str(req.get("mechanism", "mcar"))
    d = len(splits.feature_names)
    n_rows = len(splits.X_test)
    total = len(levels) * len(algorithms) * repeats
    class_arr = np.array(splits.class_names)
    rows: list[dict[str, Any]] = []

    for repeat in range(repeats):
        for pct in levels:
            missing_mask, _, effective = generate_mask(n_rows, d, mechanism, pct, repeat, seed)
            X_masked = splits.X_test.copy()
            X_masked[missing_mask] = np.nan
            observed_all = ~missing_mask

            imputed_cache: dict[str, np.ndarray] = {}
            for strategy in IMPUTING:
                if strategy in algorithms:
                    imputed_cache[strategy], _ = bundle.imputer_bank.transform(
                        X_masked, missing_mask, strategy
                    )

            for algo in algorithms:
                started = time.perf_counter()
                if algo in IMPUTING:
                    # One imputer transform + one RF predict for the whole test split.
                    P = np.asarray(
                        bundle.rf_complete.predict_proba(imputed_cache[algo]), dtype=np.float64
                    )
                else:
                    # One predict_proba call per distinct subset bitmask.
                    P = bundle.subset_bank.predict_batch(X_masked, observed_all)

                observed_counts = observed_all.sum(axis=1)
                p_clipped = np.clip(P, 1e-12, 1.0)
                entropies = -np.sum(p_clipped * np.log(p_clipped), axis=1) / math.log(P.shape[1])
                top2 = np.partition(P, -2, axis=1)[:, -2:] if P.shape[1] >= 2 else P
                margins = (top2[:, -1] - top2[:, -2]) if P.shape[1] >= 2 else np.zeros(n_rows)
                max_probs = P.max(axis=1)
                abstained = (
                    (observed_counts <= 0)
                    | (observed_counts < int(bundle.min_features))
                    | (max_probs < float(bundle.tau))
                    | (entropies > float(bundle.eps))
                )

                y_pred = class_arr[P.argmax(axis=1)]
                cls = classification_metrics(splits.y_test, y_pred, splits.class_names)
                coverage, selective, abstain_rate = selective_metrics(
                    abstained, y_pred == splits.y_test
                )
                rmse = (
                    imputation_rmse(
                        splits.X_test,
                        imputed_cache[algo],
                        missing_mask,
                        bundle.imputer_bank.train_std,
                    )
                    if algo in IMPUTING and algo in imputed_cache
                    else None
                )
                infer_ms = (time.perf_counter() - started) * 1000.0
                rows.append(
                    {
                        "missing_pct": int(pct),
                        "effective_missing_pct": float(effective),
                        "algorithm": algo,
                        "repeat": int(repeat),
                        "accuracy": cls["accuracy"],
                        "precision_macro": cls["precision_macro"],
                        "recall_macro": cls["recall_macro"],
                        "f1_macro": cls["f1_macro"],
                        "imputation_rmse": rmse,
                        "fit_ms": float(bundle.fit_ms_by_strategy.get(algo, 0.0)),
                        "infer_ms": float(infer_ms),
                        "mean_entropy": float(np.mean(entropies)) if len(entropies) else 0.0,
                        "mean_margin": float(np.mean(margins)) if len(margins) else 0.0,
                        "coverage": coverage,
                        "selective_accuracy": selective,
                        "abstain_rate": abstain_rate,
                    }
                )
                if progress_cb is not None:
                    progress_cb(len(rows), total)

    return rows

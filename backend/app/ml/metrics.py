"""Evaluation metrics: classification, imputation RMSE, coverage and selective accuracy."""

from __future__ import annotations

import numpy as np
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score


def classification_metrics(
    y_true: np.ndarray, y_pred: np.ndarray, labels: list[str]
) -> dict[str, float]:
    return {
        "accuracy": float(accuracy_score(y_true, y_pred)),
        "precision_macro": float(precision_score(y_true, y_pred, labels=labels, average="macro", zero_division=0)),
        "recall_macro": float(recall_score(y_true, y_pred, labels=labels, average="macro", zero_division=0)),
        "f1_macro": float(f1_score(y_true, y_pred, labels=labels, average="macro", zero_division=0)),
    }


def imputation_rmse(
    X_true: np.ndarray,
    X_imputed: np.ndarray,
    missing_mask: np.ndarray,
    train_std: np.ndarray,
) -> float | None:
    """RMSE over masked cells only, in z-score units from TRAIN std."""
    truth = np.asarray(X_true, dtype=np.float64)
    imputed = np.asarray(X_imputed, dtype=np.float64)
    mask = np.asarray(missing_mask, dtype=bool)
    if not mask.any():
        return None
    diff = (truth - imputed) / np.asarray(train_std, dtype=np.float64)
    return float(np.sqrt(np.mean(np.square(diff[mask]))))


def selective_metrics(
    abstained: np.ndarray, correct: np.ndarray
) -> tuple[float, float, float]:
    """Return (coverage, selective_accuracy, abstain_rate)."""
    flags = np.asarray(abstained, dtype=bool)
    ok = np.asarray(correct, dtype=bool)
    coverage = float((~flags).mean()) if len(flags) else 0.0
    selective = float(ok[~flags].mean()) if (~flags).any() else 0.0
    return coverage, selective, float(flags.mean()) if len(flags) else 0.0

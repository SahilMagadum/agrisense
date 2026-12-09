"""A1 mean, A2 median and A3 distance-weighted KNN imputers, fitted on train only.

``transform`` accepts a masked matrix (NaN at missing cells) plus a boolean
``missing_mask`` (True = missing) and returns ``(X_imputed, is_estimated)``.
The caller retains the mask; it is deliberately not echoed back.
"""

from __future__ import annotations

import numpy as np
from sklearn.impute import KNNImputer, SimpleImputer
from sklearn.preprocessing import StandardScaler

STRATEGIES = ("mean", "median", "knn", "available_only")
METHOD_LABELS = {
    "mean": "mean_impute",
    "median": "median_impute",
    "knn": "knn_impute_k5",
    "available_only": "available_only",
}


class ImputerBank:
    """Train-time imputation state shared by all missing levels and repeats."""

    def fit(self, X_train: np.ndarray, seed: int = 42) -> "ImputerBank":
        X = np.asarray(X_train, dtype=np.float64)
        self.mean = SimpleImputer(strategy="mean").fit(X)
        self.median = SimpleImputer(strategy="median").fit(X)
        self.scaler = StandardScaler().fit(X)
        # nan_euclidean distance divides by the number of overlapping observed features,
        # which is the overlap-normalized distance specified in ALGORITHMS.md.
        self.knn = KNNImputer(n_neighbors=5, weights="distance", metric="nan_euclidean").fit(
            self.scaler.transform(X)
        )
        std = np.asarray(X, dtype=np.float64).std(axis=0)
        self.train_std = np.where(std > 0, std, 1.0)
        self.n_features = X.shape[1]
        self.seed = int(seed)
        return self

    def transform(
        self, X_masked: np.ndarray, missing_mask: np.ndarray, strategy: str
    ) -> tuple[np.ndarray, np.ndarray]:
        if strategy not in STRATEGIES:
            raise ValueError(f"Unknown strategy {strategy!r}; expected {STRATEGIES}")
        raw = np.asarray(X_masked, dtype=np.float64)
        X = raw.copy()
        invalid = ~np.isfinite(raw)
        missing = np.asarray(missing_mask, dtype=bool) | invalid
        X[missing] = np.nan

        if strategy == "available_only":
            return X, np.zeros_like(missing, dtype=bool)
        if strategy in ("mean", "median"):
            imputer = self.mean if strategy == "mean" else self.median
            X_imputed = imputer.transform(X)
        else:
            X_imputed = self.scaler.inverse_transform(self.knn.transform(self.scaler.transform(X)))
        return X_imputed, missing.copy()


def method_label(strategy: str) -> str:
    """Canonical fields_report.method value for an imputation strategy."""
    return METHOD_LABELS.get(strategy, strategy)

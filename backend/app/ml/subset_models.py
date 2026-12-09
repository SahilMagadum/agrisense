"""A4 available-only RandomForest bank: one forest per non-empty feature subset.

There are 2^d - 1 = 127 forests for d = 7. They are fitted once per (seed, train split)
and reused across all missing levels and repeats. An all-missing row returns the class
prior; the caller forces abstention through the uncertainty gate.
"""

from __future__ import annotations

import numpy as np
from sklearn.ensemble import RandomForestClassifier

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


class SubsetBank:
    def fit(
        self,
        X_train: np.ndarray,
        y_train: np.ndarray,
        feature_names: list[str],
        seed: int,
        rf_params: dict,
    ) -> "SubsetBank":
        X = np.asarray(X_train, dtype=np.float64)
        y = np.asarray(y_train)
        self.feature_names = list(feature_names)
        self.class_names = sorted(np.unique(y).tolist())
        counts = np.array([(y == c).sum() for c in self.class_names], dtype=np.float64)
        self.class_prior = counts / counts.sum()
        params = {k: v for k, v in rf_params.items() if k in _RF_KEYS}
        params.pop("random_state", None)
        self.forests: dict[int, RandomForestClassifier] = {}
        d = X.shape[1]
        for mask in range(1, 1 << d):
            columns = [j for j in range(d) if mask & (1 << j)]
            model = RandomForestClassifier(**params, random_state=int(seed) + mask)
            model.fit(X[:, columns], y)
            self.forests[mask] = model
        self.n_models = len(self.forests)
        return self

    def _cols_for(self, mask: int) -> list[int]:
        cache = getattr(self, "_mask_cols", None)
        if cache is None:
            cache = {}
            self._mask_cols = cache
        cols = cache.get(mask)
        if cols is None:
            cols = [j for j in range(len(self.feature_names)) if mask & (1 << j)]
            cache[mask] = cols
        return cols

    def mask_from_observed(self, observed_mask: np.ndarray) -> int:
        observed = np.asarray(observed_mask, dtype=bool)
        return int(sum((1 << j) for j, flag in enumerate(observed) if flag))

    def predict(self, x_vec: np.ndarray, observed_mask: np.ndarray) -> np.ndarray | None:
        """Return 1-D probabilities, or None if the requested subset model does not exist."""
        mask = self.mask_from_observed(observed_mask)
        if mask == 0:
            return self.class_prior.copy()
        model = self.forests.get(mask)
        if model is None:
            return None
        x = np.asarray(x_vec, dtype=np.float64)[None, :]
        cols = self._cols_for(mask)
        return _aligned_proba(model, x[:, cols], self.class_names)[0]

    def predict_batch(self, X: np.ndarray, observed: np.ndarray) -> np.ndarray:
        """Vectorized inference: one predict_proba call per distinct subset bitmask."""
        values = np.asarray(X, dtype=np.float64)
        obs = np.asarray(observed, dtype=bool)
        out = np.zeros((len(values), len(self.class_names)), dtype=np.float64)
        if len(obs) == 0:
            return out
        bit_weights = 1 << np.arange(obs.shape[1], dtype=np.int64)
        masks = obs @ bit_weights
        for mask in np.unique(masks):
            mask_int = int(mask)
            indices = np.flatnonzero(masks == mask_int)
            model = self.forests.get(mask_int)
            if mask_int == 0 or model is None:
                out[indices] = self.class_prior
                continue
            cols = self._cols_for(mask_int)
            out[indices] = _aligned_proba(model, values[indices][:, cols], self.class_names)
        return out


def _aligned_proba(model: RandomForestClassifier, X: np.ndarray, class_names: list[str]) -> np.ndarray:
    """predict_proba reindexed to the bundle's canonical class order."""
    proba = np.asarray(model.predict_proba(X), dtype=np.float64)
    col_idx = getattr(model, "_agrisense_col_idx", None)
    if col_idx is None:
        if np.array_equal(np.asarray(model.classes_), np.asarray(class_names)):
            model._agrisense_col_idx = ()
            return proba
        col_idx = tuple(list(model.classes_).index(name) for name in class_names)
        model._agrisense_col_idx = col_idx
    if col_idx == ():
        return proba
    return proba[:, list(col_idx)]

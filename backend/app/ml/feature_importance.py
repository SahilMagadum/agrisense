"""RF impurity importance + permutation importance + mutual information."""

from __future__ import annotations

import numpy as np
from sklearn.feature_selection import mutual_info_classif
from sklearn.inspection import permutation_importance

from .data import DatasetSplits


def compute_feature_importance(bundle: object, splits: DatasetSplits) -> dict:
    rf = bundle.rf_complete  # type: ignore[attr-defined]
    names = list(bundle.feature_names)  # type: ignore[attr-defined]
    seed = int(bundle.seed)  # type: ignore[attr-defined]

    perm = permutation_importance(
        rf,
        splits.X_val,
        splits.y_val,
        n_repeats=10,
        scoring="f1_macro",
        random_state=seed,
        n_jobs=1,
    )
    encoded = np.searchsorted(np.array(splits.class_names), splits.y_train)
    mi = mutual_info_classif(splits.X_train, encoded, random_state=seed)

    return {
        "model_version": bundle.model_version,  # type: ignore[attr-defined]
        "computed": True,
        "features": [
            {
                "name": name,
                "rf_importance": float(rf.feature_importances_[idx]),
                "permutation_importance_mean": float(perm.importances_mean[idx]),
                "permutation_importance_std": float(perm.importances_std[idx]),
                "mutual_information": float(mi[idx]),
            }
            for idx, name in enumerate(names)
        ],
    }

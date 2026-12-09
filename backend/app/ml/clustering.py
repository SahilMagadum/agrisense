"""KMeans over k=2..10 with silhouette selection and a meaningfulness guard."""

from __future__ import annotations

import numpy as np
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

from .data import DatasetSplits


def compute_clusters(
    splits: DatasetSplits,
    k_range: tuple[int, int] = (2, 10),
    threshold: float = 0.25,
    seed: int = 42,
) -> dict:
    scaler = StandardScaler().fit(splits.X_train)
    Z = scaler.transform(splits.X_train)
    best_k: int | None = None
    best_score = -1.0
    candidates: list[dict] = []
    best_labels: np.ndarray | None = None
    best_centers: np.ndarray | None = None

    for k in range(int(k_range[0]), int(k_range[1]) + 1):
        if k >= len(Z):
            break
        model = KMeans(n_clusters=k, random_state=seed, n_init=10).fit(Z)
        labels = model.labels_
        score = float(silhouette_score(Z, labels)) if 1 < k < len(Z) else 0.0
        candidates.append({"k": k, "silhouette": score})
        if score > best_score:
            best_score, best_k = score, k
            best_labels, best_centers = labels, model.cluster_centers_

    if best_k is None or best_score < threshold or best_labels is None or best_centers is None:
        return {
            "computed": True,
            "meaningful": False,
            "silhouette_threshold": float(threshold),
            "best_k": best_k,
            "best_silhouette": best_score if best_k is not None else None,
            "message": "not supported by data",
            "candidates": candidates,
            "clusters": [],
        }

    centers = scaler.inverse_transform(best_centers)
    clusters = []
    for cid in range(best_k):
        members = best_labels == cid
        counts: dict[str, int] = {}
        for crop in splits.y_train[members]:
            counts[str(crop)] = counts.get(str(crop), 0) + 1
        top = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:3]
        clusters.append(
            {
                "cluster_id": cid,
                "size": int(members.sum()),
                "top_crops": [crop for crop, _ in top],
                "centroid": {name: float(centers[cid, j]) for j, name in enumerate(splits.feature_names)},
            }
        )
    return {
        "computed": True,
        "meaningful": True,
        "silhouette_threshold": float(threshold),
        "best_k": best_k,
        "best_silhouette": float(best_score),
        "message": "",
        "candidates": candidates,
        "clusters": clusters,
    }

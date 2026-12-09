"""Deterministic MCAR and whole-feature dropout mask generators.

A mask is a boolean ndarray with the same shape as X where ``True`` means MISSING.
Masks are generated once per (mechanism, missing_pct, repeat, seed) and shared by A1–A4.
"""

from __future__ import annotations

import math
import zlib

import numpy as np

MECHANISMS = ("mcar", "whole_feature_dropout")
ALLOWED_LEVELS = (0, 10, 20, 40, 60, 80)
# ceil(pct/100 * d) for d = 7 — frozen in validation_rules.yaml:feature_dropout_k.
DROPOUT_K = {0: 0, 10: 1, 20: 2, 40: 3, 60: 5, 80: 6}


def _k_for_dropout(missing_pct: int, n_features: int) -> int:
    if missing_pct in DROPOUT_K and n_features == 7:
        return DROPOUT_K[missing_pct]
    return min(n_features, int(math.ceil(missing_pct / 100.0 * n_features)))


def generate_mask(
    n_rows: int,
    n_features: int,
    mechanism: str,
    missing_pct: int,
    repeat: int,
    seed: int,
) -> tuple[np.ndarray, float, float]:
    """Return ``(missing_mask, nominal_pct, effective_pct)``; mask True = MISSING."""
    if mechanism not in MECHANISMS:
        raise ValueError(f"Unknown mechanism {mechanism!r}; expected {MECHANISMS}")
    if missing_pct not in ALLOWED_LEVELS:
        raise ValueError(f"missing_pct must be one of {ALLOWED_LEVELS}")
    if n_rows < 0 or n_features <= 0:
        raise ValueError("n_rows must be >= 0 and n_features > 0")

    nominal = float(missing_pct)
    seed_sequence = np.random.SeedSequence(
        [int(seed), int(repeat), int(missing_pct), zlib.crc32(mechanism.encode("utf-8"))]
    )
    rng = np.random.default_rng(seed_sequence)

    if missing_pct == 0 or n_rows == 0:
        return np.zeros((n_rows, n_features), dtype=bool), nominal, 0.0

    if mechanism == "mcar":
        mask = rng.random((n_rows, n_features)) < (missing_pct / 100.0)
        effective = float(mask.mean() * 100.0)
    else:
        k = _k_for_dropout(missing_pct, n_features)
        columns = rng.choice(n_features, size=k, replace=False) if k else np.array([], dtype=int)
        mask = np.zeros((n_rows, n_features), dtype=bool)
        if k:
            mask[:, columns] = True
        effective = float(k / n_features * 100.0)
    return mask, nominal, effective


def mask_manifest_key(mechanism: str, missing_pct: int, repeat: int, seed: int) -> tuple[str, int, int, int]:
    """Stable cache key for one shared mask realization."""
    return (mechanism, int(missing_pct), int(repeat), int(seed))

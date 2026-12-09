"""Deterministic masking semantics (True = missing) and frozen dropout k mapping."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.ml.masking import DROPOUT_K, generate_mask, mask_manifest_key  # noqa: E402


def test_dropout_k_mapping_and_effective_pct() -> None:
    for pct, k in DROPOUT_K.items():
        mask, nominal, effective = generate_mask(50, 7, "whole_feature_dropout", pct, 0, 42)
        assert nominal == pct
        assert mask.shape == (50, 7)
        assert mask.dtype == bool
        dropped = np.where(mask.all(axis=0))[0]
        assert len(dropped) == k
        assert np.isclose(effective, k / 7 * 100)


def test_masks_are_deterministic_and_repeat_varies() -> None:
    args = (100, 7, "mcar", 40, 0, 42)
    first, _, _ = generate_mask(*args)
    second, _, _ = generate_mask(*args)
    assert np.array_equal(first, second)
    third, _, _ = generate_mask(100, 7, "mcar", 40, 1, 42)
    assert not np.array_equal(first, third)
    assert mask_manifest_key("mcar", 40, 0, 42) == ("mcar", 40, 0, 42)


def test_zero_level_has_no_mask() -> None:
    mask, nominal, effective = generate_mask(20, 7, "mcar", 0, 0, 42)
    assert not mask.any()
    assert nominal == 0
    assert effective == 0


def test_invalid_inputs_are_rejected() -> None:
    for kwargs in ({"mechanism": "bad"}, {"missing_pct": 15}):
        params = {"n_rows": 10, "n_features": 7, "mechanism": "mcar", "missing_pct": 10, "repeat": 0, "seed": 1}
        params.update(kwargs)
        try:
            generate_mask(**params)
        except ValueError:
            pass
        else:
            raise AssertionError(f"expected ValueError for {kwargs}")

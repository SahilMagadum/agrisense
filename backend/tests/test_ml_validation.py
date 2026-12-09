"""Validation flags, observed-mask polarity and post-imputation fields_report."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.ml.validation import build_fields_report, prepare_model_vector, validate_fields  # noqa: E402

FEATURES = {
    "features": [
        {"name": "N", "min": 0, "max": 140, "used_by_model": True},
        {"name": "ph", "min": 3.5, "max": 9.5, "used_by_model": True},
        {"name": "soil_moisture", "min": 0, "max": 100, "used_by_model": False},
    ],
    "model_features": ["N", "ph"],
}
RULES = {"stale_threshold_minutes": 1440, "treat_unreliable_as_missing": True}


def test_validate_fields_issue_enum() -> None:
    fields = {
        "N": {"value": 500, "status": "provided"},
        "ph": {"value": "abc", "status": "provided"},
        "extra": {"value": 1, "status": "provided"},
    }
    valid, flags = validate_fields(fields, FEATURES, RULES)
    issues = {f.issue.value for f in flags}
    assert not valid
    assert {"out_of_range", "non_numeric", "unknown_field", "missing"} <= issues


def test_prepare_model_vector_observed_polarity() -> None:
    fields = {
        "N": {"value": 90, "status": "provided"},
        "ph": {"value": 6.5, "status": "unreliable"},
        "soil_moisture": {"value": 22, "status": "provided"},
    }
    x, observed, report = prepare_model_vector(fields, FEATURES, RULES, treat_unreliable_as_missing=True)
    assert x.shape == (2,) and observed.tolist() == [True, False]
    assert np.isnan(x[1])
    assert report[0]["method"] == "observed"
    assert report[1]["method"] == "unreliable"
    assert report[-1]["method"] == "not_used_by_model"


def test_build_fields_report_fills_estimated_value() -> None:
    fields = {"N": {"value": None, "status": "missing"}, "ph": {"value": 6.5, "status": "provided"}}
    _, _, raw = prepare_model_vector(fields, FEATURES, RULES)
    X_imputed = np.array([[53.2, 6.5]])
    is_estimated = np.array([[True, False]])
    missing = np.array([[True, False]])
    out = build_fields_report(raw, X_imputed, is_estimated, missing, "mean_impute")
    assert out[0]["used_value"] == 53.2
    assert out[0]["is_estimated"] is True
    assert out[0]["method"] == "mean_impute"
    assert out[1]["is_estimated"] is False

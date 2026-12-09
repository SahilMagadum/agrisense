"""Rule-driven sensor validation and model-vector preparation.

Public functions:
  validate_fields(...)      -> (valid: bool, flags: list[ValidationFlag])
  prepare_model_vector(...) -> (x_vec, observed_mask, raw_report)
  build_fields_report(...)  -> list[dict] ready for FieldReportItem

``observed_mask`` is True = observed. ``missing_mask`` is True = missing.
"""

from __future__ import annotations

import math
from typing import Any, Mapping

import numpy as np

from ..schemas import ValidationFlag

ISSUES = ("out_of_range", "non_numeric", "stale", "unreliable", "missing", "unknown_field")
STATUSES = ("provided", "missing", "unreliable")


def _parse_value(value: Any) -> tuple[float | None, bool]:
    """Return (number, parse_ok). Empty string maps to None."""
    if value is None:
        return None, True
    if isinstance(value, str):
        value = value.strip()
        if value == "":
            return None, True
        try:
            value = float(value)
        except ValueError:
            return None, False
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None, False
    if not math.isfinite(number):
        return None, False
    return number, True


def _status(raw: Any) -> str:
    value = raw if isinstance(raw, str) else "provided"
    return value if value in STATUSES else "provided"


def _stale_threshold(rules_cfg: Mapping[str, Any]) -> float:
    return float(rules_cfg.get("stale_threshold_minutes", 1440))


def validate_fields(
    fields_dict: Mapping[str, Any],
    features_cfg: Mapping[str, Any],
    rules_cfg: Mapping[str, Any],
    train_stats: Mapping[str, Any] | None = None,
) -> tuple[bool, list[ValidationFlag]]:
    """Validate every submitted field against the frozen config; any flag makes valid=False."""
    del train_stats  # reserved for future distribution-based checks; unused in v1
    features = features_cfg.get("features", [])
    known = {spec["name"] for spec in features}
    flags: list[ValidationFlag] = []

    for name in fields_dict:
        if name not in known:
            flags.append(
                ValidationFlag(
                    name=str(name),
                    issue="unknown_field",
                    rule="validation_rules.yaml:validate_issues",
                    message=f"Unknown field {name!r}",
                )
            )

    threshold = _stale_threshold(rules_cfg)
    for spec in features:
        name = spec["name"]
        item = fields_dict.get(name)
        if item is None:
            flags.append(
                ValidationFlag(
                    name=name,
                    issue="missing",
                    rule=f"features.yaml:{name}.optional",
                    message="Field is absent",
                )
            )
            continue

        status = _status(item.get("status")) if isinstance(item, Mapping) else "provided"
        value, parse_ok = _parse_value(item.get("value")) if isinstance(item, Mapping) else (None, True)

        if not parse_ok:
            flags.append(
                ValidationFlag(
                    name=name,
                    issue="non_numeric",
                    rule="validation_rules.yaml:numeric.allow_inf_nan",
                    message="Value is not a finite number",
                )
            )
            continue
        if value is None or status == "missing":
            flags.append(
                ValidationFlag(
                    name=name,
                    issue="missing",
                    rule=f"features.yaml:{name}.optional",
                    message="Field marked missing or value is null",
                )
            )
            continue

        if value < float(spec["min"]):
            flags.append(
                ValidationFlag(
                    name=name,
                    issue="out_of_range",
                    rule=f"features.yaml:{name}.min",
                    message=f"Value {value} is below {spec['min']}",
                )
            )
        elif value > float(spec["max"]):
            flags.append(
                ValidationFlag(
                    name=name,
                    issue="out_of_range",
                    rule=f"features.yaml:{name}.max",
                    message=f"Value {value} is above {spec['max']}",
                )
            )

        age = item.get("age_minutes") if isinstance(item, Mapping) else None
        if age is not None and float(age) > threshold:
            flags.append(
                ValidationFlag(
                    name=name,
                    issue="stale",
                    rule="validation_rules.yaml:stale_threshold_minutes",
                    message=f"Measurement age {age} min exceeds threshold {threshold:g} min",
                )
            )
        if status == "unreliable":
            flags.append(
                ValidationFlag(
                    name=name,
                    issue="unreliable",
                    rule="validation_rules.yaml:treat_unreliable_as_missing",
                    message="Sensor reading flagged unreliable",
                )
            )

    return (len(flags) == 0), flags


def prepare_model_vector(
    fields_dict: Mapping[str, Any],
    features_cfg: Mapping[str, Any],
    rules_cfg: Mapping[str, Any],
    treat_unreliable_as_missing: bool = True,
) -> tuple[np.ndarray, np.ndarray, list[dict[str, Any]]]:
    """Build the 7-feature vector; NaN marks unusable model features."""
    specs = features_cfg.get("features", [])
    model_names = [s["name"] for s in specs if s.get("used_by_model")]
    if not model_names:
        model_names = list(features_cfg.get("model_features", []))
    threshold = _stale_threshold(rules_cfg)

    x_vec = np.full(len(model_names), np.nan, dtype=np.float64)
    observed = np.zeros(len(model_names), dtype=bool)
    report: list[dict[str, Any]] = []

    for idx, name in enumerate(model_names):
        item = fields_dict.get(name) or {}
        status = _status(item.get("status")) if isinstance(item, Mapping) else "provided"
        value, parse_ok = _parse_value(item.get("value")) if isinstance(item, Mapping) else (None, True)
        age = item.get("age_minutes") if isinstance(item, Mapping) else None
        reason: str | None = None

        if not parse_ok:
            reason = "non_numeric"
        elif value is None or status == "missing":
            reason = "missing"
        elif status == "unreliable" and treat_unreliable_as_missing:
            reason = "unreliable"
        elif age is not None and float(age) > threshold and treat_unreliable_as_missing:
            reason = "stale"

        if reason is None:
            x_vec[idx] = value  # type: ignore[assignment]
            observed[idx] = True
        report.append(
            {
                "name": name,
                "original_status": status,
                "used_value": value if reason is None else None,
                "is_estimated": False,
                "method": "observed" if reason is None else reason,
            }
        )

    for spec in specs:
        if spec.get("used_by_model"):
            continue
        name = spec["name"]
        item = fields_dict.get(name) or {}
        status = _status(item.get("status")) if isinstance(item, Mapping) else "provided"
        value, parse_ok = _parse_value(item.get("value")) if isinstance(item, Mapping) else (None, True)
        report.append(
            {
                "name": name,
                "original_status": status,
                "used_value": value if parse_ok else None,
                "is_estimated": False,
                "method": "not_used_by_model",
            }
        )
    return x_vec, observed, report


def build_fields_report(
    original_report: list[dict[str, Any]],
    X_imputed: np.ndarray,
    is_estimated: np.ndarray,
    missing_mask: np.ndarray,
    method: str,
) -> list[dict[str, Any]]:
    """Fill used_value/is_estimated for cells that were actually imputed."""
    values = np.asarray(X_imputed, dtype=np.float64)
    if values.ndim == 2:
        values = values[0]
    est = np.asarray(is_estimated, dtype=bool)
    if est.ndim == 2:
        est = est[0]
    missing = np.asarray(missing_mask, dtype=bool)
    if missing.ndim == 2:
        missing = missing[0]

    result: list[dict[str, Any]] = []
    idx = 0
    for item in original_report:
        entry = dict(item)
        if entry.get("method") == "not_used_by_model":
            result.append(entry)
            continue
        was_estimated = bool(est[idx]) if idx < len(est) else bool(missing[idx])
        if was_estimated:
            value = float(values[idx]) if idx < len(values) and math.isfinite(values[idx]) else None
            entry["used_value"] = value
            entry["is_estimated"] = True
            entry["method"] = method
        result.append(entry)
        idx += 1
    return result

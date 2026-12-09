"""Normalized entropy, abstention gate and global (tau, eps) calibration.

One global pair is calibrated on pooled masked validation copies from both mechanisms and
all levels (Prompt 2 C7); the fallback keeps coverage >= min_coverage and persists a warning.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

from ..schemas import UncertaintyInfo

ABSTAIN_REASONS = (
    "insufficient_observed_features",
    "low_confidence",
    "high_entropy",
    "all_features_missing",
)


def normalized_entropy(proba: np.ndarray) -> float:
    p = np.asarray(proba, dtype=np.float64)
    p = np.clip(p, 1e-12, 1.0)
    return float(-np.sum(p * np.log(p)) / math.log(len(p)))


def margin(proba: np.ndarray) -> float:
    top = np.sort(np.asarray(proba, dtype=np.float64))[-2:]
    return float(top[-1] - top[-2]) if len(top) >= 2 else 0.0


@dataclass(frozen=True)
class CalibrationResult:
    tau: float
    eps: float
    warning: str | None
    set_size: int
    target: float
    min_coverage: float
    method: str = "grid_search_on_validation"


def calibrate(
    probas: np.ndarray,
    observed_counts: np.ndarray,
    y_true: np.ndarray,
    min_features: int,
    target: float = 0.90,
    min_coverage: float = 0.20,
) -> CalibrationResult:
    """Grid-search a single (tau, eps) with the frozen selective-accuracy constraint."""
    P = np.asarray(probas, dtype=np.float64)
    counts = np.asarray(observed_counts, dtype=int)
    truth = np.asarray(y_true)
    if P.ndim != 2 or len(P) != len(counts) or len(P) != len(truth):
        raise ValueError("probas, observed_counts and y_true must have the same leading length")
    if len(P) == 0:
        raise ValueError("calibration set is empty")

    max_prob = P.max(axis=1)
    ent = -np.sum(np.clip(P, 1e-12, 1.0) * np.log(np.clip(P, 1e-12, 1.0)), axis=1) / math.log(P.shape[1])
    y_pred = P.argmax(axis=1)
    eligible = counts >= int(min_features)
    if truth.dtype.kind in "US":
        correct = y_pred.astype(str) == truth
    else:
        correct = y_pred == truth.astype(int)

    taus = np.round(np.linspace(0.0, 0.95, 20), 4)
    epsilons = np.round(np.linspace(0.05, 1.0, 20), 4)
    best_feasible = None
    best_fallback = None
    for tau in taus:
        tau_ok = eligible & (max_prob >= tau)
        for eps in epsilons:
            selected = tau_ok & (ent <= eps)
            cov = float(selected.mean())
            if cov == 0.0:
                continue
            sa = float(correct[selected].mean())
            if cov >= min_coverage and sa >= target:
                score = (cov, -float(eps), -float(tau))
                if best_feasible is None or score > best_feasible[0]:
                    best_feasible = (score, float(tau), float(eps), cov, sa)
            if cov >= min_coverage:
                score = (sa, cov, -float(eps), -float(tau))
                if best_fallback is None or score > best_fallback[0]:
                    best_fallback = (score, float(tau), float(eps), cov, sa)

    if best_feasible is not None:
        _, tau, eps, _, _ = best_feasible
        return CalibrationResult(tau, eps, None, len(P), target, min_coverage)
    if best_fallback is not None:
        _, tau, eps, cov, sa = best_fallback
        return CalibrationResult(
            tau,
            eps,
            f"Target selective accuracy {target:.2f} infeasible; using best achievable "
            f"{sa:.3f} at coverage {cov:.3f} (>= {min_coverage:.2f}).",
            len(P),
            target,
            min_coverage,
        )
    return CalibrationResult(
        0.0,
        1.0,
        f"No setting reached coverage {min_coverage:.2f}; using tau=0, eps=1.",
        len(P),
        target,
        min_coverage,
    )


def assess_uncertainty(
    proba: np.ndarray,
    observed_count: int,
    estimated_count: int,
    n_features: int,
    tau: float,
    eps: float,
    min_features: int,
    reliability_bands: dict[str, dict[str, float]],
    empirical_ref: object | None = None,
) -> tuple[bool, str | None, UncertaintyInfo]:
    """Return (abstained, abstain_reason, UncertaintyInfo)."""
    p = np.asarray(proba, dtype=np.float64)
    max_prob = float(p.max())
    ent = normalized_entropy(p)
    mg = margin(p)
    observed_ratio = float(observed_count) / float(n_features) if n_features else 0.0

    if observed_count <= 0:
        reason = "all_features_missing"
    elif observed_count < int(min_features):
        reason = "insufficient_observed_features"
    elif max_prob < float(tau):
        reason = "low_confidence"
    elif ent > float(eps):
        reason = "high_entropy"
    else:
        reason = None

    abstained = reason is not None
    if abstained:
        reliability = "insufficient"
    else:
        reliability = "low"
        for band in ("high", "medium", "low"):
            bounds = reliability_bands.get(band, {})
            if (
                max_prob >= float(bounds.get("min_prob", 0.0))
                and ent <= float(bounds.get("max_entropy", 1.0))
                and observed_ratio >= float(bounds.get("min_observed_ratio", 0.0))
            ):
                reliability = band
                break

    info = UncertaintyInfo(
        entropy=ent,
        margin=mg,
        observed_ratio=observed_ratio,
        observed_count=int(observed_count),
        estimated_count=int(estimated_count),
        reliability_level=reliability,  # type: ignore[arg-type]
        empirical_reference=empirical_ref,  # type: ignore[arg-type]
    )
    return abstained, reason, info

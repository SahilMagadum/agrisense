"""GET /api/schema endpoint exposing config-driven UI rules and thresholds."""

from __future__ import annotations

from fastapi import APIRouter

from app.core.config import load_all_configs
from app.core.runtime import runtime_state
from app.schemas import (
    AlgorithmName,
    FeatureSchema,
    MissingMechanism,
    PredictionStrategy,
    ReliabilityBandThreshold,
    SchemaResponse,
)

router = APIRouter(tags=["schema"])


@router.get("/schema", response_model=SchemaResponse)
def get_schema() -> SchemaResponse:
    """Return frozen feature bounds, algorithms, missingness protocol, and reliability bands."""
    cfgs = load_all_configs()
    features_cfg = cfgs["features"]
    rules_cfg = cfgs["validation_rules"]
    models_cfg = cfgs["models"]

    features = [
        FeatureSchema(
            name=str(f["name"]),
            label=str(f["label"]),
            unit=str(f["unit"]),
            min=float(f["min"]),
            max=float(f["max"]),
            used_by_model=bool(f["used_by_model"]),
            optional=bool(f.get("optional", True)),
        )
        for f in features_cfg["features"]
    ]

    bands_raw = models_cfg["uncertainty"]["reliability_bands"]
    bands = {
        key: ReliabilityBandThreshold(
            min_prob=float(bands_raw[key]["min_prob"]),
            max_entropy=float(bands_raw[key]["max_entropy"]),
            min_observed_ratio=float(bands_raw[key]["min_observed_ratio"]),
        )
        for key in ("high", "medium", "low")
    }

    bundle = runtime_state.bundle
    return SchemaResponse(
        features=features,
        algorithms=[AlgorithmName(a) for a in rules_cfg["experiments"]["algorithms"]],
        missing_levels=[int(v) for v in rules_cfg["missing_levels"]],
        missing_mechanisms=[MissingMechanism(m) for m in rules_cfg["missing_mechanisms"]],
        default_strategy=PredictionStrategy.auto,
        min_features=int(rules_cfg["abstention"]["min_features"]),
        stale_threshold_minutes=int(rules_cfg["stale_threshold_minutes"]),
        entropy_normalization=str(models_cfg["uncertainty"]["entropy_normalization"]),
        n_classes=int(features_cfg.get("n_classes", 22)),
        model_version=bundle.model_version if bundle else "unfitted",
        abstention_rule=str(rules_cfg["abstention"]["abstention_rule"]),
        reliability_bands=bands,
    )

"""POST /api/predict endpoint (tabular crop recommendation; independent from image stream)."""

from __future__ import annotations

import time
import uuid

import numpy as np
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import load_all_configs
from app.core.errors import AppError
from app.core.runtime import runtime_state
from app.db import repo
from app.db.session import get_db
from app.ml.classifier import predict_tabular
from app.ml.uncertainty import assess_uncertainty
from app.ml.validation import build_fields_report, prepare_model_vector
from app.schemas import (
    AlgorithmName,
    ClassProbability,
    ErrorCode,
    FieldReportItem,
    PredictRequest,
    PredictResponse,
    TabularModelInfo,
)

router = APIRouter(tags=["predict"])

_METHOD_NAMES = {
    "mean": "mean_impute",
    "median": "median_impute",
    "knn": "knn_impute_k5",
    "available_only": "available_only_subset",
}


@router.post("/predict", response_model=PredictResponse)
def predict_crop(
    payload: PredictRequest,
    db: Session = Depends(get_db),
) -> PredictResponse:
    """Run missing-data-resilient tabular prediction with calibrated uncertainty and abstention."""
    t0 = time.perf_counter()
    bundle = runtime_state.bundle or runtime_state.load_tabular()
    if bundle is None:
        raise AppError(
            code=ErrorCode.MODEL_NOT_READY,
            message=runtime_state.ml_error or "Tabular model artifacts are not ready.",
            status_code=503,
        )

    cfgs = load_all_configs()
    features_cfg = cfgs["features"]
    rules_cfg = cfgs["validation_rules"]
    feature_specs = {f["name"]: f for f in features_cfg["features"]}

    for name, item in payload.fields.items():
        if name not in feature_specs:
            raise AppError(
                code=ErrorCode.INVALID_FIELD,
                message=f"Unknown field {name!r}.",
                status_code=422,
                details={"field": name},
            )
        spec = feature_specs[name]
        # Reject out-of-range measurements when they will actually be used as observations
        will_use_as_obs = item.value is not None and (
            item.status.value == "provided"
            or (item.status.value == "unreliable" and not payload.treat_unreliable_as_missing)
        )
        if will_use_as_obs and (
            item.value < float(spec["min"]) or item.value > float(spec["max"])
        ):
            raise AppError(
                code=ErrorCode.OUT_OF_RANGE,
                message=(
                    f"Field {name!r} value {item.value} is outside "
                    f"[{spec['min']}, {spec['max']}]."
                ),
                status_code=422,
                details={
                    "field": name,
                    "min": spec["min"],
                    "max": spec["max"],
                    "value": item.value,
                },
            )

    fields_dict = {name: item.model_dump(mode="json") for name, item in payload.fields.items()}
    x_vec, observed_mask, raw_report = prepare_model_vector(
        fields_dict,
        features_cfg,
        rules_cfg,
        treat_unreliable_as_missing=payload.treat_unreliable_as_missing,
    )

    proba, strategy_used = predict_tabular(
        bundle, x_vec, observed_mask, payload.strategy.value
    )
    missing_mask = ~observed_mask

    if strategy_used in ("mean", "median", "knn"):
        X_imputed, is_estimated = bundle.imputer_bank.transform(
            x_vec[None, :], missing_mask[None, :], strategy_used
        )
    else:
        X_imputed = x_vec[None, :].copy()
        is_estimated = np.zeros((1, len(x_vec)), dtype=bool)

    fields_report_dicts = build_fields_report(
        raw_report,
        X_imputed,
        is_estimated,
        missing_mask,
        _METHOD_NAMES.get(strategy_used, strategy_used),
    )
    fields_report = [FieldReportItem.model_validate(item) for item in fields_report_dicts]

    observed_count = int(observed_mask.sum())
    estimated_count = int(is_estimated.sum())
    n_features = len(bundle.feature_names)
    observed_ratio = float(observed_count) / float(n_features) if n_features else 0.0

    algo_enum = AlgorithmName(strategy_used)
    empirical_ref = repo.lookup_empirical_reference(
        db,
        observed_ratio=observed_ratio,
        algorithm=algo_enum,
    )

    abstained, abstain_reason, uncertainty = assess_uncertainty(
        proba,
        observed_count=observed_count,
        estimated_count=estimated_count,
        n_features=n_features,
        tau=bundle.tau,
        eps=bundle.eps,
        min_features=bundle.min_features,
        reliability_bands=bundle.reliability_bands,
        empirical_ref=empirical_ref,
    )

    sorted_idx = np.argsort(proba)[::-1][:3]
    top_k = [
        ClassProbability(
            label=bundle.class_names[int(i)],
            prob=round(float(proba[int(i)]), 6),
        )
        for i in sorted_idx
    ]
    crop = None if abstained else bundle.class_names[int(sorted_idx[0])]

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    prediction_id = f"pred_{uuid.uuid4().hex[:12]}"
    model_info = TabularModelInfo(
        model_version=bundle.model_version,
        config_hash=bundle.config_hash,
        n_features=n_features,
        n_classes=len(bundle.class_names),
        tau=bundle.tau,
        eps=bundle.eps,
        min_features=bundle.min_features,
    )

    # image_analysis_id is stored for co-display/audit ONLY and never enters tabular ML.
    repo.create_prediction(
        db,
        prediction_id=prediction_id,
        input_json={
            "fields": fields_dict,
            "strategy": payload.strategy.value,
            "treat_unreliable_as_missing": payload.treat_unreliable_as_missing,
        },
        fields_report_json=[item.model_dump(mode="json") for item in fields_report],
        strategy=strategy_used,
        crop=crop,
        probs_json=[item.model_dump(mode="json") for item in top_k],
        uncertainty_json=uncertainty.model_dump(mode="json"),
        abstained=abstained,
        abstain_reason=abstain_reason,
        latency_ms=latency_ms,
        image_analysis_id=payload.image_analysis_id,
        model_version=bundle.model_version,
        config_hash=bundle.config_hash,
        model_info_json=model_info.model_dump(mode="json"),
    )

    return PredictResponse(
        prediction_id=prediction_id,
        crop=crop,
        top_k=top_k,
        abstained=abstained,
        abstain_reason=abstain_reason,
        uncertainty=uncertainty,
        fields_report=fields_report,
        strategy_used=algo_enum,
        latency_ms=latency_ms,
        model_info=model_info,
        image_analysis_id=payload.image_analysis_id,
    )

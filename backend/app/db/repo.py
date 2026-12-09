"""Database repository layer for predictions, image analyses, experiments, and model registry."""

from __future__ import annotations

from datetime import datetime, timezone
from statistics import mean, stdev
from typing import Any, Optional

from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.db.models import (
    ExperimentRecord,
    ExperimentResultRecord,
    ImageAnalysisRecord,
    ModelRegistryRecord,
    PredictionRecord,
)
from app.schemas import (
    AlgorithmName,
    EmpiricalReference,
    ExperimentAggregateRow,
    ExperimentCreateRequest,
    ExperimentDetailResponse,
    ExperimentProgress,
    ExperimentResultRow,
    ExperimentStatus,
    ExperimentSummaryMeta,
    ImageHistoryItem,
    PredictionHistoryItem,
    ReliabilityLevel,
)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _mean_std(vals: list[float]) -> tuple[float, float]:
    if not vals:
        return 0.0, 0.0
    if len(vals) == 1:
        return float(vals[0]), 0.0
    return float(mean(vals)), float(stdev(vals))


def create_prediction(
    db: Session,
    *,
    prediction_id: str,
    input_json: dict[str, Any],
    fields_report_json: list[dict[str, Any]],
    strategy: str,
    crop: Optional[str],
    probs_json: list[dict[str, Any]],
    uncertainty_json: dict[str, Any],
    abstained: bool,
    abstain_reason: Optional[str],
    latency_ms: float,
    image_analysis_id: Optional[str],
    model_version: str,
    config_hash: str,
    model_info_json: dict[str, Any],
) -> PredictionRecord:
    rec = PredictionRecord(
        id=prediction_id,
        input_json=input_json,
        fields_report_json=fields_report_json,
        strategy=strategy,
        crop=crop,
        probs_json=probs_json,
        uncertainty_json=uncertainty_json,
        abstained=abstained,
        abstain_reason=abstain_reason,
        latency_ms=latency_ms,
        image_analysis_id=image_analysis_id,
        model_version=model_version,
        config_hash=config_hash,
        model_info_json=model_info_json,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec


def create_image_analysis(
    db: Session,
    *,
    analysis_id: str,
    filename: str,
    label: Optional[str],
    confidence: Optional[float],
    supported: bool,
    ood_flag: bool,
    topk_json: list[dict[str, Any]],
    warnings_json: list[str],
    model_version: str,
    model_info_json: dict[str, Any],
) -> ImageAnalysisRecord:
    rec = ImageAnalysisRecord(
        id=analysis_id,
        filename=filename,
        label=label,
        confidence=confidence,
        supported=supported,
        ood_flag=ood_flag,
        topk_json=topk_json,
        warnings_json=warnings_json,
        model_version=model_version,
        model_info_json=model_info_json,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec


def upsert_model_registry(
    db: Session,
    *,
    name: str,
    kind: str,
    source: str,
    version: str,
    meta_json: dict[str, Any],
) -> ModelRegistryRecord:
    stmt = select(ModelRegistryRecord).where(
        ModelRegistryRecord.name == name,
        ModelRegistryRecord.version == version,
    )
    existing = db.scalar(stmt)
    if existing is not None:
        existing.kind = kind
        existing.source = source
        existing.meta_json = meta_json
        db.commit()
        db.refresh(existing)
        return existing

    rec = ModelRegistryRecord(
        name=name,
        kind=kind,
        source=source,
        version=version,
        meta_json=meta_json,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec


def get_latest_registry_entry(db: Session, name: str) -> Optional[ModelRegistryRecord]:
    stmt = (
        select(ModelRegistryRecord)
        .where(ModelRegistryRecord.name == name)
        .order_by(desc(ModelRegistryRecord.created_at), desc(ModelRegistryRecord.id))
        .limit(1)
    )
    return db.scalar(stmt)


def create_experiment(
    db: Session,
    *,
    experiment_id: str,
    config: ExperimentCreateRequest,
    config_hash: str,
) -> ExperimentRecord:
    rec = ExperimentRecord(
        id=experiment_id,
        status=ExperimentStatus.queued.value,
        seed=config.seed,
        config_hash=config_hash,
        config_json=config.model_dump(mode="json"),
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec


def mark_experiment_running(db: Session, experiment_id: str) -> None:
    rec = db.get(ExperimentRecord, experiment_id)
    if rec is None:
        return
    rec.status = ExperimentStatus.running.value
    rec.started_at = _utcnow()
    rec.error = None
    db.commit()


def mark_experiment_completed(db: Session, experiment_id: str) -> None:
    rec = db.get(ExperimentRecord, experiment_id)
    if rec is None:
        return
    rec.status = ExperimentStatus.completed.value
    rec.finished_at = _utcnow()
    db.commit()


def mark_experiment_failed(db: Session, experiment_id: str, error: str) -> None:
    rec = db.get(ExperimentRecord, experiment_id)
    if rec is None:
        return
    rec.status = ExperimentStatus.failed.value
    rec.finished_at = _utcnow()
    rec.error = error
    db.commit()


def _build_experiment_result_record(experiment_id: str, row: dict[str, Any]) -> ExperimentResultRecord:
    return ExperimentResultRecord(
        experiment_id=experiment_id,
        missing_pct=int(row["missing_pct"]),
        effective_missing_pct=float(row["effective_missing_pct"]),
        algorithm=str(row["algorithm"]),
        repeat=int(row["repeat"]),
        accuracy=float(row["accuracy"]),
        precision_macro=float(row["precision_macro"]),
        recall_macro=float(row["recall_macro"]),
        f1_macro=float(row["f1_macro"]),
        imputation_rmse=(
            None if row.get("imputation_rmse") is None else float(row["imputation_rmse"])
        ),
        fit_ms=float(row["fit_ms"]),
        infer_ms=float(row["infer_ms"]),
        mean_entropy=float(row["mean_entropy"]),
        mean_margin=float(row["mean_margin"]),
        coverage=float(row["coverage"]),
        selective_accuracy=(
            None
            if row.get("selective_accuracy") is None
            else float(row["selective_accuracy"])
        ),
        abstain_rate=float(row["abstain_rate"]),
    )


def add_experiment_result(db: Session, experiment_id: str, row: dict[str, Any]) -> None:
    db.add(_build_experiment_result_record(experiment_id, row))
    db.commit()


def add_experiment_results_batch(db: Session, experiment_id: str, rows: list[dict[str, Any]]) -> None:
    if not rows:
        return
    db.add_all([_build_experiment_result_record(experiment_id, row) for row in rows])
    db.commit()


def _expected_runs(config_dict: dict[str, Any]) -> int:
    levels = len(config_dict.get("missing_levels", []))
    algos = len(config_dict.get("algorithms", []))
    repeats = int(config_dict.get("n_repeats", 1))
    return max(1, levels * algos * repeats)


def _build_experiment_meta(
    db: Session, exp: ExperimentRecord, completed_count: Optional[int] = None
) -> ExperimentSummaryMeta:
    if completed_count is None:
        completed_count = int(
            db.scalar(
                select(func.count(ExperimentResultRecord.id)).where(
                    ExperimentResultRecord.experiment_id == exp.id
                )
            )
            or 0
        )
    total = _expected_runs(exp.config_json)
    pct = round(min(100.0, (completed_count / total) * 100.0), 1)
    return ExperimentSummaryMeta(
        experiment_id=exp.id,
        status=ExperimentStatus(exp.status),
        created_at=exp.created_at,
        started_at=exp.started_at,
        finished_at=exp.finished_at,
        seed=exp.seed,
        config_hash=exp.config_hash,
        config=ExperimentCreateRequest.model_validate(exp.config_json),
        progress=ExperimentProgress(completed_runs=completed_count, total_runs=total, pct=pct),
        error=exp.error,
    )


def list_experiments(db: Session) -> list[ExperimentSummaryMeta]:
    exps = db.scalars(
        select(ExperimentRecord).order_by(desc(ExperimentRecord.created_at))
    ).all()
    counts = dict(
        db.execute(
            select(
                ExperimentResultRecord.experiment_id,
                func.count(ExperimentResultRecord.id),
            ).group_by(ExperimentResultRecord.experiment_id)
        ).all()
    )
    return [_build_experiment_meta(db, exp, int(counts.get(exp.id, 0))) for exp in exps]


def aggregate_results(rows: list[ExperimentResultRecord]) -> list[ExperimentAggregateRow]:
    """Compute mean ± std per (missing_pct, algorithm)."""
    grouped: dict[tuple[int, str], list[ExperimentResultRecord]] = {}
    for row in rows:
        grouped.setdefault((row.missing_pct, row.algorithm), []).append(row)

    summary: list[ExperimentAggregateRow] = []
    for (missing_pct, algo), grp in sorted(grouped.items(), key=lambda x: (x[0][0], x[0][1])):
        acc_m, acc_s = _mean_std([r.accuracy for r in grp])
        p_m, p_s = _mean_std([r.precision_macro for r in grp])
        rc_m, rc_s = _mean_std([r.recall_macro for r in grp])
        f1_m, f1_s = _mean_std([r.f1_macro for r in grp])
        cov_m, cov_s = _mean_std([r.coverage for r in grp])
        abs_m, abs_s = _mean_std([r.abstain_rate for r in grp])
        eff_m, _ = _mean_std([r.effective_missing_pct for r in grp])
        fit_m, _ = _mean_std([r.fit_ms for r in grp])
        inf_m, _ = _mean_std([r.infer_ms for r in grp])
        ent_m, _ = _mean_std([r.mean_entropy for r in grp])
        mar_m, _ = _mean_std([r.mean_margin for r in grp])

        rmses = [r.imputation_rmse for r in grp if r.imputation_rmse is not None]
        rmse_m, rmse_s = _mean_std(rmses) if rmses else (None, None)

        sel_accs = [r.selective_accuracy for r in grp if r.selective_accuracy is not None]
        sel_m, sel_s = _mean_std(sel_accs) if sel_accs else (None, None)

        summary.append(
            ExperimentAggregateRow(
                missing_pct=missing_pct,
                effective_missing_pct_mean=round(eff_m, 4),
                algorithm=AlgorithmName(algo),
                n_repeats=len(grp),
                accuracy_mean=acc_m,
                accuracy_std=acc_s,
                precision_macro_mean=p_m,
                precision_macro_std=p_s,
                recall_macro_mean=rc_m,
                recall_macro_std=rc_s,
                f1_macro_mean=f1_m,
                f1_macro_std=f1_s,
                imputation_rmse_mean=rmse_m,
                imputation_rmse_std=rmse_s,
                fit_ms_mean=fit_m,
                infer_ms_mean=inf_m,
                mean_entropy_mean=ent_m,
                mean_margin_mean=mar_m,
                coverage_mean=cov_m,
                coverage_std=cov_s,
                selective_accuracy_mean=sel_m,
                selective_accuracy_std=sel_s,
                abstain_rate_mean=abs_m,
                abstain_rate_std=abs_s,
            )
        )
    return summary


def get_experiment_detail(
    db: Session, experiment_id: str
) -> Optional[ExperimentDetailResponse]:
    exp = db.get(ExperimentRecord, experiment_id)
    if exp is None:
        return None
    rows = db.scalars(
        select(ExperimentResultRecord)
        .where(ExperimentResultRecord.experiment_id == experiment_id)
        .order_by(
            ExperimentResultRecord.missing_pct,
            ExperimentResultRecord.algorithm,
            ExperimentResultRecord.repeat,
        )
    ).all()
    meta = _build_experiment_meta(db, exp, len(rows))
    result_items = [
        ExperimentResultRow(
            missing_pct=r.missing_pct,
            effective_missing_pct=r.effective_missing_pct,
            algorithm=AlgorithmName(r.algorithm),
            repeat=r.repeat,
            accuracy=r.accuracy,
            precision_macro=r.precision_macro,
            recall_macro=r.recall_macro,
            f1_macro=r.f1_macro,
            imputation_rmse=r.imputation_rmse,
            fit_ms=r.fit_ms,
            infer_ms=r.infer_ms,
            mean_entropy=r.mean_entropy,
            mean_margin=r.mean_margin,
            coverage=r.coverage,
            selective_accuracy=r.selective_accuracy,
            abstain_rate=r.abstain_rate,
        )
        for r in rows
    ]
    return ExperimentDetailResponse(
        **meta.model_dump(),
        results=result_items,
        summary=aggregate_results(rows),
    )


def get_latest_completed_experiment(db: Session) -> Optional[ExperimentRecord]:
    return db.scalar(
        select(ExperimentRecord)
        .where(ExperimentRecord.status == ExperimentStatus.completed.value)
        .order_by(desc(ExperimentRecord.finished_at), desc(ExperimentRecord.created_at))
        .limit(1)
    )


def lookup_empirical_reference(
    db: Session,
    *,
    observed_ratio: float,
    algorithm: AlgorithmName,
) -> Optional[EmpiricalReference]:
    """Look up stored accuracy from latest completed experiment at nearest missing level."""
    exp = get_latest_completed_experiment(db)
    if exp is None:
        return None
    rows = db.scalars(
        select(ExperimentResultRecord).where(
            ExperimentResultRecord.experiment_id == exp.id,
            ExperimentResultRecord.algorithm == algorithm.value,
        )
    ).all()
    if not rows:
        return None

    missing_target_pct = (1.0 - observed_ratio) * 100.0
    levels = sorted({r.missing_pct for r in rows})
    nearest_level = min(levels, key=lambda lvl: abs(lvl - missing_target_pct))
    matched = [r for r in rows if r.missing_pct == nearest_level]
    sel_vals = [r.selective_accuracy for r in matched if r.selective_accuracy is not None]
    return EmpiricalReference(
        missing_pct=nearest_level,
        algorithm=algorithm,
        mean_accuracy=float(mean([r.accuracy for r in matched])),
        mean_selective_accuracy=float(mean(sel_vals)) if sel_vals else None,
        n_repeats=len(matched),
        experiment_id=exp.id,
    )


def count_experiment_results(db: Session) -> int:
    return int(db.scalar(select(func.count(ExperimentResultRecord.id))) or 0)


def get_recent_history(
    db: Session, limit: int = 25
) -> tuple[list[PredictionHistoryItem], list[ImageHistoryItem]]:
    preds = db.scalars(
        select(PredictionRecord).order_by(desc(PredictionRecord.created_at)).limit(limit)
    ).all()
    imgs = db.scalars(
        select(ImageAnalysisRecord)
        .order_by(desc(ImageAnalysisRecord.created_at))
        .limit(limit)
    ).all()

    pred_items = [
        PredictionHistoryItem(
            prediction_id=p.id,
            created_at=p.created_at,
            strategy=AlgorithmName(p.strategy),
            crop=p.crop,
            abstained=p.abstained,
            abstain_reason=p.abstain_reason,
            reliability_level=ReliabilityLevel(
                p.uncertainty_json.get("reliability_level", "low")
            ),
            observed_ratio=float(p.uncertainty_json.get("observed_ratio", 0.0)),
            latency_ms=p.latency_ms,
            image_analysis_id=p.image_analysis_id,
        )
        for p in preds
    ]
    img_items = [
        ImageHistoryItem(
            analysis_id=im.id,
            created_at=im.created_at,
            filename=im.filename,
            label=im.label,
            confidence=im.confidence,
            supported=im.supported,
            ood_flag=im.ood_flag,
        )
        for im in imgs
    ]
    return pred_items, img_items

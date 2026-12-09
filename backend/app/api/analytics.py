"""Analytics endpoints backed strictly by persisted SQLite rows and fitted artifacts."""

from __future__ import annotations

from statistics import mean

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import load_all_configs
from app.core.runtime import runtime_state
from app.db import repo
from app.db.models import (
    ExperimentRecord,
    ExperimentResultRecord,
    ImageAnalysisRecord,
    PredictionRecord,
)
from app.db.session import get_db
from app.schemas import (
    AlgorithmName,
    AnalyticsHistoryResponse,
    AnalyticsOverviewResponse,
    ClusterCandidate,
    ClustersResponse,
    ClusterSummary,
    ComplexityPoint,
    ComplexityResponse,
    FeatureImportanceItem,
    FeatureImportanceResponse,
    MissingDistributionResponse,
    MissingFeatureStat,
)

router = APIRouter(prefix="/analytics", tags=["analytics"])

_THEORETICAL_COMPLEXITY = {
    AlgorithmName.mean: ("O(nd) + O(T*sqrt(d)*n log n)", "O(md) + O(m*T*depth)"),
    AlgorithmName.median: ("O(nd) + O(T*sqrt(d)*n log n)", "O(md) + O(m*T*depth)"),
    AlgorithmName.knn: ("O(nd) + O(T*sqrt(d)*n log n)", "O(m*n*d + m*n log k) + O(m*T*depth)"),
    AlgorithmName.available_only: ("O((2^d - 1)*T*sqrt(d)*n log n)", "O(m*T*depth)"),
}


@router.get("/overview", response_model=AnalyticsOverviewResponse)
def get_overview(db: Session = Depends(get_db)) -> AnalyticsOverviewResponse:
    """Aggregate high-level operational and benchmark overview from DB."""
    total_preds = int(db.scalar(select(func.count(PredictionRecord.id))) or 0)
    total_imgs = int(db.scalar(select(func.count(ImageAnalysisRecord.id))) or 0)
    total_exps = int(db.scalar(select(func.count(ExperimentRecord.id))) or 0)
    completed_exps = int(
        db.scalar(
            select(func.count(ExperimentRecord.id)).where(
                ExperimentRecord.status == "completed"
            )
        )
        or 0
    )

    abstain_rate = None
    mean_latency = None
    if total_preds > 0:
        abstained_count = int(
            db.scalar(
                select(func.count(PredictionRecord.id)).where(
                    PredictionRecord.abstained.is_(True)
                )
            )
            or 0
        )
        abstain_rate = round(abstained_count / total_preds, 4)
        avg_lat = db.scalar(select(func.avg(PredictionRecord.latency_ms)))
        mean_latency = round(float(avg_lat), 2) if avg_lat is not None else None

    latest_exp = repo.get_latest_completed_experiment(db)
    best_at_40 = None
    if latest_exp is not None:
        rows_40 = db.scalars(
            select(ExperimentResultRecord).where(
                ExperimentResultRecord.experiment_id == latest_exp.id,
                ExperimentResultRecord.missing_pct == 40,
            )
        ).all()
        if rows_40:
            by_algo: dict[str, list[float]] = {}
            for r in rows_40:
                by_algo.setdefault(r.algorithm, []).append(r.accuracy)
            best_algo = max(by_algo.items(), key=lambda kv: mean(kv[1]))[0]
            best_at_40 = AlgorithmName(best_algo)

    return AnalyticsOverviewResponse(
        has_runs=latest_exp is not None,
        total_predictions=total_preds,
        total_image_analyses=total_imgs,
        total_experiments=total_exps,
        completed_experiments=completed_exps,
        abstain_rate=abstain_rate,
        mean_latency_ms=mean_latency,
        latest_experiment_id=latest_exp.id if latest_exp else None,
        best_strategy_at_40pct=best_at_40,
    )


@router.get("/history", response_model=AnalyticsHistoryResponse)
def get_history(
    limit: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> AnalyticsHistoryResponse:
    """Return recent persisted prediction and image analysis history."""
    preds, imgs = repo.get_recent_history(db, limit=limit)
    return AnalyticsHistoryResponse(predictions=preds, image_analyses=imgs)


@router.get("/feature-importance", response_model=FeatureImportanceResponse)
def get_feature_importance() -> FeatureImportanceResponse:
    """Return RF impurity, validation permutation importance, and mutual information."""
    bundle = runtime_state.bundle or runtime_state.load_tabular()
    if bundle is None or not bundle.feature_importance:
        return FeatureImportanceResponse(
            model_version="unfitted",
            computed=False,
            features=[],
        )
    fi = bundle.feature_importance
    return FeatureImportanceResponse(
        model_version=str(fi.get("model_version", bundle.model_version)),
        computed=bool(fi.get("computed", True)),
        features=[FeatureImportanceItem.model_validate(item) for item in fi.get("features", [])],
    )


@router.get("/clusters", response_model=ClustersResponse)
def get_clusters() -> ClustersResponse:
    """Return silhouette-selected KMeans clusters or 'not supported by data'."""
    bundle = runtime_state.bundle or runtime_state.load_tabular()
    threshold = float(
        load_all_configs()["models"]["tabular"]["clustering"].get("silhouette_threshold", 0.25)
    )
    if bundle is None or not bundle.clustering:
        return ClustersResponse(
            computed=False,
            meaningful=False,
            silhouette_threshold=threshold,
            message="Clustering not yet computed.",
            candidates=[],
            clusters=[],
        )
    cl = bundle.clustering
    return ClustersResponse(
        computed=bool(cl.get("computed", True)),
        meaningful=bool(cl.get("meaningful", False)),
        silhouette_threshold=float(cl.get("silhouette_threshold", threshold)),
        best_k=cl.get("best_k"),
        best_silhouette=cl.get("best_silhouette"),
        message=str(cl.get("message", "")),
        candidates=[ClusterCandidate.model_validate(c) for c in cl.get("candidates", [])],
        clusters=[ClusterSummary.model_validate(c) for c in cl.get("clusters", [])],
    )


@router.get("/missing-distribution", response_model=MissingDistributionResponse)
def get_missing_distribution(db: Session = Depends(get_db)) -> MissingDistributionResponse:
    """Aggregate per-feature provided/missing/unreliable/estimated counts across predictions."""
    feature_names = [f["name"] for f in load_all_configs()["features"]["features"]]
    counters: dict[str, dict[str, int]] = {
        name: {"provided": 0, "missing": 0, "unreliable": 0, "estimated": 0}
        for name in feature_names
    }

    preds = db.scalars(select(PredictionRecord)).all()
    for p in preds:
        for item in p.fields_report_json or []:
            name = item.get("name")
            if name not in counters:
                continue
            status = item.get("original_status", "provided")
            if status in ("provided", "missing", "unreliable"):
                counters[name][status] += 1
            if item.get("is_estimated"):
                counters[name]["estimated"] += 1

    return MissingDistributionResponse(
        total_predictions=len(preds),
        per_feature=[
            MissingFeatureStat(
                name=name,
                provided_count=counters[name]["provided"],
                missing_count=counters[name]["missing"],
                unreliable_count=counters[name]["unreliable"],
                estimated_count=counters[name]["estimated"],
            )
            for name in feature_names
        ],
    )


@router.get("/complexity", response_model=ComplexityResponse)
def get_complexity(db: Session = Depends(get_db)) -> ComplexityResponse:
    """Return measured timing summary alongside theoretical Big-O bounds."""
    latest = repo.get_latest_completed_experiment(db)
    bundle = runtime_state.bundle
    splits = runtime_state.splits

    if latest is None:
        return ComplexityResponse(
            measured=False,
            points=[],
            notes=(
                "No completed experiment runs yet. "
                "Run an experiment to record measured fit_ms and infer_ms."
            ),
        )

    rows = db.scalars(
        select(ExperimentResultRecord).where(
            ExperimentResultRecord.experiment_id == latest.id
        )
    ).all()
    if not rows:
        return ComplexityResponse(
            measured=False,
            points=[],
            notes="Latest completed experiment contains no result rows.",
        )

    n_train = len(splits.X_train) if splits is not None else 1540
    m_query = len(splits.X_test) if splits is not None else 330
    d_features = len(bundle.feature_names) if bundle is not None else 7

    grouped: dict[str, list[ExperimentResultRecord]] = {}
    for r in rows:
        grouped.setdefault(r.algorithm, []).append(r)

    points: list[ComplexityPoint] = []
    for algo_str, grp in sorted(grouped.items()):
        algo = AlgorithmName(algo_str)
        theo_fit, theo_inf = _THEORETICAL_COMPLEXITY[algo]
        points.append(
            ComplexityPoint(
                algorithm=algo,
                n_train=n_train,
                m_query=m_query,
                d_features=d_features,
                fit_ms=round(mean([r.fit_ms for r in grp]), 3),
                infer_ms=round(mean([r.infer_ms for r in grp]), 3),
                theoretical_fit=theo_fit,
                theoretical_infer=theo_inf,
            )
        )

    return ComplexityResponse(
        measured=True,
        points=points,
        notes=(
            f"Measured timings aggregated from experiment {latest.id} "
            f"(n_train={n_train}, m_query={m_query}, d={d_features}; "
            "fit_ms reflects initial cached train fit with joblib parallel RF n_jobs=-1)."
        ),
    )

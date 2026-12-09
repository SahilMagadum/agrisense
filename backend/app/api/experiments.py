"""Benchmark experiment lifecycle and report download endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query
from fastapi.responses import HTMLResponse, Response
from sqlalchemy.orm import Session

from app.core.config import compute_config_hash
from app.core.errors import AppError
from app.core.runtime import runtime_state
from app.db import repo
from app.db.session import get_db
from app.reports.builder import build_csv_report, build_html_report, build_json_report
from app.schemas import (
    ErrorCode,
    ExperimentCreateRequest,
    ExperimentCreateResponse,
    ExperimentDetailResponse,
    ExperimentListResponse,
    ExperimentProgress,
    ExperimentStatus,
    ReportFormat,
)

router = APIRouter(prefix="/experiments", tags=["experiments"])


@router.post("", response_model=ExperimentCreateResponse, status_code=202)
def create_experiment(
    payload: ExperimentCreateRequest,
    db: Session = Depends(get_db),
) -> ExperimentCreateResponse:
    """Enqueue a paired missing-data benchmark experiment across selected algorithms/levels."""
    exp_id = f"exp_{uuid.uuid4().hex[:12]}"
    cfg_hash = compute_config_hash(payload.model_dump(mode="json"))
    repo.create_experiment(
        db,
        experiment_id=exp_id,
        config=payload,
        config_hash=cfg_hash,
    )
    runtime_state.start_experiment_async(exp_id, payload)
    return ExperimentCreateResponse(
        experiment_id=exp_id,
        status=ExperimentStatus.queued,
        config_hash=cfg_hash,
    )


@router.get("", response_model=ExperimentListResponse)
def list_experiments(db: Session = Depends(get_db)) -> ExperimentListResponse:
    """List experiment runs ordered newest-first with live progress."""
    items = repo.list_experiments(db)
    for item in items:
        live = runtime_state.get_live_progress(item.experiment_id)
        if live is not None and item.status in (
            ExperimentStatus.queued,
            ExperimentStatus.running,
        ):
            done, total = live
            item.progress = ExperimentProgress(
                completed_runs=done,
                total_runs=total,
                pct=round(min(100.0, (done / max(1, total)) * 100.0), 1),
            )
    return ExperimentListResponse(experiments=items)


@router.get("/{experiment_id}", response_model=ExperimentDetailResponse)
def get_experiment(
    experiment_id: str,
    db: Session = Depends(get_db),
) -> ExperimentDetailResponse:
    """Fetch full per-run results and mean±std summary for an experiment."""
    detail = repo.get_experiment_detail(db, experiment_id)
    if detail is None:
        raise AppError(
            code=ErrorCode.EXPERIMENT_NOT_FOUND,
            message=f"Experiment {experiment_id!r} not found.",
            status_code=404,
        )
    live = runtime_state.get_live_progress(experiment_id)
    if live is not None and detail.status in (
        ExperimentStatus.queued,
        ExperimentStatus.running,
    ):
        done, total = live
        detail.progress = ExperimentProgress(
            completed_runs=done,
            total_runs=total,
            pct=round(min(100.0, (done / max(1, total)) * 100.0), 1),
        )
    return detail


@router.get("/{experiment_id}/report")
def download_experiment_report(
    experiment_id: str,
    format: ReportFormat = Query(default=ReportFormat.csv),
    db: Session = Depends(get_db),
) -> Response:
    """Export experiment results as CSV, JSON, or self-contained HTML."""
    detail = repo.get_experiment_detail(db, experiment_id)
    if detail is None:
        raise AppError(
            code=ErrorCode.EXPERIMENT_NOT_FOUND,
            message=f"Experiment {experiment_id!r} not found.",
            status_code=404,
        )

    bundle = runtime_state.bundle
    dataset_sha = bundle.dataset_sha256 if bundle else ""
    model_version = bundle.model_version if bundle else "tabular-v1.0.0"

    if format == ReportFormat.csv:
        csv_text = build_csv_report(detail)
        return Response(
            content=csv_text,
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="agrisense_{experiment_id}.csv"'
            },
        )
    if format == ReportFormat.json:
        json_text = build_json_report(detail, dataset_sha256=dataset_sha)
        return Response(
            content=json_text,
            media_type="application/json; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="agrisense_{experiment_id}.json"'
            },
        )
    html_text = build_html_report(
        detail, dataset_sha256=dataset_sha, model_version=model_version
    )
    return HTMLResponse(
        content=html_text,
        headers={
            "Content-Disposition": f'attachment; filename="agrisense_{experiment_id}.html"'
        },
    )

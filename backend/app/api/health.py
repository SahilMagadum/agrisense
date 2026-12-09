"""Health probe endpoint."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter

from app.core.runtime import runtime_state
from app.db.session import check_db_ready
from app.schemas import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def get_health() -> HealthResponse:
    """Return service liveness, database connectivity, and tabular model readiness."""
    db_ok = check_db_ready()
    models_ok = runtime_state.models_ready
    return HealthResponse(
        status="ok" if db_ok else "degraded",
        service="agrisense",
        version="0.1.0",
        db_ready=db_ok,
        models_ready=models_ok,
        timestamp=datetime.now(timezone.utc),
    )

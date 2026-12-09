"""AgriSense FastAPI application entrypoint with lifespan init, CORS, logging, and routers."""

from __future__ import annotations

import logging
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.analytics import router as analytics_router
from app.api.experiments import router as experiments_router
from app.api.health import router as health_router
from app.api.image import router as image_router
from app.api.predict import router as predict_router
from app.api.schema import router as schema_router
from app.api.validate import router as validate_router
from app.core.config import get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging
from app.core.runtime import runtime_state
from app.db.session import init_db

logger = logging.getLogger(__name__)


def _startup_warmup() -> None:
    from app.vision.classifier import vision_service

    runtime_state.load_tabular()
    runtime_state.maybe_seed_default_experiment()
    try:
        vision_service.ensure_loaded()
    except Exception:
        logger.debug("Vision warmup skipped or failed; will retry lazily on demand.")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    configure_logging(settings.log_level)
    init_db()
    # Warm cached joblib bundle (~19s) and default experiment in background
    # so :8000 binds immediately.
    threading.Thread(target=_startup_warmup, daemon=True, name="startup-warmup").start()
    yield


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = get_settings()
    application = FastAPI(
        title="AgriSense API",
        version="0.1.0",
        description="Missing-Data Resilient Agricultural Intelligence System (PS-07)",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.middleware("http")
    async def log_requests(request: Request, call_next):
        t0 = time.perf_counter()
        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        logger.info(
            "%s %s -> %s (%.1f ms)",
            request.method,
            request.url.path,
            response.status_code,
            elapsed_ms,
        )
        return response

    register_exception_handlers(application)

    application.include_router(health_router, prefix="/api")
    application.include_router(schema_router, prefix="/api")
    application.include_router(validate_router, prefix="/api")
    application.include_router(predict_router, prefix="/api")
    application.include_router(image_router, prefix="/api")
    application.include_router(experiments_router, prefix="/api")
    application.include_router(analytics_router, prefix="/api")

    return application


app = create_app()

"""Global FastAPI exception classes and contract error envelope handlers."""

from __future__ import annotations

import math
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.schemas import ErrorCode, ErrorDetail, ErrorResponse


def _json_safe(obj: Any) -> Any:
    """Recursively replace non-finite floats and non-JSON objects for safe error responses."""
    if isinstance(obj, float):
        return obj if math.isfinite(obj) else str(obj)
    if isinstance(obj, dict):
        return {k: _json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_json_safe(v) for v in obj]
    if isinstance(obj, (str, int, bool)) or obj is None:
        return obj
    return str(obj)


class AppError(Exception):
    """Domain error mapped directly to the frozen {error:{code,message,details?}} envelope."""

    def __init__(
        self,
        code: ErrorCode,
        message: str,
        status_code: int = 400,
        details: Any = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details


def _build_error_response(
    code: ErrorCode,
    message: str,
    status_code: int,
    details: Any = None,
) -> JSONResponse:
    payload = ErrorResponse(
        error=ErrorDetail(code=code, message=message, details=details)
    )
    return JSONResponse(status_code=status_code, content=payload.model_dump())


def register_exception_handlers(app: FastAPI) -> None:
    """Attach global handlers ensuring all errors follow the frozen ErrorResponse contract."""

    @app.exception_handler(AppError)
    async def handle_app_error(_request: Request, exc: AppError) -> JSONResponse:
        return _build_error_response(exc.code, exc.message, exc.status_code, exc.details)

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        errors = exc.errors()
        is_nan_or_type = any(
            "finite" in str(err.get("msg", "")).lower()
            or "nan" in str(err.get("msg", "")).lower()
            or err.get("type") in {"float_type", "float_parsing", "finite_number"}
            for err in errors
        )
        code = ErrorCode.INVALID_FIELD if is_nan_or_type else ErrorCode.VALIDATION_ERROR
        return _build_error_response(
            code=code,
            message="Request validation failed.",
            status_code=422,
            details={"errors": _json_safe(errors)},
        )

    @app.exception_handler(HTTPException)
    async def handle_http_exception(_request: Request, exc: HTTPException) -> JSONResponse:
        status_map = {
            404: ErrorCode.NOT_FOUND,
            413: ErrorCode.FILE_TOO_LARGE,
            415: ErrorCode.UNSUPPORTED_MEDIA,
            422: ErrorCode.INVALID_FIELD,
        }
        code = status_map.get(exc.status_code, ErrorCode.INTERNAL_ERROR)
        detail = exc.detail
        message = detail if isinstance(detail, str) else "HTTP error"
        return _build_error_response(
            code=code,
            message=message,
            status_code=exc.status_code,
            details=None if isinstance(detail, str) else detail,
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, exc: Exception) -> JSONResponse:
        return _build_error_response(
            code=ErrorCode.INTERNAL_ERROR,
            message="An internal server error occurred.",
            status_code=500,
            details={"type": type(exc).__name__},
        )

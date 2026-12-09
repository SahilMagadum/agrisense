"""POST /api/validate endpoint."""

from __future__ import annotations

from fastapi import APIRouter

from app.core.config import load_all_configs
from app.ml.validation import validate_fields
from app.schemas import ValidateRequest, ValidateResponse

router = APIRouter(tags=["validate"])


@router.post("/validate", response_model=ValidateResponse)
def validate_inputs(payload: ValidateRequest) -> ValidateResponse:
    """Validate sensor measurements against config/features.yaml and validation_rules.yaml."""
    cfgs = load_all_configs()
    fields_dict = {
        name: item.model_dump() for name, item in payload.fields.items()
    }
    valid, flags = validate_fields(
        fields_dict,
        cfgs["features"],
        cfgs["validation_rules"],
    )
    return ValidateResponse(valid=valid, flags=flags)

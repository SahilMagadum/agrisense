"""Image disease classification endpoints (/api/image/analyze & /api/image/supported-classes)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy.orm import Session

from app.core.config import get_settings, load_all_configs
from app.db import repo
from app.db.session import get_db
from app.schemas import ImageAnalyzeResponse, SupportedClassesResponse
from app.vision.classifier import vision_service
from app.vision.guard import validate_image_upload

router = APIRouter(prefix="/image", tags=["image"])


@router.post("/analyze", response_model=ImageAnalyzeResponse)
async def analyze_image(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> ImageAnalyzeResponse:
    """Validate uploaded leaf photo in memory and run pretrained HF inference."""
    rules = load_all_configs()["validation_rules"]["image_upload"]
    settings = get_settings()
    max_bytes = min(int(rules.get("max_upload_bytes", 5_242_880)), settings.upload_max_bytes)

    raw_bytes = await file.read(max_bytes + 1)
    rgb_image = validate_image_upload(
        raw_bytes,
        file.content_type,
        max_bytes=max_bytes,
        allowed_content_types=rules.get(
            "allowed_content_types", ["image/jpeg", "image/png", "image/webp"]
        ),
        max_dimension_px=int(rules.get("max_dimension_px", 2048)),
    )

    result = vision_service.predict_image(rgb_image, top_k=3)
    analysis_id = f"img_{uuid.uuid4().hex[:12]}"
    model_info = result["model_info"]

    repo.create_image_analysis(
        db,
        analysis_id=analysis_id,
        filename=file.filename or "upload",
        label=result["label"],
        confidence=result["confidence"],
        supported=bool(result["supported"]),
        ood_flag=bool(result["ood_flag"]),
        topk_json=[item.model_dump(mode="json") for item in result["top_k"]],
        warnings_json=list(result["warnings"]),
        model_version=model_info.model_version,
        model_info_json=model_info.model_dump(mode="json"),
    )

    return ImageAnalyzeResponse(
        analysis_id=analysis_id,
        supported=bool(result["supported"]),
        crop=result["crop"],
        condition=result["condition"],
        label=result["label"],
        confidence=result["confidence"],
        top_k=result["top_k"],
        ood_flag=bool(result["ood_flag"]),
        warnings=list(result["warnings"]),
        model_info=model_info,
    )


@router.get("/supported-classes", response_model=SupportedClassesResponse)
def get_supported_classes() -> SupportedClassesResponse:
    """Return the runtime id2label class list from the pinned Hugging Face model."""
    model_info, classes = vision_service.get_supported_classes()
    crops = sorted({c.crop for c in classes})
    return SupportedClassesResponse(
        model_info=model_info,
        n_classes=len(classes),
        crops=crops,
        classes=classes,
    )

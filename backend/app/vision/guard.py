"""Image upload validation and heuristic OOD guard for /api/image/analyze."""

from __future__ import annotations

import io
import math
from typing import Iterable

from PIL import Image, UnidentifiedImageError

from app.core.errors import AppError
from app.schemas import ErrorCode


def _detect_magic_format(data: bytes) -> str | None:
    """Return 'jpeg', 'png', or 'webp' from raw magic bytes, or None."""
    if len(data) < 12:
        return None
    if data[:3] == b"\xff\xd8\xff":
        return "jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def validate_image_upload(
    raw_bytes: bytes,
    content_type: str | None,
    *,
    max_bytes: int,
    allowed_content_types: Iterable[str],
    max_dimension_px: int = 2048,
) -> Image.Image:
    """Validate upload size, MIME type, magic bytes, and PIL integrity without saving raw bytes."""
    if len(raw_bytes) > max_bytes:
        raise AppError(
            code=ErrorCode.FILE_TOO_LARGE,
            message=f"Image exceeds maximum allowed size of {max_bytes} bytes.",
            status_code=413,
            details={"size_bytes": len(raw_bytes), "max_bytes": max_bytes},
        )

    allowed = {ct.lower() for ct in allowed_content_types}
    ct_norm = (content_type or "").split(";")[0].strip().lower()
    magic_fmt = _detect_magic_format(raw_bytes)
    if magic_fmt is None or (ct_norm and ct_norm not in allowed):
        raise AppError(
            code=ErrorCode.UNSUPPORTED_MEDIA,
            message="Unsupported image media type. Allowed formats: JPEG, PNG, WebP.",
            status_code=415,
            details={"content_type": content_type, "magic_format": magic_fmt},
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img_check:
            img_check.verify()
        with Image.open(io.BytesIO(raw_bytes)) as img:
            rgb = img.convert("RGB")
            rgb.load()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise AppError(
            code=ErrorCode.INVALID_FIELD,
            message="Uploaded image file is corrupt or unreadable.",
            status_code=400,
            details={"reason": str(exc)},
        ) from exc

    if max(rgb.size) > max_dimension_px:
        rgb.thumbnail((max_dimension_px, max_dimension_px), Image.Resampling.BILINEAR)
    return rgb


def compute_normalized_entropy(probs: list[float]) -> float:
    """Compute Shannon entropy normalized by log(len(probs)) in [0, 1]."""
    n = len(probs)
    if n <= 1:
        return 0.0
    h = -sum(p * math.log(max(p, 1e-12)) for p in probs if p > 0.0)
    return float(max(0.0, min(1.0, h / math.log(n))))


def evaluate_ood_guard(
    *,
    top_label: str,
    top_prob: float,
    all_probs: list[float],
    known_labels: set[str],
    confidence_threshold: float = 0.50,
    entropy_threshold: float = 0.75,
) -> tuple[bool, bool, list[str]]:
    """Return (supported, ood_flag, warnings) using documented heuristic thresholds."""
    norm_entropy = compute_normalized_entropy(all_probs)
    warnings: list[str] = [
        "Model trained on lab-background PlantVillage images (38 classes); "
        "field photos with complex backgrounds may degrade accuracy.",
        "ood_flag is a heuristic threshold on softmax confidence and normalized entropy, "
        "not calibrated OOD detection.",
    ]

    if top_label not in known_labels:
        warnings.insert(
            0,
            "Predicted class is outside the classifier's known label set; "
            "no disease claim is made.",
        )
        return False, True, warnings

    if top_prob < confidence_threshold or norm_entropy > entropy_threshold:
        warnings.insert(
            0,
            (
                f"Input appears out-of-distribution or ambiguous "
                f"(confidence={top_prob:.2f} < {confidence_threshold:.2f} or "
                f"normalized_entropy={norm_entropy:.2f} > {entropy_threshold:.2f}); "
                f"no disease claim is made. Upload a clear, centered photo of a single leaf."
            ),
        )
        return False, True, warnings

    return True, False, warnings

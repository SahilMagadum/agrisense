"""Pretrained Hugging Face PlantVillage image classifier wrapper (inference only)."""

from __future__ import annotations

import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from PIL import Image

from app.core.config import get_settings, load_all_configs
from app.core.errors import AppError
from app.schemas import (
    ClassProbability,
    ErrorCode,
    ImageModelInfo,
    SupportedImageClass,
    UpstreamModelMetric,
)
from app.vision.guard import evaluate_ood_guard

logger = logging.getLogger(__name__)


def parse_plantvillage_label(raw_label: str) -> tuple[str, str]:
    """Parse 'Tomato___Early_blight' (or fallback readable label) into (crop, condition)."""
    if "___" in raw_label:
        crop, cond = raw_label.split("___", 1)
        return crop.replace("_", " ").strip(), cond.replace("_", " ").strip()
    if " with " in raw_label:
        crop, cond = raw_label.split(" with ", 1)
        return crop.strip(), cond.strip()
    if raw_label.lower().startswith("healthy "):
        rest = raw_label[8:].replace(" Plant", "").strip()
        return rest, "healthy"
    return raw_label.strip(), "unknown"


@dataclass
class LoadedVisionModel:
    processor: Any
    model: Any
    id2label: dict[int, str]
    model_info: ImageModelInfo


class VisionClassifierService:
    """Lazy, thread-safe loader and inference runner for pinned HF image models."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._loaded: LoadedVisionModel | None = None
        self._last_error: str | None = None

    @property
    def is_loaded(self) -> bool:
        return self._loaded is not None

    @property
    def last_error(self) -> str | None:
        return self._last_error

    def _cache_dir(self) -> str:
        settings = get_settings()
        path = Path(settings.hf_home)
        if not path.is_absolute():
            path = settings.root_dir / path
        path.mkdir(parents=True, exist_ok=True)
        return str(path)

    def _load_candidate(self, spec: dict[str, Any]) -> LoadedVisionModel:
        import torch  # noqa: F401
        from transformers import AutoImageProcessor, AutoModelForImageClassification

        hf_id = str(spec["hf_id"])
        revision = str(spec["revision"])
        cache_dir = self._cache_dir()
        local_only = get_settings().hf_hub_offline

        processor = AutoImageProcessor.from_pretrained(
            hf_id,
            revision=revision,
            cache_dir=cache_dir,
            local_files_only=local_only,
        )
        model = AutoModelForImageClassification.from_pretrained(
            hf_id,
            revision=revision,
            cache_dir=cache_dir,
            local_files_only=local_only,
        )
        model.eval()

        raw_id2label = getattr(model.config, "id2label", {}) or {}
        id2label = {int(k): str(v) for k, v in raw_id2label.items()}

        upstream = None
        if spec.get("hf_id") == "neghani/plantvillage-mobilenetv2":
            upstream = UpstreamModelMetric(
                plantvillage_test_accuracy=0.9917,
                cropped_plantdoc_accuracy=0.16,
                source_url="https://huggingface.co/neghani/plantvillage-mobilenetv2",
            )

        info = ImageModelInfo(
            hf_id=hf_id,
            model_version=revision,
            dataset=str(spec.get("dataset", "PlantVillage (38 classes)")),
            n_classes=len(id2label) or int(spec.get("n_classes", 38)),
            license=str(spec.get("license", "unknown")),
            upstream_reported=upstream,
        )
        return LoadedVisionModel(
            processor=processor,
            model=model,
            id2label=id2label,
            model_info=info,
        )

    def ensure_loaded(self) -> LoadedVisionModel:
        if self._loaded is not None:
            return self._loaded
        with self._lock:
            if self._loaded is not None:
                return self._loaded
            vision_cfg = load_all_configs()["models"]["vision"]
            primary = vision_cfg["primary"]
            fallback = vision_cfg.get("fallback")
            try:
                self._loaded = self._load_candidate(primary)
                self._last_error = None
                logger.info(
                    "Loaded primary vision model %s @ %s",
                    primary["hf_id"],
                    primary["revision"],
                )
                return self._loaded
            except Exception as exc:
                logger.warning(
                    "Primary vision model %s failed (%s); trying fallback.",
                    primary["hf_id"],
                    exc,
                )
                if fallback:
                    try:
                        self._loaded = self._load_candidate(fallback)
                        self._last_error = None
                        logger.info(
                            "Loaded fallback vision model %s @ %s",
                            fallback["hf_id"],
                            fallback["revision"],
                        )
                        return self._loaded
                    except Exception as fb_exc:
                        self._last_error = f"Primary failed ({exc}); fallback failed ({fb_exc})"
                else:
                    self._last_error = str(exc)

                raise AppError(
                    code=ErrorCode.MODEL_NOT_READY,
                    message=(
                        "Pretrained Hugging Face image classifier is unavailable. "
                        "Verify network access or pre-populated HF cache."
                    ),
                    status_code=503,
                    details={"error": self._last_error},
                ) from exc

    def get_supported_classes(self) -> tuple[ImageModelInfo, list[SupportedImageClass]]:
        loaded = self.ensure_loaded()
        items: list[SupportedImageClass] = []
        for idx, raw_label in sorted(loaded.id2label.items()):
            crop, condition = parse_plantvillage_label(raw_label)
            items.append(
                SupportedImageClass(
                    index=idx,
                    label=raw_label,
                    crop=crop,
                    condition=condition,
                )
            )
        return loaded.model_info, items

    def predict_image(self, image: Image.Image, top_k: int = 3) -> dict[str, Any]:
        import torch

        loaded = self.ensure_loaded()
        vision_cfg = load_all_configs()["models"]["vision"]
        conf_thresh = float(vision_cfg["primary"].get("upstream_threshold", 0.50))
        ent_thresh = float(vision_cfg.get("ood_entropy_threshold", 0.75))

        inputs = loaded.processor(images=image, return_tensors="pt")
        with torch.no_grad():
            logits = loaded.model(**inputs).logits
            probs_tensor = torch.softmax(logits, dim=-1).squeeze(0)

        probs = probs_tensor.detach().cpu().tolist()
        sorted_indices = sorted(range(len(probs)), key=lambda i: probs[i], reverse=True)
        top_idx = sorted_indices[0]
        top_label = loaded.id2label.get(top_idx, str(top_idx))
        top_prob = float(probs[top_idx])

        known_labels = set(loaded.id2label.values())
        supported, ood_flag, warnings = evaluate_ood_guard(
            top_label=top_label,
            top_prob=top_prob,
            all_probs=[float(p) for p in probs],
            known_labels=known_labels,
            confidence_threshold=conf_thresh,
            entropy_threshold=ent_thresh,
        )

        if not supported or ood_flag:
            return {
                "supported": False,
                "crop": None,
                "condition": None,
                "label": None,
                "confidence": None,
                "top_k": [],
                "ood_flag": True,
                "warnings": warnings,
                "model_info": loaded.model_info,
            }

        crop, condition = parse_plantvillage_label(top_label)
        top_items = [
            ClassProbability(
                label=loaded.id2label.get(idx, str(idx)),
                prob=round(float(probs[idx]), 6),
            )
            for idx in sorted_indices[:top_k]
        ]
        return {
            "supported": True,
            "crop": crop,
            "condition": condition,
            "label": top_label,
            "confidence": round(top_prob, 6),
            "top_k": top_items,
            "ood_flag": False,
            "warnings": warnings,
            "model_info": loaded.model_info,
        }


vision_service = VisionClassifierService()

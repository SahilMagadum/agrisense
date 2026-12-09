"""Application settings and YAML config loader for AgriSense."""

from __future__ import annotations

import hashlib
import json
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


def _resolve_project_root() -> Path:
    """Resolve the agrisense repository root directory."""
    # backend/app/core/config.py -> parents[3] == agrisense/
    return Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    """Environment-backed runtime settings (reads .env if present)."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "dev"
    log_level: str = "INFO"
    database_url: str = Field(default="sqlite:///./data/agrisense.db")
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    backend_host: str = "0.0.0.0"
    backend_port: int = 8000
    hf_home: str = "./data/hf_cache"
    hf_hub_offline: bool = False
    image_model_id: str = "neghani/plantvillage-mobilenetv2"
    seed: int = 42
    n_repeats: int = 3
    target_selective_accuracy: float = 0.90
    min_coverage: float = 0.20
    upload_max_bytes: int = 5_242_880

    @property
    def root_dir(self) -> Path:
        return _resolve_project_root()

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def resolved_database_url(self) -> str:
        url = self.database_url
        if url.startswith("sqlite:///./"):
            rel = url.removeprefix("sqlite:///./")
            abs_path = (self.root_dir / rel).resolve()
            abs_path.parent.mkdir(parents=True, exist_ok=True)
            return f"sqlite:///{abs_path.as_posix()}"
        return url


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()


def _load_yaml(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    if not isinstance(data, dict):
        raise ValueError(f"Expected YAML mapping in {path}")
    return data


@lru_cache(maxsize=1)
def load_all_configs() -> dict[str, dict[str, Any]]:
    """Load frozen features, validation_rules, and models YAML configs."""
    root = get_settings().root_dir
    cfg_dir = root / "config"
    return {
        "features": _load_yaml(cfg_dir / "features.yaml"),
        "validation_rules": _load_yaml(cfg_dir / "validation_rules.yaml"),
        "models": _load_yaml(cfg_dir / "models.yaml"),
    }


def compute_config_hash(payload: Any | None = None) -> str:
    """Return deterministic sha256:<hex> hash of frozen configs (and optional payload)."""
    target = payload if payload is not None else load_all_configs()
    canonical = json.dumps(target, sort_keys=True, separators=(",", ":"), default=str)
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]
    return f"sha256:{digest}"

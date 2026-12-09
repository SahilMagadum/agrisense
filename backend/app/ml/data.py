"""Dataset loader (HF/local CSV), schema validation and stratified 70/15/15 split.

Owned by Agent ML. The HF mirror is fetched through the public datasets-server HTTP API
so no optional `datasets` package is required; a downloaded copy is cached under
``data/raw/crop_recommendation.csv``. If neither the cache nor the Hub is reachable,
``DatasetMissingError`` is raised with an operator-facing message.
"""

from __future__ import annotations

import hashlib
import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping
from urllib.parse import quote
from urllib.request import urlopen

import numpy as np
import pandas as pd
import yaml
from sklearn.model_selection import train_test_split

HF_DATASET_ID = "Samarth-27/Crop-Recommendation-Parameters"
REQUIRED_COLUMNS = ["N", "P", "K", "temperature", "humidity", "ph", "rainfall", "label"]
MODEL_FEATURES = REQUIRED_COLUMNS[:-1]


class DatasetMissingError(RuntimeError):
    """Raised when the tabular dataset cannot be located or fetched."""


@dataclass(frozen=True)
class DatasetSplits:
    X_train: np.ndarray
    X_val: np.ndarray
    X_test: np.ndarray
    y_train: np.ndarray
    y_val: np.ndarray
    y_test: np.ndarray
    feature_names: list[str]
    class_names: list[str]
    train_split_hash: str
    dataset_sha256: str


def load_configs(root: Path | str | None = None) -> dict[str, Any]:
    """Parse the three frozen YAML configs into a single dict passed to all ml functions."""
    base = Path(root) if root is not None else Path(__file__).resolve().parents[3]
    config_dir = base / "config"
    out: dict[str, Any] = {"root": str(base)}
    for name in ("features", "validation_rules", "models"):
        with (config_dir / f"{name}.yaml").open("r", encoding="utf-8") as fh:
            key = "validation" if name == "validation_rules" else name
            out[key] = yaml.safe_load(fh)
    return out


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _fetch_hub_dataframe(dataset_id: str, timeout: int = 30) -> pd.DataFrame:
    base = "https://datasets-server.huggingface.co"
    encoded = quote(dataset_id, safe="")
    try:
        with urlopen(f"{base}/splits?dataset={encoded}", timeout=timeout) as resp:
            split_payload = json.load(resp)
        splits = split_payload.get("splits") or []
        if not splits:
            raise ValueError("no splits returned")
        chosen = next((s for s in splits if s.get("split") == "train"), splits[0])
        config, split = chosen["config"], chosen["split"]

        rows: list[dict[str, Any]] = []
        offset, length = 0, 100  # datasets-server /rows caps length at 100
        while True:
            url = (
                f"{base}/rows?dataset={encoded}&config={quote(config, safe='')}"
                f"&split={quote(split, safe='')}&offset={offset}&length={length}"
            )
            with urlopen(url, timeout=timeout) as resp:
                payload = json.load(resp)
            batch = payload.get("rows") or []
            if not batch:
                break
            rows.extend(item["row"] for item in batch)
            offset += len(batch)
            total = int(payload.get("num_rows_total", 0))
            if total and offset >= total:
                break
            if len(batch) < length:
                break
        if not rows:
            raise ValueError("empty dataset")
        return pd.DataFrame(rows)
    except Exception as exc:  # noqa: BLE001 - operator-facing message is the contract
        raise DatasetMissingError(
            f"Could not fetch {dataset_id!r} from the Hugging Face datasets server "
            f"({exc}). Place a CSV with columns {REQUIRED_COLUMNS} at "
            "data/raw/crop_recommendation.csv and retry."
        ) from exc


def _normalise_frame(frame: pd.DataFrame) -> pd.DataFrame:
    missing = [c for c in REQUIRED_COLUMNS if c not in frame.columns]
    if missing:
        raise DatasetMissingError(
            f"Dataset is missing required columns {missing}; expected {REQUIRED_COLUMNS}. "
            "Place a valid CSV at data/raw/crop_recommendation.csv."
        )
    out = frame[REQUIRED_COLUMNS].copy()
    for col in MODEL_FEATURES:
        out[col] = pd.to_numeric(out[col], errors="coerce")
    out["label"] = out["label"].astype(str).str.strip()
    out = out.dropna(subset=MODEL_FEATURES)
    out = out[out["label"].str.len() > 0].reset_index(drop=True)
    if len(out) < 50:
        raise DatasetMissingError("Dataset has fewer than 50 usable rows after cleaning.")
    return out


def load_dataset(cfg: Mapping[str, Any] | None = None, root: Path | str | None = None) -> pd.DataFrame:
    """Return the cleaned tabular dataset, caching a Hub download as a local CSV."""
    cfg = dict(cfg or {})
    base = Path(cfg.get("root") or root or Path(__file__).resolve().parents[3])
    csv_path = base / "data" / "raw" / "crop_recommendation.csv"

    if csv_path.exists():
        try:
            return _normalise_frame(pd.read_csv(csv_path))
        except DatasetMissingError:
            raise
        except Exception as exc:  # noqa: BLE001
            raise DatasetMissingError(f"Cannot read {csv_path}: {exc}") from exc

    frame = _fetch_hub_dataframe(os.getenv("HF_CROP_DATASET", HF_DATASET_ID))
    frame = _normalise_frame(frame)
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    frame.to_csv(csv_path, index=False)
    return frame


def get_splits(cfg: Mapping[str, Any] | None = None, seed: int = 42) -> DatasetSplits:
    """Deterministic stratified 70/15/15 split; only train is ever used for fitting."""
    cfg = dict(cfg or {})
    validation = cfg.get("validation") or {}
    split_cfg = validation.get("split") or {}
    train_pct = float(split_cfg.get("train", 0.70))
    val_pct = float(split_cfg.get("val", 0.15))
    if not 0 < train_pct < 1 or not 0 < val_pct < 1:
        raise ValueError("Invalid split fractions in validation_rules.yaml")

    frame = load_dataset(cfg, root=cfg.get("root"))
    base = Path(cfg.get("root") or Path(__file__).resolve().parents[3])
    dataset_sha = _sha256_file(base / "data" / "raw" / "crop_recommendation.csv")

    X = frame[MODEL_FEATURES].to_numpy(dtype=np.float64)
    y = frame["label"].to_numpy(dtype=str)
    class_names = sorted(np.unique(y).tolist())
    y_encoded = np.searchsorted(np.array(class_names), y)

    idx = np.arange(len(frame))
    train_idx, rest_idx = train_test_split(
        idx, train_size=train_pct, random_state=seed, stratify=y_encoded
    )
    val_fraction = val_pct / (1.0 - train_pct)
    val_idx, test_idx = train_test_split(
        rest_idx, train_size=val_fraction, random_state=seed, stratify=y_encoded[rest_idx]
    )
    train_idx = np.sort(train_idx)

    split_key = dataset_sha + "|" + ",".join(str(int(i)) for i in train_idx)
    train_split_hash = hashlib.sha256(split_key.encode("utf-8")).hexdigest()

    return DatasetSplits(
        X_train=X[train_idx],
        X_val=X[val_idx],
        X_test=X[test_idx],
        y_train=y[train_idx],
        y_val=y[val_idx],
        y_test=y[test_idx],
        feature_names=list(MODEL_FEATURES),
        class_names=class_names,
        train_split_hash=train_split_hash,
        dataset_sha256=dataset_sha,
    )

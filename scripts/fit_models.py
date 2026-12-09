"""Fit (or load) the tabular bundle and print a factual summary of the cached artifacts.

Owned by Agent ML. Run from anywhere:  python scripts/fit_models.py [--force]
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.ml.classifier import load_or_fit_tabular_bundle  # noqa: E402
from app.ml.data import load_configs  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--force", action="store_true", help="refit and overwrite cached artifacts")
    parser.add_argument("--root", type=Path, default=ROOT, help="agrisense project root")
    args = parser.parse_args()

    cfg = load_configs(args.root)
    bundle = load_or_fit_tabular_bundle(cfg, force=args.force)
    print(
        json.dumps(
            {
                "model_version": bundle.model_version,
                "config_hash": bundle.config_hash,
                "dataset_sha256": bundle.dataset_sha256,
                "train_split_hash": bundle.train_split_hash,
                "n_features": len(bundle.feature_names),
                "n_classes": len(bundle.class_names),
                "n_subset_models": bundle.subset_bank.n_models,
                "tau": bundle.tau,
                "eps": bundle.eps,
                "calibration_warning": bundle.calibration_warning,
                "fit_ms_by_strategy": bundle.fit_ms_by_strategy,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()

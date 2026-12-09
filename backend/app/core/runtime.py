"""Runtime state manager for tabular artifacts, cached analytics, and background experiments."""

from __future__ import annotations

import logging
import threading
import uuid
from typing import Any

from app.core.config import compute_config_hash, get_settings
from app.db import repo
from app.db.session import get_session_factory
from app.ml.classifier import TabularBundle, load_or_fit_tabular_bundle
from app.ml.clustering import compute_clusters
from app.ml.data import DatasetMissingError, DatasetSplits, get_splits, load_configs
from app.ml.experiment_runner import run_experiment
from app.ml.feature_importance import compute_feature_importance
from app.schemas import ExperimentCreateRequest

logger = logging.getLogger(__name__)


class RuntimeState:
    """Thread-safe holder for loaded ML bundle and background experiment execution."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._exp_lock = threading.Lock()
        self.bundle: TabularBundle | None = None
        self.splits: DatasetSplits | None = None
        self.ml_error: str | None = None
        self._live_progress: dict[str, tuple[int, int]] = {}

    @property
    def models_ready(self) -> bool:
        return self.bundle is not None

    def load_tabular(self, force: bool = False) -> TabularBundle | None:
        with self._lock:
            if self.bundle is not None and not force:
                return self.bundle
            try:
                cfg = load_configs()
                bundle = load_or_fit_tabular_bundle(cfg, force=force)
                splits = get_splits(cfg, bundle.seed)

                if bundle.feature_importance is None:
                    bundle.feature_importance = compute_feature_importance(bundle, splits)
                if bundle.clustering is None:
                    cl_cfg = cfg["models"]["tabular"]["clustering"]
                    k_range = tuple(cl_cfg.get("k_range", [2, 10]))
                    threshold = float(cl_cfg.get("silhouette_threshold", 0.25))
                    bundle.clustering = compute_clusters(
                        splits,
                        k_range=(int(k_range[0]), int(k_range[1])),
                        threshold=threshold,
                        seed=bundle.seed,
                    )

                self.bundle = bundle
                self.splits = splits
                self.ml_error = None
                self._persist_registry_entries(cfg, bundle)
                logger.info(
                    "Tabular bundle ready: version=%s tau=%.4f eps=%.4f",
                    bundle.model_version,
                    bundle.tau,
                    bundle.eps,
                )
                return self.bundle
            except DatasetMissingError as exc:
                self.ml_error = str(exc)
                logger.error("Tabular dataset missing: %s", exc)
                return None
            except Exception as exc:
                self.ml_error = str(exc)
                logger.exception("Failed to initialize tabular bundle: %s", exc)
                return None

    def _persist_registry_entries(self, cfg: dict[str, Any], bundle: TabularBundle) -> None:
        factory = get_session_factory()
        with factory() as db:
            repo.upsert_model_registry(
                db,
                name="crop_recommendation_tabular_bundle",
                kind="tabular",
                source=f"Samarth-27/Crop-Recommendation-Parameters@{bundle.dataset_sha256[:12]}",
                version=bundle.model_version,
                meta_json={
                    "tau": bundle.tau,
                    "eps": bundle.eps,
                    "min_features": bundle.min_features,
                    "calibration_method": bundle.uncertainty_calibrator.method,
                    "calibration_set_size": bundle.uncertainty_calibrator.set_size,
                    "target_selective_accuracy": bundle.uncertainty_calibrator.target,
                    "min_coverage": bundle.uncertainty_calibrator.min_coverage,
                    "calibration_warning": bundle.calibration_warning,
                    "dataset_sha256": bundle.dataset_sha256,
                    "train_split_hash": bundle.train_split_hash,
                    "config_hash": bundle.config_hash,
                    "fit_ms_by_strategy": bundle.fit_ms_by_strategy,
                },
            )
            vision_primary = cfg["models"]["vision"]["primary"]
            repo.upsert_model_registry(
                db,
                name=str(vision_primary["hf_id"]),
                kind="vision",
                source=str(vision_primary["revision"]),
                version=str(vision_primary.get("model_version", "main")),
                meta_json={
                    "license": vision_primary.get("license"),
                    "n_classes": vision_primary.get("n_classes"),
                    "dataset": vision_primary.get("dataset"),
                },
            )

    def get_live_progress(self, experiment_id: str) -> tuple[int, int] | None:
        return self._live_progress.get(experiment_id)

    def start_experiment_async(self, experiment_id: str, config: ExperimentCreateRequest) -> None:
        total = max(1, len(config.missing_levels) * len(config.algorithms) * config.n_repeats)
        self._live_progress[experiment_id] = (0, total)
        thread = threading.Thread(
            target=self._run_experiment_worker,
            args=(experiment_id, config),
            daemon=True,
            name=f"exp-{experiment_id[:10]}",
        )
        thread.start()

    def _run_experiment_worker(self, experiment_id: str, config: ExperimentCreateRequest) -> None:
        with self._exp_lock:
            factory = get_session_factory()
            with factory() as db:
                repo.mark_experiment_running(db, experiment_id)

            try:
                bundle = self.bundle or self.load_tabular()
                if bundle is None:
                    raise RuntimeError(self.ml_error or "Tabular model bundle is not ready.")

                def on_progress(done: int, total: int) -> None:
                    self._live_progress[experiment_id] = (done, total)

                rows = run_experiment(
                    config.model_dump(mode="json"),
                    progress_cb=on_progress,
                    bundle=bundle,
                )
                with factory() as db:
                    repo.add_experiment_results_batch(db, experiment_id, rows)
                    repo.mark_experiment_completed(db, experiment_id)
                logger.info("Experiment %s completed (%d rows).", experiment_id, len(rows))
            except Exception as exc:
                logger.exception("Experiment %s failed: %s", experiment_id, exc)
                with factory() as db:
                    repo.mark_experiment_failed(db, experiment_id, str(exc))
            finally:
                self._live_progress.pop(experiment_id, None)

    def maybe_seed_default_experiment(self) -> None:
        """Launch default benchmark experiment in background if DB has zero results."""
        if self.bundle is None:
            return
        factory = get_session_factory()
        with factory() as db:
            if repo.count_experiment_results(db) > 0:
                return
            # Avoid duplicate queued/running seed on quick restarts
            existing = repo.list_experiments(db)
            if any(e.status.value in ("queued", "running") for e in existing):
                return
            settings = get_settings()
            cfg = ExperimentCreateRequest(
                missing_levels=[0, 10, 20, 40, 60, 80],
                algorithms=["mean", "median", "knn", "available_only"],
                n_repeats=settings.n_repeats,
                seed=settings.seed,
                mechanism="mcar",
            )
            exp_id = f"exp_{uuid.uuid4().hex[:12]}"
            cfg_hash = compute_config_hash(cfg.model_dump(mode="json"))
            repo.create_experiment(db, experiment_id=exp_id, config=cfg, config_hash=cfg_hash)
        logger.info("Launching startup default experiment %s in background.", exp_id)
        self.start_experiment_async(exp_id, cfg)


runtime_state = RuntimeState()

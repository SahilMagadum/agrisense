"""SQLAlchemy ORM models matching the frozen Prompt 1 + CONTRACT_CHANGES.md schema."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    """Declarative base for AgriSense ORM models."""


class PredictionRecord(Base):
    __tablename__ = "predictions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, index=True
    )
    input_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    fields_report_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False)
    strategy: Mapped[str] = mapped_column(String(32), nullable=False)
    crop: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    probs_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False)
    uncertainty_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    abstained: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    abstain_reason: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    latency_ms: Mapped[float] = mapped_column(Float, nullable=False)
    image_analysis_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    model_version: Mapped[str] = mapped_column(String(64), nullable=False, default="tabular-v1.0.0")
    config_hash: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    model_info_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)


class ImageAnalysisRecord(Base):
    __tablename__ = "image_analyses"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, index=True
    )
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    label: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    supported: Mapped[bool] = mapped_column(Boolean, nullable=False)
    ood_flag: Mapped[bool] = mapped_column(Boolean, nullable=False)
    topk_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    warnings_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    model_version: Mapped[str] = mapped_column(String(64), nullable=False, default="main")
    model_info_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)


class ExperimentRecord(Base):
    __tablename__ = "experiments"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, index=True
    )
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    seed: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    config_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    config_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    results: Mapped[list[ExperimentResultRecord]] = relationship(
        back_populates="experiment",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class ExperimentResultRecord(Base):
    __tablename__ = "experiment_results"
    __table_args__ = (
        UniqueConstraint(
            "experiment_id",
            "missing_pct",
            "algorithm",
            "repeat",
            name="uq_exp_level_algo_repeat",
        ),
        Index("ix_experiment_results_experiment_id", "experiment_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    experiment_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("experiments.id", ondelete="CASCADE"),
        nullable=False,
    )
    missing_pct: Mapped[int] = mapped_column(Integer, nullable=False)
    effective_missing_pct: Mapped[float] = mapped_column(Float, nullable=False)
    algorithm: Mapped[str] = mapped_column(String(32), nullable=False)
    repeat: Mapped[int] = mapped_column(Integer, nullable=False)
    accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    precision_macro: Mapped[float] = mapped_column(Float, nullable=False)
    recall_macro: Mapped[float] = mapped_column(Float, nullable=False)
    f1_macro: Mapped[float] = mapped_column(Float, nullable=False)
    imputation_rmse: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    fit_ms: Mapped[float] = mapped_column(Float, nullable=False)
    infer_ms: Mapped[float] = mapped_column(Float, nullable=False)
    mean_entropy: Mapped[float] = mapped_column(Float, nullable=False)
    mean_margin: Mapped[float] = mapped_column(Float, nullable=False)
    coverage: Mapped[float] = mapped_column(Float, nullable=False)
    selective_accuracy: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    abstain_rate: Mapped[float] = mapped_column(Float, nullable=False)

    experiment: Mapped[ExperimentRecord] = relationship(back_populates="results")


class ModelRegistryRecord(Base):
    __tablename__ = "model_registry"
    __table_args__ = (
        UniqueConstraint("name", "version", name="uq_model_name_version"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    kind: Mapped[str] = mapped_column(String(32), nullable=False)
    source: Mapped[str] = mapped_column(String(256), nullable=False)
    version: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    meta_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)

"""Frozen Pydantic v2 API contract schemas for AgriSense (v1.0.0).

All request/response models live here. Changes after Prompt 1 MUST be recorded
in docs/CONTRACT_CHANGES.md and mirrored in frontend/src/api/types.ts.
"""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Annotated, Any, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field, field_validator


FiniteFloat = Annotated[float, Field(allow_inf_nan=False)]
FiniteNonNegFloat = Annotated[float, Field(allow_inf_nan=False, ge=0.0)]


class StrictSchema(BaseModel):
    """Base schema with strict finite-float and whitespace hygiene."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)


# ---------------------------------------------------------------------------
# Enums
# ---------------------------------------------------------------------------


class FieldInputStatus(str, Enum):
    provided = "provided"
    missing = "missing"
    unreliable = "unreliable"


class ValidationIssue(str, Enum):
    out_of_range = "out_of_range"
    non_numeric = "non_numeric"
    stale = "stale"
    unreliable = "unreliable"
    missing = "missing"
    unknown_field = "unknown_field"


class AlgorithmName(str, Enum):
    mean = "mean"
    median = "median"
    knn = "knn"
    available_only = "available_only"


class PredictionStrategy(str, Enum):
    mean = "mean"
    median = "median"
    knn = "knn"
    available_only = "available_only"
    auto = "auto"


class ReliabilityLevel(str, Enum):
    high = "high"
    medium = "medium"
    low = "low"
    insufficient = "insufficient"


class MissingMechanism(str, Enum):
    mcar = "mcar"
    whole_feature_dropout = "whole_feature_dropout"


class ExperimentStatus(str, Enum):
    queued = "queued"
    running = "running"
    completed = "completed"
    failed = "failed"


class ReportFormat(str, Enum):
    csv = "csv"
    json = "json"
    html = "html"


class ErrorCode(str, Enum):
    INVALID_FIELD = "INVALID_FIELD"
    OUT_OF_RANGE = "OUT_OF_RANGE"
    VALIDATION_ERROR = "VALIDATION_ERROR"
    NOT_FOUND = "NOT_FOUND"
    EXPERIMENT_NOT_FOUND = "EXPERIMENT_NOT_FOUND"
    FILE_TOO_LARGE = "FILE_TOO_LARGE"
    UNSUPPORTED_MEDIA = "UNSUPPORTED_MEDIA"
    DATASET_MISSING = "DATASET_MISSING"
    MODEL_NOT_READY = "MODEL_NOT_READY"
    INTERNAL_ERROR = "INTERNAL_ERROR"


# ---------------------------------------------------------------------------
# Error Envelope
# ---------------------------------------------------------------------------


class ErrorDetail(BaseModel):
    code: ErrorCode
    message: str
    details: Optional[Any] = None


class ErrorResponse(BaseModel):
    error: ErrorDetail


# ---------------------------------------------------------------------------
# Health & Schema
# ---------------------------------------------------------------------------


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    service: str = "agrisense"
    version: str
    db_ready: bool
    models_ready: bool
    timestamp: datetime


class FeatureSchema(BaseModel):
    name: str
    label: str
    unit: str
    min: float
    max: float
    used_by_model: bool
    optional: bool


class ReliabilityBandThreshold(BaseModel):
    min_prob: float
    max_entropy: float
    min_observed_ratio: float


class SchemaResponse(BaseModel):
    features: list[FeatureSchema]
    algorithms: list[AlgorithmName]
    missing_levels: list[int]
    missing_mechanisms: list[MissingMechanism]
    default_strategy: PredictionStrategy
    min_features: int
    stale_threshold_minutes: int
    entropy_normalization: str
    n_classes: int
    model_version: str
    abstention_rule: str
    reliability_bands: dict[Literal["high", "medium", "low"], ReliabilityBandThreshold]


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------


class ValidateFieldInput(StrictSchema):
    value: Optional[Union[FiniteFloat, str]] = None
    status: FieldInputStatus = FieldInputStatus.provided
    age_minutes: Optional[FiniteNonNegFloat] = None

    @field_validator("value", mode="before")
    @classmethod
    def normalize_empty_string(cls, v: Any) -> Any:
        if isinstance(v, str) and v.strip() == "":
            return None
        return v


class ValidateRequest(StrictSchema):
    fields: dict[str, ValidateFieldInput]


class ValidationFlag(BaseModel):
    name: str
    issue: ValidationIssue
    rule: str
    message: Optional[str] = None


class ValidateResponse(BaseModel):
    valid: bool
    flags: list[ValidationFlag]


# ---------------------------------------------------------------------------
# Prediction (Tabular Crop Recommendation)
# ---------------------------------------------------------------------------


class PredictFieldInput(StrictSchema):
    value: Optional[FiniteFloat] = None
    status: FieldInputStatus = FieldInputStatus.provided
    age_minutes: Optional[FiniteNonNegFloat] = None


class PredictRequest(StrictSchema):
    fields: dict[str, PredictFieldInput]
    strategy: PredictionStrategy = PredictionStrategy.auto
    treat_unreliable_as_missing: bool = True
    image_analysis_id: Optional[str] = None


class ClassProbability(BaseModel):
    label: str
    prob: FiniteFloat


class EmpiricalReference(BaseModel):
    missing_pct: int
    algorithm: AlgorithmName
    mean_accuracy: FiniteFloat
    mean_selective_accuracy: Optional[FiniteFloat] = None
    n_repeats: int
    experiment_id: str


class UncertaintyInfo(BaseModel):
    entropy: FiniteFloat
    margin: FiniteFloat
    observed_ratio: FiniteFloat
    observed_count: int
    estimated_count: int
    reliability_level: ReliabilityLevel
    empirical_reference: Optional[EmpiricalReference] = None
    disclaimer: str = (
        "Model confidence is a calibrated statistical indicator, not a promise "
        "of real-world agronomic correctness."
    )


class FieldReportItem(BaseModel):
    name: str
    original_status: FieldInputStatus
    used_value: Optional[FiniteFloat] = None
    is_estimated: bool
    method: str


class TabularModelInfo(BaseModel):
    model_version: str
    config_hash: str
    n_features: int
    n_classes: int
    tau: FiniteFloat
    eps: FiniteFloat
    min_features: int


class PredictResponse(BaseModel):
    prediction_id: str
    crop: Optional[str] = None
    top_k: list[ClassProbability]
    abstained: bool
    abstain_reason: Optional[str] = None
    uncertainty: UncertaintyInfo
    fields_report: list[FieldReportItem]
    strategy_used: AlgorithmName
    latency_ms: FiniteNonNegFloat
    model_info: TabularModelInfo
    image_analysis_id: Optional[str] = None


# ---------------------------------------------------------------------------
# Image Classification (Independent Stream)
# ---------------------------------------------------------------------------


class UpstreamModelMetric(BaseModel):
    plantvillage_test_accuracy: Optional[float] = None
    cropped_plantdoc_accuracy: Optional[float] = None
    source_url: Optional[str] = None


class ImageModelInfo(BaseModel):
    hf_id: str
    model_version: str = "main"
    dataset: str
    n_classes: int
    license: str
    upstream_reported: Optional[UpstreamModelMetric] = None


class ImageAnalyzeResponse(BaseModel):
    analysis_id: str
    supported: bool
    crop: Optional[str] = None
    condition: Optional[str] = None
    label: Optional[str] = None
    confidence: Optional[FiniteFloat] = None
    top_k: list[ClassProbability] = Field(default_factory=list)
    ood_flag: bool
    warnings: list[str] = Field(default_factory=list)
    model_info: ImageModelInfo


class SupportedImageClass(BaseModel):
    index: int
    label: str
    crop: str
    condition: str


class SupportedClassesResponse(BaseModel):
    model_info: ImageModelInfo
    n_classes: int
    crops: list[str]
    classes: list[SupportedImageClass]


# ---------------------------------------------------------------------------
# Experiments & Benchmarking
# ---------------------------------------------------------------------------


ALLOWED_MISSING_LEVELS = {0, 10, 20, 40, 60, 80}


class ExperimentCreateRequest(StrictSchema):
    missing_levels: list[int] = Field(default_factory=lambda: [0, 10, 20, 40, 60, 80], min_length=1)
    algorithms: list[AlgorithmName] = Field(
        default_factory=lambda: [
            AlgorithmName.mean,
            AlgorithmName.median,
            AlgorithmName.knn,
            AlgorithmName.available_only,
        ],
        min_length=1,
    )
    n_repeats: int = Field(default=3, ge=1, le=10)
    seed: int = Field(default=42, ge=0, le=2_147_483_647)
    mechanism: MissingMechanism = MissingMechanism.mcar

    @field_validator("missing_levels")
    @classmethod
    def validate_missing_levels(cls, values: list[int]) -> list[int]:
        deduped = sorted(set(values))
        invalid = [v for v in deduped if v not in ALLOWED_MISSING_LEVELS]
        if invalid:
            raise ValueError(
                f"missing_levels must be subset of {sorted(ALLOWED_MISSING_LEVELS)}, got {invalid}"
            )
        return deduped


class ExperimentCreateResponse(BaseModel):
    experiment_id: str
    status: ExperimentStatus
    config_hash: str


class ExperimentProgress(BaseModel):
    completed_runs: int
    total_runs: int
    pct: float


class ExperimentSummaryMeta(BaseModel):
    experiment_id: str
    status: ExperimentStatus
    created_at: datetime
    started_at: Optional[datetime] = None
    finished_at: Optional[datetime] = None
    seed: int
    config_hash: str
    config: ExperimentCreateRequest
    progress: ExperimentProgress
    error: Optional[str] = None


class ExperimentListResponse(BaseModel):
    experiments: list[ExperimentSummaryMeta]


class ExperimentResultRow(BaseModel):
    missing_pct: int
    effective_missing_pct: float
    algorithm: AlgorithmName
    repeat: int
    accuracy: float
    precision_macro: float
    recall_macro: float
    f1_macro: float
    imputation_rmse: Optional[float] = None
    fit_ms: float
    infer_ms: float
    mean_entropy: float
    mean_margin: float
    coverage: float
    selective_accuracy: Optional[float] = None
    abstain_rate: float


class ExperimentAggregateRow(BaseModel):
    missing_pct: int
    effective_missing_pct_mean: float
    algorithm: AlgorithmName
    n_repeats: int
    accuracy_mean: float
    accuracy_std: float
    precision_macro_mean: float
    precision_macro_std: float
    recall_macro_mean: float
    recall_macro_std: float
    f1_macro_mean: float
    f1_macro_std: float
    imputation_rmse_mean: Optional[float] = None
    imputation_rmse_std: Optional[float] = None
    fit_ms_mean: float
    infer_ms_mean: float
    mean_entropy_mean: float
    mean_margin_mean: float
    coverage_mean: float
    coverage_std: float
    selective_accuracy_mean: Optional[float] = None
    selective_accuracy_std: Optional[float] = None
    abstain_rate_mean: float
    abstain_rate_std: float


class ExperimentDetailResponse(ExperimentSummaryMeta):
    results: list[ExperimentResultRow] = Field(default_factory=list)
    summary: list[ExperimentAggregateRow] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Analytics
# ---------------------------------------------------------------------------


class AnalyticsOverviewResponse(BaseModel):
    has_runs: bool
    total_predictions: int
    total_image_analyses: int
    total_experiments: int
    completed_experiments: int
    abstain_rate: Optional[float] = None
    mean_latency_ms: Optional[float] = None
    latest_experiment_id: Optional[str] = None
    best_strategy_at_40pct: Optional[AlgorithmName] = None


class PredictionHistoryItem(BaseModel):
    prediction_id: str
    created_at: datetime
    strategy: AlgorithmName
    crop: Optional[str] = None
    abstained: bool
    abstain_reason: Optional[str] = None
    reliability_level: ReliabilityLevel
    observed_ratio: float
    latency_ms: float
    image_analysis_id: Optional[str] = None


class ImageHistoryItem(BaseModel):
    analysis_id: str
    created_at: datetime
    filename: str
    label: Optional[str] = None
    confidence: Optional[float] = None
    supported: bool
    ood_flag: bool


class AnalyticsHistoryResponse(BaseModel):
    predictions: list[PredictionHistoryItem]
    image_analyses: list[ImageHistoryItem]


class FeatureImportanceItem(BaseModel):
    name: str
    rf_importance: float
    permutation_importance_mean: float
    permutation_importance_std: float
    mutual_information: float


class FeatureImportanceResponse(BaseModel):
    model_version: str
    computed: bool
    features: list[FeatureImportanceItem]


class ClusterCandidate(BaseModel):
    k: int
    silhouette: float


class ClusterSummary(BaseModel):
    cluster_id: int
    size: int
    top_crops: list[str]
    centroid: dict[str, float]


class ClustersResponse(BaseModel):
    computed: bool
    meaningful: bool
    silhouette_threshold: float
    best_k: Optional[int] = None
    best_silhouette: Optional[float] = None
    message: str
    candidates: list[ClusterCandidate] = Field(default_factory=list)
    clusters: list[ClusterSummary] = Field(default_factory=list)


class MissingFeatureStat(BaseModel):
    name: str
    provided_count: int
    missing_count: int
    unreliable_count: int
    estimated_count: int


class MissingDistributionResponse(BaseModel):
    total_predictions: int
    per_feature: list[MissingFeatureStat]


class ComplexityPoint(BaseModel):
    algorithm: AlgorithmName
    n_train: int
    m_query: int
    d_features: int
    fit_ms: float
    infer_ms: float
    theoretical_fit: str
    theoretical_infer: str


class ComplexityResponse(BaseModel):
    measured: bool
    points: list[ComplexityPoint]
    notes: Optional[str] = None

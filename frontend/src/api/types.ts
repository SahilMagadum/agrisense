/**
 * Frozen TypeScript API contract types for AgriSense (v1.0.0).
 *
 * Mirrors backend/app/schemas.py. Changes after Prompt 1 MUST be recorded in
 * docs/CONTRACT_CHANGES.md and applied synchronously to both files.
 */

export type FieldInputStatus = "provided" | "missing" | "unreliable";

export type ValidationIssue =
  | "out_of_range"
  | "non_numeric"
  | "stale"
  | "unreliable"
  | "missing"
  | "unknown_field";

export type AlgorithmName = "mean" | "median" | "knn" | "available_only";

export type PredictionStrategy = AlgorithmName | "auto";

export type ReliabilityLevel = "high" | "medium" | "low" | "insufficient";

export type MissingMechanism = "mcar" | "whole_feature_dropout";

export type ExperimentStatus = "queued" | "running" | "completed" | "failed";

export type ReportFormat = "csv" | "json" | "html";

export type ErrorCode =
  | "INVALID_FIELD"
  | "OUT_OF_RANGE"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "EXPERIMENT_NOT_FOUND"
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_MEDIA"
  | "DATASET_MISSING"
  | "MODEL_NOT_READY"
  | "INTERNAL_ERROR";

export interface ApiErrorDetail {
  code: ErrorCode;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  error: ApiErrorDetail;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  service: string;
  version: string;
  db_ready: boolean;
  models_ready: boolean;
  timestamp: string;
}

export interface FeatureSchema {
  name: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  used_by_model: boolean;
  optional: boolean;
}

export interface ReliabilityBandThreshold {
  min_prob: number;
  max_entropy: number;
  min_observed_ratio: number;
}

export interface SchemaResponse {
  features: FeatureSchema[];
  algorithms: AlgorithmName[];
  missing_levels: number[];
  missing_mechanisms: MissingMechanism[];
  default_strategy: PredictionStrategy;
  min_features: number;
  stale_threshold_minutes: number;
  entropy_normalization: string;
  n_classes: number;
  model_version: string;
  abstention_rule: string;
  reliability_bands: Record<"high" | "medium" | "low", ReliabilityBandThreshold>;
}

export interface ValidateFieldInput {
  value?: number | string | null;
  status?: FieldInputStatus;
  age_minutes?: number | null;
}

export interface ValidateRequest {
  fields: Record<string, ValidateFieldInput>;
}

export interface ValidationFlag {
  name: string;
  issue: ValidationIssue;
  rule: string;
  message?: string | null;
}

export interface ValidateResponse {
  valid: boolean;
  flags: ValidationFlag[];
}

export interface PredictFieldInput {
  value?: number | null;
  status?: FieldInputStatus;
  age_minutes?: number | null;
}

export interface PredictRequest {
  fields: Record<string, PredictFieldInput>;
  strategy: PredictionStrategy;
  treat_unreliable_as_missing: boolean;
  image_analysis_id?: string | null;
}

export interface ClassProbability {
  label: string;
  prob: number;
}

export interface EmpiricalReference {
  missing_pct: number;
  algorithm: AlgorithmName;
  mean_accuracy: number;
  mean_selective_accuracy?: number | null;
  n_repeats: number;
  experiment_id: string;
}

export interface UncertaintyInfo {
  entropy: number;
  margin: number;
  observed_ratio: number;
  observed_count: number;
  estimated_count: number;
  reliability_level: ReliabilityLevel;
  empirical_reference?: EmpiricalReference | null;
  disclaimer: string;
}

export interface FieldReportItem {
  name: string;
  original_status: FieldInputStatus;
  used_value?: number | null;
  is_estimated: boolean;
  method: string;
}

export interface TabularModelInfo {
  model_version: string;
  config_hash: string;
  n_features: number;
  n_classes: number;
  tau: number;
  eps: number;
  min_features: number;
}

export interface PredictResponse {
  prediction_id: string;
  crop?: string | null;
  top_k: ClassProbability[];
  abstained: boolean;
  abstain_reason?: string | null;
  uncertainty: UncertaintyInfo;
  fields_report: FieldReportItem[];
  strategy_used: AlgorithmName;
  latency_ms: number;
  model_info: TabularModelInfo;
  image_analysis_id?: string | null;
}

export interface UpstreamModelMetric {
  plantvillage_test_accuracy?: number | null;
  cropped_plantdoc_accuracy?: number | null;
  source_url?: string | null;
}

export interface ImageModelInfo {
  hf_id: string;
  model_version: string;
  dataset: string;
  n_classes: number;
  license: string;
  upstream_reported?: UpstreamModelMetric | null;
}

export interface ImageAnalyzeResponse {
  analysis_id: string;
  supported: boolean;
  crop?: string | null;
  condition?: string | null;
  label?: string | null;
  confidence?: number | null;
  top_k: ClassProbability[];
  ood_flag: boolean;
  warnings: string[];
  model_info: ImageModelInfo;
}

export interface SupportedImageClass {
  index: number;
  label: string;
  crop: string;
  condition: string;
}

export interface SupportedClassesResponse {
  model_info: ImageModelInfo;
  n_classes: number;
  crops: string[];
  classes: SupportedImageClass[];
}

export interface ExperimentCreateRequest {
  missing_levels: number[];
  algorithms: AlgorithmName[];
  n_repeats: number;
  seed: number;
  mechanism: MissingMechanism;
}

export interface ExperimentCreateResponse {
  experiment_id: string;
  status: ExperimentStatus;
  config_hash: string;
}

export interface ExperimentProgress {
  completed_runs: number;
  total_runs: number;
  pct: number;
}

export interface ExperimentSummaryMeta {
  experiment_id: string;
  status: ExperimentStatus;
  created_at: string;
  started_at?: string | null;
  finished_at?: string | null;
  seed: number;
  config_hash: string;
  config: ExperimentCreateRequest;
  progress: ExperimentProgress;
  error?: string | null;
}

export interface ExperimentListResponse {
  experiments: ExperimentSummaryMeta[];
}

export interface ExperimentResultRow {
  missing_pct: number;
  effective_missing_pct: number;
  algorithm: AlgorithmName;
  repeat: number;
  accuracy: number;
  precision_macro: number;
  recall_macro: number;
  f1_macro: number;
  imputation_rmse?: number | null;
  fit_ms: number;
  infer_ms: number;
  mean_entropy: number;
  mean_margin: number;
  coverage: number;
  selective_accuracy?: number | null;
  abstain_rate: number;
}

export interface ExperimentAggregateRow {
  missing_pct: number;
  effective_missing_pct_mean: number;
  algorithm: AlgorithmName;
  n_repeats: number;
  accuracy_mean: number;
  accuracy_std: number;
  precision_macro_mean: number;
  precision_macro_std: number;
  recall_macro_mean: number;
  recall_macro_std: number;
  f1_macro_mean: number;
  f1_macro_std: number;
  imputation_rmse_mean?: number | null;
  imputation_rmse_std?: number | null;
  fit_ms_mean: number;
  infer_ms_mean: number;
  mean_entropy_mean: number;
  mean_margin_mean: number;
  coverage_mean: number;
  coverage_std: number;
  selective_accuracy_mean?: number | null;
  selective_accuracy_std?: number | null;
  abstain_rate_mean: number;
  abstain_rate_std: number;
}

export interface ExperimentDetailResponse extends ExperimentSummaryMeta {
  results: ExperimentResultRow[];
  summary: ExperimentAggregateRow[];
}

export interface AnalyticsOverviewResponse {
  has_runs: boolean;
  total_predictions: number;
  total_image_analyses: number;
  total_experiments: number;
  completed_experiments: number;
  abstain_rate?: number | null;
  mean_latency_ms?: number | null;
  latest_experiment_id?: string | null;
  best_strategy_at_40pct?: AlgorithmName | null;
}

export interface PredictionHistoryItem {
  prediction_id: string;
  created_at: string;
  strategy: AlgorithmName;
  crop?: string | null;
  abstained: boolean;
  abstain_reason?: string | null;
  reliability_level: ReliabilityLevel;
  observed_ratio: number;
  latency_ms: number;
  image_analysis_id?: string | null;
}

export interface ImageHistoryItem {
  analysis_id: string;
  created_at: string;
  filename: string;
  label?: string | null;
  confidence?: number | null;
  supported: boolean;
  ood_flag: boolean;
}

export interface AnalyticsHistoryResponse {
  predictions: PredictionHistoryItem[];
  image_analyses: ImageHistoryItem[];
}

export interface FeatureImportanceItem {
  name: string;
  rf_importance: number;
  permutation_importance_mean: number;
  permutation_importance_std: number;
  mutual_information: number;
}

export interface FeatureImportanceResponse {
  model_version: string;
  computed: boolean;
  features: FeatureImportanceItem[];
}

export interface ClusterCandidate {
  k: number;
  silhouette: number;
}

export interface ClusterSummary {
  cluster_id: number;
  size: number;
  top_crops: string[];
  centroid: Record<string, number>;
}

export interface ClustersResponse {
  computed: boolean;
  meaningful: boolean;
  silhouette_threshold: number;
  best_k?: number | null;
  best_silhouette?: number | null;
  message: string;
  candidates: ClusterCandidate[];
  clusters: ClusterSummary[];
}

export interface MissingFeatureStat {
  name: string;
  provided_count: number;
  missing_count: number;
  unreliable_count: number;
  estimated_count: number;
}

export interface MissingDistributionResponse {
  total_predictions: number;
  per_feature: MissingFeatureStat[];
}

export interface ComplexityPoint {
  algorithm: AlgorithmName;
  n_train: number;
  m_query: number;
  d_features: number;
  fit_ms: number;
  infer_ms: number;
  theoretical_fit: string;
  theoretical_infer: string;
}

export interface ComplexityResponse {
  measured: boolean;
  points: ComplexityPoint[];
  notes?: string | null;
}

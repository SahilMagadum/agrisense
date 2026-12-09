# AgriSense API Contract (FROZEN v1.0.0)

> **Contract Freeze Policy**: After Prompt 1 exits, this contract is **FROZEN**.  
> Any modification to endpoints, schemas, error codes, or field semantics MUST be logged in [CONTRACT_CHANGES.md](./CONTRACT_CHANGES.md) and reflected synchronously in:
> - `backend/app/schemas.py` (Pydantic v2)
> - `frontend/src/api/types.ts` (TypeScript)

## 1. Conventions & Cross-Cutting Rules

- **Base URL prefix**: `/api` (FastAPI router mounted at `/api`; Vite dev server proxies `/api/*` -> `http://127.0.0.1:8000`).
- **Content-Type**: `application/json` for all endpoints except `POST /api/image/analyze` (`multipart/form-data`) and `GET /api/experiments/{id}/report?format=csv|html` (`text/csv` / `text/html`).
- **Missingness & Non-Finite Numbers**:
  - JSON payloads MUST represent missing numeric values as `null` (never `NaN`, `Infinity`, or `-Infinity`).
  - Pydantic schemas enforce `allow_inf_nan=False` (`FiniteFloat`), returning HTTP `422` with error code `INVALID_FIELD` on non-finite floats.
  - In `POST /api/validate`, empty string `""` is normalized to `null` (and flagged if `status="provided"`).
- **Two Independent Evidence Streams (D1)**:
  - `POST /api/predict` runs ONLY the tabular crop-recommendation model (`N, P, K, temperature, humidity, ph, rainfall`).
  - `image_analysis_id` may be supplied in `POST /api/predict` for **co-display and audit linkage only**; it MUST NEVER alter `crop`, `top_k`, `abstained`, or `uncertainty`.
- **Feature Scope (`used_by_model`) (D3)**:
  - `soil_moisture` is configured with `used_by_model: false`. It is validated for range/staleness and echoed in `fields_report` (`method: "not_used_by_model"`), but NEVER included in `observed_count`, `observed_ratio`, `min_features`, imputation, A4 bitmasks, or prediction.
- **No Fabricated Metrics**:
  - Upstream model-card metrics (if surfaced) MUST be tagged `upstream_reported` with source URL.
  - Analytics and empirical accuracy references read exclusively from persisted `experiment_results`. When no experiment runs exist, `empirical_reference` is `null` and analytics endpoints return empty lists with `has_runs: false`.

---

## 2. Error Envelope & HTTP Status Codes

All 4xx/5xx responses return:

```json
{
  "error": {
    "code": "INVALID_FIELD",
    "message": "Human-readable description",
    "details": {}
  }
}
```

### Canonical `ErrorCode` Enum
| Code | HTTP Status | When Used |
|---|---|---|
| `INVALID_FIELD` | `422` | Malformed input, NaN/Inf, unknown schema/enum value |
| `OUT_OF_RANGE` | `422` | Value outside hard validation bounds when strict rejection applies |
| `VALIDATION_ERROR` | `422` | FastAPI `RequestValidationError` normalized into error envelope |
| `NOT_FOUND` | `404` | Missing resource (prediction, image analysis, etc.) |
| `EXPERIMENT_NOT_FOUND` | `404` | Experiment ID does not exist |
| `FILE_TOO_LARGE` | `413` | Uploaded image exceeds `max_upload_bytes` |
| `UNSUPPORTED_MEDIA` | `415` | Uploaded file fails MIME or magic-byte check (not valid JPEG/PNG/WEBP) |
| `DATASET_MISSING` | `500` | `data/raw/crop_recommendation.csv` missing and auto-download disabled/failed |
| `MODEL_NOT_READY` | `503` / `500` | Required joblib artifacts or HF image weights not loaded |
| `INTERNAL_ERROR` | `500` | Unhandled server exception |

---

## 3. Endpoints

### 3.1 `GET /api/health`
Liveness and readiness probe.

**Response `200 OK`**:
```json
{
  "status": "ok",
  "service": "agrisense",
  "version": "0.1.0",
  "db_ready": false,
  "models_ready": false,
  "timestamp": "2026-12-01T12:00:00Z"
}
```

---

### 3.2 `GET /api/schema`
Config-driven UI & client metadata derived from `config/*.yaml` and persisted calibration metadata.

**Response `200 OK`**:
```json
{
  "features": [
    {
      "name": "N",
      "label": "Nitrogen",
      "unit": "kg/ha",
      "min": 0.0,
      "max": 140.0,
      "used_by_model": true,
      "optional": false
    }
  ],
  "algorithms": ["mean", "median", "knn", "available_only"],
  "missing_levels": [0, 10, 20, 40, 60, 80],
  "missing_mechanisms": ["mcar", "whole_feature_dropout"],
  "default_strategy": "auto",
  "min_features": 3,
  "stale_threshold_minutes": 1440,
  "entropy_normalization": "log(n_classes)",
  "n_classes": 22,
  "model_version": "unfitted",
  "abstention_rule": "abstain if observed_count < min_features or max_prob < tau or normalized_entropy > eps",
  "reliability_bands": {
    "high": {"min_prob": 0.85, "max_entropy": 0.25, "min_observed_ratio": 0.7},
    "medium": {"min_prob": 0.55, "max_entropy": 0.55, "min_observed_ratio": 0.4},
    "low": {"min_prob": 0.0, "max_entropy": 1.0, "min_observed_ratio": 0.0}
  }
}
```

---

### 3.3 `POST /api/validate`
Validates user-submitted sensor measurements against `config/features.yaml` and `config/validation_rules.yaml`.

**Request**:
```json
{
  "fields": {
    "N": {"value": 90, "status": "provided", "age_minutes": 30},
    "P": {"value": null, "status": "missing", "age_minutes": null},
    "K": {"value": 43, "status": "unreliable", "age_minutes": 2000}
  }
}
```
- `value`: `number | string | null` (`""` normalized to `null`; non-finite floats rejected with 422).
- `status`: `"provided" | "missing" | "unreliable"`.

**Response `200 OK`**:
```json
{
  "valid": false,
  "flags": [
    {
      "name": "P",
      "issue": "missing",
      "rule": "features.yaml:P.optional",
      "message": "Field marked missing or value is null"
    },
    {
      "name": "K",
      "issue": "stale",
      "rule": "validation_rules.yaml:stale_threshold_minutes",
      "message": "Measurement age 2000 min exceeds threshold 1440 min"
    },
    {
      "name": "K",
      "issue": "unreliable",
      "rule": "validation_rules.yaml:treat_unreliable_as_missing",
      "message": "Sensor reading flagged unreliable"
    }
  ]
}
```
- `issue` enum: `"out_of_range" | "non_numeric" | "stale" | "unreliable" | "missing" | "unknown_field"`.
- `rule` format: `"<config_file>:<key>"`.

---

### 3.4 `POST /api/predict`
Runs missing-data-resilient tabular crop recommendation and uncertainty/abstention assessment.

**Request**:
```json
{
  "fields": {
    "N": {"value": 90, "status": "provided", "age_minutes": 15},
    "P": {"value": null, "status": "missing"},
    "K": {"value": 43, "status": "provided"},
    "temperature": {"value": 20.8, "status": "provided"},
    "humidity": {"value": 82.0, "status": "provided"},
    "ph": {"value": 6.5, "status": "provided"},
    "rainfall": {"value": 202.9, "status": "provided"}
  },
  "strategy": "auto",
  "treat_unreliable_as_missing": true,
  "image_analysis_id": null
}
```
- `strategy`: `"mean" | "median" | "knn" | "available_only" | "auto"`.
- `image_analysis_id`: optional audit/co-display link only (ignored by tabular model).

**Response `200 OK`**:
```json
{
  "prediction_id": "pred_01J...",
  "crop": "rice",
  "top_k": [
    {"label": "rice", "prob": 0.94},
    {"label": "jute", "prob": 0.04},
    {"label": "maize", "prob": 0.02}
  ],
  "abstained": false,
  "abstain_reason": null,
  "uncertainty": {
    "entropy": 0.087,
    "margin": 0.90,
    "observed_ratio": 0.857,
    "observed_count": 6,
    "estimated_count": 1,
    "reliability_level": "high",
    "empirical_reference": {
      "missing_pct": 10,
      "algorithm": "knn",
      "mean_accuracy": 0.985,
      "mean_selective_accuracy": 0.992,
      "n_repeats": 3,
      "experiment_id": "exp_01J..."
    },
    "disclaimer": "Model confidence is a calibrated statistical indicator, not a promise of real-world agronomic correctness."
  },
  "fields_report": [
    {
      "name": "N",
      "original_status": "provided",
      "used_value": 90.0,
      "is_estimated": false,
      "method": "observed"
    },
    {
      "name": "P",
      "original_status": "missing",
      "used_value": 53.2,
      "is_estimated": true,
      "method": "knn_impute_k5"
    }
  ],
  "strategy_used": "knn",
  "latency_ms": 14.2,
  "model_info": {
    "model_version": "tabular-v1.0.0",
    "config_hash": "sha256:...",
    "n_features": 7,
    "n_classes": 22,
    "tau": 0.55,
    "eps": 0.45,
    "min_features": 3
  },
  "image_analysis_id": null
}
```
- When `abstained == true`, `crop` is `null`, `reliability_level` is `"insufficient"`, and `abstain_reason` states the triggered rule (`insufficient_observed_features`, `low_confidence`, `high_entropy`, or `all_features_missing`).
- Estimated (`is_estimated == true`) values are explicitly labeled with their imputation `method` and never presented as measurements.

---

### 3.5 `POST /api/image/analyze`
Multipart file upload (`field="file"`) for pretrained Hugging Face plant-disease inference.

**Validation**:
- Reject `> max_upload_bytes` (5 MB / `5242880` bytes) with `413 FILE_TOO_LARGE`.
- Reject non-image MIME or invalid magic bytes (JPEG/PNG/WEBP) with `415 UNSUPPORTED_MEDIA`, and corrupt/unreadable image payloads (PIL verify failure) with HTTP `400` (`INVALID_FIELD`).

**Response `200 OK`**:
```json
{
  "analysis_id": "img_01J...",
  "supported": true,
  "crop": "Tomato",
  "condition": "Early_blight",
  "label": "Tomato___Early_blight",
  "confidence": 0.912,
  "top_k": [
    {"label": "Tomato___Early_blight", "prob": 0.912},
    {"label": "Tomato___Late_blight", "prob": 0.051}
  ],
  "ood_flag": false,
  "warnings": [
    "Model trained primarily on lab-background PlantVillage images; field backgrounds reduce accuracy."
  ],
  "model_info": {
    "hf_id": "neghani/plantvillage-mobilenetv2",
    "model_version": "main",
    "dataset": "abdallahalidev/plantvillage-dataset (PlantVillage, 38 classes)",
    "n_classes": 38,
    "license": "apache-2.0",
    "upstream_reported": {
      "plantvillage_test_accuracy": 0.9917,
      "cropped_plantdoc_accuracy": 0.16,
      "source_url": "https://huggingface.co/neghani/plantvillage-mobilenetv2"
    }
  }
}
```
- `ood_flag` is a documented heuristic (`confidence < ood_confidence_threshold` or low entropy margin), NOT a calibrated OOD check.

---

### 3.6 `GET /api/image/supported-classes`
Returns the exact runtime `id2label` class list from the configured Hugging Face classifier (never hardcoded beyond config/model metadata).

**Response `200 OK`**:
```json
{
  "model_info": { "...": "ImageModelInfo" },
  "n_classes": 38,
  "crops": ["Apple", "Blueberry", "..."],
  "classes": [
    {"index": 0, "label": "Apple___Apple_scab", "crop": "Apple", "condition": "Apple_scab"}
  ]
}
```

---

### 3.7 `POST /api/experiments`
Schedules an asynchronous benchmark suite comparing algorithms on identical splits and masks.

**Request**:
```json
{
  "missing_levels": [0, 10, 20, 40, 60, 80],
  "algorithms": ["mean", "median", "knn", "available_only"],
  "n_repeats": 3,
  "seed": 42,
  "mechanism": "mcar"
}
```
- `n_repeats`: integer in `[1, 10]`.
- `missing_levels`: non-empty list of integers in `{0, 10, 20, 40, 60, 80}`.
- `mechanism`: `"mcar" | "whole_feature_dropout"`.

**Response `202 Accepted` (or `200 OK`)**:
```json
{
  "experiment_id": "exp_01J...",
  "status": "queued",
  "config_hash": "sha256:..."
}
```

---

### 3.8 `GET /api/experiments`
Lists experiment runs ordered newest-first.

**Response `200 OK`**:
```json
{
  "experiments": [
    {
      "experiment_id": "exp_01J...",
      "status": "completed",
      "created_at": "2026-12-01T12:00:00Z",
      "started_at": "2026-12-01T12:00:01Z",
      "finished_at": "2026-12-01T12:00:12Z",
      "seed": 42,
      "config_hash": "sha256:...",
      "config": { "...": "ExperimentCreateRequest" },
      "progress": {"completed_runs": 72, "total_runs": 72, "pct": 100.0},
      "error": null
    }
  ]
}
```

---

### 3.9 `GET /api/experiments/{id}`
Returns full experiment config, per-run rows, and mean ± std summary grouped by `(missing_pct, algorithm)`.

**Response `200 OK`**:
```json
{
  "experiment_id": "exp_01J...",
  "status": "completed",
  "created_at": "2026-12-01T12:00:00Z",
  "started_at": "2026-12-01T12:00:01Z",
  "finished_at": "2026-12-01T12:00:12Z",
  "seed": 42,
  "config_hash": "sha256:...",
  "config": { "...": "ExperimentCreateRequest" },
  "progress": {"completed_runs": 72, "total_runs": 72, "pct": 100.0},
  "error": null,
  "results": [
    {
      "missing_pct": 20,
      "effective_missing_pct": 20.1,
      "algorithm": "knn",
      "repeat": 0,
      "accuracy": 0.978,
      "precision_macro": 0.979,
      "recall_macro": 0.978,
      "f1_macro": 0.978,
      "imputation_rmse": 0.412,
      "fit_ms": 120.5,
      "infer_ms": 48.3,
      "mean_entropy": 0.14,
      "mean_margin": 0.86,
      "coverage": 0.96,
      "selective_accuracy": 0.987,
      "abstain_rate": 0.04
    }
  ],
  "summary": [
    {
      "missing_pct": 20,
      "effective_missing_pct_mean": 20.1,
      "algorithm": "knn",
      "n_repeats": 3,
      "accuracy_mean": 0.978,
      "accuracy_std": 0.004,
      "precision_macro_mean": 0.979,
      "precision_macro_std": 0.004,
      "recall_macro_mean": 0.978,
      "recall_macro_std": 0.004,
      "f1_macro_mean": 0.978,
      "f1_macro_std": 0.004,
      "imputation_rmse_mean": 0.412,
      "imputation_rmse_std": 0.015,
      "fit_ms_mean": 120.5,
      "infer_ms_mean": 48.3,
      "mean_entropy_mean": 0.14,
      "mean_margin_mean": 0.86,
      "coverage_mean": 0.96,
      "coverage_std": 0.01,
      "selective_accuracy_mean": 0.987,
      "selective_accuracy_std": 0.003,
      "abstain_rate_mean": 0.04,
      "abstain_rate_std": 0.01
    }
  ]
}
```

---

### 3.10 `GET /api/experiments/{id}/report?format=csv|json|html`
Exports experiment results in `csv` (`text/csv`), `html` (`text/html`), or `json` (`application/json`). Returns `404 EXPERIMENT_NOT_FOUND` if missing, or `422 INVALID_FIELD` for unsupported `format`.

---

### 3.11 Analytics Endpoints (`/api/analytics/*`)

- **`GET /api/analytics/overview`**:
  `{has_runs, total_predictions, total_image_analyses, total_experiments, completed_experiments, abstain_rate, mean_latency_ms, latest_experiment_id, best_strategy_at_40pct?}`
- **`GET /api/analytics/history?limit=25`**:
  `{predictions: PredictionHistoryItem[], image_analyses: ImageHistoryItem[]}`
- **`GET /api/analytics/feature-importance`**:
  `{model_version, computed, features: [{name, rf_importance, permutation_importance_mean, permutation_importance_std, mutual_information}]}`
- **`GET /api/analytics/clusters`**:
  `{computed, meaningful, silhouette_threshold, best_k?, best_silhouette?, message, candidates: [{k, silhouette}], clusters: [{cluster_id, size, top_crops[], centroid{}}]}`
  (If `best_silhouette < silhouette_threshold`, `meaningful=false` and `message="not supported by data"`.)
- **`GET /api/analytics/missing-distribution`**:
  `{total_predictions, per_feature: [{name, provided_count, missing_count, unreliable_count, estimated_count}]}`
- **`GET /api/analytics/complexity`**:
  `{measured, points: [{algorithm, n_train, m_query, d_features, fit_ms, infer_ms, theoretical_fit, theoretical_infer}], notes}`

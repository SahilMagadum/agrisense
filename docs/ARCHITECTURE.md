# AgriSense — Architecture (PROMPT 1)

Status: **frozen design, no feature code**. All literal identifiers come from the frozen
`docs/API_CONTRACT.md`, `config/*.yaml` and `backend/app/schemas.py`. Shared-file changes
must be logged in `docs/CONTRACT_CHANGES.md`.

## 1. Scope and non-goals

AgriSense is a one-day, demonstrable prototype for PS-07: "build models that operate when
images, weather records or soil measurements are unavailable, delayed or unreliable."

Non-goals, explicitly rejected:

- **No image model training from scratch.** A pinned pretrained HF classifier is used as-is.
- **No fusion of image and tabular evidence** (D1). They are two independent evidence
  streams. `image_analysis_id` on `POST /predict` is an audit/co-display linkage only and
  is strictly ignored by tabular prediction, uncertainty and abstention.
- **No invented benchmark values.** Every number rendered by the UI comes from an API
  response backed by a stored run. Anything else is labelled `DEMO DATA`.
- **No estimated value presented as a measurement.** `fields_report` marks every imputed
  field with `is_estimated: true` and its `method`.

## 2. Module map A–F

| Module | Owned paths | Responsibility |
| --- | --- | --- |
| **A — API & Contract** | `backend/app/main.py`, `api/`, `core/`, `schemas.py` | FastAPI routes, Pydantic v2 request/response models, global error envelope, CORS, `/api/health`, `/schema` |
| **B — Data & Validation** | `config/`, `ml/data.py`, `ml/validation.py`, `ml/masking.py` | Config-driven feature registry, per-field flags, split manifest, shared mask manifests |
| **C — Tabular ML** | `ml/imputers.py`, `classifier.py`, `subset_models.py`, `uncertainty.py`, `metrics.py`, `experiment_runner.py`, `feature_importance.py`, `clustering.py` | A1–A4, calibration, metrics, feature selection, KMeans, experiment orchestration |
| **D — Vision** | `vision/classifier.py`, `vision/guard.py`, `api/image.py` | Pinned HF classifier, preprocessing, `supported` from `id2label`, heuristic OOD flag |
| **E — Persistence & Reports** | `db/`, `reports/`, `model_registry` rows | SQLAlchemy models, WAL SQLite, joblib artifacts, CSV/JSON/HTML reports |
| **F — Frontend** | `frontend/src/` | React + Vite + Tailwind v3 + Recharts + Lucide pages against the frozen contract |

Ownership is per-module and disjoint; see `docs/AGENT_PLAN.md`.

## 3. Data flow

```mermaid
flowchart TD
    subgraph IMG[Image stream — independent]
        PHOTO[Leaf photo] --> GUARD[Guard: magic bytes + size cap]
        GUARD --> HF[Pinned HF MobileNetV2 classifier]
        HF --> SUP[supported from runtime id2label + heuristic ood_flag]
    end

    subgraph TAB[Tabular stream]
        JSON[Soil / weather JSON] --> VAL[POST /api/validate: flags + rule provenance]
        VAL --> PRED[POST /api/predict: 7 used_by_model features]
        PRED --> MASK[Shared mask manifest: mechanism / level / repeat / seed]
        MASK --> A1[A1 mean + RF]
        MASK --> A2[A2 median + RF]
        MASK --> A3[A3 KNN distance-weighted + RF]
        MASK --> A4[A4 available-only: 127 cached subset forests]
        A1 --> UNC[Uncertainty: max_prob, entropy, margin]
        A2 --> UNC
        A3 --> UNC
        A4 --> UNC
        UNC --> GATE[Abstain if observed < 3 OR max_prob < tau OR entropy > eps]
    end

    SUP --> API[FastAPI /api]
    GATE --> API
    API --> DB[(SQLite: predictions, image_analyses, experiments,<br/>experiment_results, model_registry + joblib artifacts)]
    API --> UI[React + Vite + Tailwind + Recharts]
    DB --> REPORT[/api/experiments + /api/analytics/]
    REPORT --> UI
    UI -. "image_analysis_id: co-display / audit only, ignored by tabular model" .-> PRED
```

```
                       ┌─────────────── Image stream (independent) ───────────────┐
leaf photo ─> /image/analyze ─> guard (magic bytes, size) ─> HF classifier ─> image_analyses
                       │        supported = f(id2label), ood_flag = heuristic      │
                       └────────────────────────────────────────────────────────────┘

soil/weather JSON ─> /validate ─> flags[{issue,rule}] ─> /predict
                                        │
                                        v
                      build 7-feature vector (used_by_model only)
                      status: provided | missing | unreliable; stale -> missing by default
                                        │
                                        v
                     shared mask manifest (mechanism, level, repeat, seed)
                                        │
                    A1 mean ─┐  A2 median ─┤  A3 KNN(distance-weighted) ─┤  A4 subset RF
                             └──────────────┴─────────────────────────────┘
                                        v
                      RF predict_proba -> max_prob, entropy (normalized), margin
                                        v
                      abstain? observed<3 | max_prob<tau | entropy>eps
                                        v
                      fields_report (is_estimated, method) + reliability_level
                                        v
                      predictions row + JSON response (model_version, config_hash)
```

Key invariant: **train once, mask many**. Imputers (A1/A2), KNN training state (A3) and all
127 A4 subset forests (A4) are fitted on the complete training split once per
`(seed, train_split)`; masks are applied only to validation/test. See `ALGORITHMS.md` M1.

## 4. Key decisions (D1–D6)

- **D1** Two independent evidence streams; no fusion claims. `/predict.image_analysis_id`
  is accepted and ignored for computation.
- **D2** Tabular dataset = Crop Recommendation, 7 features -> 22 crops. Source and license
  are recorded honestly in `DATASETS.md`; if download fails, the operator places a CSV at
  `data/raw/crop_recommendation.csv` and startup fails with a clear `DATASET_MISSING` error.
- **D3** Features are config-driven (`config/features.yaml`). `soil_moisture` exists with
  `used_by_model: false` and never enters a model computation.
- **D4** Stratified 70/15/15 split, fixed seed; imputers/models fitted on **train only**;
  masking applied to **val/test only**.
- **D5** `unreliable` and `stale` (age > single global `stale_threshold_minutes = 1440`)
  values are flagged and, by default, treated as missing. A UI toggle can keep them.
- **D6** `mcar` (cell-level) and `whole_feature_dropout` (column-level sensor failure).
  Masks are generated once per `(mechanism, missing_pct, repeat, seed)` and shared by
  **all** algorithms.

## 5. API, errors and persistence

- All routes are under `/api`; `/api/health` is unversioned for probes.
- Every error uses one envelope: `{ "error": { "code": ..., "message": ..., "details"?: ... } }`
  with the canonical code enum in `config/validation_rules.yaml` and correct HTTP status
  (400/404/413/415/422/500). FastAPI validation errors are wrapped into the same shape.
- JSON has no `NaN`: all endpoints reject non-finite numbers with 422 `INVALID_FIELD`;
  missingness is `null` only. `POST /validate` also normalizes `"" -> null`.
- Five SQLAlchemy tables: `predictions`, `image_analyses`, `experiments`,
  `experiment_results`, `model_registry`. SQLite runs with `journal_mode=WAL` and
  `foreign_keys=ON`. `DATABASE_URL` allows a later PostgreSQL swap.
- Contract detail lives in `docs/API_CONTRACT.md`; schema detail in `docs/API_CONTRACT.md`
  and `backend/app/schemas.py`. This document does not duplicate field lists.

## 6. Stack

Python: FastAPI, Pydantic v2, SQLAlchemy 2, scikit-learn, pandas, numpy, joblib,
transformers + torch (CPU), `python-multipart`. Pinned in `requirements.txt` (single source
of truth); `pyproject.toml` holds tool config only.
Frontend: React + Vite + TypeScript + Tailwind v3 + Recharts + Lucide.
Dev: `scripts/dev.sh` runs uvicorn on `0.0.0.0:8000` and Vite on `0.0.0.0:5173`, proxying
`/api` to `http://127.0.0.1:8000` with explicit CORS.

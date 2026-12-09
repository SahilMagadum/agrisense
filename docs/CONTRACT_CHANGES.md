# AgriSense — Contract Change Log

All changes to the frozen contract (`docs/API_CONTRACT.md`, `backend/app/schemas.py`,
`frontend/src/api/types.ts`, `config/*.yaml` fields consumed by the API) must be recorded
here **before** the change. Format: date, requester, affected artifact, change, reason.

## 2026-12-01 — PROMPT 1 initial freeze (OpenCode + Antigravity)

The following decisions were negotiated between the two architect agents and are frozen for
the build phase. They are decisions, not pending questions.

| ID | Decision | Artifacts affected |
| --- | --- | --- |
| F1 | Everything lives under `agrisense/` inside the workspace root; `backend/app/` is the Python package. | folder scaffold |
| F2 | `docs/CONTRACT_CHANGES.md` added to the deliverables list. | this file |
| F3 | Contract code (`schemas.py`, `types.ts`, `/api/health`, Vite shell) is allowed; all other modules remain stubs. | `AGENT_PLAN.md` |
| A1 | `POST /predict.image_analysis_id` is accepted for audit/co-display linkage only and strictly ignored by tabular prediction, uncertainty and abstention (no fusion claims, D1). | `API_CONTRACT.md`, `schemas.py`, `types.ts` |
| A2 | Non-finite numbers rejected with 422 `INVALID_FIELD` on all JSON endpoints; `POST /validate` normalizes `"" -> null`; `POST /predict` requires `FiniteFloat | null`. | `schemas.py`, `validation_rules.yaml` |
| A3 | `GET /api/schema` adds `min_features`, `stale_threshold_minutes`, `entropy_normalization` (= `log(n_classes)`), `reliability_bands`, `default_strategy`, `model_version`, `missing_mechanisms`, `n_classes`, `abstention_rule`. | `API_CONTRACT.md`, `schemas.py` |
| A4 | `/validate` issues: `out_of_range`, `non_numeric`, `stale`, `unreliable`, `missing`, `unknown_field`; `rule = "<config_file>:<key>"`; response includes `valid: bool`. | `schemas.py`, `validation_rules.yaml` |
| A5 | Single error envelope `{error:{code,message,details?}}`; canonical codes in `validation_rules.yaml`; real 413/415 checks via size cap and magic bytes on `/image/analyze`. | `API_CONTRACT.md`, `core/errors.py` |
| A6 | `POST /experiments` caps `n_repeats` 1..10; `GET /experiments/{id}` exposes `progress` and deterministic `config_hash`. | `API_CONTRACT.md`, DB |
| A7 | `model_info` includes `model_version` and `config_hash`, and both are persisted on `predictions`. | DB, `schemas.py` |
| D1–D4 | `predictions` gains `model_version`, `config_hash`, `model_info_json`; `image_analyses` gains `warnings_json`, `model_version`; `experiments` gains indexed `seed`, `config_hash`; `experiment_results` gains `nominal_missing_pct`, `effective_missing_pct` and `UNIQUE(experiment_id, missing_pct, algorithm, repeat)` with `ON DELETE CASCADE`; SQLite WAL + `foreign_keys=ON`; calibrated `tau`/`eps` persisted in `model_registry.meta_json`. | DB models, `ALGORITHMS.md` |
| M1 | A1/A2/A3 train state and all 127 A4 forests are fitted once per `(seed, train_split_hash)` and reused across levels/repeats; `fit_ms` reports the real initial fit. | `ALGORITHMS.md`, `scripts/fit_models.py` |
| M2 | `whole_feature_dropout` drops `k = ceil(pct/100 * d)` whole features across the eval split with no cap at `d - min_features`; mechanism enum is `mcar`/`whole_feature_dropout`; store nominal and effective rates (realized masked-cell fraction for `mcar`, `k/d*100` for dropout). | `ALGORITHMS.md`, `validation_rules.yaml`, DB |
| M3 | `soil_moisture` (`used_by_model: false`) is excluded from bitmasks, `observed_ratio`, `min_features`, RMSE and uncertainty; `fields_report.method = "not_used_by_model"`. | `features.yaml`, `ALGORITHMS.md` |
| M4 | Contract field `uncertainty.entropy = -sum(p log p)/log(22)`; calibration grid requires `selective_accuracy >= 0.90` and `coverage >= 0.20`, maximizes coverage then minimizes `eps`; `abstain_reason` ∈ {`insufficient_observed_features`, `low_confidence`, `high_entropy`, `all_features_missing`}. | `ALGORITHMS.md`, `models.yaml` |
| M5–M6 | Reliability bands frozen to contract values: `high {min_prob 0.85, max_entropy 0.25, min_observed_ratio 0.7}`, `medium {0.55,0.55,0.4}`, `low {0,1,0}`; abstained rows always report `insufficient`. Exact metric formulas in `ALGORITHMS.md`. | `models.yaml`, `ALGORITHMS.md`, `API_CONTRACT.md` |
| M7 | Primary image model `neghani/plantvillage-mobilenetv2` (Apache-2.0); fallback `linkanjarad/mobilenet_v2_1.0_224-plant-disease-identification`; `kimcomehome/plantvillage-vit-leaf-disease` noted as a larger alternative. `supported` from `id2label`; `ood_flag` documented as heuristic. | `MODELS.md`, `models.yaml` |
| M8 | Upstream metrics labelled `upstream_reported` with URL, never rendered as measured results; UI reads only stored `experiment_results`. | `DATASETS.md`, `MODELS.md` |
| S1–S2 | `requirements.txt` pinned as the single dependency source of truth; `pyproject.toml` for tool config only; `dev.sh` binds `0.0.0.0`, Vite proxies `/api` to `http://127.0.0.1:8000`, explicit CORS, Tailwind v3. | scaffold, `.env.example` |

After this entry the contract is frozen. Any later change requires a new row above with the
requester, reason and the exact before/after field definition.

## 2026-12-01 — PROMPT 2 (Implementation) approved changes

Negotiated between OpenCode (Agent ML) and Antigravity (Agent API/UI). Frozen Prompt 1
values remain in force except where explicitly superseded below.

| ID | Decision (before → after) | Reason | Artifacts |
| --- | --- | --- | --- |
| C1 | Keep `n_estimators: 200` and `shared_hyperparameters_across_A1_A2_A3_A4: true`. If the measured A4 fit exceeds 20 s, log a *separate* change lowering it to 100 for ALL FOUR algorithms. | A4-only 100 would confound A1–A4 comparisons; fairness takes priority over speed. | `models.yaml`, `ALGORITHMS.md` |
| C1-TRIGGERED | Shared RF hyperparameters for ALL A1–A4: `n_estimators: 100`, `max_depth: 16`, `min_samples_leaf: 2`, `n_jobs: 1` (was `200 / null / 1 / -1`). `shared_hyperparameters_across_A1_A2_A3_A4` stays true. Single `joblib.dump(..., compress=3)` after computing `total_fit_ms`. | Measured A4 fit = 139 s with 200 trees/unbounded depth and a 3.0 GB joblib bundle (~3.5 GB RSS), far over the 20 s threshold. Identical params across all four keep comparisons fair. | `models.yaml`, `ml/classifier.py`, `ALGORITHMS.md` |
| C1-RESULT | Post-change measurement: A4 subset fit 34.2 s, total fit 38.7 s (53.4 s wall incl. compression), RSS 1.37 GB, artifact 128 MB (was 3.17 GB). 72-run default benchmark = 11.2 s with the bundle already loaded (~19 s to load the compressed bundle). A4 fit still exceeds the original 20 s guideline; further reduction would need another logged change. | Honest reporting of the actual numbers. | `CONTRACT_CHANGES.md` |
| C2 | `max_upload_bytes`: `10485760` → `5242880` (5 MB). `413 FILE_TOO_LARGE` unchanged. | Prompt 2 requirement; stricter limit is safe for leaf photos. | `validation_rules.yaml`, `.env.example`, `API_CONTRACT.md` |
| C3 | Corrupt image → HTTP `400` with `{error:{code:"INVALID_FIELD",...}}`. Explicit exception to the frozen `INVALID_FIELD` = 422 status mapping; no new enum, no `schemas.py` change. | Prompt 2 explicitly asks for 400; reuse existing code to keep the contract model unchanged. | `API_CONTRACT.md`, `core/errors.py`, `vision/guard.py` |
| C4 | Add `vision.primary.ood_entropy_threshold: 0.75`. OOD guard = `max_prob < 0.50 OR normalized_entropy > 0.75 OR label outside id2label`. On trigger: `supported=false`, `ood_flag=true`, `crop/condition/label=null`, `confidence=null`, `top_k=[]`, plain-language warning. | Avoid any disease claim on input the model cannot reliably handle. | `models.yaml`, `MODELS.md`, `vision/guard.py` |
| C5 | Remove `was_missing_j` indicator columns from A1/A2/A3 RF features. | Constant 0 on complete-train fit; no learnable signal and a train/serve shift. A4 encodes missingness by subset choice. | `ALGORITHMS.md` |
| C6 | Add `@tanstack/react-query` and `react-router-dom` (v6.x) to frontend deps; README gains 5-command setup. | Additive tooling, no contract or schema impact. | `package.json`, `README.md` |
| C7 | One global `(tau, eps)` calibrated on pooled masked validation copies from both mechanisms and all levels. Fallback: maximize `selective_accuracy` subject to `coverage >= 0.20`, tie-break coverage desc then eps asc, persist `calibration_warning`. | Matches frozen `TabularModelInfo(tau, eps)`; no per-subset gate in the frozen contract. | `models.yaml`, `ALGORITHMS.md`, `ml/uncertainty.py` |
| I1 | `auto` strategy resolution = `knn if observed_ratio >= 0.5 else available_only`, `median` fallback if a subset model is missing. Supersedes OpenCode's earlier `available_only if observed_count >= min_features else knn`. | Prompt 2 verbatim. | `models.yaml`, `ALGORITHMS.md`, `ml/classifier.py` |
| I2 | Interface polarity: `generate_mask` returns `missing_mask` (True = missing); `prepare_model_vector` returns `observed_mask` (True = observed); callers convert with `~`. `ImputerBank.transform` returns `(X_imputed, is_estimated)` only. | Removes ambiguity around mask semantics and redundant echo values. | `ml/*.py`, `ALGORITHMS.md` |
| I3 | New helper `build_fields_report(original_report, X_imputed, is_estimated, missing_mask, method)` fills `used_value`/`is_estimated` after imputation so `FieldReportItem` reflects the value actually used. | `prepare_model_vector` runs before imputation and cannot know the imputed value. | `ml/validation.py` |

| I4 | `UncertaintyInfo.disclaimer` default wording updated from `"not a guarantee"` to `"not a promise"` (no schema or field shape change). | `schemas.py`, `API_CONTRACT.md` |

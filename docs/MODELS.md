# AgriSense — Model Selection (PROMPT 1)

Status: verified candidates and frozen choices; no model downloaded or trained here.

## 1. Image classifier selection criteria

1. Real Hugging Face Hub repo with a model card and a reachable `config.json`/`id2label`.
2. PlantVillage-trained, `image-classification` pipeline, input 224×224.
3. Small enough for CPU inference in a one-day demo (≈10 MB preferred).
4. Clear license; permissive preferred.
5. Published class list and a usable confidence threshold.

## 2. Frozen choices

| Role | HF id | Pinned revision (SHA) | License | Classes | Size | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| **Primary** | `neghani/plantvillage-mobilenetv2` | `d33601185b32cf05b3942661b8d84ffb86dc48ec` | Apache-2.0 | 38 | ~9.26 MB `model.safetensors` | Bundled `threshold.json` recommends 0.50 (upstream_reported). Verified on HF during planning. |
| **Fallback** | `linkanjarad/mobilenet_v2_1.0_224-plant-disease-identification` | `c1861579a670fb6232258805b801cd4137cb176` | `other` | 38 | ~9.34 MB | Same lightweight CPU profile; licence must be recorded, not assumed permissive. |
| **Alternative (not default)** | `kimcomehome/plantvillage-vit-leaf-disease` | `6e1619e770d0c1219054dc0a13b383c81b56114d` | CC BY-SA 3.0 | 38 | ViT-B/16, ~85.8M params | Its card discloses possible leaf-split leakage and that only maize overlaps real field crops; useful as a documented comparison, not the CPU default. |

Both primary and fallback SHAs were resolved via the HF Hub API and are pinned in
`config/models.yaml` (`vision.primary.revision` / `vision.fallback.revision`). Copy the
chosen SHA verbatim into `model_registry.source` at load time; never float on `@main`.

## 3. Image pipeline contract

- Preprocessing: resize to 224, ImageNet `mean=[0.485,0.456,0.406]`,
  `std=[0.229,0.224,0.225]`, CHW, batch dimension — taken from the checkpoint's own
  `feature_extractor`/`preprocessor_config.json` where available.
- `supported` is computed from the loaded model's `id2label`; unknown/outside-label inputs are
  flagged, never silently assigned a known crop.
- `ood_flag` is a **heuristic** (`confidence < 0.50` or `normalized_entropy > 0.75` or label outside `id2label`). When the guard triggers, the API sets `supported: false`, `ood_flag: true`, `crop/condition/label = null`, `confidence = null`, `top_k = []` (no disease claim), and returns a plain-language warning. It is not calibrated out-of-distribution detection; the UI/API docs must say so.
- Upstream accuracy figures are `upstream_reported` with source URL and are never rendered
  as measured AgriSense results.
- `image_analysis_id` from `/image/analyze` may be attached to a `/predict` call for
  co-display and audit only. It is strictly ignored by the tabular model, uncertainty and
  abstention (D1: no fusion claims).

## 4. Tabular artifacts

- A1: `SimpleImputer(strategy="mean")` + `RandomForestClassifier`.
- A2: `SimpleImputer(strategy="median")` + the **same** RF hyperparameters.
- A3: `KNNImputer(n_neighbors=5, weights="distance", metric="nan_euclidean")` on train
  standardized features + the same RF.
- A4: 127 lazily cached subset forests, keyed by `(seed, train_split_hash, mask,
  hyperparameters_hash)`; all-missing rows use the class prior with forced abstention.
- Calibration (`tau`, `eps`, method, set size, target, min coverage) is persisted both in
  joblib artifacts and in `model_registry.meta_json`.
- `model_version` and `config_hash` are returned by `/predict` and stored on each
  `predictions` row so a response can be reproduced.

## 5. Known limitations to document in the UI

- PlantVillage leaves were detached and photographed on uniform backgrounds; field photos
  with attached leaves and varied backgrounds will score lower.
- 38 classes cannot represent crops outside the list; "supported" check exists for this.
- Model confidence is not a promise of real-world correctness; show empirical accuracy
  from stored experiments at the nearest missing level when available.

## 6. Abstention Fairness & `tau = 0.0` Calibration Audit

- **Abstention fairness across A1–A4:** Both `backend/app/ml/experiment_runner.py` and
  `backend/app/api/predict.py` pass every strategy (`mean`, `median`, `knn`, and
  `available_only`) through the shared `assess_uncertainty(..., min_features=bundle.min_features)`
  gate, so A1–A3 and A4 enforce the identical `observed_count < 3` rule.
- **`tau = 0.0` audit (`tabular_bundle_b7434bacc1abf602.joblib`):** Grid search over
  15,792 pooled masked validation rows (11,464 eligible with `observed_count >= 3`)
  selected `tau = 0.0`, `eps = 0.65` (`selective_accuracy = 0.9054`, `coverage = 0.695`).
  Because `min(max_prob) = 0.1350` among eligible rows, the `max_prob < tau` (`0.0`)
  threshold never fires on its own; `min_features = 3` and the normalized entropy gate
  `eps = 0.65` (`normalized_entropy > 0.65`) perform the filtering, raising accuracy from
  `71.53%` unconditional (`88.35%` eligible-only) to `90.54%` selective accuracy.

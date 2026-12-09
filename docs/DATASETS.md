# AgriSense — Datasets (PROMPT 1)

Status: verified during planning; no data downloaded into the repo, no feature code.

## 1. Tabular dataset — Crop Recommendation

- **Primary source:** Hugging Face `Samarth-27/Crop-Recommendation-Parameters` (verified via
  HF Hub during planning: ~2,200 rows, 22 crop classes).
- **Schema:** `N, P, K, temperature, humidity, ph, rainfall, label` — exactly the seven
  `used_by_model` features in `config/features.yaml` plus the target.
- **Upstream provenance:** mirrors the Kaggle dataset `atharvaingle/crop-recommendation-dataset`.
  That upstream has **no explicit OSI license tag** on the HF mirror. Record this honestly:
  the prototype uses it locally for academic evaluation and does not redistribute the raw
  CSV in the repository.
- **Model feature count `d = 7`**, therefore A4 trains `2^7 - 1 = 127` subset forests.
- **Pinning:** record the exact HF revision/commit SHA in `model_registry.source` and in the
  download script. Do not use a floating `@main`.
- **Fallback (D2):** if the Hub is unreachable, the operator places the CSV at
  `data/raw/crop_recommendation.csv`. Loading then validates the exact column set and fails
  with a clear `DATASET_MISSING` error rather than guessing a schema.

`data/` layout (all ignored by git except `.gitkeep` and this documentation):

```
data/
  raw/          # crop_recommendation.csv (operator-supplied or downloaded)
  processed/    # split manifest, standardized arrays
  artifacts/    # joblib imputers, forests, calibration (config/models.yaml)
  hf_cache/     # HF_HOME for the image model
  agrisense.db  # SQLite (DATABASE_URL)
```

## 2. Split and masking provenance

- Stratified **70/15/15** train/val/test with fixed `seed = 42` (`config/validation_rules.yaml`).
- Split manifest is persisted (row ids per split + dataset hash) so every experiment is
  reproducible; `dataset_version` is the hash of the manifest plus the raw file checksum.
- Masks are **not** part of the dataset: one manifest per
  `(mechanism, missing_pct, repeat, seed)`, shared by A1–A4. See `ALGORITHMS.md` §2.
- Imputers, calibration and all forests are fitted on **train/val only**; masks apply to
  val/test only. No test information enters fitting.

## 3. Image dataset — PlantVillage

- The pretrained image classifier was trained on PlantVillage-style data: 38 classes
  (crop + disease or healthy), detached leaves on uniform backgrounds under controlled light.
- If any re-evaluation is ever attempted, use `mohanty/PlantVillage` on the HF Hub, which
  exposes `leaf_id` and a leaf-grouped 43,596/10,709 train/test split. **Never** random-split
  leaf images: multiple photographs of the same physical leaf otherwise leak across splits.
  For PROMPT 1 we do not retrain, so this is documentation only.
- The deployed classifier's class list is whatever the pinned checkpoint's `id2label`
  provides; `supported` is derived from it dynamically. We never claim coverage beyond it.

## 4. Honesty rules

- No benchmark number is invented. UI charts read only `experiment_results` rows produced by
  real runs; an empty store renders "no runs yet".
- Any accuracy quoted from an upstream model card is labelled `upstream_reported` with its
  source URL and is never displayed as an AgriSense measurement.
- Estimated values are marked `is_estimated: true` with their imputation `method`; they are
  never styled or described as measurements.
- `DEMO DATA` is the required label if sample values are ever shown before a real run.

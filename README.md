# AgriSense — Missing-Data Resilient Agricultural Intelligence System

Academic Advanced Algorithms project (Problem Statement 07): *"Build models that operate when images, weather records or soil measurements are unavailable, delayed or unreliable."*

## Key Features
- **Two Independent Evidence Streams:**
  1. **Leaf Disease Vision Stream:** Pretrained Hugging Face MobileNetV2 (`neghani/plantvillage-mobilenetv2` @ `d33601185b32cf05b3942661b8d84ffb86dc48ec`, Apache-2.0, 38 PlantVillage classes) with magic-byte/size guards (`<= 5 MB`, JPEG/PNG/WebP) and heuristic OOD abstention (`supported=false`, no disease claim).
  2. **Tabular Crop Recommendation Stream:** Compares `mean+RF`, `median+RF`, `KNN(k=5, distance-weighted)+RF`, and `available_only` (`127` precomputed subset Random Forests over $2^7 - 1$ feature masks) with validation-calibrated uncertainty abstention ($\tau, \epsilon$, `min_features = 3`).
- **Strict Honesty Safeguards:**
  - Imputed values are always flagged (`is_estimated: true`) with their method (`mean_impute`, `median_impute`, `knn_impute_k5`) and never presented as measurements.
  - `soil_moisture` is validated and persisted with `used_by_model: false`.
  - No fabricated benchmarks: charts and `empirical_reference` read strictly from stored SQLite experiment runs.

## 5-Command Setup & Run

```bash
# 1. Enter repository and install Python dependencies (CPU PyTorch)
cd agrisense && python3 -m pip install --extra-index-url https://download.pytorch.org/whl/cpu -r requirements.txt

# 2. Install frontend dependencies
cd frontend && npm install && cd ..

# 3. Fit and cache tabular models, 127 subset forests, and uncertainty calibration
python3 scripts/fit_models.py

# 4. Run test suite (ML + API + contract tests)
python3 -m pytest

# 5. Start FastAPI (:8000) and Vite (:5173 with /api proxy)
./scripts/dev.sh
```

Then open `http://localhost:5173` (or `http://127.0.0.1:5173`).

> **Offline Tabular Dataset Fallback:** If Hugging Face Hub is unreachable, place the Crop Recommendation CSV (`N,P,K,temperature,humidity,ph,rainfall,label`) at `data/raw/crop_recommendation.csv` before running `scripts/fit_models.py`.

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [Frozen API Contract](docs/API_CONTRACT.md)
- [Algorithms & Complexity](docs/ALGORITHMS.md)
- [Datasets & Provenance](docs/DATASETS.md)
- [Model Selection & Limitations](docs/MODELS.md)
- [Agent Plan](docs/AGENT_PLAN.md)
- [Contract Changes](docs/CONTRACT_CHANGES.md)

# AgriSense — Algorithms & Protocol (PROMPT 1)

Status: design and pseudocode only — **no feature code**. Complexity variables:
`n` = training rows, `m` = query rows, `d = 7` model features, `T` = trees, `k` = neighbours
(5), `c` = clusters, `i` = KMeans iterations, `R` = permutation repeats, `C = 22` classes.

## 0. Invariants (read first)

**Algorithm labels ↔ API strategy names:** `A1 = mean`, `A2 = median`, `A3 = knn`,
`A4 = available_only` (`schemas.py:AlgorithmName`). Experiments accept only the API names.

1. **Fit once, mask many (M1).** A1/A2 imputers, A3 KNN training state and all
   `2^d - 1 = 127` A4 subset forests are fitted on the **complete training split once per
   `(seed, train_split_hash)`**. The 5 levels × up to 10 repeats only regenerate val/test
   masks and call inference. Without this, 5 × 3 × 127 = 1,905 RF fits would be required.
2. **Same conditions for all algorithms (D6).** One mask manifest per
   `(mechanism, missing_pct, repeat, seed)`, reused by A1–A4. Comparisons are paired.
3. **Only `used_by_model` features count.** `soil_moisture` is display-only
   (`method="not_used_by_model"`) and never enters bitmasks, `observed_ratio`,
   `min_features`, RMSE, entropy or A4 models.
4. **Train is never masked.** Imputers and calibration are fitted on train/validation only.

## 1. Algorithms A1–A4

### A1 — mean imputation + Random Forest

```
fit(X_train):
    stats[j] = mean(X_train[:, j]) for j in model_features        # O(nd), space O(d)
    model = RandomForestClassifier(**config.tabular.random_forest) # O(T sqrt(d) n log n)
    return stats, model

predict(row, mask, stats, model):
    x[j] = stats[j] if mask[j] == 0 else row[j]                   # O(d)
    # No was_missing_j indicator columns (Prompt 2 C5): on complete train they are
    # constant 0 and at inference they create a train/serve distribution shift.
    p = model.predict_proba(x)                                    # O(T * depth)
    return p
```

### A2 — median imputation + Random Forest

Identical to A1 with `median` instead of `mean`. Median is computed by average-case
linear-time selection: `O(nd)` fit, `O(d)` space. More robust to skewed N/P/K and rainfall.

### A3 — distance-weighted KNN imputation + Random Forest

```
fit(X_train):
    Z = standardize(X_train) using train mean/std                  # O(nd)
    store Z and std                                                 # space O(nd)

impute_row(x, mask):
    S = features observed in this row
    for each train row z_i:
        O_i = S ∩ observed(z_i)
        dist_i = sqrt( sum_{j in O_i} ((x_j - z_ij)/std_j)^2 / |O_i| )   # overlap-normalized
    neighbours = k smallest dist_i, excluding self; tie-break by row index
    w_i = 1 / (dist_i + delta)                                     # delta small epsilon
    x_hat[j] = sum(w_i * z_ij) / sum(w_i) for missing j             # guard sum(w)=0
    if a whole feature is absent from train: fall back to A2 median and record FALLBACK
```

Critical detail: distance must be divided by the number of compared dimensions. Without
that normalization, rows with fewer overlapping observed features are systematically
closer, which biases the imputation. Weights are inverse-distance; `k = 5` fixed for all
experiments. Determinism is enforced by sorting `(dist, row_index)`.

### A4 — available-only Random Forests (subset cache)

```
fit(X_train, y_train):
    for mask in 1 .. 2^d - 1:                    # 127 forests, keyed by bitmask
        F_mask = features with bit set
        forests[mask] = RandomForestClassifier(**same hyperparams).fit(X_train[F_mask], y)
        cache to data/artifacts/a4_subset_{exp}_{mask}.joblib
                                                  # O(sum over masks of T sqrt(|F|) n log n)
predict(row, mask):
    if mask == 0: return class prior, forced abstain (NO_FEATURES)
    return forests[mask].predict_proba(row[features in mask])
```

Cache key = `(seed, train_split_hash, mask, hyperparameters_hash)`. The mask alone is
insufficient — a different split or seed must never reuse a forest.
Calibration for A4 is **per subset (or per `|mask|` with shrinkage)**: a 2-feature forest
is not comparably confident to a 7-feature forest, so one global `tau` is invalid.

## 2. Missingness mechanisms (M2)

- **`mcar` (MCAR cell-level, default):** each model feature cell in val/test is dropped
  independently with probability `missing_pct/100`.
- **`whole_feature_dropout` (column-level sensor failure):** for the whole eval split, drop
  `k = ceil((missing_pct/100) * d)` columns:

| nominal `missing_pct` | 0 | 10 | 20 | 40 | 60 | 80 |
| --- | --- | --- | --- | --- | --- | --- |
| `k` (of 7) | 0 | 1 | 2 | 3 | 5 | 6 |
| `effective_missing_pct` | 0 | 14.29 | 28.57 | 42.86 | 71.43 | 85.71 |

Decision: **do not cap `k` at `d - min_features`.** Every level gets a distinct `k`, and
full-row accuracy/precision/recall/F1 still exercises the imputer+RF at 60% and 80%, while
`coverage` and `abstain_rate` demonstrate the safety gate refusing rows with fewer than 3
observed features. `effective_missing_pct` is stored per result row: `k/d*100` for
`whole_feature_dropout`, and the realized masked-cell fraction for `mcar`.

## 3. Uncertainty and abstention (M4, M5)

Signals from `predict_proba` over `C = 22` crop classes:

```
max_prob  = max_c p_c
entropy   = -sum_c p_c log(p_c) / log(n_classes=22)   # in [0,1], comparable across models
margin    = p_top1 - p_top2
observed_ratio = observed_model_features / d
```

`entropy` is the field named `uncertainty.entropy` in the contract (the normalized entropy,
formerly denoted `H_norm`). Abstain if **any** of: `observed_count < min_features (3)`,
`max_prob < tau`, `entropy > eps`. A4 all-missing rows use the class prior and are
force-abstained. `abstain_reason` is one of `insufficient_observed_features`,
`low_confidence`, `high_entropy`, `all_features_missing`. Whenever `abstained == true`, the
response sets `reliability_level = "insufficient"` and `crop = null`.

`tau` and `eps` are calibrated on the validation set (clean + masked val), never on train
or test. Grid search: keep settings with `selective_accuracy >= 0.90` **and**
`coverage >= 0.20`; among those maximize coverage, then minimize `eps`. The `min_coverage`
floor prevents the degenerate solution of abstaining everywhere (100% selective accuracy at
0 coverage). **Fallback (Prompt 2 C7):** if no setting satisfies both constraints, maximize
`selective_accuracy` subject to `coverage >= 0.20` (tie-break: coverage desc, then eps asc)
and persist a `calibration_warning`. Persist `tau`, `eps`, method, calibration set size,
target and warning into both joblib artifacts and `model_registry.meta_json`, and expose them
via `GET /api/schema`.

**`auto` strategy (Prompt 2, supersedes OpenCode's earlier suggestion):** resolve to
`knn` when `observed_ratio >= 0.5`, otherwise `available_only`; if the requested subset
model is missing, fall back to `median`. `strategy_used` in the response is always one of
`AlgorithmName` — never `"auto"`.

`reliability_level` is display-only and frozen in `config/models.yaml` and
`GET /api/schema.reliability_bands` (keys `high|medium|low`; `insufficient` is reserved for
abstained rows):

| level | thresholds (max_prob ≥, entropy ≤, observed_ratio ≥) |
| --- | --- |
| `high` | 0.85, 0.25, 0.7 |
| `medium` | 0.55, 0.55, 0.4 |
| `low` | 0.0, 1.0, 0.0 |
| `insufficient` | abstained (any rule) — not part of the band table |

The UI must state that model confidence is not a promise of real-world correctness and
must show the empirical accuracy from stored experiments at the nearest missing level; if
none exist it says so explicitly (`empirical_reference: null`).

## 4. Metrics (M6)

For each `(missing_pct, algorithm, repeat)` over **all test rows**:

- `accuracy`, `precision_macro`, `recall_macro`, `f1_macro`
- `imputation_rmse`: over masked cells only, in z-score units using **train** std; `N/A` for A4
- `fit_ms`, `infer_ms` via `time.perf_counter()`; cached fit time is reported honestly as the
  initial train fit, not as zero
- `mean_entropy` (= mean normalized `entropy`), `mean_margin`
- `coverage` = fraction of non-abstained rows; `selective_accuracy` = accuracy on those rows
- `abstain_rate` = 1 - coverage

Default `n_repeats = 3` (range 1–10). Report mean ± std across repeats.

## 5. Feature selection and clustering

- Random Forest impurity importance + permutation importance (`R = 10`, `f1_macro`) +
  mutual information. Report all three; disagreements are shown, not hidden.
- KMeans over `c ∈ [2,10]`, chosen by maximum silhouette. If the best silhouette < 0.25,
  the UI reports **"not supported by data"** rather than presenting a misleading cluster.

## 6. Complexity table and empirical validation

| Component | Fit time | Predict/transform time | Space |
| --- | --- | --- | --- |
| Mean / Median (A1/A2) | `O(nd)` | `O(md)` | `O(d)` |
| KNN impute (A3) | `O(nd)` standardize | `O(m·n·d)` distance + `O(m·n log k)` selection | `O(nd)` (chunked for `m`) |
| RandomForest | `O(T·sqrt(d)·n log n)` | `O(T·depth)` per row | `O(T·nodes)` |
| Available-only (A4) | `O(2^d−1)` forests = 127 | `O(T·depth)` with |mask| features | `O(127·T·nodes)` |
| KMeans | `O(n·c·d·i)` | `O(c·d)` assign | `O(n·d + c·d)` |
| Permutation importance | — | `O(d·R·predict)` | `O(1)` |

`Analytics` confirms these empirically: the experiment runner records `fit_ms` and
`infer_ms` per configuration, plots measured scaling against `n`, `m`, `d`, `T` and `k`, and
labels observed deviations (e.g. RF parallelism, cache hits). No theoretical value is
presented as a measured one.

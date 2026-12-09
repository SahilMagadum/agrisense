# AgriSense — Agent Plan (PROMPT 1)

## 1. PROMPT 1 boundary — what "no feature code" means

PROMPT 1 delivers design, contract and scaffold. The following **are allowed** because the
exit criteria require them to compile:

- all files in `docs/`, `config/`, `.env.example`
- `backend/app/schemas.py` with the full frozen Pydantic v2 request/response models
- `frontend/src/api/types.ts` mirroring those models
- a minimal `GET /api/health` in `backend/app/main.py` and `api/health.py`
- the Vite + React + TypeScript + Tailwind v3 app shell that serves

The following must remain **empty stubs** (docstring + `pass` only) in PROMPT 1:

- `backend/app/ml/*.py`, `backend/app/db/*.py`, `backend/app/vision/*.py`,
  `backend/app/reports/*.py`, and all non-health `backend/app/api/*.py`
- `backend/tests/*` beyond a placeholder
- any algorithm implementation, data download, model fitting or UI feature logic

Write no benchmark numbers and no hardcoded results anywhere.

## 2. PROMPT 1 ownership (architect phase)

| Writer | Files |
| --- | --- |
| OpenCode (this agent) | `docs/ARCHITECTURE.md`, `ALGORITHMS.md`, `DATASETS.md`, `MODELS.md`, `AGENT_PLAN.md`, `CONTRACT_CHANGES.md`, `config/features.yaml`, `config/validation_rules.yaml`, `config/models.yaml`, `.env.example` |
| Antigravity | `docs/API_CONTRACT.md`, `backend/app/schemas.py`, `frontend/src/api/types.ts`, repo scaffold (`requirements.txt`, `pyproject.toml`, `scripts/dev.sh`, `scripts/fit_models.py`, `scripts/seed_experiment.py`), `data/` placeholders, empty stub modules under `backend/app/` (with `/api/health`), `backend/tests/`, `frontend/` Vite shell |

Files are disjoint. Shared-file changes (anything touching the frozen contract) require an
entry in `docs/CONTRACT_CHANGES.md` before the change is made.

## 3. Post-freeze agent ownership (build phase, parallel)

| Agent | Owns (exclusive edit rights) |
| --- | --- |
| **Agent ML** | `backend/app/ml/`, `scripts/`, `data/` — data loading, validation, masking, imputers, classifier, subset models, uncertainty, metrics, experiment runner, feature importance, clustering, `fit_models.py` |
| **Agent API** | `backend/app/api/`, `db/`, `vision/`, `reports/`, `main.py`, `core/` — FastAPI routes, persistence, image module, report generation, background experiment execution, startup seeding |
| **Agent UI** | `frontend/` — all pages and components against the frozen contract; develops against the running backend, never hardcoded results |
| **Agent QA / Integration** | `backend/tests/`, `docs/TESTING.md`, `README.md` — starts in the integration phase |

Rule: agents edit only owned paths. `backend/app/schemas.py` and `frontend/src/api/types.ts`
are frozen for the whole build; changes go through `docs/CONTRACT_CHANGES.md`.

## 4. Timeline (one day, H0–H9)

| Window | Activity |
| --- | --- |
| H0–H1 | PROMPT 1 plan, contract, config, scaffold (this phase). Freeze contract; confirm `schemas.py` imports and `types.ts` type-checks. |
| H1–H5 | Parallel build: ML, API and UI agents work simultaneously against the frozen contract. |
| H5–H7 | Integration: wire real experiment results and image analysis into the UI; no demo-only numbers. |
| H7–H9 | Review, test, polish; QA agent writes `docs/TESTING.md` and `README.md`. |
| H9 | Final docs and a reproducible demo script. |

## 5. Exit criteria for PROMPT 1

1. All deliverables from the PROMPT exist under `agrisense/`.
2. Contract compiles: `python -c "from backend.app import schemas"` succeeds; `npx tsc --noEmit` succeeds for `frontend/src/api/types.ts`.
3. Scaffold runs: `/api/health` returns 200; Vite serves on 5173 with the `/api` proxy.
4. No feature code is written (see §1).

## 6. Coordination with Herdr

Agents run in sibling panes of one tab. Use the pane's agent handle (not the focused pane) for
prompts. Keep the user's focus in the calling pane; use `--no-focus` for background work.
The contract is frozen once both architects confirm `docs/CONTRACT_CHANGES.md` is complete.

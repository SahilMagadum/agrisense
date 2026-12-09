"""Run a real benchmark and persist its rows into the frozen SQLite experiment tables.

Owned by Agent ML. The database tables are created by Agent API's SQLAlchemy models;
start the backend once before running this script. All reported values come from the run.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sqlite3
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.ml.classifier import config_hash, load_or_fit_tabular_bundle  # noqa: E402
from app.ml.data import load_configs  # noqa: E402
from app.ml.experiment_runner import run_experiment  # noqa: E402


def _db_path(root: Path) -> Path:
    url = os.getenv("DATABASE_URL", f"sqlite:///{(root / 'data' / 'agrisense.db')}")
    if not url.startswith("sqlite:///"):
        raise SystemExit("seed_experiment.py supports SQLite DATABASE_URL only")
    raw = url.removeprefix("sqlite:///")
    path = Path(raw)
    return path if path.is_absolute() else root / path


def _insert(cur: sqlite3.Cursor, table: str, payload: dict, required: set[str]) -> None:
    columns = {row[1] for row in cur.execute(f"PRAGMA table_info({table})").fetchall()}
    if not columns:
        raise SystemExit(f"Table {table!r} does not exist; start the backend once to create tables")
    missing = required - columns
    if missing:
        raise SystemExit(f"Table {table!r} is missing columns {sorted(missing)}")
    keys = [k for k in payload if k in columns]
    sql = f"INSERT INTO {table} ({','.join(keys)}) VALUES ({','.join('?' for _ in keys)})"
    cur.execute(sql, [payload[k] for k in keys])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--levels", default="0,10,20,40,60,80")
    parser.add_argument("--algorithms", default="mean,median,knn,available_only")
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--mechanism", default="mcar")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    cfg = load_configs(args.root)
    request = {
        "missing_levels": [int(v) for v in args.levels.split(",") if v.strip()],
        "algorithms": [v.strip() for v in args.algorithms.split(",") if v.strip()],
        "n_repeats": args.repeats,
        "mechanism": args.mechanism,
        "seed": args.seed,
    }
    canonical = json.dumps(request, sort_keys=True, separators=(",", ":"))
    request_hash = "sha256:" + hashlib.sha256(canonical.encode()).hexdigest()
    experiment_id = "exp_" + uuid.uuid4().hex[:16]
    now = datetime.now(timezone.utc).isoformat()

    bundle = load_or_fit_tabular_bundle(cfg)
    started = datetime.now(timezone.utc).isoformat()
    rows = run_experiment(request, bundle=bundle)
    finished = datetime.now(timezone.utc).isoformat()

    db_path = _db_path(args.root)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(db_path) as conn:
        cur = conn.cursor()
        _insert(
            cur,
            "experiments",
            {
                "id": experiment_id,
                "created_at": now,
                "started_at": started,
                "finished_at": finished,
                "status": "completed",
                "config_json": canonical,
                "error": None,
                "seed": args.seed,
                "config_hash": config_hash(cfg) + "|" + request_hash,
            },
            {"id", "status", "config_json"},
        )
        for row in rows:
            payload = dict(row)
            # experiment_results.id is INTEGER PRIMARY KEY AUTOINCREMENT — let SQLite assign it.
            payload["experiment_id"] = experiment_id
            _insert(
                cur,
                "experiment_results",
                payload,
                {"experiment_id", "missing_pct", "algorithm", "repeat"},
            )
        conn.commit()

    print(
        json.dumps(
            {
                "experiment_id": experiment_id,
                "config_hash": config_hash(cfg) + "|" + request_hash,
                "rows_written": len(rows),
                "database": str(db_path),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()

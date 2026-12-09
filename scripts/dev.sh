#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ -f ".env" ]; then
  set -a
  # shellcheck disable=SC1091
  source ".env"
  set +a
fi

BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"
PYTHON_BIN="${PYTHON_BIN:-python3}"

cleanup() {
  trap - EXIT INT TERM
  if [ -n "${BACK_PID:-}" ] && kill -0 "$BACK_PID" 2>/dev/null; then
    kill "$BACK_PID" 2>/dev/null || true
  fi
  if [ -n "${FRONT_PID:-}" ] && kill -0 "$FRONT_PID" 2>/dev/null; then
    kill "$FRONT_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

echo "[AgriSense] Starting FastAPI backend on 0.0.0.0:${BACKEND_PORT}..."
PYTHONPATH="$ROOT_DIR/backend" "$PYTHON_BIN" -m uvicorn app.main:app --host 0.0.0.0 --port "$BACKEND_PORT" --reload &
BACK_PID=$!

echo "[AgriSense] Starting Vite frontend on 0.0.0.0:${FRONTEND_PORT} (proxying /api -> http://127.0.0.1:${BACKEND_PORT})..."
cd "$ROOT_DIR/frontend"
npm run dev -- --host 0.0.0.0 --port "$FRONTEND_PORT" &
FRONT_PID=$!

wait "$BACK_PID" "$FRONT_PID"

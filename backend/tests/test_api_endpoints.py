"""API, vision guard, persistence, and report integration tests for AgriSense."""

from __future__ import annotations

import io
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.core.config import get_settings
from app.core.runtime import runtime_state
from app.db.session import init_db, reset_engine_cache
from app.main import create_app
from app.schemas import ClassProbability, ImageModelInfo


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Create an isolated TestClient backed by a temporary SQLite DB."""
    db_file = tmp_path / "test_agrisense.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    get_settings.cache_clear()
    reset_engine_cache()
    init_db()

    # Load or fit cached tabular bundle once (uses repo data/artifacts if present)
    runtime_state.load_tabular()
    # Prevent background 72-run auto-seeding from holding _exp_lock during unit tests
    monkeypatch.setattr(runtime_state, "maybe_seed_default_experiment", lambda: None)
    app = create_app()
    with TestClient(app, raise_server_exceptions=False) as tc:
        yield tc

    reset_engine_cache()
    get_settings.cache_clear()


def _make_png_bytes(color=(34, 139, 34)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=color).save(buf, format="PNG")
    return buf.getvalue()


def test_health_and_schema(client: TestClient) -> None:
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["db_ready"] is True

    sr = client.get("/api/schema")
    assert sr.status_code == 200
    s = sr.json()
    names = [f["name"] for f in s["features"]]
    assert names == ["N", "P", "K", "temperature", "humidity", "ph", "rainfall", "soil_moisture"]
    soil = next(f for f in s["features"] if f["name"] == "soil_moisture")
    assert soil["used_by_model"] is False
    assert s["min_features"] == 3
    assert s["missing_mechanisms"] == ["mcar", "whole_feature_dropout"]


def test_validate_normalizes_empty_and_flags_stale_unreliable(client: TestClient) -> None:
    payload = {
        "fields": {
            "N": {"value": 90, "status": "provided", "age_minutes": 10},
            "P": {"value": "", "status": "provided"},
            "K": {"value": 43, "status": "unreliable", "age_minutes": 2000},
            "temperature": {"value": 25.0, "status": "provided"},
            "humidity": {"value": 80.0, "status": "provided"},
            "ph": {"value": 6.5, "status": "provided"},
            "rainfall": {"value": 200.0, "status": "provided"},
            "soil_moisture": {"value": 50.0, "status": "provided"},
        }
    }
    r = client.post("/api/validate", json=payload)
    assert r.status_code == 200
    data = r.json()
    assert data["valid"] is False
    issues = {(f["name"], f["issue"]) for f in data["flags"]}
    assert ("P", "missing") in issues
    assert ("K", "stale") in issues
    assert ("K", "unreliable") in issues


def test_predict_rejects_nan_with_422_envelope(client: TestClient) -> None:
    raw = (
        '{"fields":{"N":{"value":NaN,"status":"provided"}},'
        '"strategy":"knn","treat_unreliable_as_missing":true}'
    )
    r = client.post("/api/predict", content=raw, headers={"Content-Type": "application/json"})
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] in ("INVALID_FIELD", "VALIDATION_ERROR")


def test_predict_partial_estimated_and_image_id_independence(client: TestClient) -> None:
    if not runtime_state.models_ready:
        pytest.skip("Tabular dataset unavailable offline")

    base_fields = {
        "N": {"value": 90, "status": "provided"},
        "P": {"value": None, "status": "missing"},
        "K": {"value": 43, "status": "unreliable", "age_minutes": 10},
        "temperature": {"value": 20.8, "status": "provided"},
        "humidity": {"value": 82.0, "status": "provided"},
        "ph": {"value": 6.5, "status": "provided"},
        "rainfall": {"value": 202.9, "status": "provided"},
        "soil_moisture": {"value": 99.0, "status": "provided"},
    }
    r1 = client.post(
        "/api/predict",
        json={"fields": base_fields, "strategy": "knn", "treat_unreliable_as_missing": True},
    )
    r2 = client.post(
        "/api/predict",
        json={
            "fields": base_fields,
            "strategy": "knn",
            "treat_unreliable_as_missing": True,
            "image_analysis_id": "img_deadbeef",
        },
    )
    assert r1.status_code == 200
    assert r2.status_code == 200
    d1, d2 = r1.json(), r2.json()
    # image_analysis_id must NEVER influence tabular inference
    assert d1["crop"] == d2["crop"]
    assert d1["top_k"] == d2["top_k"]
    assert d1["abstained"] == d2["abstained"]
    assert d2["image_analysis_id"] == "img_deadbeef"

    report_by_name = {item["name"]: item for item in d1["fields_report"]}
    assert report_by_name["P"]["is_estimated"] is True
    assert report_by_name["K"]["is_estimated"] is True
    assert report_by_name["N"]["is_estimated"] is False
    assert report_by_name["soil_moisture"]["method"] == "not_used_by_model"


def test_predict_abstains_when_observed_below_min_features(client: TestClient) -> None:
    if not runtime_state.models_ready:
        pytest.skip("Tabular dataset unavailable offline")

    sparse_fields = {
        "N": {"value": 90, "status": "provided"},
        "P": {"value": 42, "status": "provided"},
        "K": {"value": None, "status": "missing"},
        "temperature": {"value": None, "status": "missing"},
        "humidity": {"value": None, "status": "missing"},
        "ph": {"value": None, "status": "missing"},
        "rainfall": {"value": None, "status": "missing"},
    }
    r = client.post(
        "/api/predict",
        json={"fields": sparse_fields, "strategy": "auto", "treat_unreliable_as_missing": True},
    )
    assert r.status_code == 200
    d = r.json()
    assert d["abstained"] is True
    assert d["crop"] is None
    assert d["abstain_reason"] == "insufficient_observed_features"
    assert d["uncertainty"]["reliability_level"] == "insufficient"


def test_image_upload_guards_and_mocked_inference(client: TestClient) -> None:
    # 415 Unsupported media
    r_bad_mime = client.post(
        "/api/image/analyze",
        files={"file": ("note.txt", b"hello world", "text/plain")},
    )
    assert r_bad_mime.status_code == 415
    assert r_bad_mime.json()["error"]["code"] == "UNSUPPORTED_MEDIA"

    # 400 Corrupt PNG with valid magic header
    r_corrupt = client.post(
        "/api/image/analyze",
        files={"file": ("broken.png", b"\x89PNG\r\n\x1a\n" + b"corrupt", "image/png")},
    )
    assert r_corrupt.status_code == 400
    assert r_corrupt.json()["error"]["code"] == "INVALID_FIELD"

    # 413 Too large (> 5 MB)
    big_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * (5_242_880 + 10)
    r_big = client.post(
        "/api/image/analyze",
        files={"file": ("huge.png", big_bytes, "image/png")},
    )
    assert r_big.status_code == 413
    assert r_big.json()["error"]["code"] == "FILE_TOO_LARGE"

    # 200 Happy path with mocked HF inference
    fake_result = {
        "supported": True,
        "crop": "Tomato",
        "condition": "Early blight",
        "label": "Tomato___Early_blight",
        "confidence": 0.92,
        "top_k": [ClassProbability(label="Tomato___Early_blight", prob=0.92)],
        "ood_flag": False,
        "warnings": ["Lab-background PlantVillage model warning."],
        "model_info": ImageModelInfo(
            hf_id="neghani/plantvillage-mobilenetv2",
            model_version="d33601185b32cf05b3942661b8d84ffb86dc48ec",
            dataset="abdallahalidev/plantvillage-dataset (PlantVillage, 38 classes)",
            n_classes=38,
            license="apache-2.0",
        ),
    }
    with patch("app.api.image.vision_service.predict_image", return_value=fake_result):
        r_ok = client.post(
            "/api/image/analyze",
            files={"file": ("leaf.png", _make_png_bytes(), "image/png")},
        )
    assert r_ok.status_code == 200
    body = r_ok.json()
    assert body["supported"] is True
    assert body["crop"] == "Tomato"
    assert body["ood_flag"] is False


def test_experiment_and_analytics_endpoints(client: TestClient) -> None:
    if not runtime_state.models_ready:
        pytest.skip("Tabular dataset unavailable offline")

    r = client.post(
        "/api/experiments",
        json={
            "missing_levels": [0, 40],
            "algorithms": ["mean", "available_only"],
            "n_repeats": 1,
            "seed": 42,
            "mechanism": "whole_feature_dropout",
        },
    )
    assert r.status_code == 202
    exp_id = r.json()["experiment_id"]

    # Poll briefly until background thread completes
    import time

    detail = None
    for _ in range(150):
        gr = client.get(f"/api/experiments/{exp_id}")
        assert gr.status_code == 200
        detail = gr.json()
        if detail["status"] in ("completed", "failed"):
            break
        time.sleep(0.2)

    assert detail is not None
    assert detail["status"] == "completed", detail.get("error")
    assert len(detail["results"]) == 4

    for fmt, ctype in [("csv", "text/csv"), ("json", "application/json"), ("html", "text/html")]:
        rep = client.get(f"/api/experiments/{exp_id}/report?format={fmt}")
        assert rep.status_code == 200
        assert ctype in rep.headers["content-type"]

    ov = client.get("/api/analytics/overview")
    assert ov.status_code == 200
    assert ov.json()["has_runs"] is True

    fi = client.get("/api/analytics/feature-importance")
    assert fi.status_code == 200
    assert fi.json()["computed"] is True

    cl = client.get("/api/analytics/clusters")
    assert cl.status_code == 200
    assert cl.json()["computed"] is True

    cx = client.get("/api/analytics/complexity")
    assert cx.status_code == 200
    assert cx.json()["measured"] is True


def test_abstention_fairness_across_all_strategies(client: TestClient) -> None:
    """Confirm A1-A3 enforce the exact same min_features=3 abstention gate as A4."""
    if not runtime_state.models_ready:
        pytest.skip("Tabular dataset unavailable offline")

    # 2 observed features (< min_features=3)
    fields = {
        "N": {"value": 90, "status": "provided"},
        "P": {"value": 42, "status": "provided"},
        "K": {"value": None, "status": "missing"},
        "temperature": {"value": None, "status": "missing"},
        "humidity": {"value": None, "status": "missing"},
        "ph": {"value": None, "status": "missing"},
        "rainfall": {"value": None, "status": "missing"},
    }
    for strat in ("mean", "median", "knn", "available_only"):
        r = client.post(
            "/api/predict",
            json={"fields": fields, "strategy": strat, "treat_unreliable_as_missing": True},
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["abstained"] is True, f"{strat} did not abstain with 2 observed features"
        assert data["abstain_reason"] == "insufficient_observed_features"
        assert data["uncertainty"]["reliability_level"] == "insufficient"

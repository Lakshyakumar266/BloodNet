import math
from datetime import date, timedelta

from fastapi.testclient import TestClient

from bloodnet_ml.app import app

client = TestClient(app)


def test_health_endpoint() -> None:
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["service"] == "bloodnet-ml"


def test_sparse_history_flags_insufficient_data() -> None:
    resp = client.post(
        "/forecast",
        json={
            "organizationId": "org-1",
            "bloodGroup": "O-",
            "component": "RBC",
            "horizon": "24H",
            "history": [
                {"date": "2026-11-23", "quantityUnits": 4},
                {"date": "2026-11-24", "quantityUnits": 6},
                {"date": "2026-11-25", "quantityUnits": 5},
            ],
            "isSimulated": True,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["insufficientData"] is True
    assert body["modelName"] == "rolling-mean-baseline"
    assert body["predictedDemandUnits"] == 5.0
    assert body["isSimulated"] is True


def test_weekly_seasonal_history_uses_holtwinters_and_time_validation() -> None:
    start = date(2026, 10, 1)
    history = []
    for day in range(35):
        current = start + timedelta(days=day)
        qty = 12.0 + 3.0 * math.sin(2 * math.pi * day / 7.0)
        history.append({"date": current.isoformat(), "quantityUnits": round(qty, 2)})

    resp = client.post(
        "/forecast",
        json={
            "organizationId": "org-1",
            "bloodGroup": "O+",
            "component": "RBC",
            "horizon": "7D",
            "history": history,
            "isSimulated": True,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["insufficientData"] is False
    assert body["modelName"] == "holt-winters-additive-weekly"
    assert body["metrics"] is not None
    assert body["metrics"]["wape"] < 0.25
    assert len(body["dailyForecast"]) == 7
    assert math.isclose(sum(body["dailyForecast"]), body["predictedDemandUnits"], abs_tol=0.1)
    assert body["confidenceLower"] <= body["predictedDemandUnits"] <= body["confidenceUpper"]

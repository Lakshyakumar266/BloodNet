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


def test_72h_forecast_returns_three_daily_buckets() -> None:
    start = date(2026, 11, 1)
    history = [
        {"date": (start + timedelta(days=day)).isoformat(), "quantityUnits": 8.0 + (day % 3)}
        for day in range(18)
    ]
    resp = client.post(
        "/forecast",
        json={
            "organizationId": "org-1",
            "bloodGroup": "A+",
            "component": "PLATELETS",
            "horizon": "72H",
            "history": history,
            "isSimulated": False,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["horizon"] == "72H"
    assert len(body["dailyForecast"]) == 3
    assert body["dataPointsUsed"] == 18


def test_empty_history_and_invalid_group_validation() -> None:
    empty_resp = client.post(
        "/forecast",
        json={
            "organizationId": "org-1",
            "bloodGroup": "O-",
            "component": "RBC",
            "horizon": "24H",
            "history": [],
        },
    )
    assert empty_resp.status_code == 200
    assert empty_resp.json()["insufficientData"] is True
    assert empty_resp.json()["predictedDemandUnits"] == 0.0

    invalid_resp = client.post(
        "/forecast",
        json={
            "organizationId": "org-1",
            "bloodGroup": "X+",
            "component": "RBC",
            "horizon": "24H",
            "history": [],
        },
    )
    assert invalid_resp.status_code == 422

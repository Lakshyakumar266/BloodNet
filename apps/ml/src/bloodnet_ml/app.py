from __future__ import annotations

from datetime import datetime, timezone
from fastapi import FastAPI

from .forecaster import MODEL_VERSION, generate_forecast
from .schemas import ForecastRequest, ForecastResponse

app = FastAPI(
    title="BloodNet Forecasting Engine",
    version=MODEL_VERSION,
    description="Numerical time-series demand forecasting service for BloodNet.",
)


@app.get("/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "bloodnet-ml",
        "version": MODEL_VERSION,
        "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }


@app.post("/forecast", response_model=ForecastResponse)
def forecast(request: ForecastRequest) -> ForecastResponse:
    return generate_forecast(request)

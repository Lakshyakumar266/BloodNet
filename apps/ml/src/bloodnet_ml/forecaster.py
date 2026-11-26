from __future__ import annotations

from datetime import UTC, datetime

import numpy as np
import pandas as pd
from statsmodels.tsa.holtwinters import ExponentialSmoothing, SimpleExpSmoothing

from .schemas import (
    EvaluationMetrics,
    ForecastHorizon,
    ForecastRequest,
    ForecastResponse,
)

MODEL_VERSION = "0.1.0"

HORIZON_DAYS: dict[ForecastHorizon, int] = {
    "24H": 1,
    "72H": 3,
    "7D": 7,
}


def compute_evaluation_metrics(
    actuals: np.ndarray, predictions: np.ndarray
) -> EvaluationMetrics:
    """Compute time-series error metrics avoiding division-by-zero via WAPE."""
    errors = predictions - actuals
    abs_errors = np.abs(errors)
    mae = float(np.mean(abs_errors))
    rmse = float(np.sqrt(np.mean(errors**2)))
    total_actual = float(np.sum(actuals))
    wape = float(np.sum(abs_errors) / total_actual) if total_actual > 0 else 0.0
    forecast_bias = float(np.mean(errors))
    return EvaluationMetrics(
        mae=round(mae, 4),
        rmse=round(rmse, 4),
        wape=round(wape, 4),
        forecastBias=round(forecast_bias, 4),
    )


def _prepare_daily_series(request: ForecastRequest) -> pd.Series:
    if not request.history:
        return pd.Series(dtype=float)

    df = pd.DataFrame(
        [{"date": pd.to_datetime(pt.date), "qty": float(pt.quantityUnits)} for pt in request.history]
    )
    daily = df.groupby("date")["qty"].sum().sort_index()
    full_range = pd.date_range(start=daily.index.min(), end=daily.index.max(), freq="D")
    return daily.reindex(full_range, fill_value=0.0).astype(float)


def _fit_and_predict(series: pd.Series, steps: int) -> tuple[np.ndarray, str]:
    values = series.to_numpy(dtype=float)
    if len(values) < 14 or float(np.std(values)) == 0.0:
        window = min(len(values), 7)
        mean_val = float(np.mean(values[-window:])) if window > 0 else 0.0
        return np.full(steps, max(0.0, mean_val), dtype=float), "rolling-mean-baseline"

    try:
        model = ExponentialSmoothing(
            series,
            trend="add",
            seasonal="add",
            seasonal_periods=7,
            initialization_method="estimated",
        ).fit(optimized=True)
        preds = np.clip(model.forecast(steps=steps).to_numpy(dtype=float), 0.0, None)
        return preds, "holt-winters-additive-weekly"
    except (ValueError, RuntimeError, np.linalg.LinAlgError):
        simple = SimpleExpSmoothing(series, initialization_method="estimated").fit(optimized=True)
        preds = np.clip(simple.forecast(steps=steps).to_numpy(dtype=float), 0.0, None)
        return preds, "simple-exponential-smoothing"


def generate_forecast(request: ForecastRequest) -> ForecastResponse:
    series = _prepare_daily_series(request)
    steps = HORIZON_DAYS[request.horizon]
    data_points = len(series)
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")

    if data_points == 0:
        return ForecastResponse(
            organizationId=request.organizationId,
            bloodGroup=request.bloodGroup,
            component=request.component,
            horizon=request.horizon,
            predictedDemandUnits=0.0,
            dailyForecast=[0.0 for _ in range(steps)],
            confidenceLower=0.0,
            confidenceUpper=0.0,
            modelName="empty-history-fallback",
            modelVersion=MODEL_VERSION,
            dataPointsUsed=0,
            insufficientData=True,
            metrics=None,
            isSimulated=request.isSimulated,
            generatedAt=now_iso,
        )

    insufficient_data = data_points < 14
    metrics: EvaluationMetrics | None = None

    if data_points >= 21:
        holdout_size = min(7, data_points // 4)
        train_series = series.iloc[:-holdout_size]
        test_series = series.iloc[-holdout_size:]
        holdout_preds, _ = _fit_and_predict(train_series, holdout_size)
        metrics = compute_evaluation_metrics(
            test_series.to_numpy(dtype=float), holdout_preds
        )

    daily_forecast, model_name = _fit_and_predict(series, steps)
    total_predicted = float(np.sum(daily_forecast))

    std_dev = float(np.std(series.to_numpy(dtype=float)))
    margin = 1.645 * std_dev * float(np.sqrt(steps))
    lower = max(0.0, total_predicted - margin)
    upper = max(total_predicted, total_predicted + margin)

    return ForecastResponse(
        organizationId=request.organizationId,
        bloodGroup=request.bloodGroup,
        component=request.component,
        horizon=request.horizon,
        predictedDemandUnits=round(total_predicted, 2),
        dailyForecast=[round(float(v), 2) for v in daily_forecast],
        confidenceLower=round(lower, 2),
        confidenceUpper=round(upper, 2),
        modelName=model_name,
        modelVersion=MODEL_VERSION,
        dataPointsUsed=data_points,
        insufficientData=insufficient_data,
        metrics=metrics,
        isSimulated=request.isSimulated,
        generatedAt=now_iso,
    )

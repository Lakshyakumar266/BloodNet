from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

BloodGroup = Literal["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"]
BloodComponent = Literal["RBC", "PLASMA", "PLATELETS"]
ForecastHorizon = Literal["24H", "72H", "7D"]


class ConsumptionPoint(BaseModel):
    date: str
    quantityUnits: float = Field(ge=0)


class ForecastRequest(BaseModel):
    organizationId: str
    bloodGroup: BloodGroup
    component: BloodComponent
    horizon: ForecastHorizon
    history: list[ConsumptionPoint]
    isSimulated: bool = False


class EvaluationMetrics(BaseModel):
    mae: float = Field(ge=0)
    rmse: float = Field(ge=0)
    wape: float = Field(ge=0)
    forecastBias: float


class ForecastResponse(BaseModel):
    organizationId: str
    bloodGroup: BloodGroup
    component: BloodComponent
    horizon: ForecastHorizon
    predictedDemandUnits: float = Field(ge=0)
    dailyForecast: list[float] = Field(default_factory=list)
    confidenceLower: float = Field(ge=0)
    confidenceUpper: float = Field(ge=0)
    modelName: str
    modelVersion: str
    dataPointsUsed: int = Field(ge=0)
    insufficientData: bool
    metrics: EvaluationMetrics | None
    isSimulated: bool
    generatedAt: str

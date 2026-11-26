import type { MlForecastRequest, MlForecastResponse } from '@bloodnet/contracts';
import {
  type BloodComponent,
  type BloodGroup,
  type ForecastHorizon,
  isUnitEligibleForSupply,
  type RiskLevel,
} from '@bloodnet/types';
import { randomUUID } from 'node:crypto';
import type { BloodNetCollections } from './index.js';

export interface ShortageRiskInput {
  eligibleSupplyUnits: number;
  reservedUnits: number;
  incomingUnits: number;
  projectedDemandUnits: number;
}

export interface ShortageRiskEvaluation {
  riskLevel: RiskLevel;
  netBalanceUnits: number;
  explanationSummary: string;
}

export function evaluateShortageRisk(input: ShortageRiskInput): ShortageRiskEvaluation {
  const effectiveSupply = Math.max(
    0,
    input.eligibleSupplyUnits - input.reservedUnits + input.incomingUnits
  );
  const netBalanceUnits = Number((effectiveSupply - input.projectedDemandUnits).toFixed(2));

  if (netBalanceUnits <= 0) {
    return {
      riskLevel: 'CRITICAL',
      netBalanceUnits,
      explanationSummary: `Effective supply (${effectiveSupply}) does not cover projected demand (${input.projectedDemandUnits}).`,
    };
  }

  const coverageRatio =
    input.projectedDemandUnits > 0 ? effectiveSupply / input.projectedDemandUnits : Infinity;

  if (coverageRatio < 1.25) {
    return {
      riskLevel: 'HIGH',
      netBalanceUnits,
      explanationSummary: `Effective supply (${effectiveSupply}) is below 1.25x buffer for projected demand (${input.projectedDemandUnits}).`,
    };
  }

  if (coverageRatio < 1.75) {
    return {
      riskLevel: 'MODERATE',
      netBalanceUnits,
      explanationSummary: `Effective supply (${effectiveSupply}) is approaching buffer threshold for projected demand (${input.projectedDemandUnits}).`,
    };
  }

  return {
    riskLevel: 'LOW',
    netBalanceUnits,
    explanationSummary: `Effective supply (${effectiveSupply}) covers projected demand (${input.projectedDemandUnits}) with adequate margin.`,
  };
}

function horizonDays(horizon: ForecastHorizon): number {
  if (horizon === '24H') return 1;
  if (horizon === '72H') return 3;
  return 7;
}

/**
 * Fallback deterministic forecast when the Python ML service is unavailable.
 * Ensures failure isolation per PRD Section 5.4.
 */
function fallbackRollingForecast(req: MlForecastRequest): MlForecastResponse {
  const dailyTotals = new Map<string, number>();
  for (const pt of req.history) {
    const day = pt.date.slice(0, 10);
    dailyTotals.set(day, (dailyTotals.get(day) ?? 0) + pt.quantityUnits);
  }
  const values = Array.from(dailyTotals.values());
  const recent = values.slice(-7);
  const meanDaily =
    recent.length > 0 ? recent.reduce((acc, v) => acc + v, 0) / recent.length : 0;
  const steps = horizonDays(req.horizon);
  const predicted = Number((meanDaily * steps).toFixed(2));

  return {
    organizationId: req.organizationId,
    bloodGroup: req.bloodGroup,
    component: req.component,
    horizon: req.horizon,
    predictedDemandUnits: predicted,
    dailyForecast: Array.from({ length: steps }, () => Number(meanDaily.toFixed(2))),
    confidenceLower: Number(Math.max(0, predicted * 0.7).toFixed(2)),
    confidenceUpper: Number((predicted * 1.35).toFixed(2)),
    modelName: 'ts-fallback-rolling-mean',
    modelVersion: '0.1.0-fallback',
    dataPointsUsed: values.length,
    insufficientData: values.length < 14,
    metrics: null,
    isSimulated: req.isSimulated,
    generatedAt: new Date().toISOString(),
  };
}

export async function callMlForecast(
  mlServiceUrl: string,
  timeoutMs: number,
  request: MlForecastRequest
): Promise<MlForecastResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${mlServiceUrl.replace(/\/+$/, '')}/forecast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`ML service returned ${response.status}`);
    }
    return (await response.json()) as MlForecastResponse;
  } catch {
    return fallbackRollingForecast(request);
  } finally {
    clearTimeout(timer);
  }
}

export async function upsertLogicalAlert(
  collections: BloodNetCollections,
  params: {
    dedupeKey: string;
    organizationId: string;
    alertType:
      | 'CRITICAL_SHORTAGE'
      | 'HIGH_SHORTAGE_RISK'
      | 'LOW_INVENTORY'
      | 'APPROACHING_EXPIRY'
      | 'NEW_BLOOD_REQUEST'
      | 'TRANSFER_REQUEST'
      | 'TRANSFER_STATUS_UPDATE'
      | 'FORECAST_UPDATE'
      | 'INVENTORY_DISCREPANCY';
    severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
    bloodGroup: BloodGroup | null;
    component: BloodComponent | null;
    title: string;
    message: string;
  }
): Promise<boolean> {
  const now = new Date().toISOString();
  const result = await collections.alerts.updateOne(
    { dedupeKey: params.dedupeKey },
    {
      $setOnInsert: {
        id: randomUUID(),
        dedupeKey: params.dedupeKey,
        organizationId: params.organizationId,
        alertType: params.alertType,
        severity: params.severity,
        bloodGroup: params.bloodGroup,
        component: params.component,
        title: params.title,
        message: params.message,
        isRead: false,
        isResolved: false,
        createdAt: now,
        resolvedAt: null,
      },
    },
    { upsert: true }
  );

  return (result.upsertedCount ?? 0) > 0;
}

export async function runForecastAndRiskForCombo(params: {
  collections: BloodNetCollections;
  mlServiceUrl: string;
  mlTimeoutMs: number;
  organizationId: string;
  organizationName: string;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  horizon: ForecastHorizon;
}): Promise<{ alertCreated: boolean; riskLevel: RiskLevel }> {
  const {
    collections,
    mlServiceUrl,
    mlTimeoutMs,
    organizationId,
    organizationName,
    bloodGroup,
    component,
    horizon,
  } = params;

  const historyDocs = await collections.consumptionRecords
    .find({ organizationId, bloodGroup, component })
    .sort({ consumedAt: 1 })
    .limit(180)
    .toArray();

  const history = historyDocs.map((doc) => ({
    date: doc.consumedAt.slice(0, 10),
    quantityUnits: doc.quantityUnits,
  }));

  const isSimulated = historyDocs.some((d) => d.dataSource === 'SIMULATED');
  const forecast = await callMlForecast(mlServiceUrl, mlTimeoutMs, {
    organizationId,
    bloodGroup,
    component,
    horizon,
    history,
    isSimulated,
  });

  const predictionId = randomUUID();
  const validUntil = new Date(Date.now() + horizonDays(horizon) * 24 * 60 * 60 * 1000).toISOString();

  await collections.predictions.updateOne(
    { organizationId, bloodGroup, component, horizon },
    {
      $set: {
        ...forecast,
        validUntil,
      },
      $setOnInsert: {
        id: predictionId,
      },
    },
    { upsert: true }
  );

  const now = new Date();
  const orgUnits = await collections.bloodUnits
    .find({ organizationId, bloodGroup, component })
    .toArray();

  const eligibleSupplyUnits = orgUnits.filter((u) => isUnitEligibleForSupply(u, now)).length;
  const reservedUnits = orgUnits.filter((u) => u.status === 'RESERVED').length;

  const incomingTransfers = await collections.recommendations
    .find({
      destinationOrganizationId: organizationId,
      bloodGroup,
      component,
      transferStatus: { $in: ['APPROVED', 'IN_TRANSIT'] },
    })
    .toArray();
  const incomingUnits = incomingTransfers.reduce((sum, t) => sum + t.quantityUnits, 0);

  const riskEval = evaluateShortageRisk({
    eligibleSupplyUnits,
    reservedUnits,
    incomingUnits,
    projectedDemandUnits: forecast.predictedDemandUnits,
  });

  await collections.shortageRisks.updateOne(
    { organizationId, bloodGroup, component, horizon },
    {
      $set: {
        organizationId,
        bloodGroup,
        component,
        horizon,
        riskLevel: riskEval.riskLevel,
        eligibleSupplyUnits,
        reservedUnits,
        incomingUnits,
        projectedDemandUnits: forecast.predictedDemandUnits,
        netBalanceUnits: riskEval.netBalanceUnits,
        predictionId,
        explanationSummary: riskEval.explanationSummary,
        calculatedAt: now.toISOString(),
      },
      $setOnInsert: {
        id: randomUUID(),
      },
    },
    { upsert: true }
  );

  let alertCreated = false;
  if (riskEval.riskLevel === 'CRITICAL' || riskEval.riskLevel === 'HIGH') {
    const dayBucket = now.toISOString().slice(0, 10);
    alertCreated = await upsertLogicalAlert(collections, {
      dedupeKey: `shortage:${organizationId}:${bloodGroup}:${component}:${horizon}:${riskEval.riskLevel}:${dayBucket}`,
      organizationId,
      alertType:
        riskEval.riskLevel === 'CRITICAL' ? 'CRITICAL_SHORTAGE' : 'HIGH_SHORTAGE_RISK',
      severity: riskEval.riskLevel === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
      bloodGroup,
      component,
      title: `${riskEval.riskLevel} ${bloodGroup} ${component} Shortage Risk`,
      message: `${organizationName}: ${riskEval.explanationSummary}`,
    });
  }

  return { alertCreated, riskLevel: riskEval.riskLevel };
}

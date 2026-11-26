import type { RiskLevel } from '@bloodnet/types';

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

/**
 * Computes exponential retry backoff in milliseconds, capped at maxDelayMs.
 */
export function computeRetryBackoffMs(
  attempt: number,
  baseDelayMs = 1000,
  maxDelayMs = 60_000
): number {
  const safeAttempt = Math.max(1, attempt);
  const exponential = baseDelayMs * 2 ** (safeAttempt - 1);
  return Math.min(exponential, maxDelayMs);
}

/**
 * Deterministic shortage risk classification using eligible, unreserved supply + incoming transfers
 * against projected demand. Thresholds are configurable and non-clinical operational indicators.
 */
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
      explanationSummary: `Effective supply (${effectiveSupply}) is below 1.25x safety buffer for projected demand (${input.projectedDemandUnits}).`,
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

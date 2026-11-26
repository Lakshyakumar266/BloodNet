import { describe, expect, it } from 'vitest';
import { computeRetryBackoffMs, evaluateShortageRisk } from '../src/risk-engine.js';
import { createSlmProvider } from '../src/slm.js';

describe('@bloodnet/worker', () => {
  it('computes capped exponential backoff', () => {
    expect(computeRetryBackoffMs(1, 1000, 10000)).toBe(1000);
    expect(computeRetryBackoffMs(3, 1000, 10000)).toBe(4000);
    expect(computeRetryBackoffMs(6, 1000, 10000)).toBe(10000);
  });

  it('classifies shortage risk deterministically using eligible, unreserved supply', () => {
    const critical = evaluateShortageRisk({
      eligibleSupplyUnits: 5,
      reservedUnits: 2,
      incomingUnits: 0,
      projectedDemandUnits: 4,
    });
    expect(critical.riskLevel).toBe('CRITICAL');
    expect(critical.netBalanceUnits).toBe(-1);

    const low = evaluateShortageRisk({
      eligibleSupplyUnits: 20,
      reservedUnits: 2,
      incomingUnits: 2,
      projectedDemandUnits: 10,
    });
    expect(low.riskLevel).toBe('LOW');
    expect(low.netBalanceUnits).toBe(10);
  });

  it('falls back cleanly when SLM is disabled or unreachable', async () => {
    const slm = createSlmProvider({
      SLM_PROVIDER: 'none',
      SLM_API_BASE_URL: undefined,
      SLM_API_KEY: undefined,
      SLM_MODEL: undefined,
    });

    const result = await slm.explainShortageRisk({
      organizationName: 'Test Hospital',
      bloodGroup: 'O-',
      component: 'RBC',
      riskLevel: 'CRITICAL',
      netBalanceUnits: -3,
      deterministicSummary: 'Supply deficit of 3 units.',
    });

    expect(result.source).toBe('DETERMINISTIC_FALLBACK');
    expect(result.explanation).toBe('Supply deficit of 3 units.');
  });
});

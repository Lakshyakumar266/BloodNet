import { describe, expect, it } from 'vitest';
import {
  HealthCheckResponseSchema,
  MlForecastRequestSchema,
  MlForecastResponseSchema,
} from '../src/index.js';

describe('@bloodnet/contracts', () => {
  it('validates health check response contract', () => {
    const res = HealthCheckResponseSchema.parse({
      status: 'ok',
      service: 'bloodnet-server',
      version: '0.1.0',
      timestamp: '2026-11-26T10:00:00.000Z',
      dependencies: { mongodb: 'connected' },
    });
    expect(res.status).toBe('ok');
  });

  it('validates ML forecast request/response contract', () => {
    const req = MlForecastRequestSchema.parse({
      organizationId: 'org-1',
      bloodGroup: 'O-',
      component: 'RBC',
      horizon: '24H',
      history: [{ date: '2026-11-25', quantityUnits: 6 }],
      isSimulated: true,
    });
    expect(req.horizon).toBe('24H');

    const resp = MlForecastResponseSchema.parse({
      organizationId: 'org-1',
      bloodGroup: 'O-',
      component: 'RBC',
      horizon: '24H',
      predictedDemandUnits: 6.2,
      confidenceLower: 4.1,
      confidenceUpper: 8.3,
      modelName: 'rolling-mean-baseline',
      modelVersion: '0.1.0',
      dataPointsUsed: 1,
      insufficientData: true,
      metrics: null,
      isSimulated: true,
      generatedAt: '2026-11-26T10:00:00.000Z',
    });
    expect(resp.insufficientData).toBe(true);
  });
});

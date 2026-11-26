import { describe, expect, it } from 'vitest';
import { COLLECTIONS } from '../src/index.js';

describe('@bloodnet/database', () => {
  it('defines all 13 required PRD collections', () => {
    expect(Object.keys(COLLECTIONS)).toEqual([
      'organizations',
      'users',
      'bloodUnits',
      'inventoryMovements',
      'consumptionRecords',
      'bloodRequests',
      'predictions',
      'shortageRisks',
      'alerts',
      'recommendations',
      'events',
      'jobs',
      'auditLogs',
    ]);
  });
});

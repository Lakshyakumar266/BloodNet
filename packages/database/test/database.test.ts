import { describe, expect, it } from 'vitest';
import { COLLECTIONS, ensureIndexes } from '../src/index.js';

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

  it('registers expected unique and query indexes across collections', async () => {
    const recorded: Array<{ collection: string; spec: Record<string, unknown>; unique?: boolean }> = [];

    const mockDb = {
      collection: (name: string) => ({
        createIndex: async (spec: Record<string, unknown>, opts?: { unique?: boolean }) => {
          recorded.push({ collection: name, spec, unique: opts?.unique });
          return `${name}_idx`;
        },
      }),
    };

    await ensureIndexes(mockDb as unknown as Parameters<typeof ensureIndexes>[0]);

    expect(recorded.some((i) => i.collection === 'bloodUnits' && 'unitCode' in i.spec && i.unique)).toBe(
      true
    );
    expect(recorded.some((i) => i.collection === 'alerts' && 'dedupeKey' in i.spec && i.unique)).toBe(
      true
    );
    expect(
      recorded.some((i) => i.collection === 'events' && 'idempotencyKey' in i.spec && i.unique)
    ).toBe(true);
  });
});

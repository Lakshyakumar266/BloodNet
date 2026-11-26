import { loadServerEnv } from '@bloodnet/config';
import type { DatabaseConnection } from '@bloodnet/database';
import { describe, expect, it, vi } from 'vitest';
import {
  ASSISTANT_TOOL_DEFINITIONS,
  createAssistantToolExecutor,
} from '../src/assistant-tools.js';

function createCursor<T>(items: T[]) {
  return {
    sort: () => createCursor(items),
    limit: (n: number) => createCursor(items.slice(0, n)),
    toArray: async () => items,
  };
}

function createMockDb(): DatabaseConnection {
  const organizations = [
    {
      id: 'org-delhi',
      name: 'AIIMS Blood Centre',
      type: 'HOSPITAL',
      address: 'Ansari Nagar',
      city: 'New Delhi',
      state: 'Delhi',
      coordinates: { latitude: 28.567, longitude: 77.21 },
      contactEmail: 'blood@aiims.example',
      contactPhone: '+91-11-26588500',
      isActive: true,
      isSimulated: false,
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-11-20T00:00:00.000Z',
    },
    {
      id: 'org-mumbai',
      name: 'KEM Blood Bank',
      type: 'HOSPITAL',
      address: 'Parel',
      city: 'Mumbai',
      state: 'Maharashtra',
      coordinates: { latitude: 19.002, longitude: 72.842 },
      contactEmail: 'blood@kem.example',
      contactPhone: '+91-22-24136051',
      isActive: true,
      isSimulated: false,
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-11-20T00:00:00.000Z',
    },
  ];

  const bloodUnits = [
    {
      id: 'unit-1',
      unitCode: 'BN-10001',
      organizationId: 'org-mumbai',
      bloodGroup: 'O-',
      component: 'RBC',
      status: 'AVAILABLE',
      screeningStatus: 'CLEARED',
      collectedAt: '2026-11-20T00:00:00.000Z',
      expiresAt: '2099-12-31T00:00:00.000Z',
      storageLocation: 'Fridge-A',
      volumeMl: 350,
      reservedForRequestId: null,
      dataSource: 'ACTUAL',
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-11-20T00:00:00.000Z',
    },
  ];

  const collections = {
    organizations: {
      countDocuments: async () => organizations.length,
      find: () => createCursor(organizations),
    },
    bloodUnits: {
      countDocuments: async () => bloodUnits.length,
      find: () => createCursor(bloodUnits),
      aggregate: () => createCursor([{ _id: 'O-', count: 1 }]),
      updateMany: async () => ({ modifiedCount: 1 }),
      insertOne: async () => ({ acknowledged: true }),
    },
    shortageRisks: {
      countDocuments: async () => 0,
      find: () => createCursor([]),
    },
    alerts: {
      countDocuments: async () => 0,
      find: () => createCursor([]),
      findOne: async () => null,
      updateOne: async () => ({ modifiedCount: 1 }),
    },
    bloodRequests: {
      countDocuments: async () => 0,
      find: () => createCursor([]),
      insertOne: async () => ({ acknowledged: true }),
      updateOne: async () => ({ modifiedCount: 1 }),
    },
    recommendations: {
      countDocuments: async () => 0,
      find: () => createCursor([]),
      insertMany: async () => ({ acknowledged: true }),
      findOne: async () => null,
      updateOne: async () => ({ modifiedCount: 1 }),
    },
    inventoryMovements: {
      insertMany: async () => ({ acknowledged: true }),
    },
    auditLogs: {
      insertOne: async () => ({ acknowledged: true }),
    },
    events: {
      insertOne: async () => ({ acknowledged: true }),
      updateOne: async () => ({ modifiedCount: 1 }),
    },
  };

  return { collections } as unknown as DatabaseConnection;
}

describe('@bloodnet/server BloodNet AI assistant tools', () => {
  const env = loadServerEnv({
    NODE_ENV: 'test',
    JWT_SECRET: 'test-secret-key-at-least-32-chars-long',
  });

  it('exposes all 14 grounded read and write tools', () => {
    expect(ASSISTANT_TOOL_DEFINITIONS).toHaveLength(14);
    const names = ASSISTANT_TOOL_DEFINITIONS.map((t) => t.function.name);
    expect(names).toContain('get_network_overview');
    expect(names).toContain('create_blood_request');
    expect(names).toContain('decide_transfer');
    expect(names).toContain('get_application_guide');
  });

  it('executes network overview and hospital search cleanly', async () => {
    const executor = createAssistantToolExecutor({
      dbConnection: createMockDb(),
      user: {
        userId: 'admin-1',
        email: 'admin@bloodnet.example',
        role: 'NETWORK_ADMIN',
        organizationId: null,
      },
      env,
      broadcast: vi.fn(),
    });

    const overview = await executor('get_network_overview', {});
    expect(overview.summary).toContain('1 ready units');
    expect((overview.output as { activeFacilities: number }).activeFacilities).toBe(2);

    const hospitals = await executor('list_hospitals', { search: 'Mumbai' });
    expect((hospitals.output as { count: number }).count).toBe(1);
  });

  it('enforces organization boundaries and role RBAC on mutations', async () => {
    const dbConnection = createMockDb();
    const coordinatorExec = createAssistantToolExecutor({
      dbConnection,
      user: {
        userId: 'coord-delhi',
        email: 'coord@aiims.example',
        role: 'MEDICAL_COORDINATOR',
        organizationId: 'org-delhi',
      },
      env,
      broadcast: vi.fn(),
    });

    const deniedInventory = await coordinatorExec('query_blood_inventory', {
      organizationQuery: 'Mumbai',
    });
    expect((deniedInventory.output as { error: string }).error).toContain('Access denied');

    const operatorExec = createAssistantToolExecutor({
      dbConnection,
      user: {
        userId: 'op-delhi',
        email: 'op@aiims.example',
        role: 'INVENTORY_OPERATOR',
        organizationId: 'org-delhi',
      },
      env,
      broadcast: vi.fn(),
    });

    const deniedTransfer = await operatorExec('decide_transfer', {
      recommendationId: 'rec-1',
      decision: 'APPROVE',
    });
    expect((deniedTransfer.output as { error: string }).error).toContain('Only coordinators or admins');
  });

  it('creates blood requests and matches compatible donor units', async () => {
    const broadcast = vi.fn();
    const executor = createAssistantToolExecutor({
      dbConnection: createMockDb(),
      user: {
        userId: 'admin-1',
        email: 'admin@bloodnet.example',
        role: 'NETWORK_ADMIN',
        organizationId: null,
      },
      env,
      broadcast,
    });

    const result = await executor('create_blood_request', {
      organizationQuery: 'AIIMS',
      bloodGroup: 'O-',
      component: 'RBC',
      quantityUnits: 1,
      priority: 'EMERGENCY',
    });

    expect(result.mutated).toBe(true);
    expect((result.output as { status: string }).status).toBe('MATCHED');
    expect(broadcast).toHaveBeenCalledTimes(1);
  });
});

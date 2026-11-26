import { loadServerEnv } from '@bloodnet/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

describe('@bloodnet/server API foundation', () => {
  const env = loadServerEnv({
    NODE_ENV: 'test',
    JWT_SECRET: 'test-secret-key-at-least-32-chars-long',
  });

  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    app = await buildApp({ env, dbConnection: null });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('responds to /health even when MongoDB is not configured', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.status).toBe('ok');
    expect(body.service).toBe('bloodnet-server');
    expect(body.dependencies.mongodb).toBe('not_configured');
  });

  it('serves generated OpenAPI specification', async () => {
    const response = await app.inject({ method: 'GET', url: '/docs/json' });
    expect(response.statusCode).toBe(200);
    const spec = response.json();
    expect(spec.info.title).toBe('BloodNet Management API');
    expect(spec.paths['/health']).toBeDefined();
  });

  it('rejects unauthenticated requests to protected endpoints', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/organizations' });
    expect(response.statusCode).toBe(401);
  });

  it('enforces NETWORK_ADMIN role on organization creation', async () => {
    const token = app.jwt.sign({
      userId: 'user-1',
      email: 'op@hospital-a.example',
      role: 'INVENTORY_OPERATOR',
      organizationId: 'org-a',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/organizations',
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        name: 'Unauthorized Org',
        type: 'HOSPITAL',
        address: 'Main Road',
        city: 'Delhi',
        state: 'Delhi',
        coordinates: null,
        contactEmail: 'admin@org.example',
        contactPhone: '+91-11-00000000',
        isSimulated: true,
      },
    });

    expect(response.statusCode).toBe(403);
  });

  it('enforces organization isolation on inventory registration', async () => {
    const token = app.jwt.sign({
      userId: 'user-1',
      email: 'op@hospital-a.example',
      role: 'INVENTORY_OPERATOR',
      organizationId: 'org-a',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/inventory/units',
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        unitCode: 'UNIT-999',
        organizationId: 'org-b',
        bloodGroup: 'O-',
        component: 'RBC',
        screeningStatus: 'CLEARED',
        collectedAt: '2026-11-20T08:00:00.000Z',
        expiresAt: '2026-12-20T08:00:00.000Z',
        storageLocation: 'Fridge-1',
        volumeMl: 350,
        dataSource: 'SIMULATED',
      },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('FORBIDDEN_ORGANIZATION');
  });

  it('rejects unit registration when expiry precedes collection', async () => {
    const token = app.jwt.sign({
      userId: 'user-1',
      email: 'op@hospital-a.example',
      role: 'INVENTORY_OPERATOR',
      organizationId: 'org-a',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/inventory/units',
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        unitCode: 'UNIT-1000',
        organizationId: 'org-a',
        bloodGroup: 'O-',
        component: 'RBC',
        screeningStatus: 'CLEARED',
        collectedAt: '2026-11-25T08:00:00.000Z',
        expiresAt: '2026-11-20T08:00:00.000Z',
        storageLocation: 'Fridge-1',
        volumeMl: 350,
        dataSource: 'SIMULATED',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_EXPIRY_WINDOW');
  });
});

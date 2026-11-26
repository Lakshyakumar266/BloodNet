import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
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

describe('@bloodnet/server static SPA hosting', () => {
  const staticDir = mkdtempSync(path.join(tmpdir(), 'bloodnet-static-'));
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    mkdirSync(path.join(staticDir, 'assets'), { recursive: true });
    writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><html><body>BloodNet SPA</body></html>');
    writeFileSync(path.join(staticDir, 'assets', 'app.js'), 'console.log("ok");');

    const env = loadServerEnv({
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret-key-at-least-32-chars-long',
      SERVE_STATIC_WEB: 'true',
      STATIC_WEB_DIR: staticDir,
    });
    app = await buildApp({ env, dbConnection: null });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    rmSync(staticDir, { recursive: true, force: true });
  });

  it('serves built SPA assets and falls back to index.html while keeping /api 404s', async () => {
    const rootRes = await app.inject({ method: 'GET', url: '/' });
    expect(rootRes.statusCode).toBe(200);
    expect(rootRes.headers['content-type']).toContain('text/html');
    expect(rootRes.body).toContain('BloodNet SPA');

    const assetRes = await app.inject({ method: 'GET', url: '/assets/app.js' });
    expect(assetRes.statusCode).toBe(200);
    expect(assetRes.headers['content-type']).toContain('application/javascript');
    expect(assetRes.headers['cache-control']).toContain('immutable');

    const spaRouteRes = await app.inject({ method: 'GET', url: '/map-forecasts' });
    expect(spaRouteRes.statusCode).toBe(200);
    expect(spaRouteRes.body).toContain('BloodNet SPA');

    const apiMissingRes = await app.inject({ method: 'GET', url: '/api/v1/does-not-exist' });
    expect(apiMissingRes.statusCode).toBe(404);
  });
});

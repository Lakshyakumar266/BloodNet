import { loadServerEnv } from '@bloodnet/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

describe('@bloodnet/server security headers and rate limiting', () => {
  const env = loadServerEnv({
    NODE_ENV: 'test',
    JWT_SECRET: 'test-secret-key-at-least-32-chars-long',
    CORS_ORIGIN: 'https://bloodnet.example,http://localhost:5173',
  });

  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    app = await buildApp({ env, dbConnection: null });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('sets hardened security response headers and CSP on API responses', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://bloodnet.example' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['access-control-allow-origin']).toBe('https://bloodnet.example');
  });

  it('enforces login rate limiting with 429 and Retry-After header', async () => {
    for (let i = 0; i < 20; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'user@hospital.example', password: 'WrongPassword1!' },
      });
      expect(res.statusCode).toBe(503); // No DB configured in unit test, rate limiter runs before handler
    }

    const blocked = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'user@hospital.example', password: 'WrongPassword1!' },
    });

    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    expect(blocked.json().error.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});

import { describe, expect, it } from 'vitest';
import { BloodNetApiClient, BloodNetApiError } from '../src/index.js';

describe('@bloodnet/api-client', () => {
  it('attaches authorization header and parses JSON responses', async () => {
    const mockFetch: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      expect(input).toBe('http://localhost:4000/health');
      expect(headers.get('Authorization')).toBe('Bearer test-token');
      return new Response(
        JSON.stringify({
          status: 'ok',
          service: 'bloodnet-server',
          version: '0.1.0',
          timestamp: '2026-11-26T10:00:00.000Z',
          dependencies: { mongodb: 'connected' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const client = new BloodNetApiClient({
      baseUrl: 'http://localhost:4000/',
      getToken: () => 'test-token',
      fetchImpl: mockFetch,
    });
    const health = await client.getHealth();
    expect(health.status).toBe('ok');
  });

  it('throws BloodNetApiError on non-ok response', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          error: { code: 'UNAUTHORIZED', message: 'Invalid credentials' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );

    const client = new BloodNetApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: mockFetch,
    });

    await expect(client.getHealth()).rejects.toBeInstanceOf(BloodNetApiError);
  });
});

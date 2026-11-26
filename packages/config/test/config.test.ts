import { describe, expect, it } from 'vitest';
import { loadServerEnv, loadWorkerEnv, resolveLlmSettings } from '../src/index.js';

describe('@bloodnet/config', () => {
  it('loads valid default server environment', () => {
    const env = loadServerEnv({});
    expect(env.SERVER_PORT).toBe(4000);
    expect(env.MONGODB_DB_NAME).toBe('bloodnet');
    expect(env.SLM_PROVIDER).toBe('none');
  });

  it('rejects invalid server port', () => {
    expect(() => loadServerEnv({ SERVER_PORT: '99999' })).toThrow(/Invalid server environment/);
  });

  it('parses worker boolean flags properly', () => {
    const env = loadWorkerEnv({ WORKER_ENABLE_CHANGE_STREAMS: 'true' });
    expect(env.WORKER_ENABLE_CHANGE_STREAMS).toBe(true);
  });

  it('switches cleanly between OpenRouter and Mistral based on LLM_PROVIDER', () => {
    const openRouter = resolveLlmSettings({
      LLM_PROVIDER: 'openrouter',
      OPENROUTER_API_KEY: 'or-key',
      MISTRAL_API_KEY: 'ms-key',
      OPENROUTER_MODEL: 'openrouter/auto',
      MISTRAL_MODEL: 'mistral-small-latest',
    });
    expect(openRouter.provider).toBe('openrouter');
    expect(openRouter.baseUrl).toBe('https://openrouter.ai/api/v1');

    const mistral = resolveLlmSettings({
      LLM_PROVIDER: 'mistral',
      OPENROUTER_API_KEY: 'or-key',
      MISTRAL_API_KEY: 'ms-key',
      OPENROUTER_MODEL: 'openrouter/auto',
      MISTRAL_MODEL: 'mistral-small-latest',
    });
    expect(mistral.provider).toBe('mistral');
    expect(mistral.baseUrl).toBe('https://api.mistral.ai/v1');
    expect(mistral.model).toBe('mistral-small-latest');
  });

  it('prefers Railway PORT override and parses SERVE_STATIC_WEB', () => {
    const env = loadServerEnv({
      PORT: '8080',
      SERVER_PORT: '4000',
      SERVE_STATIC_WEB: 'true',
      STATIC_WEB_DIR: '/app/apps/web/dist',
    });
    expect(env.SERVER_PORT).toBe(8080);
    expect(env.SERVE_STATIC_WEB).toBe(true);
    expect(env.STATIC_WEB_DIR).toBe('/app/apps/web/dist');
  });

  it('enforces strong non-default JWT_SECRET in production', () => {
    expect(() =>
      loadServerEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'dev-only-jwt-secret-replace-in-production',
      })
    ).toThrow(/Production JWT_SECRET/);

    expect(() =>
      loadServerEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'short-secret-123',
      })
    ).toThrow(/Production JWT_SECRET/);

    const prod = loadServerEnv({
      NODE_ENV: 'production',
      JWT_SECRET: 'prod-unique-secret-key-with-at-least-32-chars',
    });
    expect(prod.NODE_ENV).toBe('production');
  });
});

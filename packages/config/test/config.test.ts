import { describe, expect, it } from 'vitest';
import { loadServerEnv, loadWorkerEnv } from '../src/index.js';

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
});

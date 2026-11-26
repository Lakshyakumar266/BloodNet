import { z } from 'zod';

const BooleanFlagSchema = z
  .enum(['true', 'false', '1', '0'])
  .default('false')
  .transform((val) => val === 'true' || val === '1');

export const CommonEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017'),
  MONGODB_DB_NAME: z.string().min(1).default('bloodnet'),
});

export const ServerEnvSchema = CommonEnvSchema.extend({
  SERVER_HOST: z.string().min(1).default('0.0.0.0'),
  SERVER_PORT: z.coerce.number().int().positive().max(65535).default(4000),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  JWT_SECRET: z
    .string()
    .min(16)
    .default('dev-only-jwt-secret-replace-in-production'),
  ML_SERVICE_URL: z.string().url().default('http://127.0.0.1:8000'),
  ML_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  SLM_PROVIDER: z.enum(['none', 'openai-compatible', 'gemini']).default('none'),
  SLM_API_BASE_URL: z.string().optional(),
  SLM_API_KEY: z.string().optional(),
  SLM_MODEL: z.string().optional(),
});

export const WorkerEnvSchema = CommonEnvSchema.extend({
  WORKER_ID: z.string().min(1).default('worker-local-1'),
  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().min(500).default(5000),
  WORKER_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(1000).default(10000),
  WORKER_ENABLE_CHANGE_STREAMS: BooleanFlagSchema,
  ML_SERVICE_URL: z.string().url().default('http://127.0.0.1:8000'),
  ML_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  SLM_PROVIDER: z.enum(['none', 'openai-compatible', 'gemini']).default('none'),
  SLM_API_BASE_URL: z.string().optional(),
  SLM_API_KEY: z.string().optional(),
  SLM_MODEL: z.string().optional(),
});

export type CommonEnv = z.infer<typeof CommonEnvSchema>;
export type ServerEnv = z.infer<typeof ServerEnvSchema>;
export type WorkerEnv = z.infer<typeof WorkerEnvSchema>;

export function loadServerEnv(env: Record<string, string | undefined> = process.env): ServerEnv {
  const parsed = ServerEnvSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid server environment configuration: ${parsed.error.message}`);
  }
  return parsed.data;
}

export function loadWorkerEnv(env: Record<string, string | undefined> = process.env): WorkerEnv {
  const parsed = WorkerEnvSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid worker environment configuration: ${parsed.error.message}`);
  }
  return parsed.data;
}

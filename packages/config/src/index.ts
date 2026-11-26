import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const BooleanFlagSchema = z
  .enum(['true', 'false', '1', '0'])
  .default('false')
  .transform((val) => val === 'true' || val === '1');

const OptionalNonEmptyString = z
  .string()
  .optional()
  .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined));

export const LlmProviderOptionSchema = z.enum([
  'none',
  'openrouter',
  'mistral',
  'openai-compatible',
  'gemini',
]);
export type LlmProviderOption = z.infer<typeof LlmProviderOptionSchema>;

export const CommonEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017'),
  MONGODB_DB_NAME: z.string().min(1).default('bloodnet'),
});

const LlmEnvFields = {
  LLM_PROVIDER: LlmProviderOptionSchema.optional(),
  OPENROUTER_API_KEY: OptionalNonEmptyString,
  OPENROUTER_MODEL: z.string().trim().min(1).default('openrouter/auto'),
  MISTRAL_API_KEY: OptionalNonEmptyString,
  MISTRAL_MODEL: z.string().trim().min(1).default('mistral-small-latest'),
  SLM_PROVIDER: LlmProviderOptionSchema.default('none'),
  SLM_API_BASE_URL: OptionalNonEmptyString,
  SLM_API_KEY: OptionalNonEmptyString,
  SLM_MODEL: OptionalNonEmptyString,
};

export const ServerEnvSchema = CommonEnvSchema.extend({
  SERVER_HOST: z.string().min(1).default('0.0.0.0'),
  SERVER_PORT: z.coerce.number().int().positive().max(65535).default(4000),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  SERVE_STATIC_WEB: BooleanFlagSchema,
  STATIC_WEB_DIR: OptionalNonEmptyString,
  JWT_SECRET: z
    .string()
    .min(8)
    .default('dev-only-jwt-secret-replace-in-production'),
  ML_SERVICE_URL: z.string().url().default('http://127.0.0.1:8000'),
  ML_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  ...LlmEnvFields,
}).superRefine((val, ctx) => {
  if (val.NODE_ENV === 'production') {
    if (val.JWT_SECRET === 'dev-only-jwt-secret-replace-in-production' || val.JWT_SECRET.length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message: 'Production JWT_SECRET must be a unique secret of at least 32 characters.',
      });
    }
  }
});

export const WorkerEnvSchema = CommonEnvSchema.extend({
  WORKER_ID: z.string().min(1).default('worker-local-1'),
  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().min(500).default(5000),
  WORKER_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(1000).default(10000),
  WORKER_ENABLE_CHANGE_STREAMS: BooleanFlagSchema,
  ML_SERVICE_URL: z.string().url().default('http://127.0.0.1:8000'),
  ML_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  ...LlmEnvFields,
});

export type CommonEnv = z.infer<typeof CommonEnvSchema>;
export type ServerEnv = z.infer<typeof ServerEnvSchema>;
export type WorkerEnv = z.infer<typeof WorkerEnvSchema>;

export interface ResolvedLlmSettings {
  provider: 'openrouter' | 'mistral' | 'openai-compatible' | 'none';
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

export function resolveLlmSettings(
  env: Partial<Pick<ServerEnv, keyof typeof LlmEnvFields>>
): ResolvedLlmSettings {
  const chosen =
    env.LLM_PROVIDER ??
    (env.SLM_PROVIDER && env.SLM_PROVIDER !== 'none'
      ? env.SLM_PROVIDER
      : env.OPENROUTER_API_KEY
        ? 'openrouter'
        : env.MISTRAL_API_KEY
          ? 'mistral'
          : 'none');

  if (chosen === 'openrouter' && env.OPENROUTER_API_KEY) {
    return {
      provider: 'openrouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: env.OPENROUTER_API_KEY,
      model: env.OPENROUTER_MODEL ?? 'openrouter/auto',
    };
  }

  if (chosen === 'mistral' && env.MISTRAL_API_KEY) {
    return {
      provider: 'mistral',
      baseUrl: 'https://api.mistral.ai/v1',
      apiKey: env.MISTRAL_API_KEY,
      model: env.MISTRAL_MODEL ?? 'mistral-small-latest',
    };
  }

  if (chosen === 'openai-compatible' && env.SLM_API_KEY && env.SLM_API_BASE_URL) {
    return {
      provider: 'openai-compatible',
      baseUrl: env.SLM_API_BASE_URL,
      apiKey: env.SLM_API_KEY,
      model: env.SLM_MODEL ?? 'gpt-4o-mini',
    };
  }

  return { provider: 'none' };
}

let envFileLoaded = false;

/**
 * Loads the nearest root .env file into process.env once (without overriding existing vars).
 */
export function loadWorkspaceEnvFile(startDir: string = process.cwd()): void {
  if (envFileLoaded || process.env.NODE_ENV === 'test') {
    return;
  }

  let dir = path.resolve(startDir);
  for (let depth = 0; depth < 4; depth += 1) {
    const candidate = path.join(dir, '.env');
    if (existsSync(candidate)) {
      if (typeof process.loadEnvFile === 'function') {
        process.loadEnvFile(candidate);
      }
      envFileLoaded = true;
      return;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
}

export function loadServerEnv(env?: Record<string, string | undefined>): ServerEnv {
  if (!env) {
    loadWorkspaceEnvFile();
  }
  const baseEnv = env ?? process.env;
  const parsed = ServerEnvSchema.safeParse({
    ...baseEnv,
    SERVER_PORT: baseEnv.PORT ?? baseEnv.SERVER_PORT,
  });
  if (!parsed.success) {
    throw new Error(`Invalid server environment configuration: ${parsed.error.message}`);
  }
  return parsed.data;
}

export function loadWorkerEnv(env?: Record<string, string | undefined>): WorkerEnv {
  if (!env) {
    loadWorkspaceEnvFile();
  }
  const parsed = WorkerEnvSchema.safeParse(env ?? process.env);
  if (!parsed.success) {
    throw new Error(`Invalid worker environment configuration: ${parsed.error.message}`);
  }
  return parsed.data;
}

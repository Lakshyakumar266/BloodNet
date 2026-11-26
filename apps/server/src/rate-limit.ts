import type { FastifyReply, FastifyRequest } from 'fastify';

export interface RateLimitOptions {
  keyPrefix: string;
  windowMs: number;
  maxRequests: number;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

/**
 * Creates a lightweight sliding-window per-client rate limiter preHandler.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, BucketEntry>();

  function pruneExpired(now: number): void {
    if (buckets.size < 2000) return;
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }

  return async (request: FastifyRequest, reply: FastifyReply) => {
    const now = Date.now();
    pruneExpired(now);

    const clientIp = request.ip || 'unknown';
    const key = `${options.keyPrefix}:${clientIp}`;
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      const resetAt = now + options.windowMs;
      buckets.set(key, { count: 1, resetAt });
      reply.header('X-RateLimit-Limit', String(options.maxRequests));
      reply.header('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - 1)));
      reply.header('X-RateLimit-Reset', String(Math.ceil(resetAt / 1000)));
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, options.maxRequests - existing.count);
    reply.header('X-RateLimit-Limit', String(options.maxRequests));
    reply.header('X-RateLimit-Remaining', String(remaining));
    reply.header('X-RateLimit-Reset', String(Math.ceil(existing.resetAt / 1000)));

    if (existing.count > options.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      reply.header('Retry-After', String(retryAfterSeconds));
      return reply.code(429).send({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: `Too many requests. Try again in ${retryAfterSeconds}s.`,
        },
      });
    }
  };
}

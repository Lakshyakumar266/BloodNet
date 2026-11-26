export {
  evaluateShortageRisk,
  type ShortageRiskEvaluation,
  type ShortageRiskInput,
} from '@bloodnet/database';

/**
 * Computes exponential retry backoff in milliseconds, capped at maxDelayMs.
 */
export function computeRetryBackoffMs(
  attempt: number,
  baseDelayMs = 1000,
  maxDelayMs = 60_000
): number {
  const safeAttempt = Math.max(1, attempt);
  const exponential = baseDelayMs * 2 ** (safeAttempt - 1);
  return Math.min(exponential, maxDelayMs);
}

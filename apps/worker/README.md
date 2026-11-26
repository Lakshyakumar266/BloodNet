# `@bloodnet/worker` — Background Intelligence Worker

Independent Node.js worker process that reads persisted MongoDB `events` and `jobs`, evaluates deterministic shortage risks, and delegates natural-language risk explanations to `@bloodnet/llm` (`../../packages/llm/`).

## Design Principles

- Operates independently of `../server` availability.
- Uses exponential retry backoff (`computeRetryBackoffMs`).
- Falls back cleanly to deterministic summaries when external LLM providers are disabled or unreachable.

## Commands

- `pnpm --filter @bloodnet/worker dev`
- `pnpm --filter @bloodnet/worker build`
- `pnpm --filter @bloodnet/worker test`

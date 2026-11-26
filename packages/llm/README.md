# `@bloodnet/llm` — External LLM Explanation Layer

Provider-independent external AI integration package shared by `../../apps/server` and `../../apps/worker`.

## Provider Selection (`./.env`)

Set `LLM_PROVIDER` in the repository root `./.env`:
- `LLM_PROVIDER=openrouter` — Uses `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` (default `openrouter/auto`) against OpenRouter Chat Completions.
- `LLM_PROVIDER=mistral` — Uses `MISTRAL_API_KEY` and `MISTRAL_MODEL` (default `mistral-small-latest`) against Mistral AI.
- `LLM_PROVIDER=none` — Uses deterministic operational summaries only.

## Boundaries

- Formats multi-turn operational answers in Markdown grounded in verified inventory and forecast snapshots.
- Never calculates numerical demand forecasts (handled by `../../apps/ml`).
- Never determines clinical blood compatibility (handled deterministically by `../types`).
- Never mutates inventory or authorizes transfers/transfusions; falls back cleanly on upstream outage.

# Dual External LLM Integration & User-Centric UI Redesign

**Date:** 2026-11-26  
**Status:** Verified

---

## 1. Context & Problem Statement

BloodNet needed:
1. A clean `./.env` toggle to select between **OpenRouter** (`OPENROUTER_API_KEY`) and **Mistral AI** (`MISTRAL_API_KEY`), with automatic non-blocking deterministic fallback when external providers fail.
2. Completion of remaining items in `./docs/plans/implementation-plan.md` (worker heartbeats & job queue tracking, batch consumption import, single-unit detail, request cancellation, and audit-logged logout).
3. A user-centric hospital coordinator UI built with Tailwind CSS v4 and shadcn-style primitives (`./packages/ui`), removing developer-oriented `(Simulated)` labels and rendering multi-turn AI responses as styled Markdown (`react-markdown` + `remark-gfm` + `@tailwindcss/typography`).

---

## 2. Chosen Solution & Implementation Details

- **Environment & Provider Switching (`./packages/config/src/index.ts`, `./packages/llm/src/index.ts`):**
  - Added `LLM_PROVIDER=openrouter|mistral|openai-compatible|none`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` (default `openrouter/auto`), `MISTRAL_API_KEY`, and `MISTRAL_MODEL` (default `mistral-small-latest`).
  - `resolveLlmSettings` selects OpenRouter (`https://openrouter.ai/api/v1`) or Mistral (`https://api.mistral.ai/v1`) cleanly while falling back to `DETERMINISTIC_FALLBACK` on timeout or HTTP error.
- **Worker Heartbeats & API Gaps (`./apps/worker/src/index.ts`, `./apps/server/src/routes/`):**
  - Worker persists heartbeats (`WORKER_HEARTBEAT`) and processes queued jobs (`SCAN_EXPIRING_UNITS`, `RECONCILE_EVENTS`) with exponential retry and dead-letter `FAILED` state.
  - Added `GET /api/v1/system/worker-health`, `POST /api/v1/auth/logout`, `GET /api/v1/inventory/units/:id`, `POST /api/v1/consumption/import`, and `PATCH /api/v1/requests/:id/cancel`.
- **User-Centric UI & Markdown Chat (`./apps/web/src/components/AiAssistantChat.tsx`, `./packages/ui/src/index.tsx`):**
  - Redesigned navigation, copy, tables, and forms around clinical coordinator workflows (`Overview`, `Blood Stock`, `Blood Requests`, `Transfers`, `Demand Forecast`, `Alerts`, `Hospital Map`, `Usage History`, `Reports & AI`, `Hospitals & Banks`, `Team`, `Settings`).
  - Added a multi-turn AI chat panel and floating quick drawer rendering Markdown headings, lists, bold callouts, and GFM tables via `react-markdown` and `remark-gfm`.

---

## 3. Verification & Observed Results

- `pnpm check` (`build`, `typecheck`, `lint`, `test` across all 11 workspace packages): passed.
- Python ML checks (`pytest` and `ruff check`): 3/3 tests passed, lint clean.
- Live E2E check against MongoDB Atlas & OpenRouter:
  - `GET /health`: `200`, `mongodb: "connected"`.
  - `GET /api/v1/system/worker-health`: `status: "online"`, `workerId: "worker-local-1"`.
  - `POST /api/v1/assistant/explain`: `source: "OPENROUTER"`, returning formatted Markdown tables grounded in live Atlas data.

# BloodNet User-Centric Redesign, Dual-LLM & Plan Completion

> **For agentic workers:** Implementing remaining items from `./docs/plans/implementation-plan.md`, dual external LLM provider support (OpenRouter + Mistral), and a user-centric Tailwind/shadcn UI redesign with styled Markdown AI chat.

**Goal:** Deliver a production-looking, hospital-coordinator-friendly BloodNet interface with real OpenRouter/Mistral Markdown AI chat, complete worker job/heartbeat tracking, and zero simulated/dummy product labels.

**Architecture:** Keep `./apps/server` (Fastify API + RBAC + WebSocket), `./apps/worker` (persistent MongoDB events/jobs + heartbeat + expiry reconciliation), `./apps/ml` (Python numerical forecasting), `./packages/llm` (OpenRouter & Mistral provider abstraction with deterministic fallback), and `./apps/web` (React 19 + Tailwind v4 + shadcn-style `@bloodnet/ui` + Leaflet + Recharts + `react-markdown`).

## Remaining Items Audited from `./docs/plans/implementation-plan.md`

1. **Worker Jobs & Heartbeat (Phases 1.4 & 8.2):** Persist worker heartbeats and job queue execution (`jobs` collection) with max-attempt dead-letter handling (`FAILED`) and expose `GET /api/v1/system/worker-health` in `./apps/server`.
2. **Consumption Bulk Import (Phase 5.1):** Add `POST /api/v1/consumption/import` for structured historical batch imports with validation and duplicate suppression.
3. **Request Cancellation & Unit Detail (Phases 4.1 & 10.1):** Add `GET /api/v1/inventory/units/:id` and `PATCH /api/v1/requests/:id/cancel` with state-machine validation.
4. **Dual External LLM Provider (Phase 12):** Support `LLM_PROVIDER=openrouter|mistral|none` (with backward-compatible `SLM_PROVIDER`) using `OPENROUTER_API_KEY` and `MISTRAL_API_KEY` in `./.env`, structured Markdown responses, and non-blocking deterministic fallback.
5. **User-Centric UI & Markdown AI Chat (Phase 11 & 12):**
   - Redesign `./packages/ui` and `./apps/web` following `./.agents/skills/frontend-design/SKILL.md` (clean clinical palette, plain hospital coordinator copy, zero `(Simulated)` or developer-facing labels).
   - Add a dedicated multi-turn AI Assistant chat drawer/panel rendering styled Markdown (`react-markdown` + `remark-gfm` + `@tailwindcss/typography`).
6. **Constraints Preserved:** Official `mongodb` driver against Atlas (no `mongodb-memory-server`), dedicated `./packages/llm/` package, no Docker/Redis/Kafka.

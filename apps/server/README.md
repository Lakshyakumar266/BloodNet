# `@bloodnet/server` — Management API

Fastify v5 + Zod v4 + OpenAPI + WebSocket Management API for BloodNet.

## Implemented Endpoints

- `GET /health` — Service and MongoDB Atlas connectivity check
- `GET /docs` and `GET /docs/json` — Generated OpenAPI 3 documentation
- `GET /ws` — Real-time WebSocket operational broadcast channel
- `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, & `GET /api/v1/auth/me` — Salted `scrypt` authentication, audit-logged logout, & JWT session
- `GET/POST/PATCH /api/v1/organizations` — Hospital & blood bank directory and active-state control
- `GET/POST/PATCH /api/v1/users` — Role-based user management (`NETWORK_ADMIN`, `ORGANIZATION_ADMIN`)
- `GET/POST /api/v1/inventory/units`, `GET /api/v1/inventory/units/:id`, `PATCH /api/v1/inventory/units/:id/status`, `GET /api/v1/inventory/movements` — Unit-level inventory tracking with validated state transitions and movement audit trail
- `GET/POST /api/v1/consumption`, `POST /api/v1/consumption/import`, & `POST /api/v1/consumption/simulate-spike` — Consumption history, batch import, & demand surge testing
- `GET/POST /api/v1/requests`, `PATCH /api/v1/requests/:id/cancel`, `POST /api/v1/requests/:id/match`, `GET /api/v1/recommendations`, `POST /api/v1/recommendations/:id/decision`, `PATCH /api/v1/recommendations/:id/status` — Component-specific matching and human-approved transfer coordination
- `GET/POST /api/v1/predictions`, `GET /api/v1/shortage-risks`, `GET/PATCH /api/v1/alerts`, `GET /api/v1/dashboard/summary`, `GET /api/v1/system/worker-health`, `GET /api/v1/audit-logs`, `POST /api/v1/assistant/explain` — Forecasting, shortage risks, worker heartbeat, deduplicated alerts, audit logs, and Markdown `@bloodnet/llm` assistant

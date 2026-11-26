# BloodNet System Architecture

**Last Updated:** 2026-11-26  
**Status:** Architecture Specification (reflects `./docs/plans/bootstrap.md` and `./GUIDLINES.md`)

---

## 1. Architectural Overview

BloodNet is structured as a TypeScript + Python monorepo with four independently runnable applications and seven shared internal packages:

```text
apps/
├── web/       -> React + Vite + Tailwind v4 operational UI
├── server/    -> Fastify v5 Management API + OpenAPI docs
├── worker/    -> Independent Node.js background processor (events, jobs, reconciliation)
└── ml/        -> Python 3.12 numerical forecasting service

packages/
├── types/     -> Domain entities, enums, compatibility tables
├── config/    -> Zod-validated environment configuration
├── validators/-> Runtime Zod schemas for API & domain boundaries
├── contracts/ -> Shared API, event, job, and ML service contracts
├── database/  -> Official MongoDB driver wrapper, indexes, repositories
├── llm/       -> Provider-independent external LLM/SLM explanation client
├── api-client/-> Typed HTTP client for apps/web
└── ui/        -> Shared UI primitives and utilities
```

---

## 2. Boundary Rules

1. **Frontend -> API Client -> Management API:** `apps/web` only communicates with `apps/server` via `./packages/api-client`.
2. **Management API (`apps/server`):** Owns authentication, RBAC, organization isolation, blood unit mutations, movement/audit logging, and persistent event/job creation. Does not embed long-running intelligence loops.
3. **Background Worker (`apps/worker`):** Reads directly from MongoDB (`events`, `jobs`, inventory/consumption collections) and orchestrates forecasting calls to `apps/ml`, shortage risk assessment, expiry checks, and alert generation. Continues operating if `apps/server` or `apps/web` is down.
4. **Forecasting Engine (`apps/ml`):** Pure numerical time-series forecasting and backtesting (MAE, RMSE, WAPE, bias). Operates independently of any external SLM API.
5. **External SLM Provider (Future/Optional Layer):** Used strictly for natural-language explanations of deterministic forecasts and risks; never computes authoritative forecasts, never determines clinical compatibility, and never mutates inventory.

---

## 3. Core MongoDB Collections

Per `./docs/plans/bootstrap.md` Section 6.1:
- `organizations`
- `users`
- `bloodUnits`
- `inventoryMovements`
- `consumptionRecords`
- `bloodRequests`
- `predictions`
- `shortageRisks`
- `alerts`
- `recommendations`
- `events`
- `jobs`
- `auditLogs`

# BloodNet — Predictive Emergency Blood Shortage Network

> **Built for Hack2skill PromptWars × Basecamp**  
> BloodNet transforms hospital and blood bank supply coordination from reactive manual phone calls into a real-time predictive, FEFO-aware inter-facility network backed by statistical time-series forecasting and tool-calling AI.

> **Clinical Safety Boundary:** BloodNet provides operational inventory visibility, demand forecasting, and cross-organization matching recommendations. Mandatory laboratory infectious-disease screening, serologic crossmatching, and transfusion authorization remain strictly with each participating hospital laboratory and clinical team.

---

## Problem Statement & Solution Alignment

### The Problem
Across regional hospital networks in India, blood banks operate in isolated silos:
1. **Fragmented Inventory Visibility:** One hospital faces a critical `O-` or platelet deficit while a nearby regional centre holds surplus units nearing expiry.
2. **Reactive Triage:** Demand surges are noticed only after cold-room shelves drop to zero, leaving hours wasted calling nearby banks manually.
3. **Expiry Wastage:** Short-shelf-life components (especially platelets at 5 days and RBCs at 35–42 days under NBTC cold-chain rules) expire before surplus can be redistributed.

### How BloodNet Solves It
- **Real-Time Supply & Expiry Intelligence:** Tracks unit-level inventory across 18 Indian blood banks and hospitals, computing live `24H`, `72H`, and `7D` shortage risks with automated expiry sweeps.
- **Python Statistical Demand Forecasting (`apps/ml`):** Runs Holt-Winters exponential smoothing and trend decomposition over hospital consumption history (via `FastAPI` + `statsmodels` + `scikit-learn`) to surface upcoming deficits 72 hours ahead.
- **Compatibility + FEFO Donor Matching (`apps/server`):** Evaluates ABO/Rh compatibility separately by component (`RBC`, `PLASMA`, `PLATELETS`, `WHOLE_BLOOD`), ranks donor banks by distance and earliest-safe-expiry (**FEFO**), and reserves units atomically upon coordinator approval.
- **Agentic Tool-Calling Copilot (`BloodNet AI`):** Grounded directly in live hospital collections via 14 RBAC-scoped read/write tools (`OpenRouter` / `Mistral`), enabling coordinators to query stock, raise emergency requests, approve transfers, log usage, or inspect NBTC cold-chain standards without bloated system prompts.
- **Live Push Alerts & Sound Ping:** Real-time WebSocket (`GET /ws`) updates trigger visual badges and non-intrusive Web Audio alert pings on `CRITICAL` and `HIGH` shortages.

---

## System Architecture

```mermaid
flowchart LR
  Web["React + Vite SPA (apps/web)"] -->|HTTPS REST & WS /ws| Server["Fastify v5 API (apps/server)"]
  Server -->|Read/Write & Aggregations| Mongo[("MongoDB Atlas")]
  Server -->|Forecast HTTP| ML["Python FastAPI + statsmodels (apps/ml)"]
  Server -->|Tool-Calling API| LLM["OpenRouter / Mistral (packages/llm)"]
  Worker["Background Worker (apps/worker)"] -->|Batch Expiry & Event Outbox| Mongo
  Worker -->|Scheduled Forecasts| ML
```

### Monorepo Structure

```text
.
├── apps/
│   ├── web/        # React 19 + Vite 8 + Tailwind CSS v4 operational UI (code-split workspaces)
│   ├── server/     # Fastify v5 API, OpenAPI (/docs), WebSocket (/ws), static SPA serving
│   ├── worker/     # Autonomous expiry sweeps (batch Mongo updates), outbox processor & heartbeats
│   └── ml/         # Python 3.12 FastAPI + statsmodels/scikit-learn forecasting engine
├── packages/
│   ├── types/      # Domain entities, state machines, ABO/Rh compatibility & NBTC standards
│   ├── config/     # Zod-validated environment schema (NODE_ENV production JWT enforcement)
│   ├── validators/ # Runtime Zod payload validation schemas
│   ├── contracts/  # Shared DTOs & API response schemas
│   ├── database/   # MongoDB driver client, index management & forecast/risk persistence
│   ├── llm/        # Provider-independent OpenRouter / Mistral tool-calling client
│   ├── api-client/ # Typed HTTP + error handling client for apps/web
│   └── ui/         # Accessible React UI primitives
├── scripts/
│   ├── railway/    # Unified container startup runner (./scripts/railway/start-all.mjs)
│   ├── seed/       # 18 Indian facilities, units, consumption & ML forecast seeder
│   └── development/# Local verification runner
├── Dockerfile      # Unified Node 22 + Python 3 production image
└── railway.toml    # Railway Dockerfile build & healthcheck configuration
```

---

## Engineering Standards (Security, Performance, Accessibility, Quality)

- **Security Hardening:**
  - `scrypt` per-user salted password hashing with `timingSafeEqual` verification (`./apps/server/src/auth.ts`) and RBAC enforcement (`NETWORK_ADMIN`, `ORGANIZATION_ADMIN`, `MEDICAL_COORDINATOR`, `INVENTORY_OPERATOR`).
  - Strict production `JWT_SECRET` enforcement (`>= 32` chars, rejecting dev defaults in `./packages/config/src/index.ts`).
  - Security headers hook (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `HSTS` in production) and sliding-window rate limiters on login and AI assistant endpoints (`./apps/server/src/rate-limit.ts`).
  - Database projections (`{ passwordHash: 0 }`) prevent credential hashes from entering query payloads; zero hardcoded demo passwords in client source.
- **Runtime & Database Efficiency:**
  - Route-level `React.lazy()` + `<Suspense>` splitting and Rollup/Rolldown vendor chunks (`./apps/web/vite.config.ts`).
  - Indexed MongoDB `countDocuments`, `$group` aggregations, field projections, and `updateMany` / `insertMany` batch expiry sweeps in `./apps/worker/src/index.ts` and `./apps/server/src/routes/intelligence.ts`.
- **Accessibility (WCAG 2.1 AA):**
  - Skip-to-main-content link, `<nav>`, `<main>`, `<header>`, and `aria-current="page"` navigation landmarks (`./apps/web/src/App.tsx`).
  - Semantic `<button>` KPI cards, keyboard-navigable SVG map markers (`tabIndex={0}` + `Enter`/`Space` handling in `./apps/web/src/components/NetworkMapView.tsx`), explicit `<label htmlFor>` bindings, `scope="col"` table headers, and `aria-live="polite"` status/log regions.

---

## Quick Start (Local Development)

1. **Configure environment:**
   Copy `./.env.example` to `./.env` and set `MONGODB_URI`, a strong `JWT_SECRET`, and either `OPENROUTER_API_KEY` or `MISTRAL_API_KEY`.

2. **Install Node & Python dependencies:**
   ```bash
   pnpm install
   python -m venv apps/ml/.venv
   apps/ml/.venv/Scripts/python.exe -m pip install -r apps/ml/requirements.txt
   ```

3. **Seed sample Indian hospital network data:**
   ```bash
   pnpm seed
   ```

4. **Run verification checks (build, typecheck, lint, TypeScript & Python tests):**
   ```bash
   pnpm check
   apps/ml/.venv/Scripts/python.exe -m pytest apps/ml/tests
   apps/ml/.venv/Scripts/python.exe -m ruff check apps/ml/src apps/ml/tests
   ```

5. **Start services locally (or unified production runner):**
   ```bash
   # Individual dev processes:
   pnpm --filter @bloodnet/server dev
   pnpm --filter @bloodnet/worker dev
   pnpm --filter @bloodnet/web dev
   apps/ml/.venv/Scripts/python.exe -m uvicorn bloodnet_ml.app:app --app-dir apps/ml/src --host 127.0.0.1 --port 8000

   # Or unified production bundle (after pnpm build):
   pnpm start:all
   ```

---

## One-Click Railway Deployment

This repository includes `./Dockerfile`, `./railway.toml`, and `./scripts/railway/start-all.mjs` to deploy the frontend, Fastify API + WebSockets, background worker, and Python ML service under a single Railway URL:

1. Create a Railway project from the GitHub repository.
2. Set `MONGODB_URI`, `MONGODB_DB_NAME`, `JWT_SECRET`, `LLM_PROVIDER`, `OPENROUTER_API_KEY` / `MISTRAL_API_KEY`, and `CORS_ORIGIN` (`https://<your-domain>.up.railway.app`).
3. Railway automatically builds with `./Dockerfile`, checks `/health`, and starts all services via `node scripts/railway/start-all.mjs`.

---

## Key Documentation
- Architecture Overview: `./docs/architecture/system-architecture.md`
- Blood Compatibility & NBTC Standards: `./docs/context/blood-compatibility-rules.md`
- India Network Seed Context: `./docs/context/india-blood-network-data.md`
- PromptWars Design & Implementation Specs: `./spec/`

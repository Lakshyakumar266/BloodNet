# Stack & Monorepo Technical Decisions

**Last Updated:** 2026-11-26  
**Status:** Researched Baseline for Bootstrap

---

## 1. Monorepo & Tooling (`pnpm` + `Turborepo` + `TypeScript`)

- **Package Manager:** `pnpm` (`>=10`, tested on `12.23.0`) with `./pnpm-workspace.yaml` covering `apps/*` and `packages/*`.
- **Dependency Alignment:** Use `pnpm-workspace.yaml` `catalog:` for shared dependency versions (TypeScript, Zod, Vitest, ESLint, React, etc.) so internal packages stay synchronized.
- **Task Orchestration:** Turborepo v2 schema using `"tasks"` in `./turbo.json` (`build`, `typecheck`, `lint`, `test`, `dev`, `clean`), with `"dependsOn": ["^build"]` and explicit `inputs`/`outputs`.
- **TypeScript Configuration:** Strict mode enabled in `./tsconfig.base.json` (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: false` or explicit optional handling, `isolatedModules: true`). Internal TypeScript packages compile to `./dist` or export cleanly via `package.json` `exports` with `NodeNext`/`bundler` compatibility.
- **Python Isolation:** `./apps/ml/` uses a local Python virtual environment (`./apps/ml/.venv`) and `pyproject.toml` / `requirements.txt`, completely isolated from `pnpm` workspace resolution per `./GUIDLINES.md`.

---

## 2. Backend (`apps/server` + `apps/worker` + `packages/database`)

- **Framework:** Fastify v5 (`^5.x`) with `fastify-type-provider-zod`, `@fastify/swagger`, `@fastify/swagger-ui`, and `@fastify/cors`.
- **Validation & Contracts:** Zod v4 (`zod/v4` or standard `zod` v4) shared from `./packages/validators` and `./packages/contracts`.
  - Note from Fastify 5 + `fastify-type-provider-zod` research: register `@fastify/swagger` with `createJsonSchemaTransform()`, and call `setValidatorCompiler` + `setSerializerCompiler` on the Fastify instance.
  - Note on Fastify 5: `req.params` has a null prototype; use `Object.hasOwn(...)` rather than `.hasOwnProperty()`.
- **Database:** Official MongoDB Node.js driver (`mongodb` v7.x) directly without Mongoose, matching `./GUIDLINES.md` Section 2.3, connecting to MongoDB Atlas (or local MongoDB) via `MONGODB_URI` in `./.env`.
- **Database Testing:** Vitest unit/index-registration tests with driver abstractions (no `mongodb-memory-server`).
- **Background Worker:** Independent Node.js process (`./apps/worker`) reading persisted `events` and `jobs` collections in MongoDB, supporting retry with exponential backoff, idempotency keys, heartbeat tracking, and scheduled reconciliation fallback (for deployments without replica-set Change Streams).

---

## 3. Frontend (`apps/web` + `packages/ui` + `packages/api-client`)

- **Build & UI:** Vite + React 19 + TypeScript + Tailwind CSS v4 (`@tailwindcss/vite`, CSS-first `@import "tailwindcss";`) + shadcn/ui conventions (`clsx`, `tailwind-merge`, `class-variance-authority`, `lucide-react`).
- **Maps:** `leaflet` + `react-leaflet` v5.x (native React 19 peer dependency support).
- **Charts:** `recharts` with pnpm `overrides` pinning `react-is` to match React 19 (`$react-is`) to prevent React 19 blank chart / peer mismatch bugs.
- **API Communication:** Typed client in `./packages/api-client` consuming shared contracts from `./packages/contracts` and `./packages/types`.

---

## 4. Forecasting Engine (`apps/ml`)

- **Runtime:** Python 3.12 (`.venv` isolated from pnpm).
- **Numerical Stack:** `pandas`, `numpy`, `statsmodels`, `scikit-learn` (and optional `xgboost`), `fastapi` + `uvicorn` + `pydantic` for clean HTTP/CLI service boundary, `pytest` and `ruff` for verification.
- **Baseline Method:** Moving Averages & Holt-Winters Exponential Smoothing (`statsmodels.tsa.holtwinters.ExponentialSmoothing`) with weekly seasonality (`seasonal_periods=7` for daily series) and time-based holdout validation.
- **Metrics:** MAE, RMSE, **WAPE** (preferred over MAPE because sparse/rare blood groups such as `AB-` or `O-` often have zero-demand days), and forecast bias.

# Monorepo Bootstrap & Verification Findings

**Date:** 2026-11-26  
**Status:** Verified

---

## 1. Context & Problem Statement

BloodNet requires a multi-application TypeScript monorepo (`pnpm` + `Turborepo`) paired with an isolated Python forecasting service (`./apps/ml`), strict Zod contracts, official `mongodb` driver persistence, and an independent external LLM/SLM explanation layer (`./packages/llm`).

---

## 2. Research & Issues Encountered During Bootstrap

1. **pnpm v12 Build Script Approval (`ERR_PNPM_IGNORED_BUILDS`):**
   - Legacy `onlyBuiltDependencies` is replaced by `allowBuilds` in `./pnpm-workspace.yaml` (e.g., `esbuild: true`).
2. **`typescript-eslint` vs. TypeScript 7.0:**
   - `typescript-eslint@8.74.0` currently supports TypeScript `< 6.1.0`. Pinning `typescript: ^5.9.3` in the `./pnpm-workspace.yaml` catalog avoids peer conflicts while keeping strict type-checking.
3. **`fastify-type-provider-zod` v7 + Zod v4 + `@fastify/swagger`:**
   - Use `jsonSchemaTransform` directly (or pass an options object to `createJsonSchemaTransform({...})`), and pair `setValidatorCompiler(validatorCompiler)` with `setSerializerCompiler(serializerCompiler)` in `./apps/server/src/app.ts`.
4. **Vite 8 ESM Config & TypeScript `ImportMeta.env`:**
   - `vite` must be declared directly in `./apps/web/package.json` `devDependencies` under pnpm strict linking so `.vite-temp` resolves `vite`.
   - `./apps/web/src/vite-env.d.ts` is required for `import.meta.env` typing under strict `tsc --noEmit`, and `import.meta.dirname` replaces `__dirname` in `./apps/web/vite.config.ts`.
5. **Python Ruff Lint Rules:**
   - Replacing blind `except Exception:` with explicit `(ValueError, RuntimeError, np.linalg.LinAlgError)` and using `datetime.UTC` resolved all `ruff check` errors in `./apps/ml`.
6. **MongoDB Atlas SRV DNS & `.env` Loading on Windows:**
   - `@bloodnet/config` automatically loads the nearest root `./.env` using Node's native `process.loadEnvFile` when `NODE_ENV !== 'test'`, allowing `./apps/server` and `./apps/worker` to connect directly to MongoDB Atlas via `MONGODB_URI` without extra dependencies.
   - On Windows, Node's c-ares resolver may report only loopback DNS servers (`127.0.0.1`), causing `querySrv ECONNREFUSED` on `mongodb+srv://` URIs. `connectDatabase` in `./packages/database/src/index.ts` falls back to `8.8.8.8` / `1.1.1.1` only when `uri.startsWith('mongodb+srv://')` and Node's configured DNS servers are strictly loopback.

---

## 3. Verification Summary

- JS/TS workspace (`pnpm check`: `build`, `typecheck`, `lint`, `test`) runs across all 11 workspace packages/apps.
- Python ML service (`pytest` and `ruff check`) runs cleanly inside isolated `./apps/ml/.venv`.

---

## 4. Known Limitations (Bootstrap Phase)

- Login password verification (`POST /api/v1/auth/login`), transfer recommendation matching endpoints, and interactive Leaflet map views are planned for subsequent phases in `./docs/plans/bootstrap.md` (Phases 2–5).
- Live Atlas connectivity depends on network access and IP allowlist configuration for the `MONGODB_URI` set in `./.env`.

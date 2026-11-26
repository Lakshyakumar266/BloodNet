# shadcn/ui Revamp, Clinical Theme & BloodNet Branding

**Date:** 2026-11-26  
**Status:** Implemented & Checked (`pnpm check` passed; desktop browser verified Steps 1–5; mobile drawer fix applied post-check and typechecked/tested)

---

## 1. Context & Problem Statement

After the initial user-centric copy pass, `./apps/web` still relied on 12 separate sidebar tabs, a pale uniform slate shell, inline creation forms above every data table, and unbranded initial typography. Users requested:
- Genuine shadcn/ui primitives (`Dialog`, `Tabs`, `Button`, `Card`, `Badge`, `Input`, `Select`) and Tailwind CSS v4 design tokens.
- A clearer clinical visual theme and responsive layout across desktop and mobile viewports.
- A custom nanobanana-generated logo (`./apps/web/public/bloodnet-logo.jpg`) paired with the **Bungee** display font for the **BloodNet** wordmark.

---

## 2. Chosen Solution & Architecture

- **Branding & Clinical Theme (`./apps/web/index.html`, `./apps/web/src/index.css`, `./apps/web/components.json`):**
  - Generated custom medical-network blood drop logo (`./apps/web/public/bloodnet-logo.jpg`) and styled the **BloodNet** title using Google Fonts **Bungee** (`.font-brand`) paired with **Plus Jakarta Sans** UI typography and **JetBrains Mono** code/table alignment.
  - Defined shadcn CSS tokens around a warm clinical ivory canvas (`#FAF9F6`), deep slate navigation rail (`#0F172A`), and emergency crimson primary accent (`#BE123C`).
  - Added `@radix-ui/react-dialog`, `@radix-ui/react-tabs`, `class-variance-authority`, `clsx`, and `tailwind-merge` primitives under `./apps/web/src/components/ui/`.
- **7 Streamlined Coordinator Workspaces (`./apps/web/src/navigation.ts`, `./apps/web/src/App.tsx`, `./apps/web/src/components/OperationsViews.tsx`, `./apps/web/src/components/IntelligenceViews.tsx`):**
  - Consolidated 12 crowded links into 7 focused views: **Overview**, **Stock & Usage** (Tabs: Blood Units / Daily Usage / Custody Trail + Add Unit & Log Usage Dialogs + mobile stacked unit cards), **Requests & Transfers** (3-step coordination guide + Raise Request Dialog + Approve/Dispatch transfer queue), **Map & Forecasts** (Tabs: India Hospital Map / Demand Forecasts / Supply & Cold-Chain), **Alerts**, **BloodNet AI** (styled Markdown & GFM tables), and **Hospitals & Team** (Tabs: Hospitals & Banks / Team / Account & System Health + Invite/Register Dialogs).
  - Replaced heavy modal backdrop for the mobile navigation drawer with an accessible slide-over menu (`lg:hidden`) and added top-scroll reset on tab switches.
- **Browser `fetch` Binding Fix (`./packages/api-client/src/index.ts`):**
  - Wrapped default `fetch` via `((input, init) => globalThis.fetch(input, init))` so browser `window.fetch` never throws `Illegal invocation`.

---

## 3. Verification & Observed Results

- `pnpm check` (`build`, `typecheck`, `lint`, `test` across all 11 packages, including updated `./apps/web/test/web.test.ts` assertions for the 7 workspaces): exited `0`.
- Live browser check (`1440×900`) verified on `http://localhost:5173/` against `http://localhost:4000`:
  - Sign In rendered the custom `/bloodnet-logo.jpg`, **Bungee** title, healthy green status indicator (`GET /health` `200`), zero `(Simulated)` strings, and working one-click login (`POST /api/v1/auth/login` `200`).
  - Desktop verified **Overview**, **Stock & Usage** (3 tabs + Add Blood Unit dialog), **Requests & Transfers** (Raise Request dialog), **Map & Forecasts** (Leaflet India map + forecasts table), and **BloodNet AI** (OpenRouter Markdown table response).
  - Subsequent Overview chart/greeting polish (`Actual` stops cleanly on current day; `Dr. Kavita` greeting), view-switch scroll reset, and lightweight mobile navigation drawer were applied and verified via `pnpm check`; a follow-up mobile drawer click verification timed out in the shared AUIT webview runtime (`agent-tab-ca91b617` stuck on `about:blank`).

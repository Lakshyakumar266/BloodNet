# Bio-Earthy Clinical Theme & Real Per-Day ML Forecasts

**Date:** 2026-11-26  
**Status:** Verified via `pnpm check`, Python `pytest`/`ruff`, and live Atlas E2E

---

## 1. Visual Identity ("Bio-Earthy Clinical")

Replaced blue-white UI styling with a daylight, eye-fatigue-reducing **Bio-Earthy Clinical** palette derived from healthcare dashboard UX research:
- **Canvas (`--background`):** Warm Alabaster Stone (`#F6F5F0`)
- **Surfaces (`--card`, `--sidebar`):** Crisp White (`#FFFFFF`) & Soft Sage-Stone (`#ECEAE1`)
- **Primary Brand & Navigation:** Deep Botanical Teal (`#0F6466`) with Sage-Mint highlight (`#E3EFEA`) and Deep Slate-Green ink (`#19221F`)
- **Clinical Alert Semantics:** Constrained Muted Crimson (`#C23B3B`) reserved strictly for critical shortages and emergency deficits.
- **Transparent Brand Emblem:** Recolored the transparent `256×256` PNG mark (`./apps/web/public/bloodnet-logo.png`) to Deep Botanical Teal + Crimson.

---

## 2. Genuine Real-Time ML Demand Forecasting (Zero Synthetic Multipliers)

Removed the previous synthetic chart approximation (`* 1.04`, `* 0.98` over a 6-record slice) in `./apps/web/src/components/OperationsViews.tsx` and replaced it end-to-end with real per-day numerical forecasts:
- **Python `statsmodels` Engine (`./apps/ml/src/bloodnet_ml/schemas.py`, `./apps/ml/src/bloodnet_ml/forecaster.py`):** Exposed `dailyForecast: list[float]` returning the actual day-by-day Holt-Winters additive weekly / Simple Exponential Smoothing output array alongside WAPE/MAE validation metrics.
- **Database & Real-Time Recalculation (`./packages/database/src/intelligence.ts`, `./apps/server/src/routes/inventory-consumption.ts`, `./apps/server/src/assistant-tools.ts`):** Upserts latest projections per `(organizationId, bloodGroup, component, horizon)` cleanly and triggers fresh 24H/72H/7D forecast runs immediately whenever clinical usage is logged via the UI or BloodNet AI tools.
- **Frontend Chart (`./apps/web/src/components/OperationsViews.tsx`):** Sums real `dailyForecast[0..2]` across all latest `72H` facility forecasts and adds an **Issue** unit action (`ISSUED`) directly in the Blood Units workflow.

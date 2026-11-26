# BloodNet — Predictive Emergency Blood Shortage Network

BloodNet is an AI-powered blood inventory intelligence and coordination platform connecting hospitals and blood banks across India.

> **Disclaimer:** BloodNet provides operational inventory visibility, demand forecasting, and cross-organization matching assistance. It does not replace existing hospital information systems (HIS/EMR), laboratory screening, serologic crossmatching, or clinical transfusion authorization.

---

## Repository Structure

```text
.
├── apps/
│   ├── web/        # React + Vite + Tailwind CSS v4 operational UI
│   ├── server/     # Fastify v5 Management API & OpenAPI docs (/docs)
│   ├── worker/     # Independent Node.js background event/job worker
│   └── ml/         # Python numerical demand forecasting service
├── packages/
│   ├── types/      # Shared domain entities, state machines, component compatibility rules
│   ├── config/     # Zod-validated environment configuration & .env loader
│   ├── validators/ # Runtime Zod input/domain validation schemas
│   ├── contracts/  # Shared API, event, worker job, and ML contracts
│   ├── database/   # Official MongoDB Node.js driver client & collection indexes
│   ├── llm/        # Provider-independent external LLM/SLM explanation client
│   ├── api-client/ # Typed HTTP client for apps/web
│   └── ui/         # Shared React UI primitives
├── docs/
│   ├── architecture/ # System architecture overview
│   ├── context/      # Clinical compatibility & technical stack context
│   └── plans/        # Product Requirements Document (./docs/plans/bootstrap.md)
├── spec/             # Verified technical findings and setup documentation
└── scripts/
    ├── seed/         # Simulated demo data seeder
    └── development/  # Workspace check runner
```

---

## Prerequisites

- **Node.js** `>= 22.0.0` (tested on `v25.8.1`)
- **pnpm** `>= 10.0.0` (tested on `12.23.0`)
- **Python** `>= 3.11` (tested on `3.12.10`, isolated in `./apps/ml/.venv`)
- **MongoDB** connection string (MongoDB Atlas or local MongoDB) in `./.env`

---

## Quick Start

1. **Configure environment variables:**
   Copy `./.env.example` to `./.env` and set `MONGODB_URI` (e.g. your MongoDB Atlas URI), `JWT_SECRET`, and optional `SLM_*` settings.

2. **Install Node.js workspace dependencies:**
   ```powershell
   pnpm install
   ```

3. **Set up Python ML environment:**
   ```powershell
   python -m venv apps/ml/.venv
   apps/ml/.venv/Scripts/python.exe -m pip install -r apps/ml/requirements.txt
   ```

4. **Seed simulated Indian healthcare network data (MongoDB Atlas + ML forecasts):**
   ```powershell
   pnpm seed
   ```

5. **Run all verification checks (build, typecheck, lint, tests):**
   ```powershell
   pnpm check
   apps/ml/.venv/Scripts/python.exe -m pytest apps/ml/tests
   apps/ml/.venv/Scripts/python.exe -m ruff check apps/ml/src apps/ml/tests
   ```

6. **Run applications:**
   - Management API (`http://localhost:4000`, Swagger UI at `http://localhost:4000/docs`):
     ```powershell
     pnpm --filter @bloodnet/server dev
     ```
   - Background Worker:
     ```powershell
     pnpm --filter @bloodnet/worker dev
     ```
   - Frontend Web App (`http://localhost:5173`):
     ```powershell
     pnpm --filter @bloodnet/web dev
     ```
   - Python ML Forecasting Engine (`http://localhost:8000`):
     ```powershell
     apps/ml/.venv/Scripts/python.exe -m uvicorn bloodnet_ml.app:app --app-dir apps/ml/src --host 127.0.0.1 --port 8000
     ``` 

---

## Key Documentation

- Product Requirements Document: `./docs/plans/bootstrap.md`
- Project Development Guidelines: `./GUIDLINES.md`
- System Architecture: `./docs/architecture/system-architecture.md`
- Clinical Blood Compatibility Context: `./docs/context/blood-compatibility-rules.md`
- Stack Decisions: `./docs/context/stack-and-monorepo-decisions.md`
- Verified Bootstrap Spec: `./spec/01-monorepo-bootstrap-and-verification.md`

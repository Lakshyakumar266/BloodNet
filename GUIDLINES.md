# BloodNet — Project Development Guidelines

These guidelines must be followed whenever making changes to the project. They establish the project's architectural direction, development standards, documentation practices, and technical requirements.

# 1. General Guidelines

## 1.1 Use Relative File Paths in Markdown

When writing `.md` files and referencing other files, never use absolute or complete file paths.

- Always use relative paths prefixed with `./` where appropriate.
- Ensure referenced paths are valid within the repository.
- Maintain consistent path formatting across documentation.

## 1.2 Document New Knowledge and Learnings

Whenever you discover new information or learn something new while working on the project, and the approach has been successfully tested, document that knowledge in the `./spec/` folder.

- Create a new `.md` file for each distinct topic or learning.
- Give each file a clear, descriptive title.
- Include the date of documentation.
- Explain the problem, investigation, approach, implementation, and outcome.
- Include relevant technical details, configurations, code examples, and references where appropriate.
- Document known limitations and potential considerations.
- Ensure that the information is accurate, detailed, and up to date.

Do not document unverified assumptions or present experimental approaches as successfully tested solutions.

# 2. Project Information

## 2.1 Project Overview

**BloodNet — Predictive Emergency Blood Shortage Network** is an AI-powered healthcare coordination platform designed to identify, predict, and help prevent blood shortages across multiple hospitals and blood banks.

The platform connects healthcare organizations through a centralized network that provides inventory monitoring, demand forecasting, shortage detection, geographical availability analysis, and intelligent resource coordination.

Its primary objective is to move blood supply management from reactive inventory monitoring to proactive, predictive decision-making.

### Core Capabilities

- **Multi-Organization Management:** Connect hospitals, blood banks, and healthcare organizations through a centralized platform.
- **Blood Inventory Management:** Maintain accurate, unit-level inventory records, including blood groups, components, collection dates, expiry dates, and availability.
- **Consumption Tracking:** Maintain historical blood consumption records to support demand analysis and forecasting.
- **Predictive Demand Forecasting:** Use dedicated statistical and machine-learning models to forecast future blood requirements.
- **Shortage Detection:** Identify potentially critical shortages before available inventory becomes insufficient.
- **Intelligent Recommendations:** Recommend potential resource allocation and redistribution opportunities between eligible organizations.
- **Expiry-Aware Inventory Management:** Monitor approaching expiry dates and identify potential inventory wastage.
- **Geographical Visualization:** Display hospitals, blood banks, regional availability, and shortage-prone locations on an interactive map.
- **Alert Management:** Generate proactive alerts for predicted shortages, critical inventory levels, and expiry risks.
- **AI-Assisted Intelligence:** Use an external Small Language Model (SLM) API to explain predictions, summarize trends, and generate contextual recommendations.

### Primary Users

1. **Network Administrators:** Oversee the network, manage organizations, monitor regional shortages, and coordinate resources.
2. **Hospital Administrators:** Manage hospital inventory, consumption, requests, and shortage alerts.
3. **Blood Bank Administrators:** Manage blood collection records, inventory, availability, expiry, and supply requests.
4. **Inventory Operators:** Perform authorized inventory operations and maintain stock records.
5. **Medical Coordinators:** Review requests, availability, and resource coordination recommendations.

### Project Scope

BloodNet is initially being developed as a hackathon MVP with an architecture designed to support future expansion.

Development should prioritize a functional, reliable end-to-end system rather than attempting to implement every possible enterprise feature immediately.

The initial implementation will use simulated organizations and synthetic historical consumption data where real healthcare datasets are unavailable.

All simulated data and model predictions must be clearly identified as such.

## 2.2 Architectural Overview

BloodNet follows a TypeScript monorepo architecture with independently running applications and shared internal packages.

The architecture separates operational management from background intelligence processing.

### Applications

**1. Frontend — `apps/web/`**

A React-based web application responsible for user interaction and visualization.

Responsibilities:
- Organization dashboards.
- Inventory management.
- Blood requests.
- Consumption tracking.
- Predictive analytics.
- Alerts and notifications.
- Geographical visualization.
- Resource coordination.

**2. Management API — `apps/server/`**

A Node.js and TypeScript application responsible for operational management.

Responsibilities:
- Authentication and authorization.
- Organization and user management.
- Inventory CRUD operations.
- Blood unit management.
- Consumption records.
- Blood request management.
- Data validation.
- Persistent event creation.
- API access and business rules.

**3. Background Intelligence Worker — `apps/worker/`**

An independently running Node.js and TypeScript application responsible for autonomous background processing.

Responsibilities:
- Persistent event processing.
- Scheduled tasks.
- Inventory reconciliation.
- Historical data aggregation.
- Forecast orchestration.
- Shortage risk evaluation.
- Expiry monitoring.
- Recommendation generation.
- Alert generation.
- External SLM integration.

The worker must not depend on the Management API being continuously available.

It should retrieve and process persisted data directly through shared database infrastructure.

**4. Forecasting Engine — `apps/ml/`**

A Python-based numerical forecasting application.

Responsibilities:
- Historical data preprocessing.
- Demand forecasting.
- Feature engineering.
- Model training and evaluation.
- Forecast generation.
- Forecast confidence estimation.
- Model performance monitoring.

The forecasting engine must remain independently replaceable and must not introduce unnecessary coupling with the TypeScript applications.

### Shared Packages

The `./packages/` directory contains reusable internal modules.

- `database/` — MongoDB connection management and shared database infrastructure.
- `types/` — Shared TypeScript domain types.
- `validators/` — Zod schemas and runtime validation.
- `config/` — Shared configuration and environment validation.
- `api-client/` — Frontend API client.
- `ui/` — Reusable frontend components.
- `contracts/` — Shared API, event, and worker contracts.

### Infrastructure

- MongoDB is the primary persistent database.
- The background worker uses persistent events and jobs.
- MongoDB Change Streams may be used for low-latency event detection.
- Scheduled reconciliation ensures missed events are eventually processed.
- External SLM inference is accessed through a provider-independent integration layer.
- The forecasting engine operates independently of the SLM.

### Architectural Principles

- Keep the Management API and Background Worker independently deployable.
- Do not embed background intelligence processing inside the API server.
- Avoid unnecessary microservices and architectural complexity.
- Use shared packages for common contracts and infrastructure.
- Keep numerical forecasting separate from language-model reasoning.
- Ensure AI failures never interrupt core inventory management.
- Make background jobs persistent, retryable, and idempotent.
- Design the architecture to support multiple API and worker instances in the future.

## 2.3 Technology Stack

The following technologies define the project's current architectural baseline.

| Area | Technology |
|---|---|
| Programming language | TypeScript |
| Backend runtime | Node.js |
| Frontend | React |
| Backend framework | Fastify |
| Database | MongoDB |
| Database driver | Official MongoDB Node.js driver |
| Package manager | pnpm |
| Monorepo management | Turborepo |
| Forecasting language | Python |
| Data processing | Pandas, NumPy |
| Machine learning | Scikit-learn, Statsmodels |
| Optional ML library | XGBoost |
| AI inference | External SLM API |
| Frontend styling | Tailwind CSS |
| UI components | shadcn/ui |
| Charts | Recharts |
| Maps | Leaflet |
| Validation | Zod |
| API documentation | OpenAPI |
| Testing | Vitest |
| Deployment | Independent native processes/services |

### Technology Constraints

- Use Node.js for all TypeScript backend applications.
- Do not introduce Bun as the backend runtime.
- Do not use Docker or Docker Compose.
- Do not introduce Redis, Kafka, or additional infrastructure dependencies without a demonstrated requirement.
- Keep Python dependencies isolated from the pnpm workspace.
- Prefer existing dependencies and shared packages before introducing new libraries.
- Do not replace an established technology without evaluating compatibility and architectural implications.

## 2.4 Project Directory Structure

The intended repository structure is:

```text
bloodnet/
│
├── apps/
│   ├── web/
│   ├── server/
│   ├── worker/
│   └── ml/
│
├── packages/
│   ├── database/
│   ├── types/
│   ├── validators/
│   ├── config/
│   ├── api-client/
│   ├── ui/
│   └── contracts/
│
├── docs/
│   ├── architecture/
│   ├── api/
│   ├── database/
│   └── features/
│
├── spec/
│
├── scripts/
│   ├── seed/
│   └── development/
│
├── package.json
├── pnpm-workspace.yaml
├── turbo.json
├── tsconfig.base.json
├── .gitignore
└── README.md
```

This represents the intended structure. Existing repository conventions should be inspected before making structural changes.

# 3. Development and Implementation Guidelines

## 3.1 Write Clean and Maintainable Code

Always write code that is clean, readable, and easy to understand.

- Use meaningful and consistent file and directory names.
- Maintain a logical and organized folder structure.
- Follow established coding conventions and best practices.
- Avoid unnecessary complexity and duplication.
- Prioritize maintainability, readability, and modularity.
- Keep functions and modules focused on clearly defined responsibilities.
- Use explicit types and avoid unnecessary use of `any`.
- Handle errors explicitly.
- Avoid unnecessary abstractions and premature optimization.
- Prefer composition and reusable modules where appropriate.

## 3.2 Research Before Implementation

Before implementing a solution, research available approaches and identify the most suitable practical option.

- Check reliable online resources, official documentation, and relevant technical references.
- Prefer optimized, maintainable, and well-established solutions.
- Consider performance, complexity, reliability, and compatibility with the existing codebase.
- Avoid introducing unnecessary dependencies or architectural complexity.
- Verify that the proposed solution is appropriate for the project's existing architecture and requirements.
- Consider potential failure scenarios and operational limitations.

The goal is to implement efficient, reliable, and maintainable solutions rather than simply choosing the quickest approach.

## 3.3 Inspect Before Making Changes

Before modifying existing code:

- Inspect the relevant files and their dependencies.
- Understand the existing implementation.
- Identify established conventions and architectural boundaries.
- Check whether similar functionality already exists.
- Avoid replacing existing implementations without understanding their purpose.
- Preserve existing functionality unless a change is explicitly required.

Never assume that a file, module, API, or feature does not exist without inspecting the repository.

## 3.4 Maintain Architectural Boundaries

Each application must remain responsible for its designated functionality.

- The frontend must communicate with the Management API through the shared API client.
- The Management API must own operational validation and business rules.
- The worker must independently process persisted events and scheduled jobs.
- The forecasting engine must handle numerical predictions.
- The SLM must handle contextual language-based intelligence.
- Shared packages must contain reusable contracts, types, validation, and infrastructure.

Avoid importing application-specific internal modules directly across application boundaries.

Communication between applications should use explicit contracts.

## 3.5 Type Safety and Validation

- Use TypeScript strict mode.
- Define explicit domain types and interfaces.
- Validate external inputs at runtime using Zod.
- Validate API requests and responses.
- Validate environment variables at application startup.
- Maintain consistent types across API and worker contracts.
- Avoid unsafe type assertions unless properly justified.

## 3.6 Database Guidelines

MongoDB is the primary source of truth for application data.

- Use meaningful collection and field names.
- Define indexes based on actual query patterns.
- Maintain organization-level data isolation.
- Use atomic operations for inventory updates.
- Use transactions where multiple database operations must succeed together.
- Maintain complete inventory movement and audit history.
- Prevent duplicate allocations and processing through idempotency.
- Avoid storing redundant aggregate data without a clear consistency strategy.
- Maintain explicit database migration or schema-evolution procedures where required.

Blood inventory must be tracked at the individual unit/component level.

Inventory availability must account for expiry, reservations, screening status, storage status, and other eligibility conditions.

## 3.7 Background Processing Guidelines

The worker must be reliable and independently executable.

- Use persistent events and job records.
- Never depend exclusively on in-memory queues.
- Implement retries with exponential backoff.
- Ensure idempotent event and job processing.
- Record job execution status and errors.
- Support recovery after unexpected restarts.
- Implement scheduled reconciliation.
- Maintain worker health and execution monitoring.
- Avoid duplicate alerts and recommendations.

The Management API must remain operational when the worker or external AI providers are unavailable.

## 3.8 AI and Forecasting Guidelines

Numerical forecasting and language-model intelligence must remain separate responsibilities.

### Forecasting Model

- Use historical consumption records as the primary demand signal.
- Apply appropriate preprocessing and feature engineering.
- Establish simple forecasting baselines before using complex models.
- Evaluate models using time-based validation.
- Track forecasting errors and model performance.
- Store model versions and prediction timestamps.
- Include forecast horizons and data freshness information.
- Avoid presenting unvalidated estimates as reliable predictions.

### External SLM

- Use an abstraction layer for external inference providers.
- Validate model outputs before using them.
- Use structured input and output contracts.
- Never allow the SLM to modify authoritative inventory records directly.
- Never delegate medical compatibility decisions or clinical authorization to the SLM.
- Handle provider failures and rate limits gracefully.
- Avoid sending patient-identifiable or unnecessary sensitive information to external AI providers.

### Prediction and Recommendation Reliability

- Clearly distinguish actual inventory from predicted demand.
- Clearly distinguish numerical predictions from AI-generated explanations.
- Use deterministic business rules for inventory calculations.
- Use validated compatibility rules for resource matching.
- Track prediction provenance and model versions.
- Make recommendations explainable and auditable.

## 3.9 Security and Privacy

- Never hardcode credentials, API keys, or secrets.
- Use environment variables for sensitive configuration.
- Maintain appropriate authentication and authorization.
- Enforce organization-level access control on the backend.
- Validate and sanitize external inputs.
- Protect sensitive operational information.
- Avoid exposing internal infrastructure details through public APIs.
- Maintain audit logs for important inventory and coordination operations.
- Follow applicable healthcare data protection requirements when handling real data.

## 3.10 Testing and Verification

Every meaningful implementation must be tested.

- Write unit tests for business logic.
- Write integration tests for database operations.
- Test API authorization and validation.
- Test inventory concurrency and allocation.
- Test worker retries and recovery.
- Test forecasting accuracy against suitable historical holdout data.
- Test external AI failure handling.
- Perform end-to-end testing for complete workflows.

Do not claim that a feature works unless it has been implemented and appropriately verified.

# 4. Documentation (`./docs/` and `./spec/`)

Documentation is an essential part of the project and must be maintained alongside implementation.

## 4.1 `./docs/` — Project Documentation

This directory contains the project's context, architecture, development plans, implementation details, and documentation for features currently being developed.

It should contain:

- Project overview and objectives.
- System architecture.
- Application responsibilities.
- Database design.
- API documentation.
- Feature specifications.
- Development milestones.
- Implementation plans.
- Integration documentation.
- Deployment and operational documentation.

Documentation must reflect the actual state of the project.

Do not describe planned features as implemented features.

## 4.2 `./spec/` — Technical Knowledge and Findings

This directory contains technical knowledge, findings, learnings, research outcomes, and successfully tested solutions gathered during development.

Create separate Markdown files for distinct topics.

Examples:

- MongoDB Change Streams and event recovery.
- Reliable background job processing.
- Inventory concurrency and atomic updates.
- Time-series demand forecasting.
- Forecast evaluation methodologies.
- SLM integration and structured outputs.
- Blood component compatibility modelling.
- Expiry-aware inventory management.

Each document must include:

1. Title.
2. Documentation date.
3. Context and problem statement.
4. Research and investigated approaches.
5. Chosen solution.
6. Implementation details.
7. Testing and verification.
8. Findings and limitations.
9. Relevant references.

Only record an approach as successfully tested when it has actually been verified.

## 4.3 Documentation Maintenance

Whenever an implementation changes the architecture, database structure, API contracts, or established workflows:

- Update the relevant documentation in `./docs/`.
- Document new verified technical findings in `./spec/`.
- Remove or correct outdated information.
- Keep examples consistent with the actual implementation.
- Use relative file references throughout Markdown documentation.

# 5. Git and Repository Management

- Use meaningful commit messages.
- Keep commits focused on logically related changes.
- Avoid committing secrets, generated files, temporary data, or local environment configuration.
- Maintain an appropriate `.gitignore`.
- Do not overwrite unrelated changes.
- Inspect the working tree before making significant changes.
- Avoid destructive Git operations unless explicitly authorized.
- Keep the repository structure organized.

# 6. Implementation Workflow

Whenever implementing a new feature or modifying existing functionality, follow this workflow.

### Step 1 — Understand

- Inspect the relevant repository files.
- Understand the existing architecture.
- Identify requirements and dependencies.
- Identify potential impacts on other applications.

### Step 2 — Research

- Review official documentation.
- Compare available approaches.
- Evaluate reliability, performance, complexity, and maintainability.
- Select the most appropriate solution.

### Step 3 — Plan

- Define the implementation scope.
- Identify affected applications and packages.
- Define required database changes and contracts.
- Identify edge cases and failure scenarios.
- Determine how the implementation will be tested.

### Step 4 — Implement

- Follow established architectural boundaries.
- Write clean, type-safe, maintainable code.
- Reuse existing packages and utilities.
- Avoid unnecessary dependencies.
- Handle errors and failure scenarios.

### Step 5 — Verify

- Run relevant tests.
- Run type checking.
- Run linting where configured.
- Verify affected application workflows.
- Confirm that existing functionality remains intact.
- Fix identified issues before considering the task complete.

### Step 6 — Document

- Update relevant files in `./docs/`.
- Record new verified findings in `./spec/`.
- Keep documentation consistent with the actual implementation.

### Step 7 — Report

Provide a concise but informative summary containing:

- What was implemented.
- Which files or modules were changed.
- Important architectural or technical decisions.
- Tests and verification performed.
- Any known limitations or unfinished work.

Never claim successful implementation or testing without evidence.

# 7. General Engineering Principles

The following principles apply throughout BloodNet development:

1. **Reliability over complexity:** Prefer simple, dependable solutions.
2. **Accuracy over appearance:** Predictive results must be evaluated, not merely displayed.
3. **Data integrity first:** Inventory records must remain accurate and auditable.
4. **Separation of concerns:** Operational management, forecasting, and language-model intelligence must remain distinct.
5. **Failure isolation:** Failure of one independent application must not unnecessarily interrupt the others.
6. **Security by design:** Organization data must be properly isolated and protected.
7. **Evidence-based development:** Research, implement, test, and document.
8. **Incremental scalability:** Build for future expansion without introducing unnecessary infrastructure today.
9. **Transparency:** Clearly identify real data, synthetic data, predictions, and recommendations.
10. **Maintainability:** Every implementation should be understandable and maintainable by another developer.

---

**Final principle:** Every change to BloodNet must be intentional, researched, architecturally consistent, properly tested, and accurately documented. The objective is to build a reliable healthcare coordination platform, not simply a collection of features.



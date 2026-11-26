# BloodNet — Implementation Plan

**Document version:** 1.0  
**Status:** Proposed  
**Project:** BloodNet — Predictive Emergency Blood Shortage Network  
**Implementation scope:** Hackathon MVP  
**Architecture:** TypeScript monorepo with independently deployable applications  
**Database:** MongoDB  
**Runtime:** Node.js  
**Frontend:** React  
**Forecasting:** Python  
**Package manager:** pnpm  
**Build orchestration:** Turborepo

---

# 1. Implementation Objective

Implement a functional BloodNet MVP that demonstrates how multiple hospitals and blood banks can:

1. Manage blood component inventory.
2. Record historical consumption.
3. Forecast future blood demand.
4. Identify potential shortages.
5. Find potentially eligible stock across participating organizations.
6. Generate alerts and transfer recommendations.
7. Coordinate transfers through human approval.
8. Monitor inventory, expiry, and network-level risks.

The implementation must prioritize a reliable end-to-end workflow over the number of features.

## 1.1 Core Implementation Principle

Build the system in the following order:

**Foundation → Organization Management → Inventory → Consumption → Forecasting → Risk Assessment → Matching → Coordination → Dashboard → AI Explanations**

Every phase must produce a working, verifiable result before dependent phases begin.

---

# 2. Target Repository Architecture

The repository will use a pnpm and Turborepo monorepo.

```text
bloodnet/
│
├── apps/
│   ├── web/
│   │   └── React frontend
│   │
│   ├── server/
│   │   └── Fastify Management API
│   │
│   ├── worker/
│   │   └── Independent background worker
│   │
│   └── ml/
│       └── Python forecasting service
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
│   ├── database/
│   ├── api/
│   ├── features/
│   ├── implementation/
│   └── deployment/
│
├── spec/
│   └── verified technical findings
│
├── scripts/
│   └── development and data seeding scripts
│
├── package.json
├── pnpm-workspace.yaml
├── turbo.json
├── tsconfig.base.json
├── .gitignore
└── README.md
```

### Architecture Rules

- `apps/server` owns business APIs and synchronous application operations.
- `apps/worker` owns asynchronous processing and scheduled tasks.
- `apps/ml` owns numerical forecasting and model evaluation.
- `apps/web` communicates with the backend through the API client.
- Shared packages must not contain application-specific business workflows.
- The worker must not depend on the Management API being available to process persisted events.
- MongoDB is the initial durable source of truth.
- No Docker or Docker Compose.
- No unnecessary Redis or Kafka dependency for the MVP.
- Python dependencies must be managed separately from the pnpm workspace.

---

# 3. Phase 0 — Research and Technical Preparation

**Objective:** Resolve important technical uncertainties before implementation.

### Tasks

1. Review the PRD and identify dependencies between modules.
2. Confirm the MongoDB deployment and connection configuration.
3. Verify whether the selected MongoDB deployment supports Change Streams and transactions.
4. Define authentication and session strategy.
5. Research blood component inventory requirements.
6. Identify authoritative sources for component-specific compatibility and eligibility rules.
7. Define the forecasting input and output contracts.
8. Decide how the Python forecasting service will communicate with the worker.
9. Establish development, testing, and production environment configurations.

### Deliverables

- Architecture overview.
- Initial entity relationship model.
- API contract conventions.
- Event and job processing design.
- Forecasting service contract.
- Security and authorization model.
- Technical decisions documented in `docs/`.

### Completion Criteria

- Every application has a defined responsibility.
- Service boundaries are documented.
- Important external dependencies are identified.
- Unverified clinical assumptions are explicitly marked.
- No major architectural ambiguity blocks implementation.

---

# 4. Phase 1 — Monorepo and Development Foundation

**Objective:** Establish a working development environment for all applications.

### 4.1 Monorepo Setup

Implement:

- pnpm workspace configuration.
- Turborepo task configuration.
- Shared TypeScript configuration.
- Environment configuration strategy.
- Linting and formatting.
- Common scripts.
- Git ignore rules.

### 4.2 Application Initialization

Initialize:

| Application | Initial implementation |
|---|---|
| `apps/web` | React application |
| `apps/server` | Fastify application |
| `apps/worker` | Independent Node.js process |
| `apps/ml` | Python project with isolated dependencies |

### 4.3 Shared Packages

Create initial package boundaries:

- `database`: MongoDB client and database access.
- `types`: shared domain types.
- `validators`: Zod schemas.
- `config`: environment and application configuration.
- `contracts`: service and event contracts.
- `api-client`: frontend API client.
- `ui`: reusable interface components.

### 4.4 Initial Infrastructure

Implement:

- MongoDB connection.
- Application startup and shutdown handling.
- Structured logging.
- API health endpoint.
- Worker health and heartbeat.
- Basic error handling.
- Environment validation.

### Deliverables

- All applications start independently.
- Shared packages can be imported correctly.
- MongoDB connection works.
- API health check works.
- Worker starts independently.
- Python environment is operational.

### Completion Criteria

A developer can clone the repository, install dependencies, configure environment variables, and start each application without Docker.

---

# 5. Phase 2 — Database and Domain Foundation

**Objective:** Establish the core data model before building business features.

### 5.1 Core Collections

Implement the following MongoDB collections:

1. `organizations`
2. `users`
3. `bloodUnits`
4. `inventoryMovements`
5. `consumptionRecords`
6. `bloodRequests`
7. `predictions`
8. `shortageRisks`
9. `alerts`
10. `recommendations`
11. `events`
12. `jobs`
13. `auditLogs`

### 5.2 Domain Modeling

Define:

- Organization types.
- User roles.
- Blood groups.
- Blood component types.
- Unit eligibility and status.
- Inventory movement types.
- Request statuses.
- Transfer statuses.
- Forecast metadata.
- Shortage risk levels.
- Event types.
- Background job statuses.

### 5.3 Database Requirements

Implement:

- Unique indexes.
- Organization-scoped indexes.
- Time-based indexes where required.
- Query indexes for inventory filtering.
- Referential validation at the application layer.
- Consistent timestamp handling.
- Database-level constraints where supported.
- Audit history for important operations.

### 5.4 Inventory Integrity Design

Individual blood component units must be the source of truth.

Aggregate inventory values should be calculated from eligible unit records.

Do not rely on manually maintained counters as the authoritative inventory.

### Deliverables

- Database schemas and domain types.
- Index definitions.
- Database access layer.
- Initial seed data.
- Documented relationships.

### Completion Criteria

All core entities can be created, retrieved, validated, and associated with the correct organization.

---

# 6. Phase 3 — Authentication, Authorization and Organizations

**Objective:** Establish secure access and organization boundaries.

### 6.1 Authentication

Implement:

- Login.
- Logout.
- Session or token handling.
- Password hashing, if password-based authentication is selected.
- Authentication middleware.
- Protected API routes.

### 6.2 Authorization

Implement role-based access:

| Role | Access |
|---|---|
| Network Administrator | Authorized network-wide management |
| Organization Administrator | Organization-level management |
| Inventory Operator | Inventory and consumption operations |
| Medical Coordinator | Requests, matching, and coordination |

### 6.3 Organization Management

Implement:

- Organization creation.
- Organization listing.
- Organization details.
- Organization updates.
- Organization activation/deactivation.
- User assignment.
- Organization-level data isolation.

### Deliverables

- Authentication endpoints.
- Authorization middleware.
- Organization management APIs.
- Organization administration interface.
- Initial user management interface.

### Completion Criteria

- Users can authenticate.
- Role permissions are enforced by the backend.
- Organization-owned data is isolated.
- Unauthorized access attempts are rejected.

---

# 7. Phase 4 — Blood Inventory Management

**Objective:** Implement the first major operational module.

### 7.1 Inventory APIs

Implement:

- Register blood unit.
- Retrieve blood unit.
- List inventory.
- Filter by blood group.
- Filter by component.
- Filter by status.
- Filter by expiry.
- Update permitted unit attributes.
- Record inventory movements.
- Retrieve unit movement history.

### 7.2 Inventory Business Logic

Implement:

- Unique unit identification.
- Valid status transitions.
- Eligibility checks.
- Expiry validation.
- Organization ownership validation.
- Inventory movement recording.
- Prevention of invalid duplicate operations.

### 7.3 Frontend

Build:

- Inventory overview.
- Inventory table.
- Blood unit registration form.
- Blood unit detail view.
- Inventory filters.
- Movement history view.
- Inventory status indicators.

### 7.4 Synthetic Inventory Data

Create seed data for multiple hospitals and blood banks.

Include:

- Different blood groups.
- Different components.
- Different expiry dates.
- Different inventory statuses.
- Different geographical locations.

### Deliverables

A functional inventory management module.

### Completion Criteria

- Users can register and inspect blood units.
- Inventory filters work.
- Inventory changes are recorded.
- Ineligible units are excluded from usable inventory.
- Unauthorized inventory operations are rejected.

---

# 8. Phase 5 — Consumption and Historical Data

**Objective:** Build the data foundation for demand forecasting.

### 8.1 Consumption APIs

Implement:

- Record consumption.
- Retrieve consumption history.
- Filter by organization.
- Filter by blood group.
- Filter by component.
- Filter by date range.
- Import historical consumption data.

### 8.2 Data Validation

Validate:

- Organization association.
- Component type.
- Blood group.
- Quantity.
- Consumption timestamp.
- Data source.
- Duplicate import records.

### 8.3 Frontend

Build:

- Consumption overview.
- Consumption entry form.
- Historical consumption table.
- Date filters.
- Basic consumption trend charts.

### 8.4 Seed Data

Generate realistic synthetic historical data with:

- Daily consumption.
- Different organization profiles.
- Different blood group demand distributions.
- Component-specific demand.
- Simulated demand spikes.

All synthetic data must be labelled.

### Deliverables

A functioning consumption management module and historical dataset.

### Completion Criteria

- Consumption can be recorded and retrieved.
- Historical data is available to the forecasting pipeline.
- Synthetic and actual data are distinguishable.
- Invalid records are rejected.

---

# 9. Phase 6 — Forecasting Engine

**Objective:** Implement numerical demand forecasting.

### 9.1 Python Forecasting Application

Implement the initial forecasting pipeline in `apps/ml`.

Responsibilities:

- Load historical consumption.
- Validate forecasting input.
- Prepare time-series data.
- Generate forecasts.
- Evaluate forecasting models.
- Return structured forecast outputs.

### 9.2 Initial Models

Start with measurable baselines:

1. Moving average.
2. Exponential smoothing.
3. Other suitable statistical models after evaluation.

Do not begin with complex machine learning models before establishing a reliable baseline.

### 9.3 Forecast Horizons

Support:

- 24 hours.
- 72 hours.
- 7 days.

Forecasts should be generated by organization, blood group, and component where sufficient data exists.

### 9.4 Forecast Contract

Define a versioned request and response contract between the worker and forecasting application.

A forecast result should contain:

- Organization identifier.
- Blood group.
- Component type.
- Forecast horizon.
- Forecasted values.
- Time buckets.
- Model identifier and version.
- Generation timestamp.
- Relevant confidence or uncertainty information, if supported.
- Data sufficiency indicators.

### 9.5 Model Evaluation

Evaluate using:

- MAE.
- RMSE.
- WAPE.
- Forecast bias.
- Shortage detection precision and recall.

Use time-based validation.

### 9.6 Integration

The worker should:

1. Identify organizations requiring forecasts.
2. Retrieve relevant historical consumption.
3. Prepare forecasting input.
4. Invoke the Python forecasting application.
5. Validate returned results.
6. Persist predictions.
7. Record job status and errors.

### 9.7 Frontend

Build:

- Forecast overview.
- Demand trend charts.
- Forecast horizon selector.
- Forecast-versus-actual chart.
- Model and generation metadata.

### Deliverables

An integrated numerical forecasting pipeline.

### Completion Criteria

- Forecasts are generated from historical consumption.
- Outputs are persisted.
- Forecasts can be retrieved through the API.
- Model evaluation results are recorded.
- Forecast failures do not corrupt existing data.
- The external SLM is not required for numerical predictions.

---

# 10. Phase 7 — Shortage Risk Assessment

**Objective:** Convert forecasted demand into actionable shortage-risk information.

### 10.1 Risk Engine

Implement a deterministic risk-assessment module.

Inputs:

- Forecasted demand.
- Eligible available inventory.
- Expiry dates.
- Reservations.
- Committed requests.
- Incoming supply.
- Pending transfers.
- Expected arrival times.

### 10.2 Risk Assessment

Implement:

- Time-phased supply evaluation.
- Projected demand comparison.
- Shortage detection.
- Risk classification.
- Risk persistence.
- Risk recalculation.
- Risk explanation metadata.

### 10.3 Risk Categories

Implement configurable classifications:

- Critical.
- High.
- Moderate.
- Low.

The thresholds must be configurable and treated as operational heuristics, not clinical standards.

### 10.4 Frontend

Build:

- Shortage overview.
- Risk distribution.
- Organization-level risk table.
- Blood group and component risk details.
- Risk trend charts.
- Risk explanation panel.

### Deliverables

A working shortage-risk engine and dashboard.

### Completion Criteria

- Risk is calculated using eligible supply.
- Expiry and reservations are considered.
- Risk results reference the relevant forecast.
- Risk calculations are repeatable and explainable.
- New data can trigger risk recalculation.

---

# 11. Phase 8 — Background Worker and Event Processing

**Objective:** Make forecasting, risk assessment, and alerts reliable asynchronous operations.

This phase should begin with the foundation in Phase 1, but its complete business processing is integrated here.

### 11.1 Event Processing

Implement persisted events for important operations, such as:

- Inventory registered.
- Inventory updated.
- Inventory moved.
- Consumption recorded.
- Request created.
- Transfer approved.
- Transfer received.

### 11.2 Job Processing

Implement:

- Job creation.
- Job claiming.
- Job execution.
- Job completion.
- Failure recording.
- Retry with exponential backoff.
- Idempotency.
- Dead-letter handling.
- Worker heartbeat.
- Scheduled reconciliation.

### 11.3 Reliability Requirements

- Reprocessing an event must not duplicate business effects.
- Worker restarts must not silently lose persisted jobs.
- Failed tasks must be observable.
- Jobs must have defined retry limits.
- Events must be processed in a safe order where ordering matters.
- Multiple worker instances must not claim the same job concurrently without proper coordination.

### 11.4 MongoDB Considerations

Change Streams may be used for low-latency event processing when the deployment supports them.

The worker must also have a durable recovery mechanism using persisted event records and scheduled reconciliation.

If an operation requires atomic persistence of business data and an outbox event, use an appropriate transaction strategy supported by the selected MongoDB deployment.

### Deliverables

A reliable independent worker.

### Completion Criteria

- Worker processes persisted events.
- Jobs survive worker restarts.
- Retry and idempotency behavior is verified.
- Worker failures are visible.
- Missed processing can be recovered.

---

# 12. Phase 9 — Alerts and Expiry Monitoring

**Objective:** Notify relevant users about operational conditions.

### 12.1 Alert Engine

Implement alert generation for:

- Critical shortage.
- High shortage risk.
- Low inventory.
- Approaching expiry.
- New blood request.
- Transfer status change.
- Forecast update.

### 12.2 Alert Management

Implement:

- Alert creation.
- Alert listing.
- Severity filtering.
- Read/unread status.
- Acknowledgement.
- Resolution.
- Duplicate suppression.
- Related organization and inventory references.

### 12.3 Expiry Monitoring

Implement:

- Expiry threshold evaluation.
- Approaching-expiry identification.
- Expired inventory exclusion.
- Expiry alert generation.
- Potential transfer opportunity identification.

### 12.4 Frontend

Build:

- Alert center.
- Severity filters.
- Alert detail view.
- Expiry overview.
- Acknowledge and resolve actions.

### Deliverables

A functional alert and expiry management module.

### Completion Criteria

- Alerts are generated from persisted operational conditions.
- Duplicate processing does not create duplicate logical alerts.
- Users can acknowledge and resolve alerts.
- Expired units cannot be treated as available stock.

---

# 13. Phase 10 — Availability Matching and Transfer Coordination

**Objective:** Enable cross-organization coordination.

### 13.1 Blood Request Module

Implement:

- Create request.
- View requests.
- Update permitted request statuses.
- Cancel request.
- Track request history.

### 13.2 Matching Engine

Implement:

- Candidate organization discovery.
- Component-specific compatibility filtering.
- Unit eligibility filtering.
- Expiry filtering.
- Reservation filtering.
- Distance or proximity consideration.
- Transfer-time consideration when supported.
- Candidate ranking.
- Match explanation.

Compatibility rules must come from validated clinical guidance and must not be improvised.

### 13.3 Recommendation Engine

Generate recommendations containing:

- Request reference.
- Source organization.
- Candidate units or eligible quantity.
- Component.
- Compatibility-rule reference.
- Availability status.
- Expiry considerations.
- Estimated distance or transfer time, if available.
- Recommendation rationale.

### 13.4 Approval Workflow

Implement:

1. Recommendation generated.
2. Coordinator reviews.
3. Authorized user approves or rejects.
4. Approved transfer is created.
5. Transfer status is updated.
6. Receiving organization confirms receipt.
7. Inventory changes are recorded.

### 13.5 Frontend

Build:

- Blood request creation form.
- Request listing.
- Request details.
- Candidate availability view.
- Recommendation detail view.
- Approval interface.
- Transfer tracking.

### Deliverables

A working cross-organization coordination workflow.

### Completion Criteria

- Matching respects validated component-specific rules.
- Ineligible units are excluded.
- Recommendations require human review.
- Transfer operations are auditable.
- Inventory changes are consistent across transfer stages.

---

# 14. Phase 11 — Dashboard, Analytics and Network Map

**Objective:** Provide a unified operational view of BloodNet.

### 14.1 Network Dashboard

Implement:

- Participating organization count.
- Network inventory summary.
- Component-wise availability.
- Blood group distribution.
- Active shortage risks.
- Critical alerts.
- Pending requests.
- Active transfers.

### 14.2 Organization Dashboard

Implement:

- Local inventory.
- Consumption trends.
- Demand forecasts.
- Shortage risks.
- Expiry alerts.
- Requests and transfers.

### 14.3 Analytics

Implement:

- Historical consumption charts.
- Forecast-versus-actual charts.
- Inventory trends.
- Expiry and wastage summaries.
- Shortage-risk trends.

### 14.4 Network Map

Implement:

- Organization markers.
- Organization type indicators.
- Shortage-risk visualization.
- Organization detail panels.
- Potential source organization visualization.

Route visualization should only be added when reliable routing information is available.

### Completion Criteria

- Dashboard metrics are based on persisted records.
- Forecasts are clearly distinguished from actual values.
- Role-based access is respected.
- Map data reflects stored organization coordinates.
- Empty datasets are handled properly.

---

# 15. Phase 12 — SLM Integration

**Objective:** Add natural-language explanations without making the external model responsible for core calculations.

### 15.1 SLM Features

Implement:

- Shortage explanation.
- Forecast summary.
- Inventory summary.
- Regional risk summary.
- Analytical question answering.
- Contextual operational recommendations.

### 15.2 Integration Design

The application should retrieve and validate relevant platform data before passing contextual information to the SLM.

The SLM should not have unrestricted database access.

Its responses should be treated as explanatory content, not authoritative operational decisions.

### 15.3 Failure Handling

- Handle API timeouts.
- Handle provider errors.
- Apply retry limits.
- Track usage and errors.
- Avoid blocking forecasting or inventory operations.
- Display a clear unavailable state when explanations cannot be generated.

### Completion Criteria

- Explanations use actual platform data.
- Numerical predictions come from the forecasting engine.
- SLM failures do not interrupt core functionality.
- Unauthorized information is not included in prompts.

---

# 16. Phase 13 — Testing, Security and Integration

**Objective:** Verify the system as an integrated product.

## 16.1 Unit Testing

Test:

- Domain validation.
- Inventory eligibility.
- Status transitions.
- Forecast input preparation.
- Risk calculation.
- Matching filters.
- Alert deduplication.
- Authorization rules.

## 16.2 Integration Testing

Test:

- API and MongoDB integration.
- Authentication and authorization.
- Inventory operations.
- Consumption recording.
- Worker and event processing.
- Worker and forecasting integration.
- Forecast persistence.
- Risk recalculation.
- Request and transfer workflows.

## 16.3 End-to-End Testing

Test the complete scenario:

1. Create organizations.
2. Register users.
3. Add inventory.
4. Record consumption.
5. Generate forecasts.
6. Identify a shortage.
7. Generate an alert.
8. Find a potential source organization.
9. Create a recommendation.
10. Approve a transfer.
11. Update inventory.
12. Verify the resulting dashboard.

## 16.4 Failure Testing

Test:

- MongoDB disconnection.
- Worker restart.
- API restart.
- Forecasting service failure.
- SLM API failure.
- Duplicate event processing.
- Invalid inventory transitions.
- Concurrent inventory operations.
- Failed transfer operations.

## 16.5 Security Testing

Verify:

- Authentication enforcement.
- Role-based access.
- Organization-level isolation.
- Input validation.
- Secret handling.
- Sensitive data exposure.
- Audit trail integrity.

### Completion Criteria

All critical user workflows pass integration and end-to-end testing. Known limitations and unresolved defects are documented.

---

# 17. Phase 14 — Deployment and Demonstration Preparation

**Objective:** Deploy the MVP and prepare a reliable demonstration.

### 17.1 Deployment

Deploy independently:

- React frontend.
- Fastify Management API.
- Node.js worker.
- Python forecasting application.
- MongoDB database.

### 17.2 Environment Configuration

Separate:

- Development.
- Testing.
- Production or demonstration.

Use environment variables for:

- Database connection.
- Authentication secrets.
- Service endpoints.
- SLM API credentials.
- Application configuration.

Never commit secrets to Git.

### 17.3 Operational Readiness

Verify:

- API health endpoint.
- Worker heartbeat.
- Forecasting service availability.
- Database connectivity.
- Logging.
- Error reporting.
- Process restart behavior.
- Seed-data reproducibility.

### 17.4 Demonstration Preparation

Prepare a deterministic synthetic dataset.

The demonstration must reliably show:

- Multiple organizations.
- Different blood inventories.
- Historical consumption.
- Increasing O-negative demand.
- Forecasted shortage.
- Shortage alert.
- Potential supply match.
- Human-approved transfer.
- Updated inventory and risk dashboard.

### Completion Criteria

The deployed environment can run the complete demonstration workflow repeatedly without manual database intervention.

---

# 18. Implementation Priority

The following table defines the implementation priority.

| Priority | Module | Importance |
|---|---|---|
| P0 | Monorepo and service foundation | Critical |
| P0 | Database and domain models | Critical |
| P0 | Authentication and organizations | Critical |
| P0 | Inventory management | Critical |
| P0 | Consumption recording | Critical |
| P0 | Forecasting engine | Critical |
| P0 | Shortage risk engine | Critical |
| P0 | Background worker reliability | Critical |
| P1 | Alerts and expiry monitoring | High |
| P1 | Blood requests | High |
| P1 | Availability matching | High |
| P1 | Transfer approval workflow | High |
| P1 | Operational dashboards | High |
| P2 | Network map | Medium |
| P2 | Analytics enhancements | Medium |
| P2 | SLM assistant | Medium |
| P2 | Advanced forecasting models | Medium |

**Priority interpretation:**

- P0: Required for the core MVP.
- P1: Required to demonstrate the complete coordination workflow.
- P2: Valuable enhancements that should not delay core functionality.

---

# 19. Critical Dependency Graph

```mermaid
flowchart TD
    A[Technical Research] --> B[Monorepo Foundation]
    B --> C[Database and Domain Models]
    C --> D[Authentication and Organizations]
    D --> E[Inventory Management]
    E --> F[Consumption Management]
    F --> G[Forecasting Engine]
    G --> H[Shortage Risk Engine]
    C --> I[Background Worker]
    I --> G
    H --> J[Alerts and Expiry Monitoring]
    E --> K[Availability Matching]
    H --> K
    K --> L[Transfer Coordination]
    J --> M[Dashboard and Analytics]
    L --> M
    G --> M
    M --> N[SLM Explanations]
    N --> O[Integration Testing]
    M --> O
    O --> P[Deployment and Demo]
```

The worker foundation is established early, but business-specific jobs are added as the corresponding modules become available.

---

# 20. Recommended Execution Strategy

## Build in vertical slices

Do not wait until every backend module is complete before starting frontend integration.

For each feature:

1. Define the data model.
2. Define the API contract.
3. Implement backend validation and business logic.
4. Implement the frontend workflow.
5. Add tests.
6. Verify the feature end to end.
7. Update documentation.

## Recommended first complete vertical slice

Build this first:

**Organization → User → Blood Unit → Inventory Dashboard**

This validates the basic architecture, authorization, database access, API contracts, and frontend integration before introducing forecasting complexity.

## Recommended second vertical slice

Build:

**Consumption → Forecast → Shortage Risk → Alert**

This proves BloodNet's primary predictive capability.

## Recommended third vertical slice

Build:

**Blood Request → Availability Match → Recommendation → Approval → Transfer**

This proves the network coordination capability.

---

# 21. Documentation and Engineering Workflow

Maintain two documentation areas:

## `./docs/`

Use for:

- Project overview.
- Product requirements.
- Architecture.
- Database design.
- API specifications.
- Feature specifications.
- Implementation plans.
- Deployment instructions.
- Development setup.
- Known limitations.

## `./spec/`

Use for verified technical findings and tested solutions.

Each specification should include:

- Descriptive title.
- Date.
- Technical context.
- Problem statement.
- Research or investigation.
- Chosen solution.
- Implementation details.
- Verification steps.
- Observed results.
- Limitations.
- References where applicable.

Do not record an assumption as a verified technical finding.

## Required Engineering Practices

- Keep changes scoped to the relevant module.
- Review existing code before modifying it.
- Avoid unnecessary dependencies.
- Maintain shared types and contracts.
- Validate external service responses.
- Keep business logic out of UI components.
- Use transactions or other concurrency-safe mechanisms where required.
- Never silently discard failed background jobs.
- Update documentation when architectural decisions change.
- Report what was implemented, tested, and left incomplete.

---

# 22. Final MVP Definition of Done

BloodNet MVP is complete when all the following are verified:

- [ ] Multiple organizations can be registered.
- [ ] Users can authenticate and access permitted features.
- [ ] Organization-level data isolation works.
- [ ] Individual blood component units can be managed.
- [ ] Inventory movements are auditable.
- [ ] Historical consumption can be recorded.
- [ ] Synthetic historical data can be loaded reproducibly.
- [ ] Forecasts can be generated and persisted.
- [ ] Forecast quality can be evaluated.
- [ ] Shortage risks are calculated using eligible, time-phased supply.
- [ ] Expiry is considered in availability calculations.
- [ ] Alerts are generated and persisted.
- [ ] Cross-organization matching works with validated rules.
- [ ] Blood requests can be created and tracked.
- [ ] Transfer recommendations require authorized human approval.
- [ ] Transfer operations update inventory consistently.
- [ ] Network and organization dashboards display persisted data.
- [ ] Worker recovery and idempotency are verified.
- [ ] SLM failure does not interrupt core operations.
- [ ] The end-to-end demonstration scenario passes.
- [ ] Documentation and known limitations are up to date.

---

# 23. Implementation Completion Standard

A module must not be marked complete merely because its interface exists or its API returns a successful response.

It is complete only when:

1. Its intended behavior is implemented.
2. Its data is persisted correctly.
3. Authorization is enforced.
4. Failure cases are handled.
5. Tests verify expected behavior.
6. Its integration with dependent modules works.
7. Documentation reflects the actual implementation.

**The primary engineering objective is to deliver a working predictive shortage-prevention and coordination system, not simply a collection of dashboards and CRUD screens.**
# BloodNet — Product Requirements Document (PRD)

**Document status:** Draft  
**Product:** BloodNet  
**Version:** 1.0  
**Product type:** AI-powered blood inventory intelligence and coordination platform  
**Initial target market:** Hospitals and blood banks in India  
**Delivery scope:** Hackathon MVP, designed for future expansion

---

# 1. Product Overview

## 1.1 Problem Statement

Hospitals and blood banks manage blood inventory independently, making it difficult to identify regional shortages before they become critical.

Blood demand fluctuates due to emergencies, seasonal patterns, scheduled procedures, accidents, and other factors. At the same time, blood components have limited shelf lives, and inventory may expire or remain underutilized at one facility while another facility experiences a shortage.

Existing inventory management and blood availability systems do not necessarily provide the predictive intelligence and coordinated decision-making required to address these challenges.

BloodNet aims to bridge this gap through a centralized network that connects hospitals and blood banks, monitors inventory, forecasts future demand, identifies potential shortages, and recommends coordinated resource allocation.

## 1.2 Product Vision

Build an intelligent, interconnected blood inventory network that helps healthcare organizations anticipate shortages, improve resource utilization, and coordinate blood availability before emergencies escalate.

## 1.3 Product Goals

1. Provide centralized visibility into blood inventory across participating organizations.
2. Forecast future blood demand using historical consumption and relevant demand patterns.
3. Identify potential shortages before inventory reaches critical levels.
4. Match potential blood availability across participating facilities using validated component-specific compatibility rules.
5. Generate actionable shortage alerts and transfer recommendations.
6. Reduce avoidable inventory expiry through expiry monitoring and stock-utilization insights.
7. Provide administrators with regional inventory and shortage-risk visibility.

## 1.4 Product Positioning

BloodNet is a predictive intelligence and coordination layer for blood inventory networks.

It is not intended to replace existing hospital information systems, blood bank management systems, laboratory screening processes, or clinical transfusion authorization workflows.

---

# 2. Target Users and Stakeholders

## 2.1 Primary Users

### Network Administrator
Manages the overall BloodNet network.

Responsibilities:
- Manage participating organizations.
- Monitor network-wide inventory and shortage risks.
- Review system activity and operational metrics.
- Manage organization access and platform configuration.

### Organization Administrator
Manages a hospital or blood bank within the network.

Responsibilities:
- Manage organization users.
- Configure organization details.
- Monitor local inventory and demand.
- Review alerts and recommendations.
- Approve authorized coordination requests.

### Inventory Operator
Responsible for maintaining inventory information.

Responsibilities:
- Register blood component units.
- Update unit availability and status.
- Record inventory movements.
- Record incoming and outgoing stock.
- Monitor expiry dates and stock levels.

### Medical Coordinator
Responsible for reviewing and coordinating blood availability.

Responsibilities:
- Review blood requests.
- Evaluate shortage alerts.
- Review potential supply matches.
- Initiate or approve transfer coordination.
- Track request and transfer status.

## 2.2 External Stakeholders

- Hospitals
- Blood banks
- Healthcare administrators
- Medical coordinators
- Authorized blood transportation personnel
- Healthcare network operators

---

# 3. Product Scope

## 3.1 MVP Scope

The initial release must demonstrate the complete predictive shortage management workflow across multiple simulated healthcare organizations.

The MVP includes:

1. Organization and user management.
2. Blood component inventory management.
3. Inventory movement tracking.
4. Historical consumption recording.
5. Blood demand forecasting.
6. Shortage risk identification.
7. Alert generation and management.
8. Cross-organization availability matching.
9. Transfer recommendations and approval workflow.
10. Network-wide dashboard and geographical visualization.
11. Inventory expiry monitoring.
12. AI-generated explanations and analytical assistance.

Synthetic data may be used for demonstration. All simulated records and illustrative predictions must be clearly identified as such.

## 3.2 Out of Scope for MVP

The following are not required for the initial release:

- Direct integration with hospital HIS/EMR systems.
- Direct integration with laboratory equipment.
- Automated transfusion authorization.
- Autonomous approval of blood transfers.
- Real-time GPS tracking of blood transportation.
- Automated donor recruitment.
- Mobile applications.
- Advanced national-scale healthcare integrations.
- Clinical diagnosis or patient-specific treatment recommendations.
- Production-grade regulatory certification.

These may be considered in future releases after appropriate validation and stakeholder review.

---

# 4. Core Product Modules

## 4.1 Authentication and Access Management

**Objective:** Provide secure access to the platform based on organizational roles.

### Functional Requirements

- Users must be able to log in securely.
- Each user must belong to an authorized organization, unless they are a network administrator.
- The system must support role-based access control.
- Organization users must only access data permitted by their organization and role.
- Network administrators may access authorized network-wide information.
- Administrative actions must be recorded in audit logs.

### Acceptance Criteria

- Unauthorized users cannot access protected resources.
- Users cannot access another organization's restricted inventory or operational data.
- Backend authorization must be enforced independently of frontend visibility.
- User actions involving sensitive operational data are auditable.

---

## 4.2 Organization Management

**Objective:** Maintain a centralized directory of participating hospitals and blood banks.

### Functional Requirements

- Create and manage organizations.
- Store organization name, type, address, geographical coordinates, and contact information.
- Support organization types such as hospital and blood bank.
- Assign organization administrators.
- Enable or disable participating organizations.
- Display organizations on the network dashboard and map.

### Acceptance Criteria

- Authorized administrators can create and update organizations.
- Organization records have unique identifiers.
- Disabled organizations cannot perform normal operational actions.
- Organization information is available to authorized network-level views.

---

## 4.3 Blood Inventory Management

**Objective:** Maintain accurate, traceable records of blood component availability.

### Functional Requirements

- Register individual blood component units.
- Store blood group and Rh factor.
- Track component type, such as:
  - Red Blood Cells (RBC)
  - Plasma
  - Platelets
- Store collection date and expiry date.
- Track screening and eligibility status.
- Track current storage location and organization.
- Track unit availability and operational status.
- Support inventory updates and movement history.
- Prevent duplicate unit registration.
- Maintain an auditable record of inventory changes.

### Inventory Statuses

The system should support statuses such as:

- Available
- Reserved
- Requested
- In Transit
- Issued
- Expired
- Discarded
- Quarantined

The exact state-transition rules must be defined and validated before implementation.

### Acceptance Criteria

- Every unit has a unique identifier.
- Inventory records are associated with an organization.
- Expired, quarantined, or otherwise ineligible units are excluded from available supply.
- Inventory updates are traceable.
- Aggregate inventory counts are derived from individual unit records rather than treated as the source of truth.
- Unauthorized users cannot modify inventory.

---

## 4.4 Inventory Movement Tracking

**Objective:** Maintain a reliable history of blood component movements and stock changes.

### Functional Requirements

- Record stock additions.
- Record stock removals.
- Record reservations and releases.
- Record transfers between organizations.
- Record issued, expired, discarded, and quarantined units.
- Store movement timestamps and responsible users.
- Maintain references to related requests or transfers.

### Acceptance Criteria

- Every inventory movement is recorded.
- Movement records cannot be silently overwritten.
- Inventory state remains consistent with recorded movements.
- Failed or interrupted operations do not produce partially applied transfers.

---

## 4.5 Consumption and Demand Data Management

**Objective:** Collect the historical data required for demand forecasting.

### Functional Requirements

- Record blood component consumption.
- Associate consumption with an organization.
- Store blood group, component type, quantity, and consumption timestamp.
- Support historical consumption data imports for demonstrations.
- Allow authorized users to review consumption trends.
- Distinguish actual consumption from simulated or manually estimated data.

### Acceptance Criteria

- Consumption records contain sufficient information for forecasting.
- Records are associated with the correct organization and component.
- Data sources and timestamps are retained.
- Invalid or incomplete records are rejected or flagged.

---

## 4.6 Predictive Demand Forecasting

**Objective:** Estimate future blood demand using historical consumption and relevant demand patterns.

### Forecasting Inputs

The forecasting engine should consider:

- Historical consumption.
- Current inventory context.
- Blood group.
- Blood component.
- Organization-level demand.
- Seasonal variations, where sufficient data exists.
- Historical demand spikes.
- Day-of-week and time-based patterns, where relevant.
- Regional demand patterns, where sufficient data exists.

### Functional Requirements

- Generate demand forecasts for supported blood groups and components.
- Support multiple forecast horizons:
  - Next 24 hours
  - Next 72 hours
  - Next 7 days
- Generate organization-level forecasts.
- Store forecast values and generation timestamps.
- Track the model version used.
- Store relevant forecast metadata and evaluation metrics.
- Allow forecasts to be regenerated when new data becomes available.
- Display forecast trends through charts.

### Forecasting Approach

The initial forecasting implementation should establish a measurable baseline using methods such as:

- Moving averages.
- Exponential smoothing.
- Other suitable statistical time-series methods.

More advanced models may be evaluated later.

Model evaluation must use time-based validation rather than random train/test splitting.

Recommended evaluation metrics:

- MAE
- RMSE
- WAPE
- Forecast bias
- Shortage detection precision and recall

### Acceptance Criteria

- Forecasts are generated for supported organization, blood group, component, and time horizon combinations.
- Forecast records identify when they were generated.
- Forecasts are distinguishable from actual consumption.
- The system does not present unvalidated forecasts as guaranteed outcomes.
- Missing or insufficient historical data is identified rather than silently treated as reliable.
- Forecasting continues to operate independently of the external SLM API.

---

## 4.7 Shortage Risk Assessment

**Objective:** Identify organizations and regions that may experience blood shortages.

### Functional Requirements

- Compare forecasted demand against eligible and time-phased supply.
- Consider current usable inventory.
- Consider reserved and committed units.
- Consider expiry dates.
- Consider incoming stock and pending transfers.
- Consider expected transfer arrival times.
- Identify potential shortages for each supported blood group and component.
- Assign risk levels.
- Generate shortage-risk records.
- Recalculate risk when relevant inventory or demand data changes.

### Risk Levels

The MVP may use the following risk classifications:

| Risk level | Meaning |
|---|---|
| Critical | A shortage is occurring or is expected imminently |
| High | Available supply is likely insufficient within the forecast horizon |
| Moderate | Inventory is approaching a defined shortage threshold |
| Low | Current projected supply is sufficient, but should be monitored |

Thresholds must be configurable and validated against the available data. They must not be presented as clinical standards.

### Acceptance Criteria

- Risk assessment considers eligible inventory rather than raw inventory totals.
- Expired and ineligible units are excluded.
- Reservations and incoming supply are accounted for.
- Risk records identify the affected organization, component, blood group, and forecast period.
- Each risk assessment includes its calculation timestamp and relevant forecast reference.
- Risk classifications are explainable through underlying data.

---

## 4.8 Intelligent Availability Matching

**Objective:** Identify potentially usable blood component availability across participating organizations.

### Functional Requirements

- Identify organizations with potentially available inventory.
- Match requests against component-specific compatibility rules.
- Consider unit expiry and eligibility.
- Consider current reservations and commitments.
- Consider organization location and transfer distance.
- Consider estimated transfer time where reliable data exists.
- Display possible source organizations.
- Rank candidate matches using relevant operational factors.
- Explain why a candidate was selected or excluded.

### Important Constraints

Compatibility must not be implemented using simplistic ABO/Rh matching alone.

Different blood components have different compatibility requirements. Clinical compatibility and eligibility rules must be obtained from validated domain sources and reviewed by qualified healthcare professionals.

BloodNet provides operational matching assistance. It does not authorize transfusions or replace clinical verification.

### Acceptance Criteria

- Ineligible units are excluded from candidate results.
- Matching considers component type and validated compatibility rules.
- Results show the source organization and relevant availability details.
- The system does not autonomously authorize clinical use.
- Matching decisions are traceable and explainable.

---

## 4.9 Alerts and Notifications

**Objective:** Notify relevant users when inventory or shortage conditions require attention.

### Alert Types

- Critical shortage alert.
- High shortage-risk alert.
- Low inventory alert.
- Approaching expiry alert.
- New blood request alert.
- Transfer request alert.
- Transfer status update.
- Forecast update.
- Inventory discrepancy alert.

### Functional Requirements

- Generate alerts based on configured conditions.
- Associate alerts with affected organizations and inventory categories.
- Assign alert severity.
- Display alerts in the application.
- Track read and unread status.
- Track alert creation and resolution.
- Prevent repeated processing of the same underlying event from creating duplicate alerts.
- Support notification delivery through an appropriate channel in future releases.

### Acceptance Criteria

- Relevant alerts are generated when defined conditions are met.
- Alerts identify the affected organization and blood component.
- Users can review and acknowledge alerts.
- Alert status is persisted.
- Duplicate event processing does not create duplicate logical alerts.

---

## 4.10 Blood Request and Transfer Coordination

**Objective:** Enable organizations to coordinate potential blood availability and transfers.

### Functional Requirements

- Create a blood availability request.
- Specify requesting organization, blood group, component, quantity, and required time.
- Track request status.
- Identify potential source organizations.
- Generate transfer recommendations.
- Allow authorized users to review and approve or reject recommendations.
- Record transfer details.
- Track transfer status.
- Update inventory only through authorized and validated workflow transitions.
- Maintain an audit trail.

### Suggested Request Statuses

- Pending
- Under Review
- Matched
- Approved
- Rejected
- Fulfilled
- Cancelled
- Expired

### Suggested Transfer Statuses

- Proposed
- Awaiting Approval
- Approved
- In Transit
- Received
- Cancelled
- Failed

### Acceptance Criteria

- Requests are associated with a requesting organization.
- Recommendations do not automatically move inventory.
- Only authorized users can approve transfers.
- Transfer state changes are recorded.
- Inventory is updated consistently at the appropriate transfer stages.
- Failed transfers do not leave units incorrectly marked as available or transferred.

---

## 4.11 Expiry and Waste Monitoring

**Objective:** Reduce avoidable losses caused by expired or underutilized blood components.

### Functional Requirements

- Monitor component expiry dates.
- Identify units approaching expiry.
- Display expiry-related inventory summaries.
- Generate expiry alerts.
- Identify potentially transferable stock before expiry.
- Consider component-specific storage and shelf-life rules.

### Acceptance Criteria

- Expired units are not counted as usable inventory.
- Approaching-expiry units are visible to authorized users.
- Expiry alerts are generated according to configured thresholds.
- Expiry-related recommendations do not override eligibility or compatibility checks.

---

## 4.12 Dashboard and Analytics

**Objective:** Provide an operational overview of inventory, demand, shortage risks, and coordination activity.

### Network Dashboard

The network administrator should be able to view:

- Total participating organizations.
- Network-wide inventory summaries.
- Blood group and component availability.
- Organizations with active shortage risks.
- Critical and high-priority alerts.
- Pending requests and transfers.
- Regional shortage-risk distribution.
- Recent network activity.

### Organization Dashboard

Organization users should be able to view:

- Local inventory.
- Inventory by blood group and component.
- Historical consumption.
- Forecasted demand.
- Shortage risk.
- Approaching expiry units.
- Active requests and transfers.
- Relevant alerts.

### Analytics

The system should support:

- Inventory trend charts.
- Consumption trend charts.
- Forecast-versus-actual comparisons.
- Shortage-risk trends.
- Expiry and wastage summaries.
- Organization-level comparisons for authorized users.

### Acceptance Criteria

- Dashboard data reflects persisted records.
- Users only see information permitted by their access level.
- Forecasted and actual values are visually distinguishable.
- Charts identify their time period and units.
- Empty or insufficient datasets are handled clearly.

---

## 4.13 Network Map

**Objective:** Visualize participating organizations and regional blood availability.

### Functional Requirements

- Display participating organizations on a geographical map.
- Show organization identity and type.
- Display authorized inventory summaries.
- Highlight organizations with shortage risks.
- Show potential source organizations for a shortage.
- Support selecting an organization to view relevant details.
- Display transfer routes or distances only when reliable geographical and routing data is available.

### Acceptance Criteria

- Map markers correspond to stored organization coordinates.
- Risk indicators reflect current persisted risk records.
- Users cannot access restricted organization details through map interactions.
- Missing geographical information is handled without breaking the map.

---

## 4.14 AI Assistant and Analytical Explanations

**Objective:** Make forecasting and operational insights easier to understand through natural-language explanations.

### Responsibilities

The external Small Language Model (SLM) API may be used for:

- Explaining why a shortage risk was generated.
- Summarizing inventory conditions.
- Explaining forecast trends.
- Summarizing regional supply and demand.
- Answering analytical questions using authorized platform data.
- Generating contextual operational recommendations from deterministic system results.

### Restrictions

The SLM must not:

- Calculate the authoritative numerical demand forecast.
- Override the forecasting model.
- Independently determine clinical compatibility.
- Authorize transfusions.
- Approve blood transfers.
- Invent inventory or consumption data.
- Present unsupported predictions as facts.

Numerical forecasts and risk calculations must come from deterministic forecasting and risk-assessment services.

### Acceptance Criteria

- AI explanations are grounded in actual platform data.
- The system distinguishes model-generated explanations from calculated results.
- Failure of the external SLM API does not interrupt inventory management or numerical forecasting.
- AI-generated content does not perform unauthorized operational actions.
- Analytical responses respect user permissions.

---

# 5. System Architecture Requirements

## 5.1 Architectural Overview

BloodNet will use a monorepo architecture with independently deployable applications and shared packages.

### Applications

| Application | Responsibility |
|---|---|
| `apps/web` | React-based user interface |
| `apps/server` | Management API and WebSocket endpoints |
| `apps/worker` | Independent background processing |
| `apps/ml` | Python-based forecasting services and model execution |

### Shared Packages

| Package | Responsibility |
|---|---|
| `packages/database` | Database access and schemas |
| `packages/types` | Shared TypeScript types |
| `packages/validators` | Input validation |
| `packages/config` | Shared configuration |
| `packages/api-client` | Frontend API client |
| `packages/ui` | Reusable UI components |
| `packages/contracts` | API and service contracts |

## 5.2 Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript |
| Styling | Tailwind CSS, shadcn/ui |
| Charts | Recharts |
| Maps | Leaflet |
| Backend | Node.js, TypeScript, Fastify |
| Database | MongoDB |
| Background processing | Independent Node.js worker |
| Forecasting | Python |
| Data processing | Pandas, NumPy |
| ML/statistics | Scikit-learn, Statsmodels |
| Optional advanced ML | XGBoost |
| AI explanations | External SLM API |
| Validation | Zod |
| API documentation | OpenAPI |
| Testing | Vitest and suitable Python testing tools |
| Monorepo | pnpm, Turborepo |

## 5.3 Background Processing Requirements

The worker must operate independently of the Management API.

Responsibilities include:

- Process persisted inventory and consumption events.
- Generate or refresh forecasts.
- Recalculate shortage risks.
- Generate alerts.
- Process coordination-related background tasks.
- Recover missed events.
- Retry transient failures.
- Track job execution status.

MongoDB-backed event and job records will be used for the initial implementation.

The system should use an outbox-style approach where required to keep business changes and corresponding events consistent.

MongoDB Change Streams may be used for low-latency processing, subject to deployment support. Scheduled reconciliation must provide a recovery mechanism for missed or delayed processing.

Redis and Kafka are not mandatory for the MVP.

## 5.4 Failure Isolation

The system should handle the following failure scenarios:

| Failure | Expected behavior |
|---|---|
| Frontend unavailable | Backend and worker continue operating |
| Management API unavailable | Worker can process previously persisted jobs and events |
| Worker unavailable | Inventory management remains available; forecasts and alerts may become stale |
| SLM API unavailable | Inventory, forecasting, and deterministic risk calculations continue |
| Forecasting service unavailable | Existing forecasts remain available with their timestamps; new forecasts are delayed |
| MongoDB unavailable | Database-dependent API and worker operations fail safely and recover when connectivity returns |

---

# 6. Data Requirements

## 6.1 Core Data Entities

The initial database model should support the following collections:

| Collection | Purpose |
|---|---|
| `organizations` | Participating hospitals and blood banks |
| `users` | User accounts and roles |
| `bloodUnits` | Individual blood component units |
| `inventoryMovements` | Inventory movement history |
| `consumptionRecords` | Historical blood consumption |
| `bloodRequests` | Organization blood requests |
| `predictions` | Forecast outputs |
| `shortageRisks` | Identified shortage risks |
| `alerts` | System alerts |
| `recommendations` | Matching and transfer recommendations |
| `events` | Persisted application events |
| `jobs` | Background job tracking |
| `auditLogs` | Security and operational audit history |

Additional collections may be introduced when implementation requirements justify them.

## 6.2 Data Integrity

- Every major record must have a unique identifier.
- Organization-owned records must include organization references.
- Timestamps must be stored consistently.
- Inventory changes must be traceable.
- Important state transitions must be validated.
- Data validation must happen at the API boundary and appropriate persistence boundaries.
- Sensitive data must not be exposed to unauthorized organizations.
- Synthetic data must be distinguishable from real operational data.

## 6.3 Data Sources

For the MVP, data may be:

- Manually entered.
- Imported from structured files.
- Generated synthetically for demonstrations.

Future versions may integrate with hospital and blood bank information systems.

---

# 7. Non-Functional Requirements

## 7.1 Security

- Authentication for protected endpoints.
- Backend-enforced role-based access control.
- Organization-level data isolation.
- Secure secret and API-key management.
- Input validation.
- Protection against unauthorized data modification.
- Audit logging for sensitive operations.
- Secure communication using HTTPS in deployed environments.

## 7.2 Reliability

- Persist important business events.
- Make background jobs retryable.
- Use idempotent processing for repeatable operations.
- Track failed jobs.
- Support recovery after worker restarts.
- Avoid inconsistent inventory states.
- Provide health checks for independent services.

## 7.3 Performance

The MVP should be designed to support:

- Multiple participating organizations.
- Frequent inventory updates.
- Asynchronous forecast generation.
- Concurrent dashboard access.
- Background processing without blocking normal API requests.

Performance targets should be established through testing rather than assumed. The project should record API latency, worker processing time, forecast execution time, and database query performance.

## 7.4 Scalability

- Keep the Management API and worker independently deployable.
- Keep forecasting logic separate from the TypeScript API.
- Use shared contracts between services.
- Avoid unnecessary service decomposition in the MVP.
- Allow future deployment of additional API and worker instances.
- Design event processing to support horizontal scaling without duplicate business effects.

## 7.5 Observability

The system should provide:

- Structured application logs.
- API health endpoints.
- Worker heartbeat and health information.
- Job execution status.
- Error tracking.
- Forecast generation history.
- Basic operational metrics.

---

# 8. User Interface Requirements

## 8.1 Main Navigation

The application should provide navigation for:

1. Dashboard
2. Inventory
3. Requests
4. Coordination
5. Predictions
6. Alerts
7. Network Map
8. Consumption
9. Analytics
10. Organizations
11. User Management
12. Settings

Navigation visibility must depend on the user's permissions.

## 8.2 General UI Requirements

- Responsive interface for desktop and tablet layouts.
- Consistent design system.
- Clear loading, success, error, and empty states.
- Data tables with search, filtering, and sorting where appropriate.
- Clear distinction between actual and predicted values.
- Visual severity indicators for shortage risks.
- Confirmation before consequential inventory or transfer operations.
- Clear timestamps for operational and forecast data.

---

# 9. Key User Workflows

## 9.1 Inventory Registration

1. Inventory operator logs in.
2. Opens the inventory section.
3. Registers a blood component unit.
4. Enters blood group, component, collection date, expiry date, and required eligibility information.
5. System validates the submitted information.
6. Unit is saved with its initial status.
7. Inventory summaries are updated.
8. The operation is recorded in the movement history and audit trail.

## 9.2 Shortage Prediction

1. Historical consumption data is available.
2. Inventory and consumption events are persisted.
3. Worker detects relevant changes or scheduled forecast execution.
4. Forecasting service generates future demand estimates.
5. Risk engine evaluates eligible supply against projected demand.
6. Shortage-risk records are persisted.
7. Relevant alerts are generated.
8. Dashboard and analytics display updated results.

## 9.3 Cross-Organization Matching

1. An organization has an identified shortage or creates a blood request.
2. System identifies potentially relevant supply across the network.
3. Matching engine applies validated component-specific compatibility and eligibility rules.
4. Candidate organizations are ranked using operational factors.
5. Medical coordinator reviews the results.
6. Authorized users initiate coordination.
7. Transfer recommendation is approved or rejected.
8. Approved transfer is tracked through its lifecycle.
9. Inventory records are updated through validated state transitions.

## 9.4 Expiry Monitoring

1. Worker evaluates inventory expiry dates.
2. Units approaching expiry are identified.
3. Expiry alerts are generated.
4. Authorized users review the affected inventory.
5. The system may identify potential transfer opportunities.
6. Any transfer follows the normal approval and inventory workflow.

---

# 10. MVP Demonstration Scenario

The hackathon demonstration should show a complete shortage-prevention workflow.

### Scenario

1. Register multiple simulated hospitals and blood banks.
2. Seed each organization with different blood group and component inventories.
3. Load historical consumption data.
4. Start the Management API and independent worker.
5. Generate initial demand forecasts.
6. Simulate an increase in O-negative demand at one hospital.
7. Run the forecasting pipeline again.
8. Identify a potential shortage.
9. Generate a shortage alert.
10. Identify another participating organization with potentially eligible available stock.
11. Generate a transfer recommendation.
12. Have an authorized coordinator review and approve the recommendation.
13. Update the relevant inventory and transfer status.
14. Show the updated shortage-risk and network dashboard.

### Demonstration Success Criteria

The demonstration is successful when:

- Multiple organizations are visible in the platform.
- Inventory is tracked at individual unit level.
- Historical consumption influences forecasts.
- A simulated demand increase changes the forecast.
- The risk engine identifies the resulting shortage.
- An alert is generated.
- The matching engine identifies a potentially eligible source.
- A human approval step is required.
- Inventory changes are traceable.
- The dashboard reflects the updated operational state.

All simulated inputs and outputs must be visibly labelled as simulated or illustrative.

---

# 11. Success Metrics

The MVP should measure product and technical performance using the following indicators.

| Category | Metric |
|---|---|
| Forecasting | MAE, RMSE, WAPE, forecast bias |
| Shortage detection | Precision, recall, detection lead time |
| Inventory | Inventory record accuracy and traceability |
| Expiry management | Units approaching expiry identified |
| Coordination | Time from request to recommendation |
| Alerts | Alert generation latency and duplicate rate |
| Reliability | Worker job success rate and recovery behavior |
| Performance | API latency and forecast execution time |
| Usability | Completion rate of key operational workflows |

No numerical performance target should be claimed until it has been measured against a defined test dataset and environment.

---

# 12. Release Plan

## Phase 1 — Foundation

- Monorepo setup.
- Shared TypeScript configuration.
- Database connection and data models.
- Authentication and authorization.
- Organization management.
- Base frontend layout.
- API documentation and validation.

## Phase 2 — Inventory Operations

- Blood unit registration.
- Inventory listing and filtering.
- Inventory status management.
- Inventory movement history.
- Consumption recording.
- Synthetic data seeding.

## Phase 3 — Predictive Intelligence

- Forecasting service.
- Historical consumption processing.
- Forecast persistence.
- Shortage risk engine.
- Expiry monitoring.
- Background worker and job tracking.

## Phase 4 — Network Coordination

- Cross-organization availability matching.
- Blood requests.
- Transfer recommendations.
- Approval workflows.
- Transfer status management.
- Alerts and notifications.

## Phase 5 — Analytics and Demonstration

- Network dashboard.
- Organization dashboard.
- Forecast charts.
- Network map.
- SLM-based explanations.
- End-to-end integration testing.
- Demonstration scenario.

---

# 13. Risks and Dependencies

| Risk | Impact | Mitigation |
|---|---|---|
| Insufficient historical data | Unreliable forecasts | Use baseline models, identify data gaps, label synthetic results |
| Incorrect compatibility logic | Potentially unsafe recommendations | Use validated component-specific rules and qualified clinical review |
| Inaccurate inventory records | Incorrect shortage calculations | Unit-level tracking, movement history, reconciliation |
| Expired or ineligible units included in supply | False availability | Eligibility-aware inventory calculations |
| Duplicate event processing | Incorrect alerts or inventory changes | Idempotency and unique event/job identifiers |
| Worker downtime | Delayed predictions and alerts | Persistent jobs, retries, heartbeat, reconciliation |
| SLM API outage | Missing AI explanations | Keep core numerical operations independent |
| Inconsistent transfers | Inventory discrepancies | Explicit approval and validated state transitions |
| Synthetic data mistaken for real data | Misleading results | Explicit source and simulation labels |

---

# 14. Assumptions and Open Decisions

The following decisions require confirmation or further domain research before production implementation.

1. **Clinical compatibility rules:** Exact compatibility and eligibility rules for each blood component must be sourced from authoritative clinical guidance and reviewed by qualified professionals.
2. **Storage conditions:** Temperature and storage-condition monitoring are not part of the initial MVP unless suitable data sources and hardware integrations are available.
3. **Transfer logistics:** Real transport time and route estimates require a reliable routing or logistics data source.
4. **Forecasting thresholds:** Risk thresholds must be calibrated using suitable historical or simulated data.
5. **Notification channels:** Email, SMS, WhatsApp, and push notifications require separate provider and delivery decisions.
6. **External integrations:** Hospital HIS, EMR, and existing blood bank systems are future integration candidates.
7. **Data governance:** Production deployment requires defined data ownership, retention, access, privacy, and regulatory requirements.
8. **Production validation:** Forecasts and operational recommendations require validation before being used in real healthcare operations.

---

# 15. Definition of Done

A feature is considered complete only when:

- Its requirements and expected behavior are clear.
- Implementation follows the agreed architecture.
- Input validation and authorization are implemented.
- Relevant error and empty states are handled.
- Required tests pass.
- Database changes and state transitions are verified.
- Relevant documentation is updated.
- No unverified behavior is presented as implemented.
- Known limitations are documented.

For features involving forecasting, shortage assessment, or availability matching, correctness must be evaluated against representative test cases, including edge cases.

---

# 16. Final Product Principle

BloodNet must prioritize **data accuracy, inventory traceability, reliable forecasting, explainable shortage detection, and human-controlled coordination**.

The system should help healthcare organizations make better-informed operational decisions. It must not replace clinical judgment, validated transfusion procedures, or authorized medical decision-making.

The MVP should demonstrate a complete, testable predictive shortage-prevention workflow while maintaining a clear path toward a reliable, scalable healthcare coordination platform.
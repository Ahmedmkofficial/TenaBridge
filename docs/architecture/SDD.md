# TenaBridge Software Design Document (SDD)

- **Status:** Architecture baseline — draft for team review
- **Version:** 0.1.0
- **Last updated:** 2026-11-05
- **Course:** Object-Oriented Software Engineering, Addis Ababa University
- **Repository:** `Ahmedmkofficial/TenaBridge`
- **Related issue:** [#8 — API Contracts, Domain Boundaries & Integration Sequence](https://github.com/Ahmedmkofficial/TenaBridge/issues/8)
- **API contract:** [OpenAPI specification](../api/openapi.yaml)

> This document defines the initial engineering baseline. It does not replace the submitted project proposal or clinical/legal review. Decisions affecting clinical behavior, pharmacy operations, privacy, or regulatory compliance require review by the team and relevant stakeholders.

## 1. Purpose and scope

TenaBridge is an offline-first community pharmacy network and medication-adherence platform for chronic care. It enables patients and authorized caregivers to manage medication information, submit refill requests, receive pharmacy bids, and reserve medication. Pharmacists respond to eligible requests and manage bid/reservation workflows. Authorized administrators and clinical officers access operational and adherence reports. Telegram is an optional notification and interaction channel.

This SDD defines:
- System architecture and component responsibilities.
- Backend module boundaries and dependency rules.
- API conventions and security requirements.
- Persistence, transaction, concurrency, and background-processing rules.
- Offline synchronization and real-time communication behavior.
- Developer ownership and integration responsibilities.

Out of scope are payment processing, physical delivery, pharmacy ERP/POS integration, automated diagnosis, and automated prescribing.

## 2. Architecture decisions

| Concern | Selected decision |
|---|---|
| Architecture style | Modular monolith |
| Web client | Next.js App Router, React, TypeScript |
| API | Node.js, Express.js, TypeScript |
| API style | Versioned REST API under `/api/v1` |
| Validation | Zod at external input boundaries |
| Database | PostgreSQL |
| ORM | Prisma |
| Real-time updates | Socket.IO, supplementary to REST |
| Background work | Separate Node.js worker |
| Async delivery | Transactional outbox persisted in PostgreSQL |
| Testing | Jest or the team-approved compatible test runner, Supertest for HTTP integration |
| Monorepo | pnpm workspaces and Turborepo |

### 2.1 Why modular monolith

The domain has tightly related transactions, especially bid acceptance, stock allocation, and reservation. A modular monolith keeps these operations within one deployable API and one database transaction boundary. It also reduces deployment and distributed-systems overhead for the current team and project timeline.

Modules have explicit ownership and interfaces. Modularity is enforced through code organization and dependency rules, not separate microservice deployments.

### 2.2 High-level component diagram

```mermaid
flowchart LR
  Patient[Patient PWA]
  Pharmacy[Pharmacist and Caregiver UI]
  Admin[Admin and Clinical Dashboard]
  Telegram[Telegram Bot]

  WebAPI[Express API]
  Worker[Background Worker]
  DB[(PostgreSQL)]
  Socket[Socket.IO]
  TGAPI[Telegram API]

  Patient -->|HTTPS REST| WebAPI
  Pharmacy -->|HTTPS REST| WebAPI
  Admin -->|HTTPS REST| WebAPI
  Telegram -->|Webhook / API| WebAPI
  WebAPI <--> DB
  WebAPI --> Socket
  Socket --> Patient
  Socket --> Pharmacy
  Socket --> Admin
  DB -->|Outbox and scheduled records| Worker
  Worker --> DB
  Worker --> TGAPI
```

REST is the authoritative command/query interface. Socket.IO is a notification channel and must never be treated as the authoritative record of a state change.

## 3. Application structure

### 3.1 Monorepo responsibilities

| Path | Responsibility |
|---|---|
| `apps/web` | Next.js user interfaces and PWA |
| `apps/api` | Express HTTP API, application services, authorization, Socket.IO gateway |
| `apps/worker` | Outbox delivery, expiry jobs, retries, scheduled work |
| `packages/shared` | Stable cross-app contracts and shared domain primitives where genuinely shared |
| `packages/config` | Shared TypeScript/lint/build configuration |
| `infrastructure/docker` | Local infrastructure definitions |
| `docs/architecture` | SDD, diagrams, and architecture guidance |
| `docs/api` | OpenAPI and API conventions |
| `docs/decisions` | Architecture Decision Records |

### 3.2 API module layout

Each domain module follows this pattern:

```text
modules/<domain>/
  <domain>.routes.ts
  <domain>.controller.ts
  <domain>.service.ts
  <domain>.repository.ts
  <domain>.schema.ts
  <domain>.types.ts
  <domain>.test.ts
```

- **Routes:** URL registration and middleware composition.
- **Controllers:** HTTP parsing and response mapping only.
- **Services:** business rules and orchestration.
- **Repositories:** Prisma persistence queries.
- **Schemas:** Zod request validation.
- **Types:** module-specific contracts.
- **Tests:** unit and integration behavior.

Controllers must not contain business rules. Frontend components must not query Prisma or PostgreSQL. Domain services must not send Telegram messages directly.

### 3.3 Initial API modules

- `auth` and `users`
- `pharmacies`
- `medications`
- `adherence`
- `refill-requests`
- `bids`
- `reservations`
- `inventory`
- `reports`
- `notifications`

A module may be split into additional internal files as it grows, but public contracts remain explicit.

## 4. Dependency and ownership rules

| Owner | Implementation responsibility |
|---|---|
| Abiy | Authentication, sessions, user management, authorization middleware |
| Abnet | Admin dashboard and clinical reporting frontend |
| Ahmed | Refill requests, bids, reservation business logic and API |
| Ethan | Patient PWA |
| Gabriella | PostgreSQL, Prisma schema/migrations, Docker and infrastructure |
| Hale | Pharmacist and caregiver frontend |
| Hilina | Telegram bot and notification integration |

Cross-module collaboration does not transfer ownership. Domain owners define business requirements and API needs. Gabriella owns canonical schema and migration implementation. Backend owners own their domain services and repository behavior. Frontend owners consume documented API contracts.

## 5. API design standards

### 5.1 Base URL and versioning

All application endpoints are under `/api/v1`. Breaking contract changes require a versioning decision and migration plan.

### 5.2 HTTP conventions

- `GET`: retrieve a resource or collection.
- `POST`: create a resource or execute a command.
- `PATCH`: partially update a resource.
- `DELETE`: revoke or remove a resource where deletion is permitted.

Use HTTP status codes consistently: 200, 201, 204, 400, 401, 403, 404, 409, 422, 429, 500, and 503.

### 5.3 Response envelope

Successful responses use `{ "data": ..., "meta": { "requestId": "..." } }`. Paginated responses include page, limit, total, and totalPages in meta.

Errors use `{ "error": { "code": "...", "message": "...", "details": [], "requestId": "..." } }`. Never expose stack traces, SQL, secrets, or internal exception details to clients.

### 5.4 Validation and idempotency

All external input is validated at the API boundary with Zod. State-changing commands that may be retried by offline clients must support an `Idempotency-Key`. The key is scoped to the authenticated principal and operation; persist the key, request fingerprint, and outcome for a documented retention period. Reusing a key with a different request fingerprint returns HTTP 409.

### 5.5 API documentation

The OpenAPI document at `docs/api/openapi.yaml` is the shared contract source. Update it in the same PR as any externally observable API contract change. The implementation must conform to the contract; undocumented breaking behavior is not allowed.

## 6. Authentication and authorization

### 6.1 Authentication mechanism

Use server-managed sessions with an opaque, high-entropy session secret in a `Secure`, `HttpOnly`, appropriately configured `SameSite` cookie. Persist only a cryptographic hash of the session secret. Enforce expiration, revocation, rotation where applicable, and secure logout.

For browser state-changing requests, enforce CSRF protection. Configure CORS with an explicit allowlist; do not use wildcard origins with credentials. Cookie domain and SameSite settings must be selected for the actual deployment topology.

### 6.2 Roles

The initial role vocabulary is:
- `PATIENT`
- `CAREGIVER`
- `PHARMACIST`
- `ADMINISTRATOR`
- `CLINICAL_OFFICER`
- `SUPER_ADMINISTRATOR`

Roles do not automatically grant access to every record. Enforce resource-level authorization in backend services/repositories. A caregiver must have an explicit, active patient-caregiver relationship and the requested action must be within the granted scope. A Telegram chat identifier is never proof of identity or authorization.

Super-administrator privileges do not automatically imply clinical authority.

### 6.3 Security requirements

- Hash passwords using a modern password-hashing algorithm and reviewed parameters.
- Rate-limit authentication and sensitive endpoints.
- Use generic login failure messages.
- Do not log passwords, session secrets, prescription contents, or sensitive health data.
- Validate webhook secrets and use HTTPS for Telegram webhooks.
- Apply least privilege to database and runtime credentials.
- Keep secrets in environment/secret management, never in Git.
- Maintain security audit events for sensitive administrative and account actions.

## 7. Persistence and data ownership

PostgreSQL is the system of record. Prisma is the standard data-access layer. Gabriella maintains the canonical Prisma schema and migration history after review with affected domain owners.

Database design must include appropriate:
- Primary and foreign keys.
- Unique constraints and indexes.
- Referential actions and nullability.
- Created/updated timestamps and server-side deadline handling.
- Constraints that protect invariants even when application code has defects.

Frontend applications and the Telegram bot must not connect directly to PostgreSQL.

## 8. Critical business transaction: bid acceptance

Accepting a valid pharmacy bid creates a time-limited reservation immediately. There is no separate pharmacist confirmation step after patient acceptance. The pharmacy commits its bid terms and stock availability when submitting the bid.

Within one Prisma transaction, the service must:
1. Confirm the request is open and the bid belongs to it.
2. Confirm the bid has not expired using server/database time.
3. Confirm the patient is authorized to accept the bid.
4. Atomically allocate the required stock using a conditional update or appropriate row lock.
5. Create the reservation with its expiry deadline.
6. Transition the bid and refill request to the correct states.
7. Insert an outbox event.

If any operation fails, the transaction rolls back. Concurrent acceptance must never reserve more stock than is available. Optimistic version checking alone is not sufficient unless combined with an atomic stock condition or lock.

All state-changing commands must be idempotent. The API validates deadlines itself; the worker is not the enforcement mechanism for expiry.

## 9. Reservation lifecycle and background processing

The initial lifecycle is:

```mermaid
stateDiagram-v2
  [*] --> REQUEST_OPEN
  REQUEST_OPEN --> BID_RECEIVED
  BID_RECEIVED --> RESERVED: Patient accepts valid bid
  BID_RECEIVED --> BID_EXPIRED
  RESERVED --> DISPENSED: Pickup verified
  RESERVED --> EXPIRED: Hold deadline reached
  RESERVED --> CANCELLED: Authorized cancellation
  EXPIRED --> [*]
  CANCELLED --> [*]
  DISPENSED --> [*]
```

The exact transition matrix, allowed actors, and cancellation/refund/stock-release policies must be finalized with domain owners before production implementation.

The separate worker processes:
- Expired reservations and stock release.
- Bid expiry.
- Transactional outbox events.
- Notification delivery and retry.
- Approved scheduled adherence/reporting work.

Jobs must be idempotent and safe under duplicate execution. Database state transitions, not in-memory timers, determine whether a job has already completed.

Do not decrement patient medication inventory merely because a dose was scheduled. Expected consumption and confirmed consumption are distinct. Dose events must be explicit, and inventory changes must follow an approved medication-unit model.

## 10. Transactional outbox and notifications

When a business transaction needs to publish an event, insert the outbox record in the same database transaction as the business change. The worker claims pending events, delivers them, and records attempts/results.

Outbox consumers must tolerate retries. Delivery is at-least-once; consumers use stable event IDs and idempotency to avoid duplicate effects where possible. Do not claim exactly-once delivery to external services.

Telegram is an optional channel. Default messages must not include diagnosis, prescription images, or sensitive medication details. Messages should provide minimal notification content and a secure link back to the PWA.

## 11. Real-time communication

Socket.IO supplements REST:
- Authenticate socket connections using the same session identity.
- Authorize room membership server-side.
- Emit minimal event payloads; clients fetch current resource state through REST.
- Do not broadcast private patient information to broad sub-city or global rooms.
- Clients must recover from missed socket events by refetching authoritative state.

A successful socket emit is not proof that a business transaction succeeded.

## 12. Offline-first client behavior

The PWA may cache approved, previously synchronized data and queue supported commands while offline.

Requirements:
- Clearly label cached/stale data.
- Persist queued commands with unique idempotency keys.
- Synchronize when connectivity returns.
- Do not show a queued command as completed before server confirmation.
- Surface conflicts for user resolution; do not silently overwrite server state.
- Revalidate permissions and business rules on the server at synchronization time.
- Protect sensitive local data and avoid caching data beyond the user's authorization or the approved retention policy.

The initial offline scope must be explicitly documented per feature. Not every operation should be available offline.

## 13. Error handling, logging, and observability

- Generate a request ID for each HTTP request and propagate it to logs and error responses.
- Use centralized error middleware.
- Distinguish validation, authentication, authorization, not-found, conflict, and unexpected errors.
- Use structured logs with sensitive fields redacted.
- Record job attempts and failures.
- Provide health/readiness checks that do not disclose secrets or internal topology.
- Avoid logging prescription images, raw health records, passwords, cookies, or tokens.

## 14. Testing strategy

| Test level | What it verifies |
|---|---|
| Unit | Domain services, validation, state transitions, authorization decisions |
| API integration | Routes, middleware, persistence, HTTP status/error contracts |
| Database integration | Constraints, transactions, rollback, migration correctness |
| Concurrency | Competing bid acceptance and stock allocation |
| Worker | Retry, duplicate execution, expiry, outbox processing |
| Frontend | Loading, empty, error, offline, and role-specific flows |
| End-to-end | Patient-to-pharmacy request, bid, reservation, and pickup journeys |

Critical reservation tests must run against PostgreSQL, not only mocked repositories or SQLite. CI must run formatting, lint, typecheck, tests, and build.

## 15. Deployment topology

Initial deployment may use separate processes/containers for:
1. Next.js web application.
2. Express API.
3. Background worker.
4. PostgreSQL database.

The API and worker share the database but have separate process lifecycles and least-privilege runtime configuration. The worker must not be embedded in the API process in a way that creates duplicate schedulers when the API scales.

Local development should use documented environment variables and Docker Compose for PostgreSQL. Production hosting, backup, monitoring, TLS termination, and data residency decisions require a separate deployment review.

## 16. Open decisions and review gates

The following are not silently assumed to be settled:
- Exact clinical adherence definitions and dose-event rules.
- Medication units, packaging, and stock conversion rules.
- Prescription verification and retention requirements.
- Pharmacy stock reservation and release policy.
- Session lifetime, cookie domain, CSRF strategy, and deployment origins.
- Offline persistence technology and exact offline-supported actions.
- Notification templates, delivery retention, and Telegram privacy approval.
- Legal/regulatory requirements for pharmacy workflows and sensitive health data.
- Reporting access, aggregation, and de-identification rules.

Affected owners must resolve these before implementing dependent behavior. Record accepted architectural changes as ADRs.

## 17. Definition of architecture readiness

Architecture is ready for feature implementation when:
- API request/response contracts and authorization requirements are documented.
- Database ERD and data dictionary have been reviewed by domain owners.
- Reservation state transitions and concurrency invariants are agreed.
- Offline behavior is scoped per client feature.
- Environment and local setup instructions are reproducible.
- Cross-module dependencies and ownership are understood.

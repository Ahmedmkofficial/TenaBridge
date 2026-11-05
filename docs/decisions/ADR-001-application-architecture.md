# ADR-001: TenaBridge Application Architecture

- **Status:** Proposed baseline for team review
- **Date:** 2026-11-05
- **Decision owners:** Project technical lead and domain owners
- **Related:** [SDD](../architecture/SDD.md), [OpenAPI](../api/openapi.yaml), [Coordination issue #8](https://github.com/Ahmedmkofficial/TenaBridge/issues/8)

## Context

TenaBridge is a seven-developer academic project with tightly coupled workflows across patients, caregivers, pharmacies, reservations, adherence reporting, and notifications. The submitted proposal specifies Next.js/React, Node.js/Express, PostgreSQL, Prisma, Socket.IO, and scheduled background work.

The reservation workflow requires atomic updates across bid state, request state, stock allocation, reservation creation, and notification event recording. Offline clients also require retry-safe commands and clear synchronization behavior.

## Decision

Adopt the following baseline:

1. Modular monolith for the backend.
2. Express.js + TypeScript API.
3. Next.js App Router + React + TypeScript web/PWA.
4. PostgreSQL + Prisma as the persistence stack.
5. Versioned REST API under `/api/v1`.
6. Socket.IO for supplementary real-time notifications.
7. Separate Node.js worker for scheduled jobs and outbox delivery.
8. PostgreSQL-backed transactional outbox.
9. Zod validation at external input boundaries.
10. Server-managed opaque sessions in secure HttpOnly cookies for browser authentication.
11. Domain modules with explicit ownership; no direct frontend or Telegram database access.

## Consequences

### Positive
- Preserves alignment with the submitted proposal.
- Keeps critical business transactions within one database transaction boundary.
- Reduces distributed deployment and operational complexity.
- Provides clear ownership boundaries across the team.
- Supports offline retry and asynchronous notification delivery.

### Trade-offs
- Module boundaries must be actively maintained to avoid a tightly coupled monolith.
- A separate worker requires safe job claiming, retry, and idempotency.
- Cookie-based sessions require deliberate CSRF, CORS, and deployment-origin configuration.
- PostgreSQL-backed jobs/outbox require operational monitoring and cleanup policies.

## Rejected alternatives

- **Microservices:** rejected for the current scope due to distributed transaction, deployment, and operational overhead.
- **NestJS:** rejected because the submitted proposal specifies Express.js and the team has agreed to retain it.
- **JWT in browser local storage:** rejected as the default browser authentication approach due to token exposure and revocation concerns.
- **Redis/BullMQ at project start:** deferred because PostgreSQL-backed outbox and scheduled polling meet current needs with fewer infrastructure dependencies.
- **Socket.IO as the source of truth:** rejected; persistent state and REST remain authoritative.

## Review conditions

Revisit this ADR only if a demonstrated technical limitation, security review, or stakeholder requirement justifies a change. Any change must be documented, reviewed by affected owners, and reflected in the SDD and API contract.

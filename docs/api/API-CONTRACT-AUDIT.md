# OpenAPI Contract Audit

- **Status:** Initial manual audit — findings for team review
- **Audited version:** `docs/api/openapi.yaml` on `docs/shared-architecture-baseline`
- **Related pull request:** [#9 — Establish shared architecture and API contract baseline](https://github.com/Ahmedmkofficial/TenaBridge/pull/9)
- **Related coordination issue:** [#8 — Agree API Contracts, Domain Boundaries & Integration Sequence](https://github.com/Ahmedmkofficial/TenaBridge/issues/8)
- **Audit date:** 2026-11-05

> This document records contract gaps and consistency risks. It does not approve clinical rules, database design, or another developer's implementation. Proposed endpoint areas must be reviewed by their domain owners before being added to the OpenAPI contract.

## 1. Executive summary

The current OpenAPI file is a useful initial contract for authentication, profile updates, refill requests, bids, reservations, and notification listing. It is not yet sufficient for parallel feature implementation because several workflows referenced by the SDD and domain state machines have no corresponding API boundary.

The audit is a manual review of the current YAML and related architecture documents. No OpenAPI parser, linter, or generated-client validation has been run as part of this audit.

## 2. Findings

| ID | Area | Finding | Impact | Suggested owner for contract review |
|---|---|---|---|---|
| API-01 | Refill requests | No command is defined to cancel a request before reservation. | Patient PWA and API cannot agree on the cancellation flow. | Ahmed, Ethan |
| API-02 | Medication catalogue | Refill creation requires `medicationId`, but no medication search/detail contract is defined. | Patient and pharmacist clients lack a shared medication reference contract. | Ahmed, Ethan, Hale; Gabriella for persistence feasibility |
| API-03 | Prescription references | Refill creation accepts `prescriptionReferenceId`, but no upload, metadata, access, or lifecycle contract defines how that reference is created or retrieved. | The field cannot be implemented consistently by clients and API. | Ahmed, Ethan, Hale; Gabriella for storage metadata |
| API-04 | Pharmacy discovery | No contract defines how eligible pharmacies discover open requests in their service area. | Pharmacist portal cannot reliably discover work. | Hale, Ahmed |
| API-05 | Pharmacy stock | Bid submission exists, but the contract does not define how stock/availability is represented or validated before a bid is offered. | Bid UI and reservation engine may make incompatible assumptions. | Hale, Ahmed; Gabriella for persistence constraints |
| API-06 | Bid lifecycle | State machine includes decline and withdrawal, but no corresponding commands are defined. | Documented transitions cannot be invoked through the API. | Ahmed, Hale |
| API-07 | Bid visibility | `GET /refill-requests/{requestId}/bids` says only “visible to the authenticated user”; patient and pharmacist visibility rules are not explicit. | Risk of exposing competing bids or request/patient information to the wrong actor. | Ahmed, Abiy, Hale |
| API-08 | Reservation fulfilment | No command is defined for pharmacist pickup verification and dispensing. | Reservation cannot reach the documented `DISPENSED` state through the API. | Ahmed, Hale |
| API-09 | Reservation policy | Cancellation is present, but actor-specific permissions, failed prescription verification, and release reasons are not represented in the contract. | Different clients may implement conflicting cancellation behavior. | Ahmed, Hale; clinical/client review where applicable |
| API-10 | Adherence | No API contract exists for retrieving a patient's medication schedule/history or recording a patient-confirmed dose event. | Patient PWA and clinical reporting cannot integrate against a stable adherence boundary. | Abnet, Ethan; clinical/client review |
| API-11 | Reporting | No report/query contract defines available metrics, filters, aggregation, or role scope. | Admin/clinical dashboard cannot align with backend data access. | Abnet, Abiy; clinical/client review |
| API-12 | Notifications | Notification listing exists, but mark-as-read and delivery-preference behavior are not defined. | Clients cannot synchronize notification read state; Telegram preferences remain unclear. | Hilina, Abiy, relevant client owners |
| API-13 | Real-time events | Socket.IO is described architecturally, but no event catalogue defines event names, payloads, audience, ordering, or REST recovery behavior. | Frontend and notification integrations may implement incompatible event listeners. | Hilina, Ahmed, Ethan, Hale, Abnet |
| API-14 | Caregiver access | The role list includes CAREGIVER, but no contract exposes or manages patient-caregiver relationships or scopes delegated actions. | Caregiver clients cannot determine which patient resources they may access. | Abiy, Hale, Ethan |
| API-15 | Authentication/CSRF | `POST /auth/logout` is cookie-authenticated but does not declare the CSRF header used by other state-changing operations. | Inconsistent CSRF contract. | Abiy |
| API-16 | Idempotency | State-changing commands mostly require an idempotency key, but the contract does not define key scope, retention, replay response, or behavior when the same key is reused with a different body. | Offline retries and network retries may produce ambiguous results. | Ahmed, Abiy, Hilina; all command owners |
| API-17 | Numeric precision | Bid prices and quantities are represented as JSON numbers without a stated precision/unit convention. | Clients and persistence layer may round currency or quantities differently. | Ahmed, Hale, Gabriella |
| API-18 | Pagination | Bid listing uses `ResponseMeta` instead of `PaginationMeta`, unlike other list endpoints. | Inconsistent list response shape. | API contract coordination |
| API-19 | Path parameter declaration | `requestId` is declared at the path level and repeated on the POST operation for the same path. | Redundant parameter declaration; simplify to one shared declaration. | API contract coordination |
| API-20 | Error coverage | Several operations do not document all expected conflict, rate-limit, or validation outcomes. | Client error handling may differ across modules. | Each operation owner |

## 3. Cross-module API areas required before implementation

The following are contract areas, not implementation assignments:

1. **Identity and delegated access**
   - Current user and role information.
   - Patient-caregiver relationship visibility and delegated action scope.
   - Pharmacy membership/identity needed to authorize pharmacist actions.

2. **Medication and prescription references**
   - Medication search/detail fields needed by refill creation.
   - Prescription reference creation and authorized retrieval.
   - No clinical prescribing or dose calculation rules should be invented in this API audit.

3. **Refill and pharmacy workflow**
   - Patient request creation, listing, detail, and cancellation.
   - Pharmacy discovery of eligible open requests.
   - Bid submission, listing, decline, and withdrawal.
   - Accept bid and create reservation.
   - Reservation lookup, cancellation/expiry outcome, pickup verification, and dispensing.
   - Stock availability contract sufficient to explain bid validity; database representation remains Gabriella's responsibility.

4. **Adherence and reporting**
   - Read medication schedule and adherence history.
   - Record explicit patient-confirmed dose events.
   - Define report queries, metric names, filters, and role-based visibility.
   - Clinical definitions must be reviewed by the relevant clinical/client stakeholders.

5. **Notifications and real-time updates**
   - List and mark notifications read.
   - Define event catalogue and event audience.
   - Define Telegram linking/preferences and notification-safe content separately from core clinical data access.

## 4. Contract consistency corrections

These are documentation-level corrections that do not decide domain policy:

- Remove the repeated `requestId` parameter from the operation-level parameter list where it is already declared at path level.
- Add the CSRF requirement to cookie-authenticated logout, subject to Abiy's security review.
- Use `PaginationMeta` for paginated bid lists.
- Document a consistent idempotency contract: key scope, replay behavior, retention window, and conflicting-body behavior.
- Document stable error codes for validation, authorization, conflict, rate limiting, and unexpected server failures.
- Define currency and quantity precision/units before fixing the wire representation of prices and stock quantities.
- Specify authorization per operation, not only as “visible to the authenticated user”.
- Document Socket.IO as a delivery mechanism only; clients must recover authoritative state through REST.

## 5. Ownership and review boundaries

| Domain | Contract reviewer | Implementation owner |
|---|---|---|
| Authentication, roles, caregiver delegation | Abiy | Abiy |
| Refill, bids, reservation, stock-hold commands | Ahmed | Ahmed |
| Patient PWA workflows and offline behavior | Ethan | Ethan |
| Medication/adherence reporting and dashboard queries | Abnet | Abnet |
| Pharmacy and caregiver portal workflows | Hale | Hale |
| Telegram linking, notification preferences, delivery events | Hilina | Hilina |
| Data model feasibility, constraints, migrations, infrastructure | Gabriella | Gabriella |

Gabriella owns the ERD, data dictionary, Prisma schema, migrations, and database infrastructure. This audit does not create or replace those deliverables. Domain owners should supply data requirements and constraints to her.

## 6. Decisions that must remain open until owner review

- Exact medication catalogue fields, canonical units, and packaging conversions.
- Prescription upload format, storage location, access policy, retention, and verification requirements.
- Pharmacy discovery rules and sub-city eligibility.
- Stock freshness and the source of pharmacy availability.
- Bid pricing precision, validity, and hold policy.
- Who can decline/withdraw bids and cancel reservations at each stage.
- Pickup verification and failed-verification outcomes.
- Adherence definitions, dose schedule semantics, and report calculations.
- Caregiver delegation scope and revocation behavior.
- Telegram linking, privacy, notification templates, and delivery preferences.
- Idempotency retention and retry semantics.
- Socket.IO event names, payloads, and audience.

## 7. Recommended audit sequence

1. Resolve API-19 and API-18 as mechanical consistency fixes.
2. Review identity and caregiver authorization with Abiy.
3. Review refill, bid, and reservation commands with Ahmed and Hale.
4. Review medication/prescription and adherence/reporting boundaries with the relevant owners.
5. Review notification, Telegram, and Socket.IO events with Hilina and affected clients.
6. Ask Gabriella to validate only the resulting data requirements against her ERD/schema design.
7. Update OpenAPI after the relevant owners approve their contract sections.
8. Run an OpenAPI 3.1 parser/linter and review generated-client compatibility before marking the contract ready.

## 8. Readiness status

**Not ready for implementation as a complete cross-module contract.**

The existing authentication and refill/bid/reservation endpoints can be reviewed in parallel, but dependent features should not invent missing endpoint shapes independently. This audit should be reviewed by the listed owners before the OpenAPI document is expanded.

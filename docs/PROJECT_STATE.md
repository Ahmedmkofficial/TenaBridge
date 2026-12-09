# TenaBridge — Project State (single source of truth)

Version 2.1 · 9 Dec 2026 · Status: **Sprint 1 Implemented & Verified (`feat/sprint1`)**

Paste this file at the start of any new AI chat. Update `docs/planning/PROGRESS.md` after every work session.

---

## 1. What we are building

TenaBridge helps people in Addis Ababa who take long-term medication to (a) find which nearby pharmacy actually has their medicine in stock and at what price, (b) reserve it before travelling (Sprint 2), and (c) track doses and refills (Sprint 2). Caregivers can follow adherence with patient consent, and programme managers see aggregated reports (Sprint 2+).

Root problem (from the 5-Whys): there is no shared, real-time view of pharmacy stock, so patients search by phone and walking. This is an information-visibility failure that software can fix.

Out of scope overall: online payment, delivery, diagnosis/prescribing/telemedicine, native apps, national health system integration, full pharmacy ERP/POS.

**Sprint 1 scope (implemented):** Patient authentication & registration, medicine search across verified pharmacies, offer comparison (price, available stock, sub-city filter, optional Haversine distance), and pharmacist inventory management (list, filter, price & stock updates with validation and audit ledger).

## 2. Decisions (approved unless marked otherwise)

| ID | Decision | Why |
|----|----------|-----|
| D-01 | **Inventory search + reservation** replaces reverse-bidding. Pharmacies keep simple stock counts and prices; patients search (Sprint 1) and reserve (Sprint 2). | Directly fixes the visibility gap; instant results; buildable iteratively. |
| D-02 | **Instant reserve + Prescription Vault (Sprint 2).** Schema and OpenAPI contract are in place; endpoints and UI are deferred from Sprint 1. | Keeps Sprint 1 focused on verified search and stock management. |
| D-03 | Hold time default **24 h** (`reservation.holdHours`); max **2 active reservations per patient** (`reservation.maxActivePerPatient`). | Stops stock hoarding without needing approval. Stored in `system_settings`. |
| D-04 | **PostgreSQL only.** Transactional outbox table (`outbox_events`) and worker (`apps/worker`) remain scaffolded for Sprint 2 notifications/expiry. **No Redis** unless an ADR approves it. | Matches repo rule; fewer moving parts. |
| D-05 | Auth: short-lived JWT access token (15 min) kept **in memory** on the web client + rotating refresh token in an `httpOnly`, `SameSite=Lax` cookie, stored SHA-256 hashed in `RefreshToken`. Passwords hashed with Argon2id. | Immediate revocation on logout/reuse; avoids `localStorage` token exposure. |
| D-06 | **i18n from day one.** Web PWA defaults to `en` (English) on first visit and supports `am` (Amharic) via cookie-backed `LanguageSwitcher` (synced to `PATCH /api/v1/auth/me` when signed in). Database/shared schema fallback `User.preferredLocale` remains `"am"` for backward compatibility. | Meets Sprint 1 English-first UX while preserving full Amharic support and existing shared contracts. |
| D-07 | **One responsive PWA**, not two apps. Patient UI is mobile-first (360px+); pharmacist UI is desktop-first (1280px) while remaining usable on mobile (360px). Light, Dark, and System themes supported. | Android + iOS + PC from one codebase. |
| D-08 | **Fair ranking.** Search results sort only by `distance`, `price`, or `availability`. No paid placement, no pharmacy-size bias. | Fairness; avoids "pay to win". |
| D-09 | **Privacy.** Telegram/push text never contains medicine names or diagnoses. No PII or tokens in logs. | Health data protection. |
| D-10 | Money = ETB `Decimal(10,2)`. Time stored in UTC. IDs = UUID. API prefix `/api/v1` (with `/health` and `/api/v1/health`). | Consistency. |

## 3. Open decisions (Sprint 2+ / product)

- O-01 Final hold duration (24 h vs 5 days in an earlier draft).
- O-02 Which medicines require a prescription (seed data uses a placeholder list requiring clinical review).
- O-03 Can one prescription cover several reservations?
- O-04 How real pharmacies are verified and onboarded (admin approval workflow in Sprint 2+).
- O-05 Telegram bot name and ownership; hosting provider; file storage provider.

## 4. The reservation algorithm (Sprint 2 contract — DB constraints active)

`PharmacyInventory` has `quantityTotal` (physically in stock) and `quantityReserved` (held for patients). Available = total − reserved.

Database CHECK constraints (enforced now via `20261209114310_database_constraints`): `0 <= quantityReserved <= quantityTotal`, `price >= 0`, `quantity > 0`. Sprint 1 inventory mutations (`PUT /pharmacy/inventory/:medicineId`, `POST /restock`, `POST /adjust`) execute in a Prisma transaction, prevent `quantityTotal < quantityReserved`, and append `StockMovement` rows.

## 5. Reservation states (Sprint 2)

`ACTIVE → COLLECTED | CANCELLED | EXPIRED`
`PENDING_REVIEW → ACTIVE | REJECTED` (only when approval mode is on)
Terminal states never change again.

## 6. Roles and permissions

| Action | Patient | Pharmacist | Caregiver | Admin | Prog. manager | Sprint Status |
|--------|:------:|:----------:|:---------:|:-----:|:-------------:|:-------------:|
| Search medicines, view offers | ✔ (also public preview) | ✔ | – | ✔ | – | **Sprint 1 Done** |
| Edit own pharmacy inventory | – | ✔ (approved only) | – | override | – | **Sprint 1 Done** |
| Reserve / cancel own reservation | ✔ | – | – | – | – | Sprint 2 |
| Manage own medications and doses | ✔ | – | – | – | – | Sprint 2 |
| Manage prescription vault | ✔ (own) | view for own reservations | – | – | – | Sprint 2 |
| Mark pickup / verify prescription | – | ✔ (own pharmacy) | – | – | – | Sprint 2 |
| View a patient's adherence | own | – | only if approved | audit only | aggregated only | Sprint 2+ |
| Approve pharmacists, manage users | – | – | – | ✔ | – | Sprint 2+ |
| Reports and exports | own | own pharmacy | – | ✔ | ✔ (aggregated) | Sprint 2+ |

Every protected endpoint checks role, approval status, **and** ownership on the server.

### Search authentication policy decision (Sprint 1)

`docs/api/openapi.yaml` defines `GET /api/v1/medicines/search` and `GET /api/v1/offers/{inventoryId}` with `security: [ {}, { BearerAuth: [] } ]` (`x-roles: [PUBLIC, PATIENT, PHARMACIST, ADMIN]`), and existing backend integration tests (`apps/api/prisma/test/inventory.test.ts`) verify unauthenticated search queries. To preserve existing contracts and test coverage, the Express API retains public-capable search over **verified pharmacies only**, while the web frontend enforces authenticated route access under `/patient/*` and `/pharmacist/*` and transmits the user's in-memory `Bearer` token on all requests.

## 7. API surface (v1)

**Implemented in Sprint 1 (`apps/api`):**
- Health: `GET /health`, `GET /api/v1/health`
- Auth: `POST /api/v1/auth/register` (patient), `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `GET/PATCH /api/v1/auth/me`, `POST /api/v1/auth/change-password`
- Medicines & offers: `GET /api/v1/medicines/search`, `GET /api/v1/offers/:inventoryId`
- Pharmacy inventory: `GET /api/v1/pharmacy/inventory`, `PUT /api/v1/pharmacy/inventory`, `PUT /api/v1/pharmacy/inventory/:medicineId`, `POST /api/v1/pharmacy/inventory/:medicineId/restock`, `POST /api/v1/pharmacy/inventory/:medicineId/adjust`

**Deferred to Sprint 2+ (contracted in `docs/api/openapi.yaml`):**
- Reservations (`/reservations`), Prescriptions (`/prescriptions`), Medications & Doses (`/medications`, `/doses/sync`), Caregivers (`/caregiver-links`), Pharmacy pickup queue (`/pharmacy/reservations`), Telegram (`/telegram/link-token`), Notifications (`/notifications`), Admin & Reports (`/admin/*`, `/reports/*`).

Response envelope: `{ "data": ... }` (plus optional `"meta"`) or `{ "error": { "code", "messageKey", "details", "requestId" } }`. Errors carry a translation `messageKey`.

## 8. Notifications, Offline, and Devices

- Sprint 1 includes `OfflineBanner` connectivity awareness so users clearly know search and inventory updates require a network connection.
- Offline IndexedDB dose logging, service worker caching, and Telegram/Socket.IO notifications are Sprint 2 deliverables (`apps/worker` currently provides a worker skeleton).

## 9. Progress log

| Date | Who | What changed |
|------|-----|--------------|
| 2026-12-08 | Team | Created Architecture v2 draft: decisions D-01..D-10, schema proposal, design brief, OpenAPI v1 contract. |
| 2026-12-09 | Team | Completed Sprint 1 end-to-end: DB migrations/seed, Auth API, Search & Inventory API, Web design system (light/dark), Patient search & comparison, Pharmacist inventory management, backend/frontend/Playwright E2E tests, and updated documentation. |

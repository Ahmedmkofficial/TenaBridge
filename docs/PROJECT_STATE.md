# TenaBridge — Project State (single source of truth)

Version 2.0-draft · 8 Dec 2026 · Status: **PROPOSED — needs team approval through a Pull Request**

Paste this file at the start of any new AI chat. Update the Progress Log (section 12) after every work session.

---

## 1. What we are building

TenaBridge helps people in Addis Ababa who take long-term medication to (a) find which nearby pharmacy actually has their medicine in stock and at what price, (b) reserve it before travelling, and (c) track doses and refills. Caregivers can follow adherence (with patient consent). Programme managers see aggregated reports.

Root problem (from the 5-Whys): there is no shared, real-time view of pharmacy stock, so patients search by phone and walking. This is an information-visibility failure that software can fix. It is not a budget problem.

Out of scope: online payment, delivery, diagnosis/prescribing/telemedicine, native apps, national health system integration, full pharmacy ERP/POS.

## 2. Decisions (approved unless marked otherwise)

| ID | Decision | Why |
|----|----------|-----|
| D-01 | **Inventory search + reservation** replaces reverse-bidding. Pharmacies keep simple stock counts and prices; patients search and reserve. | Directly fixes the visibility gap; instant results; no waiting for pharmacists to bid; buildable in one semester. |
| D-02 | **Instant reserve + Prescription Vault.** Patient uploads prescriptions once in their profile and selects one when reserving a medicine flagged `requiresPrescription`. Pharmacist verifies the prescription at pickup. Status `PENDING_REVIEW` exists in the schema so "pharmacist approves before holding stock" can be switched on later via setting `reservation.requireApproval`. | Fast for patients, safe enough, upgradeable. |
| D-03 | Hold time default **24 h** (`reservation.holdHours`); max **2 active reservations per patient** (`reservation.maxActivePerPatient`); no-shows are counted per patient. | Stops stock hoarding without needing approval. Values are settings, not constants. |
| D-04 | **PostgreSQL only.** Transactional outbox table; the worker polls it with `FOR UPDATE SKIP LOCKED`; the API forwards real-time events to browsers via Postgres `LISTEN/NOTIFY` and Socket.IO. **No Redis** unless an ADR approves it. | Matches repo rule; fewer moving parts. |
| D-05 | Auth: short-lived JWT access token (15 min) + rotating refresh token in an httpOnly cookie, stored hashed in `RefreshToken`. Passwords hashed with Argon2id. | Resolves the "sessions vs JWT" conflict between documents. |
| D-06 | **i18n from day one.** Default `am` (Amharic), also `en`. Adding a language = adding one JSON file. Locale stored on the user. No hard-coded user-facing text anywhere. | Ethiopian users; future Oromo/Tigrinya etc. |
| D-07 | **One responsive PWA**, not two apps. Patient UI is mobile-first; pharmacist/admin UI is desktop-first but works on phones. | Android + iOS + PC from one codebase. |
| D-08 | **Fair ranking.** Search results sort only by distance, price, or availability. No paid placement, no pharmacy-size bias. | Fairness; avoids "pay to win". |
| D-09 | **Privacy.** Telegram/push text never contains medicine names or diagnoses. A pharmacy sees the patient's first name and masked phone only once a reservation exists for that pharmacy. Prescription images are visible only to the pharmacy holding that reservation. | Health data protection (ACM 1.6). |
| D-10 | Money = ETB `Decimal(10,2)`. Time stored in UTC. IDs = UUID. API prefix `/api/v1`. | Consistency. |

## 3. Open decisions (do not assume; ask the team or client)

- O-01 Final hold duration (24 h here vs 5 days in an earlier draft).
- O-02 Which medicines require a prescription (seed data uses a placeholder list).
- O-03 Can one prescription cover several reservations? (Schema allows it; a pharmacist-side check is needed.)
- O-04 How real pharmacies are verified and onboarded (licence check by admin is the assumption).
- O-05 Telegram bot name and ownership; hosting provider; file storage provider (local disk adapter for now).

## 4. The reservation algorithm (every member must be able to explain this)

Goal: never promise the same stock twice, even if 50 people tap Reserve at once.

`PharmacyInventory` has `quantityTotal` (physically in stock) and `quantityReserved` (held for patients). Available = total − reserved.

Reserve (one database transaction):
1. If the `Idempotency-Key` already exists for this patient, return the earlier reservation (safe retries).
2. Check rules: patient active, under the max-active limit, medicine allowed, prescription present and valid if required.
3. Atomic conditional update (this is the key line):
   `UPDATE pharmacy_inventory SET quantityReserved = quantityReserved + :q WHERE id = :id AND quantityTotal - quantityReserved >= :q`
   If 0 rows are updated → not enough stock → reject. The database serialises competing updates, so no double allocation is possible.
4. Insert `Reservation` (status `ACTIVE`, `expiresAt = now + holdHours`, price snapshot, short pickup code).
5. Insert `StockMovement` (RESERVE) and an `OutboxEvent` (reservation.created). Commit.

Collect: pharmacist enters the pickup code → status `COLLECTED`, `quantityTotal -= q`, `quantityReserved -= q`, movement COLLECT.
Cancel/expire: status `CANCELLED`/`EXPIRED`, `quantityReserved -= q`, movement RELEASE. The expiry job selects due rows with `FOR UPDATE SKIP LOCKED` and processes them in batches; a missed run just catches up on the next one. Collect vs expire racing on the same row is resolved by locking the reservation row first and checking its status again.

Database CHECK constraints (added by raw SQL migration): `0 <= quantityReserved <= quantityTotal`, `price >= 0`, `quantity > 0`.

## 5. Reservation states

`ACTIVE → COLLECTED | CANCELLED | EXPIRED`
`PENDING_REVIEW → ACTIVE | REJECTED` (only when approval mode is on)
Terminal states never change again.

## 6. Roles and permissions

| Action | Patient | Pharmacist | Caregiver | Admin | Prog. manager |
|--------|:------:|:----------:|:---------:|:-----:|:-------------:|
| Search medicines, view offers | ✔ | ✔ | – | ✔ | – |
| Reserve / cancel own reservation | ✔ | – | – | – | – |
| Manage own medications and doses | ✔ | – | – | – | – |
| Manage prescription vault | ✔ (own) | view for own reservations | – | – | – |
| Edit own pharmacy inventory | – | ✔ | – | override | – |
| Mark pickup / verify prescription | – | ✔ (own pharmacy) | – | – | – |
| View a patient's adherence | own | – | only if approved | audit only | aggregated only |
| Approve pharmacists, manage users | – | – | – | ✔ | – |
| Reports and exports | own | own pharmacy | – | ✔ | ✔ (aggregated) |

Every endpoint checks role **and** ownership on the server. The UI hiding a button is never the security.

## 7. API surface (v1) — full contract is written in Phase 0 as `docs/api/openapi.yaml`

Auth: register, login, refresh, logout, me, update locale/profile, change password.
Medicines & offers: `GET /medicines/search`, `GET /offers/:inventoryId`.
Reservations: `POST /reservations` (header `Idempotency-Key`), `GET /reservations`, `GET /reservations/:id`, `POST /reservations/:id/cancel`.
Prescriptions: `POST/GET/DELETE /prescriptions`, `GET /prescriptions/:id/file`.
Medications & doses: CRUD `/medications`, `POST /doses/sync` (batch, idempotent by client UUID), `GET /doses`.
Caregivers: `POST /caregiver-links`, `POST /caregiver-links/:id/approve|revoke`, `GET /caregiver/patients/:id/adherence`.
Pharmacy: `GET/PUT /pharmacy/inventory`, `GET /pharmacy/reservations`, `POST /pharmacy/reservations/:id/collect`.
Telegram: `POST /telegram/link-token`.
Notifications: `GET /notifications`, `POST /notifications/:id/read`.
Admin & reports: `/admin/users`, `/admin/pharmacists/pending`, `/admin/audit`, `/reports/adherence`, `/reports/reservations` (JSON, CSV, PDF).

Response envelope: `{ "data": ... }` or `{ "error": { "code": "STOCK_UNAVAILABLE", "messageKey": "errors.stockUnavailable", "details": {...}, "requestId": "..." } }`. Errors carry a **message key**, never English text, so the UI can translate.

## 8. Notifications and privacy

Notifications store a `type` and `params`, not final text. Text is rendered at send time in the user's language. Telegram templates are generic ("You have a dose due. Open TenaBridge to see it."). Telegram linking uses a one-time token deep link, never a typed phone number.

## 9. Offline and devices

Offline works for: viewing medications, logging doses (queued in IndexedDB with client-generated UUIDs), viewing already loaded reservations. Offline does **not** work for: search and reserving. The UI must say so clearly. iOS PWAs work best after "Add to Home Screen"; test on a real iPhone. Telegram reminders cover devices without push.

## 10. Workstreams and owners (from the kickoff message)

Abiy: auth and users (`apps/api`) · Ahmed: refill/reservation engine, now **inventory/reservation engine** (`apps/api`) · Gabriella: database and infrastructure (`apps/api/prisma`, `infrastructure/docker`) · Hilina: Telegram bot, notifications, worker (`apps/worker`) · Ethan: patient PWA · Hale: pharmacist and caregiver portal · Abnet: admin dashboard and reporting. Ethan, Hale and Abnet all work in `apps/web`: route groups `(patient)`, `(pharmacist)`, `(admin)` keep them apart.

## 11. Existing documents that must be updated

SRS: FR-09 to FR-16, user stories US-03 to US-08, sequence 4.6.1/4.6.2, state model 4.7, ER model 4.8, traceability matrix, Annex A (replace "no inventory management" with "pharmacies maintain simple stock counts and prices"). Agile spec: Sprint 1 goal and journey map. Ethan's sequence diagram already matches D-01.

## 12. Progress log

| Date | Who | What changed |
|------|-----|--------------|
| 2026-12-08 | (you) | Created v2 draft: decisions D-01..D-10, schema proposal, design brief, agent prompts. |

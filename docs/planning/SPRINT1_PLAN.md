# Sprint 1 Execution Plan

Branch: `feat/sprint1` (never commit directly to `develop` or `main`).

## Goal and Scope

Inventory-first model (no bidding). A registered/authenticated patient can search for a medicine and compare verified pharmacy offers (price, stock, sub-city filter, optional Haversine distance). A verified pharmacist can view and manage their own pharmacy's stock and prices with validation, low-stock feedback, and backend ownership isolation.

**Out of scope for Sprint 1 (deferred to Sprint 2+):**
- Reservations & pickup codes (`/reservations`, `/pharmacy/reservations`)
- Prescriptions vault (`/prescriptions`)
- Medications & offline dose tracking (`/medications`, `/doses/sync`)
- Caregiver links & adherence views
- Telegram bot, worker outbox scheduling, notifications
- Pharmacist self-registration approval & Admin / Programme Manager reports

**Verified End-to-End Demo Path:**
1. Patient logs in, searches `"Metformin"`, sorts by price, compares pharmacy offers side-by-side, and opens offer details.
2. Pharmacist logs in, validates invalid inputs, updates price or stock count, and refreshes inventory.
3. Second pharmacist confirms inventory isolation (cannot see or alter the first pharmacy's items).
4. Patient searches again and sees the updated price and stock immediately.

## Environment Facts

- Postgres runs in Docker as `tenabridge-postgres` on `localhost:55432` (configured in `.env` and `apps/api/.env`; never committed).
- Test database: `tenabridge_test` on the same Postgres instance.
- Package manager: `pnpm` workspace.
- Development demo accounts (`apps/api/prisma/seed.ts`):
  - Patient: `patient1@tenabridge.test` / `Demo-Patient-123`
  - Pharmacist 1 (Sunshine Pharmacy): `pharmacist1@tenabridge.test` / `Demo-Pharma-123`
  - Pharmacist 2 (Addis Care Pharmacy): `pharmacist2@tenabridge.test` / `Demo-Pharma-123`
  - Admin (seed account for Sprint 2+): `admin@tenabridge.test` / `Demo-Admin-123`

## Sprint 1 Deliverables & Status

- **Stage A — Database:** Prisma 7 schema & migrations (`init`, `database_constraints` with `pg_trgm`, GIN trigram indexes, CHECK constraints, system settings), idempotent seed (40 medicines, 8 verified Addis Ababa pharmacies, demo accounts, varied inventory), and schema constraint tests. **(Completed)**
- **Stage B — Authentication API:** Argon2id passwords, 15-minute JWT access tokens, rotating hashed `httpOnly` refresh cookies with reuse revocation, `/auth/register`, `/login`, `/refresh`, `/logout`, `/me`, `/change-password`, rate limiting, and Vitest/Supertest tests. **(Completed)**
- **Stage C — Search and Stock API:** Public-capable trigram medicine search (`distance`/`price`/`availability` sorting, sub-city filter, Haversine distance), offer detail (`holdHours`), and pharmacist-isolated inventory endpoints (`GET`, `PUT`, `POST /restock`, `POST /adjust`) writing `StockMovement` records. **(Completed)**
- **Stage D — Web Foundation & Auth UI:** Warm healthcare design tokens (Light + Dark + System without flash), Inter + Noto Sans Ethiopic fonts, `next-intl` (`en` first-time web default + `am` switching, `check:i18n` parity), in-memory access token with single-flight refresh lock, and polished login/registration forms. **(Completed)**
- **Stage E — Patient Experience:** Patient landing dashboard, debounced medicine search, sub-city filter & sorting, side-by-side pharmacy comparison dialog, offer detail dialog, and loading/empty/error states (with no non-functional Sprint 2 links/buttons). **(Completed)**
- **Stage F — Pharmacist Experience:** Responsive inventory workspace (table on desktop, cards on mobile), low-stock/out-of-stock KPI summary & alert banner, search & stock-status filtering, and validated Edit Price/Stock, Restock, and Adjust dialogs. **(Completed)**
- **Stage G — Testing & Documentation:** Backend integration/schema tests, frontend Vitest + Testing Library unit tests, live Chrome Playwright E2E tests across 360px/768px/1280px, and updated `DESIGN.md`, `PROJECT_STATE.md`, `PROGRESS.md`, `DEMO.md`, and `openapi.yaml`. **(Completed)**

## Definition of Done

- [x] `pnpm lint`, `pnpm typecheck`, `pnpm check:i18n`, and `pnpm build` pass across workspace packages.
- [x] Backend schema, auth, and inventory tests pass against `tenabridge_test`.
- [x] Frontend Vitest unit tests and Playwright Chrome E2E demo workflow pass.
- [x] `en` (first-time default) and `am` complete; Light and Dark themes verified; 360px, 768px, and 1280px layouts verified.
- [x] No secrets committed; `.env` files untracked; no placeholder or dead links in Sprint 1 routes.

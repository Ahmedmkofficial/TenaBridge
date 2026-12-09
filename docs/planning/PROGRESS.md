# TenaBridge — Authoritative Sprint 1 Progress Tracker

Agents and contributors: keep this file accurate, honest, and synchronized with actual source code and test runs.

## Current Phase

**Sprint 1 — Complete and verified on `feat/sprint1`**

## Done

- **Stage A — Database & Infrastructure**:
  - Configured Prisma 7.10.1 (`apps/api/prisma.config.ts`) and `@prisma/adapter-pg` singleton (`apps/api/src/db/client.ts`).
  - Applied `20261209114309_init` and `20261209114310_database_constraints` (`pg_trgm`, GIN trigram indexes on `medicines`, CHECK constraints on stock/prices/reservations, default `system_settings`).
  - Implemented idempotent seed (`apps/api/prisma/seed.ts`): 40 chronic-care medicines (English + Amharic `localizedNames`), 8 verified Addis Ababa pharmacies, demo accounts, and 180 inventory rows.
  - Verified `4/4` constraint and cascade tests (`pnpm test:schema` against `tenabridge_test`).

- **Stage B — Authentication & Security**:
  - Implemented `/api/v1/auth/register`, `/login`, `/refresh`, `/logout`, `/me` (`GET`/`PATCH`), and `/change-password` with Argon2id, 15-minute JWT access tokens, SHA-256 hashed rotating `httpOnly` `refreshToken` cookies, and reuse-chain revocation.
  - Added Helmet, CORS (`credentials: true`), Zod body validation, error envelope `{ error: { code, messageKey, details, requestId } }`, role/approval guards (`requireRole`, `requireApprovedAccount`), and separated `loginRateLimit` (`skipSuccessfulRequests: true`) and `registerRateLimit`.
  - Verified `8/8` tests in `apps/api/prisma/test/auth.test.ts` (including logout revocation, phone login, profile locale update, pending pharmacist block, role audit log, and refresh reuse detection).

- **Stage C — Search & Inventory API**:
  - Implemented `GET /api/v1/medicines/search` (trigram + substring matching across generic, brand, and localized names; verified pharmacies only; Haversine distance when `lat`/`lng` supplied; sorting restricted to `distance`, `price`, `availability`) and `GET /api/v1/offers/:inventoryId`.
  - Fixed tie-break sorting when `distanceKm` is `null` and clean `400 VALIDATION_ERROR` handling on malformed UUID path params (`apps/api/src/modules/inventory/inventory.routes.ts`).
  - Implemented pharmacist-isolated inventory endpoints (`GET /pharmacy/inventory`, `PUT /pharmacy/inventory`, `PUT /pharmacy/inventory/:medicineId`, `POST .../restock`, `POST .../adjust`) writing `StockMovement` rows and rejecting `quantityTotal < quantityReserved`.
  - Verified `6/6` tests in `apps/api/prisma/test/inventory.test.ts` (including invalid price rejection, negative stock rejection, malformed UUID handling, cross-pharmacist isolation, and search reflecting price updates).

- **Stage D — Design System, Theme, Localization & Auth UI**:
  - Updated `apps/web/src/app/globals.css`, `manifest.ts`, and `icon.svg` with the finalized Warm Healthcare semantic tokens for Light (`#F7F5EF` / `#FFFFFF` / `#426B57` / `#DCE8DC` / `#E8B982` / `#343A35`) and Dark (`#171D19` / `#202923` / `#29352D` / `#9BC5A5` / `#344B3B` / `#E8B982` / `#EDF1EA`) themes.
  - Added zero-flash theme initialization (`THEME_INIT_SCRIPT` in `RootLayout` + `ThemeProvider` with Light/Dark/System detection and `localStorage` persistence + `prefers-reduced-motion`).
  - Configured `next-intl` with English (`en`) as the first-time web default and Amharic (`am`) switching via `LanguageSwitcher` (cookie persistence + authenticated profile sync); `pnpm check:i18n` passes with 215 keys across `en.json` and `am.json`.
  - Upgraded `apps/web/src/lib/api-client.ts` to keep access tokens strictly in memory (zero `localStorage` token storage), restore sessions via `httpOnly` refresh cookie on boot, deduplicate concurrent 401 refreshes via a single-flight lock, and call `POST /api/v1/auth/logout` on sign-out.
  - Completed Login and Registration pages with Zod validation, Email/Phone toggle, optional Sub-city selector, password visibility toggle, loading states, translated API errors, and role-aware redirects.

- **Stage E — Patient Experience**:
  - Built Patient layout with role guard, responsive desktop top bar, and mobile 3-tab bottom navigation (`Home`, `Find Medicine`, `Account`), removing dead Sprint 2 links and redirecting legacy placeholder routes (`/patient/medications`, `/patient/reservations`) cleanly to `/patient`.
  - Implemented Patient Dashboard (`/patient`) with quick medicine search, catalog suggestions, and clear guidance.
  - Implemented Medicine Search & Pharmacy Comparison (`/patient/search`) with debouncing, sub-city filter, fair sorting (`price`, `availability`, `distance` with optional geolocation), side-by-side comparison dialog (highlighting best price & highest stock), offer detail dialog, and skeleton/empty/error states.
  - Implemented Patient Account page (`/patient/profile`) with account details, language switcher, Light/Dark/System theme selector, and backend logout.

- **Stage F — Pharmacist Experience**:
  - Built Pharmacist layout with role guard, desktop sidebar (`250px`), mobile header logout, and accessible contrast.
  - Implemented Pharmacist Inventory workspace (`/pharmacist/inventory`) with KPI cards, low-stock/out-of-stock alert banner, search and stock-status filtering, responsive desktop table + mobile cards, and validated `EditInventoryDialog` and `StockActionDialog` (Restock & Adjust with required reasons and backend refresh after mutation).

- **Stage G — QA Testing & Documentation**:
  - Added `@tenabridge/web` Vitest + React Testing Library suite (`8/8` tests across auth/client concurrency, theme/locale switching, patient dashboard/search/comparison, and pharmacist inventory validation/updates).
  - Added Playwright E2E suite (`apps/web/e2e/sprint1.spec.ts`) running against Chrome (`3/3` tests covering 360px/768px/1280px responsiveness, English default + Amharic persistence, Dark/Light persistence, session reload via `httpOnly` cookie, route/role guards, Patient -> Pharmacist -> Patient live price propagation, and Pharmacist 2 isolation).
  - Reconciled and updated `docs/DESIGN.md`, `docs/PROJECT_STATE.md`, `docs/planning/SPRINT1_PLAN.md`, `docs/planning/PROGRESS.md`, `docs/DEMO.md`, `docs/api/openapi.yaml`, and `docs/api/AUTH_GUIDE.md`.

## Assumptions Made

- **Search auth policy:** Preserved `GET /api/v1/medicines/search` and `GET /api/v1/offers/:inventoryId` as public-capable on the Express API (matching `docs/api/openapi.yaml` `security: [ {}, { BearerAuth: [] } ]` and existing `inventory.test.ts`), while enforcing authenticated patient/pharmacist sessions on `/patient/*` and `/pharmacist/*` web routes and sending the in-memory `Bearer` token from the web API client.
- **First-time web locale:** `apps/web` defaults to `'en'` when no `locale` cookie is set (`request.ts`, `layout.tsx`), while `packages/shared` (`DEFAULT_LOCALE = 'am'`) and Prisma `User.preferredLocale` (`@default("am")`) remain unchanged so shared contract tests and existing API behavior do not break.
- **Pharmacist pharmacy identity:** Since `UserSummary` and `PharmacyInventoryItem` contracts do not return the pharmacy name, the pharmacist workspace displays the pharmacist's full name, verified status badge, and `pharmacyId` reference without silently altering existing API response shapes.

## Deferred (Sprint 2+)

- Medicine reservations, idempotency hold flow, and pickup verification (`/reservations`, `/pharmacy/reservations`).
- Prescription vault uploads and verification.
- Chronic-care medication schedule and offline IndexedDB dose sync (`/medications`, `/doses/sync`, service worker offline cache).
- Caregiver consent links and adherence views.
- Telegram bot integration, worker outbox polling (`apps/worker`), and Socket.IO real-time notifications.
- Self-service pharmacist registration approval & Admin / Programme Manager reporting dashboards.

## Definition of Done Checklist

- [x] `pnpm check:i18n` passes (`215` keys across `en.json` and `am.json`)
- [x] `pnpm lint` passes across all workspace packages
- [x] `pnpm typecheck` passes across all workspace packages
- [x] `pnpm build` passes across all workspace packages
- [x] Backend tests pass (`@tenabridge/shared`: 7/7, `@tenabridge/api` Vitest: 14/14, `test:schema`: 4/4)
- [x] Frontend Vitest unit tests pass (`@tenabridge/web`: 8/8)
- [x] Playwright Chrome E2E workflow verified end-to-end against seeded PostgreSQL, API, and Next.js production server (`3/3`)

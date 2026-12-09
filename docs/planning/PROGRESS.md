# Progress log for AI agents and humans

Agents: update this file after every task. Keep it honest and short.

## Current phase

Sprint 1 — Stage D web foundation (`feat/sprint1`)

Stage D plan:
1. Add Tailwind design tokens, Inter/Noto fonts, shared UI primitives, and PWA manifest.
2. Add no-locale-prefix i18n with Amharic/English JSON files and a key parity check.
3. Create auth, patient, and pharmacist route groups with role-aware layouts.
4. Add a typed refresh-aware API client with mock mode and register/login screens.

## Plan for the current phase

1. Run baseline `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm build` and record results.
2. Create `docs/architecture/ARCHITECTURE.md` with required Mermaid diagrams and double-booking prevention explanation.
3. Create and lint `docs/api/openapi.yaml` (OpenAPI 3.1) covering all v1 endpoints, envelopes, auth, pagination, idempotency, rate limits, and RBAC.
4. Create ADRs `0001` through `0006` in `docs/decisions/`.
5. Implement `@tenabridge/shared` (`packages/shared`) enums, Zod schemas, error codes, notification constants, locales, and envelope types; verify build/typecheck/lint/tests.
6. Create `infrastructure/docker/docker-compose.yml`, root `.env.example`, `apps/api/.env.example`, and update `infrastructure/README.md` (and verify Postgres startup).
7. Append "Architecture v2" section to `docs/onboarding/DEVELOPER_GUIDE.md`.
8. Document doc/schema contradictions and gaps under "Needs coordination", run full verification, complete Definition of done, and write `docs/planning/PR_0.md`.

## Done

- **Stage D (`Web foundation`)**:
  - Added Next.js 16 Tailwind 4 theme tokens, Inter and Noto Sans Ethiopic fonts, shared UI primitives, and PWA manifest metadata.
  - Added `next-intl` with no locale prefix, cookie locale selection, Amharic/English message files, and a 31-key parity script.
  - Added auth, patient, and pharmacist route groups with login/register screens, mobile bottom navigation, and desktop pharmacist sidebar.
  - Added a typed API client with access-token refresh handling and `NEXT_PUBLIC_MOCK_MODE` demo authentication.
  - Verified lint, typecheck, and i18n parity. The production build compiled and prerendered 13 pages before Next 16.4.4 stopped with a security upgrade recommendation.

- **Stage C (`Search and stock API`)**:
  - Added public trigram search with sub-city filtering, Haversine distance, and distance/price/availability sorting.
  - Added verified-pharmacy offer detail with hold duration and stock levels.
  - Added pharmacist-owned inventory list, upsert, restock, and adjust endpoints with stock-movement audit records.
  - Enforced role, approval, pharmacy ownership, and `quantityTotal >= quantityReserved`.
  - Added `docs/DEMO.md` curl examples and `4/4` inventory test cases.

- **Stage B (`Authentication`)**:
  - Added validated environment configuration and Express request-id, error-envelope, CORS, Helmet, cookie, auth, role, approval, and login-rate-limit middleware.
  - Added `/api/v1/auth/register`, `/login`, `/refresh`, `/logout`, `/me`, and `/change-password`.
  - Implemented Argon2id passwords, 15-minute JWT access tokens, hashed rotating refresh cookies, reuse detection, pending pharmacist blocking, and audit entries.
  - Added Supertest/Vitest coverage for registration validation, wrong passwords, role denial, pending pharmacists, and refresh reuse.
  - Added `docs/api/AUTH_GUIDE.md`.
  - Verified `6/6` authentication tests pass and the API package typecheck passes.

- **Stage A (`Database`)**:
  - Installed Prisma 7.10.1 client/CLI and aligned `@prisma/adapter-pg` for direct PostgreSQL connections.
  - Added `apps/api/prisma.config.ts`, retained the canonical models, and created the initial migration.
  - Added raw SQL migration support for `pg_trgm`, medicine trigram indexes, stock/reservation CHECK constraints, and default reservation settings.
  - Added `apps/api/src/db/client.ts` with a process-level singleton and disconnect helper.
  - Added an idempotent seed for approximately 40 medicines, 8 verified Addis Ababa pharmacies, demo accounts, and varied inventory.
  - Added root and API database scripts for migrate, migrate-dev, seed, reset, Studio, test setup, and schema tests.
  - Added `docs/DATABASE.md` with migration and reset guidance.
  - Verified reset and seed on `tenabridge-postgres` at `localhost:55432`; `4/4` schema tests pass against `tenabridge_test`.

- **Task 1 (Baseline checks)**:
  - `pnpm install`: failed with `ERR_PNPM_IGNORED_BUILDS` (`esbuild@0.28.2`). `pnpm-workspace.yaml` already had an uncommitted line `esbuild: set this to true or false` before Phase 0 started (see `DEVELOPER_GUIDE.md` section 4 regarding `ERR_PNPM_IGNORED_BUILDS`). `node_modules` was already populated.
  - `pnpm lint`: passed (4/4 packages: `@tenabridge/api`, `@tenabridge/shared`, `@tenabridge/web`, `@tenabridge/worker`).
  - `pnpm typecheck`: passed (4/4 packages).
  - `pnpm build`: passed for `@tenabridge/shared`, `@tenabridge/api`, `@tenabridge/worker`. `@tenabridge/web` failed in offline sandbox (`next/font/google` could not reach `fonts.googleapis.com` for `Geist` / `Geist_Mono`), and with network access compiled/prerendered 4/4 static pages before halting with `SecurityFatalError` recommending a Next.js security upgrade from `16.4.4`. Left untouched per Task 1 ("Fix nothing unrelated; just report").
- **Task 2 (`docs/architecture/ARCHITECTURE.md`)**: Created system context, container, reserve sequence, reservation state machine, and full Prisma ER Mermaid diagrams, plus plain-language double-booking prevention explanation. Verified Prettier, `pnpm lint`, `pnpm typecheck`.
- **Task 3 (`docs/api/openapi.yaml`)**: Created OpenAPI 3.1 specification covering all v1 endpoints from `PROJECT_STATE.md` section 7 (auth, search/offers, reservations, prescriptions, medications/doses, caregivers, pharmacy, Telegram, notifications, admin, reports), standard envelopes, JWT + httpOnly refresh cookie schemes, pagination, `Idempotency-Key`, rate-limit responses, and RBAC metadata. Validated with `@redocly/cli` (`2.87.0`): 0 errors, 0 warnings.
- **Task 4 (`docs/decisions/0001..0006`)**: Created ADRs 0001 (inventory reservation vs bidding), 0002 (Postgres outbox & LISTEN/NOTIFY vs Redis), 0003 (i18n strategy), 0004 (single responsive PWA), 0005 (prescription vault & pickup verification), and 0006 (JWT + rotating refresh tokens).
- **Task 5 (`packages/shared`)**: Added `zod@4.6.7`, implemented Prisma-mirrored enums, Zod v4 request/response schemas matching `docs/api/openapi.yaml`, `ERROR_CODES` + `ERROR_MESSAGE_KEYS`, `NOTIFICATION_TYPES`, `OUTBOX_EVENT_TYPES`, `SUPPORTED_LOCALES`, API envelopes, and 7 contract tests (`node --test`). Verified `build`, `test` (7/7), `pnpm lint`, and `pnpm typecheck`.
- **Task 6 (`infrastructure` & `.env.example`)**: Created `infrastructure/docker/docker-compose.yml` (`postgres:16-alpine`, named volume `tenabridge_pgdata`, `pg_isready` healthcheck), root `.env.example`, `apps/api/.env.example`, and documented commands in `infrastructure/README.md`. Verified `docker compose config` and container startup/healthcheck/teardown (`POSTGRES_PORT=55432` since host ports `5432`/`5433` were occupied).
- **Task 7 (`docs/onboarding/DEVELOPER_GUIDE.md`)**: Appended Section 11 ("Architecture v2 (Proposed Baseline)") linking to all new architecture, OpenAPI, ADR, schema, shared contract, and infrastructure docs.
- **Task 8 (Contradictions/gaps & PR description)**: Recorded doc/schema contradictions in "Needs coordination" and drafted `docs/planning/PR_0.md`.

## In progress / next steps (exact commands to resume)

- Stage D complete. Next stage: Stage E patient search and compare.
- Resume commands: `pnpm check:i18n`, `pnpm lint`, `pnpm typecheck`, `pnpm test:inventory`, `pnpm test:auth`, `pnpm test:schema`.

## Needs coordination (other people's modules, shared contracts, schema changes)

1. **`pnpm-workspace.yaml` build policy (`ERR_PNPM_IGNORED_BUILDS`)**: `pnpm-workspace.yaml` has an uncommitted `esbuild: set this to true or false` entry from before Phase 0, causing `pnpm install` to fail. Repo owner (`Ahmedmkofficial`) needs to decide `esbuild: false` vs `true` on `develop` (per `DEVELOPER_GUIDE.md` section 4).
2. **Next.js `16.4.4` build failure (`apps/web`)**: `next build` fails offline (`next/font/google` fetching `Geist` / `Geist_Mono`) and halts online with `SecurityFatalError` recommending a Next.js upgrade. Phase 5 also switches fonts to `Inter` + `Noto Sans Ethiopic`.
3. **`/health` prefix & envelope (`apps/api/src/app.ts` vs `PROJECT_STATE.md`)**: Existing `apps/api/src/app.ts` serves `GET /health` without `/api/v1` and without `{ data: ... }`, whereas `PROJECT_STATE.md` D-10 specifies `/api/v1` and section 7 specifies `{ data: ... }`. `openapi.yaml` documents `/api/v1/health` with `{ data }`; confirm whether root `/health` stays for Docker/load-balancer probes alongside `/api/v1/health`.
4. **Legacy reverse-bidding references in `DEVELOPER_GUIDE.md` & `README.md`**: `DEVELOPER_GUIDE.md` and `README.md` still mention "Refill & Reservation Engine", `fix/ahmed/bid-deadline-calc`, PR #9 / Issue #8, and unimplemented/unassigned worker outbox scheduling, conflicting with `PROJECT_STATE.md` D-01 & D-04 (`Inventory & Reservation Engine` + Phase 4 worker outbox). Also branch naming differs (`feature/<name>/<topic>` vs `feat/<phase>`).
5. **Multi-pharmacist onboarding vs `PharmacistProfile`**: `schema.prisma` requires `PharmacistProfile.pharmacyId` (`@db.Uuid`), and Phase 2 `register-pharmacist` creates both a `User` and a `Pharmacy`. There is not yet an endpoint to invite/link a second pharmacist to an existing verified `Pharmacy` (even though `isOwner` exists in the schema).
6. **Anonymous "no match" search telemetry (`PROMPTS.md` Phase 3 & 8)**: Phase 3 requires recording "no match" search terms without inventing schema changes. Team should confirm using `AuditLog` (`action: 'medicine.search_no_match'`, `actorId: null`, `metadata: { query, subCity }`) vs adding a dedicated analytics table via ADR.
7. **Prescription verification & `PENDING_REVIEW` approval endpoints**: `PROJECT_STATE.md` section 5 defines `PENDING_REVIEW -> ACTIVE | REJECTED`, and `Prescription.status` has `VERIFIED | REJECTED`, but section 7 does not list dedicated approve/reject reservation or standalone prescription-verify endpoints. Phase 3 should confirm whether verification happens inline in `POST /pharmacy/reservations/:id/collect` or via additional endpoints added to `openapi.yaml`.
8. **Notification mark-all-read & Telegram unlink**: `PROJECT_STATE.md` section 7 covers `POST /telegram/link-token` and `POST /notifications/:id/read`; Phase 4/6 may want `DELETE /telegram/link` and `POST /notifications/read-all`.
9. **Open product decisions (`PROJECT_STATE.md` O-01..O-05)**: Hold duration (24h vs 5 days), `requiresPrescription` medicine list, multi-reservation reuse of a single prescription, real pharmacy license onboarding workflow, and Telegram bot name / hosting / storage provider.

## Assumptions made (defaults chosen instead of asking)

- Mounted OpenAPI server base path as `/api/v1` with paths matching `PROJECT_STATE.md` section 7; kept `GET /api/v1/auth/me` (`GET`/`PATCH`) and `POST /api/v1/auth/change-password` under `/auth/*` and `PATCH /api/v1/admin/users/:id/status` for suspend/reactivate.
- Added `GET /api/v1/caregiver-links` alongside `POST /caregiver-links` and `approve`/`revoke` so patient/caregiver UIs can list links cleanly.
- Used `zod@^4.6.7` in `packages/shared` (resolving latest stable Zod v4) and Node's built-in `node --test` for shared contract tests (`packages/shared/test/contracts.test.mjs`) to avoid introducing extra test-runner dependencies in Phase 0.
- Left `pnpm-workspace.yaml` uncommitted change (`esbuild: set this to true or false`) untouched and unstaged per `DEVELOPER_GUIDE.md` section 4.

## Blockers

- **Next.js security stop (`apps/web`)**: Next 16.4.4 compiled and prerendered the Stage D routes, but the CLI stopped with `SecurityFatalError` and recommends `next upgrade --agent=security --internal-nudge-id=...`. Runtime smoke and final production build completion require an explicit security upgrade decision.

- `pnpm install` fails on `ERR_PNPM_IGNORED_BUILDS` (`esbuild@0.28.2`) until the repository owner sets `esbuild` in `pnpm-workspace.yaml`.
- `apps/web` `pnpm build` fails offline (`next/font/google`) and online (`SecurityFatalError` on `next@16.4.4`); left untouched per Phase 0 Task 1.
- Host ports `5432` and `5433` were already bound on this machine, so `docker-compose.yml` healthcheck verification used `POSTGRES_PORT=55432`.

## Definition of done checklist (per phase)

- [x] pnpm lint passes
- [x] pnpm typecheck passes
- [x] tests for this phase pass (`pnpm --filter @tenabridge/shared test`: 7/7 pass; `@redocly/cli` OpenAPI lint: 0 errors, 0 warnings; Docker Compose PostgreSQL startup/healthcheck verified on `POSTGRES_PORT=55432`)
- [x] acceptance criteria demonstrably met (all new docs render, `openapi.yaml` lints clean, `@tenabridge/shared` builds, Docker Compose starts Postgres, no existing folder moved, PR description written)
- [x] PR description written (`docs/planning/PR_0.md`)

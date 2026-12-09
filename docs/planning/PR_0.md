# Pull Request — Phase 0: Architecture v2 Bootstrap, Contracts, and Documentation

**Source branch:** `feat/architecture-v2`  
**Target branch:** `develop`  
**Scope:** Documentation, OpenAPI 3.1 contract, ADRs, `@tenabridge/shared` contracts, and local PostgreSQL Docker Compose bootstrap (no feature implementation; existing top-level folders unchanged).

---

## What Changed

1. **Architecture v2 Baseline & Project Rules**
   - `AGENTS.md`, `docs/PROJECT_STATE.md`, `docs/DESIGN.md`, `apps/api/prisma/schema.prisma`, `docs/planning/PROMPTS.md`, and `docs/planning/PROGRESS.md` committed as the proposed v2 baseline for team review.
2. **System Architecture & Diagrams (`docs/architecture/ARCHITECTURE.md`)**
   - Added Mermaid diagrams for System Context, Container Topology, Reserve Sequence (patient → API → DB transaction → outbox → worker → Telegram/Socket.IO), Reservation State Machine, and the full Entity-Relationship Diagram matching `apps/api/prisma/schema.prisma`.
   - Added a plain-language explanation of how the atomic conditional `UPDATE` + `Idempotency-Key` + DB `CHECK` constraints prevent double booking and resolve collect-vs-expiry races.
3. **OpenAPI 3.1 Contract (`docs/api/openapi.yaml`)**
   - Defined all `/api/v1` endpoints listed in `docs/PROJECT_STATE.md` section 7 (auth, medicine search & offers, reservations, prescriptions, medications & offline dose sync, caregiver links, pharmacy inventory & pickup, Telegram link tokens, notifications, admin, and JSON/CSV/PDF reports).
   - Specified `{ data }` / `{ error: { code, messageKey, details, requestId } }` envelopes, pagination (`meta`), `BearerAuth` JWT + `RefreshCookie` schemes, `Idempotency-Key` header, `429` rate-limit headers, and allowed roles (`x-roles`).
4. **Architecture Decision Records (`docs/decisions/0001`–`0006`)**
   - `0001-inventory-reservation-over-bidding.md`
   - `0002-postgres-outbox-no-redis.md`
   - `0003-internationalisation-strategy.md`
   - `0004-single-responsive-pwa.md`
   - `0005-prescription-vault-pickup-verification.md`
   - `0006-auth-jwt-rotating-refresh.md`
5. **Shared TypeScript & Zod Contracts (`packages/shared`)**
   - Added `zod@^4.6.7` in `packages/shared/package.json` for runtime validation shared across `api`, `worker`, and `web`.
   - Exported Prisma-mirrored enums (`src/enums.ts`), supported locales (`am` default, `en` in `src/locales.ts`), `ERROR_CODES` + `ERROR_MESSAGE_KEYS` (`src/errors.ts`), `NOTIFICATION_TYPES` + `OUTBOX_EVENT_TYPES` (`src/notifications.ts`), envelope types and schema helpers (`src/envelope.ts`), and domain Zod v4 request/response schemas (`src/schemas/*.ts`) from `src/index.ts`.
   - Added contract unit tests in `packages/shared/test/contracts.test.mjs`.
6. **Local PostgreSQL Infrastructure & Env Placeholders**
   - Added `infrastructure/docker/docker-compose.yml` (`postgres:16-alpine`, named volume `tenabridge_pgdata`, `pg_isready` healthcheck).
   - Added placeholder-only root `.env.example` and `apps/api/.env.example`.
   - Documented container startup, healthcheck, `psql`, and teardown commands in `infrastructure/README.md`.
7. **Onboarding Linkages (`docs/onboarding/DEVELOPER_GUIDE.md`)**
   - Appended Section 11 ("Architecture v2 (Proposed Baseline)") linking to all new docs and contracts.

---

## Why

Phase 0 establishes a single, concrete contract across all seven teammates (API, worker, database/infrastructure, and frontend PWA) before Phase 1–8 implementation begins. It aligns the repository with `docs/PROJECT_STATE.md` decisions (`D-01`–`D-10`) without moving or renaming any top-level directories.

---

## How to Test

```bash
# 1. Build and test @tenabridge/shared
pnpm --filter @tenabridge/shared build
pnpm --filter @tenabridge/shared test

# 2. Run workspace lint and typecheck
pnpm lint
pnpm typecheck

# 3. Validate OpenAPI 3.1 contract
pnpm dlx --package=@redocly/cli redocly lint docs/api/openapi.yaml

# 4. Validate and start PostgreSQL container
docker compose -f infrastructure/docker/docker-compose.yml config
docker compose -f infrastructure/docker/docker-compose.yml up -d --wait
docker compose -f infrastructure/docker/docker-compose.yml ps
docker compose -f infrastructure/docker/docker-compose.yml down
```

### Observed Verification Results

- `pnpm lint`: passed (4/4 packages: `@tenabridge/api`, `@tenabridge/shared`, `@tenabridge/web`, `@tenabridge/worker`).
- `pnpm typecheck`: passed (4/4 packages).
- `pnpm --filter @tenabridge/shared build`: passed.
- `pnpm --filter @tenabridge/shared test`: 7/7 tests passed.
- `pnpm dlx --package=@redocly/cli redocly lint docs/api/openapi.yaml`: passed with 0 errors and 0 warnings.
- `docker compose -f infrastructure/docker/docker-compose.yml up -d --wait`: verified healthy PostgreSQL startup and clean `down -v` teardown using `POSTGRES_PORT=55432` (host ports `5432`/`5433` were already bound on the test machine).
- Baseline `pnpm install` & `pnpm build` notes (not altered per Phase 0 Task 1):
  - `pnpm install` exits with `ERR_PNPM_IGNORED_BUILDS` (`esbuild@0.28.2`) because `pnpm-workspace.yaml` had an uncommitted `esbuild: set this to true or false` line prior to Phase 0.
  - `pnpm build` passes for `@tenabridge/shared`, `@tenabridge/api`, and `@tenabridge/worker`; `@tenabridge/web` (`next@16.4.4`) fails offline (`next/font/google` fetching `Geist`/`Geist_Mono`) and halts online with `SecurityFatalError` recommending a Next.js security upgrade.

---

## What Needs Coordination Before Phase 1+

See `docs/planning/PROGRESS.md` ("Needs coordination") for the full list:

1. **Repo Owner (`Ahmedmkofficial`)**: Decide `esbuild: false` vs `true` in `pnpm-workspace.yaml` to unblock `pnpm install`, and approve upgrading `next` from `16.4.4`.
2. **Backend (`Abiy`, `Ahmed`) & Infra (`Gabriella`)**: Confirm `/health` vs `/api/v1/health` envelope, multi-pharmacist onboarding to an existing pharmacy, anonymous "no match" search logging via `AuditLog`, and whether `PENDING_REVIEW` / prescription verification need standalone endpoints beyond `POST /pharmacy/reservations/:id/collect`.
3. **All Teammates**: Review `docs/PROJECT_STATE.md` open decisions (`O-01`–`O-05`) and reconcile legacy reverse-bidding references in `docs/onboarding/DEVELOPER_GUIDE.md` and `README.md` once Architecture v2 is approved.

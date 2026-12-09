# Progress log for AI agents and humans

Agents: update this file after every task. Keep it honest and short.

## Current phase
PHASE 0 — Repository bootstrap, contracts and documentation (`feat/architecture-v2`)

## Plan for the current phase
1. Run baseline `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm build` and record results.
2. Create `docs/architecture/ARCHITECTURE.md` with required Mermaid diagrams and double-booking prevention explanation.
3. Create and lint `docs/api/openapi.yaml` (OpenAPI 3.1) covering all v1 endpoints, envelopes, auth, pagination, idempotency, rate limits, and RBAC.
4. Create ADRs `0001` through `0006` in `docs/decisions/`.
5. Implement `@tenabridge/shared` (`packages/shared`) enums, Zod schemas, error codes, notification constants, locales, and envelope types; verify build/typecheck/lint/tests.
6. Create `infrastructure/docker/docker-compose.yml`, root `.env.example`, `apps/api/.env.example`, and update `infrastructure/README.md` (and verify Postgres startup).
7. Append "Architecture v2" section to `docs/onboarding/DEVELOPER_GUIDE.md`.
8. Document doc/schema contradictions and gaps under "Needs coordination", run full verification, complete Definition of done, and write `docs/agy/PR_0.md`.

## Done
- **Task 1 (Baseline checks)**:
  - `pnpm install`: failed with `ERR_PNPM_IGNORED_BUILDS` (`esbuild@0.28.2`). `pnpm-workspace.yaml` already had an uncommitted line `esbuild: set this to true or false` before Phase 0 started (see `DEVELOPER_GUIDE.md` section 4 regarding `ERR_PNPM_IGNORED_BUILDS`). `node_modules` was already populated.
  - `pnpm lint`: passed (4/4 packages: `@tenabridge/api`, `@tenabridge/shared`, `@tenabridge/web`, `@tenabridge/worker`).
  - `pnpm typecheck`: passed (4/4 packages).
  - `pnpm build`: passed for `@tenabridge/shared`, `@tenabridge/api`, `@tenabridge/worker`. `@tenabridge/web` failed in offline sandbox (`next/font/google` could not reach `fonts.googleapis.com` for `Geist` / `Geist_Mono`), and with network access compiled/prerendered 4/4 static pages before halting with `SecurityFatalError` recommending a Next.js security upgrade from `16.4.4`. Left untouched per Task 1 ("Fix nothing unrelated; just report").
- **Task 2 (`docs/architecture/ARCHITECTURE.md`)**: Created system context, container, reserve sequence, reservation state machine, and full Prisma ER Mermaid diagrams, plus plain-language double-booking prevention explanation. Verified Prettier, `pnpm lint`, `pnpm typecheck`.
- **Task 3 (`docs/api/openapi.yaml`)**: Created OpenAPI 3.1 specification covering all v1 endpoints from `PROJECT_STATE.md` section 7 (auth, search/offers, reservations, prescriptions, medications/doses, caregivers, pharmacy, Telegram, notifications, admin, reports), standard envelopes, JWT + httpOnly refresh cookie schemes, pagination, `Idempotency-Key`, rate-limit responses, and RBAC metadata. Validated with `@redocly/cli` (`2.87.0`): 0 errors, 0 warnings.
- **Task 4 (`docs/decisions/0001..0006`)**: Created ADRs 0001 (inventory reservation vs bidding), 0002 (Postgres outbox & LISTEN/NOTIFY vs Redis), 0003 (i18n strategy), 0004 (single responsive PWA), 0005 (prescription vault & pickup verification), and 0006 (JWT + rotating refresh tokens).
- **Task 5 (`packages/shared`)**: Added `zod@4.6.7`, implemented Prisma-mirrored enums, Zod v4 request/response schemas matching `docs/api/openapi.yaml`, `ERROR_CODES` + `ERROR_MESSAGE_KEYS`, `NOTIFICATION_TYPES`, `OUTBOX_EVENT_TYPES`, `SUPPORTED_LOCALES`, API envelopes, and 7 contract tests (`node --test`). Verified `build`, `test` (7/7), `pnpm lint`, and `pnpm typecheck`.

## In progress / next steps (exact commands to resume)
- Task 6: Verify `infrastructure/docker/docker-compose.yml` starts PostgreSQL cleanly and commit infrastructure & env examples.

## Needs coordination (other people's modules, shared contracts, schema changes)
- `pnpm-workspace.yaml` currently has uncommitted `esbuild: set this to true or false` causing `pnpm install` to exit with `ERR_PNPM_IGNORED_BUILDS` (needs repo-owner decision on `true` vs `false`, per `docs/onboarding/DEVELOPER_GUIDE.md` section 4).
- Next.js `16.4.4` triggers `SecurityFatalError` during `next build` when network is available (`https://registry.npmjs.org/-/npm/v1/security/advisories/bulk`) and fails offline due to `next/font/google` fetching `Geist` / `Geist_Mono` (Phase 5 switches fonts to Inter + Noto Sans Ethiopic; team/owner should approve Next.js security upgrade).

## Assumptions made (defaults chosen instead of asking)
- (agent fills in)

## Blockers
- (agent fills in)

## Definition of done checklist (per phase)
- [ ] pnpm lint passes
- [ ] pnpm typecheck passes
- [ ] tests for this phase pass
- [ ] acceptance criteria demonstrably met
- [ ] PR description written (docs/agy/PR_<N>.md)

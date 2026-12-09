# Sprint 1 execution plan (demo by Friday)

Branch: `feat/sprint1` (never commit to develop or main). One stage at a time, in order. Read AGENTS.md, docs/PROJECT_STATE.md, docs/DESIGN.md, docs/api/openapi.yaml, apps/api/prisma/schema.prisma and docs/planning/PROGRESS.md before starting. Read docs/planning/PROMPTS.md for extra detail on Phases 1, 2, 3 and 5.

## Goal and scope
Inventory model (no bidding). A registered patient can search for a medicine and compare pharmacy offers (price, stock, distance). A pharmacist can manage their pharmacy's stock and prices. Out of scope (Sprint 2): reservations, prescriptions, Telegram, caregivers, reports, admin screens. Anything skipped goes under "Deferred" in PROGRESS.md.

Demo path (what must work end to end): patient logs in, searches "metformin", sorts by price, opens and compares offers; a pharmacist logs in, changes a price or stock count; the patient's next search shows the change.

## Environment facts
- Postgres runs in Docker as tenabridge-postgres on localhost:55432 (already set in .env and apps/api/.env; never commit them). Use only this container; never touch other containers.
- Test database: tenabridge_test on the same server.
- Package manager: pnpm. Versions of Next.js, React, TypeScript, ESLint, Tailwind, Prisma, Zod are newer than your training data: read installed docs/versions before using any API.
- Demo accounts (dev only, created by the seed): patient1@tenabridge.test / Demo-Patient-123; pharmacist1@tenabridge.test and pharmacist2@tenabridge.test / Demo-Pharma-123 (different pharmacies, both approved); admin@tenabridge.test / Demo-Admin-123.

## Working method
- After each task: pnpm lint, pnpm typecheck, relevant tests; fix failures properly (never weaken a test or rule); small commits with messages like `feat(api): ...`, neutral wording, no tool names.
- After each stage: update docs/planning/PROGRESS.md (done, next, assumptions, deferred, blockers, exact resume commands), commit, then STOP and print a short summary of what to review. Wait for the instruction "continue".
- If quota or context runs low: commit everything, write exact next steps in PROGRESS.md, stop.
- Choose sensible defaults instead of asking; record them under Assumptions. Ask only before destructive actions (deleting data, force operations, anything outside this repo).
- Every user-facing string uses translation keys (am and en). Errors use the envelope { error: { code, messageKey, details, requestId } }. No health data or secrets in logs.

## STAGE A: Database (PHASE 1 in docs/planning/PROMPTS.md)
1. Install Prisma and client in apps/api. Make `prisma validate` and `prisma generate` pass with apps/api/prisma/schema.prisma (adapt only the generator/datasource blocks and any config file the installed version requires).
2. Initial migration, plus a raw SQL migration: pg_trgm extension and trigram indexes on medicines genericName and brandName; CHECK constraints (quantityReserved >= 0, quantityTotal >= 0, quantityReserved <= quantityTotal, price >= 0, reservation quantity > 0); default system_settings (reservation.holdHours=24, reservation.maxActivePerPatient=2, reservation.requireApproval=false).
3. Prisma client singleton apps/api/src/db/client.ts.
4. Idempotent seed: about 40 chronic-care medicines (include metformin in several strengths, glibenclamide, insulin, amlodipine, enalapril, atenolol, losartan, salbutamol, carbamazepine, etc.; English names, Amharic names only where confident with a comment that they need native-speaker review); 8 fake verified pharmacies in different Addis Ababa sub-cities with plausible coordinates; the demo accounts above; varied inventory (several pharmacies stock metformin at different prices; some out of stock, some low stock).
5. Scripts: db:migrate, db:seed, db:reset, db:studio, db:test:setup.
6. Schema tests against the test database (negative stock and reserved > total rejected; unique constraints).
Done when: reset + seed works from scratch, tests pass.

## STAGE B: Authentication (PHASE 2, reduced)
Under /api/v1: POST auth/register (patient), POST auth/login (email or phone + password), POST auth/refresh, POST auth/logout, GET and PATCH auth/me (preferredLocale). Argon2id; 15-minute access token; refresh token in an httpOnly cookie, stored hashed in RefreshToken and rotated on use (reuse of an old token revokes the chain). Validated config (Zod), middleware (request id, error handler, validation, auth, requireRole), pharmacists in PENDING_APPROVAL blocked from pharmacist routes, basic rate limit on login. Use the shared Zod schemas. Keep GET /health working.
Tests (Vitest + Supertest, test DB): validation errors, wrong password gives a generic message, role denial returns the envelope, refresh rotation and reuse, pending pharmacist blocked.
Deferred: caregiver links, admin approval endpoints, audit log.

## STAGE C: Search and stock API (PHASE 3 items 1, 2, 6)
- GET /api/v1/medicines/search?q=&subCity=&lat=&lng=&sort= : trigram search over generic, brand and Amharic names; verified pharmacies only; returns offers with pharmacy, sub-city, distance (Haversine), price, available quantity (total minus reserved). Sort ONLY by distance, price or availability (default distance). No other ranking.
- GET /api/v1/offers/:inventoryId.
- Pharmacist: GET /pharmacy/inventory, PUT /pharmacy/inventory/:medicineId (price and quantity), POST restock and adjust (required reason). Every change writes a StockMovement; total can never go below reserved; a pharmacist can only touch their own pharmacy; patients are denied.
Tests: matching and ranking, filters, patient denied, pharmacist A cannot edit pharmacy B, validation.
Done when the whole API works with curl against the seeded database. Write the curl examples into docs/DEMO.md as you go.

## STAGE D: Web foundation, login (PHASE 5, reduced)
Read apps/web/AGENTS.md and the installed Next.js docs first. Tailwind theme tokens from docs/DESIGN.md; fonts Inter + Noto Sans Ethiopic via next/font; shadcn/ui compatible with installed versions (only components Sprint 1 needs); next-intl with am and en (no locale prefix; user profile, then cookie, then am) and a script that fails if the two message files differ in keys; route groups (auth), (patient), (pharmacist) with role-aware layouts (patient bottom nav on mobile, pharmacist sidebar on desktop); typed API client with refresh handling and a mock-mode env flag; register and login screens; language switcher; PWA manifest. Works at 360 px and 1280 px.

## STAGE E: Patient search and compare
Search page (large field, recent searches), result cards (pharmacy, sub-city, distance, price in ETB, stock indicator In stock / Low / Out using icon and word), sort by distance, price or availability only, sub-city filter, offer detail and side-by-side comparison of selected offers. Skeleton loading, empty state, error state. A disabled "Reserve" button labelled "Coming in the next release". Playwright test: login, search "metformin", sort by price, open an offer, at 360 px and 1280 px.

## STAGE F: Pharmacist stock screens
Stock table with search, quick price edit, restock/adjust dialog with required reason, low-stock highlighting, loading/empty/error states, usable on a phone. Playwright test: pharmacist changes a price; the patient search then shows the new price.

## STAGE G: Demo and explanation documents
- docs/DEMO.md: start commands (docker, migrate, seed, api, web), accounts, a 5-minute click-by-click script with expected results. Run every step yourself and record what does not work.
- docs/planning/EXPLAIN_SPRINT1.md: plain-language explanation of login, role checks, search and stock updates, plus the 15 questions an instructor is most likely to ask, with short answers.
- docs/USER_GUIDE.md: short guide for patient and pharmacist.
- docs/planning/PR_sprint1.md: PR description.

## Fallback if the API is late
Build Stages D to F against mock mode (fixtures matching docs/api/openapi.yaml) so the screens can be demonstrated; note it in PROGRESS.md.

## Definition of done (check honestly in PROGRESS.md)
- [ ] pnpm lint, typecheck and all tests pass
- [ ] Demo path works end to end on a fresh clone following docs/DEMO.md
- [ ] am and en complete, 360 px and 1280 px checked
- [ ] No secrets committed; .env files untracked

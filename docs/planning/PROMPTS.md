# Phase prompts for TenaBridge

How to use: open the repo folder in your editor, create the branch named in the phase, then paste the **Kickoff prompt** below with the phase number filled in. The agent reads the detailed phase from this file, so you paste something short and the detail never gets lost.

Run ONE phase per session. Phases 1–4 and 6–8 belong to specific teammates (see `PROJECT_STATE.md` section 10): run them only for your own module, or after agreeing with the owner.

---

## Kickoff prompt (paste this, change PHASE and BRANCH)

```
You are a senior full-stack engineer working on the TenaBridge repository.

Task: execute PHASE <N> from docs/planning/PROMPTS.md, completely and carefully.
Branch: <BRANCH> (create it from the latest develop if it does not exist; never commit to develop or main).

Before writing any code:
1. Read AGENTS.md, docs/PROJECT_STATE.md, docs/DESIGN.md, apps/api/prisma/schema.prisma and docs/planning/PROGRESS.md (create PROGRESS.md if missing).
2. Read the full text of PHASE <N> in docs/planning/PROMPTS.md.
3. Write a short plan (numbered tasks) at the top of the PHASE <N> section of docs/planning/PROGRESS.md, then start.

While working: follow AGENTS.md strictly. Verify every library's current docs and installed version instead of relying on memory. After every task: run pnpm lint, pnpm typecheck and the relevant tests, make a small commit, and update docs/planning/PROGRESS.md. If you run low on quota/context or get blocked, commit, record exact next steps in PROGRESS.md, and stop cleanly.

Finish by: running the full checks, filling the "Definition of done" checklist for the phase in PROGRESS.md with honest results, and writing a Pull Request description in docs/planning/PR_<N>.md (what changed, why, how to test, what needs coordination). Do not open or merge the PR yourself.
```

## Resume prompt (use after a quota reset or a crash)

```
Continue the TenaBridge work. Read AGENTS.md, docs/PROJECT_STATE.md and docs/planning/PROGRESS.md. Run `git status` and `git log --oneline -15`, check that the working tree is clean (commit or fix anything left half-done), run pnpm lint, pnpm typecheck and the tests, then continue with the next unfinished task of the current phase exactly as PROGRESS.md describes. Keep updating PROGRESS.md after each task.
```

## Review prompt (use after each phase, ideally in a fresh session)

```
Act as a strict code reviewer for the changes on this branch compared with develop. Check them against AGENTS.md, docs/PROJECT_STATE.md and docs/DESIGN.md. Look for: security holes (authorisation, injection, file upload, secrets), race conditions in reservation/stock code, hard-coded user-facing strings, missing tests, accessibility problems, and anything that touches another teammate's module. Do not fix anything yet. Produce docs/planning/REVIEW_<N>.md with findings grouped by severity and the exact file and line of each.
```

---

# PHASES

## PHASE 0 — Repository bootstrap, contracts and documentation (branch `feat/architecture-v2`)

Purpose: make the plan concrete so the whole team can approve it. This is a documentation and contract proposal. Do not implement features.

Tasks:
1. Run `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm build`. Record the baseline result in PROGRESS.md. Fix nothing unrelated; just report.
2. Do **not** restructure folders. Keep the existing monorepo layout.
3. Create `docs/architecture/ARCHITECTURE.md` with Mermaid diagrams: system context, containers (web PWA, API, worker, Postgres, Telegram), the reserve sequence (patient → API → DB transaction → outbox → worker → Telegram/Socket.IO), the reservation state machine, and an ER diagram generated from the Prisma schema. Include a section "How the reservation transaction prevents double booking" in plain language.
4. Create `docs/api/openapi.yaml` (OpenAPI 3.1) for every endpoint in PROJECT_STATE section 7: paths, request/response schemas, the error envelope, auth scheme, pagination, the `Idempotency-Key` header, rate-limit responses, and role requirements per operation. Validate the file with a linter and fix errors.
5. Create ADRs in `docs/decisions/` (context, decision, consequences, alternatives): 0001 inventory reservation instead of bidding; 0002 Postgres outbox and no Redis; 0003 internationalisation strategy; 0004 single responsive PWA; 0005 prescription vault and verification at pickup; 0006 auth (JWT + rotating refresh).
6. In `packages/shared`, add: enums mirroring the Prisma enums, Zod schemas for the main request/response bodies from openapi.yaml, error codes, notification type constants, the supported-locales list, and the API envelope types. It must build and typecheck. Export cleanly from `src/index.ts`.
7. Add `infrastructure/docker/docker-compose.yml` (PostgreSQL with a named volume and healthcheck), a root `.env.example` and `apps/api/.env.example` with placeholders only, and document the commands in `infrastructure/README.md`.
8. Append a short "Architecture v2" section to `docs/onboarding/DEVELOPER_GUIDE.md` pointing to the new docs.
9. List contradictions or gaps you notice between the documents and the schema in PROGRESS.md under "Needs coordination".

Definition of done: all new docs render; openapi.yaml lints clean; shared package builds; compose file starts Postgres; no existing folder moved; PR description written.

## PHASE 1 — Database and infrastructure (branch `feat/database-infrastructure`, owner: Gabriella)

1. In `apps/api`, install Prisma and its client at the latest stable versions. Read the current Prisma documentation for the installed major version and adapt only the `generator`/`datasource` blocks (and any required config file) so `prisma validate` and `prisma generate` succeed with the existing models.
2. Create the initial migration from the schema. Then add a **raw SQL migration** that: enables `pg_trgm` and adds GIN trigram indexes on `medicines.genericName` and `medicines.brandName`; adds CHECK constraints (`quantityReserved >= 0`, `quantityTotal >= 0`, `quantityReserved <= quantityTotal`, `price >= 0`, `reservations.quantity > 0`); and inserts default `system_settings` (`reservation.holdHours`=24, `reservation.maxActivePerPatient`=2, `reservation.requireApproval`=false).
3. Provide a Prisma client singleton at `apps/api/src/db/client.ts` with graceful disconnect.
4. Write an **idempotent seed script**: about 40 common chronic-care medicines (diabetes, hypertension, asthma, epilepsy, heart disease, etc., several strengths) with English names and `localizedNames.am` filled where confident (mark the file clearly "Amharic names need native-speaker review"); `requiresPrescription` set with a placeholder rule (comment that it needs clinical review); 8 fake pharmacies across different Addis Ababa sub-cities with plausible coordinates; fake demo users for every role with documented dev-only passwords; random but sensible inventory per pharmacy (some out of stock, some low).
5. Add scripts: `db:migrate`, `db:seed`, `db:reset`, `db:studio`, `db:test:setup` (separate test database).
6. Write schema tests (run against the test DB): constraint violations are rejected (negative stock, reserved > total), unique constraints work, cascade deletes behave as intended.
7. Update docs: ERD (Mermaid) in `docs/architecture/`, and a "Database guide" explaining migrations, seeding, resetting, and how teammates request schema changes.
8. Make `docker compose up -d` plus `pnpm db:migrate && pnpm db:seed` work from a clean clone; document it step by step and test it by actually doing it from scratch.

## PHASE 2 — Authentication and user management (branch `feat/auth-user-management`, owner: Abiy)

1. App structure in `apps/api/src`: `config/` (validated env via Zod), `middleware/` (request id, error handler, auth, role guard, validation, rate limit), `modules/auth`, `modules/users`, `lib/`. Keep controllers thin, logic in services.
2. Security basics: helmet, CORS from config, JSON size limit, cookie parser, request logging without sensitive data, rate limiting on login/register/refresh.
3. Endpoints (see PROJECT_STATE section 7): register (patient), register-pharmacist (creates user as `PENDING_APPROVAL` plus a pharmacy as `PENDING`), login (phone or email + password), refresh (rotating; reuse of an old token revokes the whole chain), logout, me, update profile and `preferredLocale`, change password.
4. Passwords: Argon2id. Access token 15 min; refresh token in an httpOnly, secure, SameSite cookie, stored hashed in `RefreshToken`.
5. RBAC: `requireRole(...)`, ownership helpers (`assertOwnsPatient`, `assertPharmacyMember`), and a pharmacist-approval gate (BR: unapproved pharmacists cannot use pharmacist functions).
6. Admin endpoints: list pending pharmacists, approve/reject (updates pharmacy verification too), suspend/reactivate users.
7. Caregiver links: request by phone/email, patient approves/revokes, endpoint returning adherence only for approved links.
8. Audit log entries for login success/failure, role denials, approvals, link changes.
9. Tests with Vitest and Supertest against the test database: registration validation, login failure messages are non-revealing, token rotation and reuse detection, role denial returns the standard error envelope and writes an audit entry, caregiver cannot read before approval or after revocation, rate limits.
10. Export the auth types and error codes through `packages/shared`; document the auth flow for frontend developers in `docs/api/AUTH_GUIDE.md`.

## PHASE 3 — Inventory, search and reservation engine (branch `feat/reservation-engine`, owner: Ahmed)

1. Search: `GET /medicines/search?q=&subCity=&lat=&lng=&sort=` using trigram similarity over generic/brand/localized names; returns offers (pharmacy, distance via Haversine, price, availability, hold duration). Sort only by distance, price or availability. Verified pharmacies only. Also record anonymous "no match" search terms in a table-free way via the audit/analytics approach agreed in PROGRESS (propose, do not invent schema changes: use `docs/decisions`).
2. Offer details: `GET /offers/:inventoryId`.
3. Reservation creation exactly as in PROJECT_STATE section 4 (idempotency key, rules, conditional UPDATE, stock movement, outbox event, pickup code generation with collision retry). Error codes: `STOCK_UNAVAILABLE`, `LIMIT_REACHED`, `PRESCRIPTION_REQUIRED`, `PRESCRIPTION_INVALID`, `IDEMPOTENCY_CONFLICT`.
4. Cancel (patient), collect (pharmacist by code, own pharmacy only, checks prescription at pickup, increments patient no-show on expiry), reject path only if approval mode is on.
5. `expireDueReservations(batchSize)` service using `FOR UPDATE SKIP LOCKED`, exported for the worker. It must be safe to run twice at once and safe to resume after downtime.
6. Pharmacy inventory endpoints: list, upsert, restock, adjust, toggle listing — each writes a `StockMovement` and refuses to drop `quantityTotal` below `quantityReserved`.
7. Prescription endpoints: upload (multipart; allow jpeg/png/pdf; size limit 5 MB; verify real file type by content, not just extension), list, delete, view for the owner or for the pharmacy holding a related reservation. Use a `StorageProvider` interface with a local-disk implementation outside any public path; never expose raw paths.
8. Tests (the important part): 50 parallel reserve requests against stock of 5 → exactly 5 succeed and `quantityReserved` ends at 5; retrying with the same idempotency key returns the same reservation; collect vs expire race on the same reservation ends consistent; cancel releases stock once only; max-active rule; prescription rules; privacy rules (pharmacist sees first name and masked phone only for their own reservations).
9. Document the algorithm in `docs/architecture/RESERVATION.md` in plain language a student can present.

## PHASE 4 — Worker, outbox, notifications and Telegram (branch `feat/telegram-notifications`, owner: Hilina)

1. Worker lifecycle in `apps/worker`: config validation, structured logs, graceful shutdown (finish current batch), health signal, no scheduler code inside the API.
2. Outbox poller: claim batches with `FOR UPDATE SKIP LOCKED`, handler registry per `eventType`, exponential backoff, max attempts then `FAILED` with `lastError`; handlers must be idempotent.
3. Scheduled jobs (Node-Cron or an equivalent chosen and justified in an ADR): expire reservations every minute (calls the Phase 3 service); dose reminders; daily low-supply check (runway at or below the medication's threshold); stale token cleanup.
4. Notification service: creates in-app and Telegram notifications from outbox events with `dedupeKey`; renders text at send time from templates keyed by `type` and the user's locale (`am`, `en`); Telegram texts are generic and never contain medicine names or diagnoses (add a test that scans every template for forbidden patterns).
5. Telegram bot (use a maintained library; read its current docs): one-time deep-link linking (`/start <token>`), commands `/start`, `/help`, `/language`, `/stop`; unlink; handle blocked-bot errors by marking the link inactive and falling back to in-app. Long polling in development, webhook option documented for production.
6. Real-time to browsers: after writing an in-app notification, the worker issues Postgres `NOTIFY`; the API subscribes with `LISTEN` and emits Socket.IO events to the user's room. Implement the API side minimally and coordinate through PROGRESS.md.
7. Tests: backoff and retry, duplicate event delivery, template privacy scan, linking token expiry/single use, locale switching, worker restart mid-batch.
8. Document event types and payloads in `docs/api/EVENTS.md`.

## PHASE 5 — Frontend foundation (branch `feat/web-foundation`, shared: coordinate Ethan, Hale, Abnet)

1. Read `apps/web/AGENTS.md` and the Next.js docs in `node_modules` first. Set up Tailwind theme tokens from `docs/DESIGN.md` (light now, dark tokens defined), fonts via `next/font` (Inter + Noto Sans Ethiopic), global styles.
2. Initialise shadcn/ui compatible with the installed Tailwind and Next versions (verify, do not assume); build the shared component kit listed in DESIGN section 5 under `apps/web/src/components/ui` with a `/dev/design` gallery page (development only) showing every component in `am` and `en`, mobile and desktop widths.
3. i18n with `next-intl` (or the current best choice, justified in an ADR): no locale prefix in URLs; locale from the user profile, then a cookie, then `am`. Messages in `messages/am.json` and `messages/en.json`, namespaced per area. Add a script that **fails CI if any key exists in one locale but not another**. Adding a new language must require only a new JSON file plus a one-line list entry.
4. Route groups: `(auth)`, `(patient)`, `(pharmacist)`, `(caregiver)`, `(admin)` with placeholder pages and role-aware layouts (BottomNav for patient, SidebarNav for others). Each teammate owns their group.
5. Typed API client using the shared Zod types: token refresh handling, error envelope to translated message, request id logging, mock mode for when the API is not ready (MSW or simple fixtures) controlled by an env flag.
6. PWA basics: manifest with icons, theme colour, installability; service worker with an app-shell cache and an offline fallback page. Research the currently supported approach for this Next version (Serwist or a hand-written worker) and record the choice in an ADR. Add IndexedDB helpers (using the `idb` library) for the offline dose queue (schema only; screens come later).
7. Global UX plumbing: toast provider, error boundary, loading/skeleton conventions, `OfflineBanner` driven by connectivity, accessibility lint (eslint-plugin-jsx-a11y) added to the lint config.
8. Tests: component tests for the kit, an i18n parity test, and a Playwright smoke test that loads each route group at 360 px width.

## PHASE 6 — Patient PWA (branch `feat/patient-pwa`, owner: Ethan; requires Phases 2, 3 and 5, or mocks)

1. Auth screens: language choice → register (phone or email) → login; session handling via the API client.
2. Home: today's doses with big "Taken" buttons, medicines running low with remaining days, active reservations with countdown.
3. Medications: list, add (catalog autocomplete or free text), edit, deactivate; dose schedule editor; runway calculation shown in plain words.
4. Dose log with **offline support**: record locally with a client-generated UUID, show "Waiting to sync", sync via `POST /doses/sync` when back online, never duplicate; handle conflicts gracefully; tests that simulate offline/online transitions.
5. Search → results → offer → reserve flow exactly as in DESIGN section 7: filters and sorting limited to the allowed ones, prescription picker when required, confirmation screen with pickup code, countdown, address and directions link. Reserving while offline is disabled with a clear explanation.
6. Reservations list/detail, cancel with confirmation.
7. Prescription vault: camera/gallery upload, preview, label, status badges, delete.
8. Profile: language, Telegram linking (deep link button and status), caregiver requests (approve/revoke), logout.
9. Notification centre (in-app, live updates via Socket.IO).
10. Quality: all text from translation keys (am + en complete), 360 px layout, keyboard and screen-reader pass, Lighthouse run recorded in PROGRESS.md, manual test notes for a real iPhone and a real Android phone (write the checklist; the human runs it).

## PHASE 7 — Pharmacist and caregiver portal (branch `feat/pharmacist-caregiver-portal`, owner: Hale)

1. Pharmacist dashboard: today's reservations by status, low-stock list.
2. Live reservation queue (Socket.IO updates) with filters; reservation detail showing masked patient info and the prescription when relevant.
3. Pickup flow: enter or scan the pickup code (camera QR scanning is optional; code entry must work everywhere), verify prescription, confirm collection, clear success and error states.
4. Inventory management: searchable editable table with quick +/- and price edit, restock and adjustment dialogs with a required reason, CSV import with a preview and error report, low-stock highlighting. Respect that total cannot go below reserved.
5. Caregiver views: linked patients list, adherence summary and recent doses for approved links only; clear messaging when access is pending or revoked.
6. Desktop-first layout that is fully usable on a phone; all strings translated.

## PHASE 8 — Admin dashboard and clinical reporting (branch `feat/admin-dashboard`, owner: Abnet)

1. Coordinate the reporting endpoints and response shapes with the API owners first: write the proposed contract into `docs/api/openapi.yaml` and PROGRESS.md before building screens. Use mock data until the API exists.
2. Admin: user list and detail, suspend/reactivate, pending pharmacist approvals (view licence number, approve/reject with reason), pharmacy list and verification status, audit log viewer with filters.
3. Platform monitoring: counts of active users, reservations by status, search volume, "searches with no match" (shows unmet demand), reservation conversion and no-show rate, worker/outbox backlog if exposed.
4. Clinical reporting for programme managers: adherence and refill-style summaries with date and sub-city filters, aggregated only (never individual patient identities unless the role allows), accessible charts with text alternatives.
5. Exports: PDF and CSV for the filtered view, respecting the viewer's authorised scope; CSV must neutralise spreadsheet-formula injection.
6. Desktop-first, responsive, fully translated.

## PHASE 9 — Hardening and release readiness (branch `chore/hardening`, whole team)

1. End-to-end tests (Playwright) for: register → search → reserve → pharmacist collects; expiry releases stock; caregiver consent flow; offline dose logging and sync; locale switching.
2. Security review against the checklist: authorisation on every endpoint, file upload handling, rate limits, cookie flags, CSP headers, dependency audit (`pnpm audit`), secret scanning, log redaction. Fix findings or document accepted risks.
3. Performance: load test the reservation endpoint and the search endpoint, record results, add missing indexes if needed.
4. Accessibility and i18n audit: automated checks plus a manual pass; missing-key check passes; a native Amharic speaker reviews all strings (record reviewer and date).
5. Documentation: update README, user guide in Amharic and English (patient, pharmacist), deployment guide (production compose, environment variables, backup and restore of Postgres, how to rotate secrets), and refresh SRS section notes with the real, implemented behaviour.
6. Final `PROGRESS.md` report with honest status of every requirement (done / partial / not done) mapped to the SRS IDs.

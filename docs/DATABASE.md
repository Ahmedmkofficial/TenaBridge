# Database guide

## Runtime database

The development database is PostgreSQL in `tenabridge-postgres` on host port `55432`.
The test database is `tenabridge_test` on the same server.

Use `apps/api/.env` for the local `DATABASE_URL` and `TEST_DATABASE_URL`.
Do not commit environment files or real credentials.

## Common commands

Run these from the repository root:

- `pnpm db:migrate` applies pending migrations.
- `pnpm db:migrate:dev --name <name>` creates and applies a development migration.
- `pnpm db:seed` reruns the idempotent seed.
- `pnpm db:reset` resets the development database and reseeds it.
- `pnpm db:studio` opens Prisma Studio.
- `pnpm db:test:setup` applies migrations to `tenabridge_test`.
- `pnpm test:schema` runs database constraint tests against `tenabridge_test`.

## Migrations

Prisma migration SQL is stored in `apps/api/prisma/migrations`.
The initial migration comes from `apps/api/prisma/schema.prisma`.
The raw SQL migration enables `pg_trgm`, adds trigram indexes, adds stock and reservation
CHECK constraints, and inserts default reservation settings.

Schema changes require a reviewed migration. Do not edit an already-applied migration.
Record cross-team schema proposals in `docs/planning/PROGRESS.md` under
"Needs coordination" until the team approves them.

## Seed data

The seed is idempotent. It creates approximately 40 common chronic-care medicines,
eight verified Addis Ababa pharmacies, demo users for the major roles, and varied inventory.
Amharic names in the seed are placeholders and require native-speaker review.
Prescription requirements in the seed are placeholder rules and require clinical review.
All passwords are for local development only and are documented in `docs/planning/SPRINT1_PLAN.md`.

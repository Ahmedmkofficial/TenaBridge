# TenaBridge Infrastructure & Database Coordination

This directory manages containerization, database infrastructure, and deployment manifests for the TenaBridge platform.

## Ownership & Responsibilities

**Owner: Gabriella Zerihun (Database & Infrastructure Engineer)**

Gabriella owns and coordinates the infrastructure, PostgreSQL 16 database setup, Prisma schema, migrations, Docker Compose configurations, and container definitions for the repository.

### Assigned Responsibilities

1. **Database Setup**:
   - PostgreSQL 16 serves as the initial database infrastructure for local development and service runtime.
   - Database credentials, volume persistence, and initial health checks.
   - Redis is excluded from the initial infrastructure scope; introducing Redis later requires an explicit architecture decision record (ADR) and team agreement.
2. **Prisma Integration**:
   - Prisma schema definition, client generation, and migration scripts.
   - Seeding scripts for initial development data.
   - Database connection management within the modular monolith backend (`apps/api`) and background worker (`apps/worker`).
3. **Containerization**:
   - `infrastructure/docker/` container definitions and Docker Compose services for initial local services (PostgreSQL 16).
   - Multi-stage production Dockerfiles for `apps/web`, `apps/api`, and `apps/worker`.

## Guidelines for Other Developers

- Do not introduce independent database clients, raw SQL connections, or conflicting schema migrations.
- Coordinate with Gabriella on required entities, column constraints, indexes, and relations before modifying database schemas.
- Local service configurations should be driven through `docker-compose.yml` maintained under this directory.

## Local PostgreSQL Commands

Copy the placeholder environment files first (adjust values only in untracked `.env` files):

```bash
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

Manage the PostgreSQL 16 container from the repository root:

```bash
# Start PostgreSQL in the background and wait until healthy
docker compose -f infrastructure/docker/docker-compose.yml up -d --wait

# Check container status and healthcheck
docker compose -f infrastructure/docker/docker-compose.yml ps

# View database logs
docker compose -f infrastructure/docker/docker-compose.yml logs -f postgres

# Open a psql shell inside the container
docker compose -f infrastructure/docker/docker-compose.yml exec postgres psql -U tenabridge -d tenabridge

# Stop the container (keeps the named volume tenabridge_pgdata)
docker compose -f infrastructure/docker/docker-compose.yml down

# Stop and delete all local database data (destructive)
docker compose -f infrastructure/docker/docker-compose.yml down -v
```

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

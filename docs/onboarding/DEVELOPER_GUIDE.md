# TenaBridge Developer Onboarding Guide

Welcome to the **TenaBridge** engineering team. This guide provides everything you need to set up your local development environment, understand the workspace architecture, adhere to team ownership boundaries, and contribute using our Git and pull request workflows.

---

## 1. Project Architecture & Workspace Structure

TenaBridge is an offline-first community pharmacy network and medication adherence platform designed for chronic disease management. The codebase is organized as a **modular monolith** with a decoupled background worker managed inside a **pnpm workspace** powered by **Turborepo**.

```text
TenaBridge/
├── apps/
│   ├── api/             # Express.js 5 REST API service (modular monolith)
│   ├── web/             # Next.js 16 (App Router) shared frontend application
│   └── worker/          # Standalone Node.js background worker process
├── packages/
│   ├── config/          # Centralized TypeScript presets (@tenabridge/config)
│   └── shared/          # Shared TypeScript types, schemas, and DTO contracts (@tenabridge/shared)
├── docs/
│   ├── api/             # OpenAPI 3.1 specification and contract audits
│   ├── architecture/    # Software Design Document (SDD) and state machines
│   ├── decisions/       # Architecture Decision Records (ADRs)
│   └── onboarding/      # Team guides and developer documentation
└── infrastructure/      # Docker Compose and PostgreSQL 16 configurations
```

### Architectural Principles

- **Authoritative Backend**: `apps/api` is the single source of truth for business logic and data persistence. Do not duplicate backend domain logic inside Next.js Server Components or Server Actions.
- **Background Processing**: `apps/worker` handles scheduled tasks, outbox notification delivery, and lifecycle expiry. Schedulers must not be embedded directly inside the API process.
- **Shared Contracts**: Reusable schemas, DTOs, and common types live in `packages/shared` and are imported by consuming workspaces via `@tenabridge/shared`.
- **Shared Configuration**: Workspaces extend TypeScript presets from `@tenabridge/config` (`/typescript/node` for backend/worker/shared, `/typescript/nextjs` for web). Strict compiler rules are inherited from root [`tsconfig.base.json`](../../tsconfig.base.json).

---

## 2. Prerequisites & Machine Setup

Verify that your system meets these prerequisites:

- **Operating System**: Linux, macOS, or Windows with WSL2 (Ubuntu recommended).
- **Node.js**: `>= 24.0.0` (Verify with `node -v`).
- **pnpm**: `12.16.1` (Verify with `pnpm -v`).
- **Git**: `>= 2.30.0` (Verify with `git -v`).
- **Docker & Docker Compose**: Needed for local PostgreSQL 16 database.

> [!TIP]
> If you need to manage Node.js versions, consider using `fnm` or `nvm` (`nvm install 24 && nvm use 24`). To install pnpm, run `corepack enable` or `npm install -g pnpm@12.16.1`.

---

## 3. Cloning the Repository

Clone the repository and inspect the active branch:

```bash
git clone https://github.com/Ahmedmkofficial/TenaBridge.git
cd TenaBridge

# Verify the active integration branch
git status
# On branch develop
```

The repository's default branch is `develop`. All feature branches must branch off `develop`.

---

## 4. Installing Dependencies

Install workspace dependencies from the repository root:

```bash
pnpm install
```

> [!NOTE]
> Do not modify `pnpm-lock.yaml` manually. If dependency additions or workspace linking occur, let pnpm handle the lockfile.

---

## 5. Running the Application

TenaBridge provides commands to run the entire stack concurrently or run each workspace independently.

### Running Concurrently (Turborepo)

```bash
pnpm dev
```

This starts `apps/web` (port 3000), `apps/api` (port 4000), and `apps/worker` concurrently with color-coded terminal logs.

### Running Workspaces Individually

You can filter commands to a single workspace:

```bash
# 1. Next.js Frontend Application (http://localhost:3000)
pnpm --filter @tenabridge/web dev

# 2. Express.js REST API (http://localhost:4000)
pnpm --filter @tenabridge/api dev

# 3. Standalone Node.js Background Worker
pnpm --filter @tenabridge/worker dev
```

### Environment Configuration

- **Frontend (`apps/web`)**: Copy `.env.example` to `.env.local`:
  ```bash
  cp apps/web/.env.example apps/web/.env.local
  ```
  The default `NEXT_PUBLIC_API_URL` is set to `http://localhost:4000`.

---

## 6. Code Quality & Verification Commands

Always run code quality checks before submitting your work:

```bash
# Verify Prettier code formatting across the repository
pnpm format:check

# Auto-format all files with Prettier
pnpm format

# Run ESLint across all workspaces
pnpm lint

# Run TypeScript typechecks across all workspaces
pnpm typecheck

# Build all packages and applications for production
pnpm build
```

---

## 7. Team Ownership Boundaries

Each developer owns a designated feature or infrastructure domain:

| Developer             | Role & Feature Domain                                              | Primary Workspace(s)                   |
| :-------------------- | :----------------------------------------------------------------- | :------------------------------------- |
| **Abiy Sebseb**       | Backend — Authentication & User Management                         | `apps/api` (auth domain)               |
| **Abnet Gobezay**     | Frontend — Admin Dashboard & Clinical Reporting                    | `apps/web`                             |
| **Ahmed Hussen**      | Backend — Refill & Reservation Engine                              | `apps/api` (refill/reservation domain) |
| **Ethan Yibeltal**    | Frontend — Patient PWA                                             | `apps/web`                             |
| **Gabriella Zerihun** | Database & Infrastructure — PostgreSQL, Prisma, Migrations, Docker | `infrastructure/`, Prisma, migrations  |
| **Hale Mezgebe**      | Frontend — Pharmacist & Caregiver Portal                           | `apps/web`                             |
| **Hilina Habtachin**  | Telegram Bot & Notifications — Worker notification service         | `apps/worker`, notifications           |

### Rules of Engagement

1. **Domain Boundary Rule**: Work strictly within your assigned domain. Do not modify another team member's domain modules without prior communication.
2. **Database & Migrations**: Gabriella owns the database schema, Prisma migrations, and Docker configurations. If your feature requires new tables, columns, or relations, provide your requirements to Gabriella on [Issue #5](https://github.com/Ahmedmkofficial/TenaBridge/issues/5). Do not create ad-hoc schema migrations or raw database clients.
3. **Shared Contracts**: Changes to `packages/shared`, API schemas in `docs/api/openapi.yaml`, or cross-domain events require coordination on [Issue #8](https://github.com/Ahmedmkofficial/TenaBridge/issues/8).

---

## 8. Git & Pull Request Workflow

### Step 1: Sync with `develop`

Always start from the latest integration branch:

```bash
git checkout develop
git pull origin develop
```

### Step 2: Create a Feature Branch

Use our standardized naming conventions:

```bash
# Feature branch format: feat/<developer-name>/<feature-name>
git checkout -b feat/abiy/auth-routes
git checkout -b feat/ethan/patient-shell
git checkout -b feat/gabriella/prisma-init

# Bugfix branch format: fix/<developer-name>/<issue-name>
git checkout -b fix/ahmed/bid-deadline-calc

# Documentation branch format: docs/<developer-name>/<topic>
git checkout -b docs/hale/pharmacist-guide
```

### Step 3: Commit Your Work

Make atomic, descriptive commits following Conventional Commits:

```bash
git add apps/api/src/modules/auth/
git commit -m "feat(auth): implement session validation middleware"
```

### Step 4: Validate Locally

Ensure all quality gates pass before pushing:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
```

### Step 5: Push and Open a Pull Request

Push your branch to GitHub:

```bash
git push -u origin feat/abiy/auth-routes
```

Then open a Pull Request on GitHub:

- **Base branch**: `develop` (never `main`).
- **PR Title**: Concise summary with conventional prefix (e.g. `feat(auth): session validation`).
- **Description**: Reference the related GitHub issue (e.g. `Resolves #1`) and describe changes.
- **Reviewers**: Request review from affected domain owners.
- **Integration**: Squash and merge will be used to keep `develop` history clean and linear.

---

## 9. GitHub Issues & Project Tracking

GitHub Issues are mapped to each team member's domain:

- **#1**: `[Backend] Authentication & User Management — Abiy`
- **#2**: `[Frontend] Admin Dashboard & Clinical Reporting — Abnet`
- **#3**: `[Backend] Refill & Reservation Engine — Ahmed`
- **#4**: `[Frontend] Patient PWA — Ethan`
- **#5**: `[Database & Infrastructure] PostgreSQL, Prisma & Local Environment — Gabriella`
- **#6**: `[Frontend] Pharmacist & Caregiver Portal — Hale`
- **#7**: `[Integration] Telegram Bot & Notifications — Hilina`
- **#8**: `[Team Coordination] Agree API Contracts, Domain Boundaries & Integration Sequence`

### Labels Used

- **Workstreams**: `workstream:frontend-pwa`, `workstream:backend-api`, `workstream:database-infra`, `workstream:telegram-notifications`, `workstream:qa-integration`.
- **Priorities**: `priority:critical`, `priority:high`, `priority:medium`, `priority:low`.
- **Statuses**: `status:backlog`, `status:ready`, `status:in-progress`, `status:in-review`, `status:blocked`, `status:done`.

---

## 10. Reporting Blockers & Coordinating Integration

- If you are blocked by a missing schema, an unresolved API contract, or an unmerged dependency:
  1. Comment directly on your issue or on [Issue #8 (Team Coordination)](https://github.com/Ahmedmkofficial/TenaBridge/issues/8).
  2. Tag the relevant domain owner with clear context on what is needed.
  3. Update your issue status or notify the team lead so priorities can be rebalanced.
- Do not make assumptions or invent placeholder implementations for another developer's domain. Coordinate early to keep our modular architecture clean and consistent.

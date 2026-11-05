# TenaBridge

Offline-first community pharmacy network and medication adherence platform for chronic care.

## Architecture Overview

TenaBridge is built as a **modular monolith** with a decoupled background worker inside a pnpm and Turborepo workspace.

```text
TenaBridge/
├── apps/
│   ├── api/          # Express.js 5 REST API service (modular monolith)
│   ├── web/          # Next.js 16 (App Router) shared frontend application
│   └── worker/       # Standalone Node.js background worker process
├── packages/
│   ├── config/       # Centralized TypeScript configuration presets
│   └── shared/       # Shared TypeScript types, schemas, and utility functions
├── docs/             # Architecture specifications and decision records
└── infrastructure/   # Docker compose, database, and container orchestration
```

---

## Team Ownership Matrix

Each developer is assigned clear feature and infrastructure boundaries:

| Developer             | Role & Responsibilities                                   | Primary Workspace(s)                                      |
| :-------------------- | :-------------------------------------------------------- | :-------------------------------------------------------- |
| **Abiy Sebseb**       | Backend Developer — Authentication & User Management      | `apps/api` (auth domain)                                  |
| **Abnet Gobezay**     | Frontend Developer — Admin Dashboard & Clinical Reporting | `apps/web`                                                |
| **Ahmed Hussen**      | Backend Developer — Refill & Reservation Engine           | `apps/api` (refill/reservation domain)                    |
| **Ethan Yibeltal**    | Frontend Developer — Patient PWA                          | `apps/web`                                                |
| **Gabriella Zerihun** | Database & Infrastructure Engineer                        | `infrastructure/`, Prisma, PostgreSQL, migrations, Docker |
| **Hale Mezgebe**      | Frontend Developer — Pharmacist & Caregiver Portal        | `apps/web`                                                |
| **Hilina Habtachin**  | Telegram Bot & Notification Developer                     | `apps/worker`, notification integration                   |

> **Important Boundary Rule**: Developers must work within their designated feature areas and avoid modifying another team member's domain logic without prior architectural coordination.
>
> **Shared Contracts Coordination**: Changes to shared API contracts, endpoint schemas, and types in `packages/shared` require prior coordination with the relevant domain owners.

---

## Getting Started

### Prerequisites

- Node.js >= 24.0.0
- pnpm 12.16.1

### Workspace Development Commands

Run from the repository root:

```bash
# Start all development servers concurrently (Turbo)
pnpm dev

# Or run a specific workspace:
pnpm --filter @tenabridge/web dev       # Next.js frontend (http://localhost:3000)
pnpm --filter @tenabridge/api dev       # Express API (http://localhost:4000)
pnpm --filter @tenabridge/worker dev    # Background worker
```

### Quality & Build Commands

```bash
pnpm build          # Run production build across all workspaces
pnpm typecheck      # Run TypeScript typechecks across all workspaces
pnpm lint           # Run ESLint flat configuration across all workspaces
pnpm format:check   # Verify Prettier code formatting
pnpm format         # Format all files with Prettier
```

---

## Integration & Communication

### Frontend & API Communication

- `apps/web` communicates with `apps/api` via HTTP REST.
- Default local API URL: `http://localhost:4000`.
- Copy `apps/web/.env.example` to `apps/web/.env.local` to override local endpoints:
  ```env
  NEXT_PUBLIC_API_URL=http://localhost:4000
  ```
- Business logic resides in `apps/api`. Do not replicate backend domain logic in Next.js Server Components or Server Actions.

### Shared TypeScript Configuration

All workspaces consume presets from `@tenabridge/config`:

- **Node.js applications & packages** (`apps/api`, `apps/worker`, `packages/shared`):
  `"extends": "@tenabridge/config/typescript/node"`
- **Frontend web applications** (`apps/web`):
  `"extends": "@tenabridge/config/typescript/nextjs"`
- Root [`tsconfig.base.json`](tsconfig.base.json) remains the single source of truth for compiler strictness.

### Shared Contracts & Types

- Place reusable schemas, utility types, and DTO contracts inside `packages/shared`.
- Consuming workspaces import from `@tenabridge/shared` (configured via workspace dependencies).

---

## Git & Pull Request Workflow

1. Always branch from `develop`.
2. Use `feature/<name>/<feature-name>` for features, `fix/<name>/<issue-name>` for bug fixes, and `docs/<name>/<change-name>` for documentation.
3. Ensure `pnpm format:check`, `pnpm lint`, and `pnpm typecheck` pass locally before opening a pull request.
4. Target all PRs against `develop`.
5. Use squash merging after approval.

# AGENTS.md — rules for AI coding agents working on TenaBridge

Applies to Antigravity, Gemini CLI, Claude Code, Codex, Copilot and any other agent. A human reviews everything you produce and must be able to explain it, so write clear code and explain non-obvious choices in short comments and in the PR description.

## Read first, every session

1. `docs/PROJECT_STATE.md` — decisions, algorithm, rules. If code and this file disagree, stop and report it. Do not silently pick one.
2. `docs/DESIGN.md` — for any UI work.
3. `apps/api/prisma/schema.prisma` — database truth.
4. `docs/agy/PROGRESS.md` — what is already done, in progress, or blocked.
5. `apps/web/AGENTS.md` — this Next.js version differs from your training data. Read the docs inside `node_modules/next/dist/docs/` before writing Next.js code.

Your training data is out of date for most of this stack (Next.js 16, React 19, Express 5, TypeScript 6, ESLint 10, Tailwind 4, Prisma). **Check installed versions and read the current documentation of each library before using it. Never guess an API from memory.** Never invent package versions: install with the package manager and use what it resolves.

## Repository rules (from the team kickoff)

- Do not move, rename or delete existing top-level folders. The monorepo layout (`apps/web`, `apps/api`, `apps/worker`, `packages/shared`, `packages/config`, `infrastructure/docker`, `docs`) stays.
- Work only on the feature branch you were given. Never commit to `main` or `develop`. Never merge.
- Only edit the module named in your task. If you need a change elsewhere (shared types, schema, another person's module), write it as a proposal in `docs/decisions/` or `docs/agy/PROGRESS.md` under "Needs coordination" and continue with what you can do.
- Shared contracts live in `packages/shared` and `docs/api/openapi.yaml`. Change them only when the task says so.
- Package manager is **pnpm**. Node version per `package.json`. TypeScript strict mode.
- Commit messages: `feat:`, `fix:`, `docs:`, `test:`, `chore:`, `refactor:` + a short description. Small, focused commits.
- **Never commit secrets.** No `.env`, keys, tokens, real personal data. Provide `.env.example` with placeholders. Seed data must be fake.

## Engineering rules

- Business rules live in the API only (services layer). Controllers validate input (Zod), call services, shape responses. Repositories/Prisma calls stay out of controllers.
- Every protected endpoint checks the user's role **and** ownership on the server.
- Reservation and stock changes must be transactional exactly as described in `PROJECT_STATE.md` section 4. Never read-then-write stock without the conditional update.
- All user-facing text goes through translation keys (`am` and `en`). No hard-coded strings in components, API errors or Telegram messages.
- Errors use the envelope in `PROJECT_STATE.md` section 7. Do not leak stack traces or internal details.
- Do not log health data, passwords, tokens or full phone numbers.
- Accessibility and mobile layout are part of "done" for any UI task (see `docs/DESIGN.md`).
- Write tests with the feature, not afterwards. A feature is done only when: it builds, `pnpm lint` and `pnpm typecheck` pass, its tests pass, and the acceptance criteria in the task are demonstrably met.

## Working method (important: usage quotas and long runs)

- Work in small, finished steps. After **each** step: run lint, typecheck and relevant tests, commit, then update `docs/agy/PROGRESS.md` (what was done, what is next, any blockers, commands to resume).
- If you are running out of context or quota, or you are blocked: stop starting new work, make sure everything is committed, update `PROGRESS.md` with exact next steps, and end your turn. Do not leave half-edited files uncommitted.
- Do not stop to ask questions that have a sensible default; choose the default, record it in `PROGRESS.md` under "Assumptions", and continue. Ask only when a wrong guess would damage data, security or another person's work.
- Prefer boring, well-documented libraries. Add a dependency only with a one-line justification in the commit message.
- Do not weaken a test, lint rule or type check to make it pass. Fix the cause.
- Never claim something works unless you ran it. Report failures honestly in `PROGRESS.md`.

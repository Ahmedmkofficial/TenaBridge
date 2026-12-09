# ADR-0004: Single Responsive Progressive Web App (PWA)

- **Status:** Proposed (Architecture v2, [`docs/PROJECT_STATE.md`](../PROJECT_STATE.md) D-07, Section 9; [`docs/DESIGN.md`](../DESIGN.md))
- **Date:** 2026-12-09

## Context

TenaBridge serves multiple user roles on different primary devices: patients mostly use mid-range Android or iOS smartphones on weak mobile networks, while pharmacists, admins, and programme managers primarily work on desktops/laptops (though pharmacists may also use phones). Maintaining separate native apps or separate frontend repositories would split engineering effort across a small team.

## Decision

Build **one responsive Next.js 16 + React 19 PWA** in `apps/web`:

1. **Role-based route groups:** `(auth)`, `(patient)`, `(pharmacist)`, `(caregiver)`, and `(admin)` isolate each teammate's pages and navigation shell while sharing one design system (`shadcn/ui` + Tailwind v4 CSS tokens) and typed API client.
2. **Audience-tailored layouts:**
   - Patient routes are mobile-first (`360 px` baseline, bottom navigation bar, one-thumb primary actions).
   - Pharmacist, caregiver, and admin routes are desktop-first with a left sidebar (`SidebarNav`) that adapts cleanly to mobile widths.
3. **Offline support:** Service worker caches the app shell; IndexedDB stores offline dose logs with client-generated UUIDs (`POST /api/v1/doses/sync`); an unobtrusive `OfflineBanner` disables online-only actions (search, reserve) with clear explanations instead of silent failures.

## Consequences

- **Positive:** Single codebase across Android, iOS, and desktop; shared accessible components and translations; fast iteration for Ethan, Hale, and Abnet inside `apps/web`.
- **Negative / Trade-offs:** iOS Safari PWA push/install behavior has platform quirks ("Add to Home Screen" guidance and real-device testing required); Telegram reminders cover devices without web push.

## Alternatives Considered

- **Separate React Native mobile app + web portal:** Rejected as out of scope and unsustainable for a single-semester team.
- **Two separate Next.js apps (patient vs. portal):** Rejected to avoid duplicating auth, i18n, design tokens, and API client plumbing.

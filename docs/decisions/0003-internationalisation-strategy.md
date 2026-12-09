# ADR-0003: Internationalisation (i18n) Strategy from Day One

- **Status:** Proposed (Architecture v2, [`docs/PROJECT_STATE.md`](../PROJECT_STATE.md) D-06, D-09)
- **Date:** 2026-12-09

## Context

TenaBridge serves patients, caregivers, and pharmacists in Ethiopia, where Amharic (`am`) is the primary daily language for many users alongside English (`en`), with future demand for languages such as Afaan Oromo (`om`) and Tigrinya (`ti`). Hard-coded English strings in UI components, API errors, or worker notifications block translation and break layout when Amharic Ethiopic script (which is taller and often longer) is rendered.

## Decision

1. **Supported locales & default:** Default locale is `am`, with `en` supported from day one. `User.preferredLocale` is stored as a plain `String` (default `"am"`) rather than a database enum so adding a language requires zero DB migrations.
2. **No hard-coded user text anywhere:**
   - **API:** Error responses return a translation `messageKey` (e.g. `errors.stockUnavailable`) and structured `details`, never English sentences.
   - **Notifications:** The `notifications` table stores `type` and `params` JSON. Text is rendered at send time in the recipient's `preferredLocale` (or client-side for in-app notifications).
   - **Web PWA:** Uses translation dictionaries (`messages/am.json`, `messages/en.json`) with no locale prefix in URLs (resolved from user profile, then cookie, then `"am"`), plus CI parity checks so missing keys fail the build. Both `Inter` and `Noto Sans Ethiopic` are loaded with generous line-height (`~1.6` body).
3. **Adding a language:** Requires adding one JSON translation file and one list entry.

## Consequences

- **Positive:** Consistent multilingual experience across Web, API errors, and Telegram bot; future Ethiopian languages can be added cleanly without schema migrations.
- **Negative / Trade-offs:** Requires discipline during development and PR reviews (enforced by key-parity checks and review rules), and native-speaker review of Amharic translations before release.

## Alternatives Considered

- **English-first with retrofitted i18n:** Rejected because Ethiopic typography, line heights, and API error keys are expensive to retrofit across all layers later.
- **Database enum for locales:** Rejected to avoid migrations whenever a new language JSON file is added.

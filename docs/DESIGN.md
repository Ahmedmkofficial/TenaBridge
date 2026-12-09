# TenaBridge — Design System & UI Specification

Goal: a trustworthy, warm, modern healthcare product that feels calm, clear, and effortless to a person who may be unwell, stressed, older, or using a budget phone in English or Amharic.

## 1. Visual Direction & Principles

- **Personality:** Hybrid — professional healthcare reliability with a warm, human, organic feel (avoiding generic SaaS or sterile hospital aesthetics).
- **Density:** Minimal — generous whitespace, clean card separation, one primary action per screen or section.
- **Motion:** Subtle transitions (150–250 ms), strictly honouring `prefers-reduced-motion: reduce`.
- **Clarity:** Never rely on color alone for clinical or stock status; every status badge combines a Lucide icon and a translated text label.
- **Language-aware layout:** Amharic Ethiopic glyphs are taller and wider; layouts avoid fixed English text widths and increase line-height for `:lang(am)`.

## 2. Semantic Color Tokens (`apps/web/src/app/globals.css`)

All UI components consume semantic CSS custom properties exposed through Tailwind v4 `@theme inline`. Hardcoded hex values are never scattered inside components.

| Semantic Token | Light Theme | Dark Theme | Role |
|----------------|-------------|------------|------|
| `--background` | `#F7F5EF` | `#171D19` | Page canvas |
| `--surface` | `#FFFFFF` | `#202923` | Primary cards, nav bars, forms |
| `--surface-elevated` | `#FDFCF9` | `#29352D` | Dialogs, sticky comparison tray, elevated panels |
| `--primary` | `#426B57` | `#9BC5A5` | Primary actions, prices, active highlights |
| `--primary-foreground` | `#FFFFFF` | `#171D19` | Text/icons on `--primary` |
| `--secondary` | `#DCE8DC` | `#344B3B` | Soft primary fills, active nav tabs, soft badges |
| `--secondary-foreground` | `#234232` | `#EDF1EA` | Text/icons on `--secondary` |
| `--accent` | `#E8B982` | `#E8B982` | Warm highlight badges (e.g., Best price) |
| `--accent-foreground` | `#2D2315` | `#2A2116` | Text on `--accent` |
| `--foreground` | `#343A35` | `#EDF1EA` | Primary body & heading text |
| `--muted` | `#EFEAE0` | `#243028` | Subtle muted surface / skeleton fill |
| `--muted-foreground` | `#636B64` | `#A8B3A9` | Readable secondary text (verified ≥ 5.0:1 WCAG AA contrast) |
| `--muted-subtle` | `#737B74` | `#95A296` | Placeholders and decorative icons |
| `--border` | `#E9E5DA` | `#39453D` | Card, table, and input dividers |
| `--destructive` | `#B4322A` | `#F08A82` | Errors, destructive actions, out-of-stock |
| `--success` | `#246A47` | `#7FD19C` | Verified status, in-stock indicators |
| `--warning` | `#9A5B13` | `#F0BD75` | Low-stock alerts, prescription notices |
| `--info` | `#24577A` | `#8EC3E6` | Informational badges, distance tags |

### Contrast verification (WCAG 2.2 AA)

- Light body text (`#343A35`) achieves **10.69:1** on `#F7F5EF`.
- Light primary (`#426B57`) achieves **6.05:1** on `#FFFFFF` and **5.55:1** on `#F7F5EF`.
- Light readable muted text (`#636B64`) achieves **5.05:1** on `#F7F5EF` and **5.50:1** on `#FFFFFF` (palette `#737B74` is preserved in `--muted-subtle` for placeholders/decorative icons where large-text/UI rules apply).
- Dark body text (`#EDF1EA`) achieves **14.98:1** on `#171D19` and **13.10:1** on `#202923`.
- Dark muted text (`#A8B3A9`) achieves **7.90:1** on `#171D19` and **6.90:1** on `#202923`.

## 3. Typography

- **Primary UI font:** `Inter` via `next/font/google` (`--font-inter`).
- **Ethiopic font:** `Noto Sans Ethiopic` via `next/font/google` (`--font-noto-sans-ethiopic`).
- **Line heights:** `1.6` body (`1.75` for `html[lang="am"]`), `1.3` headings (`1.45` for `html[lang="am"]`).
- **Numeric clarity:** `.tabular-nums` is used across ETB prices, stock quantities, and distances.

## 4. Theme Behavior (Light, Dark, System, Zero Flash)

- Managed by `ThemeProvider` (`apps/web/src/components/theme-provider.tsx`) supporting `'light' | 'dark' | 'system'`, persisted under `localStorage['tenabridge-theme']`.
- System theme changes are tracked via `window.matchMedia('(prefers-color-scheme: dark)')` when preference is `'system'`.
- `RootLayout` injects `THEME_INIT_SCRIPT` synchronously in `<head>` and sets `suppressHydrationWarning` on `<html>` so `.dark` and `colorScheme` are applied before first paint across auth, patient, and pharmacist routes with no theme flash.
- `ThemeToggle` switches quickly in the top bar; `ThemeSelector` in Account settings allows choosing Light, Dark, or System explicitly.

## 5. Localization

- Uses `next-intl` with cookie-based locale resolution (`apps/web/src/i18n/request.ts`) and clean non-prefixed URLs.
- **First-time web default:** English (`en`), with Amharic (`am`) available via `LanguageSwitcher`, persisted in the `locale` cookie and synced to `PATCH /api/v1/auth/me` when authenticated.
- Translation parity between `apps/web/messages/en.json` and `apps/web/messages/am.json` is enforced by `pnpm check:i18n` (215 keys).

## 6. Responsive Layout & Accessibility

- Tested across **360px** mobile, **768px** tablet, and **1280px** desktop viewports with zero horizontal overflow.
- **Patient portal (mobile-first):** Top navigation on desktop (`md:flex`), fixed 3-item bottom navigation (`Home`, `Find Medicine`, `Account`) on mobile, single-to-two-column responsive offer cards, sticky comparison bar, and modal detail/comparison dialogs.
- **Pharmacist portal (desktop-first, mobile-usable):** Left sidebar (`250px`) + searchable table on desktop (`md:block`), stacked inventory cards + mobile header sign-out button on phones (`md:hidden`).
- **Accessibility:** Minimum `44px` interactive height/target size enforced globally in `globals.css`, visible `:focus-visible` ring (`3px solid var(--ring)`), skip-to-content links, `aria-pressed`, `aria-current="page"`, `aria-modal="true"` with `Escape` handling, and `role="alert"` / `aria-live="polite"` error and toast feedback.

## 7. Shared UI Component Kit (`apps/web/src/components/`)

- `ui/button.tsx` (`primary`, `secondary`, `outline`, `ghost`, `destructive`, `loading` spinner)
- `ui/input.tsx` (`Input`, `PasswordInput` with show/hide toggle, `Select`)
- `ui/card.tsx` (`Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`)
- `ui/badge.tsx` (`Badge`, `StockBadge` with icon + label)
- `ui/form-field.tsx` (`FormField` with label, required mark, hint, and alert error)
- `ui/dialog.tsx` (`Dialog` modal / mobile bottom-sheet)
- `ui/page-header.tsx` (`PageHeader`)
- `ui/states.tsx` (`LoadingSkeleton`, `PageLoadingState`, `EmptyState`, `ErrorState`, `OfflineBanner`)
- `toast-provider.tsx`, `theme-provider.tsx`, `theme-toggle.tsx`, `language-switcher.tsx`, `locale-shell.tsx`, `brand-mark.tsx`

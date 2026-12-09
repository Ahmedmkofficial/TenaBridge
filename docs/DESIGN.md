# TenaBridge — Design Brief (v1, to be refined by the team)

Goal: a product that feels calm, trustworthy and effortless to a person who may be unwell, stressed, older, on a cheap phone, and reading in Amharic. "Amazing" here means **clear, fast and kind**, not flashy.

## 1. Principles

1. **One main action per screen.** The thing the user came to do is the biggest element.
2. **Reassure, never alarm.** Calm colour; red only for real problems. Never rely on colour alone: every status has an icon and a word.
3. **Fast on weak networks.** Skeleton loaders instead of spinners, small images, no layout jumps.
4. **Language is part of the layout.** Amharic text is taller and often longer. Nothing is sized to fit English.
5. **Respect health data.** Sensitive values are hidden in notifications and previews; no medicine names in places strangers could see.
6. **Works with one thumb.** Primary actions sit in the lower half of the phone screen.

## 2. Look and feel: "calm clinical-modern"

- Soft off-white backgrounds, generous white space, rounded corners (12–16 px), gentle shadows, thin borders.
- Friendly but professional: no cartoon excess. Simple line icons (Lucide). Optional light, flat illustrations for empty states and onboarding.
- Subtle motion only (150–250 ms ease-out). Honour `prefers-reduced-motion`.

## 3. Design tokens (Tailwind v4 theme via CSS variables)

Define these once in the web app's global CSS theme and use only tokens in components, never raw hex values.

| Token | Light value | Use |
|-------|-------------|-----|
| `--color-bg` | `#F7F8F6` | App background |
| `--color-surface` | `#FFFFFF` | Cards, sheets |
| `--color-border` | `#E3E7E3` | Dividers |
| `--color-text` | `#14211D` | Body text (contrast ≥ 7:1 on bg) |
| `--color-text-muted` | `#55645F` | Secondary text (contrast ≥ 4.5:1) |
| `--color-primary` | `#0F766E` | Main buttons, links (deep teal) |
| `--color-primary-soft` | `#E1F2EF` | Selected rows, soft badges |
| `--color-accent` | `#F59E0B` | Highlights, countdowns |
| `--color-success` | `#15803D` | Collected, in stock |
| `--color-warning` | `#B45309` | Low stock, expiring soon |
| `--color-danger` | `#B91C1C` | Errors, out of stock |
| `--color-info` | `#1D4ED8` | Information |

Dark mode: define the same tokens with dark values (bg `#0E1513`, surface `#16201D`); implement after the main flows work.

Spacing scale: 4 px base. Radius: 8 / 12 / 16 / full. Minimum tap target: **44×44 px**. Base font size 16 px (never smaller than 14 px for text people must read).

## 4. Typography

- Latin: Inter (or system sans-serif fallback). Ethiopic: **Noto Sans Ethiopic** (load via `next/font`, with the Ethiopic subset). Both must be in the font stack for every locale.
- Amharic needs more line height: use ~1.6 for body text, ~1.35 for headings.
- Scale: 12 / 14 / 16 / 18 / 20 / 24 / 30. Headings semi-bold; numbers (prices, counts) use tabular figures.
- Prices display as `ETB 245.00` style with locale-aware formatting. Dates are formatted per locale; consider an Ethiopian-calendar display option later (store UTC always).

## 5. Component kit

Build on **shadcn/ui (Radix primitives) + Tailwind**, themed with the tokens above. Use `lucide-react` icons. Required shared components: Button (primary/secondary/ghost/destructive, loading state), Input/PasswordInput/PhoneInput, Select, Checkbox/Switch, Card, Badge and `StatusBadge` (icon + text), Dialog, bottom Sheet (mobile), Tabs, Toast, Skeleton, EmptyState, ErrorState, OfflineBanner, LanguageSwitcher, PageHeader, BottomNav (patient, mobile), SidebarNav (pharmacist/admin, desktop), DataTable (sortable, responsive: becomes cards on small screens), Countdown, StockIndicator, PrescriptionPicker, FileUploader (camera or gallery).

All components: keyboard accessible, visible focus ring, ARIA labels from translations, tested at 360 px and 1280 px widths.

## 6. Layout by audience

- **Patient (mobile-first):** bottom navigation with 4–5 items (Home, Search, Medications, Reservations, Profile). Home shows today's doses, medicines running low, active reservations with countdown. Single-column, large cards.
- **Pharmacist (desktop-first, works on phone):** left sidebar. Main screen is a live reservation queue plus fast pickup-by-code entry. Inventory is an editable table with quick +/- and search.
- **Caregiver:** simple list of linked patients, big adherence summary per patient.
- **Admin / programme manager:** dashboard cards + filters + charts (use accessible colours and text labels) + export buttons.

## 7. Key screens and UX details

- **Search:** big search field, recent searches, forgiving spelling, Amharic and English names. Result cards show pharmacy, distance, price, stock indicator (In stock / Low / Out), and "Reserve". Filter by sub-city, sort by distance / price / availability only (D-08).
- **Reserve:** shows price, quantity stepper, selected prescription (if needed), hold duration in plain words, one clear Confirm button. On success: large pickup code, countdown, pharmacy address and a "Get directions" link.
- **Prescription vault:** capture with camera or choose a file, preview, label, status badge (Unverified / Verified / Rejected / Expired).
- **Offline:** a persistent but unobtrusive banner; actions that need internet are disabled with a short explanation, never silently failing. Dose logging works and shows "Waiting to sync".
- **Empty states** explain what to do next. **Errors** are human sentences from translation keys, never raw messages.
- **Onboarding:** language choice first (Amharic / English), then three short screens at most.

## 8. Accessibility and quality bar

WCAG 2.2 AA. Contrast checks on all token pairs. Screen-reader labels. Works at 200% text zoom. Reduced-motion support. Lighthouse targets on a mid-range Android profile: Performance ≥ 85, Accessibility ≥ 95, PWA installable.

## 9. Things the team still must decide with the instructor/client

Logo and product name styling; final illustration style; Ethiopian calendar display; whether dark mode ships in v1.

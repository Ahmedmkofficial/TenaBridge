# Sprint 1 Demo & Verification Guide

## 1. Start the Stack (Fresh Local Environment)

1. Start PostgreSQL (`tenabridge-postgres` on port `55432`):

```bash
docker compose -f infrastructure/docker/docker-compose.yml up -d
```

2. Ensure environment files exist (never commit `.env` or `apps/api/.env`):

- `.env` (from `.env.example`, using `POSTGRES_PORT=55432`)
- `apps/api/.env` (from `apps/api/.env.example`, pointing `DATABASE_URL` and `TEST_DATABASE_URL` to `localhost:55432` and `CORS_ORIGIN=http://localhost:3000`)

3. Apply migrations and seed demo data:

```bash
pnpm db:migrate
pnpm db:seed
```

4. Start the API and Web apps (in two terminals, or `pnpm dev`):

```bash
# Terminal 1 (Express API at http://localhost:4000)
pnpm --filter @tenabridge/api dev

# Terminal 2 (Next.js PWA at http://localhost:3000)
pnpm --filter @tenabridge/web dev
```

*(For production-mode testing, run `pnpm build` then `pnpm --filter @tenabridge/api start` and `pnpm --filter @tenabridge/web start`.)*

---

## 2. Seeded Development Accounts

Created by `apps/api/prisma/seed.ts` (development/demo only):

| Role | Email | Phone | Password | Pharmacy |
|------|-------|-------|----------|----------|
| Patient | `patient1@tenabridge.test` | `+251911000001` | `Demo-Patient-123` | — |
| Pharmacist 1 | `pharmacist1@tenabridge.test` | `+251922000001` | `Demo-Pharma-123` | Sunshine Pharmacy (Bole) |
| Pharmacist 2 | `pharmacist2@tenabridge.test` | `+251922000002` | `Demo-Pharma-123` | Addis Care Pharmacy (Arada) |

---

## 3. End-to-End Browser Demo Script

### Part A — Patient Search & Pharmacy Comparison (Mobile 360px or Desktop)

1. Open `http://localhost:3000` (redirects to `/login`). Confirm English is loaded by default.
2. Optional check: toggle the language switcher (`አማ` / `EN`) and theme toggle (Light / Dark); confirm layout and contrast adapt cleanly. Return to `EN`.
3. Sign in with `patient1@tenabridge.test` / `Demo-Patient-123`.
4. Confirm redirect to `/patient` showing the patient welcome dashboard (`Hello, Mulu`) and quick search box.
5. Search for **`Metformin`** (or click the `Metformin` chip) -> navigates to `/patient/search?q=Metformin`.
6. Review matching verified pharmacy offers sorted by lowest price. Try filtering by sub-city (`Bole`) or changing sort order (`Highest stock`).
7. Click **Compare** on two offers, then click **Compare offers (2)** to open the side-by-side comparison modal showing the **Best price** and **Most stock** highlights. Close the modal.
8. Click **View pharmacy details** on an offer to view pharmacy address, phone, verification badge, and prescription notice.
9. Navigate to **Account** (`/patient/profile`) and click **Log out** (revokes refresh token cookie and returns to `/login`).

### Part B — Pharmacist Inventory Update & Isolation

10. Sign in with `pharmacist1@tenabridge.test` / `Demo-Pharma-123`.
11. Confirm redirect to `/pharmacist/inventory` showing KPI cards (Total SKUs, Publicly visible, Low stock, Out of stock) and any low-stock warning banner.
12. Filter by **`Metformin`** and click **Edit price & stock** on Metformin 500 mg:
    - Enter `-5` price or negative stock -> confirm client validation blocks submission with clear feedback.
    - Enter a valid lower price (e.g., **`29.25`**) and stock count (e.g., **`25`**), then save -> confirm toast notification and refreshed table row.
13. Click **Log out**, then sign in as `pharmacist2@tenabridge.test` / `Demo-Pharma-123`.
14. Confirm Pharmacist 2 sees only Addis Care Pharmacy's inventory (Sunshine Pharmacy's `29.25 ETB` price is not visible or editable here). Log out.

### Part C — Verify Updated Price in Patient Search

15. Sign back in as `patient1@tenabridge.test` / `Demo-Patient-123` and search **`Metformin`** again.
16. Confirm **Sunshine Pharmacy** now appears first (lowest price) with **`29.25 ETB`** and updated availability.

---

## 4. API Curl Reference

### Patient login

```bash
curl -s -c /tmp/tenabridge-cookies.txt \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"patient1@tenabridge.test","password":"Demo-Patient-123"}' \
  http://localhost:4000/api/v1/auth/login
```

Save the `accessToken` response value as `PATIENT_TOKEN`.

### Search metformin by price

```bash
curl -G \
  -H "Authorization: Bearer $PATIENT_TOKEN" \
  --data-urlencode 'q=metformin' \
  --data-urlencode 'sort=price' \
  --data-urlencode 'subCity=Bole' \
  http://localhost:4000/api/v1/medicines/search
```

### Open an offer

```bash
curl \
  -H "Authorization: Bearer $PATIENT_TOKEN" \
  http://localhost:4000/api/v1/offers/INVENTORY_ID
```

### Pharmacist login & inventory update

```bash
curl -s -c /tmp/tenabridge-pharmacist-cookies.txt \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"pharmacist1@tenabridge.test","password":"Demo-Pharma-123"}' \
  http://localhost:4000/api/v1/auth/login
```

Save the pharmacist `accessToken` as `PHARMACIST_TOKEN`.

```bash
curl \
  -H "Authorization: Bearer $PHARMACIST_TOKEN" \
  http://localhost:4000/api/v1/pharmacy/inventory
```

```bash
curl -X PUT \
  -H "Authorization: Bearer $PHARMACIST_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"quantityTotal":25,"price":"72.50","isListed":true,"movementType":"ADJUSTMENT","note":"Price update"}' \
  http://localhost:4000/api/v1/pharmacy/inventory/MEDICINE_ID
```

Restock or adjust an existing medicine:

```bash
curl -X POST \
  -H "Authorization: Bearer $PHARMACIST_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"quantity":5,"reason":"Supplier delivery"}' \
  http://localhost:4000/api/v1/pharmacy/inventory/MEDICINE_ID/restock
```

```bash
curl -X POST \
  -H "Authorization: Bearer $PHARMACIST_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"quantityTotal":20,"reason":"Physical stock count"}' \
  http://localhost:4000/api/v1/pharmacy/inventory/MEDICINE_ID/adjust
```

Automated API smoke check script:

```bash
./scripts/demo-api-check.sh
```

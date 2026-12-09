# Sprint 1 demo

## Start

```bash
docker compose -f infrastructure/docker/docker-compose.yml up -d
pnpm db:migrate
pnpm db:seed
pnpm --filter @tenabridge/api dev
```

The API runs at `http://localhost:4000`.

## Patient login

```bash
curl -s -c /tmp/tenabridge-cookies.txt \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"patient1@tenabridge.test","password":"Demo-Patient-123"}' \
  http://localhost:4000/api/v1/auth/login
```

Save the `accessToken` response value as `PATIENT_TOKEN`.

## Search metformin by price

```bash
curl -G \
  -H "Authorization: Bearer $PATIENT_TOKEN" \
  --data-urlencode 'q=metformin' \
  --data-urlencode 'sort=price' \
  --data-urlencode 'subCity=Bole' \
  http://localhost:4000/api/v1/medicines/search
```

## Open an offer

Use an `inventoryId` returned by search:

```bash
curl \
  -H "Authorization: Bearer $PATIENT_TOKEN" \
  http://localhost:4000/api/v1/offers/INVENTORY_ID
```

## Pharmacist login

```bash
curl -s -c /tmp/tenabridge-pharmacist-cookies.txt \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"pharmacist1@tenabridge.test","password":"Demo-Pharma-123"}' \
  http://localhost:4000/api/v1/auth/login
```

Save the pharmacist `accessToken` as `PHARMACIST_TOKEN`.

## List and change own inventory

```bash
curl \
  -H "Authorization: Bearer $PHARMACIST_TOKEN" \
  http://localhost:4000/api/v1/pharmacy/inventory
```

```bash
curl -X PUT \
  -H "Authorization: Bearer $PHARMACIST_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"medicineId":"MEDICINE_ID","quantityTotal":25,"price":"72.50","isListed":true,"movementType":"RESTOCK","note":"Supplier delivery"}' \
  http://localhost:4000/api/v1/pharmacy/inventory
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

The patient's next search shows the updated price or availability.

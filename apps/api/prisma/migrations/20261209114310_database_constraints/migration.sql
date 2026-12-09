CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "medicines_genericName_trgm_idx"
  ON "medicines" USING GIN ("genericName" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "medicines_brandName_trgm_idx"
  ON "medicines" USING GIN ("brandName" gin_trgm_ops);

ALTER TABLE "pharmacy_inventory"
  ADD CONSTRAINT "pharmacy_inventory_quantityTotal_nonnegative"
  CHECK ("quantityTotal" >= 0),
  ADD CONSTRAINT "pharmacy_inventory_quantityReserved_nonnegative"
  CHECK ("quantityReserved" >= 0),
  ADD CONSTRAINT "pharmacy_inventory_reserved_within_total"
  CHECK ("quantityReserved" <= "quantityTotal"),
  ADD CONSTRAINT "pharmacy_inventory_price_nonnegative"
  CHECK ("price" >= 0);

ALTER TABLE "reservations"
  ADD CONSTRAINT "reservations_quantity_positive"
  CHECK ("quantity" > 0);

INSERT INTO "system_settings" ("key", "value", "updatedAt") VALUES
  ('reservation.holdHours', '24', NOW()),
  ('reservation.maxActivePerPatient', '2', NOW()),
  ('reservation.requireApproval', 'false', NOW())
ON CONFLICT ("key") DO NOTHING;

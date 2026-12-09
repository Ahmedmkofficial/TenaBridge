-- Add family tracking and rotation replacement lineage to refresh_tokens.
-- Use a temporary DEFAULT gen_random_uuid() so pre-existing rows receive distinct families,
-- then drop the default so application code sets familyId explicitly.
ALTER TABLE "refresh_tokens"
  ADD COLUMN "familyId" UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN "replacedById" UUID,
  ALTER COLUMN "revokedAt" SET DATA TYPE TIMESTAMP(6);

ALTER TABLE "refresh_tokens"
  ALTER COLUMN "familyId" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "refresh_tokens_familyId_revokedAt_idx" ON "refresh_tokens"("familyId", "revokedAt");

-- CreateIndex
CREATE INDEX "refresh_tokens_userId_familyId_idx" ON "refresh_tokens"("userId", "familyId");

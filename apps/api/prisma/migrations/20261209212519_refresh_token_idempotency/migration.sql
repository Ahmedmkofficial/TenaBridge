-- CreateTable: persistent distributed idempotency records for refresh-token rotation
CREATE TABLE "refresh_token_idempotency" (
    "id" UUID NOT NULL,
    "requestId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "familyId" UUID NOT NULL,
    "consumedTokenHash" TEXT NOT NULL,
    "replacementTokenId" UUID NOT NULL,
    "encryptedReplacementToken" TEXT NOT NULL,
    "replacementExpiresAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(6) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_token_idempotency_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "refresh_token_idempotency_requestId_key" ON "refresh_token_idempotency"("requestId");

-- CreateIndex
CREATE INDEX "refresh_token_idempotency_consumedTokenHash_idx" ON "refresh_token_idempotency"("consumedTokenHash");

-- CreateIndex
CREATE INDEX "refresh_token_idempotency_expiresAt_idx" ON "refresh_token_idempotency"("expiresAt");

-- CreateIndex
CREATE INDEX "refresh_token_idempotency_userId_idx" ON "refresh_token_idempotency"("userId");

-- AddForeignKey
ALTER TABLE "refresh_token_idempotency" ADD CONSTRAINT "refresh_token_idempotency_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

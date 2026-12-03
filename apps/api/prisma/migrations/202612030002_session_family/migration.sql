-- Additive: existing sessions remain valid; NULL denotes the original root id.
ALTER TABLE "Session" ADD COLUMN "familyId" TEXT;
CREATE INDEX "Session_userId_familyId_idx" ON "Session"("userId", "familyId");

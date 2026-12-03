-- Additive, reversible by disabling the nonce guard; do not drop data on rollback.
CREATE TABLE "OAuthNonce" ("hash" TEXT NOT NULL, "expires" TIMESTAMP(3) NOT NULL, CONSTRAINT "OAuthNonce_pkey" PRIMARY KEY ("hash"));
CREATE INDEX "OAuthNonce_expires_idx" ON "OAuthNonce"("expires");
REVOKE ALL ON TABLE "OAuthNonce" FROM PUBLIC, anon, authenticated;

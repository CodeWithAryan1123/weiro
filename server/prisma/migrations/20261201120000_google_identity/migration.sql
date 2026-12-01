ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL,
  ADD COLUMN "googleSubject" TEXT,
  ADD CONSTRAINT "User_sign_in_method" CHECK ("passwordHash" IS NOT NULL OR "googleSubject" IS NOT NULL);
CREATE UNIQUE INDEX "User_googleSubject_key" ON "User"("googleSubject");
CREATE TABLE "GoogleChallenge" (
  "nonce" TEXT PRIMARY KEY,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "GoogleChallenge_expiresAt_idx" ON "GoogleChallenge"("expiresAt");

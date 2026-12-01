CREATE TABLE "RequestLimit" (
  "bucket" text PRIMARY KEY,
  "hits" integer NOT NULL,
  "expiresAt" timestamptz NOT NULL
);
CREATE INDEX "RequestLimit_expiresAt_idx" ON "RequestLimit" ("expiresAt");

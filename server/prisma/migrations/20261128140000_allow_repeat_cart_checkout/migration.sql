BEGIN;

CREATE UNIQUE INDEX "Cart_one_active_per_user_idx"
  ON "Cart" ("userId")
  WHERE "status" = 'ACTIVE' AND "userId" IS NOT NULL;

DROP INDEX "Cart_userId_status_key";

COMMIT;

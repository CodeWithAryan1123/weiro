ALTER TABLE "NotificationLog" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "nextAttemptAt" TIMESTAMP(3);
CREATE INDEX "NotificationLog_nextAttemptAt_idx" ON "NotificationLog"("nextAttemptAt");

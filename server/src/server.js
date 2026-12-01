import { databaseReady } from './services/readiness.service.js';
import { deliverDueAccountMail } from './services/notification.service.js';
import app from './app.js';
import { env } from './config/env.js';
import { logError, logInfo } from './utils/logger.js';
import { prisma } from './utils/prisma.js';
import { retryDueWebhookEvents } from './services/payment-webhook.service.js';
import { expireDueCheckouts } from './services/checkout-expiry.service.js';
import { retryDueRefunds } from './services/payment-refund.service.js';

if (env.nodeEnv === 'production' && !(await databaseReady())) {
  await prisma.$disconnect();
  throw new Error('Production database is unavailable or migrations are incomplete');
}

const server = app.listen(env.port, () => {
  logInfo('server_started', { port: env.port, env: env.nodeEnv });
});

let maintenance;
let refundMaintenance;
let mailMaintenance;
let limitCleanup;
let nextLimitCleanup = 0;
function maintainCheckout() {
  if (maintenance) return;
  maintenance = retryDueWebhookEvents()
    .catch((error) => logError('payment_webhook_retry_batch_failed', error))
    .then(() => expireDueCheckouts())
    .catch((error) => logError('checkout_expiry_batch_failed', error))
    .finally(() => { maintenance = null; });
}
function runMaintenance() {
  if (env.nodeEnv === 'production' && !limitCleanup && Date.now() >= nextLimitCleanup) {
    nextLimitCleanup = Date.now() + 15 * 60000;
    limitCleanup = prisma.$executeRaw`DELETE FROM "RequestLimit" WHERE "expiresAt" <= now()`
      .catch(error => logError('request_limit_cleanup_failed', error))
      .finally(() => { limitCleanup = null; });
  }
  maintainCheckout();
  if (!mailMaintenance) mailMaintenance = deliverDueAccountMail()
    .catch((error) => logError('account_email_batch_failed', error))
    .finally(() => { mailMaintenance = null; });
  if (!refundMaintenance && env.razorpayKeyId && env.razorpayKeySecret) {
    refundMaintenance = retryDueRefunds()
      .catch((error) => logError('refund_retry_batch_failed', error))
      .finally(() => { refundMaintenance = null; });
  }
}
const maintenanceTimer = setInterval(runMaintenance, 30000);
maintenanceTimer.unref();
runMaintenance();

async function shutdown(signal) {
  logInfo('server_stopping', { signal });
  clearInterval(maintenanceTimer);
  server.close(async () => {
    await Promise.all([maintenance, refundMaintenance, mailMaintenance, limitCleanup]);
    await prisma.$disconnect().catch(() => {});
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

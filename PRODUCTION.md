# WEIRO Production Deployment & Operations Checklist

## 1. Environment Configuration
1. Copy `server/.env.example` to `server/.env` and populate all secrets.
2. Ensure `NODE_ENV=production`, `COOKIE_SECURE=true`, and `CLIENT_ORIGIN` matches your HTTPS frontend origin(s).
3. Use distinct randomly generated JWT access and refresh secrets of at least 32 characters. Configure the PostgreSQL URL, Razorpay key pair and webhook secret, and SMTP host. Supply both SMTP credentials if the relay requires authentication.
4. The production client defaults to same-origin `/api`. For a separate API host, set `VITE_API_URL` to its HTTPS API base when building. The first allowed client origin is the storefront used for emailed links.
5. Use `npm --workspace server start` for production and `npm run dev:server` for local development. The production entry point validates configuration and the migrated database before opening its listener. Package `server/prisma/migrations` with the API. Demo seeding is restricted to local development. Remove or rotate any demo credentials previously installed on a shared database.

## 2. Build & Database Migrations
Set `SHIPPING_COUNTRIES` to the comma-separated country names your carrier serves. Local development accepts all destinations when the list is empty. Publish store-approved terms, privacy disclosures and contact details before opening checkout.

```bash
npm ci
npm run prisma:generate
npx --workspace server prisma migrate deploy
npm run build
```

## 3. Reverse Proxy & HTTPS
- Terminate TLS at Nginx / Caddy / Cloudflare and forward `/api/*` to the Node server (`PORT=5000`).
- Forward `/robots.txt`, `/sitemap.xml`, `/product/*` and `/collections/*` to Express. Package the built `client/dist/index.html` alongside the server so direct product and collection visits receive published share metadata. Set the first `CLIENT_ORIGIN` to the public storefront origin.
- Serve `client/dist/` statically with SPA fallback (`try_files $uri /index.html;`) and immutable cache headers on `/assets/*`.
- Set `TRUSTED_PROXY_CIDRS` to the addresses of the reverse proxies you operate and configure them to overwrite forwarded headers. Production request limits share PostgreSQL counters across instances.

## 4. Database Backup Strategy
- Schedule automated daily PostgreSQL backups (`pg_dump --format=custom`) with 30-day retention and off-site encrypted storage (e.g., S3 / GCS).
- Example daily cron (02:00 UTC):
  ```cron
  0 2 * * * pg_dump --format=custom "$DATABASE_URL" > /var/backups/weiro/weiro-$(date +\%F).dump
  ```
- Test backup restoration monthly against a staging database.

## Account email

Apply the account-mail migration before starting the updated server. Set the first `CLIENT_ORIGIN` to the public HTTPS storefront and configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, sender and credentials. The storefront host must serve the SPA at `/verify-email` and `/reset-password`.

Verification confirms ownership of the account email. Shopping and sign-in remain available while verification is pending. Verification links expire after 24 hours and password reset links after one hour. A successful reset revokes existing refresh sessions.

The API checks the durable mail queue every 30 seconds. Monitor `NotificationLog` by type (`EMAIL_VERIFICATION` or `PASSWORD_RESET`), status, attempt count and next attempt time. Repeated `RETRY` rows or an aging `QUEUED` backlog warrant checking SMTP and the API worker. `SENT` records SMTP acceptance. Expired requests can be reissued through the storefront.

## 5. Payments & Monitoring
- Use `/api/health/live` for liveness (the existing `/api/health` also serves this purpose). Route traffic only when `/api/health/ready` returns 200. It returns 503 when PostgreSQL is unavailable, a migration is unfinished, or an expected migration is missing. These probes do not contact Razorpay or SMTP. Verify those deliveries separately in staging.
- Configure Razorpay webhook URL (`https://your-domain/api/payments/webhook`) with `RAZORPAY_WEBHOOK_SECRET`.
- Accepted webhook deliveries persist their payment details before settlement. The API retries due events stored as `RECEIVED` or `FAILED` with backoff. Alert on persistent retry failures and inspect stored events for the gateway order mapping.
- Investigate `payment_reconciliation_required` alerts and the Payment review column in Admin Orders. Confirm the charge in Razorpay before resolving it. This includes captures for cancelled orders and captures with a mismatched total or currency. An order with an open gateway payment cannot be cancelled through the storefront or admin status control.
- Legacy webhook rows created before the payment migration need a provider redelivery to recover their missing payload. Review legacy orders with `inventoryStatus=UNTRACKED` before taking payment or releasing stock.
- Checkout holds last 30 minutes. Customers can resume from Account → Orders while a hold is active. The API releases expired stock and coupon holds transactionally. Captures arriving after the hold is released are flagged for payment review.
- On upgrade, pending orders with tracked stock get a 30-minute window. Historical coupons lacked order references, so the migration does not adjust old coupon counters.
- Aggregate JSON stdout/stderr logs from `server/src/utils/logger.js` into your log/alerting stack (e.g., Datadog, CloudWatch, or Grafana Loki) and alert on `level: "error"`.
# Google sign-in

Create a Web application client in Google Cloud and register the exact storefront origins, including `http://localhost:5173` for local development if applicable. Set `GOOGLE_CLIENT_ID` in the server environment and restart the API. The browser uses Google Identity Services in popup mode. Only the public client ID is needed. Apply the Google identity migration before enabling the button.

Forward the API through the storefront origin in production. Serve the Google Identity Services script, frames, styles and connections under the storefront content security policy and allow same-origin popups. Existing customers can sign in with their current method and link Google in Account → Profile. In staging, verify signup, returning sign-in, account linking and return to checkout using a designated test account.


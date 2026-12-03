# Silver Jewellery Store

Premium silver jewellery e-commerce monorepo with a customer storefront, checkout, Razorpay payments, and a protected administration workspace.

## Architecture

- `client`: React + Vite single-page application with React Router, React context and component state, CSS Modules, Framer Motion, and Lucide React.
- `server`: Express API with Prisma ORM and PostgreSQL configuration.
- `server/prisma`: Prisma schema and migrations.

## Prerequisites

- Node.js 20+
- npm 10+
- PostgreSQL 14+ (local or hosted)

## Installation

```bash
npm install
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
```

Set `DATABASE_URL` in `server/.env` to your PostgreSQL connection string. Then initialize Prisma:

```bash
npm run prisma:generate
npm run prisma:migrate -- --name init
```

This repository now includes a preserved baseline migration and subsequent integrity/index
migrations under `server/prisma/migrations`. For an existing local database, the baseline
was reconciled with the already-present schema without resetting data. For future schema
changes, create and review a migration locally, then apply committed migrations with:

```bash
cd server
npx prisma migrate dev --name describe_the_change
npx prisma migrate deploy
```

Never run `prisma migrate reset` against the development database unless the data has been
backed up and the reset has been explicitly approved. To verify the current database:

```bash
cd server
npx prisma migrate status
```

## Running

Run each application in a separate terminal:

```bash
npm run dev:server
npm run dev:client
```

- API: `http://localhost:5000`
- Health check: `http://localhost:5000/api/health`
- Client: `http://localhost:5173`

The client uses `VITE_API_URL` to call the API. CORS is restricted to the configured client origin.

## API overview

All catalogue endpoints are public:

- `GET /api/products?page=1&limit=12&category=rings&sort=price-asc`
- `GET /api/products/:slug`
- `GET /api/categories`
- `GET /api/collections`

Customer endpoints require the authenticated user's HTTP-only authentication cookie:

- `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/:itemId`
- `DELETE /api/cart/items/:itemId`, `PATCH /api/cart/shipping`
- `GET /api/wishlist`, `POST /api/wishlist/items`
- `GET /api/addresses`, `POST /api/addresses`, `DELETE /api/addresses/:addressId`
- `GET /api/orders`, `POST /api/orders`
- `POST /api/coupons/validate`
- `POST /api/reviews`
- `POST /api/newsletter`

Cart checkout endpoints:

- `POST /api/checkout`

Guest carts use an HTTP-only `weiro_guest_cart` cookie and merge into the authenticated customer cart on the next cart request after login. Prices, stock, shipping, coupons, and totals are recalculated inside the checkout transaction.

Authentication endpoints use HTTP-only, SameSite cookies:

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `POST /api/auth/verify-email`
- `POST /api/auth/forgot-password`
- `POST /api/auth/reset-password`
- `GET /api/account/me`
- `PATCH /api/account/profile`
- `POST /api/account/change-password`

The API uses Prisma transactions for order creation and inventory reservation. Invalid customer requests return explicit `400`, `401`, `404`, or `409` responses.

## Advanced customer experience

The application also provides:

- Verified-purchase reviews and ratings.
- Persistent wishlist and recently viewed products.
- Category/collection recommendations.
- Availability notification requests.
- Order history, cancellation requests, return requests, shipment status, and tracking data.
- Gift wrapping, gift messages, and certificate flags on checkout orders.
- Notification logging with optional SMTP delivery.
- Product metadata, JSON-LD structured data, `robots.txt`, and `sitemap.xml`.

To send real transactional email, configure the `SMTP_*` values in `server/.env`. Without SMTP,
development mode records notifications as `SKIPPED_NO_SMTP` and logs the email subject without
claiming that an email was delivered.

## Razorpay test mode

Add test credentials to `server/.env` only; never commit them:

```env
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
```

The secret is used only by the backend. The frontend receives only the public `RAZORPAY_KEY_ID` as part of the payment-order response.

Configure a Razorpay webhook in the Dashboard for:

```text
http://localhost:5000/api/payments/webhook
```

Use the same `RAZORPAY_WEBHOOK_SECRET` in Razorpay and the server. The webhook route reads the raw request body and verifies `x-razorpay-signature`; duplicate event IDs are ignored. Payment callbacks are also verified server-side using the Razorpay order ID, payment ID, and signature before an order is marked paid.

Payment endpoints:

- `POST /api/payments/order`
- `POST /api/payments/verify`
- `POST /api/payments/webhook`
- `POST /api/payments/refund` (admin role only)

## Admin dashboard

Open `http://localhost:5173/admin` after signing in with a user whose database role is `ADMIN`.
Admin APIs are mounted under `/api/admin` and require both the HTTP-only access cookie and
the `ADMIN` role. The dashboard includes overview metrics, product archive/create actions,
order status management, inventory adjustments, customers, coupons, newsletter subscribers,
taxonomy visibility, and homepage banner management.

The banner feature adds the `Banner` Prisma model. After configuring `DATABASE_URL`, apply
the schema before starting the server:

```bash
npm run prisma:generate
npm exec --workspace server -- prisma migrate deploy
npm --workspace server run prisma:seed
```

For local development, promote a known user to an administrator directly in PostgreSQL:

```sql
UPDATE "User" SET role = 'ADMIN' WHERE email = 'admin@example.com';
```

The catalogue seed leaves administrator provisioning to a trusted database operator. Review
and rotate or retire older demo accounts before deploying. Role changes made in PostgreSQL
are recorded in Admin → Audit history with the database login as the actor.

## Quality checks

```bash
npm run lint
npm run build
```

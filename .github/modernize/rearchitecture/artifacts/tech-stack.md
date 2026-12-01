# Technology stack

- Node.js >=20, npm workspaces: `package.json:4`, `package.json:17`.
- React 18, React Router 7, React context and component state, Framer Motion, Lucide React: `client/package.json:12`.
- Vite 6 build/dev server: `client/package.json:19`.
- Express 4, Helmet, CORS, cookies, rate limiting: `server/package.json:19`, `server/src/app.js:1`.
- Prisma 6 with PostgreSQL datasource: `server/package.json:18`, `server/prisma/schema.prisma:1`.
- bcryptjs and jsonwebtoken for authentication: `server/src/services/auth.service.js:1`.
- Razorpay SDK: `server/package.json:24`, `server/src/services/payment.service.js:1`.

## Runtime blockers

`DATABASE_URL` is mandatory for Prisma but the UI intentionally falls back to temporary products/cart behavior when the database is unavailable. This creates two incompatible runtime truths. Razorpay credentials and webhook secret are also mandatory for payment paths.

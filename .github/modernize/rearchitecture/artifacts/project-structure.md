# Project structure

## Project type

A JavaScript monorepo with a Vite React single-page client and an Express/Prisma API server. The client owns presentation, routing, temporary catalogue fallback, and browser session state. The server owns authentication, catalogue queries, carts, checkout, inventory, orders, and Razorpay payment transitions.

## Functional domains

- Discovery: home, category/collection navigation, catalogue filters, sorting, search, product detail.
- Identity: registration, login, refresh, logout, email verification, password recovery.
- Commerce: guest/authenticated cart, shipping selection, checkout, coupon validation, order creation.
- Payments: Razorpay order creation, signature verification, webhooks, refunds.
- Customer account: profile, orders, addresses, wishlist, reviews; several client views are placeholders.
- Platform: health endpoint, security middleware, Prisma persistence, seed data, environment configuration.

## Layers

- Client routes/pages: `client/src/App.jsx`, `client/src/pages/*`.
- Client shared modules: `client/src/context`, `client/src/services`, `client/src/data`, `client/src/utils`.
- HTTP/API layer: `server/src/routes`, `server/src/controllers`, `server/src/middlewares`.
- Domain services: `server/src/services`.
- Persistence: `server/prisma/schema.prisma`, `server/src/utils/prisma.js`.

The main optimization boundary is the client/API contract and the checkout/payment transaction boundary, not a full rewrite.

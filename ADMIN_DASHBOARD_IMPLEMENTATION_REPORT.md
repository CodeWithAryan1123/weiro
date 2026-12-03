# Admin dashboard implementation report

## Baseline and changes

The existing dashboard included shared sign-in with database-backed role checks, captured revenue and refund reporting, transaction-backed refunds and fulfillment, audited inventory adjustments and catalogue changes, coupon management, review moderation and paginated lists. The gap analysis records the starting point.

| Area | Change |
|---|---|
| Overview | Added recent orders, recent audit entries, order counts by status for the selected period and a sales and refund summary export. Capture and refund figures still use the same payment ledger. |
| Products | Added publication filtering, category and collection assignment, weight and purity controls, JPEG uploads and creation of variants on existing products. Variant creation validates nonzero overrides and creates inventory in the same transaction. Photo URLs remain editable for replacement, reordering and removal from a product. |
| Orders | Added item prices, delivery address snapshot, totals breakdown and failed attempts in order details. Added payment attention and exact customer filters. Existing shipment, cancellation and refund operations use their existing services. |
| Returns | Moved the return queue to shared search, status filters, sorting, pagination and retry states. Kept refund linkage and stock rules in the existing transaction-backed services. |
| Inventory | Added available-stock filtering, movement history and low-stock threshold editing. Staff must enter a reason. Database row locking protects both the quantity check and update. |
| Customers | Added a read-only order history with exact customer ID filtering and links to full order details. |
| Marketing | Added draft, publish, edit and archive controls for homepage banners, JPEG upload, priority and storefront links. Added category and collection creation and editing with live product counts. Retained coupon and newsletter workflows. |
| Reviews | Added submission dates and pending/published filters. |
| Audit | Added combinable actor email, action, entity and UTC date filters with filtered-page JSON downloads. Database role updates generate entries that record the database session identity. |
| Shared admin tools | Added a direct link to the existing profile and password forms, unread counts per administrator, current-page JSON exports, clearer loading feedback and visible keyboard focus. |

## Files and interfaces

- `client/src/pages/Admin.jsx` and `Admin.module.css` contain the admin screens, filters, exports, notifications and accessibility changes.
- `client/src/components/PhotoUpload.jsx`, `client/src/services/adminApi.js` and `client/vite.config.js` wire authenticated uploads and development image delivery.
- `server/src/routes/admin.routes.js` and `server/src/controllers/admin.controller.js` extend existing lists and mutations. New routes cover variant creation, inventory movements, taxonomy mutations, banner edits, notifications and image upload.
- `server/src/controllers/store-image.controller.js` and `server/src/app.js` provide a size-limited JPEG upload and immutable public reads by content hash.
- `server/prisma/schema.prisma` and `server/prisma/migrations/20261202090000_admin_operations/migration.sql` add image storage and an admin notification read timestamp. The migration allows audit entries with a database actor and adds a role-change trigger. It was applied locally without deleting existing data.
- `server/prisma/seed.js` and `README.md` remove default administrator provisioning from the demo seed and document operator-managed roles.
- `server/tests/admin-operations.integration.js`, `server/tests/commerce-fixtures.js` and `client/tests/admin-pagination.smoke.mjs` extend the regression coverage.

## Verification results

| Check | Result |
|---|---|
| Prisma client generation and migration deployment | Passed. The local store readiness endpoint returned ready. |
| Unit suite | 17 passed. |
| Fresh PostgreSQL integration suite | 40 passed. One earlier run exposed fixture interference with the low-stock total. The new fixture now archives its test product before later tests run. |
| Chromium smoke tests | All seven scripts passed. The extended admin checks exercised confirmations, search, pagination, audit export, notification acknowledgement and banner publication at 320 px. |
| Lint, production build and bundle budgets | Passed. |
| Running local services | The admin page returned HTTP 200. The admin API returned HTTP 401 without a session. |
| Type checking | The repository has no dedicated type-check command. |

## Controls and remaining release work

Admin APIs use authenticated database role checks and no-store caching. Product, banner, inventory and taxonomy writes use transactional audit records. JPEG uploads accept up to 3 MB and are served with a fixed image type. Removing a reference from a product or replacing a banner leaves the immutable blob in storage. Hosting must forward `/api/media/*` through the storefront origin.

Notifications are in-app counts refreshed when the overview loads or when an administrator selects Refresh. Low-stock counts reflect recent changes to currently low variants. The notification read marker is account-wide across devices. Audit attribution for direct PostgreSQL role changes identifies the database session account. Shared database logins limit person-level attribution.

Coupons remain storewide under the existing checkout rules. The application uses one administrator role. Exports contain the filtered page or overview aggregates, and order exports include refund entries. Full-range export jobs, granular roles, targeted coupons, push notifications and automatic media cleanup are outside the implemented scope. Seeded admin credentials from older versions need operator review on any shared database.

The local workflows are ready for review. Production sign-off requires staging checks for live Razorpay captures, refund settlement and webhooks, and confirmation that the reverse proxy serves uploaded images from the storefront origin. The browser regressions use fixtures. The test checklist records what ran locally.

# Admin dashboard gap analysis

Baseline taken from the working tree before this implementation. The React admin page calls the Express admin router. Authentication verifies the session and then reads the role from PostgreSQL. Prisma transactions and the payment and fulfillment services own mutations. The public catalogue reads the same tables.

| Module | Required functionality | Current status | Missing functionality | Priority |
|---|---|---|---|---|
| Overview | Captures, refunds, net, counts, date ranges, stock alerts, review links, recent activity and analytics | Partially implemented | Recent payments omit orders without payments. Recent admin activity and order status breakdown absent. | High |
| Products | CRUD, publication, prices, variants, pictures, measurements and availability | Partially implemented | Editing existing variants and URL images works. No file picker, publication filter, collection assignment or way to add a variant after creation. Variant creation accepts zero prices. | High |
| Orders | Search, status, detail, tracking, cancellation, partial and full refunds | Partially implemented | Item price, totals breakdown and delivery snapshot absent from detail. Failed attempts filtered out unless flagged for review. | High |
| Returns | Request, approve/reject, receive, optional restock, refund, history | Partially implemented | Dedicated paged queue has no search or status filter. Existing fulfillment and refund services enforce transitions. | Medium |
| Inventory | Available stock, adjustments, reasons, movement history and thresholds | Partially implemented | Locked adjustment checks exist. Threshold read-only, history unavailable and generic reason prefilled. | High |
| Customers | Read-only customer search, counts, join date and purchase history | Partially implemented | No customer detail or exact customer order drill-down. | High |
| Marketing | Coupons, banners, subscribers, categories and collections | Partially implemented | Homepage selects first eligible banner. No banner editing, priority control or file upload. Taxonomy is read-only. Coupons apply storewide under existing schema. | High |
| Reviews | Rating, content, product, date, search, pending filter and moderation | Partially implemented | Date omitted and publication state cannot be filtered. | Medium |
| Audit | Search, entity, actor, action, dates, changes and filtered export | Partially implemented | Free search combines actor and action. Dedicated combinable filters missing. Role changes outside the application lack attribution. | High |
| Authentication | Shared login, role checks, expiration, logout | Partially implemented | DB role guard and session checks exist. Development seed sets a predictable administrator password and can promote a matching user. | High |
| Profile | Account details, supported changes, password | Partially implemented | Shared account form exists but no direct navigation from admin. | Medium |
| Notifications | Stock, failed payments, orders, returns and reviews | Partially implemented | Stock and payment exceptions visible. No unread indication or queue for other events. | Medium |
| Reporting and navigation | Server pages, filters, sorting, exports and feedback | Partially implemented | Lists use a fixed sort order. Only the audit page exports. | Medium |
| Storefront synchronization | Products, coupon validity, banners, inventory and review publication | Needs verification | Existing catalogue and checkout tests cover parts. Verify administration changes through public reads with isolated fixtures. | High |

Primary sources: server/src/controllers/admin.controller.js, server/src/services/{payment-refund,order-inventory,fulfillment}.service.js, server/src/routes/admin.routes.js, server/src/middlewares/auth.middleware.js, server/prisma/{schema.prisma,seed.js}, client/src/pages/{Admin,Home,Account}.jsx and server/tests.

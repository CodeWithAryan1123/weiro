# Admin dashboard test checklist

| Area | Verification | Result |
|---|---|---|
| Overview | Compare captured, refunded and net amounts with fixture ledger. Check historical reconciliation, date filter, reserved stock and unread acknowledgement. | Passed in PostgreSQL and browser fixtures. Live reconciliation requires staging. |
| Products | Create and edit, set collections and publication, add variant, reject zero override, archive and preserve historical orders. | Passed in PostgreSQL API fixtures. |
| Product and banner images | Restrict upload to admins, deduplicate by content hash and serve bytes with the declared JPEG type. Existing catalogue tests cover image replacement. | Passed in PostgreSQL API fixtures. Hosted proxy and operator upload review pending. |
| Orders | Page past 100 rows, combine search and status, inspect item price and drill into the exact customer's orders, reject an unauthorized read, confirm fulfillment and release eligible holds. | Passed in PostgreSQL and browser fixtures. |
| Refunds | Exercise partial and full refund, pending refunds, retry after lost response, duplicate prevention and balance limit. | Passed with local gateway and webhook fixtures. Live provider settlement requires staging. |
| Returns | Validate eligibility, approve and reject, record receipt once, optionally restock and link refunded state. | Passed in PostgreSQL fixtures. |
| Inventory | Compare on hand, reserved and available; update threshold; run competing negative adjustments; inspect movement history. | Passed in PostgreSQL fixtures. |
| Customers | Search, count orders, filter exact customer history and enforce read permissions. | Passed in PostgreSQL fixtures. |
| Marketing | Coupon update and checkout quote enforcement, banner draft/publication/edit/archive on the public storefront, newsletter deduplication and category/collection assignment. | Passed in PostgreSQL fixtures. Browser fixture covered editing and publishing a banner at 320 px. |
| Reviews | Verify pending and published filters, moderation and public visibility, including unpublishing. | Passed in PostgreSQL fixtures. |
| Audit | Verify rollback on audit failure, actor/action/entity filters, role changes, date validation, before/after display and filtered JSON export. | Passed in PostgreSQL and browser fixtures. |
| Sign-in and permissions | Shared login, customer rejection, credential change revocation and profile journey. | Passed in local fixtures. Production identity and sessions require staging. |
| UX | At 320 px, verify order details and marketing controls fit. Test mobile navigation, action confirmations, search, pagination and filtered audit export. | Passed in Chromium fixtures. |
| Tooling | Unit tests, PostgreSQL integration suite, lint, Vite production build, bundle budgets and browser smoke tests. | See recorded command results in the implementation report. This JavaScript project has no separate type-check script. |

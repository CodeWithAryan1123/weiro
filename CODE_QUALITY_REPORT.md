# Code quality review

## Changes with clear ownership

The admin route previously mixed navigation, list loading, financial displays, order actions, taxonomy and product editing in one file of over 830 lines. Workflow modules now load independently. Shared pagination, confirmations and currency formatting have one implementation. The dashboard still uses server pagination.

The catalogue now separates card selection from full product hydration. Both representations derive prices from the same in-stock variant ordering. The card contract is covered by comparisons against the existing endpoint. Rating aggregation removes per-review arrays from listings and detail metadata. The separate review feed still returns review bodies.

Search no longer makes every header import the shop stylesheet. Removed obsolete shop header and overlay selectors. Search cleanup aborts obsolete fetches. The public request helper releases pending entries even when a request fails. Home can show categories if the highlights request fails. It reserves the first category row while loading.

No blanket memoization was added. The session provider already memoizes its value. Cart reads already share pending work around serialized writes. Checkout quotes, order recovery, payment retries, refund state and stock locks were retained. Caching those responses would create a freshness problem without evidence of benefit.

## Remaining work in priority order

1. **Measure real shopping sessions.** Record real image LCP, mobile interaction latency, checkout and admin traces on representative hardware. Investigate the slower observed detail API and bag paints. Separate database time, rendering and network delay before further edits.
2. **Scale review and reporting reads.** Introduce an opt-in paginated review feed with accessible load-more controls before migrating existing consumers. Test large order histories, refund aggregation, search and deep offsets with realistic data. Confirm the new indexes are used before expanding indexing.
3. **Extend image processing to uploads.** Generate derivatives during upload processing, record actual dimensions and publish versioned URLs. The current helper assumes the studio original width for local candidates. Non-studio uploads fall back to their original bytes. Test high-density screens and real photography.
4. **Reduce remaining component complexity.** Account.jsx, Checkout.jsx, ProductDetail.jsx and the order editor still combine multiple workflows. Extract independently tested sections alongside future changes. Several CSS modules retain dense legacy formatting. Avoid deleting dynamic selectors without route coverage.
5. **Improve release evidence.** Run live provider sandbox journeys, deployment rollback checks and an independent security review. Confirm production monitoring, backup recovery and load capacity. The Prisma CLI also reports deprecated package.json configuration that needs migration before Prisma 7.

No dependency was removed without evidence. No production readiness certification follows from local tests alone.

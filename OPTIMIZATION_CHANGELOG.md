# Optimization changelog

This describes the performance pass on the existing working tree. Earlier storefront, Google sign-in, catalogue and admin changes also exist in the workspace.

## Storefront

- [Catalogue requests](client/src/services/catalogueApi.js) opt into compact cards. Identical overlapping public reads share one promise, removed on success or failure. Search has its own cancellation signal. There is no persistent product, price or inventory cache.
- [HTTP client](client/src/services/httpClient.js) omits the JSON content type for bodyless requests. This avoids triggering cross-origin preflight solely for that header. Explicit upload headers remain supported.
- [Home](client/src/pages/Home.jsx) receives categories independently of product highlights, reserves category space, and requests featured items only when the best-seller list is empty. That saves a request when sales exist. An empty best-seller list adds a sequential round trip for highlights.
- [SearchButton](client/src/components/SearchButton.jsx) loads [SearchOverlay](client/src/components/SearchOverlay.jsx) on demand. Closing or editing a search cancels pending work. Overlay styles moved to SearchOverlay.module.css. Shop.module.css no longer carries obsolete local header and overlay rules.
- CatalogueCard.jsx, Home.jsx and SearchOverlay.jsx use [responsive image candidates](client/src/utils/catalogueImage.js) and explicit dimensions. ProductDetail.jsx prioritizes the main photo and defers thumbnails. The homepage hero retains high priority.

## Server, images and data

- [Product service](server/src/services/product.service.js) retains the default response. The optional card view selects one photo, category name, pricing fields and just enough variant data for availability and quick add. PostgreSQL computes approved rating counts and averages. The full listing and card view share price, availability, ordering and rating logic. Ordinary searches skip per-candidate variant price ranking unless a price filter or sort needs it. Empty pages skip hydration.
- [Media controller](server/src/controllers/store-image.controller.js) supports width=360 on existing hash URLs. It returns a pre-encoded WebP where available and the original JPEG otherwise. Existing URLs and upload storage are preserved. No runtime transcoder was added.
- Ship all 44 files under [thumbs](server/prisma/catalogue/thumbs/) with the server. Ensure the proxy includes the width query in its cache key. The existing immutable cache relies on content-addressed originals. Use a new rendition URL if changing encoder settings for already cached content. To regenerate studio derivatives, build the client, set CHROME_BIN and run `node client/tests/encode-catalogue.mjs`. Arbitrary admin uploads still use their original JPEG.
- [Admin controller](server/src/controllers/admin.controller.js) combines three all-time order counts into a single filtered aggregate. Revenue, capture and refund accounting stay separate from these counts.
- [Schema](server/prisma/schema.prisma) and [additive migration](server/prisma/migrations/20261203150000_recent_admin_activity/migration.sql) add newest-first indexes with an ID tie breaker on payments and audit events. Applied locally. No records were deleted. Standard index construction can briefly block writes. Schedule an appropriate deployment window on large databases and inspect actual plans.

## Admin and tooling

- [Admin](client/src/pages/Admin.jsx) retains navigation, overview and moderation. Products, inventory, marketing and order-related screens load by workflow from AdminProducts.jsx, AdminInventory.jsx, AdminMarketing.jsx and AdminOrders.jsx. Returns and customer history share the order module. AdminShared.jsx holds lists, tables, confirmations and downloads. The paise formatter lives in client/src/utils/adminCurrency.js.
- Extended server/tests/studio-catalogue.integration.js and admin-operations.integration.js for projection parity, photo formats and upload fallback. Added client/tests/performance.mjs and tightened client/tests/bundle-budget.mjs.
- The existing Google retry work was included in testing. A successful callback now clears the previous error in GoogleSignIn.jsx.
- No package additions, removals, version updates, environment changes or external deployments. Keep old hashed client chunks available during rollouts for already-open tabs.

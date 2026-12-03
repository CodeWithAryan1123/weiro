# WEIRO performance audit | baseline before implementation

## Scope and architecture

The working tree includes earlier unpublished catalogue and Google UI changes. Baseline is that tree, not HEAD. Inventory covered 53 client source files, 62 server source files, Prisma schema and migrations, test suites and CI. Review concentrated on rendering, query and request paths. This is not a line-by-line correctness certification.

Vite builds React with route-level Suspense, CSS Modules and a session provider. Public pages use fetch and the shared HTTP client. The header reads the cart, whose service already coalesces reads around serialized writes. Checkout requests a server quote and uses order recovery. Express controllers and services use Prisma/PostgreSQL. Payment observations, refunds, stock reservations and expiry workers coordinate persisted state. Admin lists already page on the server. Media is content-addressed and immutable. Preserve those boundaries, live prices and transaction isolation.

## Findings

|Severity|Location|Evidence, expected impact and intervention|
|---|---|---|
|High|server/src/services/product.service.js, listProducts|Every candidate incurs a lateral variant price selection plus a separate active-variant check. Restrict price selection to price filters and sorts. Preserve availability and stable pagination.|
|High|Same service, productInclude and mapProduct|Cards download complete inventory, descriptions, galleries and collections. Approved reviews grow without bound in memory. Offer an opt-in projection, aggregate ratings in PostgreSQL and retain the default contract.|
|High|client/src/components/CatalogueCard.jsx, Home.jsx, SearchButton.jsx|Small displays request original images. The 44 studio JPEGs total 4,014,040 bytes. Supply smaller encoded derivatives while retaining originals and fallback.|
|Medium|client/src/pages/Admin.jsx|All editors and fulfilment tools ship on overview. Split by workflow and retain shared list behaviour. Recent overview lists already have limits. Investigate global time ordering where composite indexes lead with unrelated columns.|
|Medium|Home.jsx, catalogueApi.js, SearchButton.jsx|Both merchandising lists are fetched even when one is discarded. Duplicate concurrent public reads and abandoned typeahead work consume resources. Request fallback conditionally, share only outstanding reads and cancel abandoned searches.|
|Medium|Shop.module.css, SearchButton.jsx|Shared header imports shop styling and search code on pages that never open search. Separate overlay and remove verified obsolete selectors. Preserve dialog focus and keyboard behaviour.|
|Medium|Home.jsx and shared layout|Two baseline runs recorded 0.103 early layout shift with images blocked. Investigate loading placeholders and reserve space. Real media and font timing need field verification.|
|Watch|Product reviews, admin reporting, checkout and background jobs|Review listing is unbounded. Revenue aggregation and deep offsets need production-sized plans. Changing review pagination requires coordinated clients. Avoid speculative caches or changes to monetary state transitions.|

## Baseline

Production output 408,789 bytes. Entry 205,923 bytes (68,175 gzip), admin route chunk 47,799 bytes. Default 12-item response 22,700 bytes, median 22.16 ms. Price sort 25,472 bytes, median 22.82 ms. Storefront 12.46 ms and Azure detail 11.27 ms. Three-run synthetic median FCP/LCP in milliseconds was 72/104 home, 68/152 shop, 68/120 detail and 52/84 guest bag. External and media requests were blocked. These samples do not establish field speed. See the comparison for conditions and limitations.

# WEIRO performance comparison

## What changed for shoppers

The strongest evidence is smaller catalogue responses and image transfers. The local shop paint improved in the quieter repeat, while the homepage and empty bag painted later. These results do not establish a site-wide speedup.

## Production build and images

Bytes from Vite output, with gzip measured using Node zlib. Route chunks exclude shared imports.

|Metric|Before|After|Interpretation|
|---|---:|---:|---|
|Entry JS|205,923|202,793|3,130 fewer bytes|
|Entry JS gzip|68,175|67,002|1.7% smaller|
|Admin named chunk|47,799|23,324|51.2% smaller. Editors and shared dependencies now have separate chunks|
|Admin named chunk gzip|14,288|7,749|Excludes shared imports|
|Home named chunk gzip|2,762|2,901|Small increase|
|Entire client dist|408,789|412,799|4,010 additional bytes across all routes|
|One recorded build, seconds|7.01|4.65|Single runs, sensitive to machine load|
|44 studio photos, original versus 360px delivery option|4,014,040|491,146|87.8% fewer bytes when all small alternatives are selected|

The WebP files add 491,146 bytes on the server and are outside client dist. Originals remain available. The comparison is for the complete set, not the weight of a single visit. Chrome selected the 360px alternative at 375 CSS pixels, DPR 1, and decoded the 617px original on detail. Other screen densities may select the original.

## Local API

Same local 48-product PostgreSQL store, sequential requests to port 5000, three warmups then 20 samples per path. Times include consuming the response body. Median averages positions 10 and 11. P95 uses position 19. Body sizes are decoded JSON. The first two rows compare what the UI requested before and after. The next two retain the original full response contract.

|Request|Bytes before → after|Median ms before → after|P95 ms before → after|
|---|---:|---:|---:|
|Shop, 12 items|22,700 → 5,468|22.16 → 17.53|30.37 → 22.13|
|Price ascending, 12 items|25,472 → 5,775|22.82 → 18.26|26.83 → 27.75|
|Default full listing|22,700 → 22,700|22.16 → 19.12|30.37 → 27.53|
|Full price sort|25,472 → 25,472|22.82 → 21.89|26.83 → 29.37|
|Storefront|1,356 → 1,356|12.46 → 10.36|15.31 → 17.94|
|Azure Drop Set detail|1,461 → 1,461|11.27 → 14.87|13.85 → 17.44|

Default card payload fell 75.9%. The detail endpoint took longer in this sample. Database rating aggregation bounds memory as reviews grow, but its small-store latency needs further investigation. Storefront timing varied without a corresponding server change. Do not extrapolate throughput, index benefit or percentile stability from this small local run.

## Browser measurements

Production assets in a fresh headless Chrome profile per batch. Cache disabled, 1366 × 900, DPR 1, no CPU or network throttling, three rounds in the same route order. Local fixture responses came from public catalogue data with a guest session and empty cart. HTTPS and media were deliberately blocked in **both** builds to isolate application rendering. The 1.5-second observation window captures early paints and sums unexpected layout shifts. It excludes real image LCP, full-session CLS and interaction latency. The first home navigation includes browser startup effects.

|Route|Median FCP ms before → after|Median observed LCP ms before → after|Early shift before → after|Loaded JS bytes before → after|
|---|---:|---:|---:|---:|
|Home|72 → 84|104 → 132|0.103 → 0|217,785 → 216,109|
|Shop|68 → 72|152 → 136|0 → 0|220,649 → 219,754|
|Azure detail|68 → 72|120 → 120|0.009 → 0.009|225,526 → 223,355|
|Guest bag|52 → 72|84 → 120|0.012 → 0.012|214,728 → 211,843|

The table uses the final repeat after other test activity finished. An earlier optimized batch overlapping test activity gave median FCP/LCP of 140/240, 92/208, 76/228 and 60/124 respectively. This variability matters. First home FCP was 876 ms before and 824 ms in the final repeat. More runs with real photos, fonts and mobile throttling are needed before setting paint budgets.

## Reproduction and limits

Build with `npm run build`. Start the local API with the studio catalogue available, set CHROME_BIN and run `node client/tests/performance.mjs` from the repository root. Use `node client/tests/bundle-budget.mjs` for gzip limits. The benchmark expects Azure Drop Set and prints individual samples. Keep the same product data when comparing revisions.

INP requires representative interactions over a visit. TBT was not instrumented with a main-thread trace and a reliable interactive endpoint. Full CLS, field Web Vitals, authenticated checkout/account/admin timings, concurrent load and production database plans were not measured. Authenticated flows have functional fixture coverage, without a comparable pre-change timing dataset. No Lighthouse score is claimed.

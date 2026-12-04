# WEIRO optimization test report

## Results

| Check | Result | Evidence and scope |
|---|---|---|
| Client production build | Passed | Vite built in 4.65 seconds in the final recorded run. The entry chunk was 202,793 bytes and 67,002 bytes gzip. |
| Client and server lint | Passed | Both ESLint workspace commands exited without findings. |
| Server unit tests | Passed | 17 tests passed, none failed. |
| Server integration tests | Passed | 41 tests passed against a fresh, migrated, isolated local PostgreSQL test database. |
| Chrome smoke suites | Passed | Account journey, admin pagination, admin audit history, admin notifications and marketing, cart, Google sign-in fixture, newsletter, product detail and storefront viewport scripts completed. These are seven scripts, some of which check several workflows. |
| Bundle limits | Passed | Entry 67,002 of 70,000 allowed gzip bytes, Home 2,901 of 5,000, Admin 7,749 of 9,500. |
| Prisma schema and migration | Passed | Prisma validation succeeded. The two additive activity indexes were applied to the local development database. |
| Image delivery | Passed | Chrome selected a 360px WebP catalogue image at a 375px viewport and decoded the full 617px original on product detail. Integration tests checked WebP bytes and original JPEG fallback for an admin upload. |
| Catalogue and admin behaviour | Passed in fixtures | Integration cases checked listing projection against the original response, variant prices, cart and quote totals, order creation, admin edits, inventory, publication and repeat catalogue import. Other suites cover payment webhooks, refunds, returns, account ownership and reporting. |

## What was measured

The 12-item shop response changed from 22,700 bytes to 5,468 bytes, a 75.9% reduction. The 44 smaller photo files total 491,146 bytes compared with 4,014,040 bytes of originals. The entry JavaScript fell by 1,173 gzip bytes. The full client distribution grew by 4,010 bytes because deferred route code now has its own chunks. The local shop median observed LCP improved from 152 to 136 ms in the final synthetic repeat. Home and guest bag paint timings were slower. See [the comparison](PERFORMANCE_COMPARISON.md) for each metric, test conditions and variability.

## Limits and remaining release checks

The paint fixture blocked external photos and fonts as well as media. It used a guest session and local catalogue data, so its timings do not represent field Web Vitals. INP and TBT were not measured. A three-run local sample is too small for a production speed claim. Authenticated checkout and admin flows have functional fixture coverage, without comparable before and after paint timing. No live payment provider, Google account, external mail service or production load test was run. An independent security review and a deployment rollback exercise remain separate release work.

The Google script failed to load during an earlier live local Chrome check. The Google fixture verifies the application callback and retry flow, but it cannot prove that Google's external script, OAuth origin and account configuration work on this machine. The real login page should be checked once Google connectivity and origin settings are available.

## Reproduce

Run `npm run lint`, `npm test` and `npm run build` from the repository root. Run integration tests against a disposable migrated database with `TEST_DATABASE_URL` set. Set `CHROME_BIN` to local Chrome before running the seven `client/tests/*.smoke.mjs` scripts. The read-only `client/tests/performance.mjs` benchmark also needs the local API and seeded Azure Drop Set product. Do not point integration tests at customer data.

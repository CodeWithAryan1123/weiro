# Implementation Guide

This index is navigation, not the full contract. Before changing a unit, read its three files under `units/<unit>/` and then filter global rows by that unit name in `unit_graph.yaml`, `shared_modules.yaml`, `cross_unit_state.yaml`, and `wire_contracts.yaml`.

| Unit | Read first | Completion evidence |
|---|---|---|
| frontend-home | behavior, bindings, decomposition | Home links and header actions work at desktop/mobile widths. |
| frontend-catalogue | behavior, bindings, decomposition; product wire contract | API, filters, sorting, search, fallback/error behavior are explicit and tested. |
| frontend-product-detail | behavior, bindings, decomposition; product/cart wire contracts | Direct navigation between products resets gallery/variant state. |
| frontend-auth | behavior, bindings, decomposition; auth wire contract | Login/register/refresh/logout and protected-route behavior verified. |
| frontend-cart | behavior, bindings, decomposition; cart wire contract | Guest/auth states and cart mutations render explicit success/error states. |
| frontend-checkout | behavior, bindings, decomposition; checkout/payment contracts | Totals come from server and payment retry cannot create a duplicate order. |
| frontend-account | behavior, bindings, decomposition; customer contract | Placeholder tabs are either API-backed or clearly disabled. |
| api-products | behavior, bindings, decomposition; product wire contract | Pagination/filter/sort query behavior and DB-unavailable failure are tested. |
| api-auth | behavior, bindings, decomposition; auth wire contract | Token rotation, cookie flags, invalid credentials and reset flows are tested. |
| api-cart | behavior, bindings, decomposition; cart contract | Guest merge, variant ownership, stock and quantity limits are transactional. |
| api-checkout | behavior, bindings, decomposition; checkout contract | Coupon limits, order uniqueness, address ownership and inventory reservation are atomic. |
| api-payments | behavior, bindings, decomposition; payment seam | Verify/webhook/refund transitions are idempotent and reconcile delayed events. |
| api-customer-account | behavior, bindings, decomposition; customer contract | Every account surface has an endpoint, authorization rule and client consumer. |
| api-health-taxonomy | behavior, bindings, decomposition | Health stays dependency-light; taxonomy responses are stable. |

Implementation scope comes from `migration_boundary.yaml::must_rewrite`; source anchors prove behavior but do not require a full rewrite.

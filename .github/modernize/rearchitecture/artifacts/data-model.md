# Data model

## Entities

Identity: `User`, `RefreshToken`, `AuthToken`, `Address`.

Catalogue: `Product`, `ProductImage`, `ProductVariant`, `Category`, `Collection`, `ProductCollection`, `Review`, `RecentlyViewed`.

Commerce: `Cart`, `CartItem`, `Coupon`, `Order`, `OrderItem`, `Inventory`, `InventoryMovement`, `Shipment`, `ReturnRequest`.

Payments/platform: `Payment`, `PaymentWebhookEvent`, `NewsletterSubscriber`, `HealthCheck`.

## Key relationships

- A product belongs to a category and has images, variants, inventory, collections, reviews, cart items, and order items.
- A user owns addresses, one wishlist, carts, orders, refresh/auth tokens, and reviews.
- An order owns order items, one payment, one shipment, and return requests.
- Inventory is keyed uniquely by `ProductVariant`; cart and order rows reference the variant.

## Integrity observations

The schema has useful unique constraints for refresh tokens, webhook event IDs, payment provider IDs, cart variants, and wishlist entries. Coupon `maxUses` is modeled but not enforced in checkout. Order numbers use a millisecond timestamp in `server/src/services/checkout.service.js:26`, which is not a database-backed uniqueness allocation strategy.

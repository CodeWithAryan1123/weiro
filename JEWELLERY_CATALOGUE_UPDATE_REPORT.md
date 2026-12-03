# WEIRO jewellery catalogue update

## Local store

The shop grew from 4 to 48 published products. The import added 44 designs and 105 purchasable variants across ten categories. Existing products and order records were left in place. Nothing was deployed externally.

**Before selling**, replace the concept imagery with verified product photography and confirm specifications, prices, sizes and physical stock. The new entries are active for local testing. Their detail pages identify the sample imagery and stock.

## Catalogue and pricing

Prices below are illustrative base prices in INR. The 50 cm option on standard chains adds ₹300. Gold finishes represent gold plating over sterling silver. No invented list prices, discounts, sales or reviews were added. Codes identify designs. Each variant has its own SKU, for example `WEIRO-W101-1`.

| Code | Category | Design | Finish | Base price |
|---|---|---|---|---:|
| W101 | Necklaces | Sol Disc Necklace | Gold plated | ₹2,490 |
| W102 | Necklaces | Coeur Open Heart Necklace | Silver | ₹2,790 |
| W103 | Necklaces | Linea Layered Necklace | Gold plated | ₹4,690 |
| W104 | Necklaces | Mira Pearl Strand | Silver | ₹5,490 |
| W105 | Necklaces | Arc Sculpted Collar | Silver | ₹11,990 |
| W106 | Necklaces | Lucent Solitaire Necklace | Silver | ₹3,290 |
| W107 | Necklaces | Link Paperclip Chain | Silver | ₹3,790 |
| W108 | Necklaces | Meher Filigree Choker | Gold plated | ₹13,990 |
| W109 | Earrings | Alba Gold Hoops | Gold plated | ₹2,890 |
| W110 | Earrings | Iris Pearl Studs | Silver | ₹1,790 |
| W111 | Earrings | Dot Gold Studs | Gold plated | ₹1,290 |
| W112 | Earrings | Rain Teardrop Earrings | Silver | ₹3,590 |
| W113 | Earrings | Tide Ripple Earrings | Silver | ₹4,890 |
| W114 | Earrings | Delta Triangle Studs | Silver | ₹1,590 |
| W115 | Earrings | Fleur Daisy Earrings | Silver | ₹2,290 |
| W116 | Earrings | Noor Bell Jhumkas | Gold plated | ₹6,290 |
| W117 | Rings | Sona Fine Band | Gold plated | ₹1,990 |
| W118 | Rings | Vega Solitaire Ring | Silver | ₹3,890 |
| W119 | Rings | Drift Open Ring | Silver | ₹2,490 |
| W120 | Rings | Amour Heart Ring | Silver | ₹2,190 |
| W121 | Rings | Nacre Pearl Ring | Silver | ₹2,790 |
| W122 | Rings | Trio Stacking Rings | Silver | ₹3,990 |
| W123 | Rings | Jardin Green Cocktail Ring | Silver | ₹5,790 |
| W124 | Rings | Cord Twisted Band | Silver | ₹2,390 |
| W125 | Bracelets | Thread Chain Bracelet | Silver | ₹1,590 |
| W126 | Bracelets | Lumi Tennis Bracelet | Silver | ₹6,990 |
| W127 | Bracelets | Moti Pearl Bracelet | Silver | ₹2,690 |
| W128 | Bracelets | Aster Star Bracelet | Silver | ₹2,290 |
| W129 | Bracelets | Dune Gold Cuff | Gold plated | ₹8,990 |
| W130 | Bracelets | Tara Engraved Bangles | Gold plated | ₹10,990 |
| W131 | Bracelets | Glide Slider Bracelet | Silver | ₹2,490 |
| W132 | Bracelets | Ellipse Hinged Bangle | Silver | ₹5,990 |
| W133 | Anklets | Mist Chain Anklet | Silver | ₹1,490 |
| W134 | Anklets | Duet Layered Anklet | Silver | ₹2,790 |
| W135 | Anklets | Dew Pearl Anklet | Silver | ₹2,390 |
| W136 | Anklets | Lune Moon Anklet | Silver | ₹1,990 |
| W137 | Jewellery Sets | Azure Drop Set | Silver | ₹6,890 |
| W138 | Mangalsutras | Saath Beaded Mangalsutra | Gold plated | ₹5,490 |
| W139 | Nose Pins | Petal Nose Pin | Silver | ₹990 |
| W140 | Accessories | Willow Leaf Barrette | Silver | ₹3,490 |
| W141 | Pendants | Surya Sunburst Pendant | Silver | ₹2,390 |
| W142 | Pendants | Chand Pearl Crescent | Gold plated | ₹2,690 |
| W143 | Pendants | Vale Green Oval Pendant | Silver | ₹2,990 |
| W144 | Jewellery Sets | Stella Star Gift Set | Silver | ₹4,490 |

## Categories and discovery

The resulting public counts are Bracelets 9, Earrings 9, Rings 9, Necklaces 8, Pendants 4, Anklets 4, Jewellery Sets 2, Accessories 1, Mangalsutras 1 and Nose Pins 1. The importer matches existing categories by slug or name and creates missing ones. These counts describe published inventory, including the four originals.

The homepage links to Gifts, Featured and Trending, shows category cards and uses featured pieces when there are no best sellers. Eight additions are featured, twelve are new arrivals and nine are gifts. Everyday and minimal designs join Everyday Silver. Trending sorts by recent captured sales over 30 days, so ties can include unsold pieces. Material and metal colour filters complement category, price, style and availability. Multi-size cards lead shoppers to choose a variant.

The homepage and category pages share covers. Earrings uses Fleur Daisy Earrings, Rings uses Vega Solitaire Ring and Pendants uses Vale Green Oval Pendant. If one is unpublished, moved or has no image, the storefront can use another published piece from that category.

## Images and persistence

Each new design has one original AI-generated studio illustration, reviewed as a contact sheet. The 44 square JPEGs are 617 pixels wide and total 4,014,040 bytes. Source assets and the manifest are in [the catalogue directory](server/prisma/catalogue/). The importer stores JPEG bytes by content hash in StoreImage and links ProductImage records to the existing media endpoint. Serve `/api/media/` through the storefront proxy. These files are suitable for catalogue previews. Higher resolution and additional angles are needed for detailed inspection.

[The importer](server/prisma/catalogue/import.js) uses existing Prisma models for products, variants, inventory and collections. No schema migration was required. From the project root run `npm.cmd run catalogue:import --workspace server` with the local development database configured. The transaction serializes imports and skips existing stable product IDs, preserving subsequent admin changes. Updating the manifest alone will therefore leave existing entries unchanged. The first run added 44 and the second skipped 44.

## Admin and checks

Manage these entries in the usual Products and Inventory screens. Search by name or variant SKU. Archive unavailable samples. The sample notice is keyed to imported IDs, so review that notice when replacing samples with verified merchandise.

- Production client build, bundle budget, server lint, 17 unit tests and the existing Chrome smoke scripts passed.
- The PostgreSQL integration suite passed 41 tests after correcting the order of materials and categories in the storefront response. [Catalogue coverage](server/tests/studio-catalogue.integration.js) checks detail and media delivery for every addition, availability, filters, sorting, gifts, and the ₹2,790 Sol necklace through cart, quote and order. It exercises admin edits, images, publication, inventory, archiving and repeat import in isolation.
- On the running local shop Chrome decoded all 44 images and opened Azure Drop Set. The shop had no document-level horizontal overflow at 320, 375, 768 or 1440 pixels. The local API returned 48 pieces, nine gifts and category images belonging to their respective product lists.
- Admin changes were exercised through the API. No real payments, supplier verification, physical device checks or public deployment were performed.

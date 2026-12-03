# WEIRO storefront UI and UX guide

## Implementation update

- The guest bag recovery, search announcements and keyboard focus, removable catalogue filters, compact mobile collection headers, truthful review states, and checkout step focus are implemented. Checkout links now identify when sign-in is required.
- The product editor in **Admin → Products → Edit** accepts ordered photo URLs and verified measurements. The first URL supplies the cover. Fit notes appear next to the purchase controls. Local migration 16 adds the measurements field. Existing photos, order data, and product materials remain in the database.
- The shipping summary reflects the configured complimentary standard delivery threshold. Checkout shows available shipping methods and their quoted prices. The order view makes tracking numbers easy to copy and provides a support link.
- Publication and launch still need the real SKU photo sets, measured fit and verified finish, carrier service regions, approved returns and support policies, and a staging acceptance run. The local fixture and viewport checks cover simulated workflows and desktop Chrome. Physical devices, screen readers, production network measurements, real payment and refund reconciliation, and actual email delivery require separate acceptance.

WEIRO already has a coherent visual direction. Keep the warm ivory, dark green, serif titles, and quiet spacing. The next improvements should help customers identify the piece, judge its fit, and understand what happens after they pay.

## 1. Fix these before taking real orders

| Priority | Finding | What to do | How to tell it is fixed |
|---|---|---|---|
| 0 | **The guest cart can get blocked by account-session throttling.** During repeated local Chrome navigations, the account endpoint returned 401, refresh returned 429, and the cart API still returned 200. The cart page then showed a generic session-check failure and hid the bag. This was reproduced during the audit sequence. The normal-traffic frequency is unknown. | Distinguish a known guest from an unresolved account session and avoid calling refresh on every anonymous page visit. Provide a safe guest-cart path when refresh is throttled. For signed-in shoppers, identify the throttling in the message and respect the retry interval. | A fresh guest can read the bag after repeated navigation even when refresh is rate-limited. A signed-in shopper’s private cart remains protected. |
| 1 | **Photos and material descriptions disagree visually.** The screenshots show gold-toned photography on listings described as sterling silver. A photo can be warm-lit, but shoppers still need to know exactly what finish they will receive. | Photograph the real inventory in neutral light. Give each SKU a straight-on photo, an alternate angle, a close-up of the fastening or construction, and an on-body or scale photo where useful. Add the exact finish in the product record where verified. | A shopper can match the delivered finish and construction to the listing. The ring, hoops, pendant, and cuff each have their own verified imagery. |
| 2 | **Fit and scale are hard to judge.** Product specifications can show weight and purity, but the current product layout has no reliable place for hoop diameter, cuff opening, pendant dimensions, or chain length. | Put category-specific dimensions near the purchase controls. Give rings a measured size guide. Use millimetres for hoops and pendants and the documented unit for chain length. | A shopper can answer “Will it fit me?” from the listing for each piece. Measurements come from the item or supplier record. |
| 3 | **Delivery, returns, and support need concrete answers.** The care page describes the workflow, while shoppers still need verified service regions, delivery estimates, exclusions, return condition, refund timing, and a monitored contact. | Confirm the actual policy with the store owner. Show a short summary near purchase, then link to full shipping and returns sections. Make clear when charges and delivery estimates become available. | The header promise, product page, checkout, policy pages, and order emails agree. Support can receive and answer a test message. |
| 4 | **Production payment and recovery still need acceptance.** The local fixtures cover UI behavior. | In staging, complete a purchase on a phone and desktop, close the payment window once, resume from Orders, and test a refund. Check the actual payment and order status after each step. | Customer-visible totals, payment status, order history, and any refund agree with the provider. |

## 2. Make browsing and buying easier

### Home and navigation

- Keep the split hero and the direct **Shop jewellery** link. On mobile, keep the headline and primary action ahead of the photo. Use one clear primary action and let the collection shortcuts handle the secondary journeys.
- Keep **Shop**, **About Us**, and **Contact** clear in the header. Keep **Everyday Silver** within Shop and the homepage shortcuts. The search button should continue opening on the current page.
- Use category photos only where they help shoppers recognize the actual category. Preserve high-contrast captions under the images. If a category has no live products, hide it from the shopping grid.
- Keep the footer’s three visual groups and the stacked links. Use Client care for practical answers and the brand area for a working contact. Avoid expanding the footer with repeated navigation or decorative copy.

### Shop, collections, and search

- On small phones, the collection banner and multiple navigation rows take up space before the first product. Keep the desktop editorial image. On mobile, try a shallower crop or a text-first collection header and compare how quickly people reach the first row.
- Give filters visible selected values and a clear **Clear filters** action. Keep selections in the URL so back navigation and shared links restore them. With the current small catalogue, consider removing the single-material filter and the rating filter until they help customers narrow meaningful choices.
- Replace **★ 0 · 0 reviews** on cards with either **No reviews yet** or omit the rating line. Keep genuine reviews visible when they exist. Avoid implying a real rating with an empty score.
- Add an announcement for search loading, result counts, and zero results. Keep keyboard focus in the dialog and return it to the search trigger on close. Reset loading and previous results when the query clears, so typing quickly or deleting a query cannot show stale status.
- Keep full product names and prices readable across the 320px grid. Show useful stock information. Avoid piling tags, percentage discounts, ratings, and extra metadata onto every card before the customer has opened it.

### Product details

- Keep the smaller photo frame and fit the whole image by default. Offer zoom as a deliberate action. Keep thumbnails for multiple views and give missing images a visible, consistent placeholder.
- Show product name, selected price, fit, and stock together. Keep the primary **Add to bag** action prominent. A single internal variant called “Default” should stay hidden.
- Keep wishlist secondary and make **View bag** available after adding. Confirm in testing that an out-of-stock variant and a rejected add-to-bag request have clear, recoverable outcomes.
- Keep care and returns in disclosures below the purchase block. Put the most important choices and purchase facts in the open part of the page.

### Bag and checkout

- Keep the aligned desktop columns and the stacked mobile summary. Keep prices adjacent to their item, expose a large remove target, and keep checkout disabled while an item change is unresolved.
- Show why checkout is blocked, including unavailable items or changed stock. Give users a direct route to the affected row or action. Avoid transient notices as the only explanation.
- Checkout currently requires signing in. Keep that requirement and the return destination clear if the store continues using accounts for payment recovery and order history. Assess guest checkout as a separate backend and UX decision, with an equivalent recovery path.
- Read the checkout flow from the perspective of a new buyer. Use **Delivery → Shipping → Review**, announce the current step, and move focus to the step title after Continue. Keep coupon errors attached to the coupon field and keep entered values after a recoverable error.
- Show the authoritative order total before opening Razorpay. Avoid fabricated delivery dates, hiding charges until payment, or sending customers back to the bag when a pending order can be resumed.

### Account and service

- Keep **Orders** easy to reach from account navigation. Order status, date, total, and the next action belong in the summary. Put tracking, purchased items, and refund detail inside the expanded section.
- Use plain language for order and refund states. Give each actionable state one main action, such as **Resume checkout** or **Track shipment**. Keep a support route for cases that need manual help.
- Keep labels outside form fields, use autocomplete for names and delivery details, and preserve typed values after errors. Keep profile, addresses, and sign-in settings in separate groups. Show Google only when configured.
- Use the About page for substantiated brand and craft information. Avoid generic sustainability or lifetime claims and statements the store cannot document.

## 3. Design rules for future pages

| Keep doing | Avoid |
|---|---|
| Use the shared typography, colours, focus treatment, borders, and spacing. Reuse the site header, footer, product cards, dialog, and form patterns. | One-off margins, colours, or heading sizes that make every page feel like a separate site. |
| Prefer readable body text, clear headings, sufficient contrast, and consistent alignment. Keep long descriptions at a comfortable line length. | Pale grey text, tiny uppercase labels for important instructions, or decorative headings that repeat nearby content. |
| Treat image framing as part of merchandising. Use predictable photo proportions, responsive sizes, and appropriately compressed files. | Enlarging every product photo or cropping away the item. Avoid relying on unrelated stock photos for real SKU listings. |
| Give key actions comfortable touch targets and visible keyboard focus. Pair icons with accessible names. Use text to explain status. | Hover-only actions, icon-only controls without labels, or using colour alone for errors and stock. |
| Give loading, empty, error, and success states different messages and recovery actions. | Treating a failed request as an empty list, showing fake products, or allowing repeated submissions while a purchase is processing. |
| Make refinements in small, verifiable slices. Compare the normal dev page and built output after a shared stylesheet edit. | Large layout changes just to make a page look new. A production build alone cannot catch a stale development stylesheet. |

## 4. A practical acceptance pass

1. **Find a piece.** On a 320–375px phone viewport, start at Home, open a category, filter a collection, search for hoops, and return from a product. Check whether the first product is easy to reach, filters are obvious, and Back preserves context.
2. **Choose it.** Check the image, finish, measurements, variant price, stock, and quantity. Use only the keyboard once. Verify the photo fits before zooming, and confirm focus returns when search closes.
3. **Buy it.** Add two items, remove one, change quantity, sign in if asked, enter a first address, try an invalid coupon, and compare the displayed total with the payment total.
4. **Recover.** Test a failed catalogue fetch, interrupted payment, expired session, out-of-stock item, and failed form save. Confirm there is a specific recovery action and that completed state survives refresh.
5. **After purchase.** Find a tracking reference and an eligible return, then verify the wording in Orders, Client care, and the actual emails. Use staging payment fixtures and a designated test account.
6. **Check actual devices.** Include a physical phone, a desktop with keyboard navigation, 200% zoom, and a screen reader. Measure production page loading and interaction delays under realistic conditions before making performance claims.

## Evidence and limits

- Reviewed the current homepage, catalogue and collection layout, photo gallery, cart, checkout, account, sign-in, and Client care code. The user-provided screenshots establish the photography and footer presentation concerns.
- Local Chrome checks used 320, 375, 768, and 1440 CSS pixels against the development site. The rendered route states in that pass showed no horizontal overflow. Some mobile visits reached a product error or the cart session error, so the first pass did not verify every success layout against live data. The live API and Orbit Huggie Hoops record responded successfully in direct requests.
- Five built-app fixture suites passed in Chrome. They cover storefront viewports, account flows, cart and checkout, product details, and Google sign-in. Fixture success covers simulated responses. The live browser returned HTTP 429 on session refresh during repeated navigation.
- The live Vite server served an empty footer CSS module even though the source and production build had the rules. Replacing the source as a complete file invalidated the stale module. The refreshed live module contains the current rules. Chrome verified the intended dark background on the live shop and previously reached the styled cart footer during desktop and tablet checks.
- No physical-device, screen reader, live payment, email delivery, or representative network performance audit was completed in this pass. Those remain acceptance checks.

# Luzion catalogue and publication guide

This repository is a static GitHub Pages site. `npm run build` pre-renders the homepage, categories, published products, SEO metadata, `sitemap.xml`, and `robots.txt` into the repository root. No database or CMS is needed to add a product. **Building locally does not deploy.** Publishing the generated files to the configured GitHub Pages branch requires a separate approved deployment step.

## Source files

- `data/site.mjs`: brand, address, opening hours, phone, email and map pin.
- `data/site-config.json`: the existing public Web3Forms access key. It is used in the generated contact forms; it is not a server secret. Check form delivery with the account owner before publishing.
- `data/catalogue.mjs`: four categories, subcategories, product records and category-specific specification labels.
- `scripts/build.mjs`: reusable static templates and sitemap generation.
- `assets/site/site.css`, `assets/site/site.js`: visual system and interactions.
- `assets/site/logic.mjs`: savings and microcar delivery estimates.

## Add a product

1. Add approved product photographs to `assets/`. Do not reuse the existing Gemini-generated lifestyle images as documentary product photographs. Record the photograph source and rights in your product records outside this repository if needed.
2. Add a record to `products` in `data/catalogue.mjs` with a unique `id` and `slug`. Start with `status: 'draft'`.
3. Assign `categoryId` and a matching `subcategory` slug. Fill `name`, `brand`, `model`, descriptions, image gallery and verified specification keys only. Use the `specificationLabels` for that category; add a label there for a new verified technical field.
4. Set `price: null` if no price is confirmed. A numeric price needs its VAT treatment checked; `vatIncluded` must be `true`, `false` or `null` until confirmed. Never copy the microcar price to other models.
5. Add documentation, warranty, safety, availability and stock values only when supported by current supplier information. Leave unknown fields `null` or empty.
6. Fill a unique `seoTitle`, `seoDescription`, `publishedAt`, and `updatedAt`. Set `status: 'published'` only after review. `featured: true` places a published product on the homepage.
7. Run `npm run build`, `npm run check`, and `npm test`. Review the generated page under `produtos/<slug>/`, its category page and `sitemap.xml`.

Draft products are excluded from listings, search, product pages and the sitemap. Category and subcategory pages with no published products are generated with `noindex,follow` until inventory is ready. Comparison controls appear only when at least two published products share the same category.

## Commercial details requiring review before deployment

- Confirm the shop's street address and postcode together. The Google Maps point for n.º 2 is `41.5350596,-8.440873`; the postcode supplied by the owner is `4700-112`.
- Confirm the current phone number, email address and hours in `data/site.mjs`.
- Confirm whether the advertised **desde 7.995 €** microcar price includes VAT and which version it covers. The page labels VAT as unconfirmed and omits an Offer from Product structured data.
- The gardening, assisted mobility and scooter category photographs were supplied in `assets/`; optimised display copies live in `assets/site/`. Confirm that each photograph accurately represents the products Luzion intends to sell before using it as a product listing. No machinery photograph was supplied, so that category keeps its typographic panel.
- Provide confirmed model names, technical sheets, prices, VAT treatment, availability and warranty terms for three-wheel vehicles, scooters, lawn mowers, machinery and assisted mobility products. Those categories currently have no published inventory.
- Review the existing business registration and consumer information, all legal copy, retention practices, service providers and contact details with the business/legal owner. Do not publish unsupported certification or environmental claims.
- Confirm the Web3Forms account still accepts the existing access key and forwards to the intended inbox. Local tests intentionally do not submit customer emails.
- Review the microcar delivery estimate assumptions (regional distance and 1 €/km outside the local area) before presenting them as commercial terms. The site labels these figures indicative and never applies them to machinery.
- The separate WhatsApp assistant is not live. Its Supabase migration was updated locally to align with the new positioning; if already applied elsewhere, its `approved_facts` record must be updated there separately.

## Existing URLs

The legacy homepage remains `/`. Old `/#...` section links are mapped in `assets/site/site.js` to the new route. Existing `legalidades/*.html` files remain available, while the new navigation uses standalone legal routes. GitHub Pages cannot send a 301 redirect for hash fragments; the browser handles those legacy links after loading `/`.

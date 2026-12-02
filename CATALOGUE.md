# Luzion catalogue and publication guide

This repository is a static GitHub Pages site. `npm run build` pre-renders the homepage, categories, published products, SEO metadata, `sitemap.xml`, and `robots.txt` into the repository root. No database or CMS is needed to add a product. **Building locally does not deploy.** Publishing the generated files to the configured GitHub Pages branch requires a separate approved deployment step.

## Source files

- `data/site.mjs`: brand, address, opening hours, phone, email and map pin.
- `data/site-config.json`: the existing public Web3Forms access key. It is used in the generated contact forms; it is not a server secret. Check form delivery with the account owner before publishing.
- `data/catalogue.mjs`: four categories, subcategories, product records, variant data, documentation links and category-specific specification labels.
- `scripts/build.mjs`: reusable static templates and sitemap generation.
- `assets/site/site.css`, `assets/site/site.js`: visual system and interactions.
- `assets/site/logic.mjs`: savings and microcar delivery estimates.

## Add a product

1. Add approved product images to `assets/`. Distinguish presentation imagery from documentary photographs, and confirm the depicted model and image rights before publication.
2. Add a record to `products` in `data/catalogue.mjs` with a unique `id` and `slug`. Start with `status: 'draft'`.
3. Assign `categoryId` and a matching `subcategory` slug. If a product belongs in another listing within the same category, use `additionalSubcategories`. Fill `name`, `brand`, `model`, descriptions, image gallery and verified specification keys only. Use the `specificationLabels` for that category; add a label there for a new verified technical field.
4. Set `price: null` if no price is confirmed. A numeric price needs its VAT treatment checked; `vatIncluded` must be `true`, `false` or `null` until confirmed. Never copy the microcar price to other models.
5. Add documentation, warranty, safety, availability and stock values only when supported by current supplier information. Leave unknown fields `null` or empty.
6. Fill a unique `seoTitle`, `seoDescription`, `publishedAt`, and `updatedAt`. Set `status: 'published'` only after review. `featured: true` places a published product on the homepage.
7. Run `npm run build`, `npm run check`, and `npm test`. Review the generated page under `produtos/<slug>/`, its category page and `sitemap.xml`.

Draft products are excluded from listings, search, product pages and the sitemap. Category and subcategory pages with no published products are generated with `noindex,follow` until inventory is ready. Comparison controls appear only when at least two published products share a relevant subcategory.

## Current product evidence

- The published four-wheel microcar page is the JJ2000DBP version. Its technical figures come from `assets/manuais/MANUAL DO UTILIZADOR LUZION X.pdf`. The manual contains Luzion's former address; the current address is in `data/site.mjs`. The three-wheel model is also listed among microcars, with its own image and price and specifications under consultation because no matching technical sheet was supplied. The JIAJI L6E has a separate draft record and technical sheet; it remains unpublished until its own product images are supplied.
- The AMD mower page covers R80, R100 and R120 variants. Width, weight, dimensions and indicative cutting area per hour come from the technical table in `assets/manuais/MANUAL TRADUZIDO MOINHO CORTAR RELVA.pdf` and the supplied table image. The manual's prose and table disagree on maximum operating slope, so the site does not publish a slope limit.
- The MS-03 sheet documents a foldable four-wheel assisted-mobility scooter. Its page is under Mobilidade Assistida, not the road e-scooter category. A conformity certificate, maximum user weight and price have not been supplied.
- The Raider S4 page uses the two matching scooter photographs in `assets/E-scooters/` and the Luzion commercial poster supplied by the owner on 2 December 2026. That poster gives a 50–90 km indicated range, listed equipment and a 1.400 € price. The Vespy page uses the supplied poster itself, with the Vespy on the left; it lists only the poster's 50 km indicated range, equipment and 1.200 € price. A separate Vespy photograph and a full technical sheet are still needed. The poster does not state VAT, speed, motor power, battery voltage or homologation for either model. Neither scooter uses figures from the MS-03 mobility-assistance sheet.
- Excavator images are shown in the machinery category. No matching model identifiers or technical sheets were supplied, so no excavator product or technical specification is published yet.

## Commercial details requiring review before deployment

- Confirm the shop's street address and postcode together. The Google Maps point for n.º 2 is `41.5350596,-8.440873`; the postcode supplied by the owner is `4700-112`.
- Confirm the current phone number, email address and hours in `data/site.mjs`.
- Confirm whether the advertised **desde 7.995 €** price includes VAT for both JJ2000DBP and JIAJI L6E. The owner has identified both models as covered by the starting price; the JIAJI page remains a draft pending photographs. The public page labels VAT as unconfirmed and omits an Offer from Product structured data.
- Confirm the Raider S4 and Vespy poster prices, VAT, range test conditions and financing offer before treating them as final commercial terms. Obtain separate Vespy photographs and full scooter technical sheets before publishing additional claims. Obtain the three-wheel microcar's technical sheet, model identifier and price before listing specific performance figures.
- Confirm the exact model and delivered appearance represented by every supplied image, particularly the presentation imagery. The user identified the mower and excavator images as their actual models, but the machinery model numbers are still missing.
- Confirm mower operating slope, MS-03 conformity documents and user weight limit, and excavator model identifiers and technical sheets before adding these claims. Confirm all product availability and warranty terms separately.
- Review the existing business registration and consumer information, all legal copy, retention practices, service providers and contact details with the business/legal owner. Do not publish unsupported certification or environmental claims.
- Confirm the Web3Forms account still accepts the existing access key and forwards to the intended inbox. Local tests intentionally do not submit customer emails.
- Review the microcar delivery estimate assumptions (regional distance and 1 €/km outside the local area) before presenting them as commercial terms. The site labels these figures indicative and never applies them to machinery.
- The separate WhatsApp assistant is not live. Its Supabase migration was updated locally to align with the new positioning; if already applied elsewhere, its `approved_facts` record must be updated there separately.

## Existing URLs

The legacy homepage remains `/`. Old `/#...` section links are mapped in `assets/site/site.js` to the new route. Existing `legalidades/*.html` files remain available, while the new navigation uses standalone legal routes. GitHub Pages cannot send a 301 redirect for hash fragments; the browser handles those legacy links after loading `/`.

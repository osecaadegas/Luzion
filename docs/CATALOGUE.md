# Luzion catalogue and publication guide

This repository is a static GitHub Pages site. `npm run build` pre-renders the homepage, categories, published products, SEO metadata, `sitemap.xml`, and `robots.txt` into the repository root. No database or CMS is needed to add a product. **Building locally does not deploy.** Publishing the generated files to the configured GitHub Pages branch requires a separate approved deployment step.

## Source files

- `data/site.mjs`: brand, address, opening hours, phone, email and map pin.
- `data/site-config.json`: the existing public Web3Forms access key. It is used in the generated contact forms; it is not a server secret. Check form delivery with the account owner before publishing.
- `data/catalogue/categories.mjs`: categories, subcategories and category-specific specification labels.
- `data/catalogue/products/`: product records by family, including variants and documentation links.
- `data/catalogue/index.mjs`: combines the product records in display order and filters the published catalogue.
- `data/catalogue/xiangyuan-spec-sheets.mjs`: translated Xiangyuan manufacturer specifications displayed next to the galleries.
- `scripts/build.mjs`: reusable static templates and sitemap generation.
- `assets/site/site.css`, `assets/site/site.js`: visual system and interactions.
- `assets/site/logic.mjs`: savings and microcar delivery estimates.
- `assets/media/root/` and `assets/media/site/`: source files for the loose public media at `/assets/` and `/assets/site/`. The build copies these files to their existing public paths.
- `assets/configurador-xiangyuan/`, `assets/manuais/` and the product image folders remain grouped by their public use.
- `scripts/render/`: page component renderers used by `scripts/build.mjs`.
- `data/legal/`: source text for the generated legal pages. The existing `legalidades/` pages keep their public URLs.

## Add a product

1. Add approved product images to the relevant product folder in `assets/`. For images served directly from `/assets/` or `/assets/site/`, edit the source in `assets/media/root/` or `assets/media/site/` and run the build. Distinguish presentation imagery from documentary photographs, and confirm the depicted model and image rights before publication.
2. Add a record with a unique `id` and `slug` to the appropriate family in `data/catalogue/products/`. Start with `status: 'draft'`. Register the record in `data/catalogue/index.mjs` if the family does not already export it as part of a collection.
3. Assign `categoryId` and a matching `subcategory` slug. If a product belongs in another listing within the same category, use `additionalSubcategories`. Fill `name`, `brand`, `model`, descriptions, image gallery and verified specification keys only. Use the `specificationLabels` for that category; add a label there for a new verified technical field.
4. Set `price: null` if no price is confirmed. A numeric price needs its VAT treatment checked; `vatIncluded` must be `true`, `false` or `null` until confirmed. Never copy the microcar price to other models.
5. Add documentation, warranty, safety, availability and stock values only when supported by current supplier information. Leave unknown fields `null` or empty.
6. Fill a unique `seoTitle`, `seoDescription`, `publishedAt`, and `updatedAt`. Set `status: 'published'` only after review. `featured: true` places a published product on the homepage.
7. Run `npm run build`, `npm run check`, and `npm test`. Review the generated page under `produtos/<slug>/`, its category page and `sitemap.xml`.

Draft products are excluded from listings, search, product pages and the sitemap. Category and subcategory pages with no published products are generated with `noindex,follow` until inventory is ready. Comparison controls appear only when at least two published products share a relevant subcategory.

## Current product evidence

- The published four-wheel microcar page is the JJ2000DBP version. Its technical figures come from `assets/manuais/MANUAL DO UTILIZADOR LUZION X.pdf`. The manual contains Luzion's former address; the current address is in `data/site.mjs`. The three-wheel AERA-SQ3 now uses original manufacturer photographs and its manufacturer catalogue figures are labelled as configuration options, not verified Luzion stock specifications. The JIAJI L6E has a separate draft record and technical sheet; it remains unpublished until its own product images are supplied.
- The AMD mower page covers R80, R100 and R120 variants. Width, weight, dimensions and indicative cutting area per hour come from the technical table in `assets/manuais/MANUAL TRADUZIDO MOINHO CORTAR RELVA.pdf` and the supplied table image. The manual's prose and table disagree on maximum operating slope, so the site does not publish a slope limit.
- The MS-03 sheet documents a foldable four-wheel assisted-mobility scooter. Its page is under Mobilidade Assistida, not the road e-scooter category. A conformity certificate, maximum user weight and price have not been supplied.
- The Raider S4 page uses the two matching scooter photographs in `assets/E-scooters/` and the Luzion commercial poster supplied by the owner on 2 December 2026. That poster gives a 50–90 km indicated range, listed equipment and a 1.400 € price. The Vespy page uses the supplied poster itself, with the Vespy on the left; it lists only the poster's 50 km indicated range, equipment and 1.200 € price. A separate Vespy photograph and a full technical sheet are still needed. The poster does not state VAT, speed, motor power, battery voltage or homologation for either model. Neither scooter uses figures from the MS-03 mobility-assistance sheet.
- Excavator images are shown in the machinery category. No matching model identifiers or technical sheets were supplied, so no excavator product or technical specification is published yet.

## Online research for Vespy and the three-wheel microcar (2 December 2026)

- Multiple Portuguese sellers list a **Raider Vespy Sky**. The [Moto-R lead-battery listing](https://moto-r.pt/produto/veiculos/scooter-eletrica/scooter-eletrica-raider-vespy-sky-vermelho/) specifies a 250 W motor, 25 km/h maximum speed, 60 V / 20 Ah battery, up to 50 km range, disc brakes front and rear, and 70 kg weight. The [Moto-R lithium listing](https://moto-r.pt/produto/veiculos/scooter-eletrica/scooter-eletrica-raider-vespy-sky-litio-cinzento/) offers a distinct battery variant. [MeV's Raider Vespy listing](https://www.mevmobility.pt/produto/raider-vespy/) states 60 km range and 6 h charging for its configuration, plus optional lithium battery. These are seller listings, not a supplier technical sheet for Luzion's exact unit. The supplied Luzion poster says only **Vespy**, so do not transfer the Sky variant's voltage, capacity, speed, power, weight or licence claims into Luzion's public specifications until the model code and battery fitted to Luzion stock are confirmed. Retailer prices and warranty terms also do not establish Luzion's offer.
- The owner identified **Taizhou Xiangyuan New Energy Technology Co., Ltd.** as the manufacturer of Luzion's three-wheel car. The [manufacturer's company profile](https://www.jiajimobility.com/about-us/) confirms that it makes three- and four-wheel vehicles. Its official catalogue lists [J3 1.0 m and 1.1 m](https://www.jiajimobility.com/eec-l2e-electric-cabin-tricycle/) cabin tricycles; the [J3 1.1 m technical page](https://www.jiajimobility.com/eec-l2e-electric-cabin-tricycle-j3-11m-version-product/) gives a 2 kW motor, 60 V / 58 Ah lead-acid battery, 40–50 km range and 25 or 45 km/h versions. A separate [SQ3 technical page](https://www.jiajiev.com/low-speed-electric-passenger-car/3-wheeler-electric-mini-car/three-wheeled-electric-vehicle.html) lists 1.5/2/3 kW motors, lead-acid or LiFePO4 batteries and 80–110 km in its table. The J3 1.0 m page itself conflicts on range: its promotional introduction says at least 60 km, while its specification table says 40–50 km. These figures are for different manufacturer configurations and must not be assigned to Luzion stock without its precise model code, width and battery/version.

## Xiangyuan product pages supplied by the owner (2 December 2026)

The manufacturer pages below present technical tables as images. Treat their figures as ranges or options for the manufacturer's family; they do not prove which battery, motor, homologation or accessories are supplied by Luzion. The local photographs in `assets/manufacturer/xiangyuan/` were copied from the supplied manufacturer pages without altering product features.

| Manufacturer page | Model in manufacturer's table | Catalogue treatment |
| --- | --- | --- |
| [Electric tricycle](https://www.xiangyuan.top/products/eec-electric-tricycle_h93n) | AERA-SQ3 | Existing Luzion three-wheel page now uses four manufacturer photographs and labelled family-level specifications. Price and Luzion configuration remain under consultation. |
| [Electric mini car](https://www.xiangyuan.top/products/eec-electric-mini-car) | SX-SQ4 | Separate product page with two manufacturer images. Its brochure shares some dimensions with the JJ2000DBP manual but does not state that the codes are equivalent. JJ2000DBP's specifications stay tied to its own manual. |
| [SQ3 pickup truck](https://www.xiangyuan.top/products/eec-electric-sq3-pickup-truck) | AERA-SQ3-Pickup Truck | Product page with two manufacturer images and labelled configuration options; price and Luzion unit details under consultation. |
| [SQ4 pickup truck](https://www.xiangyuan.top/products/eec-electric-sq4-pickup-truck) | AERA-SQ4-Pickup Truck | Product page with two manufacturer images and labelled configuration options; price and Luzion unit details under consultation. |
| [Cargo with box](https://www.xiangyuan.top/products/eec-electric-cargo-with-box) | AERA-SQ4-Cargo With Box | Product page with two manufacturer images and labelled configuration options; price and Luzion unit details under consultation. |
| [Tricycle leisure](https://www.xiangyuan.top/products/eec-electric-tricycle-leisure) | AERA-Tricycle-Leisure | Separate product page with two manufacturer images. Distinct body and side enclosure from the AERA-SQ3 passenger car. |

The AERA-SQ3 manufacturer table specifies two possible body sizes (2260 × 1000 × 1510 mm and 2310 × 1100 × 1540 mm), a 1620 mm wheelbase, two seats, 1500 W motor or 2000 W EEC version, 60 V batteries at 58 or 80 Ah in lead-acid or lithium, 25 or 45 km/h variants and indicative 80 or 110 km distance. Ask for the exact order configuration and type approval before converting these alternatives into fixed product claims. The SX-SQ4 table gives a 1540 mm wheelbase, but this alone does not establish that it is the Luzion JJ2000DBP.

## Commercial details requiring review before deployment

- Confirm the shop's street address and postcode together. The Google Maps point for n.º 2 is `41.5350596,-8.440873`; the postcode supplied by the owner is `4700-112`.
- Confirm the current phone number, email address and hours in `data/site.mjs`.
- Confirm whether the advertised **desde 7.995 €** price includes VAT for both JJ2000DBP and JIAJI L6E. The owner has identified both models as covered by the starting price; the JIAJI page remains a draft pending photographs. The SX-SQ4 is a separate listing at "Sob consulta" until its equivalence to JJ2000DBP is established. The public page labels VAT as unconfirmed and omits an Offer from Product structured data.
- Confirm the Raider S4 and Vespy poster prices, VAT, range test conditions and financing offer before treating them as final commercial terms. Obtain separate Vespy photographs and full scooter technical sheets before publishing additional claims. For the Xiangyuan vehicles, obtain the exact Luzion order specifications, type approval, verified road-use requirements, load ratings where applicable, final prices and VAT treatment before presenting manufacturer options as fixed product specifications.
- Confirm the exact model and delivered appearance represented by every supplied image, particularly the presentation imagery. Confirm which Xiangyuan catalogue models Luzion currently offers and whether SX-SQ4 is equivalent to JJ2000DBP. The user identified the mower and excavator images as their actual models, but the machinery model numbers are still missing.
- Confirm mower operating slope, MS-03 conformity documents and user weight limit, and excavator model identifiers and technical sheets before adding these claims. Confirm all product availability and warranty terms separately.
- Review the existing business registration and consumer information, all legal copy, retention practices, service providers and contact details with the business/legal owner. Do not publish unsupported certification or environmental claims.
- Confirm the Web3Forms account still accepts the existing access key and forwards to the intended inbox. Local tests intentionally do not submit customer emails.
- Review the microcar delivery estimate assumptions (regional distance and 1 €/km outside the local area) before presenting them as commercial terms. The site labels these figures indicative and never applies them to machinery.
- The separate WhatsApp assistant is not live. Its Supabase migration was updated locally to align with the new positioning; if already applied elsewhere, its `approved_facts` record must be updated there separately.

## Existing URLs

The legacy homepage remains `/`. Old `/#...` section links are mapped in `assets/site/site.js` to the new route. Existing `legalidades/*.html` files remain available, while the new navigation uses standalone legal routes. GitHub Pages cannot send a 301 redirect for hash fragments; the browser handles those legacy links after loading `/`.

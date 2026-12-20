# YC20 publication

The original CMS product remains `retroescavadora`, with the same slug, price,
VAT, inventory and category identity. Its public title identifies the supplied
machine as the YC20 compact hydraulic excavator. The shared content is in
`data/yc20.mjs`; the supplier sheet is retained under `assets/products/yc20/`.

All twenty supplied specifications are transcribed in PT-PT. The 1,400 kg figure
and the 3,060 × 1,230 × 1,600 mm dimensions describe the **packaging**, not the
operating weight or working dimensions. Fuel consumption is explicitly theoretical.

The supplied H.264/AAC videos were remuxed losslessly with the MP4 index at the
beginning for streaming. They retain their original vertical framing. Native
players have controls, inline playback, no autoplay and no initial video preload.
YouTube support is preserved, including products that also have local clips.
CRM editors can manage approved `/assets/` MP4 URLs in Photographs and video;
existing clip titles and posters survive subsequent saves.

## Release

1. Run `npm run check`, `npm run check:cms`, `npm test` and the production build.
2. Deploy the media and renderer before publishing the stored product.
3. Run `node --env-file=.env scripts/publish-yc20.mjs` for a read-only plan.
4. Run the same command with `--apply` after the assets are available in production.
5. Verify `/produtos/retroescavadora/`, the machinery pages and both players.

The content script backs up the old product and categories under ignored
`private-media/`, adds missing machinery specification definitions, publishes the
existing category and retains the previously linked `/maquinaria/escavadoras/`
route. It updates the product with an `updated_at` concurrency guard and checks
that the price, VAT, stock, slug and category were preserved. No schema/RLS changes,
file deletions or environment changes are required.

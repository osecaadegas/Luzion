# Luzion website

This repository contains the static Luzion website. Run `node scripts/build.mjs` to generate pages in the repository root, then run `node --test tests/site.test.mjs supabase/functions/luzion-whatsapp/logic.test.mjs` to verify them.

## Repository structure

| Folder | Contents |
| --- | --- |
| `data/catalogue/` | Categories, products and manufacturer specifications |
| `data/legal/` | Source text for generated legal pages |
| `data/site.mjs`, `data/site-config.json` | Business details and site configuration |
| `scripts/` | Static page build and renderers |
| `assets/media/` | Source images for loose files in `assets/` and `assets/site/` |
| `assets/site/` | Public styles, browser scripts and image copies |
| `assets/` | Public product images, manuals and configurator images |
| `supabase/` | WhatsApp function and database migrations |
| `tests/` | Website tests |
| `docs/` | Catalogue and WhatsApp setup guides |

The root HTML files, category and product folders, `legalidades/`, and root CSS and JavaScript files are public paths. Keep them at their current locations so existing links continue to work. Build output is written to those paths.

For product updates, see [the catalogue guide](docs/CATALOGUE.md). For the WhatsApp service, see [the setup guide](docs/WHATSAPP_SETUP.md).

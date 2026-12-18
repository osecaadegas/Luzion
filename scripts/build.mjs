import './build-catalogue.mjs';
import { existsSync } from 'node:fs';
import './build-finance.mjs';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { categories, products, publishedProducts, getCategory, specificationLabels } from '../data/catalogue.mjs';
import { business } from '../data/site.mjs';
import { createRenderer, publicRobots } from './render-site.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
for (const area of ['root', 'site']) {
  const source = join(root, 'assets', 'media', area);
  for (const entry of await readdir(source, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const destination = join(root, 'assets', area === 'root' ? '' : area, entry.name);
    await copyFile(join(source, entry.name), destination);
  }
}
const config = JSON.parse(await readFile(join(root, 'data/site-config.json'), 'utf8'));
if (!config.web3formsAccessKey) throw new Error('Missing existing Web3Forms access key');
if (new Set(products.map(product => product.slug)).size !== products.length) throw new Error('Duplicate product slug');
if (new Set(categories.map(category => category.slug)).size !== categories.length) throw new Error('Duplicate category slug');
for (const product of publishedProducts) {
  const category = getCategory(product.categoryId);
  if (!category || !category.subcategories.some(item => item.slug === product.subcategory)) throw new Error(`Unknown category for ${product.slug}`);
  for (const slug of product.additionalSubcategories || []) if (!category.subcategories.some(item => item.slug === slug)) throw new Error(`Unknown additional subcategory ${slug} for ${product.slug}`);
  if (!product.name || !product.shortDescription || !product.seoTitle || !product.seoDescription || !product.images.length) throw new Error(`Incomplete published product ${product.slug}`);
  if (!product.mainImage?.startsWith('/') || !existsSync(join(root, product.mainImage.slice(1)))) throw new Error(`Missing image for ${product.slug}`);
  for (const media of product.images) if (!media.src?.startsWith('/') || !media.alt || !existsSync(join(root, media.src.slice(1)))) throw new Error(`Missing gallery image or alt text for ${product.slug}`);
  for (const doc of product.documentation) if (!doc.url?.startsWith('/') || !doc.label || !existsSync(join(root, doc.url.slice(1)))) throw new Error(`Missing documentation for ${product.slug}`);
  for (const key of Object.keys(product.specs)) if (!specificationLabels[category.id]?.[key]) throw new Error(`Unknown ${category.id} specification ${key}`);
  for (const variant of product.variants) for (const key of Object.keys(variant.specs)) if (!specificationLabels[category.id]?.[key]) throw new Error(`Unknown ${category.id} variant specification ${key}`);
}

const renderer = createRenderer();
const pages = await renderer.getPages();

for (const [path, content] of pages) {
  const output = path === '/' ? 'index.html' : path.endsWith('.html') ? path.slice(1) : `${path.slice(1)}index.html`;
  await mkdir(dirname(join(root, output)), { recursive: true });
  await writeFile(join(root, output), content.replace(/[ \t]+(?=\r?\n)/g, ''), 'utf8');
}
const { indexed, sitemap } = renderer.sitemapFor(pages);
await writeFile(join(root, 'sitemap.xml'), sitemap, 'utf8');
await writeFile(join(root, 'robots.txt'), publicRobots, 'utf8');
console.log(`Built ${pages.size} static pages (${indexed.length} indexed).`);

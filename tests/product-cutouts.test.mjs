import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publishedProducts } from '../data/catalogue.mjs';
import { productCutout } from '../assets/site/product-card.mjs';
import { vehicleGalleryImages } from '../scripts/render-vehicle-configurator.mjs';
import { createRenderer } from '../scripts/render-site.mjs';

test('all current public product heroes and zooms use supplied alpha cutouts in static and CMS rendering', () => {
  for (const product of publishedProducts.filter(item => item.slug !== 'luzion-microcarro-eletrico')) {
    const cover = productCutout(product.slug);
    assert.ok(cover, `Missing cutout: ${product.slug}`);
    const file = readFileSync(new URL('../' + cover.slice(1), import.meta.url));
    assert.equal(file.subarray(1,4).toString(), 'PNG');
    assert.equal(file[25], 6, `Cutout must have RGBA channels: ${cover}`);
    assert.equal(vehicleGalleryImages(product)[0].src, cover);
    for (const dynamic of [false,true]) {
      const html = createRenderer({ dynamic }).productPage(product);
      const hero = html.match(/data-zoom>([\s\S]*?)<\/button>/)?.[1];
      const zoom = html.match(/<dialog class="image-dialog"[\s\S]*?<\/dialog>/)?.[0];
      assert.ok(hero?.includes(cover), `Wrong hero: ${product.slug}`);
      assert.ok(zoom?.includes(cover), `Wrong zoom: ${product.slug}`);
    }
  }
});

test('non-configurable products retain their original photographs after the cutout', () => {
  for (const slug of ['corta-relvas-amd','raider-s4','vespy','scooter-mobilidade-ms03']) {
    const product = publishedProducts.find(item => item.slug === slug);
    const images = vehicleGalleryImages(product);
    for (const original of product.images) assert.ok(images.some(item => item.src === original.src));
  }
});

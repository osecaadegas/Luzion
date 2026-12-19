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

test('every product has a compact overview with its own facts and a single characteristics anchor', () => {
  for (const product of publishedProducts.filter(item => item.slug !== 'luzion-microcarro-eletrico')) {
    for (const dynamic of [false,true]) {
      const html = createRenderer({dynamic}).productPage(product);
      assert.equal((html.match(/class="product-overview-card"/g) || []).length,1,product.slug);
      assert.equal((html.match(/id="caracteristicas"/g) || []).length,1,product.slug);
      assert.equal((html.match(/id="ficha-tecnica"/g) || []).length,1,product.slug);
      assert.match(html,/class="[^"]*\bproduct-finish-layout\b[^"]*"/);
      const overview = html.match(/<section class="product-overview-card"[\s\S]*?<\/section>/)[0];
      assert.ok(overview.includes(product.applications[0] || 'Especificações principais'));
      if (['raider-s4','vespy','corta-relvas-amd','scooter-mobilidade-ms03'].includes(product.slug)) {
        assert.ok(!overview.includes('Carta AM a partir dos 16 anos'));
        assert.ok(!overview.includes('data-product-selection'));
      } else assert.ok(overview.includes('data-product-selection'));
    }
  }
});

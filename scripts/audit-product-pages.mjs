import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import assert from 'node:assert/strict';
import { createRenderer } from './render-site.mjs';

// Optional browser audit: use an existing Playwright installation, without adding a runtime dependency.
const { chromium } = await import(process.env.LUZION_PLAYWRIGHT_PATH
  ? pathToFileURL(resolve(process.env.LUZION_PLAYWRIGHT_PATH)).href : 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const pages = await createRenderer().getPages();
const productPages = [...pages.keys()].filter(path => /^\/produtos\/[^/]+\/$/.test(path) && !path.includes('luzion-microcarro-eletrico'));
const types = {'.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.avif':'image/avif'};
const server = createServer(async (req,res) => {
  try {
    const path = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if (pages.has(path)) { res.setHeader('Content-Type','text/html; charset=utf-8'); return res.end(pages.get(path)); }
    const file = resolve(root,'.' + path);
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) { res.writeHead(403); return res.end(); }
    const data = await readFile(file);
    res.setHeader('Content-Type',types[extname(file)] || 'application/octet-stream');
    res.end(data);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
let browser;
let checks = 0;
try {
  browser = await chromium.launch({channel:'chrome',headless:true});
  const page = await browser.newPage();
  for (const width of [360,768,1024,1280,1440]) {
    await page.setViewportSize({width,height:1000});
    for (const route of productPages) {
      await page.goto(`http://127.0.0.1:${server.address().port}${route}`,{waitUntil:'networkidle'});
      const state = await page.evaluate(() => {
        const layout = document.querySelector('.product-finish-layout') || document.querySelector('.product-hero-grid');
        const children = [...layout.children].map(element => element.getBoundingClientRect());
        return {
          overflow: document.documentElement.scrollWidth > innerWidth,
          panels: children.map(box => ({x:box.x,y:box.y,right:box.right})),
          image: [...document.querySelectorAll('.gallery-main img')].every(image => image.complete && image.naturalWidth > 0 && getComputedStyle(image).objectFit === 'contain'),
          overviewCount: document.querySelectorAll('#caracteristicas').length,
          technicalCount: document.querySelectorAll('#ficha-tecnica').length,
          price: !!document.querySelector('.detail-price')?.textContent.trim(),
          contact: [...document.querySelectorAll('.product-purchase-actions a')].some(a => a.href.includes('wa.me')),
          errors: [...document.images].filter(image => !image.loading?.includes('lazy') && image.complete && !image.naturalWidth).map(image => image.src)
        };
      });
      assert.equal(state.overflow,false,`${route} ${width}px: horizontal overflow`);
      assert.equal(state.image,true,`${route}: hero must load and use contain`);
      assert.equal(state.overviewCount,1,`${route}: one overview anchor`);
      assert.equal(state.technicalCount,1,`${route}: one technical sheet anchor`);
      assert.ok(state.price && state.contact,`${route}: price and contact action required`);
      assert.deepEqual(state.errors,[],`${route}: broken images`);
      assert.equal(state.panels.length,2,`${route}: two panels`);
      if(width>=1024) assert.ok(Math.abs(state.panels[0].y-state.panels[1].y)<2,`${route}: desktop alignment`);
      else assert.ok(Math.abs(state.panels[1].y-state.panels[0].y)>2,`${route}: mobile stack`);
      if (width===1280 && await page.locator('[data-vehicle-config]').count()) {
        await page.locator('[data-vehicle-paint="1"]').click();
        await page.waitForFunction(()=>document.querySelector('[data-product-selection]').textContent.includes('Cor exterior 1'));
        await page.waitForFunction(()=>!document.querySelector('[data-product-gallery]').hasAttribute('aria-busy'));
        assert.ok(!(await page.locator('[data-finish-status]').textContent()).includes('indisponível'),`${route}: colour photo must load`);
        await page.locator('[name=interior]').selectOption('bege');
        await page.locator('[name=jantes]').selectOption('pretas');
        await page.waitForFunction(()=>document.querySelector('[data-product-selection]').textContent.includes('Interior bege') && document.querySelector('[data-product-selection]').textContent.includes('Jantes pretas'));
        await page.locator('[data-vehicle-paint=""]').click();
        assert.ok(!(await page.locator('[data-product-selection]').textContent()).includes('Cor exterior 1'));
      }
      if (process.env.LUZION_AUDIT_SCREENSHOT_DIR && [360,1280].includes(width) && ['xiangyuan-sx-sq4','corta-relvas-amd'].some(slug=>route.includes('/'+slug+'/'))) {
        await mkdir(process.env.LUZION_AUDIT_SCREENSHOT_DIR,{recursive:true});
        await page.locator('.product-finish-layout').screenshot({path:resolve(process.env.LUZION_AUDIT_SCREENSHOT_DIR,route.split('/')[2]+'-'+width+'.png')});
      }
      checks++;
      console.log(`OK ${width}px ${route}`);
    }
  }
  console.log(`Passed ${checks} product/viewport checks.`);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}

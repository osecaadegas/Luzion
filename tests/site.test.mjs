import { finishesFor, paletteFor } from '../assets/site/vehicle-configurations.mjs';
import { luzionPhoto, luzionColours } from '../assets/site/luzion-colours.mjs';
import { enquiryContext } from '../cms/enquiry-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { categories, products, publishedProducts, getCategory, specificationLabels } from '../data/catalogue.mjs';
import { xiangyuanSpecSheet } from '../data/xiangyuan-spec-sheets.mjs';
import { anglesFor, cabins, defaultPaintFor, paintColours, paintPhotoFor, roofFinishes, selectionSummary, wheels } from '../assets/site/vehicle-configurations.mjs';
import { business } from '../data/site.mjs';
import { estimateSavings, estimateMicrocarDelivery, submitEnquiry } from '../assets/site/logic.mjs';
import { createRenderer } from '../scripts/render-site.mjs';
import { vehicleGalleryImages } from '../scripts/render-vehicle-configurator.mjs';
import {yc20Product,yc20Specs} from '../data/yc20.mjs';
import {productVideos} from '../assets/site/product-videos.mjs';
import {compareCatalogueProducts} from '../assets/site/catalogue-order.mjs';
import {yc20Update,yc20PublicationMatches} from '../scripts/publish-yc20.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
const sitemap = read('sitemap.xml');

test('YC20 publication is idempotent after JSONB key reordering and preserves commercial fields',()=>{
  const before={id:'retroescavadora',slug:'retroescavadora',name:'Anterior',status:'draft',price:13407,category_id:'machinery-retroescavadoras',data:{specs:{},documentation:[]}};
  const original=structuredClone(before);
  const update=yc20Update(before);
  const reorder=value=>Array.isArray(value)?value.map(reorder):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).reverse().map(([key,item])=>[key,reorder(item)])):value;
  const stored=reorder({...before,...update});
  assert.ok(yc20PublicationMatches(stored,update));
  assert.deepEqual(before,original);
  assert.deepEqual(Object.keys(update).sort(),['data','model','name','status']);
  stored.data.videos[0].src='/assets/changed.mp4';
  assert.ok(!yc20PublicationMatches(stored,update));
});

test('YC20 uses the supplied twenty specifications, honest packaging labels and both local videos',()=>{
  assert.equal(Object.keys(yc20Specs).length,20);
  for(const dynamic of [false,true]){
    const page=createRenderer({dynamic}).productPage(yc20Product);
    for(const value of ['Kubota D722','14 HP','1 400 kg','3 060 × 1 230 × 1 600 mm','0,03 m³','2 000 mm','360°'])assert.ok(page.includes(value),value);
    assert.match(page,/>Peso embalado</);
    assert.doesNotMatch(page,/>Peso operacional</);
    assert.equal((page.match(/class="product-local-video"/g)||[]).length,2);
    assert.equal((page.match(/controls playsinline preload="none"/g)||[]).length,2);
    for(const clip of yc20Product.videos){
      assert.ok(page.includes(clip.src));assert.ok(existsSync(join(root,clip.src.slice(1))));assert.ok(existsSync(join(root,clip.poster.slice(1))));
    }
    assert.ok(page.includes('/contactos/?tipo=orcamento'));
  }
});

test('local product videos reject unsafe paths and keep approved titles and posters',()=>{
  assert.equal(productVideos([{src:'javascript:alert(1)'},{src:'/assets/../secret.mp4'},{src:'https://elsewhere.test/clip.mp4'}]).length,0);
  assert.deepEqual(productVideos(yc20Product.videos),yc20Product.videos);
  const sorted=[{slug:'vespy'},{slug:'sx-sq3'},{slug:'raider-s4'},{slug:'xiangyuan-sx-sq4'}].sort(compareCatalogueProducts);
  assert.deepEqual(sorted.map(item=>item.slug),['xiangyuan-sx-sq4','sx-sq3','raider-s4','vespy']);
});

test('received stock is visible on the public product and catalogue pages',async()=>{
  const product=products.find(item=>item.slug==='xiangyuan-sx-sq4');
  const renderer=createRenderer({dynamic:true,publishedProducts:[{...product,stockStatus:'Em stock'}]});
  const pages=await renderer.getPages();
  assert.match(pages.get('/produtos/xiangyuan-sx-sq4/'),/Em stock na Luzion/);
  assert.match(pages.get('/produtos/'),/class="product-stock-status">Em stock/);
});

test('company sectors have photographed cards and pages with published solutions', async () => {
  const renderer = createRenderer();
  const pages = await renderer.getPages();
  const companies = pages.get('/empresas/');
  const sectors = ['jardinagem-e-agricultura', 'autarquias', 'construcao', 'aluguer-de-equipamentos', 'instituicoes', 'transporte-interno'];
  assert.equal((companies.match(/class="sector-card"/g) || []).length, sectors.length);
  for (const slug of sectors) {
    const path = `/empresas/${slug}/`;
    assert.ok(companies.includes(`href="${path}"`));
    const page = pages.get(path);
    assert.ok(page && page.includes(slug==='construcao'?'Equipamentos para <em>a sua obra':slug==='jardinagem-e-agricultura'?'Equipamento em destaque':slug==='transporte-interno'?'Soluções para a sua operação':'Escolha a solução para a tarefa'));
    assert.match(page,slug==='construcao'?/class="construction-editorial-photo"[^>]*><img src="\/assets\//:slug==='jardinagem-e-agricultura'?/class="garden-hero"><img src="\/assets\//:slug==='transporte-interno'?/class="transport-hero-photo"><img src="\/assets\//:/class="sector-detail-media"[^>]*><img src="\/assets\//);
    assert.match(page, /data-b2b-proposal/);
    assert.match(page, /href="\/empresas\/"/);
    assert.ok(renderer.sitemapFor(pages).sitemap.includes(path));
  }
  assert.match(pages.get('/empresas/transporte-interno/'), /href="\/produtos\/xiangyuan-sq4-cargo-box\/"/);
  assert.match(pages.get('/empresas/construcao/'), /href="\/maquinaria\/"/);
  const limited = await createRenderer({publishedProducts: publishedProducts.filter(product => product.slug !== 'xiangyuan-sq4-cargo-box')}).getPages();
  assert.doesNotMatch(limited.get('/empresas/transporte-interno/'), /href="\/produtos\/xiangyuan-sq4-cargo-box\/"/);
});

test('companies landing preserves the shared enquiry contract and uses the published catalogue', async () => {
  const pages = await createRenderer({enquiryEndpoint:'/api/enquiries'}).getPages();
  const page = pages.get('/empresas/');
  assert.match(page, /companies-landing/);
  assert.match(page, /href="\/assets\/site\/companies.css"/);
  assert.equal((page.match(/id="enquiry-form"/g) || []).length, 1);
  assert.match(page, /action="\/api\/enquiries"/);
  for (const id of ['form-name','form-email','form-phone','form-company','form-quantity','form-location','form-application','form-privacy','form-business-sector','form-business-simulation']) {
    assert.ok(page.includes(`id="${id}"`), id);
  }
  assert.match(page, /data-b2b-form="true"/);
  assert.match(page, /id="b2b-products-data"/);
  const product = publishedProducts.find(item => item.subcategory === 'microcarros' && item.slug !== 'luzion-microcarro-eletrico');
  assert.ok(page.includes(`data-product="${product.slug}"`));
  const filtered = await createRenderer({publishedProducts:publishedProducts.filter(item => item.slug !== product.slug)}).getPages();
  assert.ok(!filtered.get('/empresas/').includes(`data-product="${product.slug}"`));
  for (const [path, html] of pages) {
    if (path === '/empresas/') continue;
    assert.ok(!html.includes('/assets/site/companies.css'), path);
    assert.ok(!html.includes('/assets/site/companies.mjs'), path);
  }
});

test('terms collect the cookie and analytics notices, preserving CMS text and the former URL', async () => {
  const renderer=createRenderer({trafficEnabled:true,content:{cookies:{heading:'Preferências atualizadas pela Luzion'},terms:{heading:'Condições publicadas'}}});
  const pages=await renderer.getPages();
  const legal=pages.get('/termos-utilizacao/');
  assert.match(legal,/id="terms"[\s\S]*Condições publicadas[\s\S]*id="cookies"[\s\S]*Estatísticas de utilização[\s\S]*Preferências atualizadas pela Luzion/);
  assert.match(legal,/data-traffic-reject/);
  assert.match(legal,/data-traffic-accept/);
  assert.match(pages.get('/politica-cookies/'),/url=\/termos-utilizacao\/#cookies/);
  assert.ok(!renderer.sitemapFor(pages).sitemap.includes('/politica-cookies/'));
});

test('the store map loads lazily and product video waits for a click', async () => {
  const renderer=createRenderer();
  const pages=await renderer.getPages();
  const home=pages.get('/');
  assert.match(home,/<iframe class="google-map-embed"[^>]+loading="lazy"/);
  assert.match(home,/www\.google\.com\/maps\/search\/\?api=1&amp;query=41\.5350596%2C-8\.440873/);
  assert.match(home,/<iframe[^>]+src="https:\/\/www\.google\.com\/maps\?q=/);
  assert.doesNotMatch(pages.get('/contactos/'),/class="map-frame"/);
  const product=pages.get('/produtos/luzion-microcarro-eletrico/');
  assert.match(product,/<a class="video-poster" data-load-video[^>]+><img src="\/assets\//);
  assert.match(product,/<iframe data-src="https:\/\/www\.youtube-nocookie\.com\/embed\/lPiB1QwdSkc\?autoplay=1"[^>]+ hidden>/);
  assert.doesNotMatch(product,/<iframe[^>]+\ssrc="https:\/\/www\.youtube/);
  const moved=createRenderer({business:{...business,mapCoordinates:'41.5,-8.4'}}).routes();
  const movedHome=await moved.get('/')();
  assert.match(movedHome,/google\.com\/maps\?q=41\.5%2C-8\.4/);
  assert.match(movedHome,/query=41\.5%2C-8\.4/);
});

test('catalogue publishes only complete, uniquely identified products', () => {
  assert.equal(new Set(products.map(product => product.slug)).size, products.length);
  assert.equal(new Set(categories.map(category => category.slug)).size, categories.length);
  for (const product of publishedProducts) {
    assert.ok(getCategory(product.categoryId));
    assert.ok(product.name && product.shortDescription && product.seoTitle && product.seoDescription);
    assert.ok(product.images.length && product.mainImage);
    assert.ok(existsSync(join(root, product.mainImage.slice(1))));
    for (const key of Object.keys(product.specs)) assert.ok(specificationLabels[product.categoryId][key], `Unknown specification ${key}`);
    assert.ok(existsSync(join(root, `produtos/${product.slug}/index.html`)));
  }
  assert.ok(sitemap.includes('/produtos/luzion-tres-rodas/'));
  assert.ok(existsSync(join(root, 'produtos/luzion-tres-rodas/index.html')));
});

test('manufacturer sheets show the translated specifications of each model beside its gallery', async () => {
  const expected = new Map([
    ['xiangyuan-sx-sq4', ['Até 100 km', '45 km/h', '282 kg', '125/65-12']],
    ['luzion-tres-rodas', ['Até 100 km', '45 km/h', '270 kg', '120/70-12']],
    ['xiangyuan-triciclo-lazer', ['Até 100 km', '45 km/h', '270 kg', '120/70-12']],
    ['xiangyuan-sq3-pickup', ['Até 100 km', '45 km/h', '320 kg', '135/70-12']],
    ['xiangyuan-sq4-pickup', ['Até 100 km', '45 km/h', '320 kg', '135/70-12']],
    ['xiangyuan-sq4-cargo-box', ['Até 100 km', '45 km/h', '360 kg', '1 140 × 1 100 × 920 mm']]
  ]);
  const pages = await createRenderer().getPages();
  for (const [slug, values] of expected) {
    const path = `/produtos/${slug}/`;
    for (const page of [pages.get(path), read(`${path.slice(1)}index.html`)]) {
      const sheet = page.match(/<section class="(?:manufacturer-sheet|product-tech-inline)"[^>]*>[\s\S]*?<\/section>/)?.[0];
      assert.ok(sheet, `Missing sheet for ${slug}`);
      assert.ok(page.indexOf('data-product-gallery') < page.indexOf(sheet));
      assert.ok(page.indexOf(sheet) > page.indexOf('class="product-summary"'));
      assert.equal((page.match(/id="ficha-tecnica"/g) || []).length, 1);
      assert.match(sheet, /Ficha técnica Luzion[\s\S]*Rodas e pneus[\s\S]*câmara de marcha-atrás/);
      assert.doesNotMatch(sheet, /25 ou 45/);
      if (['xiangyuan-sx-sq4', 'luzion-tres-rodas'].includes(slug)) {
        assert.match(sheet, /Potência do motor<\/(?:th|dt)><(?:td|dd)>3 000 W/);
        assert.match(sheet, /Bateria<\/(?:th|dt)><(?:td|dd)>Chumbo-ácido, 60 V \/ 100 Ah/);
      } else {
        assert.doesNotMatch(sheet, /Potência do motor|>Bateria</);
      }
      for (const value of values) assert.ok(sheet.includes(value), `${value} missing for ${slug}`);
    }
  }
  assert.doesNotMatch(pages.get('/produtos/luzion-microcarro-eletrico/'), /class="manufacturer-sheet"/);
  const sxSq4 = products.find(product => product.slug === 'xiangyuan-sx-sq4');
  const preview = createRenderer({ dynamic: true }).productPage({ ...sxSq4, specs: { ...sxSq4.specs, range: 'Até 95 km na versão Luzion' } });
  assert.match(preview, /Até 100 km/);
  assert.doesNotMatch(preview, /Até 95 km na versão Luzion/);
  const cms = createRenderer({ dynamic: true });
  const luzionMicrocar = products.find(product => product.slug === 'luzion-microcarro-eletrico');
  assert.doesNotMatch(cms.productPage({ ...luzionMicrocar, model: 'SX-SQ4' }), /class="manufacturer-sheet"/);
  for (const [slug, model, reference] of [['luzion-tres-rodas', 'SQ3', 'Luzion SQ3'], ['xiangyuan-triciclo-lazer', 'AERA-Leisure', 'AERA-Tricycle-Leisure']]) {
    const product = products.find(item => item.slug === slug);
    assert.ok(cms.productPage({ ...product, model }).includes(`<p class="manufacturer-sheet-model">${reference}</p>`));
  }
});

test('Xiangyuan galleries use Luzion colour chips and each roof finish in two views', () => {
  assert.deepEqual(paintColours.map(paint => Number(paint.id)), Array.from({length:30},(_,index) => index+1));
  assert.deepEqual(roofFinishes.map(roof => roof.id), ['mesma-cor', 'branco', 'preto']);
  const configurable = publishedProducts.filter(product => anglesFor(product.slug));
  assert.equal(configurable.length,6);
  for (const product of configurable) {
    const page = read(`produtos/${product.slug}/index.html`);
    const angles = vehicleGalleryImages(product);
    assert.ok(angles.length>=2);
    assert.equal((page.match(/data-vehicle-paint="\d+"/g) || []).length,30);
    assert.ok(page.includes(`data-vehicle-config="${product.slug}"`));
    const roofSelect = page.match(/<select name="acabamento"[^>]*>([\s\S]+?)<\/select>/)?.[1] || '';
    assert.deepEqual([...roofSelect.matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)].map(([,id,label]) => ({id,label})),
      finishesFor(product.slug).map(({id,label}) => ({id,label})));
    assert.doesNotMatch(page, /data-paint-mode|amostras-fabricante|assets\/manufacturer\/xiangyuan/);
    assert.match(page,/site\.js\?v=cores-luzion-2/);
    assert.ok(paintColours.some(paint => paint.id === defaultPaintFor(product.slug)));
    for (const photo of angles) assert.ok(existsSync(join(root,photo.src.slice(1))) && page.includes(photo.src));
    for (const paint of paletteFor(product.slug,"luzion")) assert.ok(page.includes("--vehicle-paint:" + paint.hex), paint.id);
    const colourPhotos = paintColours.flatMap(paint => roofFinishes.flatMap(({ id }) =>
      [paintPhotoFor(product.slug,paint.id,false,id),paintPhotoFor(product.slug,paint.id,true,id)]));
    assert.equal(new Set(colourPhotos).size,180);
    for (const photo of colourPhotos) assert.ok(existsSync(join(root,photo.slice(1))), photo);
  }
  for (const sample of [...cabins,...wheels]) assert.ok(existsSync(join(root,sample.src.slice(1))));
  const choice = new URLSearchParams('cor=23&interior=bege&jantes=pretas');
  assert.equal(selectionSummary('xiangyuan-sx-sq4',choice),'Cor exterior 23 (Vermelho metalizado) · Interior bege · Jantes pretas');
  for (const { id, label } of roofFinishes) {
    choice.set('acabamento', id);
    assert.equal(selectionSummary('xiangyuan-sx-sq4',choice),`Cor exterior 23 (Vermelho metalizado) · Interior bege · Jantes pretas · ${label}`);
  }
  assert.match(read('contactos/index.html'),/site\.js\?v=cores-luzion-2/);
  assert.equal(selectionSummary('xiangyuan-sx-sq4',new URLSearchParams('cor=31&interior=<script>&jantes=none&acabamento=incorreto')),'');
  assert.equal(selectionSummary('luzion-microcarro-eletrico',choice),'');
  assert.equal(paintPhotoFor('xiangyuan-sx-sq4','31'),null);
  assert.equal(paintPhotoFor('luzion-microcarro-eletrico','3'),null);
  assert.equal(paintPhotoFor('xiangyuan-sx-sq4','3',false,'incorreto'),null);
});

test('every internal page link and local media reference resolves', () => {
  const paths = [...sitemap.matchAll(/<loc>https:\/\/luzion\.pt([^<]+)<\/loc>/g)].map(match => match[1]);
  const routeFiles = [
    'index.html', '404.html', ...paths.filter(path => path !== '/').map(path => `${path.slice(1)}index.html`),
    ...categories.flatMap(category => [
      `${category.slug}/index.html`,
      ...category.subcategories.map(subcategory => `${category.slug}/${subcategory.slug}/index.html`)
    ])
  ];
  for (const file of new Set(routeFiles)) {
    assert.ok(existsSync(join(root, file)), `Missing page ${file}`);
    const html = read(file);
    assert.equal((html.match(/<h1(?:\s|>)/g) || []).length, 1, `Expected one h1 in ${file}`);
    assert.ok(html.includes('lang="pt-PT"'), file);
    assert.ok(html.includes('rel="canonical"'), file);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length, `Duplicate id in ${file}`);
    for (const [, value] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => JSON.parse(value), `Invalid structured data in ${file}`);
    for (const [, href] of html.matchAll(/\bhref="([^"]+)"/g)) {
      const url = href.replaceAll('&amp;', '&');
      if (url.startsWith('#')) { assert.ok(html.includes(`id="${url.slice(1)}"`), `Broken fragment ${url} in ${file}`); continue; }
      if (!url.startsWith('/')) continue;
      const pathname = decodeURI(url.split(/[?#]/)[0]);
      const target = pathname === '/' ? 'index.html' : pathname.endsWith('/') ? `${pathname.slice(1)}index.html` : pathname.slice(1);
      assert.ok(existsSync(join(root, target)), `Broken link ${url} in ${file}`);
    }
    for (const [, src] of html.matchAll(/\b(?:src|data-src)="([^"]+)"/g)) {
      if (src.startsWith('/')) assert.ok(existsSync(join(root, decodeURI(src.split(/[?#]/)[0].slice(1)))), `Missing asset ${src} in ${file}`);
    }
  }
});

test('microcars lead the current homepage and catalogue while scooters stay discoverable', async () => {
  for(const dynamic of [false,true]){
    const pages=await createRenderer({dynamic}).getPages();
    const home=pages.get('/');
    const showroom=home.match(/<section class="section premium-showroom"[\s\S]*?<\/section>/)[0];
    for(const slug of ['xiangyuan-sx-sq4','luzion-tres-rodas','raider-s4','vespy'])assert.ok(showroom.includes('/produtos/'+slug+'/'));
    assert.ok(showroom.indexOf('/produtos/xiangyuan-sx-sq4/')<showroom.indexOf('/produtos/raider-s4/'));
    assert.ok(showroom.indexOf('/produtos/luzion-tres-rodas/')<showroom.indexOf('/produtos/vespy/'));
    assert.match(home,/href="\/mobilidade-urbana\/scooters-eletricas\/"/);
    const catalogue=pages.get('/produtos/');
    assert.ok(catalogue.indexOf('href="/produtos/xiangyuan-sx-sq4/')<catalogue.indexOf('href="/produtos/raider-s4/'));
    assert.ok(catalogue.includes('href="/produtos/vespy/'));
  }
});

test('the homepage keeps equipment out of urban mobility and featured vehicles', async () => {
  const renderer = createRenderer({
    dynamic: true,
    categories: categories.map(category => ({ ...category, homepage: true })),
    publishedProducts: publishedProducts.map(product => ({
      ...product, featured: product.featured || product.categoryId === 'garden'
    }))
  });
  const cmsHome = (await renderer.getPages()).get('/');

  for (const html of [read('index.html'), cmsHome]) {
    const section = name => html.match(new RegExp(`<section [^>]+aria-labelledby="${name}"[^>]*>[\\s\\S]*?<\\/section>`))?.[0];
    const mobility = section('home-mobility-title');
    const featured = section('home-christmas-title');
    const equipment = section('home-equipment-title');
    const other = section('home-other-title');

    assert.match(html, /href="#categorias"[^>]*>Explorar mobilidade urbana/);
    assert.match(mobility, /\/mobilidade-urbana\/microcarros\/[\s\S]*\/mobilidade-urbana\/scooters-eletricas\//);
    assert.doesNotMatch(mobility, /href="\/(?:jardinagem|maquinaria)\//);
    assert.match(featured, /Campanha de Natal Luzion[\s\S]*2.000 €[\s\S]*Carta AM até 400 €/);
    if (equipment) {
      assert.match(equipment, /Equipamentos para empresas e particulares/);
      assert.match(equipment, /Corta-relvas telecomandados.*retroescavadoras/);
      assert.match(equipment, /href="\/jardinagem\/"/);
      assert.match(equipment, /href="\/maquinaria\/"/);
      assert.match(equipment, /href="\/contactos\/\?tipo=proposta"/);
    } else {
      assert.match(html, /href="\/jardinagem\/"/);
      assert.match(html, /href="\/maquinaria\/"/);
    }
    assert.match(other || html, /href="\/mobilidade-assistida\/"/);
    assert.ok(html.indexOf(mobility) < html.indexOf(featured));
    if (equipment) assert.ok(html.indexOf(featured) < html.indexOf(equipment));
  }
});

test('urban photos show the red microcar and the separate three-wheel model', () => {
  const car = read('produtos/luzion-microcarro-eletrico/index.html');
  const threeWheels = read('mobilidade-urbana/veiculos-tres-rodas/index.html');
  const carIntro = car.split('<section class="section detail-body" id="caracteristicas">')[0];
  assert.ok(carIntro.includes('src="/assets/Luzion-carros/luzion-red-city.jpeg"'));
  assert.ok(threeWheels.includes(anglesFor('luzion-tres-rodas')[0].src));
  assert.ok(!carIntro.includes('luzion-three-wheel-model.jpeg'));
});

test('categories without published products are excluded from index', () => {
  for (const slug of ['mobilidade-assistida/cadeiras-eletricas']) {
    assert.ok(read(`${slug}/index.html`).includes('content="noindex,follow"'));
    assert.ok(!sitemap.includes(`<loc>https://www.luzion.pt/${slug}/</loc>`));
  }
  for (const slug of ['maquinaria','maquinaria/escavadoras','maquinaria/retroescavadoras','jardinagem', 'mobilidade-assistida', 'mobilidade-urbana/scooters-eletricas']) {
    assert.ok(read(`${slug}/index.html`).includes('content="index,follow"'));
  }
});

test('both road scooters have separate pages and source-specific facts', () => {
  const raider = read('produtos/raider-s4/index.html');
  const vespy = read('produtos/vespy/index.html');
  const vespyIntro = vespy.split('<section class="section detail-body">')[0];
  const scooters = read('mobilidade-urbana/scooters-eletricas/index.html');
  assert.ok(raider.includes('50 a 90 km'));
  assert.ok(raider.includes('1.400 €'));
  assert.ok(raider.includes('Alarme e segunda chave'));
  assert.ok(raider.includes('E-scooter.png'));
  assert.ok(!raider.includes('260 W'));
  assert.ok(!raider.includes('| Luzion | Luzion'));
  assert.ok(vespy.includes('50 km (indicação comercial)'));
  assert.ok(vespy.includes('1.200 €'));
  assert.ok(vespy.includes('cartaz-vespy-raider.png'));
  assert.ok(!vespyIntro.includes('50 a 90 km'));
  assert.ok(!vespyIntro.includes('E-scooter.png'));
  assert.ok(sitemap.includes('/produtos/vespy/'));
  assert.deepEqual([...scooters.matchAll(/class="product-card" data-slug="([^"]+)"/g)].map(match => match[1]), ['raider-s4', 'vespy']);
});

test('microcar listing shows the documented four-wheel and separate three-wheel model', () => {
  const microcars = read('mobilidade-urbana/microcarros/index.html');
  const threeWheels = read('produtos/luzion-tres-rodas/index.html');
  assert.deepEqual([...microcars.matchAll(/class="product-card" data-slug="([^"]+)"/g)].map(match => match[1]), ['luzion-tres-rodas', 'xiangyuan-sx-sq4']);
  assert.ok(microcars.includes('4 rodas'));
  assert.ok(microcars.includes('3 rodas'));
  assert.ok(threeWheels.includes('Desde 7.995 € · IVA incluído'));
  assert.ok(threeWheels.includes('Pedir informações'));
  assert.ok(!threeWheels.includes('Agendar test drive'));
  assert.ok(threeWheels.includes('Taizhou Xiangyuan New Energy Technology Co., Ltd.'));
  assert.ok(threeWheels.includes('"manufacturer":{'));
  assert.ok(threeWheels.includes('Luzion SQ3'));
  assert.ok(threeWheels.includes(anglesFor('luzion-tres-rodas')[0].src));
  assert.ok(threeWheels.includes(anglesFor('luzion-tres-rodas').at(-1).src));
  assert.ok(threeWheels.includes('Os valores e equipamentos indicados podem variar conforme a versão.'));
  assert.ok(threeWheels.includes('não uma configuração Luzion já confirmada'));
  assert.ok(read('mobilidade-urbana/veiculos-tres-rodas/index.html').includes('data-slug="luzion-tres-rodas"'));
});

test('all six Xiangyuan models have distinct enquiry pages without original supplier photos', () => {
  const slugs = ['luzion-tres-rodas', 'xiangyuan-sx-sq4', 'xiangyuan-sq3-pickup', 'xiangyuan-sq4-pickup', 'xiangyuan-sq4-cargo-box', 'xiangyuan-triciclo-lazer'];
  for (const slug of slugs) {
    const page = read(`produtos/${slug}/index.html`);
    const passenger = ['luzion-tres-rodas','xiangyuan-sx-sq4'].includes(slug);
    assert.ok(page.includes(passenger ? 'Desde 7.995 € · IVA incluído' : 'Sob consulta'), slug);
    assert.equal(page.includes('Pedir reserva de Natal'),passenger);
    assert.ok(page.includes('Pedir informações'), slug);
    assert.ok(page.includes(vehicleGalleryImages(publishedProducts.find(item=>item.slug===slug))[0].src), slug);
    assert.doesNotMatch(page, /assets\/manufacturer\/xiangyuan|amostras-fabricante|xiangyuan\.top/, slug);
    assert.ok(page.includes('Ficha técnica Luzion'), slug);
    assert.ok(sitemap.includes(`/produtos/${slug}/`), slug);
  }
  const miniCar = read('produtos/xiangyuan-sx-sq4/index.html');
  assert.ok(miniCar.includes('Até 100 km'));
  assert.ok(miniCar.split('<section class="section detail-body" id="caracteristicas">')[0].includes('Desde 7.995 €'));
  const commercial = read('mobilidade-urbana/veiculos-comerciais/index.html');
  assert.deepEqual([...commercial.matchAll(/class="product-card" data-slug="([^"]+)"/g)].map(match => match[1]), ['xiangyuan-sq3-pickup', 'xiangyuan-sq4-pickup', 'xiangyuan-sq4-cargo-box']);
});

test('configured social profiles appear in the homepage hero and footer', async () => {
  const links={instagram:'https://www.instagram.com/luzion.pt/',facebook:'https://www.facebook.com/luzion.pt',
    tiktok:'https://www.tiktok.com/@luzion-example',whatsapp:'351924698832'};
  const page=(await createRenderer({business:{...business,...links}}).getPages()).get('/');
  for(const area of ['hero-social','footer-social']) {
    const navigation=page.match(new RegExp('<nav class="social-links '+area+'"[^>]*>(.*?)</nav>'))?.[1];
    assert.ok(navigation,area);
    for(const url of [links.instagram,links.facebook,links.tiktok,'https://wa.me/'+links.whatsapp]) {
      assert.ok(navigation.includes('href="'+url+'"'),url);
    }
  }
  assert.doesNotMatch(read('index.html'),/class="social-links hero-social"/);
});

test('new manuals are assigned only to their documented product families', () => {
  const car = read('produtos/luzion-microcarro-eletrico/index.html');
  const mower = read('produtos/corta-relvas-amd/index.html');
  const assisted = read('produtos/scooter-mobilidade-ms03/index.html');
  assert.ok(car.includes('JJ2000DBP') && car.includes(encodeURI('MANUAL DO UTILIZADOR LUZION X.pdf')));
  const hero = read('index.html').match(/<section class="home-hero"[\s\S]*?<\/section>/)?.[0];
  assert.match(hero, /Até 100 km, conforme a versão/);
  assert.match(hero, /45 km\/h de velocidade máxima/);
  assert.doesNotMatch(hero, /25 ou 45|potência do motor|Consultar condições|Ver microcarro/);
  assert.ok(car.includes('Mais de 45 km'));
  assert.ok(mower.includes('AMD-R80') && mower.includes('AMD-R120'));
  assert.ok(mower.includes(encodeURI('MANUAL TRADUZIDO MOINHO CORTAR RELVA.pdf')));
  assert.ok(!mower.includes('45°'));
  assert.ok(assisted.includes('MS-03') && assisted.includes(encodeURI('Scooter Elétrica Dobrável MS-03')));
  assert.ok(!read('mobilidade-urbana/scooters-eletricas/index.html').includes('MS-03'));
  assert.ok(!sitemap.includes('/produtos/luzion-jiaji-l6e/'));
});

test('forms preserve the live Web3Forms endpoint without making a network request', () => {
  for (const file of ['contactos/index.html', 'empresas/index.html']) {
    const html = read(file);
    assert.ok(html.includes('action="https://api.web3forms.com/submit"'));
    assert.ok(html.includes('name="access_key"'));
    assert.ok(html.includes('id="form-privacy"'));
    assert.ok(html.includes('id="form-marketing"'));
  }
  assert.ok(!read('index.html').includes('iframe title="Mapa da loja Luzion, Rua 1º de Janeiro, n.º 2, Braga" src='));
  const product = read('produtos/luzion-microcarro-eletrico/index.html');
  assert.ok(product.includes('youtube-nocookie.com'));
  assert.ok(!product.includes('"offers"'));
});

test('opening hours agree across pages, appointment choices and store metadata', () => {
  assert.equal(business.openingHours.opens, '08:00');
  assert.equal(business.openingHours.closes, '19:00');
  for (const file of ['index.html', 'contactos/index.html', 'empresas/index.html']) {
    assert.ok(read(file).includes('das 08h às 19h'), file);
  }
  for (const file of ['contactos/index.html', 'empresas/index.html']) {
    assert.ok(read(file).includes('<option value="08:00">08:00</option>'), file);
  }
  const storeData = [...read('index.html').matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map(([, value]) => JSON.parse(value)).find(item => item['@type'].includes('Store'));
  assert.deepEqual(storeData.openingHoursSpecification[0], { '@type': 'OpeningHoursSpecification', ...business.openingHours });
});

test('published product pages show their own price, documented specs and gallery', () => {
  for (const product of publishedProducts) {
    const page = read(`produtos/${product.slug}/index.html`);
    assert.ok(page.includes('data-product-gallery'), product.slug);
    assert.ok(page.includes(`data-gallery-index="0"`) === (product.images.length > 1 && !['urban','assisted'].includes(product.categoryId)), product.slug);
    assert.ok(page.includes('data-gallery-next') === (product.images.length > 1 && !['urban','assisted'].includes(product.categoryId)), product.slug);
    const expectedPrice = product.price?.amount != null ? `${new Intl.NumberFormat('de-DE').format(product.price.amount)} €` : 'Sob consulta';
    assert.ok(page.includes(expectedPrice), product.slug);
    const sheet = xiangyuanSpecSheet(product);
    const translatedKeys = new Set(sheet?.groups.flatMap(([, rows]) => rows.map(([key]) => key)));
    for (const [key, value] of Object.entries(product.specs)) {
      if (sheet && ['range','maxSpeed','motorPower','batteryCapacity'].includes(key)) continue;
      if (translatedKeys.has(key) && /\((?:catálogo do )?fabricante\)$/iu.test(value)) continue;
      assert.ok(page.includes(value.replaceAll('&', '&amp;')), `${product.slug}: ${value}`);
    }
  }
});

test('calculator keeps signed results and delivery estimates are limited to known regions', () => {
  const result = estimateSavings({ dailyDistance: 20, daysPerMonth: 22, currentConsumption: 7, fuelPrice: 1.8, electricityPrice: .15, electricConsumption: 10 });
  assert.equal(result.monthly, 48.84);
  assert.equal(result.yearly, 586.08);
  assert.equal(estimateMicrocarDelivery('4700-112').estimatedEuro, 0);
  assert.equal(estimateMicrocarDelivery('1000-001').estimatedEuro, 365);
  assert.equal(estimateMicrocarDelivery('9999-999'), null);
  assert.throws(() => estimateMicrocarDelivery('bad'));
});

test('enquiry succeeds only after an accepted backend response', async () => {
  const body = new FormData(); body.set('nome', 'Cliente');
  const calls = [];
  const accepted = async (endpoint, options) => { calls.push([endpoint, options]); return { ok: true, json: async () => ({ success: true }) }; };
  await submitEnquiry('https://api.web3forms.com/submit', body, accepted);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].body, body);
  await assert.rejects(() => submitEnquiry('/submit', body, async () => ({ ok: false, json: async () => ({ success: true }) })));
  await assert.rejects(() => submitEnquiry('/submit', body, async () => ({ ok: true, json: async () => ({ success: false }) })));
});

test('public URLs, historical hero and advertised VAT in CMS and static catalogue', async () => {
  const renderer = createRenderer({ dynamic:true, publishedProducts:publishedProducts.map(product=>
    product.slug==='xiangyuan-sx-sq4' ? {...product,price:{amount:7995,mode:'from',vatIncluded:null}} : product) });
  const pages = await renderer.getPages();
  assert.match(pages.get('/'),/class="home-hero-image" src="\/assets\/site\/hero-1920.jpg"/);
  assert.match(pages.get('/produtos/xiangyuan-sx-sq4/'),/Desde 7.995 € · IVA incluído/);
  assert.match(pages.get('/produtos/xiangyuan-sx-sq4/'),/"lowPrice":7995/);
  for (const path of renderer.sitemapFor(pages).indexed) {
    assert.ok(pages.get(path).includes('rel="canonical" href="https://www.luzion.pt'+path+'"'));
    assert.ok(sitemap.includes('<loc>https://www.luzion.pt'+path+'</loc>'));
  }
});

test('enquiry attribution validates options without leaking URLs or unrelated campaign data',()=>{
  const params=new URLSearchParams('produto=xiangyuan-sx-sq4&cor=2&interior=bege&jantes=pretas&campanha=natal-2026&utm_source=facebook&utm_medium=paid&utm_term=user@example.com&source_page=/produtos/xiangyuan-sx-sq4/&category_id=urban');
  const context=()=>enquiryContext(key=>params.get(key)||'');
  assert.deepEqual(context(),{product_slug:'xiangyuan-sx-sq4',cor:'2',cor_nome:'Branco',interior:'bege',jantes:'pretas',campanha:'natal-2026',utm_source:'facebook',utm_medium:'paid',source_page:'/produtos/xiangyuan-sx-sq4/',category_id:'urban'});
  params.set('produto','xiangyuan-sq4-pickup');
  params.set('cor','999');
  assert.equal(context().cor,undefined);
  assert.equal(context().campanha,undefined);
});

test('four independent Luzion palettes with exact paths and backwards compatible selections',()=>{
  const seen=new Set();
  for (const slug of ['luzion-tres-rodas','xiangyuan-sx-sq4','xiangyuan-sq3-pickup','xiangyuan-sq4-pickup']) {
    const html=read('produtos/'+slug+'/index.html');
    assert.doesNotMatch(html,/SX-SQ4|AERA-SQ[34]/);
    assert.ok(html.includes('<option value="luzion">Cores Luzion</option>'));
    for (const {id,label} of luzionColours) {
      const file=luzionPhoto(slug,id);
      assert.ok(html.includes('title="'+label+'"'));
      assert.ok(existsSync(join(root,file.slice(1))));
      assert.match(file,/\/[0-9]{2}-[a-z-]+\.(?:jpg|png)$/);
      assert.ok(selectionSummary(slug,new URLSearchParams('cor='+id+'&acabamento=luzion')).includes(label));
      seen.add(file);
    }
  }
  assert.equal(seen.size,120);
  assert.equal(luzionPhoto('xiangyuan-sq4-cargo-box','3'),null);
});

test('homepage separates the Test Drive CTA from WhatsApp and keeps the night hero',()=>{
  const page=read('index.html');
  const header=page.match(/<header class="site-header"[\s\S]*?<\/header>/)[0];
  assert.doesNotMatch(header,/header-phone|href="tel:/);
  assert.match(page,/href="\/contactos\/\?tipo=test-drive(?:&amp;categoria=urban)?"[^>]*>Marcar Test Drive/);
  assert.match(header,/class="premium-whatsapp" href="https:\/\/wa\.me\/\d+"[^>]*><svg/);
  assert.ok(page.includes('class="home-hero-image" src="/assets/site/hero-1920.jpg"'));
});


test('Cargo Refrigerado maps each supplied colour photo and enquiry label independently',async()=>{
 const {cargoColours}=await import('../assets/site/cargo-colours.mjs');
 const {paintPhotoFor}=await import('../assets/site/vehicle-configurations.mjs');
 const slug='xiangyuan-sq4-cargo-box';
 assert.equal(cargoColours.length,30);
 assert.equal(new Set(cargoColours.map(c=>c.src)).size,30);
 assert.equal(finishesFor(slug)[0].id,'luzion');
 const html=read('produtos/'+slug+'/index.html');
 for(const c of cargoColours){
  assert.ok(existsSync(join(root,c.src.slice(1))));
  assert.equal(paintPhotoFor(slug,c.id,false,'luzion'),c.src);
  assert.equal(paintPhotoFor(slug,c.id,true,'luzion'),null);
  assert.ok(html.includes('title="'+c.label+'"'));
  const params=new URLSearchParams({produto:slug,cor:c.id,acabamento:'luzion'});
  assert.equal(enquiryContext(key=>params.get(key)||'').cor_nome,c.label);
  assert.ok(selectionSummary(slug,params).includes(c.label));
 }
 assert.equal(paintPhotoFor(slug,'999',false,'luzion'),null);
});


test('urban landing uses official assets, four existing product routes and the existing private test-drive flow',async()=>{
 for(const dynamic of [false,true]) {
  const renderer=createRenderer({dynamic});const html=(await renderer.getPages()).get('/mobilidade-urbana/');
  assert.match(html,/Mobilidade urbana, <br><em>sem<\/em> complicações/);
  assert.match(html,/assets\/logo.avif/);
  assert.match(html,/Ferreiros, Braga/);
  assert.match(html,/Atendimento automático da Luzion/);
  assert.equal((html.match(/class="urban-product-card"/g)||[]).length,4);
  for(const slug of ['xiangyuan-sx-sq4','raider-s4','luzion-tres-rodas','xiangyuan-sq4-pickup'])assert.ok(html.includes('/produtos/'+slug+'/'));
  assert.match(html,/tipo=test-drive&amp;categoria=urban#enquiry-form/);
  assert.doesNotMatch(html,/name="email"|70 km/);
  assert.match(html,/href="\/politica-privacidade\/"/);
  assert.match(html,/rel="canonical" href="https:\/\/www.luzion.pt\/mobilidade-urbana\/"/);
 }
 const limited=(await createRenderer({publishedProducts:publishedProducts.filter(p=>p.slug!=='xiangyuan-sx-sq4')}).getPages()).get('/mobilidade-urbana/');
 assert.ok(!limited.includes('data-slug="xiangyuan-sx-sq4"'));
});

test('urban filters hide unmatched cards, restore all and expose one pressed button',async()=>{
 const {mountUrbanFilters}=await import('../assets/site/urban-landing.mjs');
 const buttons=['all','microcarros','scooters','comerciais'].map(value=>({dataset:{urbanFilter:value},textContent:value,attrs:{},addEventListener(_,fn){this.click=fn;},setAttribute(key,value){this.attrs[key]=value;}}));
 const cards=['microcarros','scooters','microcarros','comerciais'].map(value=>({dataset:{urbanCategory:value},hidden:false}));
 const status={};mountUrbanFilters({querySelectorAll:selector=>selector==='[data-urban-filter]'?buttons:cards,querySelector:()=>status});
 for(const [index,count] of [[1,2],[2,1],[3,1],[0,4]]){
  buttons[index].click();assert.equal(cards.filter(c=>!c.hidden).length,count);
  assert.equal(buttons.filter(b=>b.attrs['aria-pressed']==='true').length,1);
  assert.match(status.textContent,new RegExp('^'+count+' '));
 }
});


test('about landing preserves official identity, four areas and showroom contact constants',async()=>{
 for(const dynamic of [false,true]){
  const html=(await createRenderer({dynamic}).getPages()).get('/sobre-nos/');
  assert.match(html,/Mobilidade\.<br>Tecnologia\.<br><em>Um futuro mais acessível\./);
  assert.match(html,/id="quem-somos"/);assert.match(html,/href="#quem-somos"/);
  assert.equal((html.match(/class="about-area-card"/g)||[]).length,4);
  for(const path of ['/mobilidade-urbana/','/jardinagem/','/maquinaria/','/mobilidade-assistida/'])assert.ok(html.includes('href="'+path+'"'));
  assert.match(html,/Cadeiras de mobilidade/);assert.doesNotMatch(html,/Cadeiraa/);
  assert.match(html,/class="active" aria-current="page">Sobre nós/);
  assert.match(html,/<summary>Empresas<\/summary>/);assert.match(html,/<summary>Apoio<\/summary>/);
  assert.ok(html.includes(business.address));assert.ok(html.includes(business.hours));
  assert.ok(html.includes('tel:'+business.phoneHref));assert.ok(html.includes('https://wa.me/'+business.phoneHref.replace(/\D/g,'')));
  assert.ok(html.includes('destination='+encodeURIComponent(business.address)));
  assert.match(html,/assets\/logo.avif/);assert.match(html,/assets\/site\/loja-ferreiros.svg/);
  assert.match(html,/Mapa da localização da Luzion/);assert.doesNotMatch(html,/alt="(?:Fotografia|Fachada).*showroom/);
  assert.match(html,/Atendimento automático da Luzion/);assert.match(html,/href="\/politica-privacidade\/"/);
  assert.match(html,/rel="canonical" href="https:\/\/www.luzion.pt\/sobre-nos\/"/);
 }
 const html=(await createRenderer({business:{...business,address:'Morada oficial de teste',hours:'Horário de teste',phone:'+351 910 000 000',phoneHref:'+351910000000'}}).getPages()).get('/sobre-nos/');
 assert.match(html,/Morada oficial de teste/);assert.match(html,/Horário de teste/);assert.match(html,/wa.me\/351910000000/);
});


test('construction landing keeps the shared proposal flow, official contacts and requested sections',async()=>{
 for(const dynamic of [false,true]){
  const html=(await createRenderer({dynamic,enquiryEndpoint:'/api/enquiries'}).getPages()).get('/empresas/construcao/');
  assert.match(html,/Grandes projetos\.<br><em>Soluções compactas\./);
  assert.equal((html.match(/class="construction-application-card"/g)||[]).length,3);
  assert.match(html,/Equipamentos compactos/);assert.match(html,/Versatilidade em obra/);assert.match(html,/Acompanhamento comercial/);
  assert.match(html,/id="equipamentos"/);assert.match(html,/href="\/maquinaria\/"/);
  assert.match(html,/data-b2b-sector="construcao"/);assert.match(html,/data-b2b-form="true"/);
  assert.equal((html.match(/id="enquiry-form"/g)||[]).length,1);
  assert.match(html,/action="\/api\/enquiries"/);
  for(const id of ['form-business-sector','form-business-simulation','form-privacy','form-marketing'])assert.ok(html.includes('id="'+id+'"'));
  const marketing=html.match(/<input[^>]+id="form-marketing"[^>]*>/)[0];assert.doesNotMatch(marketing,/checked/);
  assert.match(html,/href="\/politica-privacidade\/"/);assert.match(html,/Atendimento automático da Luzion/);
  assert.match(html,/<summary class="active" aria-current="true">Empresas/);assert.match(html,/<summary>Apoio<\/summary>/);
  assert.ok(html.includes('https://wa.me/'+business.phoneHref.replace(/\D/g,'')));assert.ok(html.includes(business.address));
  assert.match(html,/rel="canonical" href="https:\/\/www.luzion.pt\/empresas\/construcao\/"/);
  assert.doesNotMatch(html,/alt="(?:A |Fotografia da )?equipa.*capacete/i);
 }
});


test('panoramic media chooses cover only for compatible assets and preserves square vehicles',async()=>{
 const {mediaAssets,mediaFrameAttributes}=await import('../scripts/render-media-frame.mjs');
 assert.match(mediaFrameAttributes('/assets/site/empresas-hero-pickup.png'),/data-media-fit="cover"/);
 for(const source of ['/assets/site/hero-1920.jpg','/assets/Luzion-carros/luzion-red-city.jpeg','/assets/campaigns/natal-2026/microcarro-creme.png','/media/custom.webp'])assert.match(mediaFrameAttributes(source),/data-media-fit="preserve"/);
 assert.equal(mediaAssets['/assets/campaigns/natal-2026/microcarro-creme.png'].width,1254);
 const pages=await createRenderer().getPages();for(const route of ['/','/mobilidade-urbana/','/sobre-nos/','/empresas/'])assert.match(pages.get(route),/data-media-frame/);
 assert.match(pages.get('/'),/class="home-hero-media" data-media-frame/);
 assert.match(pages.get('/'),/class="winter-photo" data-media-frame data-media-fit="preserve"/);
 assert.doesNotMatch(mediaFrameAttributes('/assets/a" onclick="alert(1).png'),/ onclick="/);
});

test('public navbar keeps shared links and the transport contact and financing links',async()=>{
 const pages=await createRenderer({mainRoutes:[['/sobre-nos/','About us']]}).getPages();
 for(const [route,html] of pages){
  const header=html.match(/<header class="site-header"[\s\S]*?<\/header>/)?.[0];
  if(!header){assert.match(html,/http-equiv="refresh"/,route);continue;}
  for(const label of ['Veículos','Empresas','Sobre nós','Apoio','Falar no WhatsApp']) assert.ok(header.includes(label),route+': '+label);
  assert.doesNotMatch(header,/About us|Contacte-nos/);
  if(route==='/empresas/transporte-interno/'){
    assert.match(header,/href="tel:\+351924698832"/);assert.match(header,/href="\/#financiamento"/);
  } else assert.doesNotMatch(header,/header-phone|href="tel:|Financiamento/);
 }
 assert.doesNotMatch(read('src/savings.jsx'),/createPortal|SavingsNav|show-savings|Book Test Ride|Models/);
 assert.doesNotMatch(read('src/savings.css'),/show-savings|save-nav/);
});

test('support landing reuses official contacts, progressive assistance and local savings with safe enquiry defaults',async()=>{
 for(const dynamic of [false,true]){
  const pages=await createRenderer({dynamic,enquiryEndpoint:dynamic?'/api/enquiries':null}).getPages();
  const html=pages.get('/assistencia/');
  assert.match(html,/class="premium-home support-landing"/);
  assert.match(html,/<h1 id="support-title">Estamos aqui<br><em>para ajudar\.<\/em><\/h1>/);
  assert.match(html,/<summary class="active" aria-current="true">Apoio<\/summary>/);
  assert.doesNotMatch(html,/support-header-phone/);
  assert.match(html,/data-media-frame[^>]*data-media-fit="preserve"/);
  assert.ok(html.includes('/assets/Luzion-carros/luzion-red-city.jpeg'));
  assert.ok(html.includes(business.address));assert.ok(html.includes(business.phone));assert.ok(html.includes(business.email));assert.ok(html.includes(business.hours));
  for(const id of ['pedido','calculadora','form-name','form-email','form-phone','form-type','form-product','form-message','poupanca-combustivel'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
  for(const id of ['form-name','form-email','form-phone','form-type','form-message'])assert.match(html,new RegExp('<(?:input|select|textarea) id="'+id+'"[^>]*required'));
  assert.match(html,/id="poupanca-combustivel"[^>]*data-phone="351924698832"/);
  assert.match(html,/finance-dist\/finance.js/);assert.doesNotMatch(html,/id="savings-calculator"/);
  assert.match(html,/data-support-type="assistencia"/);assert.match(html,/data-support-type="informacao"/);
  assert.match(html,/data-calculator-chat/);assert.match(html,/Atendimento automático da Luzion/);
  assert.match(html,/href="\/politica-privacidade\/"/);
  assert.match(html,/id="form-marketing"[^>]*name="marketing"/);assert.doesNotMatch(html,/<input[^>]*id="form-marketing"[^>]*checked/);
  assert.match(html,/support-marta-avatar/);assert.match(html,/support-assistant.jpg/);
  assert.match(html,/loja-ferreiros.svg/);assert.doesNotMatch(html,/foto(?:grafia)? (?:do|da) (?:showroom|fachada)/i);
  assert.match(html,new RegExp('id="enquiry-form" action="'+(dynamic?'/api/enquiries':'https://api.web3forms.com/submit')+'"'));
 }
 const noChat=(await createRenderer({supportChatEndpoint:null}).getPages()).get('/assistencia/');
 assert.doesNotMatch(noChat,/data-calculator-chat/);assert.match(noChat,/Falar no WhatsApp/);
});

test('compact heroes protect authored vehicle bounds and fall back safely for other assets',async()=>{
 const {mediaAssets,mediaFrameAttributes}=await import('../scripts/render-media-frame.mjs');
 const routes=['/','/mobilidade-urbana/','/sobre-nos/','/empresas/','/empresas/construcao/','/assistencia/'];
 for(const dynamic of [false,true]){
  const pages=await createRenderer({dynamic,categories:categories.map(c=>({...c,homepage:true}))}).getPages();
  for(const route of routes){const html=pages.get(route);assert.match(html,/data-media-variant="hero"/,route);assert.ok(html.includes('/assets/logo.avif'));}
  const home=pages.get('/');assert.match(home,/class="button button-outline home-explore-link">Explorar mobilidade urbana/);
  assert.match(home,/<div class="home-hero-actions"><div class="hero-price-pill">[\s\S]*?<\/div><a href="#categorias" class="button button-outline home-explore-link"/);
 }
 for(const [src,asset]of Object.entries(mediaAssets).filter(([,a])=>a.hero)){
  const {subject:[x1,y1,x2,y2],zoom,top,center,mobileCenter,maxHeight}=asset.hero;
  assert.ok(x1>=0&&y1>=0&&x2<=1&&y2<=1&&x1<x2&&y1<y2,src);
  const html=mediaFrameAttributes(src,{variant:'hero'});assert.match(html,/data-media-subject="[\d.,]+"/);assert.match(html,/data-media-fit="preserve"/);
  for(const width of [360,390,768,901,1024,1250,1440,1920,2560]){
   const mobile=width<=900;const height=mobile?width*9/16:Math.min(580,Math.max(480,width*.38));
   const imageHeight=Math.min(height*zoom,maxHeight?width*maxHeight/100:Infinity),imageWidth=imageHeight*asset.width/asset.height;
   const left=width*(mobile?mobileCenter:center)/100-imageWidth/2,offset=height*top/100;
   assert.ok(left+x1*imageWidth>=-1&&left+x2*imageWidth<=width+1,src+' horizontal '+width);
   assert.ok(offset+y1*imageHeight>=-1&&offset+y2*imageHeight<=height+1,src+' vertical '+width);
  }
 }
 for(const src of ['/media/custom.webp','/assets/mini escavadora/Mini Excavator Clearing Rural Ground.png']){
  const html=mediaFrameAttributes(src,{variant:'hero'});assert.match(html,/data-media-fit="preserve"/);assert.doesNotMatch(html,/data-media-subject|--media-zoom/);
 }
});

test('support reuses the landing savings component and removes redundant navigation actions',async()=>{
 const pages=await createRenderer().getPages();const home=pages.get('/'),support=pages.get('/assistencia/');
 for(const html of [home,support]){
  assert.equal((html.match(/id="poupanca-combustivel"/g)||[]).length,1);
  assert.match(html,/src="\/assets\/site\/finance-dist\/finance.js"/);
  assert.match(html,/href="\/assets\/site\/finance-dist\/finance.css"/);
 }
 assert.doesNotMatch(support,/src="\/assets\/site\/calculator.js"|support-calculator-inputs|support-header-phone/);
 assert.match(support,/<button class="support-marta"[^>]*><img[^>]*support-assistant.jpg[^>]*class="support-marta-avatar"/);
 const mobile=home.match(/<nav class="premium-mobile-actions"[\s\S]*?<\/nav>/)[0];assert.doesNotMatch(mobile,/Financiamento/);assert.match(mobile,/WhatsApp/);
});

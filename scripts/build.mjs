import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { categories, products, publishedProducts, getCategory, specificationLabels } from '../data/catalogue/index.mjs';
import { business, mainRoutes } from '../data/site.mjs';
import { xiangyuanEquipment, xiangyuanSpecSheet } from '../data/catalogue/xiangyuan-spec-sheets.mjs';
import { renderVehicleConfigurator, vehicleGalleryImages } from './render/vehicle-configurator.mjs';
import { renderSupportChat } from './render/support-chat.mjs';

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

const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const faviconPath = '/assets/favicon.png';
const mapCoordinates = encodeURIComponent(business.mapCoordinates);
const storeMapUrl = `https://www.google.com/maps/search/?api=1&query=${mapCoordinates}`;
const canonical = path => `${business.domain}${path}`;
// pt-PT Intl omits the thousands separator for four-digit values; prices use 7.995 €.
const money = amount => `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(amount)} €`;
const json = value => JSON.stringify(value).replace(/</g, '\\u003c');
const a = (path, label, cls = '') => `<a href="${esc(path)}"${cls ? ` class="${cls}"` : ''}>${label}</a>`;
const enquiry = (type, product = null, label = 'Pedir informações', cls = 'button button-primary', category = null) => a(`/contactos/?tipo=${encodeURIComponent(type)}${product ? `&produto=${encodeURIComponent(product.slug)}` : ''}${category ? `&categoria=${encodeURIComponent(category.id)}` : ''}`, esc(label), cls);
const categoryUrl = category => `/${category.slug}/`;
const productUrl = product => `/produtos/${product.slug}/`;
const imageSizes = {
  '/assets/site/car1-1200.png': [1200, 878],
  '/assets/site/car1-600.png': [600, 439],
  '/assets/site/category-car-red.jpg': [900, 672],
  '/assets/site/category-garden.jpg': [900, 507],
  '/assets/site/category-assisted.jpg': [900, 675],
  '/assets/site/category-scooter.jpg': [900, 600],
  '/assets/E-scooters/E-scooter.png': [1122, 1402],
  '/assets/E-scooters/E-scooter na estrada.png': [1536, 1024],
  '/assets/E-scooters/cartaz-vespy-raider.png': [768, 1024],
  '/assets/Luzion-carros/luzion-red-city.jpeg': [2400, 1792],
  '/assets/Luzion-carros/luzion-green-side.jpeg': [2400, 1792],
  '/assets/Luzion-carros/luzion-three-wheel-model.jpeg': [2752, 1536],
  '/assets/Luzion-carros/Luzion Microcars at Dusk.png': [1678, 937],
  '/assets/mini escavadora/Teal Mini Excavator Product Cutout.png': [1448, 1086],
  '/assets/mini escavadora/Mini Excavator Clearing Rural Ground.png': [1672, 941],
  '/assets/mini escavadora/Red Mini Digger Excavating Field Soil.png': [1254, 1254],
  '/assets/mini escavadora/Red Mini Excavator Digging Soil.png': [1254, 1254],
  '/assets/mini escavadora/Teal Excavator Digging Rural Field.png': [1254, 1254],
  '/assets/corta relvas/corta relvas e comando.png': [1536, 1024],
  '/assets/cadeiras de mobilidade/cadeira mobilidade.png': [1448, 1086],
  '/assets/cadeiras de mobilidade/cadeira mobilidade no supermercado.png': [1448, 1086]
};
const image = (src, alt, cls = '', eager = false) => `<img src="${esc(encodeURI(src))}" alt="${esc(alt)}"${cls ? ` class="${cls}"` : ''}${imageSizes[src] ? ` width="${imageSizes[src][0]}" height="${imageSizes[src][1]}"` : ''} loading="${eager ? 'eager' : 'lazy'}" decoding="async">`;
const breadcrumbs = items => `<nav class="breadcrumbs" aria-label="Navegação estrutural"><ol>${items.map((item, index) => `<li>${item.url ? a(item.url, esc(item.name)) : `<span aria-current="page">${esc(item.name)}</span>`}</li>`).join('')}</ol></nav>`;
const breadcrumbData = items => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, name: item.name, ...(item.url ? { item: canonical(item.url) } : {}) })) });

function header(path) {
  const active = path.startsWith('/produtos/') || categories.some(category => path.startsWith(categoryUrl(category))) ? '/produtos/' : path;
  const categoryLinks = categories.map(category => `<li>${a(categoryUrl(category), `<strong>${esc(category.name)}</strong><span>${esc(category.description)}</span>`)}</li>`).join('');
  return `<a class="skip-link" href="#main">Saltar para o conteúdo</a>
  <header class="site-header" id="site-header"><div class="header-inner container">
    ${a('/', `${image('/assets/logo.avif', 'Luzion', 'brand-logo', true)}<span class="brand-copy">Mobilidade, Tecnologia e Soluções.</span>`, 'brand')}
    <button class="menu-toggle" id="menu-toggle" type="button" aria-controls="primary-nav" aria-expanded="false" aria-label="Abrir menu"><span></span><span></span><span></span></button>
    <nav class="primary-nav" id="primary-nav" aria-label="Navegação principal"><ul class="main-menu">
      ${mainRoutes.map(([url, name]) => url === '/produtos/' ? `<li class="menu-product"><div class="menu-product-top">${a(url, esc(name), active === url ? 'active' : '')}<button class="submenu-toggle" type="button" aria-expanded="false" aria-controls="products-menu" aria-label="Abrir categorias de produtos">▾</button></div><div class="mega-menu" id="products-menu"><div class="mega-intro"><span class="eyebrow">Catálogo Luzion</span><strong>Encontre a solução certa.</strong><p>Quatro áreas, uma equipa para o ajudar a escolher.</p>${a('/produtos/', 'Ver todos os produtos →')}</div><ul>${categoryLinks}</ul></div></li>` : `<li>${a(url, esc(name), active === url ? 'active' : '')}</li>`).join('')}
    </ul></nav>
    <div class="header-actions">${a('/produtos/#pesquisa', '<span class="search-symbol" aria-hidden="true">⌕</span><span class="sr-only">Pesquisar produtos</span>', 'search-link')}${enquiry('informacao', null, 'Pedir contacto', 'button button-small button-primary')}</div>
  </div></header>`;
}

function footer() {
  return `<footer class="site-footer"><div class="container footer-grid">
    <div class="footer-brand">${image('/assets/logo.avif', 'Luzion', 'footer-logo')}<p>${esc(business.strapline)}</p><p>Veículos, equipamentos e soluções de mobilidade com acompanhamento comercial em Braga.</p></div>
    <div><h2>Produtos</h2><ul>${categories.map(category => `<li>${a(categoryUrl(category), esc(category.name))}</li>`).join('')}</ul></div>
    <div><h2>Luzion</h2><ul><li>${a('/empresas/', 'Empresas')}</li><li>${a('/sobre-nos/', 'Sobre nós')}</li><li>${a('/assistencia/', 'Assistência')}</li><li>${a('/calculadora-poupanca/', 'Calculadora de poupança')}</li></ul></div>
    <div><h2>Contactos</h2><address>${esc(business.address)}</address><p>${esc(business.hours)}</p><p><a href="tel:${esc(business.phoneHref)}">${esc(business.phone)}</a><br><a href="mailto:${esc(business.email)}">${esc(business.email)}</a></p>${a('/contactos/', 'Visitar e contactar →')}<nav class="social-links" aria-label="Redes sociais no rodapé">${business.socialLinks.map(({ url, label }) => a(url, label)).join('')}</nav></div>
  </div><div class="container footer-bottom"><span>© <span data-year>${new Date().getFullYear()}</span> ${esc(business.name)}</span><div>${a('/politica-privacidade/', 'Privacidade')}${a('/politica-cookies/', 'Cookies')}${a('/termos-utilizacao/', 'Termos')}</div></div></footer>`;
}

function layout({ path, title, description, body, assetsVersion = '', noindex = false, imageUrl = '/assets/site/car1-1200.png', structured = [], bodyClass = '' }) {
  const fullTitle = title.endsWith(' | Luzion') ? title : `${title} | Luzion`;
  const supportChat = path === '/' && config.supportChatEndpoint ? renderSupportChat(config.supportChatEndpoint, esc) : '';
  const supportChatStyle = supportChat ? '<link rel="stylesheet" href="/assets/site/support-chat.css?v=3">' : '';
  return `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(fullTitle)}</title><meta name="description" content="${esc(description)}"><meta name="robots" content="${noindex ? 'noindex,follow' : 'index,follow'}"><link rel="canonical" href="${esc(canonical(path))}"><meta property="og:type" content="website"><meta property="og:locale" content="pt_PT"><meta property="og:site_name" content="Luzion"><meta property="og:title" content="${esc(fullTitle)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(canonical(path))}"><meta property="og:image" content="${esc(canonical(encodeURI(imageUrl)))}"><meta name="theme-color" content="#011834"><link rel="icon" href="${faviconPath}" type="image/png" sizes="144x144"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet"><link rel="stylesheet" href="/assets/site/site.css${esc(assetsVersion)}">${supportChatStyle}${structured.map(item => `<script type="application/ld+json">${json(item)}</script>`).join('')}</head><body class="${esc(bodyClass)}">${header(path)}<main id="main">${body}</main>${footer()}${supportChat}<script type="module" src="/assets/site/site.js${esc(assetsVersion)}"></script></body></html>`;
}

function categoryCard(category, index, subcategory = null, featured = false) {
  const entry = subcategory || category;
  const url = `${categoryUrl(category)}${subcategory ? `${subcategory.slug}/` : ''}`;
  const visual = entry.image ? image(entry.image, entry.imageAlt) : index === null ? '' : `<span class="category-index" aria-hidden="true">0${index + 1}</span>`;
  const eyebrow = index === null ? '' : `<span class="eyebrow">0${index + 1} / ${esc(entry.eyebrow)}</span>`;
  const microcar = featured ? publishedProducts.find(product => product.categoryId === category.id && product.subcategory === subcategory?.slug) : null;
  return `<article class="category-card category-${esc(category.id)}${subcategory?.slug === 'scooters-eletricas' ? ' category-card-scooter' : ''}${featured ? ' category-card-featured' : ''}${visual ? '' : ' category-card-text-only'}">${visual ? `<div class="category-visual">${visual}</div>` : ''}<div class="category-body">${eyebrow}<h3>${a(url, esc(entry.name))}</h3>${entry.description ? `<p>${esc(entry.description)}</p>` : ''}${a(microcar ? productUrl(microcar) : url, featured && microcar ? 'Conhecer o microcarro <span aria-hidden="true">↗</span>' : 'Explorar categoria <span aria-hidden="true">↗</span>', 'text-link')}</div></article>`;
}

function categoryEntries() {
  const urban = getCategory('urban');
  const microcars = urban.subcategories.find(item => item.slug === 'microcarros');
  const scooter = urban.subcategories.find(item => item.slug === 'scooters-eletricas');
  return [[urban, microcars, true], [urban, scooter, false], ...categories.filter(category => category !== urban).map(category => [category, null, false])];
}

function categoryEntrances(entries = categoryEntries(), numbered = true) {
  return entries.map(([category,child,featured],index)=>categoryCard(category,numbered ? index : null,child,featured)).join('');
}

function productCard(product, comparisonEnabled = false) {
  const category = getCategory(product.categoryId);
  const subcategories = [product.subcategory, ...(product.additionalSubcategories || [])];
  const canCompare = comparisonEnabled && publishedProducts.some(candidate => candidate.id !== product.id && candidate.categoryId === category.id && subcategories.some(slug => [candidate.subcategory, ...(candidate.additionalSubcategories || [])].includes(slug)));
  const spec = Object.entries(product.specs).slice(0, 3).map(([key, value]) => `<li><span>${esc(specificationLabels[category.id]?.[key] || key)}</span><strong>${esc(value)}</strong></li>`).join('');
  return `<article class="product-card" data-slug="${esc(product.slug)}" data-category="${esc(category.id)}" data-search="${esc([product.name, product.brand, product.model, category.name, ...subcategories.map(slug => category.subcategories.find(item => item.slug === slug)?.name), ...Object.values(product.specs)].filter(Boolean).join(' ').toLocaleLowerCase('pt-PT'))}"><a class="product-image" href="${productUrl(product)}">${image(product.mainImage, product.images[0]?.alt || product.name)}</a><div class="product-card-body"><span class="eyebrow">${esc(category.name)}</span><h3>${a(productUrl(product), esc(product.name))}</h3><p>${esc(product.shortDescription)}</p>${spec ? `<dl class="card-specs">${Object.entries(product.specs).slice(0, 3).map(([key, value]) => `<div><dt>${esc(specificationLabels[category.id]?.[key] || key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>` : ''}<div class="product-card-bottom"><strong class="price">${product.price?.amount != null ? `${product.price.mode === 'from' ? 'Desde ' : ''}${money(product.price.amount)}` : 'Sob consulta'}</strong>${a(productUrl(product), 'Ver produto', 'text-link')}</div>${canCompare ? `<label class="compare-check"><input type="checkbox" value="${esc(product.slug)}" data-compare> Comparar produto</label>` : ''}</div></article>`;
}

function storeBlock() {
  const mapUrl = `https://maps.google.com/maps?q=${mapCoordinates}&t=&z=18&ie=UTF8&iwloc=&output=embed`;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${mapCoordinates}`;
  return `<section class="store-section" id="loja"><div class="container store-grid"><div class="store-copy"><span class="eyebrow">Loja física · Braga</span><h2>Venha falar connosco.</h2><p>Conte-nos o que procura. Ajudamos a encontrar o produto adequado e a confirmar as condições comerciais.</p><address>${esc(business.address)}</address><p>${esc(business.hours)}</p><div class="store-links"><a href="tel:${esc(business.phoneHref)}">${esc(business.phone)}</a><a href="mailto:${esc(business.email)}">${esc(business.email)}</a></div><div class="actions">${enquiry('informacao', null, 'Marcar contacto')}${a(directions, 'Obter direções no Google Maps ↗', 'button button-outline')}</div></div><div class="map-frame"><button type="button" class="embed-consent" data-load-embed aria-label="Carregar mapa do Google Maps">Carregar mapa do Google Maps<span>O mapa é fornecido pela Google e pode definir cookies.</span></button><iframe title="Mapa da loja Luzion, ${esc(business.streetAddress)}, Braga" data-src="${esc(mapUrl)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen hidden></iframe></div></div></section>`;
}

function home() {
  const entries = categoryEntries();
  const equipmentCategories = new Set(['garden', 'machinery']);
  const mobility = entries.filter(([category]) => category.id === 'urban');
  const equipment = entries.filter(([category]) => equipmentCategories.has(category.id));
  const other = entries.filter(([category]) => category.id !== 'urban' && !equipmentCategories.has(category.id));
  const featured = mobility.length ? publishedProducts.filter(product => product.categoryId === 'urban' && product.featured) : [];
  const heroProduct = publishedProducts.find(product => product.categoryId === 'urban' && product.subcategory === 'microcarros');
  const heroSocial = business.socialLinks.map(({ url, label }) => a(url, label)).join('');
  const exploreMobility = mobility.length ? a('#categorias', 'Explorar mobilidade urbana', 'button button-primary') : '';
  const body = `<section class="home-hero" id="home"><img class="home-hero-image" src="/assets/site/hero-1920.jpg" alt="Microcarro elétrico Luzion numa rua da cidade" width="1920" height="1405" fetchpriority="high" decoding="async"><div class="container home-hero-content"><h1 class="sr-only">Microcarros e scooters elétricas Luzion</h1><div class="home-hero-actions">${heroProduct ? `<div class="ev-stats-wrapper"><div class="ev-stats"><div class="ev-price"><span class="price-label">${heroProduct.price?.mode === 'from' ? 'desde' : 'preço'}</span><span class="price-value">${heroProduct.price?.amount != null ? money(heroProduct.price.amount).replace(/\s(?=€)/, '') : 'Sob consulta'}</span></div><div class="ev-icon" aria-hidden="true">⚡</div><div class="stat-group"><div class="stat"><span class="value">${esc(heroProduct.specs.range)}</span><span class="label">autonomia conforme a versão</span></div><div class="stat"><span class="value">${esc(heroProduct.specs.maxSpeed)}</span><span class="label">velocidade máxima</span></div><div class="stat highlight"><span class="value">0%</span><span class="label">emissões</span></div></div></div></div>` : ''}${exploreMobility}<nav class="social-links hero-social" aria-label="Redes sociais da Luzion">${heroSocial}</nav></div></div></section>
  ${mobility.length ? `<section class="section categories-home home-mobility" id="categorias" aria-labelledby="home-mobility-title">
    <div class="container">
      <div class="section-heading"><h2 id="home-mobility-title">Mobilidade urbana</h2><p>Microcarros e scooters elétricas para as suas deslocações do dia a dia.</p></div>
      <div class="category-grid">${categoryEntrances(mobility, false)}</div>
    </div>
  </section>` : ''}
  ${featured.length ? `<section class="section featured-section home-featured" aria-labelledby="home-featured-title">
    <div class="container">
      <div class="section-heading split-heading"><h2 id="home-featured-title">Veículos em destaque</h2>${a('/produtos/', 'Ver catálogo completo ↗', 'text-link')}</div>
      <div class="products-grid">${featured.map(product => productCard(product)).join('')}</div>
    </div>
  </section>` : ''}
  ${equipment.length ? `<section class="section home-secondary home-equipment" id="equipamentos" aria-labelledby="home-equipment-title">
    <div class="container">
      <div class="section-heading"><h2 id="home-equipment-title">Equipamentos para empresas e particulares</h2><p>Corta-relvas telecomandados para a manutenção de espaços verdes e maquinaria para obras, incluindo retroescavadoras.</p></div>
      <div class="category-grid">${categoryEntrances(equipment, false)}</div>
      <div class="actions">${enquiry('proposta', null, 'Pedir proposta', 'button button-outline')}</div>
    </div>
  </section>` : ''}
  ${other.length ? `<section class="section home-secondary" aria-labelledby="home-other-title">
    <div class="container">
      <div class="section-heading"><h2 id="home-other-title">Outras soluções</h2></div>
      <div class="category-grid">${categoryEntrances(other, false)}</div>
    </div>
  </section>` : ''}
  <section class="section why-section"><div class="container why-grid"><div class="section-heading"><span class="eyebrow">Porquê a Luzion</span><h2>Proximidade e aconselhamento.</h2></div><div class="why-points"><article><b>01</b><div><h3>Atendimento personalizado</h3><p>Uma conversa para perceber o contexto de utilização antes de recomendar um produto.</p></div></article><article><b>02</b><div><h3>Loja física em Braga</h3><p>Um ponto de contacto onde pode conhecer a equipa e pedir informações.</p></div></article><article><b>03</b><div><h3>Escolha informada</h3><p>Características técnicas e condições comerciais confirmadas antes da decisão.</p></div></article></div></div></section>
  <section class="section story-strip"><div class="container story-grid"><span class="eyebrow">Sobre nós</span><div><h2>Tecnologia útil, para pessoas e profissionais.</h2><p>Na Luzion reunimos soluções de mobilidade e equipamentos orientados para necessidades reais. Trabalhamos com clientes particulares e organizações que valorizam uma escolha acompanhada.</p>${a('/sobre-nos/', 'Conhecer a Luzion ↗', 'text-link')}</div></div></section>${storeBlock()}`;
  return layout({ path: '/', assetsVersion: '?v=home-mobility', title: 'Mobilidade, Tecnologia e Soluções', description: heroProduct ? `Microcarro elétrico Luzion em Braga com autonomia de ${heroProduct.specs.range.toLowerCase()} conforme a versão e velocidade máxima de ${heroProduct.specs.maxSpeed}. Conheça também as scooters elétricas da Luzion.` : 'Veículos, equipamentos profissionais e soluções de mobilidade. Conheça o catálogo Luzion e fale com a equipa em Braga.', body, structured: [organizationData()] });
}

function organizationData() {
  const [latitude, longitude] = business.mapCoordinates.split(',').map(Number);
  return {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: business.name,
    alternateName: business.brand,
    url: business.domain,
    logo: canonical(faviconPath),
    hasMap: storeMapUrl,
    telephone: business.phoneHref,
    email: business.email,
    address: {
      '@type': 'PostalAddress',
      streetAddress: business.streetAddress,
      postalCode: business.postalCode,
      addressLocality: business.locality,
      addressCountry: 'PT'
    },
    geo: { '@type': 'GeoCoordinates', latitude, longitude },
    openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', ...business.openingHours }]
  };
}

function cataloguePage() {
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Produtos' }];
  const body = `<section class="page-hero compact-hero"><div class="container">${breadcrumbs(crumbs)}<span class="eyebrow">Catálogo Luzion</span><h1>Produtos para diferentes desafios.</h1><p>Explore as áreas Luzion ou procure um produto. Consulte os produtos disponíveis no catálogo e peça à equipa a configuração, o preço e a disponibilidade dos modelos sob consulta.</p></div></section><section class="section" id="pesquisa"><div class="container"><div class="catalogue-tools"><label for="catalogue-search">Pesquisar no catálogo</label><input id="catalogue-search" type="search" placeholder="Produto, modelo ou categoria" autocomplete="off"><label for="catalogue-category">Categoria</label><select id="catalogue-category"><option value="">Todas as categorias</option>${categories.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div><p class="result-count" id="result-count" aria-live="polite"></p><div class="products-grid" id="product-results">${publishedProducts.map(product => productCard(product, true)).join('')}</div><div class="empty-state" id="catalogue-empty" hidden><h2>Não encontrámos produtos para esta pesquisa.</h2><p>Experimente outro termo ou peça ajuda à nossa equipa.</p>${enquiry('informacao')}</div><div class="compare-panel" id="compare-panel" hidden aria-live="polite"></div></div></section><section class="section catalogue-categories"><div class="container"><div class="section-heading"><span class="eyebrow">Explorar por área</span><h2>Encontre a solução certa.</h2></div><div class="category-grid">${categoryEntrances()}</div></div></section>`;
  return layout({ path: '/produtos/', title: 'Produtos', description: 'Explore o catálogo Luzion: mobilidade urbana, jardinagem, maquinaria e mobilidade assistida.', body, structured: [breadcrumbData(crumbs)] });
}

function categoryPage(category, subcategory = null) {
  const products = publishedProducts.filter(p => p.categoryId === category.id && (!subcategory || p.subcategory === subcategory.slug || p.additionalSubcategories?.includes(subcategory.slug)));
  const heroImage = subcategory?.image || category.image;
  const heroImageAlt = subcategory?.imageAlt || category.imageAlt;
  const path = `${categoryUrl(category)}${subcategory ? `${subcategory.slug}/` : ''}`;
  const name = subcategory?.name || category.name;
  const introduction = subcategory?.introduction || subcategory?.description || category.introduction;
  const unavailableCopy = category.id === 'machinery' && (!subcategory || subcategory.slug === 'escavadoras')
    ? 'As imagens mostram equipamentos da gama. Estamos a confirmar os modelos e as fichas técnicas antes de publicar produtos individuais.'
    : 'Estamos a confirmar modelos, fotografias e especificações antes da publicação. Peça-nos informações sobre a sua necessidade.';
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Produtos', url: '/produtos/' }, ...(subcategory ? [{ name: category.name, url: categoryUrl(category) }] : []), { name }];
  const categoryGallery = !subcategory && category.gallery?.length ? `<section class="section category-photo-section"><div class="container"><div class="section-heading"><span class="eyebrow">Galeria</span><h2>Conheça a gama.</h2><p>Imagens de apresentação dos equipamentos da gama. Confirme o modelo e a configuração disponíveis com a equipa.</p></div><div class="category-photo-grid">${category.gallery.map(item => image(item.src, item.alt)).join('')}</div></div></section>` : '';
  const body = `<section class="page-hero category-hero category-${esc(category.id)}"><div class="container category-hero-grid"><div>${breadcrumbs(crumbs)}<span class="eyebrow">${esc(category.eyebrow)}</span><h1>${esc(name)}</h1><p>${esc(introduction)}</p><div class="actions">${a('#catalogo', 'Ver produtos', 'button button-primary')}${enquiry('informacao', null, 'Falar com a equipa', 'button button-outline', category)}</div></div>${heroImage ? `<div class="category-hero-media${subcategory?.image ? ' category-photo' : ''}${heroImage.includes('/manufacturer/') ? ' manufacturer-photo' : ''}">${image(heroImage, heroImageAlt)}${subcategory?.imageNote || category.imageNote ? `<small class="media-note">${esc(subcategory?.imageNote || category.imageNote)}</small>` : ''}</div>` : `<div class="category-hero-mark" aria-hidden="true">${esc(category.name.split(' ').map(word => word[0]).join(''))}</div>`}</div></section>
  ${categoryGallery}<section class="section" id="catalogo"><div class="container"><div class="section-heading"><span class="eyebrow">${esc(name)}</span><h2>Produtos da categoria.</h2></div>${products.length ? `<div class="category-tools"><label for="category-search">Pesquisar nesta categoria</label><input id="category-search" type="search" placeholder="Nome ou modelo" data-category="${esc(category.id)}"${subcategory ? ` data-subcategory="${esc(subcategory.slug)}"` : ''}></div><p class="result-count" id="result-count" aria-live="polite"></p><div class="products-grid" id="product-results">${products.map(product => productCard(product, true)).join('')}</div><div class="empty-state" id="catalogue-empty" hidden><p>Não existem resultados para esta pesquisa.</p></div><div class="compare-panel" id="compare-panel" hidden aria-live="polite"></div>` : `<div class="availability-note"><h3>Catálogo em preparação</h3><p>${esc(unavailableCopy)}</p>${enquiry('informacao', null, 'Pedir informações', 'button button-primary', category)}</div>`}</div></section>
  ${category.id === 'urban' && !subcategory ? `<section class="section coming-next"><div class="container story-grid"><span class="eyebrow">Novo modelo</span><div><h2>Conheça o microcarro de três rodas.</h2><p>Explore a nova opção Luzion e peça à equipa os dados técnicos, o preço e a disponibilidade.</p>${a('/produtos/luzion-tres-rodas/', 'Ver modelo de três rodas', 'text-link')}</div></div></section>` : ''}
  ${!subcategory ? `<section class="section subcategory-section"><div class="container"><div class="section-heading"><span class="eyebrow">Linhas de produto</span><h2>Explore por tipo.</h2></div><div class="subcategory-links">${category.subcategories.map(s => a(`${categoryUrl(category)}${s.slug}/`, `${esc(s.name)} <span aria-hidden="true">↗</span>`)).join('')}</div></div></section>` : ''}
  ${category.resources?.length && !subcategory ? `<section class="section resources-section"><div class="container"><div class="section-heading"><span class="eyebrow">Documentação</span><h2>Manuais e fichas por modelo.</h2><p>Consulte apenas os documentos correspondentes à versão do seu equipamento.</p></div><ul class="resource-list">${category.resources.map(doc => `<li>${a(encodeURI(doc.url), esc(doc.label))}<small>${esc(doc.note)}</small></li>`).join('')}</ul></div></section>` : ''}
  <section class="section applications-section"><div class="container"><div class="section-heading"><span class="eyebrow">Aplicações</span><h2>Onde estas soluções podem ajudar.</h2></div><ul class="applications-list">${category.applications.map(item => `<li>${esc(item)}</li>`).join('')}</ul></div></section><section class="section faq-section"><div class="container faq-grid"><div><span class="eyebrow">Perguntas frequentes</span><h2>Antes de escolher.</h2></div><div>${category.faqs.map(([q, answer]) => `<details><summary>${esc(q)}</summary><p>${esc(answer)}</p></details>`).join('')}</div></div></section><section class="section category-cta"><div class="container"><h2>Tem um projeto ou uma necessidade específica?</h2><p>Explique-nos a aplicação e ajudamos a encontrar uma solução.</p>${enquiry('informacao', null, 'Contactar a Luzion')}</div></section>`;
  return layout({ path, title: name, description: `${name} na Luzion. Consulte produtos e peça aconselhamento comercial em Braga.`, body, imageUrl: heroImage || '/assets/logo.avif', noindex: products.length === 0, structured: [breadcrumbData(crumbs)] });
}

function productGallery(product) {
  const images = vehicleGalleryImages(product);
  const configurator = renderVehicleConfigurator(product, esc);
  return `<div class="product-gallery${configurator ? ' product-gallery--configurable' : ''}" data-product-gallery><button class="gallery-main" type="button" aria-label="Ampliar imagem de ${esc(product.name)}" data-zoom>${image(images[0].src, images[0].alt, '', true, images[0])}<span class="gallery-zoom-hint" aria-hidden="true">Ampliar imagem ↗</span></button>${images.length > 1 ? `<div class="gallery-toolbar"><span class="gallery-position" data-gallery-position aria-live="polite">1 de ${images.length} fotografias</span><div class="gallery-controls"><button type="button" data-gallery-previous aria-label="Fotografia anterior">←</button><button type="button" data-gallery-next aria-label="Fotografia seguinte">→</button></div></div><div class="gallery-thumbs" role="group" aria-label="Fotografias de ${esc(product.name)}">${images.map((item, i) => `<button type="button" data-gallery-index="${i}" aria-label="${esc(item.angle || `Ver fotografia ${i + 1} de ${images.length}`)}" aria-pressed="${i === 0}">${image(item.src, item.alt, '', false, item)}</button>`).join('')}</div>` : ''}${configurator || (product.mediaNote ? `<p class="product-media-note">${esc(product.mediaNote)}</p>` : '')}</div>`;
}

function renderManufacturerSheet(product, sheet) {
  return `<section class="manufacturer-sheet" id="ficha-tecnica" aria-labelledby="manufacturer-sheet-title">
    <h2 id="manufacturer-sheet-title">Ficha técnica do fabricante</h2>
    <p class="manufacturer-sheet-model">${esc(sheet.reference)}</p>
    <table aria-labelledby="manufacturer-sheet-title" aria-describedby="manufacturer-sheet-note">
      <colgroup><col class="manufacturer-sheet-label"><col></colgroup>
      ${sheet.groups.map(([group, entries]) => `<tbody><tr class="manufacturer-sheet-group"><th colspan="2" scope="rowgroup">${esc(group)}</th></tr>${entries.map(([, label, value]) => `<tr><th scope="row">${esc(label)}</th><td>${esc(value)}</td></tr>`).join('')}</tbody>`).join('')}
      <tbody><tr><th scope="row">Equipamento</th><td>${esc(xiangyuanEquipment)}</td></tr></tbody>
    </table>
    <p id="manufacturer-sheet-note" class="small-note">Os valores e equipamentos indicados podem variar conforme a versão. Confirme com a Luzion a configuração disponível.</p>
  </section>`;
}

function productPage(product) {
  const category = getCategory(product.categoryId);
  const path = productUrl(product);
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Produtos', url: '/produtos/' }, { name: category.name, url: categoryUrl(category) }, { name: product.name }];
  const price = product.price?.amount != null ? `${product.price.mode === 'from' ? 'Desde ' : ''}${money(product.price.amount)}` : 'Sob consulta';
  const cta = product.enquiryLabel || (category.id === 'urban' ? 'Agendar test drive' : category.id === 'garden' ? 'Pedir demonstração' : category.id === 'assisted' ? 'Pedir aconselhamento' : 'Solicitar orçamento');
  const type = product.enquiryType || (category.id === 'urban' ? 'test-drive' : category.id === 'garden' ? 'demonstracao' : category.id === 'assisted' ? 'aconselhamento' : 'orcamento');
  const specs = [...(product.manufacturer ? [['manufacturer', product.manufacturer]] : []), ...Object.entries(product.specs).filter(([, value]) => value != null && value !== '')];
  const manufacturerSheet = xiangyuanSpecSheet(product);
  const manufacturerKeys = new Set(manufacturerSheet?.groups.flatMap(([, entries]) => entries.map(([key]) => key)));
  const detailSpecs = specs.filter(([key, value]) => !manufacturerKeys.has(key) || !/\((?:catálogo do )?fabricante\)$/iu.test(value));
  const specRow = ([key,value]) => `<div><dt>${esc(product.specLabels?.[key] || specificationLabels[category.id]?.[key] || key)}</dt><dd>${esc(value)}</dd></div>`;
  const specDisplay = entries => `<dl class="spec-table">${entries.map(specRow).join('')}</dl>`;
  const specTables = specDisplay(detailSpecs);
  const body = `<section class="product-intro"><div class="container">${breadcrumbs(crumbs)}<div class="product-hero-grid${manufacturerSheet ? ' product-hero-grid--with-sheet' : ''}">${productGallery(product)}<div class="product-summary"><span class="eyebrow">${esc(category.name)}</span><h1>${esc(product.name)}</h1><p class="product-lead">${esc(product.shortDescription)}</p><p class="detail-price"><span class="detail-price-label">${product.price?.amount != null ? 'Preço anunciado' : 'Preço'}</span>${price}</p>${product.commercialNote ? `<p class="price-note">${esc(product.commercialNote)}</p>` : ''}${product.price?.vatIncluded == null && product.price?.amount != null && !product.commercialNote ? '<p class="price-note">Preço anunciado. IVA e condições finais a confirmar com a equipa.</p>' : ''}
    ${!manufacturerSheet && specs.length ? `<dl class="summary-specs">${specs.slice(0, 4).map(specRow).join('')}</dl>` : ''}
    ${!manufacturerSheet && product.keyFeatures.length ? `<ul class="product-feature-list">${product.keyFeatures.slice(0, 4).map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
    <div class="actions">${enquiry(type, product, cta)}${type !== 'produto' ? enquiry('produto', product, 'Pedir informações', 'button button-outline') : ''}</div>
    ${manufacturerSheet ? renderManufacturerSheet(product, manufacturerSheet) : `<a class="text-link product-spec-link" href="#ficha-tecnica">Consultar ficha técnica ↓</a><p class="summary-help">Disponibilidade, configuração e condições comerciais confirmadas mediante contacto.</p>`}</div></div></div></section>
  <section class="section detail-body"><div class="container detail-grid"><div><span class="eyebrow">O produto</span><h2>Conheça o ${esc(product.name)}.</h2><p>${esc(product.description)}</p>${product.keyFeatures.length ? `<h3>Características</h3><ul class="check-list">${product.keyFeatures.map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}${product.applications.length ? `<h3>Aplicações</h3><ul class="check-list">${product.applications.map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}</div>${!manufacturerSheet || detailSpecs.length ? `<div class="detail-aside"${manufacturerSheet ? '' : ' id="ficha-tecnica"'}><span class="eyebrow">Especificações do modelo</span><h3>${manufacturerSheet ? 'Informação complementar' : 'Ficha técnica'}</h3>${detailSpecs.length ? specTables : '<p>Peça a ficha técnica para confirmar as especificações.</p>'}${manufacturerSheet ? '' : `<p class="small-note">Os dados apresentados podem variar conforme a versão. Confirme a configuração antes da compra.</p>${product.sourceUrl ? `<p class="small-note">Fonte das opções técnicas: ${a(product.sourceUrl, 'Catálogo do fabricante ↗')}</p>` : ''}`}</div>` : ''}</div></section>
  ${product.variants?.length ? `<section class="section variant-section"><div class="container"><div class="section-heading"><span class="eyebrow">Versões</span><h2>Compare as configurações documentadas.</h2></div><div class="variant-grid">${product.variants.map(variant => `<article><h3>${esc(variant.name)}</h3><dl class="spec-table">${Object.entries(variant.specs).map(([key, value]) => `<div><dt>${esc(specificationLabels[category.id]?.[key] || key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></article>`).join('')}</div></div></section>` : ''}
  ${product.videoUrl ? `<section class="section video-section"><div class="container"><div class="section-heading"><span class="eyebrow">Vídeo</span><h2>Veja o produto em detalhe.</h2></div><div class="video-wrap"><button type="button" class="embed-consent" data-load-embed>Carregar vídeo<span>O vídeo é fornecido pelo YouTube e pode definir cookies.</span></button><iframe data-src="${esc(product.videoUrl.replace('youtube.com/embed/', 'youtube-nocookie.com/embed/'))}" title="Vídeo de ${esc(product.name)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen hidden></iframe></div></div></section>` : ''}
  ${product.documentation.length ? `<section class="section"><div class="container"><h2>Documentação</h2>${product.documentationNote ? `<p class="documentation-note">${esc(product.documentationNote)}</p>` : ''}<ul>${product.documentation.map(doc => `<li>${a(encodeURI(doc.url), esc(doc.label))}</li>`).join('')}</ul></div></section>` : ''}
  ${product.warranty || product.safety ? `<section class="section"><div class="container"><h2>Garantia e segurança</h2>${product.warranty ? `<p>${esc(product.warranty)}</p>` : ''}${product.safety ? `<p>${esc(product.safety)}</p>` : ''}</div></section>` : ''}
  ${publishedProducts.some(p => p.categoryId === category.id && p.id !== product.id) ? `<section class="section"><div class="container"><h2>Produtos relacionados</h2><div class="products-grid">${publishedProducts.filter(p => p.categoryId === category.id && p.id !== product.id).slice(0, 3).map(productCard).join('')}</div></div></section>` : ''}
  <section class="section faq-section"><div class="container faq-grid"><div><span class="eyebrow">Perguntas frequentes</span><h2>Antes de decidir.</h2></div><div>${category.faqs.map(([q, answer]) => `<details><summary>${esc(q)}</summary><p>${esc(answer)}</p></details>`).join('')}<details><summary>Como funcionam a garantia e a assistência?</summary><p>As condições aplicáveis dependem do produto e da versão. Peça a documentação à equipa antes da compra.</p></details></div></div></section><section class="section category-cta"><div class="container"><h2>Quer saber mais sobre este produto?</h2><p>Fale connosco para confirmar disponibilidade, preço final e adequação à sua utilização.</p>${enquiry(type, product, cta)}</div></section><dialog class="image-dialog" id="image-dialog" aria-label="Imagem ampliada do produto"><button type="button" class="dialog-close" aria-label="Fechar imagem">Fechar ×</button>${image(product.images[0].src, product.images[0].alt)}</dialog>`;
  const productSchema = { '@context': 'https://schema.org', '@type': 'Product', name: product.name, description: product.shortDescription, image: product.images.map(item => canonical(encodeURI(item.src))), ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}), ...(product.manufacturer ? { manufacturer: { '@type': 'Organization', name: product.manufacturer } } : {}), sku: product.id, url: canonical(path) };
  return layout({ path, title: product.seoTitle, description: product.seoDescription, body, assetsVersion: manufacturerSheet ? '?v=acabamentos-luzion' : '', imageUrl: product.mainImage, structured: [breadcrumbData(crumbs), productSchema] });
}

function renderForm({ businessForm = false } = {}) {
  return `<form class="enquiry-form" id="enquiry-form" action="https://api.web3forms.com/submit" method="post" novalidate>
    <input type="hidden" name="access_key" value="${esc(config.web3formsAccessKey)}"><input type="hidden" name="subject" value="Novo pedido do website Luzion"><input type="hidden" name="from_name" value="Website Luzion"><input type="hidden" name="email_to" value="${esc(business.email)}"><input type="hidden" name="source_page" id="source-page"><input type="hidden" name="categoria" id="form-category"><input type="hidden" name="product_id" id="form-product-id"><input type="checkbox" name="botcheck" class="honeypot" tabindex="-1" autocomplete="off" aria-hidden="true">
    <div class="form-row"><div class="form-field"><label for="form-name">Nome <span aria-hidden="true">*</span></label><input id="form-name" aria-describedby="error-name" name="nome" autocomplete="name" required><span class="field-error" id="error-name"></span></div><div class="form-field"><label for="form-email">Email <span aria-hidden="true">*</span></label><input id="form-email" aria-describedby="error-email" type="email" name="email" autocomplete="email" required><span class="field-error" id="error-email"></span></div></div>
    <div class="form-row"><div class="form-field"><label for="form-phone">Telefone</label><input id="form-phone" aria-describedby="error-phone" type="tel" name="telefone" autocomplete="tel" inputmode="tel"><span class="field-error" id="error-phone"></span></div><div class="form-field"><label for="form-type">Tipo de pedido <span aria-hidden="true">*</span></label><select id="form-type" aria-describedby="error-type" name="tipo_pedido" required><option value="">Selecione</option><option value="informacao">Informações gerais</option><option value="produto">Informações sobre produto</option><option value="test-drive">Agendar test drive</option><option value="demonstracao">Pedir demonstração</option><option value="proposta"${businessForm ? ' selected' : ''}>Proposta comercial</option><option value="orcamento">Pedir orçamento</option><option value="entrega">Estimativa de entrega</option><option value="assistencia">Assistência técnica</option><option value="aconselhamento">Pedir aconselhamento</option></select><span class="field-error" id="error-type"></span></div></div>
    <div class="form-row"><div class="form-field"><label for="form-category-select">Área de interesse</label><select id="form-category-select"><option value="">Ainda não sei</option>${categories.map(category => `<option value="${esc(category.id)}">${esc(category.name)}</option>`).join('')}</select></div><div class="form-field"><label for="form-product">Produto de interesse</label><select id="form-product" name="produto"><option value="">Ainda não sei</option>${publishedProducts.map(product => `<option value="${esc(product.slug)}" data-category="${esc(product.categoryId)}">${esc(product.name)}</option>`).join('')}</select></div></div>
    <div class="form-field"><label for="form-company">Empresa ou instituição <span class="optional">(opcional)</span></label><input id="form-company" name="empresa" autocomplete="organization"></div>
    <div class="form-row b2b-fields"${businessForm ? '' : ' hidden'}><div class="form-field"><label for="form-quantity">Quantidade prevista <span class="optional">(opcional)</span></label><input id="form-quantity" name="quantidade" type="number" min="1" inputmode="numeric"></div><div class="form-field"><label for="form-location">Localidade ou código postal <span class="optional">(opcional)</span></label><input id="form-location" name="localidade" autocomplete="postal-code"></div></div>
    <div class="form-field b2b-fields"${businessForm ? '' : ' hidden'}><label for="form-application">Aplicação prevista <span class="optional">(opcional)</span></label><input id="form-application" name="aplicacao" placeholder="Ex.: manutenção de terrenos municipais"></div>
    <div class="form-row date-fields" hidden><div class="form-field"><label for="form-date">Data preferida</label><input id="form-date" name="data_preferida" type="date"></div><div class="form-field"><label for="form-time">Horário preferido</label><select id="form-time" name="horario_preferido"><option value="">Sem preferência</option><option value="08:00">08:00</option><option value="09:00">09:00</option><option value="10:00">10:00</option><option value="11:00">11:00</option><option value="14:00">14:00</option><option value="15:00">15:00</option><option value="16:00">16:00</option><option value="17:00">17:00</option></select></div></div>
    <div class="delivery-fields" hidden><h3>Estimativa indicativa de entrega do microcarro</h3><p>O cálculo anterior do site usa distâncias médias por região e 1 € por quilómetro fora da área local. Não representa um orçamento de transporte nem se aplica a maquinaria ou outros produtos.</p><div class="form-row"><div class="form-field"><label for="delivery-postcode">Código postal de destino</label><input id="delivery-postcode" name="codigo_postal_entrega" inputmode="numeric" placeholder="0000-000" pattern="[0-9]{4}-[0-9]{3}"></div><button type="button" class="button button-outline" id="estimate-delivery">Calcular estimativa</button></div><output id="delivery-output" aria-live="polite"></output></div>
    <div class="form-field"><label for="form-message">Mensagem <span aria-hidden="true">*</span></label><textarea id="form-message" aria-describedby="error-message" name="mensagem" rows="5" required placeholder="Conte-nos o que procura e como pretende utilizar o produto. Não inclua dados de saúde."></textarea><span class="field-error" id="error-message"></span></div>
    <label class="consent-row"><input type="checkbox" id="form-privacy" aria-describedby="error-privacy" name="privacidade_confirmada" value="sim" required><span>Li a <a href="/politica-privacidade/">Política de Privacidade</a> e compreendo que os meus dados serão usados para responder a este pedido. <span aria-hidden="true">*</span></span></label><span class="field-error" id="error-privacy"></span>
    <label class="consent-row"><input type="checkbox" id="form-marketing" name="marketing" value="sim"><span>Quero receber novidades e comunicações comerciais da Luzion. <span class="optional">(opcional)</span></span></label>
    <p class="form-status" id="form-status" role="status" aria-live="polite"></p><button class="button button-primary submit-button" type="submit">Enviar pedido</button>
  </form>`;
}

function companiesPage() {
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Empresas' }];
  const sectors = [
    ['Jardinagem e agricultura', 'Equipamentos de manutenção e gestão de vegetação para aplicações profissionais.'],
    ['Autarquias', 'Soluções de mobilidade e manutenção para serviços locais.'],
    ['Construção', 'Maquinaria compacta para projetos e equipas de obra.'],
    ['Aluguer de equipamentos', 'Apoio na escolha de máquinas para diferentes utilizações.'],
    ['Instituições', 'Soluções de mobilidade pessoal de acordo com características documentadas.'],
    ['Transporte interno', 'Opções de mobilidade compacta para necessidades operacionais.']
  ];
  const body = `<section class="page-hero"><div class="container">${breadcrumbs(crumbs)}<span class="eyebrow">Luzion para empresas</span><h1>Soluções para quem faz acontecer.</h1><p>Equipamentos e mobilidade para organizações. Partilhe a sua aplicação, quantidade e local de utilização para receber uma proposta ajustada.</p>${a('#pedido', 'Solicitar proposta comercial', 'button button-primary')}</div></section><section class="section"><div class="container"><div class="section-heading"><span class="eyebrow">Setores</span><h2>Trabalhamos com diferentes necessidades.</h2></div><div class="sector-grid">${sectors.map(([title, description], i) => `<article><span>0${i + 1}</span><h3>${esc(title)}</h3><p>${esc(description)}</p></article>`).join('')}</div></div></section><section class="section proposal-section" id="pedido"><div class="container proposal-grid"><div><span class="eyebrow">Contacto comercial</span><h2>Fale-nos do seu projeto.</h2><p>Forneça apenas a informação útil para prepararmos a resposta. Os campos sobre quantidade e aplicação são opcionais.</p><p>Para condições de entrega, assistência ou financiamento, a equipa confirmará as opções aplicáveis ao produto.</p></div>${renderForm({ businessForm: true })}</div></section>`;
  return layout({ path: '/empresas/', title: 'Soluções para empresas', description: 'Soluções Luzion para jardinagem, agricultura, autarquias, construção, instituições e transporte interno. Peça uma proposta comercial.', body, structured: [breadcrumbData(crumbs)] });
}

function aboutPage() {
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Sobre nós' }];
  const body = `<section class="page-hero"><div class="container">${breadcrumbs(crumbs)}<span class="eyebrow">A Luzion</span><h1>Mobilidade, tecnologia e soluções.</h1><p>Reunimos produtos para deslocações, independência e trabalho profissional, com atendimento próximo em Braga.</p></div></section><section class="section"><div class="container story-grid"><span class="eyebrow">O que fazemos</span><div><h2>Partimos da necessidade, não da categoria.</h2><p>Um percurso urbano, a manutenção de um terreno, uma obra ou uma necessidade de mobilidade pessoal pedem respostas diferentes. O nosso papel é ajudar a identificar os produtos e as características que importam em cada caso.</p><p>Apresentamos no catálogo apenas produtos com informação comercial suficiente para uma conversa útil. A equipa confirma versões, disponibilidade e condições antes de qualquer decisão.</p></div></div></section><section class="section categories-home"><div class="container"><div class="section-heading"><span class="eyebrow">O nosso âmbito</span><h2>Quatro áreas, uma marca.</h2></div><div class="category-grid">${categories.map((category, index) => categoryCard(category, index)).join('')}</div></div></section>${storeBlock()}`;
  return layout({ path: '/sobre-nos/', title: 'Sobre nós', description: 'Conheça a Luzion: mobilidade urbana, jardinagem, maquinaria e mobilidade assistida com atendimento em Braga.', body, structured: [breadcrumbData(crumbs)] });
}

function assistancePage() {
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Assistência' }];
  const body = `<section class="page-hero"><div class="container">${breadcrumbs(crumbs)}<span class="eyebrow">Apoio ao cliente</span><h1>Estamos disponíveis para ajudar.</h1><p>Para questões técnicas, documentação, utilização ou acompanhamento comercial, envie-nos os dados do produto e uma descrição do pedido.</p>${enquiry('assistencia', null, 'Pedir assistência')}</div></section><section class="section"><div class="container support-grid"><article><span>01</span><h2>Identifique o produto</h2><p>Indique o modelo, número de série se disponível e data aproximada de aquisição.</p></article><article><span>02</span><h2>Descreva a situação</h2><p>Explique o que observou. Não envie dados de saúde ou outros dados sensíveis através do formulário geral.</p></article><article><span>03</span><h2>Aguarde a resposta</h2><p>A equipa analisará o pedido e indicará os passos adequados ao produto.</p></article></div></section><section class="section category-cta"><div class="container"><h2>Precisa de falar com a equipa?</h2><p>Contacte-nos por telefone ou envie um pedido de assistência.</p>${enquiry('assistencia', null, 'Enviar pedido')}</div></section>`;
  return layout({ path: '/assistencia/', title: 'Assistência', description: 'Contacte a Luzion para apoio técnico, documentação e acompanhamento comercial dos seus produtos.', body, structured: [breadcrumbData(crumbs)] });
}

function contactPage() {
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Contactos' }];
  const body = `<section class="page-hero compact-hero"><div class="container">${breadcrumbs(crumbs)}<span class="eyebrow">Contactos</span><h1>Vamos falar sobre o que precisa.</h1><p>Peça informações, agende um test drive ou envie uma questão à equipa Luzion.</p></div></section><section class="section contact-section"><div class="container contact-grid"><div><h2>Envie o seu pedido.</h2><p>Responderemos através dos contactos que indicar.</p>${renderForm()}</div><aside class="contact-aside"><h3>Contacto direto</h3><p><a href="tel:${esc(business.phoneHref)}">${esc(business.phone)}</a><br><a href="mailto:${esc(business.email)}">${esc(business.email)}</a></p><h3>Visite-nos</h3><address>${esc(business.address)}</address><p>${esc(business.hours)}</p></aside></div></section>${storeBlock()}`;
  return layout({ path: '/contactos/', assetsVersion: '?v=acabamentos-luzion', title: 'Contactos', description: 'Contacte a equipa Luzion para produtos, propostas, test drives e assistência. Loja em Ferreiros, Braga.', body, structured: [breadcrumbData(crumbs), organizationData()] });
}

function calculatorPage() {
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Mobilidade Urbana', url: '/mobilidade-urbana/' }, { name: 'Calculadora de poupança' }];
  const fields = [
    ['dailyDistance', 'Quilómetros por dia', 20, 1, 500, 1], ['daysPerMonth', 'Dias de utilização por mês', 22, 1, 31, 1],
    ['currentConsumption', 'Consumo atual (L/100 km)', 7, 0.1, 20, 0.1], ['fuelPrice', 'Preço do combustível (€/L)', 1.8, 0.01, 5, 0.01],
    ['electricityPrice', 'Preço da eletricidade (€/kWh)', 0.15, 0.01, 1, 0.01], ['electricConsumption', 'Consumo elétrico estimado (kWh/100 km)', 10, 0.1, 50, 0.1]
  ];
  const body = `<section class="page-hero compact-hero"><div class="container">${breadcrumbs(crumbs)}<span class="eyebrow">Mobilidade Urbana</span><h1>Calcule uma poupança estimada.</h1><p>Compare custos de energia com os valores que conhece. O resultado depende dos dados introduzidos e não representa uma poupança garantida.</p></div></section><section class="section"><div class="container calculator-layout"><form id="savings-calculator" class="calculator-form"><h2>Os seus dados</h2><div class="form-row">${fields.map(([id, label, value, min, max, step]) => `<div class="form-field"><label for="${id}">${label}</label><input id="${id}" type="number" required value="${value}" min="${min}" max="${max}" step="${step}" inputmode="decimal"></div>`).join('')}</div><p class="small-note">Valores iniciais ilustrativos. O consumo de 10 kWh/100 km é uma hipótese de cálculo, não uma especificação confirmada do veículo. Não inclui aquisição, manutenção, impostos ou carregamento público.</p><button class="button button-primary" type="submit">Calcular poupança</button><p id="calculator-error" class="field-error" role="alert"></p></form><aside class="calculator-results" id="calculator-results" aria-live="polite"><span class="eyebrow">Estimativa</span><h2>Os seus resultados</h2><dl><div><dt>Poupança mensal estimada</dt><dd id="moneySaved">—</dd></div><div><dt>Poupança anual estimada</dt><dd id="yearSavings">—</dd></div><div><dt>Custo atual por 100 km</dt><dd id="currentCost">—</dd></div><div><dt>Custo elétrico por 100 km</dt><dd id="luzionCost">—</dd></div></dl><p>Se o resultado for negativo, a utilização elétrica custa mais com os valores introduzidos.</p></aside></div></section><section class="section category-cta"><div class="container"><h2>Quer conhecer o microcarro Luzion?</h2><p>Peça informações sobre versões e condições comerciais.</p>${a('/produtos/luzion-microcarro-eletrico/', 'Ver microcarro', 'button button-outline')}</div></section><script type="module" src="/assets/site/calculator.js"></script>`;
  return layout({ path: '/calculadora-poupanca/', title: 'Calculadora de poupança', description: 'Compare os custos estimados de combustível e eletricidade para a sua utilização urbana. Cálculo indicativo Luzion.', body, structured: [breadcrumbData(crumbs)] });
}

async function legalPage(kind, path, title, description) {
  const source = await readFile(join(root, `data/legal/${kind}.html`), 'utf8');
  const inner = source.match(/<div[^>]*>([\s\S]*)<\/div>\s*<\/section>/)?.[1];
  if (!inner) throw new Error(`Could not extract legal content from ${kind}`);
  const cleaned = inner.replace(/<p[^>]*>\s*©\s*2025[\s\S]*?<\/p>/i, '').replace(/src="logo\.png"/g, 'src="/assets/logo.avif"');
  const crumbs = [{ name: 'Início', url: '/' }, { name: title }];
  const body = `<section class="page-hero compact-hero"><div class="container">${breadcrumbs(crumbs)}<span class="eyebrow">Informação legal</span><h1>${esc(title)}</h1></div></section><section class="section"><div class="container legal-copy">${cleaned}</div></section>`;
  return layout({ path, title, description, body, structured: [breadcrumbData(crumbs)] });
}

function notFoundPage() {
  return layout({ path: '/404.html', title: 'Página não encontrada', description: 'A página que procura não está disponível. Explore os produtos Luzion ou contacte-nos.', noindex: true, body: `<section class="page-hero not-found"><div class="container"><span class="eyebrow">404</span><h1>Esta página não foi encontrada.</h1><p>O endereço pode ter mudado. Continue a explorar o catálogo ou fale connosco.</p><div class="actions">${a('/produtos/', 'Explorar produtos', 'button button-primary')}${a('/contactos/', 'Contactar', 'button button-outline')}</div></div></section>` });
}

const pages = new Map([
  ['/', home()], ['/produtos/', cataloguePage()], ['/empresas/', companiesPage()],
  ['/sobre-nos/', aboutPage()], ['/assistencia/', assistancePage()], ['/contactos/', contactPage()],
  ['/calculadora-poupanca/', calculatorPage()], ['/404.html', notFoundPage()]
]);
for (const category of categories) {
  pages.set(categoryUrl(category), categoryPage(category));
  for (const subcategory of category.subcategories) pages.set(`${categoryUrl(category)}${subcategory.slug}/`, categoryPage(category, subcategory));
}
for (const product of publishedProducts) pages.set(productUrl(product), productPage(product));
pages.set('/politica-privacidade/', await legalPage('privacy', '/politica-privacidade/', 'Política de Privacidade', 'Informação sobre o tratamento de dados pessoais pela Luzion.'));
pages.set('/politica-cookies/', await legalPage('cookie-policy', '/politica-cookies/', 'Política de Cookies', 'Informação sobre cookies e serviços de terceiros no website Luzion.'));
pages.set('/termos-utilizacao/', await legalPage('terms', '/termos-utilizacao/', 'Termos de Utilização', 'Termos de utilização do website Luzion.'));

for (const [path, content] of pages) {
  const output = path === '/' ? 'index.html' : path.endsWith('.html') ? path.slice(1) : `${path.slice(1)}index.html`;
  await mkdir(dirname(join(root, output)), { recursive: true });
  await writeFile(join(root, output), content.replace(/[ \t]+(?=\r?\n)/g, ''), 'utf8');
}
const indexed = [...pages.keys()].filter(path => !path.endsWith('.html') && !pages.get(path).includes('content="noindex,follow"'));
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${indexed.map(path => `  <url><loc>${esc(canonical(path))}</loc></url>`).join('\n')}\n</urlset>\n`;
await writeFile(join(root, 'sitemap.xml'), sitemap, 'utf8');
await writeFile(join(root, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${business.domain}/sitemap.xml\n`, 'utf8');
console.log(`Built ${pages.size} static pages (${indexed.length} indexed).`);

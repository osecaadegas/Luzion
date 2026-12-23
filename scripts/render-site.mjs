import {siteLanguages} from '../assets/site/languages.mjs';
import {renderPartsCatalogue} from './render-parts-catalogue.mjs';
import {renderTransportLanding,transportPhotos} from './render-transport-landing.mjs';
import {renderSupportLanding,renderSupportRequestForm} from './render-support-landing.mjs';
import {mediaFrameAttributes} from './render-media-frame.mjs';
import {renderConstructionLanding,constructionPhotos} from './render-construction-landing.mjs';
import {renderAboutLanding} from './render-about-landing.mjs';
import {renderUrbanLanding} from './render-urban-landing.mjs';
import {bragaSection} from './braga.mjs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fallback from '../data/catalogue.mjs';
import { business as defaultBusiness, mainRoutes as defaultRoutes } from '../data/site.mjs';
import { passengerOffer, withLuzionVehicleSpecs, xiangyuanEquipment, xiangyuanSpecSheet } from '../data/xiangyuan-spec-sheets.mjs';
import { catalogueCard } from '../assets/site/product-card.mjs';
import {productMaskStyle} from '../assets/site/product-image-mask.mjs';
import {compareCatalogueProducts} from '../assets/site/catalogue-order.mjs';
import {productVideos} from '../assets/site/product-videos.mjs';
import { isSupplierPhoto } from '../assets/site/supplier-photos.mjs';
import { renderVehicleConfigurator, vehicleGalleryImages } from './render-vehicle-configurator.mjs';
import {productIdentity} from '../assets/site/product-identity.mjs';
import { renderSupportChat } from './render-support-chat.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const publicPartsSnapshot=JSON.parse(await readFile(join(root,'data/public-parts.json'),'utf8'));
const config = JSON.parse(await readFile(join(root, 'data/site-config.json'), 'utf8'));
export const legalHubPath = '/termos-utilizacao/';
export const cookiePolicyPath = `${legalHubPath}#cookies`;

export const searchOrigin = 'https://www.luzion.pt';
export const publicRobots = 'User-agent: *\nDisallow: /admin\nSitemap: ' + searchOrigin + '/sitemap.xml\n';

export function createRenderer({
  categories = fallback.categories, publishedProducts = fallback.publishedProducts, spareParts=publicPartsSnapshot, partsUnavailable=false,
  specificationLabels = fallback.specificationLabels, business = defaultBusiness,
  mainRoutes = defaultRoutes, content = {}, enquiryEndpoint = null, trafficEnabled = false, vendors = {}, dynamic = false, chatEnquiry = false,
  supportChatEndpoint = dynamic ? '/api/support-chat' : config.supportChatEndpoint
} = {}) {
const legacyMicrocar = publishedProducts.find(product => product.slug === 'luzion-microcarro-eletrico');
publishedProducts = publishedProducts.filter(product => product !== legacyMicrocar).map(withLuzionVehicleSpecs).map(passengerOffer);
const getCategory = id => categories.find(category => category.id === id || category.slug === id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const canonical = path => `${searchOrigin}${path}`;
// pt-PT Intl omits the thousands separator for four-digit values; prices use 7.995 €.
const money = amount => `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(amount)} €`;
const publicPrice = (price, unavailable = 'Temporariamente indisponível') => {
  if (price?.mode === 'unavailable') return unavailable;
  if (price?.amount == null) return 'Sob consulta';
  return `${price.mode === 'from' ? 'Desde ' : ''}${money(price.amount)} · IVA incluído`;
};
const json = value => JSON.stringify(value).replace(/</g, '\\u003c');
const a = (path, label, cls = '') => `<a href="${esc(path)}"${cls ? ` class="${cls}"` : ''}>${label}</a>`;
// CMS documents can already contain URL escapes; encode spaces without turning
// an existing %20 into %2520 and breaking the migrated attachment.
const documentUrl = path => encodeURI(path).replace(/%25([a-f0-9]{2})/gi,'%$1');
const enquiry = (type, product = null, label = 'Pedir informações', cls = 'button button-primary', category = null) => a(`/contactos/?tipo=${encodeURIComponent(type)}${product ? `&produto=${encodeURIComponent(product.slug)}` : ''}${category ? `&categoria=${encodeURIComponent(category.id)}` : ''}`, esc(label), cls);
const categoryUrl = category => category.path || `/${category.slug}/`;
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
const image = (src, alt, cls = '', eager = false, crop, removeBackground = false) => {
  const style=(removeBackground && productMaskStyle(src)) || (crop?.crop ? `object-fit:cover;object-position:${crop.x}% ${crop.y}%` : '');
  return `<img src="${esc(encodeURI(src))}" alt="${esc(alt)}"${src === "/assets/site/car1-1200.png" && !eager ? ' srcset="/assets/site/car1-600.png 600w, /assets/site/car1-1200.png 1200w" sizes="(max-width: 650px) 100vw, 600px"' : ""}${cls ? ` class="${cls}"` : ''}${imageSizes[src] ? ` width="${imageSizes[src][0]}" height="${imageSizes[src][1]}"` : ''}${style ? ` style="${esc(style)}"` : ''} loading="${eager ? 'eager' : 'lazy'}" decoding="async">`;
};
const productImage = (...args) => { args[5]=true; return image(...args); };
const breadcrumbs = items => `<nav class="breadcrumbs" aria-label="Navegação estrutural"><ol>${items.map((item, index) => `<li>${item.url ? a(item.url, esc(item.name)) : `<span aria-current="page">${esc(item.name)}</span>`}</li>`).join('')}</ol></nav>`;
const breadcrumbData = items => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, name: item.name, ...(item.url ? { item: canonical(item.url) } : {}) })) });

function header(path) {
  const aboutLanding = path === '/sobre-nos/';
  const transportLanding = path === '/empresas/transporte-interno/';
  const active = path.startsWith('/produtos/') || categories.some(category => path.startsWith(categoryUrl(category))) ? '/produtos/' : path.startsWith('/empresas/') ? '/empresas/' : path;
  const categoryLinks = categories.filter(category => category.navigation !== false).map(category => `<li>${a(categoryUrl(category), `<strong>${esc(category.name)}</strong><span>${esc(category.description)}</span>`)}</li>`).join('');
  const navItem = ([url, name]) => {
    if (url === '/produtos/') return `<li class="menu-product"><div class="menu-product-top">${a(url, 'Veículos', active === url ? 'active' : '')}<button class="submenu-toggle" type="button" aria-expanded="false" aria-controls="products-menu" aria-label="Abrir categorias de produtos">▾</button></div><div class="mega-menu" id="products-menu"><div class="mega-intro"><span class="eyebrow">Catálogo Luzion</span><strong>Encontre a solução certa.</strong><p>Encontre a solução certa com a equipa Luzion.</p>${a('/produtos/', 'Ver todos os produtos →')}</div><ul>${categoryLinks}</ul></div></li>`;
    if (url === '/empresas/') return `<li class="nav-dropdown"><details><summary${active === url ? ' class="active" aria-current="true"' : ''}>Empresas</summary><div class="nav-dropdown-panel">${a('/empresas/', 'Soluções para empresas')}${a('/empresas/construcao/', 'Construção')}${a('/empresas/jardinagem-e-agricultura/', 'Jardinagem e agricultura')}${a('/empresas/transporte-interno/', 'Transporte interno')}</div></details></li>`;
    if (url === '/assistencia/') return '<li class="nav-dropdown"><details><summary'+(active===url?' class="active" aria-current="true"':'')+'>Apoio</summary><div class="nav-dropdown-panel"><a href="/assistencia/">Apoio ao cliente</a><a href="/contactos/">Contactos</a></div></details></li>';
    if (aboutLanding && active === url) return `<li><a href="${esc(url)}" class="active" aria-current="page">${esc(name)}</a></li>`;
    return `<li>${a(url, esc(name), active === url ? 'active' : '')}</li>`;
  };
  return `<a class="skip-link" href="#main">Saltar para o conteúdo</a>
  <header class="site-header" id="site-header"><div class="header-inner container">
    ${a('/', `${image('/assets/logo.avif', 'Luzion', 'brand-logo', true)}<span class="brand-copy">Mobilidade, Tecnologia e Soluções.</span>`, 'brand')}
    <button class="menu-toggle" id="menu-toggle" type="button" aria-controls="primary-nav" aria-expanded="false" aria-label="Abrir menu"><span></span><span></span><span></span></button>
    <nav class="primary-nav" id="primary-nav" aria-label="Navegação principal"><ul class="main-menu">
      ${[['/produtos/','Veículos'],['/empresas/','Empresas'],['/sobre-nos/','Sobre nós'],...(transportLanding?[['/#financiamento','Financiamento']]:[]),['/assistencia/','Apoio']].map(navItem).join('')}
    </ul></nav>
    <div class="header-actions">${transportLanding?`<a class="header-phone" href="tel:${esc(business.phoneHref)}">${esc(business.phone)}</a>`:''}<a class="premium-whatsapp" href="https://wa.me/${business.phoneHref.replace(/\D/g, '')}" aria-label="Falar com a Luzion no WhatsApp"><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M12 1a11 11 0 0 0-9.6 16.4L1 23l5.8-1.5A11 11 0 1 0 12 1Zm0 2a9 9 0 1 1-4.9 16.55l-3.3.85.8-3.25A9 9 0 0 1 12 3Z"/><path d="M8 6.7c.5 0 .7.1.9.6l1 2.2c.2.5-.3 1-.9 1.7 1 1.8 2.1 2.7 3.9 3.5l1.1-1.3c.3-.4.5-.4 1-.2l2.2 1.1c.6.3.3 1.6-.2 2.2-1.2 1.3-2.7 1.1-4.7.3-2.7-1.1-5.8-4.2-6.1-6.9-.2-1.5.8-3.2 1.8-3.2Z"/></svg><span>Falar no WhatsApp</span></a>${dynamic ? '<a href="/account/" class="header-login" data-luzion-account>Iniciar sessão</a><a href="/admin/" class="header-admin" data-admin-link hidden>Administração</a>' : ''}</div>
  </div></header>`;
}

function socialLinks(className,label) {
  const links=[
    ['WhatsApp',business.whatsapp && 'https://wa.me/'+business.whatsapp],
    ['Instagram',business.instagram],
    ['Facebook',business.facebook],
    ['TikTok',business.tiktok]
  ].filter(([,url])=>url);
  return links.length ? `<nav class="social-links ${className}" aria-label="${esc(label)}">${links.map(([name,url])=>a(url,name)).join('')}</nav>` : '';
}

function footer(allowTraffic) {
  return `<footer class="site-footer"><div class="container footer-grid">
    <div class="footer-brand">${image('/assets/logo.avif', 'Luzion', 'footer-logo')}<p>${esc(business.strapline)}</p><p>Veículos, equipamentos e soluções de mobilidade com acompanhamento comercial em Braga.</p></div>
    <div><h2>Produtos</h2><ul>${categories.filter(category => category.navigation !== false).map(category => `<li>${a(categoryUrl(category), esc(category.name))}</li>`).join('')}</ul></div>
    <div><h2>Luzion</h2><ul><li>${a('/empresas/', 'Empresas')}</li><li>${a('/sobre-nos/', 'Sobre nós')}</li><li>${a('/assistencia/', 'Assistência')}</li><li>${a('/calculadora-poupanca/', 'Calculadora de poupança')}</li></ul></div>
    <div><h2>Contactos</h2><address>${esc(business.address)}</address><p>${esc(business.hours)}</p><p><a href="tel:${esc(business.phoneHref)}">${esc(business.phone)}</a><br><a href="mailto:${esc(business.email)}">${esc(business.email)}</a></p>${a('/contactos/', 'Visitar e contactar →')}${socialLinks('footer-social','Redes sociais no rodapé')}${business.footerNote ? `<p>${esc(business.footerNote)}</p>` : ''}</div>
  </div><div class="container footer-bottom"><span>© <span data-year>${new Date().getFullYear()}</span> ${esc(business.name)}</span><div><label class="language-picker" data-no-translate>🌐 <select data-site-language-select aria-label="Idioma" style="background:#0b1c2a;color:#fff;border:1px solid #375062;border-radius:6px;padding:6px;max-width:145px">${Object.entries(siteLanguages).map(([code,name])=>`<option value="${code}" lang="${code}">${name}</option>`).join('')}</select></label><span data-site-language-status role="status" data-no-translate></span>${a('/politica-privacidade/', 'Privacidade')}${a(legalHubPath, 'Termos e cookies')}${allowTraffic ? '<button type="button" class="traffic-settings" data-traffic-settings aria-controls="traffic-consent">Preferências de cookies</button>' : ''}</div></div></footer>`;
}

function publishedSections(block) {
  let html='';
  if (block.visible !== false && (block.heading || block.body)) {
    html += `<section class="section"><div class="container">${block.heading ? `<h2>${esc(block.heading)}</h2>` : ''}${String(block.body || '').split(/\n+/).filter(Boolean).map(line => `<p>${esc(line)}</p>`).join('')}</div></section>`;
  }
  const sections=Array.isArray(block.blocks)?block.blocks.slice(0,40):[];
  return html+sections.filter(item=>item && item.visible!==false && (item.title || item.body)).map(item=>{
    const label=typeof item.title==='string'?item.title.slice(0,200):'';
    const copy=typeof item.body==='string'?item.body.slice(0,12000).split(/\n+/).filter(Boolean).map(line=>`<p>${esc(line)}</p>`).join(''):'';
    const link=typeof item.linkPath==='string' && /^\/([a-z0-9-]+\/){0,12}$/.test(item.linkPath) && item.linkLabel?
      a(item.linkPath,esc(item.linkLabel),'button button-outline'):'';
    const className=item.kind==='banner'?' cms-banner':item.kind==='financing'?' cms-financing':'';
    return `<section class="section${className}"><div class="container">${item.kind==='faq' && label
      ?`<details><summary>${esc(label)}</summary>${copy}${link}</details>`
      :`${label?`<h2>${esc(label)}</h2>`:''}${copy}${link}`}</div></section>`;
  }).join('');
}

function layout({ path, title, description, body, assetsVersion = '', noindex = false, imageUrl = '/assets/site/car1-1200.png', structured = [], bodyClass = 'premium-home', trafficProduct='', trafficCategory='', appendContent=true }) {
  const pageId = {'/':'home','/sobre-nos/':'about','/empresas/':'companies','/assistencia/':'assistance','/contactos/':'contact','/politica-privacidade/':'privacy',[legalHubPath]:'terms'}[path];
  if (!structured.some(item => item.address)) structured.push(organizationData());
  const block = content[pageId] || {};
  if (typeof block.seoTitle === 'string' && block.seoTitle) title = block.seoTitle;
  if (typeof block.seoDescription === 'string' && block.seoDescription) description = block.seoDescription;
  if (appendContent) body+=publishedSections(block);
  const state = dynamic ? `<script id="catalogue-state" type="application/json">${json({
    categories: categories.map(({id,name,subcategories}) => ({id,name,subcategories:subcategories.map(({slug,name})=>({slug,name}))})),
    publishedProducts: publishedProducts.map(({id,slug,name,model,categoryId,subcategory,additionalSubcategories,specs,specLabels,filters,compareKeys,price,availability,featured}) =>
      ({id,slug,name,model,categoryId,subcategory,additionalSubcategories,specs,specLabels,filters,compareKeys,price,availability,featured})),
    specificationLabels
  })}</script>` : '';
  const fullTitle = title.endsWith(' | Luzion') ? title : `${title} | Luzion`;
  const supportChat = path !== '/404.html' && supportChatEndpoint ? renderSupportChat(supportChatEndpoint, esc) : '';
  const supportChatStyle = supportChat ? '<link rel="stylesheet" href="/assets/site/support-chat.css?v=4">' : '';
  const activeVendors=vendors.ga4Tag || vendors.adsTag || vendors.metaPixel || vendors.tiktokPixel;
  const allowTraffic = (trafficEnabled || activeVendors || (dynamic && enquiryEndpoint)) && path !== '/404.html' && /^\/([a-z0-9-]+\/){0,12}$/.test(path);
  const advertising=vendors.adsTag || vendors.metaPixel || vendors.tiktokPixel || vendors.metaConversions;
  const traffic = allowTraffic ? `<section class="traffic-consent" id="traffic-consent" data-traffic-page="${esc(path)}" data-traffic-product="${esc(trafficProduct)}" data-traffic-category="${esc(trafficCategory)}" data-first-party="${trafficEnabled}" data-vendors="${esc(JSON.stringify(vendors))}" aria-labelledby="traffic-consent-title" hidden>
  <h2 tabindex="-1" id="traffic-consent-title">Cookies e estatísticas</h2><p>Com a sua autorização, medimos a utilização do site${dynamic?' e guardamos as referências dos parceiros':''}.${vendors.ga4Tag?' As estatísticas incluem Google Analytics.':''} Pode alterar a sua escolha no rodapé. ${a(cookiePolicyPath,'Termos e cookies')}</p>
  ${advertising?`<p>Pode autorizar separadamente a medição de anúncios com ${[vendors.adsTag?'Google Ads':null,vendors.metaPixel?'Meta':null,vendors.tiktokPixel?'TikTok':null].filter(Boolean).join(', ')}.</p><label><input type="checkbox" data-marketing-choice> Autorizar medição publicitária</label>`:''}
  <div class="actions"><button type="button" class="button button-outline" data-traffic-reject>Recusar opcionais</button><button type="button" class="button button-outline" data-traffic-accept>Aceitar estatísticas</button>${advertising?'<button type="button" class="button button-outline" data-marketing-save>Guardar apenas publicidade</button>':''}</div></section><script type="module" src="/assets/site/traffic.js"></script>` : '';
  return `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(fullTitle)}</title><meta name="description" content="${esc(description)}"><meta name="robots" content="${noindex ? 'noindex,follow' : 'index,follow'}"><link rel="canonical" href="${esc(canonical(path))}"><meta property="og:type" content="website"><meta property="og:locale" content="pt_PT"><meta property="og:site_name" content="Luzion"><meta property="og:title" content="${esc(fullTitle)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(canonical(path))}"><meta property="og:image" content="${esc(canonical(encodeURI(imageUrl)))}"><meta name="theme-color" content="#050c16"><link rel="icon" href="/assets/logo.avif" type="image/avif"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet"><link rel="stylesheet" href="/assets/site/site.css${esc(assetsVersion)}"><link rel="stylesheet" href="/assets/site/winter.css">${supportChatStyle}${structured.map(item => `<script type="application/ld+json">${json(item)}</script>`).join('')}</head><body class="${esc(bodyClass)}"><canvas id="winter-snow" aria-hidden="true"></canvas><script type="module" src="/assets/site/snow.js"></script>${header(path)}<main id="main">${body}</main>${footer(allowTraffic)}${traffic}${supportChat}<script type="module" src="/assets/site/site.js${esc(assetsVersion)}"></script><script type="module" src="/assets/site/site-language.mjs?v=1"></script>${state}${dynamic ? '<script type="module" src="/assets/site/public-account.mjs"></script>' : ''}</body></html>`;
}

function categoryCard(category, index, subcategory = null, featured = false) {
  const entry = subcategory || category;
  const url = `${categoryUrl(category)}${subcategory ? `${subcategory.slug}/` : ''}`;
  const visual = entry.image ? image(entry.image, entry.imageAlt) : index === null ? '' : `<span class="category-index" aria-hidden="true">0${index + 1}</span>`;
  const eyebrow = index === null ? '' : `<span class="eyebrow">0${index + 1} / ${esc(entry.eyebrow)}</span>`;
  const microcar = featured ? publishedProducts.find(product => product.slug === 'xiangyuan-sx-sq4' && product.categoryId === category.id && product.subcategory === subcategory?.slug) : null;
  return `<article class="category-card category-${esc(category.id)}${subcategory?.slug === 'scooters-eletricas' ? ' category-card-scooter' : ''}${featured ? ' category-card-featured' : ''}${visual ? '' : ' category-card-text-only'}">${visual ? `<div class="category-visual">${visual}</div>` : ''}<div class="category-body">${eyebrow}<h3>${a(url, esc(entry.name))}</h3>${entry.description ? `<p>${esc(entry.description)}</p>` : ''}${a(microcar ? productUrl(microcar) : url, featured && microcar ? 'Conhecer o microcarro <span aria-hidden="true">↗</span>' : 'Explorar categoria <span aria-hidden="true">↗</span>', 'text-link')}</div></article>`;
}

function categoryEntries(showFallbackCategories = false) {
  const urban = getCategory('urban');
  const microcars = urban?.subcategories.find(item => item.slug === 'microcarros');
  const scooter = urban?.subcategories.find(item => item.slug === 'scooters-eletricas');
  const split = (!dynamic || urban?.homepage) && microcars && scooter;
  const entries = split ? [[urban,microcars,true],[urban,scooter,false]] : [];
  for (const category of categories) {
    if ((!split || category!==urban) && (category.homepage ?? (!dynamic && showFallbackCategories))) entries.push([category,null,false]);
    if(dynamic) for(const child of category.subcategories) {
      if(child.homepage && (!split || (child!==microcars && child!==scooter))) entries.push([category,child,false]);
    }
  }
  return entries;
}

function categoryEntrances(entries = categoryEntries(), numbered = true) {
  return entries.map(([category,child,featured],index)=>categoryCard(category,numbered ? index : null,child,featured)).join('');
}

function productCard(product, comparisonEnabled = false) {
  const category = getCategory(product.categoryId);
  const card = catalogueCard(product,{categoryName:category.name});
  const subcategories = [product.subcategory, ...(product.additionalSubcategories || [])];
  const canCompare = comparisonEnabled && publishedProducts.some(candidate => candidate.id !== product.id && candidate.categoryId === category.id && subcategories.some(slug => [candidate.subcategory, ...(candidate.additionalSubcategories || [])].includes(slug)));
  const spec = Object.entries(product.cardSpecs || product.specs).slice(0, 3).map(([key, value]) => `<li><span>${esc(product.specLabels?.[key] || specificationLabels[category.id]?.[key] || key)}</span><strong>${esc(value)}</strong></li>`).join('');
  return `<article class="product-card" data-slug="${esc(product.slug)}" data-category="${esc(category.id)}" data-search="${esc([product.name, product.brand, product.model, category.name, ...subcategories.map(slug => category.subcategories.find(item => item.slug === slug)?.name), ...Object.values(product.specs)].filter(Boolean).join(' ').toLocaleLowerCase('pt-PT'))}"><a class="product-image" href="${productUrl(product)}">${productImage(card.image, card.alt, dynamic ? `product-scale-${card.scale}` : '', false, card)}</a><div class="product-card-body"><span class="eyebrow">${esc(category.name)}</span><h3>${a(productUrl(product), esc(product.name))}</h3>${dynamic && product.stockStatus ? `<p class="product-stock-status">${esc(product.stockStatus)}</p>` : ''}<p>${esc(product.shortDescription)}</p>${spec ? `<dl class="card-specs">${Object.entries(product.cardSpecs || product.specs).slice(0, 3).map(([key, value]) => `<div><dt>${esc(product.specLabels?.[key] || specificationLabels[category.id]?.[key] || key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>` : ''}<div class="product-card-bottom"><strong class="price">${esc(card.price)}</strong>${a(productUrl(product), 'Ver produto', dynamic ? 'button button-primary' : 'text-link')}${dynamic ? enquiry('produto', product, 'Pedir informações', 'text-link') : ''}</div>${canCompare ? `<label class="compare-check"><input type="checkbox" value="${esc(product.slug)}" data-compare> Comparar produto</label>` : ''}</div></article>`;
}

function storeBlock() {
  const coordinates = encodeURIComponent(business.mapCoordinates);
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${coordinates}`;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${business.mapCoordinates.replace(',', '%2C')}`;
  const googleEmbed = `https://www.google.com/maps?q=${encodeURIComponent(business.mapCoordinates)}&z=16&output=embed`;
  const preview = `<figure class="map-frame"><iframe class="google-map-embed" title="Localização da Luzion em Braga" src="${googleEmbed}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe><a class="map-open" href="${esc(mapUrl)}" target="_blank" rel="noopener" aria-label="Abrir a localização da Luzion no Google Maps">Abrir no Google Maps ↗</a></figure>`;
  return `<section class="store-section" id="loja"><div class="container store-grid"><div class="store-copy"><span class="eyebrow">Loja física · Braga</span><h2>Venha falar connosco.</h2><p>Conte-nos o que procura. Ajudamos a encontrar o produto adequado e a confirmar as condições comerciais.</p><address>${esc(business.address)}</address><p>${esc(business.hours)}</p><div class="store-links"><a href="tel:${esc(business.phoneHref)}">${esc(business.phone)}</a><a href="mailto:${esc(business.email)}">${esc(business.email)}</a></div><div class="actions">${enquiry('informacao', null, 'Marcar contacto')}${a(directions, 'Obter direções ↗', 'button button-outline')}</div></div>${preview}</div></section>`;
}

  const catalogueImage = product => ({
    'luzion-tres-rodas':'/assets/site/catalogue-images/sq4-home.png',
    'xiangyuan-sx-sq4':'/assets/site/catalogue-images/sq3-home.png',
    'xiangyuan-sq3-pickup':'/assets/site/catalogue-images/sq3-pickup-frente_sem_fundo.png',
    'xiangyuan-sq4-pickup':'/assets/site/catalogue-images/sq4-pickup-frente_sem_fundo.png',
    'xiangyuan-sq4-cargo-box':'/assets/site/catalogue-images/sq4-cargo-box.png',
    'raider-s4':'/assets/site/catalogue-images/E-scooter_sem_fundo.png',
    'vespy':'/assets/site/catalogue-images/vespy.png',
    'corta-relvas-amd':'/assets/site/catalogue-images/corta_relvas_e_comando_sem_fundo.png',
    'retroescavadora':'/assets/products/yc20/yc20-sem-fundo.png',
    'mini-escavadora':'/assets/site/catalogue-images/mini_excavator_sem_fundo.png',
    'scooter-mobilidade-ms03':'/assets/site/catalogue-images/cadeira_mobilidade_sem_fundo.png',
    'xiangyuan-triciclo-lazer':'/assets/site/catalogue-images/leisure-oposto_sem_fundo.png'
  }[product.slug] || product.mainImage);

function home() {
  const entries = categoryEntries(true);
  const equipmentCategories = new Set(['garden', 'machinery']);
  const mobility = entries.filter(([category]) => category.id === 'urban');
  const equipment = entries.filter(([category]) => equipmentCategories.has(category.id));
  const other = entries.filter(([category]) => category.id !== 'urban' && !equipmentCategories.has(category.id));
  const hero = content.home || {};
  const urbanCategory=getCategory('urban');
  const mobilityShortcuts=(urbanCategory?.subcategories||[]).filter(item=>['microcarros','scooters-eletricas'].includes(item.slug)).map(item=>a(item.path||`${categoryUrl(urbanCategory)}${item.slug}/`,esc(item.name),'text-link')).join('');
  const heroImage = '/assets/site/hero-1920.jpg';
  const exploreMobility = mobility.length ? a('#categorias', 'Explorar mobilidade urbana', 'button button-outline home-explore-link') : '';
  const priority = product => {
    if (product.slug === 'xiangyuan-sx-sq4') return 6;
    if (productIdentity(product) === 'luzion-tres-rodas') return 5;
    if (product.slug === 'xiangyuan-sq4-cargo-box') return 4;
    if (product.categoryId === 'urban' && /scooter/i.test(product.name)) return 3;
    if (product.categoryId === 'garden') return 2;
    if (product.categoryId === 'assisted') return 1;
    return 0;
  };
  const showroomProducts = publishedProducts.filter(product => product.mainImage && (!isSupplierPhoto(product.mainImage) || product.slug === 'mini-escavadora')).sort((a, b) => priority(b) - priority(a));
  // Keep the excavator discoverable even when its CMS product record is still
  // being prepared. The category and photography are real catalogue assets;
  // pricing/configuration remain explicitly under consultation.
  if (!showroomProducts.some(product => product.slug === 'mini-escavadora' || product.id === 'retroescavadora')) showroomProducts.push({
    id:'mini-escavadora',slug:'mini-escavadora',name:'Mini escavadora',categoryId:'machinery',
    mainImage:'/assets/mini escavadora/Teal Mini Excavator Product Cutout.png',
    images:[{alt:'Mini escavadora compacta Luzion'}],shortDescription:'Maquinaria compacta para obras e manutenção.',
    price:{mode:'quote'},availability:'Configuração a confirmar',stockStatus:'Sob consulta'
  });
  const mobilityOrder = ['xiangyuan-sx-sq4','luzion-tres-rodas','xiangyuan-sq4-cargo-box','xiangyuan-sq3-pickup','xiangyuan-sq4-pickup','raider-s4','vespy'];
  const otherOrder = ['retroescavadora','mini-escavadora','corta-relvas-amd','scooter-mobilidade-ms03'];
  const mobilityProducts = mobilityOrder.map(slug => showroomProducts.find(product => productIdentity(product) === slug)).filter(Boolean);
  const otherProducts = otherOrder.map(slug => showroomProducts.find(product => product.slug === slug)).filter(Boolean);
  const heroBenefits = `<ul class="luzion-hero-benefits"><li>Estacionamento fácil</li><li>Cabine fechada</li><li>Até 100 km, conforme a versão</li><li>45 km/h de velocidade máxima</li></ul>`;
  const featureIcon = paths => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  const informationBar = `<section class="luzion-info-bar" aria-label="Vantagens dos microcarros Luzion"><div class="container luzion-info-grid"><div><span>${featureIcon('<path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>')}</span><strong>100% elétrico</strong><small>Carregamento em tomada doméstica</small></div><div><span>${featureIcon('<rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="8" cy="10" r="2"/><path d="M5 16c.5-2 5.5-2 6 0M14 9h5m-5 4h5m-5 4h3"/>')}</span><strong>Carta AM</strong><small>Condução a partir dos 16 anos</small></div><div><span>${featureIcon('<rect x="2" y="6" width="18" height="12" rx="2"/><path d="M22 10v4M7 10l-1 4h4l-1 3 6-7h-4"/>')}</span><strong>Até 100 km</strong><small>Autonomia conforme a versão</small></div><div><span>${featureIcon('<path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5l-8-3Z"/><path d="m9 12 2 2 4-4"/>')}</span><strong>Garantia</strong><small>Condições confirmadas na proposta</small></div></div></section>`;
  const productCards = products => products.map(product => { const category = getCategory(product.categoryId); const href=product.slug==='mini-escavadora'?'/maquinaria/escavadoras/':productUrl(product); return `<article class="premium-product-card"><a class="premium-product-image" href="${href}">${productImage(catalogueImage(product), product.images[0]?.alt || product.name)}</a><div class="premium-product-content"><span class="premium-card-category">${esc(category?.name || 'Luzion')}</span><h3>${a(href, esc(product.name))}</h3><p>${esc(product.shortDescription)}</p><div class="premium-card-bottom"><div><strong>${esc(publicPrice(product.price))}</strong><small>${esc(product.stockStatus || product.availability || 'Disponibilidade a confirmar')}</small></div>${a(href, 'Conhecer modelo ↗', 'premium-card-link')}</div></div></article>`; }).join('');
  const groupCarousel = (products, label, cls) => `<div class="product-group ${cls}"><h3>${label}</h3><div class="luzion-carousel product-group-carousel"><button class="luzion-carousel-arrow" type="button" data-carousel-prev aria-label="Ver produtos anteriores">‹</button><div class="premium-product-track" tabindex="0" aria-label="${label}">${productCards(products)}</div><button class="luzion-carousel-arrow" type="button" data-carousel-next aria-label="Ver mais produtos">›</button></div></div>`;
  const showroom = mobilityProducts.length ? `<section class="section premium-showroom" id="gama" aria-label="Catálogo Luzion"><div class="container"><div class="premium-section-heading"><div><span class="eyebrow">Catálogo Luzion</span><p>Mobilidade elétrica e soluções Luzion para o dia a dia e para o trabalho.</p></div><nav class="catalogue-shortcuts" aria-label="Explorar veículos">${mobilityShortcuts}${a('/produtos/', 'Ver catálogo completo ↗', 'text-link')}</nav></div><div class="product-groups">${groupCarousel(mobilityProducts,'Carros e motas','product-group-mobility')}${otherProducts.length ? groupCarousel(otherProducts,'Outros produtos','product-group-other') : ''}</div></div></section>` : '';
  const models = publishedProducts.filter(p =>
    p.categoryId === 'urban' && !/JJ2000DBP/i.test([p.model, p.name, p.slug].join(' ')) &&
    ['fixed', 'from'].includes(p.price?.mode) && Number.isFinite(p.price.amount) && p.price.amount > 0
  ).map(p=>({
    slug:p.slug,name:p.name,price:p.price.amount,image:catalogueImage(p),specs:p.specs
  }));
  const financeSection = `<link rel="stylesheet" href="/assets/site/finance-dist/finance.css">
    <section id="financiamento" data-models="${esc(json(models))}"><a href="/contactos/?tipo=financiamento">Solicitar proposta de financiamento</a></section>
    <script type="module" src="/assets/site/finance-dist/finance.js"></script>`;
  const fuelSavings = `<section id="poupanca-combustivel" aria-label="Calculadora de poupança" data-phone="${business.phoneHref.replace(/\D/g, "")}"></section>`;
  const faqSection = `<section class="section premium-trust"><div class="container premium-trust-grid"><div><span class="eyebrow">Luzion · Braga</span><h2>Escolhe com confiança.</h2><p>Fala connosco sobre modelos, documentação, condições comerciais e assistência pós-venda.</p><address>${esc(business.address)}</address><div class="actions">${a('/contactos/', 'Pedir proposta', 'button button-primary')}${a('/assistencia/', 'Apoio ao cliente', 'button button-outline')}</div></div><div class="premium-faq"><h3>Perguntas frequentes</h3><details><summary>Posso conduzir aos 16 anos?</summary><p>Nos modelos aplicáveis, a condução é possível com carta AM. Confirme sempre o modelo e a homologação da unidade proposta.</p></details><details><summary>Como funciona o carregamento?</summary><p>Os modelos aplicáveis podem ser carregados numa tomada normal de 230V. Confirme a configuração concreta com a equipa.</p></details><details><summary>Como funciona a reserva de 2.000 €?</summary><p>O valor é deduzido ao preço da viatura ou ao montante financiado, conforme as condições da campanha e a disponibilidade do lote.</p></details><details><summary>Que documentos são necessários para financiamento?</summary><p>Podem ser solicitados os três últimos recibos de vencimento ou pensão e comprovativo de vínculo laboral, sujeitos à análise do parceiro.</p></details><details><summary>Onde tenho assistência?</summary><p>A equipa Luzion acompanha-o no showroom de Ferreiros, Braga, e confirma as condições de assistência e garantia aplicáveis.</p></details></div></div></section>`;
  const pricePill = '<div class="hero-price-pill"><span>POR APENAS</span><strong>7.995€</strong><i aria-hidden="true">•</i><span>ou desde 120 €/mês</span></div>';
  const body = `<section class="home-hero" id="home"><div class="home-hero-media" ${mediaFrameAttributes(heroImage,{variant:'hero'})}><img class="home-hero-image" src="${esc(encodeURI(heroImage))}" alt="Microcarro Luzion preto na cidade à noite" width="1920" height="1405" fetchpriority="high" decoding="async"></div><div class="container home-hero-content"><div class="premium-hero-copy"><span class="eyebrow">Microcarros elétricos Luzion</span><h1 class="premium-hero-title">${esc(hero.heroHeading || 'Conduz com carta AM')}</h1><p class="premium-hero-lead">Mobilidade 100% elétrica, prática e económica para o dia a dia. Condução a partir dos 16 anos com carta AM.</p>${heroBenefits}<p class="hero-offer"><a href="#home-christmas-title">Natal · 15/12/2026 a 15/01/2027 ↗</a><br>Reserva de 2.000 € · Carta AM até 400 € ou entrega em Portugal Continental, conforme a tua habilitação e o stock.</p><div class="premium-actions">${a('/contactos/?tipo=test-drive&categoria=urban', 'Marcar Test Drive', 'button button-primary')}${a('#gama', 'Ver veículos', 'button button-outline')}</div></div><div class="home-hero-actions">${pricePill}${exploreMobility}${socialLinks('hero-social','Redes sociais da Luzion')}</div></div></section>
  ${informationBar}${showroom}

  ${mobility.length ? `<section class="section categories-home home-mobility" id="categorias" aria-labelledby="home-mobility-title">
    <div class="container">
      <div class="section-heading"><h2 id="home-mobility-title">Mobilidade urbana</h2><p>Microcarros e scooters elétricas para as suas deslocações do dia a dia.</p></div>
      <div class="category-grid">${categoryEntrances(mobility, false)}</div>
    </div>
  </section>` : ''}
  <section class="section home-christmas" aria-labelledby="home-christmas-title">
    <div class="container home-christmas-grid">
      <div>
        <span class="eyebrow">15 dezembro 2026 a 15 janeiro 2027</span>
        <h2 id="home-christmas-title">Campanha de Natal Luzion</h2>
        <p>Reserva um SQ3 ou SQ4 do próximo lote com <strong>2.000 €</strong>, deduzidos ao preço da viatura ou ao montante financiado.</p>
        <p><span aria-hidden="true">&#127873;</span> <strong>Uma oferta à escolha:</strong></p>
        <ul><li>Carta AM até 400 €, nas condições da ficha de reserva.</li><li>Entrega gratuita apenas em Portugal Continental para quem já tem título válido para o modelo.</li></ul>
        <div class="campaign-facts"><div><strong>Reserva</strong><span>2.000 € deduzidos ao preço</span></div><div><strong>Benefício</strong><span>Até 400 € na carta AM ou entrega em Portugal Continental</span></div><div><strong>Validade</strong><span>15/12/2026 – 15/01/2027 · lote inicial 12 SX-SQ4 e 2 SQ3</span></div></div><p class="small-note">Campanha sujeita à disponibilidade do lote. Ofertas não cumulativas.</p>
        ${a('/contactos/?tipo=produto&categoria=urban&campanha=natal-2026#enquiry-form', 'Pedir informações sobre a reserva', 'button button-primary')}
      </div>
      <div class="winter-photo" ${mediaFrameAttributes('/assets/campaigns/natal-2026/microcarro-creme.png')}><img src="/assets/campaigns/natal-2026/microcarro-creme.png" alt="Microcarro Luzion creme numa rua com iluminação de Natal" loading="lazy" decoding="async"></div>
    </div>
  </section>
  ${financeSection}${fuelSavings}
  ${bragaSection(business)}
  <section class="section story-strip"><div class="container story-grid"><div><span class="eyebrow">Acompanhamento Local</span><h2>Tecnologia útil, com acompanhamento local.</h2><p>Visita o showroom em Ferreiros, Braga, conhece os veículos e esclarece todas as dúvidas com a nossa equipa.</p>${a('/sobre-nos/', 'Conhecer a Luzion ↗', 'text-link')}</div><div class="story-facts"><div><span>Carta AM</span><strong>16+ anos</strong></div><div><span>Tomada normal</span><strong>230V</strong></div><div><span>Autonomia</span><strong>até 100 km</strong></div></div></div></section>${faqSection}<section class="section final-cta"><div class="container"><span class="eyebrow">Experimente em Braga</span><h2>Pronto para experimentar?</h2><p>Marque uma visita ou fale diretamente com a Marta.</p><div class="actions">${a('/contactos/?tipo=test-drive', 'Marcar Test Drive', 'button button-primary')}${a('https://wa.me/'+business.phoneHref.replace(/\D/g, ''), 'Falar no WhatsApp', 'button button-outline')}</div></div></section>${storeBlock()}<nav class="premium-mobile-actions" aria-label="Ações rápidas"><a href="/contactos/?tipo=test-drive">Test Drive</a><a href="https://wa.me/${business.phoneHref.replace(/\D/g, '')}">WhatsApp</a></nav>`;
  const refinedBody = body
    .replace(/<span class="eyebrow">[^<]*<\/span><h1 class="premium-hero-title">[^<]*<\/h1>/, '<span class="eyebrow">MICROCARROS ELÉTRICOS LUZION</span><h1 class="premium-hero-title">Liberdade elétrica desde os 16 anos.</h1>')
    .replace('Mobilidade 100% elétrica, prática e económica para o dia a dia. Condução a partir dos 16 anos com carta AM.', 'Conduz com carta AM, carrega em casa e esquece a chuva e o trânsito.')
    .replace('<p class="hero-offer"><a href="#home-christmas-title">Natal · 15/12/2026 a 15/01/2027 ↗</a><br>Reserva de 2.000 € · Carta AM até 400 € ou entrega em Portugal Continental, conforme a tua habilitação e o stock.</p>', '<a class="hero-campaign-pill" href="#home-christmas-title">Campanha de Natal: até 400 € na carta AM ou entrega em Portugal Continental →</a>')
    .replace('<strong>Carta AM</strong><small>Condução a partir dos 16 anos</small>', '<strong>2 lugares</strong><small>Cabine protegida da chuva</small>')
    .replace('<strong>Até 100 km</strong><small>Autonomia conforme a versão</small>', '<strong>45 km/h</strong><small>Velocidade máxima</small>')
    .replace('<strong>Garantia</strong><small>Condições confirmadas na proposta</small>', '<strong>Apoio em Braga</strong><small>Showroom e assistência em Ferreiros</small>')
    .replace('Carregamento em tomada doméstica', 'Tomada normal 230V');
  const finalBody = refinedBody;
  return layout({ path: '/', bodyClass: 'premium-home', assetsVersion: '?v=luzion-noite-3', imageUrl: heroImage, title: 'Microcarros elétricos Luzion SQ3 e Luzion SQ4 em Braga', description: 'Conheça os microcarros e as scooters elétricas da Luzion em Braga. Explore também os equipamentos para empresas e particulares.', body: finalBody, structured: [organizationData()] });
}

function organizationData() { const [latitude, longitude] = business.mapCoordinates.split(',').map(Number); return { '@context': 'https://schema.org', '@type': ['Store','LocalBusiness','Organization'], name: business.name, url: searchOrigin, telephone: business.phoneHref, email: business.email, address: { '@type': 'PostalAddress', streetAddress: business.streetAddress.replace('1º','1.º') + ', Ferreiros', postalCode:'4700-112', addressLocality: 'Braga', addressCountry: 'PT' }, geo: { '@type': 'GeoCoordinates', latitude, longitude }, openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', ...business.openingHours }] }; }

function cataloguePage() {
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Produtos' }];
  const items = [...publishedProducts].sort(compareCatalogueProducts).map(p => ({
    slug:p.slug,name:p.name,categoryId:p.categoryId,category:getCategory(p.categoryId)?.name || 'Outros',
    url:productUrl(p), image:catalogueImage(p), stock:p.stockStatus==='Em stock',
    amount:p.price?.mode==='unavailable'?null:p.price?.amount??null,
    price:publicPrice(p.price), specs:p.specs || {}, labels:p.specLabels || {}
  }));
  if(!items.some(p=>['mini-escavadora','retroescavadora'].includes(p.slug))) items.push({
    slug:'mini-escavadora',name:'Mini escavadora',category:getCategory('machinery')?.name || 'Máquinas e Equipamentos',
    url:'/maquinaria/escavadoras/',image:catalogueImage({slug:'mini-escavadora'}),
    amount:null, price:'Sob consulta',stock:false,specs:{},labels:{}
  });
  const body = `<link rel="stylesheet" href="/assets/site/catalogue-dist/catalogue.css">
    <div id="pesquisa" data-catalogue="${esc(json({items,labels:specificationLabels,phone:business.phoneHref.replace(/\D/g,'')}))}">
      <h1>Catálogo Luzion</h1>${items.map(p=>a(p.url,esc(p.name)+' · '+esc(p.price))+(p.stock?' <span class="product-stock-status">Em stock</span>':'')).join('<br>')}
    </div><script type="module" src="/assets/site/catalogue-dist/catalogue.js"></script>`;
  return layout({ path: '/produtos/', bodyClass:'premium-home catalogue-page', title: 'Produtos', description: 'Explore o catálogo Luzion: mobilidade urbana, jardinagem, maquinaria e mobilidade assistida.', body, structured: [breadcrumbData(crumbs)] });
}

function categoryPage(category, subcategory = null) {
  if(category.id==='urban' && !subcategory) return layout({path:categoryUrl(category),title:category.seoTitle || category.name,description:category.seoDescription || `${category.name} na Luzion. Consulte produtos e peça aconselhamento comercial em Braga.`,noindex:!publishedProducts.some(p=>p.categoryId==='urban'),
    bodyClass:'premium-home urban-landing',body:renderUrbanLanding({products:publishedProducts.filter(p=>p.categoryId==='urban'),esc,image,productImage}),
    imageUrl:'/assets/Luzion-carros/luzion-red-city.jpeg',structured:[breadcrumbData([{name:'Início',url:'/'},{name:category.name}])],trafficCategory:category.id});
  const products = publishedProducts.filter(p => p.categoryId === category.id && (!subcategory || p.subcategory === subcategory.slug || p.subcategory?.startsWith(subcategory.slug + '/') || p.additionalSubcategories?.includes(subcategory.slug)));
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
  const body = `<section class="page-hero category-hero category-${esc(category.id)}"><div class="container category-hero-grid"><div>${breadcrumbs(crumbs)}<span class="eyebrow">${esc(category.eyebrow)}</span><h1>${esc(name)}</h1><p>${esc(introduction)}</p><div class="actions">${a('#catalogo', 'Ver produtos', 'button button-primary')}${enquiry('informacao', null, 'Falar com a equipa', 'button button-outline', category)}</div></div>${heroImage ? `<div class="category-hero-media${subcategory?.image ? ' category-photo' : ''}${heroImage.includes('/manufacturer/') ? ' manufacturer-photo' : ''}" ${mediaFrameAttributes(heroImage,{position:'50% 50%'})}>${image(heroImage, heroImageAlt)}${subcategory?.imageNote || category.imageNote ? `<small class="media-note">${esc(subcategory?.imageNote || category.imageNote)}</small>` : ''}</div>` : `<div class="category-hero-mark" aria-hidden="true">${esc(category.name.split(' ').map(word => word[0]).join(''))}</div>`}</div></section>
  ${categoryGallery}<section class="section" id="catalogo"><div class="container"><div class="section-heading"><span class="eyebrow">${esc(name)}</span><h2>Produtos da categoria.</h2></div>${products.length ? `<div class="category-tools"><label for="category-search">Pesquisar nesta categoria</label><input id="category-search" type="search" placeholder="Nome ou modelo" data-category="${esc(category.id)}"${subcategory ? ` data-subcategory="${esc(subcategory.slug)}"` : ''}></div><p class="result-count" id="result-count" aria-live="polite"></p><div class="products-grid" id="product-results">${products.map(product => productCard(product, true)).join('')}</div><div class="empty-state" id="catalogue-empty" hidden><p>Não existem resultados para esta pesquisa.</p></div><div class="compare-panel" id="compare-panel" hidden aria-live="polite"></div>` : `<div class="availability-note"><h3>Catálogo em preparação</h3><p>${esc(unavailableCopy)}</p>${enquiry('informacao', null, 'Pedir informações', 'button button-primary', category)}</div>`}</div></section>
  ${category.id === 'urban' && !subcategory && (!dynamic || publishedProducts.some(p => p.slug === 'luzion-tres-rodas')) ? `<section class="section coming-next"><div class="container story-grid"><span class="eyebrow">Novo modelo</span><div><h2>Conheça o microcarro de três rodas.</h2><p>Explore a nova opção Luzion e peça à equipa os dados técnicos, o preço e a disponibilidade.</p>${a('/produtos/luzion-tres-rodas/', 'Ver modelo de três rodas', 'text-link')}</div></div></section>` : ''}
  ${!subcategory ? `<section class="section subcategory-section"><div class="container"><div class="section-heading"><span class="eyebrow">Linhas de produto</span><h2>Explore por tipo.</h2></div><div class="subcategory-links">${category.subcategories.map(s => a(`${categoryUrl(category)}${s.slug}/`, `${esc(s.name)} <span aria-hidden="true">↗</span>`)).join('')}</div></div></section>` : ''}
  ${category.resources?.length && !subcategory ? `<section class="section resources-section"><div class="container"><div class="section-heading"><span class="eyebrow">Documentação</span><h2>Manuais e fichas por modelo.</h2><p>Consulte apenas os documentos correspondentes à versão do seu equipamento.</p></div><ul class="resource-list">${category.resources.map(doc => `<li>${a(encodeURI(doc.url), esc(doc.label))}<small>${esc(doc.note)}</small></li>`).join('')}</ul></div></section>` : ''}
  <section class="section applications-section"><div class="container"><div class="section-heading"><span class="eyebrow">Aplicações</span><h2>Onde estas soluções podem ajudar.</h2></div><ul class="applications-list">${category.applications.map(item => `<li>${esc(item)}</li>`).join('')}</ul></div></section><section class="section faq-section"><div class="container faq-grid"><div><span class="eyebrow">Perguntas frequentes</span><h2>Antes de escolher.</h2></div><div>${category.faqs.map(([q, answer]) => `<details><summary>${esc(q)}</summary><p>${esc(answer)}</p></details>`).join('')}</div></div></section><section class="section category-cta"><div class="container"><h2>Tem um projeto ou uma necessidade específica?</h2><p>Explique-nos a aplicação e ajudamos a encontrar uma solução.</p>${enquiry('informacao', null, 'Contactar a Luzion')}</div></section>`;
  return layout({ path, title: subcategory?.seoTitle || (!subcategory && category.seoTitle) || name, description: subcategory?.seoDescription || (!subcategory && category.seoDescription) || `${name} na Luzion. Consulte produtos e peça aconselhamento comercial em Braga.`, body, imageUrl: heroImage || '/assets/logo.avif', noindex: products.length === 0, structured: [breadcrumbData(crumbs)], trafficCategory:subcategory?.id || category.id });
}

function productGallery(product, separateFinishes = false) {
  const images = vehicleGalleryImages(product);
  const configurator = separateFinishes ? '' : renderVehicleConfigurator(product, esc);
  return `<div class="product-gallery${configurator ? ' product-gallery--configurable' : ''}" data-product-gallery><button class="gallery-main" type="button" aria-label="Ampliar imagem de ${esc(product.name)}" data-zoom>${productImage(images[0].src, images[0].alt, '', true, images[0])}<span class="gallery-zoom-hint" aria-hidden="true">Ampliar imagem ↗</span></button>${images.length > 1 && !['urban','assisted'].includes(product.categoryId) ? `<div class="gallery-toolbar"><span class="gallery-position" data-gallery-position aria-live="polite">1 de ${images.length} fotografias</span><div class="gallery-controls"><button type="button" data-gallery-previous aria-label="Fotografia anterior">←</button><button type="button" data-gallery-next aria-label="Fotografia seguinte">→</button></div></div><div class="gallery-thumbs" role="group" aria-label="Fotografias de ${esc(product.name)}">${images.map((item, i) => `<button type="button" data-gallery-index="${i}" aria-label="${esc(item.angle || `Ver fotografia ${i + 1} de ${images.length}`)}" aria-pressed="${i === 0}">${productImage(item.src, item.alt, '', false, item)}</button>`).join('')}</div>` : ''}${configurator || (product.mediaNote ? `<p class="product-media-note">${esc(product.mediaNote)}</p>` : '')}</div>`;
}

function renderManufacturerSheet(product, sheet) {
  return `<section class="manufacturer-sheet" id="ficha-tecnica" aria-labelledby="manufacturer-sheet-title">
    <h2 id="manufacturer-sheet-title">Ficha técnica Luzion</h2>
    <p class="manufacturer-sheet-model">${esc(sheet.reference)}</p>
    <table aria-labelledby="manufacturer-sheet-title" aria-describedby="manufacturer-sheet-note">
      <colgroup><col class="manufacturer-sheet-label"><col></colgroup>
      ${sheet.groups.map(([group, entries]) => `<tbody><tr class="manufacturer-sheet-group"><th colspan="2" scope="rowgroup">${esc(group)}</th></tr>${entries.map(([, label, value]) => `<tr><th scope="row">${esc(label)}</th><td>${esc(value)}</td></tr>`).join('')}</tbody>`).join('')}
      <tbody><tr><th scope="row">Equipamento</th><td>${esc(xiangyuanEquipment)}</td></tr></tbody>
    </table>
    <p id="manufacturer-sheet-note" class="small-note">Os valores e equipamentos indicados podem variar conforme a versão. Confirme com a Luzion a configuração disponível.</p>
  </section>`;
}

function renderProductOverview(product, specifications, passenger) {
  const benefits = passenger ? ['Mobilidade elétrica','Carregamento em casa','Formato compacto para a cidade'] : product.keyFeatures.slice(0,3);
  return `<section class="product-overview-card" id="caracteristicas" aria-labelledby="product-overview-title">
    <span class="eyebrow">O produto</span><h2 id="product-overview-title">${passenger ? 'Pequeno no tamanho. Grande na liberdade.' : esc(product.name)}</h2>
    <ul class="product-overview-pills">${benefits.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>
    <details class="product-overview-note"><summary>Informação do catálogo e configuração</summary><p>${esc(product.description)}</p><p>Confirme com a Luzion a configuração e a documentação da unidade antes da compra.</p></details>
    ${product.keyFeatures.length ? `<div class="product-overview-line"><h3>Características</h3><p>${product.keyFeatures.map(esc).join(' · ')}</p></div>` : ''}
    ${product.applications.length ? `<div class="product-overview-line"><h3>Aplicações</h3><p>${product.applications.map(esc).join(' · ')}</p></div>` : ''}
    <h3>Especificações principais</h3>${specifications}<p class="small-note">${product.specs.range ? 'A autonomia varia conforme a versão e as condições de utilização.' : 'Confirme a configuração e as condições de utilização com a Luzion.'}</p>
    ${renderVehicleConfigurator(product,esc) ? '<div class="product-selection-summary"><h3>A sua seleção</h3><p data-product-selection role="status" aria-live="polite" aria-atomic="true">Vistas do modelo · acabamentos por escolher</p></div>' : ''}
  </section>`;
}

function renderSq4TechnicalPanel(product) {
  if (product.slug !== 'xiangyuan-sx-sq4') return '';
  const rows = [
    ['Dimensões (C × L × A)', '2 300 × 1 000 × 1 495 mm (ou 2 310 × 1 100 × 1 540 mm)'],
    ['Distância entre eixos', '1 540 mm'], ['Velocidade máxima', '45 km/h'], ['Autonomia', 'Até 100 km'],
    ['Lotação', '2 lugares'], ['Peso em vazio', '282 kg'], ['Potência do motor', '3 000 W'],
    ['Bateria', 'Chumbo-ácido, 60 V / 100 Ah'], ['Travagem', 'Hidráulico, Disco (D/T)'],
    ['Rodas e pneus', '125/65-12 · Liga de alumínio'],
    ['Equipamento', 'Ecrã tátil 7", câmara de marcha-atrás, vidros elétricos, rádio, iluminação LED, cintos, bancos em pele.'],
    ['Cores', 'Rosa Morandi, Orquídea Glaciar, Orquídea Névoa ou personalizada.']
  ];
  return `<section class="product-tech-inline" id="ficha-tecnica" aria-labelledby="product-tech-title"><h2 id="product-tech-title">Ficha técnica Luzion — Especificações principais</h2><dl>${rows.map(([label,value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></section>`;
}

function productVideo(product) {
  const clips=productVideos(product.videos);
  const local=clips.map(clip=>`<figure class="product-video-card"><video class="product-local-video" controls playsinline preload="none"${clip.poster?` poster="${esc(clip.poster)}"`:''} aria-label="${esc(clip.title)}"><source src="${esc(clip.src)}" type="video/mp4">${a(clip.src,'Abrir vídeo MP4')}</video><figcaption><h3>${esc(clip.title)}</h3>${clip.description?`<p>${esc(clip.description)}</p>`:''}${a(clip.src,'Abrir vídeo numa nova página ↗','text-link')}</figcaption></figure>`).join('');
  const videoId=/^https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/([\w-]+)$/.exec(product.videoUrl)?.[1];
  if (!videoId) return local?`<section class="section video-section" id="video"><div class="container"><h2>Veja o equipamento em ação.</h2><p>Vídeos de apresentação. Utilize os controlos para reproduzir, ampliar ou ajustar o som.</p><div class="product-video-grid">${local}</div></div></section>`:'';
  const poster=product.images[0];
  return `<section class="section video-section" id="video"><div class="container"><h2>Veja o produto em detalhe.</h2>${local?`<div class="product-video-grid">${local}</div>`:''}<div class="video-wrap"><a class="video-poster" data-load-video href="https://www.youtube.com/watch?v=${videoId}" aria-label="Reproduzir vídeo de ${esc(product.name)} no YouTube" aria-describedby="video-provider">${image(poster.src, '')}<span class="video-play" aria-hidden="true">▶</span></a><iframe data-src="https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1" title="Vídeo de ${esc(product.name)}" allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen hidden></iframe></div><p id="video-provider" class="small-note">Ao reproduzir o vídeo, liga-se ao YouTube. ${a(`https://www.youtube.com/watch?v=${videoId}`, 'Ver no YouTube ↗')}</p></div></section>`;
}

function productPage(product) {
  product = withLuzionVehicleSpecs(product);
  product = { ...product, images: vehicleGalleryImages(product) };
  const category = getCategory(product.categoryId);
  const path = productUrl(product);
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Produtos', url: '/produtos/' }, { name: category.name, url: categoryUrl(category) }, { name: product.name }];
  const price = publicPrice(product.price);
  const stockNote=dynamic && product.stockStatus ? `<p class="product-stock-status">${esc(product.stockStatus)} na Luzion</p>` : '';
  const cta = product.enquiryLabel || (category.id === 'urban' ? 'Agendar test drive' : category.id === 'garden' ? 'Pedir demonstração' : category.id === 'assisted' ? 'Pedir aconselhamento' : 'Solicitar orçamento');
  const type = product.enquiryType || (category.id === 'urban' ? 'test-drive' : category.id === 'garden' ? 'demonstracao' : category.id === 'assisted' ? 'aconselhamento' : 'orcamento');
  const specs = [...(product.manufacturer ? [['manufacturer', product.manufacturer]] : []), ...Object.entries(product.specs).filter(([, value]) => value != null && value !== '')];
  const summaryEntries=Array.isArray(product.summarySpecKeys)?product.summarySpecKeys.map(key=>specs.find(([name])=>name===key)).filter(Boolean):specs;
  const manufacturerSheet = xiangyuanSpecSheet(product);
  const manufacturerKeys = new Set(manufacturerSheet?.groups.flatMap(([, entries]) => entries.map(([key]) => key)));
  const detailSpecs = specs.filter(([key, value]) => !manufacturerKeys.has(key) || !/\((?:catálogo do )?fabricante\)$/iu.test(value));
  const specRow = ([key,value]) => `<div><dt>${esc(product.specLabels?.[key] || specificationLabels[category.id]?.[key] || (key === "licence" ? "Habilitação" : key))}</dt><dd>${esc(value)}</dd></div>`;
  const specDisplay = entries => `<dl class="spec-table">${entries.map(specRow).join('')}</dl>`;
  const groups = new Map();
  if (dynamic && product.specGroups) {
    for (const entry of detailSpecs) {
      const group = product.specGroups[entry[0]] || 'Informação geral';
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(entry);
    }
  }
  const specTables = groups.size > 1
    ? [...groups].map(([group, entries]) => `<h4>${esc(group)}</h4>${specDisplay(entries)}`).join('')
    : specDisplay(detailSpecs);
  const passenger = ['luzion-tres-rodas','xiangyuan-sx-sq4'].includes(productIdentity(product));
  const offer = passenger
    ? '<p class="hero-offer">L6e · Carta AM a partir dos 16 anos · Até 100 km · 45 km/h · Tomada doméstica. Financiamento sujeito a aprovação. Pede as condições de garantia.</p><p>Natal · 15/12/2026 a 15/01/2027 · Reserva de 2.000 € deduzida ao preço. Carta AM até 400 € ou entrega em Portugal Continental, conforme habilitação e disponibilidade do lote.</p>'
    : product.subcategory === 'veiculos-comerciais' ? '<p>Até 100 km · 45 km/h. Pede uma proposta com requisitos de condução, carregamento, financiamento e garantia para a tua atividade.</p>' : '';
  const highlights = [
    ...specs.filter(([key]) => ['range', 'maxSpeed', 'seating'].includes(key)),
    ['licence', 'Carta AM a partir dos 16 anos']
  ];
  const finishes = renderVehicleConfigurator(product, esc);
  const overviewSpecs = passenger ? highlights : Object.entries(product.cardSpecs || product.specs).slice(0,4);
  const compactOverview = renderProductOverview(product, specDisplay(overviewSpecs), passenger);
  const overviewByActions = ['retroescavadora','corta-relvas-amd'].includes(product.slug);
  const technicalBelowImage = finishes ? '' : `<section class="product-tech-inline" id="ficha-tecnica"><h2>Ficha técnica</h2>${specTables}${product.sourceUrl ? `<p class="small-note">${a(product.sourceUrl, 'Catálogo do fabricante ↗')}</p>` : ''}</section>`;
  const body = `<section class="product-intro" id="visao-geral"${finishes ? ' data-product-gallery' : ''}><div class="container">${breadcrumbs(crumbs)}<div class="product-hero-grid${manufacturerSheet ? ' product-hero-grid--with-sheet' : ''}">${finishes ? `<div class="product-media-column">${productGallery(product, true).replace(' data-product-gallery','')}${finishes}</div>` : `<div class="product-media-column">${productGallery(product)}${technicalBelowImage}</div>`}<div class="product-summary${overviewByActions ? ' product-summary--equipment' : ''}"><span class="eyebrow">${passenger ? 'Microcarro elétrico' : esc(category.name)}</span><h1>${esc(product.name)}</h1><p class="product-lead">${esc(product.shortDescription)}</p><p class="detail-price"><span class="detail-price-label">${product.price?.amount != null ? 'Preço anunciado · IVA incluído' : 'Preço'}</span>${price}</p>${stockNote}${product.commercialNote ? `<p class="price-note">${esc(product.commercialNote)}</p>` : ''}
    ${passenger ? specDisplay(highlights).replace('spec-table', 'summary-specs') : !manufacturerSheet && summaryEntries.length ? `<dl class="summary-specs">${summaryEntries.slice(0, 4).map(specRow).join('')}</dl>` : ''}
    ${!manufacturerSheet && product.keyFeatures.length ? `<ul class="product-feature-list">${product.keyFeatures.slice(0, 4).map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
    <div class="actions product-purchase-actions">${enquiry(type, product, passenger ? "Marcar test drive" : cta)}${passenger ? a("/contactos/?tipo=produto&campanha=natal-2026&produto="+product.slug+"#enquiry-form","Pedir reserva de Natal","button button-outline") : ""}${!['produto','orcamento'].includes(type) ? enquiry('produto', product, 'Pedir proposta', 'button button-outline') : ''}${category.id === 'urban' ? enquiry('financiamento', product, 'Solicitar financiamento', 'button button-outline') : ''}<a class="button button-outline" href="https://wa.me/${business.phoneHref.replace(/\D/g, '')}?text=${encodeURIComponent(`Olá, gostaria de informações sobre ${product.name}.`)}">Falar no WhatsApp</a>${dynamic && (manufacturerSheet || overviewByActions) ? `<button class="button button-outline" type="button" data-favourite-product="${esc(product.id)}" aria-pressed="false">Guardar produto</button>` : ''}</div>
    ${passenger ? '<ul class="product-trust"><li>Condições de garantia na proposta</li><li>Carregamento em tomada doméstica</li><li>Acompanhamento Luzion</li></ul>' : ""}${offer}${renderSq4TechnicalPanel(product)}${product.slug === 'xiangyuan-sx-sq4' && detailSpecs.length ? `<details class="product-overview-note"><summary>Mais características do modelo</summary>${specTables}</details>` : ''}${manufacturerSheet ? "" : `${dynamic && !overviewByActions ? `<p><button class="button button-outline" type="button" data-favourite-product="${esc(product.id)}" aria-pressed="false">Guardar produto</button></p>` : ''}`}${overviewByActions ? compactOverview : ''}</div></div>${finishes ? `<div class="product-overview-below">${compactOverview}</div>` : ''}</div></section>

  ${finishes || overviewByActions ? '' : `<section class="section detail-body"><div class="container product-overview-below">${compactOverview}</div></section>`}
  ${manufacturerSheet && product.slug !== 'xiangyuan-sx-sq4' ? `<section class="section product-technical"><div class="container">${renderManufacturerSheet(product, manufacturerSheet)}${detailSpecs.length ? specTables : ""}</div></section>` : ""}
  ${product.variants?.length ? `<section class="section variant-section"><div class="container"><div class="section-heading"><span class="eyebrow">Versões</span><h2>Compare as configurações documentadas.</h2></div><div class="variant-grid">${product.variants.map(variant => `<article><h3>${esc(variant.name)}</h3><dl class="spec-table">${Object.entries(variant.specs).map(([key, value]) => `<div><dt>${esc(product.specLabels?.[key] || specificationLabels[category.id]?.[key] || key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></article>`).join('')}</div></div></section>` : ''}
  ${productVideo(product)}
  ${product.documentation.length ? `<section class="section"><div class="container"><h2>Documentação</h2>${product.documentationNote ? `<p class="documentation-note">${esc(product.documentationNote)}</p>` : ''}<ul>${product.documentation.map(doc => `<li>${a(documentUrl(doc.url), esc(doc.label))}</li>`).join('')}</ul></div></section>` : ''}
  ${Array.isArray(product.colours) && product.colours.length ? `<section class="section"><div class="container"><h2>Cores</h2><p>${product.colours.map(esc).join(', ')}</p></div></section>` : ''}${product.deliveryInfo ? `<section class="section"><div class="container"><h2>Entrega</h2><p>${esc(product.deliveryInfo)}</p></div></section>` : ''}${product.financing ? `<section class="section"><div class="container"><h2>Financiamento</h2><p>${esc(product.financing)}</p></div></section>` : ''}${product.warranty || (!manufacturerSheet && product.safety) ? `<section class="section"><div class="container"><h2>Garantia e segurança</h2>${product.warranty ? `<p>${esc(product.warranty)}</p>` : ''}${!manufacturerSheet && product.safety ? `<p>${esc(product.safety)}</p>` : ''}</div></section>` : ''}
  ${publishedProducts.some(p => p.categoryId === category.id && p.id !== product.id) ? `<section class="section"><div class="container"><h2>Produtos relacionados</h2><div class="products-grid">${publishedProducts.filter(p => p.categoryId === category.id && p.id !== product.id).slice(0, 3).map(productCard).join('')}</div></div></section>` : ''}
  <section class="section faq-section" id="perguntas-frequentes"><div class="container faq-grid"><div><span class="eyebrow">Perguntas frequentes</span><h2>Antes de decidir.</h2></div><div>${category.faqs.map(([q, answer]) => `<details><summary>${esc(q)}</summary><p>${esc(answer)}</p></details>`).join('')}<details><summary>Como funcionam a garantia e a assistência?</summary><p>As condições aplicáveis dependem do produto e da versão. Peça a documentação à equipa antes da compra.</p></details></div></div></section><section class="section category-cta"><div class="container"><h2>Quer saber mais sobre este produto?</h2><p>Fale connosco para confirmar disponibilidade, preço final e adequação à sua utilização.</p>${enquiry(type, product, cta)}</div></section><dialog class="image-dialog" id="image-dialog" aria-label="Imagem ampliada do produto"><button type="button" class="dialog-close" aria-label="Fechar imagem">Fechar ×</button>${productImage(product.images[0].src, product.images[0].alt)}</dialog>`;
  const productSchema = { '@context': 'https://schema.org', '@type': 'Product', name: product.name, description: product.shortDescription, image: product.images.map(item => canonical(encodeURI(item.src))), ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}), ...(product.manufacturer ? { manufacturer: { '@type': 'Organization', name: product.manufacturer } } : {}), sku: product.id, url: canonical(path) };
  if (product.price?.vatIncluded === true && product.price.amount != null && product.price.mode !== 'unavailable') {
    const offer = product.price.mode === 'from'
      ? { '@type':'AggregateOffer', lowPrice:product.price.amount }
      : { '@type':'Offer', price:product.price.amount };
    productSchema.offers = { ...offer, url:canonical(path), priceCurrency:'EUR' };
  }
  return layout({ path, title: product.seoTitle, description: product.seoDescription, body, bodyClass: "premium-home product-detail-page", assetsVersion: manufacturerSheet ? "?v=cores-luzion-2" : "", imageUrl: product.mainImage,
    structured: [breadcrumbData(crumbs), productSchema], trafficProduct:product.slug });
}

function renderForm({ businessForm = false, sandrine = false } = {}) {
  return `<form class="enquiry-form" id="enquiry-form" action="${enquiryEndpoint || 'https://api.web3forms.com/submit'}" method="post" novalidate>
    <input type="hidden" name="access_key" value="${esc(config.web3formsAccessKey)}"><input type="hidden" name="subject" value="Novo pedido do website Luzion"><input type="hidden" name="from_name" value="Website Luzion"><input type="hidden" name="email_to" value="${esc(business.email)}"><input type="hidden" name="source_page" id="source-page"><input type="hidden" name="categoria" id="form-category"><input type="hidden" name="product_id" id="form-product-id"><input type="checkbox" name="botcheck" class="honeypot" tabindex="-1" autocomplete="off" aria-hidden="true">
    ${sandrine ? '<input type="hidden" name="origem" value="sandrine"><div class="form-field"><label for="form-contact-preference">Como prefere ser contactado?</label><select id="form-contact-preference" name="preferencia_contacto"><option value="email">Por email</option><option value="telefone">Por telefone</option></select></div>' : ''}
    <div class="form-row"><div class="form-field"><label for="form-name">Nome <span aria-hidden="true">*</span></label><input id="form-name" aria-describedby="error-name" name="nome" autocomplete="name" required><span class="field-error" id="error-name"></span></div><div class="form-field"><label for="form-email">Email <span${sandrine ? ' id="sandrine-email-required"' : ''} aria-hidden="true">*</span></label><input id="form-email" aria-describedby="error-email" type="email" name="email" autocomplete="email" required><span class="field-error" id="error-email"></span></div></div>
    <div class="form-row"><div class="form-field"><label for="form-phone">Telefone${sandrine ? ' <span id="sandrine-phone-required" aria-hidden="true" hidden>*</span>' : ''}</label><input id="form-phone" aria-describedby="error-phone" type="tel" name="telefone" autocomplete="tel" inputmode="tel"><span class="field-error" id="error-phone"></span></div><div class="form-field"><label for="form-type">Tipo de pedido <span aria-hidden="true">*</span></label><select id="form-type" aria-describedby="error-type" name="tipo_pedido" required><option value="">Selecione</option><option value="informacao">Informações gerais</option><option value="produto">Informações sobre produto</option><option value="test-drive">Agendar test drive</option><option value="demonstracao">Pedir demonstração</option><option value="proposta"${businessForm ? ' selected' : ''}>Proposta comercial</option><option value="orcamento">Pedir orçamento</option><option value="financiamento">Pedir informações sobre financiamento</option><option value="entrega">Estimativa de entrega</option><option value="assistencia">Assistência técnica</option><option value="privacidade">Pedidos sobre dados pessoais</option><option value="aconselhamento">Pedir aconselhamento</option></select><span class="field-error" id="error-type"></span></div></div>
    <div class="form-row"><div class="form-field"><label for="form-category-select">Área de interesse</label><select id="form-category-select"><option value="">Ainda não sei</option>${categories.filter(category => category.navigation !== false).map(category => `<option value="${esc(category.id)}">${esc(category.name)}</option>`).join('')}</select></div><div class="form-field"><label for="form-product">Produto de interesse</label><select id="form-product" name="produto"><option value="">Ainda não sei</option>${publishedProducts.map(product => `<option value="${esc(product.slug)}" data-category="${esc(product.categoryId)}">${esc(product.name)}</option>`).join('')}</select></div></div>
    <div class="form-field"><label for="form-company">Empresa ou instituição <span class="optional">(opcional)</span></label><input id="form-company" name="empresa" autocomplete="organization"></div>
    <div class="form-row b2b-fields"${businessForm ? '' : ' hidden'}><div class="form-field"><label for="form-quantity">Quantidade prevista <span class="optional">(opcional)</span></label><input id="form-quantity" name="quantidade" type="number" min="1" inputmode="numeric"></div><div class="form-field"><label for="form-location">Localidade ou código postal <span class="optional">(opcional)</span></label><input id="form-location" name="localidade" autocomplete="postal-code"></div></div>
    <div class="form-field b2b-fields"${businessForm ? '' : ' hidden'}><label for="form-application">Aplicação prevista <span class="optional">(opcional)</span></label><input id="form-application" name="aplicacao" placeholder="Ex.: manutenção de terrenos municipais"></div>
    <div class="form-row date-fields" hidden><div class="form-field"><label for="form-date">Data preferida</label><input id="form-date" name="data_preferida" type="date"></div><div class="form-field"><label for="form-time">Horário preferido</label><select id="form-time" name="horario_preferido"><option value="">Sem preferência</option><option value="08:00">08:00</option><option value="09:00">09:00</option><option value="10:00">10:00</option><option value="11:00">11:00</option><option value="14:00">14:00</option><option value="15:00">15:00</option><option value="16:00">16:00</option><option value="17:00">17:00</option></select></div></div>
    <div class="delivery-fields" hidden><h3>Estimativa indicativa de entrega do microcarro</h3><p>O cálculo anterior do site usa distâncias médias por região e 1 € por quilómetro fora da área local. Não representa um orçamento de transporte nem se aplica a maquinaria ou outros produtos.</p><div class="form-row"><div class="form-field"><label for="delivery-postcode">Código postal de destino</label><input id="delivery-postcode" name="codigo_postal_entrega" inputmode="numeric" placeholder="0000-000" pattern="[0-9]{4}-[0-9]{3}"></div><button type="button" class="button button-outline" id="estimate-delivery">Calcular estimativa</button></div><output id="delivery-output" aria-live="polite"></output><a class="text-link delivery-request" href="#form-message">Pedir orçamento à equipa</a></div>
    <div class="form-field"><label for="form-message">Mensagem <span aria-hidden="true">*</span></label><textarea id="form-message" aria-describedby="error-message" name="mensagem" rows="5" required placeholder="Conte-nos o que procura e como pretende utilizar o produto. Não inclua dados de saúde."></textarea><span class="field-error" id="error-message"></span></div>
    ${dynamic && enquiryEndpoint ? '<div class="form-field"><label for="referral-code">Código de referência <span class="optional">(opcional)</span></label><input id="referral-code" name="codigo_referencia" maxlength="40" autocapitalize="characters" aria-describedby="referral-feedback"><button class="button button-outline" id="use-referral-code" type="button" hidden></button><span id="referral-feedback" role="status"></span></div><p><a id="enquiry-account-link" class="text-link" href="/account/" hidden>Entrar para acompanhar este pedido na sua conta</a></p>' : ''}
    <label class="consent-row"><input type="checkbox" id="form-privacy" aria-describedby="error-privacy" name="privacidade_confirmada" value="sim" required><span>Li a <a href="/politica-privacidade/">Política de Privacidade</a> e compreendo que os meus dados serão usados para responder a este pedido. <span aria-hidden="true">*</span></span></label><span class="field-error" id="error-privacy"></span>
    <label class="consent-row"><input type="checkbox" id="form-marketing" name="marketing" value="sim"><span>Quero receber novidades e comunicações comerciais da Luzion. <span class="optional">(opcional)</span></span></label>
    <p class="form-status" id="form-status" role="status" aria-live="polite"></p><button class="button button-primary submit-button" type="submit">Enviar pedido</button>
  </form>`;
}

const defaultBusinessSectors = [
  { slug: 'jardinagem-e-agricultura', title: 'Jardinagem e agricultura', description: 'Equipamentos de manutenção e gestão de vegetação para aplicações profissionais.', categoryId: 'garden', productSlugs: ['corta-relvas-amd'], situations: ['Manutenção de espaços verdes e terrenos', 'Gestão de vegetação em áreas de trabalho', 'Escolha do equipamento conforme o terreno e a largura de corte'] },
  { slug: 'autarquias', title: 'Autarquias', description: 'Soluções de mobilidade e manutenção para serviços locais.', categoryId: 'urban', productSlugs: ['xiangyuan-sq4-cargo-box', 'xiangyuan-sq4-pickup', 'corta-relvas-amd'], situations: ['Deslocações e tarefas de manutenção local', 'Transporte compacto de ferramentas e materiais', 'Manutenção de espaços verdes'] },
  { slug: 'construcao', title: 'Construção', description: 'Maquinaria compacta para projetos e equipas de obra.', categoryId: 'machinery', productSlugs: [], situations: ['Trabalhos em espaços com acesso limitado', 'Preparação e movimentação de materiais no terreno', 'Seleção de maquinaria conforme as dimensões da obra'] },
  { slug: 'aluguer-de-equipamentos', title: 'Empresas de Aluguer de Equipamentos', description: 'Adquira equipamentos profissionais para diversificar a sua frota de aluguer.', heroTitle: 'Expanda a sua frota de aluguer com equipamentos Luzion.', categoryId: 'machinery', coverImage: fallback.categories.find(category => category.id === 'machinery')?.gallery?.[2]?.src, productSlugs: ['corta-relvas-amd'], situations: ['Aquisição de equipamentos para expandir a frota', 'Comparação de modelos para diferentes utilizações', 'Planeamento da compra de várias unidades'], calculator: true },
  { slug: 'instituicoes', title: 'Instituições', description: 'Soluções de mobilidade pessoal de acordo com características documentadas.', categoryId: 'assisted', productSlugs: ['scooter-mobilidade-ms03'], situations: ['Mobilidade pessoal em percursos curtos', 'Comparação de dimensões e facilidade de transporte', 'Escolha da configuração adequada ao espaço de utilização'] },
  { slug: 'transporte-interno', title: 'Transporte interno', description: 'Opções de mobilidade compacta para necessidades operacionais.', categoryId: 'urban', productSlugs: ['xiangyuan-sq4-pickup', 'xiangyuan-sq4-cargo-box', 'xiangyuan-sq3-pickup'], situations: ['Movimentação de materiais em percursos curtos', 'Escolha entre caixa aberta e fechada', 'Comparação de dimensões, carga e autonomia da versão proposta'] }
];
const validSectorSlug = value => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value || '');
const safeSectorImage = value => typeof value === 'string' && (/^\/assets\/[a-zA-Z0-9_./% -]+$/.test(value) || /^\/media\/[a-f0-9-]+\/display\.webp$/.test(value));
const extraBusinessSectors = [
  ['seguranca-e-vigilancia','Segurança e vigilância'],['distribuicao-e-entregas','Distribuição e entregas'],['hotelaria-e-resorts','Hotelaria e resorts'],['campos-de-golfe','Campos de golfe'],['padarias-e-pastelarias','Padarias e pastelarias'],['farmacias','Farmácias'],['parques-de-campismo','Parques de campismo'],['industria-e-logistica','Indústria e logística'],['condominios','Condomínios'],['lares-e-centros-de-dia','Lares e centros de dia']
].map(([slug,title])=>({slug,title,description:'',categoryId:'urban',productSlugs:[],situations:[],published:false}));
const knownSectorSlugs=new Set([...defaultBusinessSectors,...extraBusinessSectors].map(sector=>sector.slug));
const customBusinessSectors=Object.keys(content).filter(key=>key.startsWith('sector:')).map(key=>key.slice(7)).filter(slug=>validSectorSlug(slug)&&!knownSectorSlugs.has(slug)).map(slug=>({slug,title:'',description:'',categoryId:'urban',productSlugs:[],situations:[],published:false}));
const businessSectors = [...defaultBusinessSectors,...extraBusinessSectors,...customBusinessSectors].map((sector,index)=>{
  const saved=content[`sector:${sector.slug}`];
  if (!saved || typeof saved!=='object') return {...sector,order:index};
  const strings=['title','description','heroTitle','heroDescription','seoTitle','seoDescription','ctaLabel'];
  const values=Object.fromEntries(strings.filter(key=>typeof saved[key]==='string').map(key=>[key,saved[key].slice(0,500)]));
  return {...sector,...values,coverImage:safeSectorImage(saved.coverImage)?saved.coverImage:sector.coverImage,
    productSlugs:Array.isArray(saved.productSlugs)?saved.productSlugs.filter(validSectorSlug).slice(0,12):sector.productSlugs,
    situations:Array.isArray(saved.situations)?saved.situations.filter(item=>typeof item==='string').map(item=>item.slice(0,300)).slice(0,8):sector.situations,
    faqs:Array.isArray(saved.faqs)?saved.faqs.filter(item=>Array.isArray(item)&&item.length===2&&item.every(value=>typeof value==='string')).slice(0,10):[],
    published:typeof saved.published==='boolean'?saved.published:sector.published!==false,
    calculator:typeof saved.calculator==='boolean'?saved.calculator:Boolean(sector.calculator),
    order:Number.isFinite(saved.order)?saved.order:index};
}).filter(sector=>sector.published!==false && sector.description && sector.productSlugs.length || defaultBusinessSectors.some(item=>item.slug===sector.slug)&&sector.published!==false).sort((a,b)=>a.order-b.order);
const sectorUrl = sector => `/empresas/${sector.slug}/`;
const sectorProducts = sector => sector.productSlugs.map(slug => publishedProducts.find(product => productIdentity(product) === productIdentity(slug))).filter(Boolean);
const sectorImage = sector => {
  const productImage = sectorProducts(sector)[0]?.mainImage;
  return sector.coverImage || (productImage && !isSupplierPhoto(productImage) ? productImage : null) || getCategory(sector.categoryId)?.image || fallback.categories.find(category => category.id === sector.categoryId)?.image;
};

function companiesPage() {
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Empresas' }];
  const hero = safeSectorImage(content.companies?.heroImage) ? content.companies.heroImage : '/assets/site/empresas-hero-pickup.png';
  const ctaImage = '/assets/Luzion-carros/luzion-red-city.jpeg';
  const leadProduct = publishedProducts.find(product=>product.subcategory==='microcarros');
  const equipment = [...new Map([leadProduct,...businessSectors.flatMap(sectorProducts)].filter(Boolean).map(product=>[product.slug,product])).values()];
  const landingSectorImage = sector => {
    const product = sectorProducts(sector)[0];
    return safeSectorImage(sector.coverImage) ? sector.coverImage : product ? catalogueCard(product).image : sectorImage(sector);
  };
  const icon = paths => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const advantages = [
    ['<path d="M3 6h12M3 6v12h18"/><path d="m6 9 5 5 4-4 5 5m0-4v4h-4"/>','Reduza custos operacionais'],
    ['<path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>','Mobilidade elétrica'],
    ['<path d="m12 2 5 3-5 3-5-3 5-3Zm-5 3v6l5 3 5-3V5M2 14l5-3 5 3-5 3-5-3Zm0 0v5l5 3 5-3m0-5 5-3 5 3-5 3-5-3Zm5 3v5l5-3v-5M7 17v5"/>','Soluções para várias unidades'],
    ['<path d="M4 13v-2a8 8 0 0 1 16 0v2M4 12H2v6h4v-6H4Zm16 0h2v6h-4v-6h2Zm0 6c0 3-3 4-6 4h-2"/>','Acompanhamento dedicado']
  ];
  const body = `<section class="companies-hero" aria-labelledby="companies-title">
    <div class="companies-hero-visual" ${mediaFrameAttributes(hero,{variant:'hero'})}>${image(hero,'Pickup elétrico verde em apoio a trabalhos de jardinagem numa rua','',true)}</div>
    <div class="container companies-hero-content">${breadcrumbs(crumbs)}
      <div class="companies-hero-copy"><span class="eyebrow">Luzion para empresas</span>
      <h1 id="companies-title">Mobilidade elétrica para o <span>seu negócio.</span></h1>
      <p>Veículos e soluções adaptadas à sua operação, com acompanhamento comercial personalizado.</p>
      <div class="actions"><button class="button button-primary" type="button" data-b2b-proposal>Pedir proposta comercial <span aria-hidden="true">→</span></button>${a('#setores','Explorar soluções <span aria-hidden="true">↓</span>','button button-outline')}</div></div>
    </div>
  </section>
  <section class="companies-advantages" aria-label="Vantagens para a sua empresa"><div class="container"><ul>${advantages.map(([paths,title])=>`<li>${icon(paths)}<span>${esc(title)}</span></li>`).join('')}</ul></div></section>
  <section class="section companies-sectors" id="setores"><div class="container"><div class="section-heading" data-companies-reveal><span class="eyebrow">Uma resposta para cada operação</span><h2>Soluções para cada <span>setor</span></h2></div>
    <div class="sector-grid">${businessSectors.map(sector=>`<a class="sector-card" href="${esc(sectorUrl(sector))}" data-b2b-sector-link="${esc(sector.slug)}" data-companies-reveal><span class="sector-card-media${sector.coverImage?' sector-card-editorial':''}">${landingSectorImage(sector)?image(landingSectorImage(sector),sector.title):''}</span><span class="sector-card-body"><strong>${esc(sector.title)}</strong><span class="sector-card-description">${esc(sector.description)}</span><span class="sector-card-link">Explorar soluções <span aria-hidden="true">→</span></span></span></a>`).join('')}</div>
  </div></section>
  <section class="section companies-equipment" id="equipamentos"><div class="container">
    <div class="companies-section-heading" data-companies-reveal><div><span class="eyebrow">Para o trabalho de todos os dias</span><h2>Equipamentos <span>Luzion</span></h2></div>${a('/produtos/','Ver catálogo completo <span aria-hidden="true">↗</span>','text-link')}</div>
    ${equipment.length ? `<div class="b2b-products-grid">${equipment.map(product=>businessProductCard(product,true)).join('')}</div><div id="b2b-comparison" class="b2b-comparison" hidden></div><script id="b2b-products-data" type="application/json">${json(equipment.map(product=>({slug:product.slug,name:product.name,specs:product.cardSpecs||product.specs,specLabels:product.specLabels})))}</script>` : '<p>Descreva a sua operação. A equipa Luzion ajuda a identificar os equipamentos e a disponibilidade.</p>'}
  </div></section>
  <section class="companies-final-cta" aria-labelledby="companies-cta-title">
    <div class="companies-cta-visual" ${mediaFrameAttributes(ctaImage)}>${image(ctaImage,'Microcarro Luzion vermelho para conhecer com a equipa comercial')}</div>
    <div class="container"><div class="companies-cta-copy" data-companies-reveal><span class="eyebrow">Da escolha ao acompanhamento</span><h2 id="companies-cta-title">Vamos encontrar a solução certa para o <span>seu negócio?</span></h2><p>Conte-nos o que precisa, a utilização e a quantidade pretendida. Confirmamos consigo a configuração, a disponibilidade e as condições.</p><button class="button button-primary" type="button" data-b2b-proposal>Falar com a equipa Luzion <span aria-hidden="true">→</span></button></div></div>
  </section>${businessProposal(null,true)}<script type="module" src="/assets/site/companies.mjs"></script>`;
  return layout({ path: '/empresas/', title: 'Soluções para empresas', description: 'Veículos elétricos e equipamentos Luzion para empresas e instituições. Explore soluções por setor e peça uma proposta comercial.', body, structured: [breadcrumbData(crumbs)], bodyClass:'b2b-page companies-landing' }).replace('</head>','<link rel="stylesheet" href="/assets/site/companies.css"></head>');
}

function businessProposal(sector = null, landing = false) {
  const form = renderForm({businessForm:true});
  const proposalForm = landing ? form.replace('id="enquiry-form"', 'id="enquiry-form" data-b2b-form="true"').replace('</form>','<input type="hidden" name="business_sector" id="form-business-sector"><input type="hidden" name="business_simulation" id="form-business-simulation"></form>') : form;
  return `<dialog class="b2b-proposal-dialog" id="b2b-proposal" aria-labelledby="b2b-proposal-title"><div class="b2b-proposal-head"><div><span class="eyebrow">Luzion para empresas</span><h2 id="b2b-proposal-title">Pedir proposta comercial</h2><p>Indique o que procura. A equipa confirma modelos, disponibilidade e condições.</p></div><button type="button" class="b2b-close" data-b2b-close aria-label="Fechar formulário">×</button></div>${proposalForm}</dialog><script type="module" src="/assets/site/business.mjs"></script>`;
}

function businessProductCard(product, compact = false) {
  const card=catalogueCard(product,{categoryName:getCategory(product.categoryId)?.name || ''});
  const specs=Object.entries(product.cardSpecs || product.specs || {}).filter(([,value])=>value).slice(0,3);
  return `<article class="b2b-product"><a href="${esc(productUrl(product))}" class="b2b-product-image">${productImage(card.image,card.alt)}</a><div class="b2b-product-copy"><h3>${a(productUrl(product),esc(product.name))}</h3><p>${esc(product.shortDescription || '')}</p>${compact !== true && specs.length?`<dl>${specs.map(([key,value])=>`<div><dt>${esc(product.specLabels?.[key] || specificationLabels[product.categoryId]?.[key] || key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`:''}<p class="b2b-product-price">${esc(card.price)}</p><div class="b2b-product-actions">${a(productUrl(product),'Ver produto','button button-outline')}<button type="button" class="button button-primary" data-b2b-proposal data-product="${esc(product.slug)}">Pedir proposta</button><label><input type="checkbox" data-b2b-compare value="${esc(product.slug)}"> Comparar</label></div></div></article>`;
}

function rentalCalculator() {
  return `<section class="section b2b-calculator" id="simulador"><div class="container"><div class="section-heading"><span class="eyebrow">Para empresas de aluguer</span><h2>Simule a utilização da sua futura frota.</h2><p>Introduza as suas próprias estimativas. As receitas de aluguer pertencem à sua empresa.</p></div><form id="b2b-calculator" class="b2b-calculator-grid"><label>Investimento por unidade (€)<input type="number" name="investment" min="0" step="0.01" inputmode="decimal" required></label><label>Número de unidades<input type="number" name="units" min="1" step="1" inputmode="numeric" required></label><label>Receita diária estimada por unidade (€)<input type="number" name="daily" min="0" step="0.01" inputmode="decimal" required></label><label>Dias de aluguer por mês<input type="number" name="days" min="0" max="31" step="1" inputmode="numeric" required></label><label>Despesas operacionais mensais (€)<input type="number" name="operating" min="0" step="0.01" inputmode="decimal" required></label><label>Manutenção mensal (€)<input type="number" name="maintenance" min="0" step="0.01" inputmode="decimal" required></label><div class="b2b-calculator-results" aria-live="polite"><p>Preencha os valores para ver a simulação.</p></div><p class="b2b-disclaimer">Simulação meramente indicativa, baseada nos valores introduzidos pelo utilizador. Os resultados não constituem uma garantia de rentabilidade.</p><label class="b2b-include"><input type="checkbox" id="b2b-include-calculation"> Incluir esta simulação no pedido de proposta</label><button type="button" class="button button-primary" data-b2b-proposal>Receber proposta para aquisição de equipamentos</button></form></div></section>`;
}

function sectorPage(sector) {
  const path = sectorUrl(sector);
  const category = getCategory(sector.categoryId);
  const products = sectorProducts(sector);
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Empresas', url: '/empresas/' }, { name: sector.title }];
  const heroImage=sector.slug==='construcao'?constructionPhotos.hero:sectorImage(sector);
  if(sector.slug==='transporte-interno') return layout({path,title:'Transporte interno para empresas',description:'Soluções elétricas compactas para transporte interno. Conheça os veículos Luzion SQ4 Pickup, SQ4 Cargo Box e SQ3 Pickup e peça uma proposta comercial.',
    body:renderTransportLanding({business,products,esc,image,breadcrumbs,proposal:businessProposal(sector,true).replace('href="/politica-privacidade/"','href="/privacidade/"')}),imageUrl:transportPhotos.hero,structured:[breadcrumbData(crumbs)],bodyClass:'b2b-page transport-landing'});
  if(sector.slug==='jardinagem-e-agricultura') {
    const product=products[0];
    const applications=[['espacos-verdes','Espaços verdes'],['gestao-vegetacao','Gestão de vegetação'],['terrenos-agricolas','Terrenos agrícolas']];
    const hero='/assets/jardinagem/amd-olival.png';
    const proposalButton='<button type="button" class="button button-primary" data-b2b-proposal>Pedir proposta comercial</button>';
    const whatsappUrl='https://wa.me/'+business.phoneHref.replace(/\D/g,'')+'?text='+encodeURIComponent('Olá, gostaria de uma proposta para equipamentos de jardinagem e agricultura.');
    const variantChoices=product?.variants?.length?'<fieldset class="garden-variants"><legend>Comparar larguras de corte</legend>'+product.variants.map((v,i)=>'<label><input type="checkbox" data-b2b-compare value="'+esc(product.slug+'-variant-'+i)+'"> '+esc(v.name)+'</label>').join('')+'</fieldset>':'';
    const featured=product?businessProductCard(product).replace(/<div class="b2b-product-copy">/, '<div class="b2b-product-copy"><dl class="garden-specs">'+[['Tração',product.specs.driveSystem],['Larguras de corte',product.specs.cuttingWidth],['Velocidade',product.specs.travelSpeed]].filter(([,v])=>v).map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>').replace(/<a([^>]*class="b2b-product-image"[^>]*)>[\s\S]*?<\/a>/,'<a$1>'+image('/assets/corta relvas/corta relvas e comando.png','Corta-relvas AMD e telecomando, ambos visíveis por inteiro')+'</a>'):'';
    const body='<link rel="stylesheet" href="/assets/site/garden-landing.css?v=1"><div class="garden-landing" data-b2b-sector="jardinagem-e-agricultura"><section class="garden-hero"><img src="'+hero+'" alt="Corta-relvas de rastos AMD num olival" fetchpriority="high"><div class="container garden-hero-copy"><h1>Jardinagem e agricultura</h1><p>Equipamentos para a manutenção de terrenos e espaços verdes</p><div class="actions">'+proposalButton+'<a class="garden-equipment-link" href="#equipamentos">Ver equipamentos →</a></div></div></section><section class="garden-applications"><div class="container"><h2>Aplicações</h2><div class="garden-application-grid">'+applications.map(([src,title])=>'<figure><img src="/assets/jardinagem/'+src+'.jpg" alt="'+esc(title)+'" loading="lazy"><figcaption>'+esc(title)+'</figcaption></figure>').join('')+'</div></div></section><section class="garden-featured" id="equipamentos"><div class="container"><h2>Equipamento em destaque</h2>'+featured+variantChoices+'<p class="garden-availability">Disponibilidade, configuração e condições comerciais sujeitas a confirmação pela equipa.</p><div id="b2b-comparison" class="b2b-comparison" hidden></div><script id="b2b-products-data" type="application/json">'+json(products.flatMap(p=>[{slug:p.slug,name:p.name,specs:p.cardSpecs||p.specs,specLabels:p.specLabels},...(p.variants||[]).map((v,i)=>({slug:p.slug+'-variant-'+i,name:v.name,specs:{...p.specs,...v.specs},specLabels:p.specLabels}))]))+'</script></div></section><section class="garden-proposal"><div class="container"><h2>Precisa de uma proposta para a sua empresa?</h2><div class="actions">'+proposalButton+'<a class="button button-outline" data-b2b-whatsapp href="'+esc(whatsappUrl)+'" target="_blank" rel="noopener">Falar por WhatsApp</a></div></div></section></div>'+businessProposal(sector,true);
    return layout({path,title:sector.title+' para empresas',description:sector.description,body,imageUrl:hero,structured:[breadcrumbData(crumbs)],bodyClass:'b2b-page garden-sector-page'});
  }
  if(sector.slug==='construcao') return layout({path,title:sector.title+' para empresas',description:sector.description+' Conheça os produtos Luzion e peça uma proposta para a sua empresa.',
    body:renderConstructionLanding({business,esc,image,breadcrumbs,heroImage,proposal:businessProposal(sector,true)}),imageUrl:heroImage || '/assets/site/car1-1200.png',structured:[breadcrumbData(crumbs)],bodyClass:'premium-home b2b-page construction-landing'});
  const whatsapp=business.whatsapp?`<a class="button button-outline" data-b2b-whatsapp href="https://wa.me/${esc(business.whatsapp)}?text=${encodeURIComponent(`Olá, gostaria de receber uma proposta comercial para aquisição de equipamentos destinados a ${sector.title.toLowerCase()}.`)}" target="_blank" rel="noopener">Falar por WhatsApp</a>`:'';
  const body = `<section class="section sector-detail" data-b2b-sector="${esc(sector.slug)}"><div class="container">${breadcrumbs(crumbs)}<div class="sector-detail-hero"><div><span class="eyebrow">Soluções para ${esc(sector.title.toLowerCase())}</span><h1>${esc(sector.heroTitle || sector.title)}</h1><p>${esc(sector.heroDescription || sector.description)}</p><div class="actions"><button class="button button-primary" type="button" data-b2b-proposal>${esc(sector.ctaLabel || (sector.calculator?'Pedir proposta para aquisição':'Pedir proposta comercial'))}</button>${a('#equipamentos','Ver equipamentos','button button-outline')}</div></div>${heroImage?`<div class="sector-detail-media" ${mediaFrameAttributes(heroImage,{position:'50% 50%'})}>${image(heroImage,`Equipamento Luzion para ${sector.title.toLowerCase()}`,'',true)}</div>`:''}</div>${sector.situations.length?`<div class="sector-detail-content"><div><span class="eyebrow">Aplicações</span><h2>Escolha a solução para a tarefa.</h2><p>A equipa ajuda a comparar modelos e a confirmar a configuração adequada à utilização prevista.</p></div><ul>${sector.situations.map(item=>`<li>${esc(item)}</li>`).join('')}</ul></div>`:''}</div></section><section class="section sector-products" id="equipamentos"><div class="container"><div class="section-heading"><span class="eyebrow">Catálogo Luzion</span><h2>${products.length?'Equipamentos a considerar para esta atividade.':'Vamos encontrar o equipamento adequado.'}</h2><p>Disponibilidade, configuração e condições comerciais sujeitas a confirmação pela equipa.</p></div>${products.length?`<div class="b2b-products-grid">${products.map(businessProductCard).join('')}</div><div id="b2b-comparison" class="b2b-comparison" hidden></div><script id="b2b-products-data" type="application/json">${json(products.map(product=>({slug:product.slug,name:product.name,specs:product.cardSpecs || product.specs,specLabels:product.specLabels})))}</script>`:`<p>Não há atualmente produtos publicados para esta aplicação. Descreva o projeto para receber uma resposta da equipa.</p>`}<p class="sector-category-link">${category?a(categoryUrl(category),`Explorar ${esc(category.name)} →`,'text-link'):a('/produtos/','Explorar todos os produtos →','text-link')}</p></div></section>${sector.calculator?rentalCalculator():''}${sector.faqs?.length?`<section class="section b2b-faq"><div class="container"><h2>Perguntas frequentes</h2>${sector.faqs.map(([question,answer])=>`<details><summary>${esc(question)}</summary><p>${esc(answer)}</p></details>`).join('')}</div></section>`:''}<section class="section sector-detail-cta"><div class="container"><h2>Precisa de uma proposta para a sua empresa?</h2><p>Indique a utilização e a quantidade pretendida. Confirmamos os produtos e as condições aplicáveis.</p><div class="actions"><button type="button" class="button button-primary" data-b2b-proposal>Pedir proposta comercial</button>${whatsapp}</div></div></section>${businessProposal(sector)}`;
  return layout({ path, title: sector.seoTitle || `${sector.title} para empresas`, description: sector.seoDescription || `${sector.description} Conheça os produtos Luzion e peça uma proposta para a sua empresa.`, body, imageUrl:heroImage || '/assets/site/car1-1200.png', structured: [breadcrumbData(crumbs)], bodyClass:'b2b-page' });
}

function aboutPage() {
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Sobre nós' }];
  const body = renderAboutLanding({business,esc,image,productImage});
  return layout({ path: '/sobre-nos/', bodyClass:'premium-home about-landing', title: 'Sobre nós', description: 'Conheça a Luzion: mobilidade urbana, jardinagem, maquinaria e mobilidade assistida com atendimento em Braga.', body, structured: [breadcrumbData(crumbs)] });
}

function assistancePage() {
  const crumbs = [{name:'Início',url:'/'},{name:'Apoio ao cliente'}];
  const form=renderSupportRequestForm({business,esc,products:publishedProducts,endpoint:enquiryEndpoint,accessKey:config.web3formsAccessKey});
  const body=renderSupportLanding({business,esc,image,form,chatEnabled:Boolean(supportChatEndpoint)});
  return layout({path:'/assistencia/',bodyClass:'premium-home support-landing',title:'Apoio ao cliente e assistência',description:'Assistência técnica, contactos e calculadora de poupança Luzion. Envie o seu pedido ou visite-nos em Ferreiros, Braga.',body,structured:[breadcrumbData(crumbs)]});
}

function contactPage() {
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Contactos' }];
  const body = `<section class="page-hero compact-hero contact-intro"><div class="container">${breadcrumbs(crumbs)}<span class="eyebrow">Contactos</span><h1>Vamos falar sobre o que precisa.</h1><p>Peça informações, agende um test drive ou envie uma questão à equipa Luzion.</p></div></section><section class="section contact-section"><div class="container contact-grid"><div><h2>Envie o seu pedido.</h2><p>Responderemos através dos contactos que indicar.</p>${renderForm({ sandrine: chatEnquiry })}</div><aside class="contact-aside"><h3>Contacto direto</h3><p><a href="tel:${esc(business.phoneHref)}">${esc(business.phone)}</a><br><a href="mailto:${esc(business.email)}">${esc(business.email)}</a></p><h3>Visite-nos</h3><address>${esc(business.address)}</address><p>${esc(business.hours)}</p></aside></div></section>`;
  return layout({ path: '/contactos/', assetsVersion: chatEnquiry ? '?v=sandrine-form' : '?v=cores-luzion-2', title: 'Contactos', description: 'Contacte a equipa Luzion para produtos, propostas, test drives e assistência. Loja em Ferreiros, Braga.', body, structured: [breadcrumbData(crumbs), organizationData()] });
}

function calculatorPage() {
  const crumbs = [{ name: 'Início', url: '/' }, { name: 'Mobilidade Urbana', url: '/mobilidade-urbana/' }, { name: 'Calculadora de poupança' }];
  const fields = [
    ['dailyDistance', 'Quilómetros por dia', 20, 1, 500, 1], ['daysPerMonth', 'Dias de utilização por mês', 22, 1, 31, 1],
    ['currentConsumption', 'Consumo atual (L/100 km)', 7, 0.1, 20, 0.1], ['fuelPrice', 'Preço do combustível (€/L)', 1.8, 0.01, 5, 0.01],
    ['electricityPrice', 'Preço da eletricidade (€/kWh)', 0.15, 0.01, 1, 0.01], ['electricConsumption', 'Consumo elétrico estimado (kWh/100 km)', 10, 0.1, 50, 0.1]
  ];
  const body = `<section class="page-hero compact-hero"><div class="container">${breadcrumbs(crumbs)}<span class="eyebrow">Mobilidade Urbana</span><h1>Calcule uma poupança estimada.</h1><p>Compare custos de energia com os valores que conhece. O resultado depende dos dados introduzidos e não representa uma poupança garantida.</p></div></section><section class="section"><div class="container calculator-layout"><form id="savings-calculator" class="calculator-form"><h2>Os seus dados</h2><div class="form-row">${fields.map(([id, label, value, min, max, step]) => `<div class="form-field"><label for="${id}">${label}</label><input id="${id}" type="number" required value="${value}" min="${min}" max="${max}" step="${step}" inputmode="decimal"></div>`).join('')}</div><p class="small-note">Valores iniciais ilustrativos. O consumo de 10 kWh/100 km é uma hipótese de cálculo, não uma especificação confirmada do veículo. Não inclui aquisição, manutenção, impostos ou carregamento público.</p><button class="button button-primary" type="submit">Calcular poupança</button><p id="calculator-error" class="field-error" role="alert"></p></form><aside class="calculator-results" id="calculator-results" aria-live="polite"><span class="eyebrow">Estimativa</span><h2>Os seus resultados</h2><dl><div><dt>Poupança mensal estimada</dt><dd id="moneySaved">—</dd></div><div><dt>Poupança anual estimada</dt><dd id="yearSavings">—</dd></div><div><dt>Custo atual por 100 km</dt><dd id="currentCost">—</dd></div><div><dt>Custo elétrico por 100 km</dt><dd id="luzionCost">—</dd></div></dl><p>Se o resultado for negativo, a utilização elétrica custa mais com os valores introduzidos.</p><div class="actions calculator-actions">${a('/contactos/?tipo=informacao&produto=xiangyuan-sx-sq4', 'Falar com a equipa', 'button button-primary')}${supportChatEndpoint ? '<button type="button" class="button button-outline" data-calculator-chat>Falar com a Marta</button>' : ''}${a('/produtos/xiangyuan-sx-sq4/', 'Ver microcarro', 'button button-outline')}</div></aside></div></section><script type="module" src="/assets/site/calculator.js"></script>`;
  return layout({ path: '/calculadora-poupanca/', title: 'Calculadora de poupança', description: 'Compare os custos estimados de combustível e eletricidade para a sua utilização urbana. Cálculo indicativo Luzion.', body, structured: [breadcrumbData(crumbs)] });
}

async function baseLegalCopy(kind) {
  const source = await readFile(join(root, `legalidades/${kind}.html`), 'utf8');
  const inner = source.match(/<div[^>]*>([\s\S]*)<\/div>\s*<\/section>/)?.[1];
  if (!inner) throw new Error(`Could not extract legal content from ${kind}`);
  return inner.replace(/<p[^>]*>\s*©\s*2025[\s\S]*?<\/p>/i, '').replace(/src="logo\.png"/g, 'src="/assets/logo.avif"');
}

const replacesLegal = block => block?.replaceLegal===true && block.blocks?.some?.(item=>item?.visible!==false && typeof item?.body==='string' && item.body.trim());

async function legalPage(kind, path, title, description) {
  const crumbs = [{ name: 'Início', url: '/' }, { name: title }];
  const copy = replacesLegal(content[kind]) ? '' : `<section class="section"><div class="container legal-copy">${await baseLegalCopy(kind)}</div></section>`;
  const body = `<section class="page-hero compact-hero"><div class="container">${breadcrumbs(crumbs)}<span class="eyebrow">Informação legal</span><h1>${esc(title)}</h1></div></section>${copy}`;
  return layout({ path, title, description, body, structured: [breadcrumbData(crumbs)] });
}

async function legalHub() {
  const title='Termos de utilização e cookies';
  const crumbs=[{name:'Início',url:'/'},{name:title}];
  async function section(id, heading, kind) {
    const block=content[id] || {};
    const copy=replacesLegal(block) ? '' : (await baseLegalCopy(kind)).replace(/<(\/?)(h2)>/g,'<$1h3>');
    return `<section class="section legal-section" id="${id}"><div class="container legal-copy"><h2>${heading}</h2>${copy}</div>${publishedSections(block)}</section>`;
  }
  const [terms,cookies]=await Promise.all([section('terms','Termos de utilização','terms'),section('cookies','Cookies e estatísticas','cookie-policy')]);
  const body=`<section class="page-hero compact-hero"><div class="container">${breadcrumbs(crumbs)}<h1>${title}</h1><nav class="actions" aria-label="Nesta página">${a('#terms','Termos de utilização','button button-outline')}${a('#cookies','Cookies e estatísticas','button button-outline')}${a('/politica-privacidade/','Política de Privacidade','text-link')}</nav></div></section>${terms}${cookies}`;
  return layout({path:legalHubPath,title,description:'Termos de utilização, cookies e estatísticas do website Luzion.',body,structured:[breadcrumbData(crumbs)],appendContent:false});
}

function legacyCookiePage() {
  return `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="robots" content="noindex,follow"><meta http-equiv="refresh" content="0;url=${cookiePolicyPath}"><link rel="canonical" href="${esc(canonical(legalHubPath))}"><title>Cookies e estatísticas | Luzion</title></head><body><main>${a(cookiePolicyPath,'Consultar os termos, cookies e estatísticas')}</main></body></html>`;
}

function portalPage(partner=false) {
  const path=partner?'/parceiros/':'/account/';
  const title=partner?'Parceiros Luzion':'A minha conta';
  return layout({path,title,description:partner?'Consulte os seus resultados de referência ou descarregue as encomendas que a Luzion partilhou consigo.':'Consulte os seus produtos guardados e pedidos.',
    body:`<section class="account-entry"><div class="container account-layout" data-portal="${partner?'partner':'customer'}"><div class="account-entry-card"><h1>${title}</h1><p role="status">A verificar sessão…</p><noscript>Ative JavaScript para entrar na sua conta.</noscript></div></div></section>`,
    noindex:true});
}

function notFoundPage() {
  return layout({ path: '/404.html', title: 'Página não encontrada', description: 'A página que procura não está disponível. Explore os produtos Luzion ou contacte-nos.', noindex: true, body: `<section class="page-hero not-found"><div class="container"><span class="eyebrow">404</span><h1>Esta página não foi encontrada.</h1><p>O endereço pode ter mudado. Continue a explorar o catálogo ou fale connosco.</p><div class="actions">${a('/produtos/', 'Explorar produtos', 'button button-primary')}${a('/contactos/', 'Contactar', 'button button-outline')}</div></div></section>` });
}

function sitemapFor(pages) {
const indexed = [...pages.keys()].filter(path => !path.endsWith('.html') && !pages.get(path).includes('content="noindex,follow"'));
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${indexed.map(path => `  <url><loc>${esc(canonical(path))}</loc></url>`).join('\n')}\n</urlset>\n`;
return { indexed, sitemap };
}

function partsPage(){
 const body=renderPartsCatalogue({parts:spareParts,unavailable:partsUnavailable,business,esc,breadcrumbs});
 return layout({path:'/pecas/',title:'Peças para Luzion SQ3 e SQ4',description:'Catálogo de peças Luzion SQ3 e SQ4 com referências, imagens e preços com IVA incluído. Encontre a peça e confirme a compatibilidade com a equipa em Braga.',body,bodyClass:'parts-catalogue-page'});
}
function routes() {
  const pages = new Map([
    ['/', home], ['/produtos/', cataloguePage], ['/empresas/', companiesPage],
    ['/sobre-nos/', aboutPage], ['/assistencia/', assistancePage], ['/contactos/', contactPage],
    ['/calculadora-poupanca/', calculatorPage], ['/404.html', notFoundPage]
  ]);
  for (const sector of businessSectors) pages.set(sectorUrl(sector), () => sectorPage(sector));
  for (const category of categories) {
    pages.set(categoryUrl(category), () => categoryPage(category));
    for (const subcategory of category.subcategories) {
      pages.set(`${categoryUrl(category)}${subcategory.slug}/`, () => categoryPage(category, subcategory));
    }
  }
  for (const product of publishedProducts) pages.set(productUrl(product), () => productPage(product));
  if (legacyMicrocar) pages.set(productUrl(legacyMicrocar), () => productPage(legacyMicrocar).replace('content="index,follow"','content="noindex,follow"'));
  if(dynamic) {
    pages.set('/account/',()=>portalPage());
    pages.set('/parceiros/',()=>portalPage(true));
  }
  pages.set('/politica-privacidade/', () => legalPage('privacy', '/politica-privacidade/', 'Política de Privacidade', 'Informação sobre o tratamento de dados pessoais pela Luzion.'));
  pages.set('/politica-cookies/', legacyCookiePage);
  pages.set('/privacidade/',()=> '<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="robots" content="noindex,follow"><meta http-equiv="refresh" content="0;url=/politica-privacidade/"><link rel="canonical" href="https://www.luzion.pt/politica-privacidade/"><title>Privacidade | Luzion</title></head><body><a href="/politica-privacidade/">Política de Privacidade</a></body></html>');
  pages.set(legalHubPath, legalHub);
  return pages;
}
async function getPages() {
  return new Map(await Promise.all([...routes()].map(async ([path, render]) => [path, await render()])));
}
return { getPages, routes, productPage, categoryPage, sitemapFor, notFoundPage };
}

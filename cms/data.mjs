import { publicVehicle, publicModelText } from '../assets/site/luzion-colours.mjs';
import { createClient } from '@supabase/supabase-js';
import { business, mainRoutes } from '../data/site.mjs';
import { categories as catalogueCategories } from '../data/catalogue.mjs';
import { xiangyuanSpecSheet } from '../data/xiangyuan-spec-sheets.mjs';
import { vendorConfig } from '../assets/site/vendor-config.mjs';
import { withStudioCover } from '../assets/site/product-studio.mjs';
import { isSupplierPhoto } from '../assets/site/supplier-photos.mjs';
import { vehiclePhotos } from '../assets/site/vehicle-configurations.mjs';
import {productVideos} from '../assets/site/product-videos.mjs';

export const safePath = value => typeof value === 'string' && /^\/(?!\/)[^\\<>\u0000-\u0020]+$/u.test(value);
export const safeLink = value => safePath(value) || (typeof value === 'string' && /^https:\/\/[^\s\\<>]+$/u.test(value));
export const fallbackImage = '/assets/site/product-fallback.svg';
const categoryCovers = new Map(catalogueCategories.flatMap(category => [
  [category.slug, category],
  ...category.subcategories.map(child => [category.slug + '/' + child.slug, child])
]));

export function dbClient(url, key, token) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(token ? { global: { headers: { Authorization: 'Bearer ' + token } } } : {})
  });
}

async function rows(db, table, columns = '*', order = 'id') {
  const result = [];
  for (let offset = 0; ; offset += 200) {
    const { data, error } = await db.from(table).select(columns).order(order).order(table === 'cms_specifications' ? 'key' : order).range(offset, offset + 199);
    if (error) throw new Error(table + ': ' + error.message);
    result.push(...data);
    if (data.length < 200) return result;
  }
}

export function productFromRow(row, root, leaf, definitions) {
  const data = row.data || {};
  const images = (Array.isArray(data.images) ? data.images : []).flatMap(image => {
    if(!image || typeof image!=='object') return [];
    const storage = typeof image.storagePath === 'string' && /^[a-f0-9-]+\/display\.webp$/.test(image.storagePath);
    const localImage=typeof image.src==='string' && safePath(image.src.replaceAll(' ','%20'));
    const src = storage ? '/media/' + image.storagePath : localImage ? image.src : null;
    const thumbnailSrc = storage && /^[a-f0-9-]+\/thumb\.webp$/.test(image.thumbnailPath) ? '/media/' + image.thumbnailPath : null;
    const scale = Math.round(Math.max(60, Math.min(100, Number(image.scale) || 100)) / 10) * 10;
    const position=value=>Math.round(Math.max(0,Math.min(100,Number.isFinite(value)?value:50))/10)*10;
    return src && typeof image.alt === 'string' ? [{ src, alt: image.alt, thumbnailSrc, scale,
      crop:image.fit==='cover',x:position(image.x),y:position(image.y) }] : [];
  });
  if (!images.length) images.push({ src: fallbackImage, alt: 'Fotografia indisponível' });
  const price = { mode: row.price_mode, vatIncluded: row.vat_included,
    amount: row.price_mode === 'promotion' ? row.promotional_price : ['fixed','from'].includes(row.price_mode) ? row.price : null };
  const labels = Object.fromEntries(definitions.map(item => [item.key, item.label]));
  const specs = Object.fromEntries(Object.entries(data.specs || {}).filter(([key]) => Object.hasOwn(labels, key)).map(([key,value]) => {
    const definition = definitions.find(item => item.key === key);
    const display = typeof value === 'boolean' ? value ? 'Sim' : 'Não' : Array.isArray(value) ? value.join(definition.value_type === 'range' ? ' – ' : ', ') : String(value);
    return [key, display + (definition.unit ? ' ' + definition.unit : '')];
  }));
  // Keep the public range of the Luzion urban models within the confirmed 100 km limit,
  // including records created before the corrected catalogue was published.
  const confirmedRange = xiangyuanSpecSheet({ slug: row.slug, categoryId: root.id })?.range;
  if (confirmedRange === 'Até 100 km' && Object.hasOwn(specs, 'range')) {
    specs.range = 'Até 100 km, conforme a configuração Luzion';
  }
  const cards = definitions.filter(item => item.card && Object.hasOwn(specs,item.key)).map(item => [item.key,specs[item.key]]);
  const product = withStudioCover({
    ...data, id: row.id, slug: row.slug, name: row.name, model: row.model, status: row.status,
    categoryId: root.id, subcategory: leaf === root ? null : leaf.route,
    additionalSubcategories: Array.isArray(data.additionalSubcategories) ? data.additionalSubcategories : [],
    price, featured: row.featured, availability: row.availability,
    stockStatus: Number(row.stock_quantity)>0?'Em stock':null,
    mainImage: images[0].src, images, specs, specLabels: labels,
    specGroups: Object.fromEntries(definitions.map(item => [item.key,item.group_name])),
    filters: definitions.filter(item => item.filterable && Object.hasOwn(specs,item.key)).map(item=>item.key),
    compareKeys: definitions.filter(item => item.comparable && Object.hasOwn(specs,item.key)).map(item=>item.key),
    ...(cards.length ? { cardSpecs: Object.fromEntries(cards) } : {}),
    shortDescription: data.shortDescription || '', description: data.description || '',
    seoTitle: typeof data.seoTitle==='string' && data.seoTitle ? data.seoTitle : row.name + ' | Luzion',
    seoDescription: typeof data.seoDescription==='string' ? data.seoDescription : typeof data.shortDescription==='string' ? data.shortDescription : '',
    keyFeatures: Array.isArray(data.keyFeatures) ? data.keyFeatures : [],
    applications: Array.isArray(data.applications) ? data.applications : [],
    variants: Array.isArray(data.variants) ? data.variants.filter(variant => variant?.specs) : [],
    documentation: Array.isArray(data.documentation) ? data.documentation.filter(item => safeLink(item?.url) && !isSupplierPhoto(item.url)) : [],
    videoUrl: /^https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/[\w-]+$/.test(data.videoUrl) ? data.videoUrl : null,
    videos:productVideos(data.videos),
    sourceUrl: safeLink(data.sourceUrl) ? data.sourceUrl : null
  });
  const publicImages = product.images.filter(image => !isSupplierPhoto(image.src));
  if (publicImages.length === product.images.length) return product;
  const gallery = publicImages.length ? publicImages : vehiclePhotos(product.slug, product.name) ?? [
    { src: fallbackImage, alt: 'Fotografia indisponível' }
  ];
  return { ...product, images: gallery, mainImage: gallery[0].src,
    mediaNote: 'As vistas do catálogo são ilustrativas.' };
}

export async function loadSite(db) {
  const [categoryRows, productRows, definitions, settings, pages] = await Promise.all([
    rows(db,'cms_categories'), rows(db,'cms_products'), rows(db,'cms_specifications','*','category_id'),
    rows(db,'cms_settings'), rows(db,'cms_pages','id,title,published')
  ]);
  if (!settings.some(row => row.id === 'business')) throw new Error('CMS seed has not been applied');
  const order = (a,b) => a.display_order-b.display_order || a.id.localeCompare(b.id);
  const fields = definitions.sort((a,b) => a.display_order-b.display_order || a.key.localeCompare(b.key));
  const map = new Map(categoryRows.filter(row => row.status === 'published').map(row => [row.id, row]));
  function attach(row) {
    if (row.route) return row;
    const parent = map.get(row.parent_id);
    row.route = parent ? attach(parent).route + '/' + row.slug : row.slug;
    row.root = parent ? parent.root : row;
    return row;
  }
  for (const row of map.values()) attach(row);
  const categoryData = row => {
    const image = /^[a-f0-9-]+\/display\.webp$/.test(row.data.imageStoragePath)
      ? '/media/' + row.data.imageStoragePath : safePath(row.data.image) ? row.data.image : null;
    const cover = categoryCovers.get(row.route);
    const publicCover = isSupplierPhoto(image)
      ? { image: cover?.image ?? null, imageAlt: cover?.imageAlt, imageNote: cover?.imageNote }
      : { image };
    return {
      ...row.data, id: row.id, slug: row.root === row ? row.slug : row.route.slice(row.root.route.length + 1),
      name: row.name, navigation: row.navigation, homepage: row.homepage, path: '/' + row.route + '/',
      ...publicCover,
      applications: Array.isArray(row.data.applications) ? row.data.applications : [],
      faqs: Array.isArray(row.data.faqs) ? row.data.faqs.filter(item => Array.isArray(item)) : [],
      gallery: Array.isArray(row.data.gallery) ? row.data.gallery.filter(item => safePath(item?.src) && !isSupplierPhoto(item.src)) : [],
      resources: Array.isArray(row.data.resources) ? row.data.resources.filter(item => safeLink(item?.url) && !isSupplierPhoto(item.url)) : []
    };
  };
  const categories = [...map.values()].filter(row => !row.parent_id).sort(order).map(row => ({
    ...categoryData(row), subcategories: [...map.values()].filter(child => child.root === row && child !== row).sort(order).map(categoryData)
  }));
  const publishedProducts = productRows.filter(row => row.status === 'published' && map.has(row.category_id)).sort(order).map(row => {
    const leaf = map.get(row.category_id);
    let current=leaf;
    while(!current.template_id && map.has(current.parent_id)) current=map.get(current.parent_id);
    const template = current.template_id || current.id;
    return publicVehicle(productFromRow(row, leaf.root, { ...leaf, route: leaf.route.slice(leaf.root.route.length + 1) }, fields.filter(field => field.category_id === template)));
  });
  for (const category of categories) {
    for (const section of [category,...category.subcategories]) {
      for (const key of ['description','introduction','seoTitle','seoDescription']) {
        if (key in section) section[key]=publicModelText(section[key]);
      }
    }
  }
  // Root-level products have no subcategory.
  for (const product of publishedProducts) if (!product.subcategory) product.subcategory = null;
  const stored = settings.find(row => row.id === 'business').data;
  const businessValues = { ...business };
  for (const key of ['name','brand','strapline','streetAddress','postalArea','hours','phone','phoneHref','email','mapCoordinates']) {
    if (typeof stored[key] === 'string') businessValues[key] = stored[key];
  }
  if(typeof stored.footerNote==='string') businessValues.footerNote=stored.footerNote.slice(0,600);
  const whatsapp=typeof stored.whatsapp==='string'?stored.whatsapp.replace(/[\s()-]/g,''):'';
  if(/^\+?[1-9]\d{7,14}$/.test(whatsapp)) businessValues.whatsapp=whatsapp.replace('+','');
  for(const [key,host] of [['instagram','instagram.com'],['facebook','facebook.com'],['tiktok','tiktok.com']]) {
    if(typeof stored[key]!=='string') continue;
    try {
      const link=new URL(stored[key]);
      if(link.protocol==='https:' && !link.username && !link.password && [host,'www.'+host].includes(link.hostname)) businessValues[key]=link.href;
    } catch { /* Invalid social links are not rendered. */ }
  }
  if (!/^[\d+ ]+$/.test(businessValues.phoneHref)) businessValues.phoneHref = business.phoneHref;
  if (!/^[^\s:/@]+@[^\s:/@]+$/.test(businessValues.email)) businessValues.email = business.email;
  if (!/^-?[\d.]+,-?[\d.]+$/.test(businessValues.mapCoordinates)) businessValues.mapCoordinates = business.mapCoordinates;
  businessValues.address = businessValues.streetAddress + ', ' + businessValues.postalArea;
  return { categories, publishedProducts, business: businessValues, vendors:vendorConfig(stored.integrations),
    mainRoutes: Array.isArray(stored.mainRoutes) ? stored.mainRoutes.filter(item => Array.isArray(item) && safePath(item[0])) : mainRoutes,
    content: Object.fromEntries(pages.map(page => [page.id, page.published])),
    specificationLabels: Object.fromEntries(categories.map(category => [category.id, Object.fromEntries(fields.filter(field => field.category_id === category.id).map(field => [field.key,field.label]))]))
  };
}

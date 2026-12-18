import { readdir, readFile } from 'node:fs/promises';
import { createRenderer, searchOrigin } from './render-site.mjs';
import { models, paintColours, roofFinishes, paintPhotoFor, cabins, wheels } from '../assets/site/vehicle-configurations.mjs';
import { products, categories } from '../data/catalogue.mjs';

const root = new URL('../',import.meta.url);
const files = new Set((await readdir(new URL('assets/',root),{recursive:true})).map(file=>'/assets/'+file.replaceAll('\\','/')));
const checked = new Set();
const broken = new Set();
function asset(raw,base = '/') {
  const url = new URL(raw,searchOrigin+base);
  if (url.origin !== searchOrigin || !url.pathname.startsWith('/assets/')) return;
  const path = decodeURIComponent(url.pathname);
  checked.add(path);
  if (!files.has(path)) broken.add(path);
}
for (const slug of Object.keys(models)) {
  for (const colour of paintColours) for (const roof of roofFinishes) {
    for (const second of [false,true]) asset(paintPhotoFor(slug,colour.id,second,roof.id));
  }
}
for (const {src} of [...cabins,...wheels]) asset(src);
JSON.stringify([products,categories],(_,value)=>{
  if (typeof value==='string' && value.startsWith('/assets/')) asset(value);
  return value;
});
for (const file of files) {
  if (!file.endsWith('.css')) continue;
  const css = await readFile(new URL(file.slice(1),root),'utf8');
  for (const [,src] of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) asset(src,file);
}
for (const dynamic of [false,true]) {
  const renderer = createRenderer({ dynamic, enquiryEndpoint:dynamic?'/api/enquiries':null });
  const pages = await renderer.getPages();
  const {indexed} = renderer.sitemapFor(pages);
  const titles = new Set();
  for (const [path,html] of pages) {
    for (const [,raw] of html.matchAll(/(?:src|href|poster|content)="((?:https:\/\/www.luzion.pt)?\/[^"]*)"/g)) {
      const url = new URL(raw.replaceAll('&amp;','&'),searchOrigin);
      asset(url.href);
      if (url.pathname.endsWith('/') && !pages.has(url.pathname) && !['/admin/','/account/','/parceiros/'].includes(url.pathname)) broken.add(url.pathname);
    }
    for (const [,set] of html.matchAll(/srcset="([^"]+)"/g)) for (const src of set.split(',')) asset(src.trim().split(/\s+/)[0]);
    if (!indexed.includes(path)) continue;
    const title = html.match(/<title>(.+?)<\/title>/)?.[1];
    if (!title || titles.has(title)) broken.add('title '+path);
    titles.add(title);
    if (!html.includes('rel="canonical" href="'+searchOrigin+path+'"') || !html.includes('property="og:image"') || !/name="description" content="[^"]+"/.test(html)) broken.add('SEO '+path);
    const schemas = [...html.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)].map(m=>JSON.parse(m[1]));
    if (!schemas.some(s=>s.address?.postalCode==='4700-112')) broken.add('Stand '+path);
    if (/^\/produtos\/.+/.test(path) && !schemas.some(s=>s['@type']==='Product')) broken.add('Product '+path);
  }
  console.log(dynamic?'CMS (catálogo local)':'Estático',indexed.length);
}
console.log(checked.size,'assets,',broken.size,'problemas');
if (broken.size) { console.error([...broken].slice(0,30)); process.exitCode=1; }

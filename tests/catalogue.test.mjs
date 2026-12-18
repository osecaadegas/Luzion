import test from 'node:test';
import assert from 'node:assert/strict';
import {createRenderer} from '../scripts/render-site.mjs';
import {publishedProducts} from '../data/catalogue.mjs';

async function catalogue(products){
  const renderer=createRenderer({dynamic:true,publishedProducts:products});
  const html=await renderer.routes().get('/produtos/')();
  const data=html.match(/data-catalogue="([^"]+)"/)[1];
  return JSON.parse(data.replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&amp;','&'));
}

test('Catálogo inclui a escavadora uma única vez e preserva os produtos do CMS',async()=>{
  const {items}=await catalogue(publishedProducts);
  assert.equal(items.filter(p=>p.slug==='mini-escavadora').length,1);
  assert.ok(items.some(p=>p.slug==='xiangyuan-triciclo-lazer'));
  assert.ok(items.every(p=>p.image && p.url));
  assert.equal(items.find(p=>p.slug==='mini-escavadora').amount,null);
});
test('Stock confirmado e preço com IVA no catálogo',async()=>{
  const model=publishedProducts.find(p=>p.slug==='raider-s4');
  const {items}=await catalogue([{...model,stockStatus:'Em stock'}]);
  assert.equal(items[0].stock,true);
  assert.match(items[0].price,/IVA incluído/);
  assert.equal(items[1].stock,false);
});
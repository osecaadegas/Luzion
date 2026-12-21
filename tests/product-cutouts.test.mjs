import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publishedProducts } from '../data/catalogue.mjs';
import { catalogueCard,productCutout } from '../assets/site/product-card.mjs';
import {productImageMasks} from '../assets/site/product-image-masks-data.mjs';
import {applyProductImageMask,productImageMask,productMaskStyle} from '../assets/site/product-image-mask.mjs';
import { vehicleGalleryImages } from '../scripts/render-vehicle-configurator.mjs';
import { createRenderer } from '../scripts/render-site.mjs';
import { productPhoto } from '../src/components/productPhoto.js';
import {anglesFor,paintPhotoFor,models,finishesFor,paletteFor} from '../assets/site/vehicle-configurations.mjs';
import {luzionColours} from '../assets/site/luzion-colours.mjs';
import {repairSq3EditorGallery} from '../scripts/repair-sq3-editor-images.mjs';

test('every configured colour, model, roof and view has its own valid transparency presentation',()=>{
  const paths=new Set();
  for(const slug of Object.keys(models))for(const finish of finishesFor(slug))for(const paint of paletteFor(slug,finish.id)){
    for(const second of [false,true]){
      const source=paintPhotoFor(slug,paint.id,second,finish.id);
      if(source)paths.add(source);
    }
  }
  assert.ok(paths.size>=1200);
  for(const source of paths){
    if(source.includes('/cargo-refrigerado/')) {
      const photo=readFileSync(new URL('../'+source.slice(1),import.meta.url));
      assert.equal(photo.subarray(0,2).toString('hex'),'ffd8');
      continue; // Supplied studio JPEGs retain their original backgrounds.
    }
    const mask=productImageMask(source);
    if(!mask){assert.ok(source.endsWith('-transparent.png'),'Missing transparency: '+source);continue;}
    assert.ok(productMaskStyle(source).includes('mask-size:contain'));
    assert.equal(productImageMask(encodeURI(source)),mask);
  }
  for(const mask of new Set(Object.values(productImageMasks))){
    const png=readFileSync(new URL('../'+mask.slice(1),import.meta.url));
    assert.equal(png.subarray(1,4).toString(),'PNG');
    assert.equal(png[25],4,'Mask must have a separate alpha channel: '+mask);
  }
});

test('gallery masks follow the selected image and clear for transparent originals',()=>{
  const source=paintPhotoFor('xiangyuan-sq4-pickup','15',false,'luzion');
  const image={style:{}};
  applyProductImageMask(image,source);
  assert.ok(image.style.maskImage.includes(productImageMask(source)));
  assert.equal(image.style.objectFit,'contain');
  applyProductImageMask(image,productCutout('luzion-tres-rodas'));
  assert.equal(image.style.maskImage,'');
  assert.equal(productMaskStyle('/assets/an-unregistered-banner.jpg'),'');
  assert.equal(productImageMask('%invalid'),null);
});

test('a replacement cover does not inherit cropping from a different CMS photograph',()=>{
  const product=publishedProducts.find(item=>item.slug==='xiangyuan-sq4-pickup');
  const card=catalogueCard({...product,images:[{src:'/assets/original.jpg',scale:180,crop:true,x:10,y:90}]});
  assert.equal(card.scale,100);
  assert.equal(card.crop,false);
  assert.equal(card.x,50);
  assert.equal(card.y,50);
});

test('SQ3 editor repair replaces the stored broken references without losing photographs or framing',()=>{
  const names=['blue-front','blue-side','green-front','green-rear'];
  const source={description:'Preservar',specs:{motorPower:'3000 W'},images:names.map((name,index)=>({
    src:'/assets/manufacturer/xiangyuan/aera-sq3-'+name+'.png',alt:'Original '+index,x:40,y:60,fit:'contain',scale:90
  }))};
  source.mainImage=source.images[2].src;
  const original=structuredClone(source);
  const repaired=repairSq3EditorGallery(source,'now');
  assert.equal(repaired.images.length,4);
  assert.equal(repaired.mainImage,repaired.images[2].src);
  for(const image of repaired.images){
    assert.equal(image.x,40);assert.equal(image.y,60);assert.equal(image.scale,90);assert.equal(image.fit,'contain');
    const png=readFileSync(new URL('../'+image.src.slice(1),import.meta.url));assert.equal(png[25],6);
  }
  assert.deepEqual(repaired.imageReferenceRepairHistory[0].previousImages,original.images);
  assert.deepEqual(repaired.specs,source.specs);
  assert.equal(repaired.description,source.description);
  assert.deepEqual(source,original);
  assert.equal(repairSq3EditorGallery(repaired),null);
});

test('SQ3 gallery and initial paint use matching transparent three-wheel views',()=>{
  const views=anglesFor('luzion-tres-rodas');
  assert.equal(views.length,3);
  assert.equal(views[0].src,productCutout('luzion-tres-rodas'));
  assert.equal(paintPhotoFor('luzion-tres-rodas','3',false,'luzion'),views[0].src);
  assert.ok(views[0].src.includes('/sq3/'));
  for(const view of views){
    const file=readFileSync(new URL('../'+view.src.slice(1),import.meta.url));
    assert.equal(file.subarray(1,4).toString(),'PNG');
    assert.equal(file[25],6,view.src);
  }
  for(const colour of luzionColours){
    assert.ok(readFileSync(new URL('../'+paintPhotoFor('luzion-tres-rodas',colour.id,false,'luzion').slice(1),import.meta.url)).length>0);
  }
});

test('a renamed SQ3 URL retains its gallery, configurator, confirmed data and CRM artwork',()=>{
  const original=publishedProducts.find(item=>item.id==='luzion-tres-rodas');
  const product={...original,slug:'sx-sq3'};
  const page=createRenderer({dynamic:true}).productPage(product);
  assert.equal(productCutout(product),productCutout(original));
  assert.equal(productCutout(product.slug),productCutout(original));
  assert.match(page,/data-vehicle-config="sx-sq3"/);
  for(const view of anglesFor(product.slug))assert.ok(page.includes(view.src));
  assert.ok(page.includes('produto=sx-sq3'));
  assert.ok(page.includes('3 000 W'));
  const image={addEventListener(){}};
  productPhoto(image,null,{...product,data:{}},{canSign:true});
  assert.equal(image.src,productCutout(original));
});

test('CRM product images prefer alpha artwork over local, public and private Storage photos', () => {
  for(const product of publishedProducts.filter(item=>item.slug!=='luzion-microcarro-eletrico')) {
    for(const status of ['published','draft']) {
      let signingCalls=0;
      const db={storage:{from(){signingCalls++;throw new Error('Approved cutouts must not access Storage');}}};
      const image={addEventListener(){},isConnected:true};
      productPhoto(image,db,{...product,status,data:{images:[{src:'/assets/opaque-original.jpg',storagePath:'private/display.webp'}]}},{canSign:true,decorative:false});
      assert.equal(image.src,productCutout(product.slug),product.slug);
      assert.equal(image.alt,product.name);
      assert.equal(signingCalls,0);
    }
  }
});

test('CRM preserves signed access and failure fallback for products without approved artwork', async () => {
  const listeners={};
  const image={isConnected:true,addEventListener(name,fn){listeners[name]=fn;}};
  const db={storage:{from(bucket){assert.equal(bucket,'luzion-derivatives');return {createSignedUrl:async(path,ttl)=>{
    assert.equal(path,'private/display.webp');assert.equal(ttl,300);return{data:{signedUrl:'https://example.com/signed-photo'}};
  }};}}};
  productPhoto(image,db,{slug:'new-private-product',name:'Novo produto',status:'draft',data:{images:[{storagePath:'private/display.webp'}]}},{canSign:true});
  await Promise.resolve();
  assert.equal(image.src,'https://example.com/signed-photo');
  listeners.error();
  assert.equal(image.src,'/assets/site/product-fallback.svg');
});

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
      assert.match(html,/class="product-media-column"/);
      if (!anglesFor(product.slug)) assert.ok(html.indexOf('id="ficha-tecnica"') < html.indexOf('class="product-summary'),product.slug);
      const overview = html.match(/<section class="product-overview-card"[\s\S]*?<\/section>/)[0];
      assert.ok(overview.includes(product.applications[0] || 'Especificações principais'));
      if (!anglesFor(product.slug)) {
        assert.ok(!overview.includes('Carta AM a partir dos 16 anos'));
        assert.ok(!overview.includes('data-product-selection'));
      } else assert.ok(overview.includes('data-product-selection'));
    }
  }
});

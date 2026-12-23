import test from 'node:test';
import assert from 'node:assert/strict';
import {publishedParts,publicPart,safePartImage,loadPublicPartImage,loadPublicParts} from '../cms/public-parts.mjs';
import {partCompatibility} from '../assets/site/parts-data.mjs';
import {createRenderer} from '../scripts/render-site.mjs';
test('public parts expose retail prices with VAT and no supplier or cost fields',()=>{
 const row={...publishedParts[0],retail_price:100,price:12,supplier_id:'private',image:'parts/catalogue/photo.jpg'};
 const result=publicPart(row);
 assert.equal(result.price,123);
 assert.deepEqual(Object.keys(result).sort(),['category','hasImage','id','name','price','reference']);
 assert.equal(publicPart({...row,id:'unpublished'}),null);
 assert.equal(publicPart({...row,active:false}),null);
 assert.equal(publicPart({...row,retail_price:null}).price,null);
 assert.ok(publishedParts.every(part=>Object.keys(part).every(key=>['id','reference','name','category','price','hasImage'].includes(key))));
});
test('SQ3 excludes wheels and steering while SQ4 supports every published part',()=>{
 for(const name of ['Roda dianteira','Pneu','Jante','Guiador','Volante','Coluna de direção','Peça para 4 rodas'])assert.deepEqual(partCompatibility({name,category:''}).models,['sq4']);
 assert.deepEqual(partCompatibility({name:'Cabo de bateria',category:'Baterias'}).models,['sq3','sq4']);
 assert.ok(publishedParts.every(part=>partCompatibility(part).models.includes('sq4')));
});
test('public image proxy rejects private paths and unpublished IDs before storage access',async()=>{
 for(const path of ['parts/../secret.jpg','parts/.private/a.jpg','private/a.jpg','https://example.com/a.jpg'])assert.equal(safePartImage(path),null);
 assert.equal(safePartImage('parts/catalogue/photo.jpg'),'parts/catalogue/photo.jpg');
 assert.equal(await loadPublicPartImage({from(){throw Error('must not query');}},'unpublished'),null);
});
test('public loader paginates and filters unpublished parts',async()=>{
 let calls=0;
 const service={from(){return {select(fields){assert.ok(!fields.split(',').includes('price'));return this;},eq(){return this;},order(){return this;},async range(start){calls++;return {data:start===0?Array.from({length:200},()=>({...publishedParts[0],retail_price:10})): [{id:'unpublished',retail_price:10}]};}};}};
 const parts=await loadPublicParts(service);assert.equal(calls,2);assert.equal(parts.length,200);assert.equal(parts[0].price,12.3);
});
test('catalogue renders all references with honest missing image and price states',async()=>{
 const page=await createRenderer().routes().get('/pecas/')();
 assert.ok(page);
 assert.equal((page.match(/data-part data-reference=/g)||[]).length,256);
 assert.equal((page.match(/Imagem por disponibilizar/g)||[]).length,45);
 assert.equal((page.match(/Sob consulta/g)||[]).length,6);
 assert.match(page,/confirmar versão para SQ3/);
 assert.doesNotMatch(page,/luzion-procurement|supplier_id|retail_price/);
});

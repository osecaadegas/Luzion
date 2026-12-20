import {writeFile,mkdir} from 'node:fs/promises';
import {publishedProducts} from '../data/catalogue.mjs';
import {models,anglesFor,finishesFor,paletteFor,paintPhotoFor} from '../assets/site/vehicle-configurations.mjs';
import {vehicleGalleryImages} from './render-vehicle-configurator.mjs';
import {productCutout} from '../assets/site/product-card.mjs';
import {studioFile} from '../assets/site/product-studio.mjs';

// Only product photography; never process banners, the business hero or interiors.
const sources=new Set();
const add=src=>{
  if(src?.startsWith('/assets/') && /\.(png|jpe?g|webp)$/i.test(src) && !/cartaz/i.test(src))sources.add(studioFile(src));
  if(/^\/media\/[a-f0-9-]+\/display\.webp$/.test(src))sources.add(src);
};
for(const product of publishedProducts){
  if(product.slug==='luzion-microcarro-eletrico')continue;
  add(productCutout(product));
  for(const image of vehicleGalleryImages(product))add(image.src);
}
for(const slug of Object.keys(models)){
  for(const view of anglesFor(slug))add(view.src);
  for(const finish of finishesFor(slug))for(const paint of paletteFor(slug,finish.id)){
    add(paintPhotoFor(slug,paint.id,false,finish.id));
    add(paintPhotoFor(slug,paint.id,true,finish.id));
  }
}
if(process.argv.includes('--cms')){
  const {createClient}=await import('@supabase/supabase-js');
  const {loadSite}=await import('../cms/data.mjs');
  const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
  const site=await loadSite(db);
  for(const product of site.publishedProducts)for(const image of vehicleGalleryImages(product))add(image.src);
  await mkdir(new URL('../private-media/product-source-cache/',import.meta.url),{recursive:true});
  for(const src of sources){
    if(!src.startsWith('/media/'))continue;
    const {data,error}=await db.storage.from('luzion-derivatives').download(src.slice('/media/'.length));
    if(error)throw error;
    await writeFile(new URL('../private-media/product-source-cache/'+src.slice('/media/'.length).replaceAll('/','-'),import.meta.url),Buffer.from(await data.arrayBuffer()));
  }
}
// Storage inputs require --cms; offline inventories still cover all local photos.
else for(const src of sources)if(src.startsWith('/media/'))sources.delete(src);
await writeFile(new URL('../private-media/product-image-inventory.json',import.meta.url),JSON.stringify([...sources].sort(),null,2)+'\n');
console.log(`${sources.size} product photographs inventoried.`);

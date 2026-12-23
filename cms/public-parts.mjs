import {readFile} from 'node:fs/promises';
import {withVat} from './admin.ui.mjs';
export const publishedParts=JSON.parse(await readFile(new URL('../data/public-parts.json',import.meta.url),'utf8'));
const allowed=new Set(publishedParts.map(part=>part.id));
export function publicPart(row){
 if(!row||!allowed.has(row.id)||row.active===false)return null;
 const price=typeof row.retail_price==='number'&&Number.isFinite(row.retail_price)&&row.retail_price>0?withVat(row.retail_price):null;
 return {id:row.id,reference:row.reference,name:row.name,category:row.category||'Outras peças',price,hasImage:Boolean(safePartImage(row.image))};
}
export function safePartImage(path){return typeof path==='string'&&/^parts\/[a-zA-Z0-9._/-]+\.(?:jpe?g|png|webp)$/i.test(path)&&!path.split('/').some(p=>p==='..'||p.startsWith('.'))?path:null;}
export async function loadPublicParts(service){
 if(!service)throw Error('Parts service unavailable');
 const parts=[];
 for(let offset=0;;offset+=200){
  const {data,error}=await service.from('cms_supplier_parts').select('id,reference,name,category,retail_price,image').eq('active',true).order('id').range(offset,offset+199);
  if(error)throw error;
  for(const row of data||[]){const item=publicPart(row);if(item)parts.push(item);}
  if((data||[]).length<200)break;
 }
 return parts;
}
export async function loadPublicPartImage(service,id){
 if(!service||!allowed.has(id))return null;
 const {data:part,error}=await service.from('cms_supplier_parts').select('image').eq('id',id).eq('active',true).maybeSingle();
 if(error)throw error;
 const path=safePartImage(part?.image);if(!path)return null;
 const result=await service.storage.from('luzion-procurement').download(path);
 if(result.error||!result.data)return null;
 return {body:Buffer.from(await result.data.arrayBuffer()),type:/\.png$/i.test(path)?'image/png':/\.webp$/i.test(path)?'image/webp':'image/jpeg'};
}

import{createClient}from'@supabase/supabase-js';
import{writeFile}from'node:fs/promises';
import{resolve}from'node:path';
import{fileURLToPath}from'node:url';
import{isDeepStrictEqual}from'node:util';
import{yc20Data,yc20Labels,yc20Product}from'../data/yc20.mjs';
import{business}from'../data/site.mjs';

export function yc20Update(before){
  return{name:yc20Product.name,model:'YC20',status:'published',data:{...before.data,...yc20Data,
    specs:{...before.data.specs,...yc20Data.specs},
    documentation:[...(before.data.documentation||[]).filter(doc=>!yc20Data.documentation.some(next=>next.url===doc.url)),...yc20Data.documentation]
  }};
}
export const yc20PublicationMatches=(record,update)=>record.name===update.name && record.model===update.model && record.status===update.status && isDeepStrictEqual(record.data,update.data);
async function main(){
  const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
  const read=async()=>{const r=await db.from('cms_products').select('*').eq('id',yc20Product.id).single();if(r.error)throw r.error;return r.data;};
  const before=await read();
  const update=yc20Update(before);
  console.log(JSON.stringify({id:before.id,slug:before.slug,status:before.status,nextStatus:update.status,specifications:Object.keys(update.data.specs).length,videos:update.data.videos.length,apply:process.argv.includes('--apply')}));
  if(!process.argv.includes('--apply'))return;
  if(yc20PublicationMatches(before,update)){
    console.log(JSON.stringify({alreadyPublished:true,id:before.id}));return;
  }
  // Deploy first: a published record must never point to missing media files.
  const paths=[update.data.mainImage,...update.data.documentation.map(doc=>doc.url),...update.data.videos.flatMap(clip=>[clip.src,clip.poster])];
  for(const path of paths){const r=await fetch(new URL(path,business.domain),{method:'HEAD'});if(!r.ok)throw Error('Asset not yet deployed: '+path);}
  await writeFile(new URL('../private-media/yc20-before-publication.json',import.meta.url),JSON.stringify(before,null,2),{flag:'wx'}).catch(error=>{if(error.code!=='EEXIST')throw error;});
  const categories=await db.from('cms_categories').select('*').in('id',['machinery','machinery-retroescavadoras','machinery-escavadoras']);if(categories.error)throw categories.error;
  await writeFile(new URL('../private-media/yc20-categories-before-publication.json',import.meta.url),JSON.stringify(categories.data,null,2),{flag:'wx'}).catch(error=>{if(error.code!=='EEXIST')throw error;});
  // The stored product/category identities stay unchanged. Add the previously
  // linked compact-excavator route only if absent, and publish its dependencies.
  const compact=await db.from('cms_categories').upsert({id:'machinery-escavadoras',parent_id:'machinery',slug:'escavadoras',name:'Escavadoras compactas',status:'published',display_order:0,
    data:{description:'Mini escavadoras hidráulicas para construção e manutenção.',image:yc20Data.mainImage,imageAlt:yc20Product.name}},
    {onConflict:'id',ignoreDuplicates:true});if(compact.error)throw compact.error;
  const publishedCategories=await db.from('cms_categories').update({status:'published'}).in('id',['machinery','machinery-retroescavadoras','machinery-escavadoras']).neq('status','published');if(publishedCategories.error)throw publishedCategories.error;
  const definitions=Object.entries(yc20Labels).map(([key,label],index)=>({category_id:'machinery',key,label,group_name:'YC20 — Ficha técnica',value_type:'text',unit:null,choices:[],display_order:20+index,required:false,filterable:false,comparable:true,card:['engine','diggingDepth','bucketCapacity'].includes(key)}));
  const added=await db.from('cms_specifications').upsert(definitions,{onConflict:'category_id,key',ignoreDuplicates:true});if(added.error)throw added.error;
  const result=await db.from('cms_products').update(update).eq('id',before.id).eq('updated_at',before.updated_at).select('id').single();if(result.error)throw result.error;
  const after=await read();
  for(const key of ['slug','category_id','price_mode','price','vat_included','stock_quantity'])if(after[key]!==before[key])throw Error('Unexpected change: '+key);
  if(!yc20PublicationMatches(after,update))throw Error('Publication verification failed');
  console.log(JSON.stringify({verified:true,id:after.id,slug:after.slug,status:after.status,pricePreserved:true,categoryPreserved:true,videos:after.data.videos.length}));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();

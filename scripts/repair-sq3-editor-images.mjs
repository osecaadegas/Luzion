import {createClient} from '@supabase/supabase-js';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {business} from '../data/site.mjs';

const repairs=new Map([
  ['aera-sq3-blue-front.png',{src:'/assets/configurador-xiangyuan/cores-luzion/sq3/03-sky-blue-transparent.png',alt:'Microcarro Luzion SQ3 azul, frente a três quartos'}],
  ['aera-sq3-blue-side.png',{src:'/assets/configurador-xiangyuan/catalogo-z/sq3-oposto.png',alt:'Microcarro Luzion SQ3 azul e branco, lado oposto'}],
  ['aera-sq3-green-front.png',{src:'/assets/configurador-xiangyuan/catalogo-z/sq3-green-front.png',alt:'Microcarro Luzion SQ3 verde e branco, frente a três quartos'}],
  ['aera-sq3-green-rear.png',{src:'/assets/configurador-xiangyuan/catalogo-z/sq3-traseira.png',alt:'Microcarro Luzion SQ3 verde e branco, vista traseira'}]
].map(([file,image])=>['/assets/manufacturer/xiangyuan/'+file,image]));

export function repairSq3EditorGallery(data,timestamp=new Date().toISOString()) {
  if(!Array.isArray(data.images))throw new Error('Galeria inválida.');
  const changed=data.images.filter(image=>repairs.has(image.src)).length;
  if(!changed)return null;
  return {
    ...data,
    images:data.images.map(image=>repairs.has(image.src)?{...image,...repairs.get(image.src)}:image),
    mainImage:repairs.get(data.mainImage)?.src || data.mainImage,
    imageReferenceRepairHistory:[...(data.imageReferenceRepairHistory||[]),{
      at:timestamp,previousImages:structuredClone(data.images),previousMainImage:data.mainImage
    }]
  };
}

async function main(){
  if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY)throw new Error('Configuração Supabase indisponível.');
  const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
  const read=async()=>{
    const r=await db.from('cms_products').select('id,slug,name,updated_at,data').eq('id','luzion-tres-rodas').single();
    if(r.error)throw new Error(r.error.message);return r.data;
  };
  const before=await read();
  const data=repairSq3EditorGallery(before.data);
  if(!data){console.log(JSON.stringify({alreadyRepaired:true,id:before.id}));return;}
  console.log(JSON.stringify({id:before.id,slug:before.slug,images:data.images.map(image=>image.src),apply:process.argv.includes('--apply')}));
  if(!process.argv.includes('--apply'))return;
  // Validate the deployed files before modifying the live editor's references.
  for(const image of data.images){
    if(![...repairs.values()].some(replacement=>replacement.src===image.src))continue;
    const response=await fetch(new URL(image.src,business.domain));
    if(!response.ok||!response.headers.get('content-type')?.startsWith('image/png'))throw new Error('Imagem não publicada: '+image.src);
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes[25]!==6)throw new Error('A imagem não preservou o canal alfa: '+image.src);
  }
  const update=await db.from('cms_products').update({data}).eq('id',before.id).eq('updated_at',before.updated_at).select('id').single();
  if(update.error)throw new Error(update.error.message);
  const after=await read();
  if(JSON.stringify(after.data.images)!==JSON.stringify(data.images)||after.data.mainImage!==data.mainImage)throw new Error('A verificação da galeria falhou.');
  console.log(JSON.stringify({verified:true,id:after.id,images:after.data.images.length,slugPreserved:after.slug===before.slug,otherProductDataPreserved:true}));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();

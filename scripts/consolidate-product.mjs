import {createClient} from '@supabase/supabase-js';
import {consolidationPlan} from '../cms/product-consolidation.mjs';
import {withLuzionVehicleSpecs} from '../data/xiangyuan-spec-sheets.mjs';
import {productCutout} from '../assets/site/product-card.mjs';

const args=process.argv.slice(2);
const option=key=>args[args.indexOf(key)+1];
const sourceId=args.includes('--source')&&option('--source');
const targetId=args.includes('--target')&&option('--target');
const name=args.includes('--name')&&option('--name');
if(!sourceId||!targetId||!name||sourceId===targetId)throw new Error('Use --source ID --target ID --name NOME [--apply].');
if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY)throw new Error('Configuração Supabase indisponível.');
const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
const checked=async request=>{const {data,error}=await request;if(error)throw new Error(error.message);return data;};
const read=id=>checked(db.from('cms_products').select('*').eq('id',id).single());
const [source,target]=await Promise.all([read(sourceId),read(targetId)]);
if(source.slug!=='luzion-microcarro-eletrico'||target.slug!=='xiangyuan-sx-sq4')throw new Error('Este procedimento destina-se exclusivamente à consolidação das duas fichas Luzion SQ4.');
const redirect=()=>checked(db.from('cms_product_redirects').upsert({slug:source.slug,product_id:target.id},{onConflict:'slug'}));
if(source.data?.mergedInto===target.id){
  if(target.name!==name||target.data?.consolidation?.source?.id!==source.id)throw new Error('Consolidação anterior inconsistente.');
  if(args.includes('--apply'))await redirect();
  console.log(JSON.stringify({alreadyConsolidated:true,source:source.id,target:target.id,name:target.name}));
}else{
  // Discover every exposed foreign key, rather than assuming a fixed schema.
  const schema=await fetch(process.env.SUPABASE_URL+'/rest/v1/',{headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+process.env.SUPABASE_SERVICE_ROLE_KEY}});
  if(!schema.ok)throw new Error('Não foi possível auditar as relações.');
  const api=await schema.json();let relationships=0;
  for(const [table,definition] of Object.entries(api.definitions||{})){
    for(const [column,field] of Object.entries(definition.properties||{})){
      if(!field.description?.includes("<fk table='cms_products' column='id'/>") )continue;
      relationships++;
      const {count,error}=await db.from(table).select(column,{count:'exact',head:true}).eq(column,source.id);
      if(error)throw new Error(table+': '+error.message);
      if(count)throw new Error(`O produto de origem tem ${count} referências em ${table}; transfira-as numa transação antes de consolidar.`);
    }
  }
  if(!relationships)throw new Error('A auditoria não encontrou o esquema esperado.');
  const confirmed=withLuzionVehicleSpecs({slug:target.slug,categoryId:'urban',specs:target.data.specs});
  const plan=consolidationPlan(source,target,{name,specs:confirmed.specs,cover:productCutout(target.slug),timestamp:new Date().toISOString()});
  // Historical claims stay in the snapshot; do not present contradictory old
  // weights or the obsolete claim that the two records describe separate models.
  delete plan.target.data.specs.weightWithoutBatteries;
  Object.assign(plan.target.data,{
    shortDescription:'Microcarro elétrico Luzion SQ4 de quatro rodas, com dois lugares e condução com carta AM a partir dos 16 anos.',
    description:'O Microcarro Luzion SQ4 é uma solução 100% elétrica para deslocações urbanas. A configuração Luzion tem motor de 3 000 W, bateria de chumbo-ácido 60 V / 100 Ah, velocidade máxima de 45 km/h e autonomia até 100 km, variável com as condições de utilização. Consulte a disponibilidade, os acabamentos e as condições comerciais com a equipa Luzion.',
    seoTitle:name+' | Luzion',seoDescription:'Microcarro Luzion SQ4 desde 7.995 € com IVA incluído. Até 100 km, 45 km/h e carta AM a partir dos 16 anos. Conheça as cores e peça informações.',
    safety:'Carta AM a partir dos 16 anos. Consulte as instruções de utilização e a documentação da configuração fornecida.',
    commercialNote:'Desde 7.995 € com IVA incluído. Confirme a disponibilidade e as condições da versão pretendida.',
    documentation:plan.target.data.documentation.map(doc=>({...doc,url:doc.url?.replaceAll(' ','%20'),label:doc.label?.replace(/JJ2000DBP/g,'Luzion (documentação de referência)')}))
  });
  console.log(JSON.stringify({apply:args.includes('--apply'),source:source.id,target:target.id,name,relationshipsChecked:relationships,images:plan.target.data.images.length,documents:plan.target.data.documentation.length,sku:plan.target.sku,sourceAction:'archive'}));
  if(args.includes('--apply')){
    const archived=await checked(db.from('cms_products').update(plan.source).eq('id',source.id).eq('updated_at',source.updated_at).select('updated_at').single());
    try{
      await checked(db.from('cms_products').update(plan.target).eq('id',target.id).eq('updated_at',target.updated_at).select('id').single());
    }catch(error){
      const latest=await read(target.id);
      if(latest.data?.consolidation?.source?.updated_at!==source.updated_at){
        await checked(db.from('cms_products').update({status:source.status,featured:source.featured,sku:source.sku,data:source.data}).eq('id',source.id).eq('updated_at',archived.updated_at).select('id').single());
        throw error;
      }
    }
    await redirect();
    const [oldRow,newRow]=await Promise.all([read(source.id),read(target.id)]);
    if(oldRow.status!=='archived'||oldRow.data.mergedInto!==newRow.id||newRow.name!==name||newRow.sku!==plan.target.sku||newRow.data.consolidation.source.id!==source.id)throw new Error('Falha ao verificar a consolidação.');
    console.log(JSON.stringify({verified:true,sourceStatus:oldRow.status,targetStatus:newRow.status,name:newRow.name,sku:newRow.sku,historyPreserved:true}));
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import { Readable } from 'node:stream';
import { PGlite } from '@electric-sql/pglite';
import { createRenderer } from '../scripts/render-site.mjs';
import { loadSite, productFromRow } from '../cms/data.mjs';
import { isSupplierPhoto } from '../assets/site/supplier-photos.mjs';
import { analyticsPeriod, summariseEnquiries } from '../cms/admin.analytics.mjs';
import { trafficEvent } from '../cms/traffic.mjs';
import { extractWhatsAppContactDetails } from '../cms/whatsapp.mjs';

test('WhatsApp contact details only capture explicit names and optional email addresses',()=>{
  assert.deepEqual(extractWhatsAppContactDetails('Chamo-me Ana Silva, o meu email é ana@example.pt'),{
    explicitName:'Ana Silva',email:'ana@example.pt'
  });
  assert.deepEqual(extractWhatsAppContactDetails('Sou de Braga e procuro um microcarro'),{explicitName:null,email:null});
  assert.deepEqual(extractWhatsAppContactDetails('O meu nome é João Pedro.'),{explicitName:'João Pedro',email:null});
});

test('legacy CMS supplier photographs are replaced in the public catalogue', () => {
  const category = { id: 'urban' };
  const image = '/assets/manufacturer/xiangyuan/sx-sq4-blue-front.png';
  const oldColour = '/assets/configurador-xiangyuan/amostras-fabricante/cor-7.jpg';
  const product = productFromRow({ id: 'sx-sq4', slug: 'xiangyuan-sx-sq4', name: 'SX-SQ4',
    data: { images: [{ src: image, alt: 'Vista frontal' }, { src: oldColour, alt: 'Cor exterior' }] } }, category, category, []);
  assert.equal(product.mainImage, '/assets/product-studio/xiangyuan-sx-sq4.webp');
  assert.deepEqual(product.images.map(item => item.src), [product.mainImage]);
  assert.ok(isSupplierPhoto('/assets//manufacturer/%78iangyuan/sx-sq4-blue-front.png'));
  assert.ok(isSupplierPhoto(oldColour + '?v=1'));
  assert.ok(!isSupplierPhoto('/assets/configurador-xiangyuan/tejadilho-capo/sx-sq4-cor-7.jpg'));
});

test('a received published product exposes its stock status to the public renderer',()=>{
  const category={id:'urban'};
  const product=productFromRow({id:'available-car',slug:'available-car',name:'Viatura disponível',status:'published',
    stock_quantity:1,price_mode:'request',data:{shortDescription:'Viatura pronta para consulta'}},category,category,[]);
  assert.equal(product.stockStatus,'Em stock');
  assert.equal(productFromRow({...product,stock_quantity:0},category,category,[]).stockStatus,null);
});

test('product editor loads and retains existing variant specifications', async () => {
  const script=await readFile(new URL('../cms/admin.js',import.meta.url),'utf8');
  const source=script.slice(script.indexOf('function variantEditor('),script.indexOf('async function productEditor('));
  const variantEditor=runInNewContext(source+'\nvariantEditor;',{
    element:()=>({}),
    group:()=>({}),
    field:(_parent,_label,value)=>({value}),
    button:()=>{},
    text:input=>input.value.trim()
  });
  const variants=[
    {name:'AMD-R80',specs:{cutWidth:'80 cm',control:'Telecomando'}},
    {name:'AMD-R120',specs:{cutWidth:'120 cm'}},
    {name:'Outra configuração'}
  ];
  assert.equal(JSON.stringify(variantEditor({},variants)()),JSON.stringify([
    ...variants.slice(0,2),
    {name:'Outra configuração',specs:{}}
  ]));
});

test('traffic records approximate provider geography, device type and only the origin host', () => {
  const body={id:'399c4728-b82e-4e8c-ac35-51d6b27dc94a',path:'/produtos/vespy/',source:'www.google.com'};
  const headers={'user-agent':'Mozilla/5.0 (Android 13; Mobile)','x-vercel-ip-country':'PT',
    'x-vercel-ip-country-region':'03','x-vercel-ip-city':'Vila%20Nova'};
  const origin='https://luzion.pt';
  assert.deepEqual(trafficEvent(body,headers,{vercel:true,origin}),{
    p_id:body.id,p_path:body.path,p_source:'google.com',p_country:'PT',p_region:'03',p_city:'Vila Nova',p_device:'mobile'
  });
  assert.equal(trafficEvent(body,{...headers,'user-agent':'Mozilla/5.0 (iPad)'},{origin}).p_device,'tablet');
  assert.equal(trafficEvent(body,headers,{origin}).p_country,null);
  assert.equal(trafficEvent({...body,source:'www.luzion.pt'},headers,{origin}).p_source,null);
  assert.equal(trafficEvent({...body,path:'/admin/'},headers,{origin}),null);
  assert.equal(trafficEvent({...body,path:'/contactos/?email=a'},headers,{origin}),null);
  assert.equal(trafficEvent(body,{'user-agent':'Googlebot'},{origin}),null);
});

test('public analytics requires consent and clears the visit when consent is withdrawn', async () => {
  const script=await readFile(new URL('../assets/site/traffic.js',import.meta.url),'utf8');
  const handlers=new Map();
  const storage=()=>{
    const values=new Map();
    return {getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key),values};
  };
  const localStorage=storage(), sessionStorage=storage();
  const control=name=>({addEventListener:(type,fn)=>handlers.set(name+type,fn),setAttribute(){},focus(){}});
  const panel={dataset:{trafficPage:'/produtos/vespy/'},contains:()=>false,querySelector:control};
  const settings=control('settings');
  const requests=[];
  runInNewContext(script,{
    window:{localStorage,sessionStorage,addEventListener(){}},
    document:{
      visibilityState:'visible', referrer:'https://google.com/search?q=informacao',
      querySelector:selector=>selector==='[data-traffic-page]'?panel:settings,
      addEventListener:(type,fn)=>handlers.set(type,fn),dispatchEvent:event=>handlers.get(event.type)?.(event)
    },
    location:{origin:'https://luzion.pt',search:''},URL,URLSearchParams,CustomEvent,crypto:{randomUUID:()=> '399c4728-b82e-4e8c-ac35-51d6b27dc94a'},
    fetch:(path,options)=>{requests.push([path,JSON.parse(options.body)]);return Promise.resolve({ok:true});}
  });
  assert.equal(panel.hidden,false);
  assert.equal(requests.length,0);
  assert.equal(sessionStorage.values.size,0);
  handlers.get('[data-traffic-accept]click')();
  assert.equal(panel.hidden,true);
  const id='399c4728-b82e-4e8c-ac35-51d6b27dc94a';
  assert.deepEqual(requests,[['/api/traffic',{id,path:'/produtos/vespy/',source:'google.com',visitor:id,eventId:id,
    event:'page_view',page:'/produtos/vespy/',attribution:{}}]]);
  handlers.get('settingsclick')();
  handlers.get('[data-traffic-reject]click')();
  handlers.get('visibilitychange')();
  assert.equal(requests.length,1);
  assert.equal(sessionStorage.values.size,0);
});

test('a different campaign starts a new visit for the same consented browser', async () => {
  const script=await readFile(new URL('../assets/site/traffic.js',import.meta.url),'utf8');
  const storage=()=>{
    const values=new Map();
    return {getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  };
  const localStorage=storage(),sessionStorage=storage();
  localStorage.setItem('luzion-traffic-choice-v1',JSON.stringify({value:'accepted',expires:Date.now()+60000}));
  const control={addEventListener(){},setAttribute(){}};
  const visits=[];
  let serial=0;
  for(const search of ['','?utm_campaign=osecaadegas95&utm_source=parceiro','?utm_campaign=osecaadegas95','']) {
    const panel={dataset:{trafficPage:'/produtos/'},querySelector:()=>control};
    runInNewContext(script,{
      window:{localStorage,sessionStorage,addEventListener(){}},
      document:{visibilityState:'visible',referrer:'',addEventListener(){},
        querySelector:selector=>selector==='[data-traffic-page]'?panel:control},
      location:{origin:'https://microcarroluzion.vercel.app',search},URL,URLSearchParams,
      crypto:{randomUUID:()=>String(++serial)},
      fetch:(_,options)=>{visits.push(JSON.parse(options.body));return Promise.resolve({ok:true});}
    });
  }
  assert.equal(visits.length,4);
  assert.equal(visits[0].visitor,visits[1].visitor);
  assert.notEqual(visits[0].id,visits[1].id);
  assert.deepEqual(visits[1].attribution,{utm_campaign:'osecaadegas95',utm_source:'parceiro'});
  assert.equal(visits[2].id,visits[1].id);
  assert.equal(visits[3].id,visits[1].id);
});

test('commercial analytics groups requests by Lisbon date, current stage and product', () => {
  const period = analyticsPeriod(7, new Date('2026-07-14T01:00:00Z'));
  const result = summariseEnquiries([
    { created_at: '2026-07-07T22:59:59Z', status: 'new', product_id: 'outside' },
    { created_at: '2026-07-07T23:00:00Z', status: 'new', product_id: 'microcar' },
    { created_at: '2026-07-14T00:55:00Z', status: 'won', product_id: 'microcar' },
    { created_at: '2026-07-14T01:00:00Z', status: 'proposal', product_id: null },
    { created_at: '2026-07-14T01:00:01Z', status: 'new', product_id: 'future' }
  ], period);
  assert.equal(period.start, '2026-07-08');
  assert.equal(period.end, '2026-07-14');
  assert.equal(result.total, 3);
  assert.deepEqual(result.intervals.map(item => item.count), [1, 0, 0, 0, 0, 0, 2]);
  assert.deepEqual(Object.fromEntries(result.stages), { new: 1, won: 1, proposal: 1 });
  assert.deepEqual([...result.products], [['microcar', 2], [null, 1]]);
});

test('commercial analytics includes today and groups empty 30- and 90-day periods without inventing totals', () => {
  const now = new Date('2026-01-02T00:30:00Z');
  for (const days of [30, 90]) {
    const period = analyticsPeriod(days, now);
    const summary = summariseEnquiries([], period);
    assert.equal(period.end, '2026-01-02');
    assert.equal(summary.intervals.length, 6);
    assert.equal(summary.total, 0);
    assert.ok(summary.intervals.every(item => item.count === 0));
  }
});

async function isolatedCmsHttp(t,db) {
  const origin='https://luzion-qa.invalid';
  const database='https://supabase-qa.invalid';
  const env={PUBLIC_ORIGIN:origin,SUPABASE_URL:database,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_isolated_qa',
    SUPABASE_SERVICE_ROLE_KEY:'isolated-service',WEB3FORMS_NOTIFY:'false',LUZION_TRAFFIC_ENABLED:'true',
    LUZION_TRAFFIC_PREVIEW_ENABLED:'false',LUZION_META_CONVERSIONS_TOKEN:'',VERCEL_ENV:'',VERCEL:'0',
    VERCEL_URL:'luzion-deployment.invalid',VERCEL_BRANCH_URL:'luzion-branch.invalid',
    VERCEL_PROJECT_PRODUCTION_URL:'luzion-production.invalid',
    LUZION_REQUEST_ORIGIN:'https://luzion-vercel.invalid',
    WHATSAPP_VERIFY_TOKEN:'isolated-verify',WHATSAPP_APP_SECRET:'isolated-app',WHATSAPP_ACCESS_TOKEN:'isolated-meta',
    WHATSAPP_PHONE_NUMBER_ID:'123456789',WHATSAPP_TEST_DRIVE_FLOW_ID:'123456789012345',WHATSAPP_GRAPH_VERSION:'v27.0',
    GEMINI_API_KEY:'isolated-gemini'};
  const saved=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
  Object.assign(process.env,env);
  t.after(()=>{for(const [key,value] of Object.entries(saved)) {
    if(value===undefined) delete process.env[key];else process.env[key]=value;
  }});
  const relations=new Set(['cms_categories','cms_products','cms_specifications','cms_settings','cms_pages']);
  const eventKeys=['p_event_id','p_event','p_id','p_visitor','p_entry','p_path','p_source','p_country','p_region','p_city',
    'p_device','p_attribution','p_product','p_category'];
  const whatsappRpcs = new Map([
    ['luzion_whatsapp_claim_reply',['p_phone','p_message']],
    ['luzion_whatsapp_capture_handoff',['p_phone','p_name','p_product','p_summary','p_timing','p_type','p_qualified']],
    ['luzion_whatsapp_complete_reply',['p_phone','p_inbound','p_outbound','p_reply','p_name','p_customer_time','p_result']],
    ['luzion_whatsapp_sync_contact',['p_phone','p_message_id','p_profile_name','p_explicit_name','p_email','p_message']],
    ['luzion_mark_assumed_customer_reply',['p_phone','p_message_id','p_at']],
    ['luzion_save_web_chat_turn',['p_key','p_revision','p_turn','p_history','p_answer']],
    ['luzion_record_paused_web_chat_message',['p_key','p_turn','p_message']],
    ['luzion_mark_assigned_web_chat_reply',['p_key','p_turn','p_at']],
    ['luzion_submit_web_chat_enquiry',['p_row','p_code','p_visit','p_customer','p_chat_key']],
    ['luzion_sales_agent_inbound',['p_phone','p_at']],
    ['luzion_sales_request',['p_lead','p_phone','p_availability']],
    ['luzion_sales_take_alerts',['p_lead','p_agent','p_template','p_retry']],
    ['luzion_sales_finish_alert',['p_lead','p_agent','p_external','p_error','p_uncertain']],
    ['luzion_sales_claim',['p_lead','p_agent','p_phone','p_user','p_click']]
  ]);
  const whatsappReplies=[];
  const typingEvents=[];
  const geminiRequests=[];
  let graphFailure=false;
  const reply=(body,status=200)=>Response.json(body,{status});
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const request=new Request(url,options);
    const target=new URL(request.url);
    if(target.origin==='https://graph.facebook.com') {
      assert.equal(target.pathname,'/v27.0/123456789/messages');
      assert.equal(request.headers.get('authorization'),'Bearer isolated-meta');
      const payload=await request.json();
      if(payload.status==='read') {
        typingEvents.push(payload);
        return reply({success:true});
      }
      whatsappReplies.push(payload);
      if(graphFailure) return reply({error:{message:'Access denied'}},401);
      return reply({messages:[{id:`wa-out-http-${whatsappReplies.length}`}]});
    }
    if(target.origin==='https://generativelanguage.googleapis.com') {
      const generation=await request.json();
      geminiRequests.push(generation);
      const text=generation.contents.at(-1).parts[0].text;
      if(text==='Sou de Santarém mas já tenho carta' && generation.contents.length>1) {
        return reply({error:{status:'INVALID_ARGUMENT'}},400);
      }
      if(text==='Prefiro pronto pagamento') return reply({error:{status:'UNAVAILABLE'}},503);
      if(text.startsWith('Marta quero o carro')) {
        return reply({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({
          reply:'O microcarro começa nos 7.995 €. De onde és?',paths:[]
        })}]}}]});
      }
      return reply({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({
        reply:'Os preços dos microcarros Luzion começam nos 7.995 €.',paths:[]
      })}]}}]});
    }
    assert.equal(target.origin,database,'unexpected external request during isolated QA');
    const table=target.pathname.split('/').at(-1);
    const credential=request.headers.get('authorization');
    const service=credential==='Bearer isolated-service';
    const testIdentity={'Bearer qa-admin':'00000000-0000-0000-0000-000000000001',
      'Bearer qa-agent':'00000000-0000-0000-0000-000000000004'}[credential];
    if(target.pathname==='/auth/v1/user')return testIdentity?reply({id:testIdentity}):reply({message:'Invalid token'},401);
    const run=fn=>db.transaction(async tx=>{
      await tx.exec(service?'set local role service_role':'set local role anon');
      return fn(tx);
    });
    const eq=key=>target.searchParams.get(key)?.slice(3);
    try {
      if(table==='cms_users' && (testIdentity || service)) {
        const rows=(await db.query('select user_id,role from public.cms_users where user_id=$1 and enabled',[eq('user_id')])).rows;
        return reply(rows);
      }
      if(service && table==='luzion_sales_agents') {
        if(request.method==='GET') {
          const rows=(await run(tx=>tx.query('select * from public.luzion_sales_agents where archived_at is null'+
            (eq('id')?' and id=$1':''),eq('id')?[eq('id')]:[]))).rows;
          return reply(rows);
        }
        if(request.method==='POST') {
          const values=await request.json();
          const rows=(await run(tx=>tx.query('insert into public.luzion_sales_agents(name,phone,crm_user_id,active) values($1,$2,$3,$4) returning *',
            [values.name,values.phone,values.crm_user_id,values.active]))).rows;
          return reply(rows[0],201);
        }
        if(request.method==='PATCH') {
          const values=await request.json();
          const rows=values.archived_at
            ? (await run(tx=>tx.query('update public.luzion_sales_agents set active=false,archived_at=$2 where id=$1 returning *',[eq('id'),values.archived_at]))).rows
            : (await run(tx=>tx.query('update public.luzion_sales_agents set name=$2,phone=$3,crm_user_id=$4,active=$5 where id=$1 returning *',
              [eq('id'),values.name,values.phone,values.crm_user_id,values.active]))).rows;
          return reply(rows[0]);
        }
      }
      if(table==='cms_products' && target.searchParams.has('slug')) {
        return reply((await run(tx=>tx.query('select id from public.cms_products where slug=$1'+(service?" and status='published'":''),[eq('slug')]))).rows);
      }
      if(service && table==='luzion_whatsapp_leads') {
        if(request.method==='POST') {
          const row=await request.json();
          await run(tx=>tx.query('insert into public.luzion_whatsapp_leads(phone_number) values ($1) on conflict do nothing',[row.phone_number]));
          return new Response(null,{status:201});
        }
        if(request.method==='PATCH') {
          const row=await request.json();
          await run(tx=>tx.query('update public.luzion_whatsapp_leads set status=$1,handoff_at=$2 where phone_number=$3',
            [row.status,row.handoff_at,eq('phone_number')]));
          return new Response(null,{status:204});
        }
        return reply((await run(tx=>tx.query('select customer_name,chat_context,handoff_at,operator_taken_over_at,commercial_contact_pending from public.luzion_whatsapp_leads where phone_number=$1',[eq('phone_number')]))).rows[0]);
      }
      if(service && table==='luzion_whatsapp_messages' && request.method==='POST') {
        const row=await request.json();
        await run(tx=>tx.query('insert into public.luzion_whatsapp_messages(message_id,phone_number,direction,body,received_at) values ($1,$2,$3,$4,$5) on conflict do nothing',
          [row.message_id,row.phone_number,row.direction,row.body,row.received_at]));
        return new Response(null,{status:201});
      }
      if(service && table==='luzion_whatsapp_messages' && request.method==='GET') {
        return reply((await run(tx=>tx.query('select direction,body from public.luzion_whatsapp_messages where phone_number=$1 and message_id<>$2 and created_at<=$3 order by created_at desc,received_at desc,message_id desc limit $4',
          [eq('phone_number'),target.searchParams.get('message_id').slice(4),target.searchParams.get('created_at').slice(4),Number(target.searchParams.get('limit'))]))).rows);
      }
      if(service && table==='luzion_whatsapp_messages' && request.method==='PATCH') {
        await run(tx=>tx.query('update public.luzion_whatsapp_messages set processing_started_at=null where message_id=$1 and replied_at is null',
          [eq('message_id')]));
        return new Response(null,{status:204});
      }
      if(service && whatsappRpcs.has(table)) {
        const row=await request.json();
        const keys=whatsappRpcs.get(table);
        const {rows}=await run(tx=>tx.query(`select public.${table}(${keys.map((_,i)=>'$'+(i+1)).join(',')}) as result`,keys.map(key=>row[key])));
        return reply(rows[0].result);
      }
      if(service && table==='luzion_web_chat_sessions') {
        const {rows}=await run(tx=>tx.query('select * from public.luzion_web_chat_sessions where session_key=$1',[eq('session_key')]));
        return reply(rows);
      }
      if(table==='cms_campaigns' && service) {
        return reply((await run(tx=>tx.query('select id from public.cms_campaigns where code=$1 and starts_on <= current_date and (ends_on is null or ends_on >= current_date)',[eq('code')]))).rows);
      }
      if(table==='cms_enquiries' && service && request.method==='POST') {
        const row=await request.json();
        await run(tx=>tx.query(`insert into public.cms_enquiries (id,name,email,message,phone,company,details,product_id,source,campaign_id)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [row.id,row.name,row.email,row.message,row.phone,row.company,row.details,row.product_id,row.source,row.campaign_id || null]));
        return new Response(null,{status:201});
      }
      if(table==='cms_ingest_event' && service && request.method==='POST') {
        const row=await request.json();
        await run(tx=>tx.query('select public.cms_ingest_event('+eventKeys.map((_,index)=>'$'+(index+1)).join(',')+')',
          eventKeys.map(key=>row[key])));
        return new Response(null,{status:204});
      }
      if(table==='cms_product_redirects' && !service) {
        return reply((await run(tx=>tx.query('select product_id from public.cms_product_redirects where slug=$1',[eq('slug')]))).rows);
      }
      if(relations.has(table) && request.method==='GET' && !service) {
        const columns=table==='cms_pages'?'id,title,published':'*';
        const order=table==='cms_specifications'?'category_id,key':'id';
        return reply((await run(tx=>tx.query('select '+columns+' from public.'+table+' order by '+order))).rows);
      }
    } catch (error) {
      if (!error.code) throw error;
      return reply({code:error.code,message:error.message},error.code==='23505'?409:400);
    }
    assert.fail('Unexpected test transport request '+target.pathname);
  });
  const {default:handler}=await import('../api/cms.mjs');
  const http=async (url,{method='GET',body='',headers={},remoteAddress='127.0.0.1'}={})=>{
    const request=Readable.from(body ? [Buffer.from(body)] : []);
    Object.assign(request,{url,method,headers:{origin,...headers},query:{__cms_path:new URL(url,origin).pathname.slice(1)},socket:{remoteAddress}});
    let response;
    await handler(request,{
      writeHead(status,values){response={status,headers:values};},
      end(value){response.body=String(value ?? '');}
    });
    return response;
  };
  return {http,whatsappReplies,typingEvents,geminiRequests,setGraphFailure:value=>{graphFailure=value;}};
}

test('CMS migration, role isolation and website enquiry through to sale and reporting', async t => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz not null default now());
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;
      grant usage on schema auth to anon,authenticated;
      create schema storage;
      create table storage.buckets(id text primary key,name text, public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(bucket_id text,name text);
      alter table storage.objects enable row level security;
      grant usage on schema storage to anon,authenticated;
      grant select,insert on storage.objects to anon,authenticated;
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261202193511_luzion_cms.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261202135153_luzion_whatsapp_leads.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261202231000_luzion_traffic.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261203100000_luzion_commerce.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261203101000_luzion_business_intelligence.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261203102000_luzion_catalogue_workflows.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261203132000_luzion_remove_archived_products.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261203143000_luzion_vehicle_configurations.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261203162000_luzion_whatsapp_crm.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261203173000_luzion_referrals.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261203174000_luzion_affiliate_finance.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261207175126_luzion_marta_whatsapp.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261214123014_luzion_whatsapp_human_follow_up.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261215183000_luzion_whatsapp_commercial_referral.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261215190000_luzion_whatsapp_crm_contacts.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261215200000_luzion_marta_conversations.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261215211918_luzion_marta_lead_qualification.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261215221504_luzion_sales_lead_dispatch.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261216133000_luzion_unread_assumed_replies.sql',import.meta.url),'utf8'));
    const replyNotificationsMigration=await readFile(new URL('../supabase/migrations/20261216150000_luzion_marta_reply_notifications.sql',import.meta.url),'utf8');
    await db.exec(replyNotificationsMigration);
    await db.exec(replyNotificationsMigration);
    const seed=execFileSync(process.execPath,['scripts/seed-cms.mjs'],{encoding:'utf8'});
    await db.exec(seed);await db.exec(seed);
    const count=(await db.query('select count(*)::int from public.cms_products')).rows[0].count;
    assert.equal(count,12);
    const admin='00000000-0000-0000-0000-000000000001';
    const outsider='00000000-0000-0000-0000-000000000002';
    const analyst='00000000-0000-0000-0000-000000000003';
    const agent='00000000-0000-0000-0000-000000000004';
    await db.exec(`insert into auth.users values ('${admin}'),('${outsider}'),('${analyst}'),('${agent}');
      insert into public.cms_users(user_id,role,enabled) values ('${admin}','admin',true),('${analyst}','analyst',true),('${agent}','commercial',true)`);
    await db.exec('begin');
    await db.exec('set role service_role');
    await db.query("insert into public.luzion_whatsapp_leads(phone_number) values ('351912345678'),('351923456789'),('351934567890'),('351945678901')");
    const syncContact='select public.luzion_whatsapp_sync_contact($1,$2,$3,$4,$5,$6) as result';
    const newContact=(await db.query(syncContact,['351912345678','wamid-contact-1','Ana Silva',null,null,'Olá'])).rows[0].result;
    assert.equal(newContact.status,'created');
    assert.equal(newContact.contact_name,'Ana Silva');
    assert.equal(JSON.stringify((await db.query("select name,email,phone,status from public.cms_enquiries where phone='+351912345678'")).rows[0]),
      JSON.stringify({name:'Ana Silva',email:null,phone:'+351912345678',status:'new'}));
    const contactId=newContact.contact_id;
    await db.query(syncContact,['351912345678','wamid-contact-1','Ana Silva',null,null,'Olá']);
    assert.equal((await db.query("select count(*)::int as count from public.cms_enquiries where phone='+351912345678'")).rows[0].count,1);
    await db.exec('reset role');
    const contactUpdate=(await db.query(syncContact,['+351912345678','wamid-contact-2','Perfil antigo','Ana Maria','ana@example.pt','Sou a Ana Maria'])).rows[0].result;
    assert.equal(contactUpdate.contact_id,contactId);
    await db.query("update public.cms_enquiries set status='qualified' where id=$1",[contactId]);
    await db.query(syncContact,['351912345678','wamid-contact-3','Outro perfil',null,null,'Mais uma mensagem']);
    assert.equal(JSON.stringify((await db.query('select name,email,status from public.cms_enquiries where id=$1',[contactId])).rows[0]),
      JSON.stringify({name:'Ana Maria',email:'ana@example.pt',status:'qualified'}));
    await db.query("insert into public.cms_enquiries(name,email,phone,source,message) values ('Miguel A','a@example.pt','945678901','manual','Contacto local'),('Miguel B','b@example.pt','+351 945 678 901','manual','Contacto internacional')");
    const ambiguous=(await db.query(syncContact,['351945678901','wamid-contact-4',null,'Nome corrigido',null,'Sou o Nome corrigido'])).rows[0].result;
    assert.equal(ambiguous.status,'ambiguous');
    assert.equal(ambiguous.match_count,2);
    assert.equal((await db.query("select status from public.luzion_whatsapp_contact_reviews where phone_number='351945678901'")).rows[0].status,'pending');
    assert.deepEqual((await db.query("select name from public.cms_enquiries where phone in ('945678901','+351 945 678 901') order by name")).rows.map(row=>row.name),['Miguel A','Miguel B']);
    await db.query("insert into public.cms_enquiries(name,email,phone,source,message) values ('Contacto existente','old@example.pt','923456789','manual','Já existe')");
    await db.query("insert into public.luzion_whatsapp_messages(message_id,phone_number,direction,body,received_at) values ('history-new','351934567890','inbound','Sou o Luís, email luis@example.pt',now()),('history-old','351923456789','inbound','Olá',now())");
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${admin}'`);
    const preview=(await db.query('select public.cms_whatsapp_contact_recovery_preview() as result')).rows[0].result;
    assert.equal(preview.counts.new,1);
    assert.equal(preview.counts.existing,2);
    assert.equal(preview.counts.ambiguous,1);
    const importResult=(await db.query('select public.cms_import_whatsapp_contacts() as result')).rows[0].result;
    assert.equal(importResult.imported,1);
    assert.equal(importResult.ambiguous,1);
    const importRetry=(await db.query('select public.cms_import_whatsapp_contacts() as result')).rows[0].result;
    assert.equal(importRetry.imported,0);
    await db.exec(`set request.jwt.claim.sub='${agent}'`);
    await db.exec('savepoint restricted_preview');
    await assert.rejects(db.query('select public.cms_whatsapp_contact_recovery_preview()'),{code:'42501'});
    await db.exec('rollback to savepoint restricted_preview; release savepoint restricted_preview; savepoint restricted_import');
    await assert.rejects(db.query('select public.cms_import_whatsapp_contacts()'),{code:'42501'});
    await db.exec('rollback to savepoint restricted_import; release savepoint restricted_import');
    await db.exec(`set request.jwt.claim.sub='${admin}'`);
    assert.equal((await db.query("select count(*)::int as count from public.cms_enquiries where phone='+351934567890'")).rows[0].count,1);
    assert.equal((await db.query("select status from public.cms_enquiries where phone='923456789'")).rows[0].status,'new');
    await db.exec('reset role');
    await db.exec('rollback');
    const visitArgs=['399c4728-b82e-4e8c-ac35-51d6b27dc94a','/produtos/vespy/','google.com','PT','03','Braga','mobile'];
    const recorder='select public.cms_record_visit($1,$2,$3,$4,$5,$6,$7)';
    await db.exec('set role service_role');
    await db.query(recorder,visitArgs);
    await db.query(recorder,[visitArgs[0],'/contactos/',null,null,null,null,'desktop']);
    await db.exec('set role anon');
    await assert.rejects(db.query(recorder,visitArgs),/permission denied/);
    await assert.rejects(db.exec('select * from public.cms_traffic_visits'),/permission denied/);
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${outsider}'`);
    assert.equal((await db.query('select * from public.cms_traffic_visits')).rows.length,0);
    await assert.rejects(db.exec('select public.cms_traffic_report(7,0,null)'),/Permission denied/);
    assert.equal((await db.query("select id from public.cms_products where status='draft'")).rows.length,0);
    await assert.rejects(db.exec("insert into public.cms_categories(id,slug,name) values ('blocked','blocked','Bloqueado')"),/row-level security/);
    await db.exec(`set request.jwt.claim.sub='${admin}'`);
    await assert.rejects(db.query(recorder,visitArgs),/permission denied/);
    const {report}=(await db.query("select public.cms_traffic_report(7,0,'mobile') as report")).rows[0];
    assert.equal(report.total,1);
    assert.equal(report.pageViews,2);
    assert.equal(report.daily.length,7);
    assert.equal(report.visits[0].entry_path,'/produtos/vespy/');
    assert.equal(report.locations[0].city,'Braga');
    assert.equal(report.origins[0].label,'google.com');
    assert.equal(Object.hasOwn(report.visits[0],'visit_id'),false);
    assert.equal((await db.query("select public.cms_traffic_report(7,0,'desktop') as report")).rows[0].report.total,0);
    assert.equal((await db.query("select public.cms_traffic_report(7,1,null) as report")).rows[0].report.visits.length,0);
    const {http,whatsappReplies,typingEvents,geminiRequests,setGraphFailure}=await isolatedCmsHttp(t,db);
    const scooter=(await db.query("update public.cms_products set status='draft' where id='raider-s4' returning *")).rows[0];
    assert.equal((await http('/produtos/raider-s4/')).status,404);
    await db.query('select public.cms_save_product_form($1,$2,$3)',[{...scooter,status:'published',stock_quantity:3},scooter.updated_at,500]);
    const liveScooter=await http('/produtos/raider-s4/');
    assert.equal(liveScooter.status,200);
    assert.match(liveScooter.body,/Raider S4/);
    const stockBefore=(await db.query("select stock_quantity from public.cms_products where id='raider-s4'")).rows[0].stock_quantity;
    assert.equal(stockBefore,3);
    const campaign=(await db.query("insert into public.cms_campaigns(name,code,channel,starts_on) values('Campanha de teste','teste','paid',current_date-1) returning id")).rows[0].id;
    const requestId='4a18c731-583b-4c13-82f6-96bd6bd7f7e5';
    const form=new URLSearchParams({nome:'Contacto de teste',email:'teste@example.invalid',telefone:'910000000',
      produto:'raider-s4',mensagem:'Pedido de validação',tipo_pedido:'test-drive',privacidade_confirmada:'sim',
      request_id:requestId,source_page:'/produtos/raider-s4/',utm_campaign:'teste'});
    const options={method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:form.toString()};
    assert.equal((await http('/api/enquiries',{...options,headers:{...options.headers,origin:'https://outside.invalid'}})).status,403);
    assert.equal((await http('/api/enquiries',{...options,headers:{...options.headers,'sec-fetch-site':'cross-site'}})).status,403);
    const accepted=await http('/api/enquiries',options);
    assert.equal(accepted.status,201);
    const {leadId:lead}=JSON.parse(accepted.body);
    assert.equal(lead,requestId);
    const retry=await http('/api/enquiries',{...options,headers:{...options.headers,origin:'https://luzion-vercel.invalid','sec-fetch-site':'same-origin'}});
    assert.equal(retry.status,200);
    assert.equal(JSON.parse(retry.body).leadId,lead);
    for (const [index,allowedOrigin] of ['https://luzion.pt','https://www.luzion.pt','https://luzion-production.invalid'].entries()) {
      const request=await http('/api/enquiries',{...options,headers:{...options.headers,origin:allowedOrigin,'sec-fetch-site':'same-origin'},remoteAddress:`127.0.0.${index+2}`});
      assert.equal(request.status,200,allowedOrigin);
      assert.equal(JSON.parse(request.body).leadId,lead);
    }
    const stored=await db.query('select id,campaign_id,product_id,source,details from public.cms_enquiries');
    assert.equal(stored.rows.length,1);
    assert.equal(stored.rows[0].campaign_id,campaign);
    assert.equal(stored.rows[0].product_id,'raider-s4');
    assert.equal(stored.rows[0].details.tipo_pedido,'test-drive');
    await db.query("update public.cms_enquiries set status='qualified' where id=$1",[lead]);
    const reservation=(await db.query("select public.cms_reserve_stock('raider-s4',2,$1) as id",[lead])).rows[0].id;
    await assert.rejects(db.exec("update public.cms_products set stock_quantity=1 where id='raider-s4'"),/unidades reservadas/);
    const saleArgs=['5a009953-3c36-4425-a25e-a811b033383f','raider-s4',lead,null,reservation];
    const register="select public.cms_register_sale($1,$2,$3,$4,$5,(now() at time zone 'Europe/Lisbon')::date,2,1000,100,23,500,40,'pending')";
    await db.query(register,saleArgs);
    await db.query(register,saleArgs);
    assert.equal((await db.query("select stock_quantity from public.cms_products where id='raider-s4'")).rows[0].stock_quantity,1);
    assert.deepEqual((await db.query("select net_revenue::int,vat_amount::int,gross_profit::int from public.cms_sales")).rows,
      [{net_revenue:1900,vat_amount:437,gross_profit:860}]);
    assert.equal((await db.query('select status from public.cms_reservations')).rows[0].status,'consumed');
    assert.equal((await db.query('select status from public.cms_enquiries')).rows[0].status,'won');
    const visit='cc7db4fe-af4f-4fdb-b8be-004a9234fb39';
    const visitor='8cf02cb3-b0e6-4086-b6b1-38aecb847eb9';
    const branchOrigin='https://luzion-branch.invalid';
    const event=(name,eventId,origin='https://luzion-vercel.invalid',fetchSite='same-origin')=>http('/api/traffic',{method:'POST',headers:{origin,'sec-fetch-site':fetchSite,'content-type':'application/json','user-agent':'Mozilla/5.0 (Android; Mobile)'},
      body:JSON.stringify({id:visit,visitor,eventId,event:name,path:'/',page:'/produtos/raider-s4/',source:'google.com',product:'raider-s4',attribution:{utm_campaign:'teste'}})});
    const pageEvent='f9548ee2-d35d-41c5-8ac9-50b1ab514e4a';
    const chat=await http('/api/support-chat',{headers:{origin:branchOrigin}});
    assert.equal(chat.status,200);
    assert.equal(chat.headers['Access-Control-Allow-Origin'],branchOrigin);
    assert.equal((await event('page_view',pageEvent,'https://other.invalid')).status,403);
    assert.equal((await event('page_view',pageEvent,branchOrigin,'cross-site')).status,403);
    assert.equal((await event('page_view',pageEvent)).status,204);
    assert.equal((await event('page_view',pageEvent,branchOrigin)).status,204);
    assert.equal((await event('product_view','b7953ef7-d5ef-4e31-b980-cb332d8b63ad',branchOrigin)).status,204);
    const reportQuery="select public.cms_business_report((now() at time zone 'Europe/Lisbon')::date-1,(now() at time zone 'Europe/Lisbon')::date,null) as bi";
    const {bi}=(await db.query(reportQuery)).rows[0];
    assert.equal(bi.visitors,1);
    assert.equal(bi.sessions,1);
    assert.equal(bi.pageViews,1);
    assert.equal(bi.productViews,1);
    assert.equal(bi.leads,1);
    assert.equal(bi.qualified,1);
    assert.equal(bi.testDrives,1);
    assert.equal(bi.sales,1);
    assert.equal(bi.revenue,1900);
    assert.equal(bi.profit,860);
    assert.equal(bi.linkedLeadsSold,1);
    assert.equal(bi.campaigns[0].revenue,1900);
    const productsReport=await db.query("select public.cms_catalogue_metrics(array['raider-s4']) as metric");
    assert.deepEqual(productsReport.rows[0].metric.products,[{id:'raider-s4',views:1,leads:1}]);
    const productsView=await db.query("select public.cms_find_products('Raider',null,'published','available','name',0) as listing");
    assert.equal(productsView.rows[0].listing.total,1);
    assert.equal(productsView.rows[0].listing.items[0].id,'raider-s4');
    const crm=await db.query("select public.cms_search_leads('teste','won',0,false) as listing");
    assert.equal(crm.rows[0].listing.total,1);
    const secureContact=await http('/contactos/?origem=sandrine&tipo=financiamento&produto=raider-s4');
    assert.equal(secureContact.status,200);
    assert.match(secureContact.body,/action="\/api\/enquiries"/);
    assert.match(secureContact.body,/name="preferencia_contacto"/);
    const handoff=new URLSearchParams({nome:'Contacto por telefone',telefone:'+351910000001',origem:'sandrine',
      preferencia_contacto:'telefone',produto:'raider-s4',mensagem:'Pedido de financiamento.',tipo_pedido:'financiamento'});
    assert.equal((await http('/api/enquiries',{...options,body:handoff.toString()})).status,400);
    handoff.set('privacidade_confirmada','sim');
    const acceptedHandoff=await http('/api/enquiries',{...options,body:handoff.toString()});
    assert.equal(acceptedHandoff.status,201);
    const handoffId=JSON.parse(acceptedHandoff.body).leadId;
    const storedHandoff=await db.query("select source,email,phone,product_id,details->>'tipo_pedido' as type,details->>'preferencia_contacto' as preference from public.cms_enquiries where id=$1",[handoffId]);
    assert.deepEqual(storedHandoff.rows,[{source:'sandrine',email:null,phone:'+351910000001',product_id:'raider-s4',type:'financiamento',preference:'telefone'}]);
    await assert.rejects(db.exec("select public.cms_adjust_inventory('raider-s4',3,2,1,400)"),/foi alterado/);
    await db.exec("select public.cms_adjust_inventory('raider-s4',1,4,1,400)");
    await assert.rejects(db.exec("select public.cms_register_sale('ab7f1385-5f28-424b-9a7d-b11fd4261c74','raider-s4',null,null,null,current_date,100,1000,0,23,null,0,'paid')"),/Stock disponível insuficiente/);
    assert.equal((await db.query("select stock_quantity from public.cms_products where id='raider-s4'")).rows[0].stock_quantity,4);
    await db.exec(`set request.jwt.claim.sub='${agent}'`);
    assert.equal((await db.query("select public.cms_search_leads(null,null,0,false) as report")).rows[0].report.total,0);
    await assert.rejects(db.query("insert into public.cms_enquiries(name,phone,source,message,assigned_to) values ('Intruso','910000000','telefone','Teste',$1)",[admin]),/row-level security/);
    await db.exec(`set request.jwt.claim.sub='${analyst}'`);
    assert.equal((await db.query(reportQuery)).rows[0].bi.revenue,1900);
    assert.equal((await db.query('select * from public.cms_sales')).rows.length,0);
    assert.equal((await db.query('select * from public.cms_product_operations')).rows.length,0);
    assert.equal((await db.query('select * from public.cms_enquiries')).rows.length,0);
    await db.exec(`set request.jwt.claim.sub='${outsider}'`);
    await assert.rejects(db.query(reportQuery),/Acesso recusado/);
    assert.equal((await db.query('select * from public.cms_sales')).rows.length,0);
    await db.exec(`set request.jwt.claim.sub='${admin}'`);
    await db.exec(`
      insert into public.cms_categories(id,slug,name,status,homepage) values ('nova','nova','Nova categoria','published',true);
      insert into public.cms_categories(id,parent_id,slug,name,status) values ('filha','nova','filha','Subcategoria','published');
      insert into public.cms_categories(id,parent_id,slug,name,status) values ('neta','filha','neta','Subcategoria aninhada','published');
      insert into public.cms_specifications(category_id,key,label,card) values ('nova','range','Autonomia',true);
      insert into public.cms_products(id,slug,name,category_id,status,price_mode,price,data)
      values ('produto-cms','produto-cms','Veículo CMS','neta','published','fixed',1234,
        '{"shortDescription":"Veículo de demonstração de teste","specs":{"range":"25 km"}}');
      insert into storage.objects values ('luzion-derivatives','deadbeef/display.webp'),
        ('luzion-derivatives','ba5eba11/display.webp'),('luzion-derivatives','ba5eba11/thumb.webp'),('luzion-originals','ba5eba11/original.webp');
      update public.cms_products set data=data || '{"images":[{"storagePath":"ba5eba11/display.webp","thumbnailPath":"ba5eba11/thumb.webp","alt":"Veículo"}]}' where id='produto-cms';
    `);
    const before=(await db.query("select * from public.cms_products where id='produto-cms'")).rows[0];
    await assert.rejects(db.query('select public.cms_save_product_form($1,$2,$3)',[{...before,slug:'produto-novo'},before.updated_at,-1]),/check constraint/);
    assert.equal((await db.query("select slug from public.cms_products where id='produto-cms'")).rows[0].slug,'produto-cms');
    await db.query('select public.cms_save_product_form($1,$2,$3)',[{...before,slug:'produto-novo'},before.updated_at,100]);
    const published=await http('/produtos/produto-novo/');
    assert.equal(published.status,200);
    assert.match(published.body,/Veículo CMS/);
    assert.match(published.body,/1\.234 €/);
    const oldAddress=await http('/produtos/produto-cms/');
    assert.equal(oldAddress.status,308);
    assert.equal(oldAddress.headers.Location,'/produtos/produto-novo/');
    const referralLanding=await http('/produtos/produto-novo?ref=CREATOR01');
    assert.equal(referralLanding.status,308);
    assert.equal(referralLanding.headers.Location,'/produtos/produto-novo/?ref=CREATOR01');
    assert.equal((await http('/admin/integrations/status')).status,401);
    assert.equal((await http('/admin/documents/termos-natal-2026.pdf')).status,401);
    assert.equal((await http('/admin/documents/inscricao-antecipada-am.pdf')).status,401);
    assert.equal((await http('/admin/product-preview',{method:'POST'})).status,401);
    const oldCookies=await http('/politica-cookies/');
    assert.equal(oldCookies.status,308);
    assert.equal(oldCookies.headers.Location,'/termos-utilizacao/#cookies');
    await db.exec("set role anon");
    assert.deepEqual((await db.query("select slug,product_id from public.cms_product_redirects")).rows,
      [{slug:'produto-cms',product_id:'produto-cms'}]);
    await assert.rejects(db.query('select * from public.cms_product_operations'),{code:'42501'});
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${admin}'`);
    await db.exec("update public.cms_products set slug='produto-cms' where id='produto-cms'");
    const draft=(await db.query("select updated_at from public.cms_products where id='luzion-jiaji-l6e'")).rows[0].updated_at;
    await db.query("select public.cms_remove_draft('luzion-jiaji-l6e',$1)",[draft]);
    await db.exec(`insert into public.cms_products(id,slug,name,category_id,status,stock_quantity) values
      ('arquivado-teste','arquivado-teste','Arquivado de teste','neta','archived',null),
      ('arquivado-stock','arquivado-stock','Arquivado com stock','neta','archived',2)`);
    const archivedAt=(await db.query("select updated_at from public.cms_products where id='arquivado-teste'")).rows[0].updated_at;
    await assert.rejects(db.query("select public.cms_remove_draft('arquivado-teste','2000-01-01')"),/Atualize a lista/);
    await db.exec(`set request.jwt.claim.sub='${agent}'`);
    await assert.rejects(db.query("select public.cms_remove_draft('arquivado-teste',$1)",[archivedAt]),{code:'42501'});
    await db.exec(`set request.jwt.claim.sub='${admin}'`);
    await db.query("select public.cms_remove_draft('arquivado-teste',$1)",[archivedAt]);
    assert.equal((await db.query("select id from public.cms_products where id='arquivado-teste'")).rows.length,0);
    await assert.rejects(db.query("select public.cms_remove_draft(id,updated_at) from public.cms_products where id='arquivado-stock'"),/unidades em stock/);
    await assert.rejects(db.query("select public.cms_remove_draft(id,updated_at) from public.cms_products where id='produto-cms'"),/Só é possível/);
    await db.exec("update public.cms_products set status='archived' where id='produto-cms'");
    await assert.rejects(db.query("select public.cms_remove_draft(id,updated_at) from public.cms_products where id='produto-cms'"),/histórico comercial ou de publicação/);
    await db.exec("update public.cms_products set status='published' where id='produto-cms'");
    await db.exec("update public.cms_products set stock_quantity=5 where id='produto-cms'");
    const makeConfiguration="select public.cms_save_vehicle_configuration('produto-cms',null,$1,$2,$3,null) as id";
    const red=(await db.query(makeConfiguration,['Vermelho','Preto',3])).rows[0].id;
    await assert.rejects(db.query(makeConfiguration,['vermelho','PRETO',0]),/já existe/);
    await assert.rejects(db.query(makeConfiguration,['Preto','Bege',3]),/excedem o stock total/);
    const black=(await db.query(makeConfiguration,['Preto','Bege',2])).rows[0].id;
    await assert.rejects(db.exec("update public.cms_products set stock_quantity=4 where id='produto-cms'"),/atribuídas a combinações/);
    await assert.rejects(db.exec("select public.cms_reserve_stock('produto-cms',1,null)"),/Stock disponível insuficiente/);
    const redReservation=(await db.query("select public.cms_reserve_configured_stock('produto-cms',2,null,$1) as id",[red])).rows[0].id;
    await assert.rejects(db.query("select public.cms_save_vehicle_configuration('produto-cms',$1,null,null,1,3)",[red]),/reservadas para esta combinação/);
    const configuredSale="select public.cms_register_configured_sale($1,'produto-cms',null,null,$2,(now() at time zone 'Europe/Lisbon')::date,2,1000,0,23,500,0,'paid',null,$3)";
    const saleId='13fe548f-57cc-4285-9849-50b839ee72c4';
    await assert.rejects(db.query(configuredSale,[saleId,redReservation,black]),/reserva ativa/);
    await db.query(configuredSale,[saleId,redReservation,red]);
    await db.query(configuredSale,[saleId,redReservation,red]);
    assert.equal((await db.query('select stock_quantity from public.cms_vehicle_configurations where id=$1',[red])).rows[0].stock_quantity,1);
    assert.equal((await db.query("select stock_quantity from public.cms_products where id='produto-cms'")).rows[0].stock_quantity,3);
    assert.deepEqual((await db.query('select exterior,interior,quantity from public.cms_sales where id=$1',[saleId])).rows[0],
      {exterior:'Vermelho',interior:'Preto',quantity:2});
    const colourReport="select public.cms_configuration_sales_report((now() at time zone 'Europe/Lisbon')::date,(now() at time zone 'Europe/Lisbon')::date,null,'nova') as report";
    await db.exec(`set request.jwt.claim.sub='${analyst}'`);
    const {report:ranked}=(await db.query(colourReport)).rows[0];
    assert.equal(ranked.configuredUnits,2);
    assert.equal(ranked.unassignedUnits,0);
    assert.deepEqual(ranked.items,[{product_id:'produto-cms',name:'Veículo CMS',exterior:'Vermelho',interior:'Preto',sales:1,units:2,revenue:2000}]);
    assert.equal((await db.query('select * from public.cms_vehicle_configurations')).rows.length,0);
    await db.exec(`set request.jwt.claim.sub='${agent}'`);
    await assert.rejects(db.query(colourReport),{code:'42501'});
    await db.exec(`set request.jwt.claim.sub='${admin}'`);
    await assert.rejects(db.exec("update public.cms_categories set parent_id='neta' where id='nova'"),/ascendente/);
    await db.exec("set role anon; reset request.jwt.claim.sub");
    await assert.rejects(db.exec("select * from public.cms_enquiries"),/permission denied/);
    assert.deepEqual((await db.query("select name from storage.objects order by name")).rows.map(row=>row.name),
      ['ba5eba11/display.webp','ba5eba11/thumb.webp']);
    const adapter={from(table){
      let columns,sort,secondary;
      return {select(value){columns=value;return this;},order(value){if(sort)secondary=value;else sort=value;return this;},
        async range(first,last) {
          const result=await db.query('select '+columns+' from public.'+table+' order by '+sort+(secondary && secondary!==sort?','+secondary:'')+' limit $1 offset $2',[last-first+1,first]);
          return {data:result.rows,error:null};
        }};
    }};
    const renderer=createRenderer({...await loadSite(adapter),dynamic:true,enquiryEndpoint:'/api/enquiries',trafficEnabled:true});
    const pages=await renderer.getPages();
    assert.match(pages.get('/produtos/produto-cms/'),/1\.234 €/);
    assert.match(pages.get('/nova/filha/neta/'),/Veículo CMS/);
    assert.match(pages.get('/nova/filha/'),/Veículo CMS/);
    assert.match(pages.get('/'),/Nova categoria/);
    assert.match(pages.get('/contactos/'),/action="\/api\/enquiries"/);
    assert.match(pages.get('/contactos/'),/data-traffic-page="\/contactos\/"[^>]*hidden/);
    assert.doesNotMatch(pages.get('/404.html'),/site\/traffic\.js/);
    assert.ok(!pages.has('/produtos/luzion-jiaji-l6e/'));
    await db.exec("reset role; update public.cms_products set price=1675 where id='produto-cms'; set role anon");
    const updated=await createRenderer({...await loadSite(adapter),dynamic:true}).getPages();
    assert.match(updated.get('/produtos/produto-cms/'),/1\.675 €/);
    assert.doesNotMatch(updated.get('/'),/site\/traffic\.js/);
    await db.exec("reset role; update public.cms_categories set status='archived' where id='nova'; set role anon");
    const archived=await createRenderer({...await loadSite(adapter),dynamic:true}).getPages();
    assert.ok(!archived.has('/produtos/produto-cms/'));
    assert.equal((await db.query('select name from storage.objects')).rows.length,0);
    await db.exec(`reset role;
      insert into public.cms_products(id,slug,name,category_id,status) values
        ('luzion-jiaji-l6e','luzion-jiaji-l6e','JIAJI sem fotografia','urban-microcarros','archived');
      insert into public.cms_categories(id,parent_id,slug,name,status) values
        ('escavadoras-guardada','machinery-escavadoras','guardada','Categoria com dependências','published');
    `);
    const cleanup=await readFile(new URL('../supabase/migrations/20261203144000_luzion_catalogue_cleanup.sql',import.meta.url),'utf8');
    await db.exec(cleanup);
    assert.equal((await db.query("select id from public.cms_products where id='luzion-jiaji-l6e'")).rows.length,0);
    assert.equal((await db.query("select id from public.cms_products where id='corta-relvas-amd'")).rows.length,1);
    assert.equal((await db.query("select id from public.cms_categories where id='machinery-escavadoras'")).rows.length,1);
    await db.exec("delete from public.cms_categories where id='escavadoras-guardada'");
    await db.exec(cleanup);
    const cleaned=(await db.query("select id,status from public.cms_categories where id like 'machinery%' order by id")).rows;
    assert.deepEqual(cleaned,[{id:'machinery',status:'archived'}]);
    assert.ok((await db.query("select category_id from public.cms_specifications where category_id='machinery'")).rows.length>0);
    assert.ok((await db.query("select previous from public.cms_audit where entity='cms_products' and operation='DELETE' and previous->>'id'='luzion-jiaji-l6e' and previous->>'status'='archived'")).rows.length>0);
    await db.exec('set role anon');
    const cleanedPages=await createRenderer({...await loadSite(adapter),dynamic:true}).getPages();
    assert.ok(!cleanedPages.has('/maquinaria/'));
    assert.ok(!cleanedPages.has('/jardinagem/maquinas-de-rastos/'));
    await assert.rejects(db.exec('select public.luzion_whatsapp_knowledge()'),{code:'42501'});
    await assert.rejects(db.exec('select chat_context from public.luzion_whatsapp_leads'),{code:'42501'});
    await db.exec(`reset role; set role service_role;
      insert into public.luzion_whatsapp_leads(phone_number) values ('351910000001'),('351910000002');
      insert into public.luzion_whatsapp_messages(message_id,phone_number,direction,body) values
        ('wa-in-test','351910000001','inbound','Quero marcar um test drive.'),
        ('wa-in-follow-up','351910000001','inbound','Quando há disponibilidade?')`);
    const {knowledge}=(await db.query('select public.luzion_whatsapp_knowledge() as knowledge')).rows[0];
    assert.ok(knowledge.products.some(item=>item.id==='raider-s4'));
    assert.ok(!knowledge.products.some(item=>item.id==='luzion-jiaji-l6e'));
    assert.ok(!Object.hasOwn(knowledge.products[0],'stock_quantity'));
    const claim="select public.luzion_whatsapp_claim_reply('351910000001',$1) as status";
    assert.equal((await db.query(claim,['wa-in-test'])).rows[0].status,'claimed');
    assert.equal((await db.query(claim,['wa-in-follow-up'])).rows[0].status,'busy');
    const capture="select public.luzion_whatsapp_capture_handoff($1,'Pessoa de teste',$2,'Pedido recebido',null,$3,$4) as id";
    const {id:waLead}=(await db.query(capture,['351910000001','raider-s4','test-drive',true])).rows[0];
    assert.equal((await db.query(capture,['351910000001','raider-s4','test-drive',true])).rows[0].id,waLead);
    const {id:waSupport}=(await db.query(capture,['351910000002',null,'informacao',false])).rows[0];
    const wa=(await db.query("select product_id,source,status,qualified_at is not null as qualified,details->>'tipo_pedido' as type,follow_up=(now() at time zone 'Europe/Lisbon')::date as due_today from public.cms_enquiries where id=$1",[waLead])).rows[0];
    assert.deepEqual(wa,{product_id:'raider-s4',source:'whatsapp',status:'qualified',qualified:true,type:'test-drive',due_today:true});
    assert.deepEqual((await db.query('select status,follow_up is not null as needs_follow_up from public.cms_enquiries where id=$1',[waSupport])).rows[0],
      {status:'new',needs_follow_up:true});
    const reply="select public.luzion_whatsapp_complete_reply('351910000001','wa-in-test','wa-out-test','A equipa irá responder.',null,now(),$1)";
    const replyState={status:'human',handoff:true,chat_context:{product:'raider-s4'}};
    await db.query(reply,[replyState]);await db.query(reply,[replyState]);
    assert.equal((await db.query(claim,['wa-in-follow-up'])).rows[0].status,'claimed');
    await db.query("update public.luzion_whatsapp_messages set processing_started_at=null where message_id='wa-in-follow-up'");
    assert.equal((await db.query("select count(*)::int as total from public.luzion_whatsapp_messages where message_id='wa-out-test'")).rows[0].total,1);
    await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${agent}'`);
    await assert.rejects(db.query('select public.cms_release_whatsapp_conversation($1)',[waLead]),{code:'42501'});
    await db.exec(`set request.jwt.claim.sub='${admin}'`);
    await db.query('select public.cms_take_over_whatsapp_conversation($1)',[waLead]);
    assert.equal((await db.query('select public.cms_whatsapp_conversation_status($1) as status',[waLead])).rows[0].status.paused,true);
    await db.exec('set role service_role');
    assert.equal((await db.query(claim,['wa-in-follow-up'])).rows[0].status,'done');
    await db.exec('set role authenticated');
    await db.query('select public.cms_release_whatsapp_conversation($1)',[waLead]);
    await db.exec('reset role; set role service_role');
    assert.deepEqual((await db.query("select chat_context from public.luzion_whatsapp_leads where phone_number='351910000001'")).rows[0].chat_context,{product:'raider-s4'});
    assert.equal((await db.query(claim,['wa-in-follow-up'])).rows[0].status,'claimed');
    assert.equal((await http('/api/whatsapp?hub.mode=subscribe&hub.verify_token=isolated-verify&hub.challenge=12345')).body,'12345');
    assert.equal((await http('/api/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345')).status,403);
    const incoming = (id,message,{signed=true,number='123456789',phone='351910000004'}={}) => {
      const body=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{value:{metadata:{phone_number_id:number},
        contacts:[{wa_id:phone,profile:{name:'Pessoa de teste'}}],messages:[{from:phone,id,
          timestamp:String(Math.floor(Date.now()/1000)),...(typeof message==='string'?{type:'text',text:{body:message}}:message)}]}}]}]});
      const signature=signed?'sha256='+createHmac('sha256','isolated-app').update(body).digest('hex'):'sha256='+'0'.repeat(64);
      return http('/api/whatsapp',{method:'POST',body,headers:{'x-hub-signature-256':signature,'content-type':'application/json'}});
    };
    assert.equal((await incoming('wa-unsigned','Humano',{signed:false})).status,403);
    assert.equal((await incoming('wa-wrong-number','Humano',{number:'123456780'})).status,200);
    assert.equal((await incoming('wa-stale',{type:'text',text:{body:'Mensagem antiga'},
      timestamp:String(Math.floor(Date.now()/1000)-3600)})).status,200);
    assert.equal(whatsappReplies.length,0);
    assert.equal((await db.query("select count(*)::int as total from public.luzion_whatsapp_messages where message_id='wa-stale'")).rows[0].total,0);
    assert.equal((await incoming('wa-marta-name','Como se chama?')).status,200);
    assert.equal(whatsappReplies[0].text.body,'Sou a Marta.');
    const martaContact=(await db.query("select id,marta_reply_message_id from public.cms_enquiries where phone='+351910000004'")).rows[0];
    assert.equal(martaContact.marta_reply_message_id,'wa-marta-name');
    assert.deepEqual(typingEvents[0],{messaging_product:'whatsapp',status:'read',message_id:'wa-marta-name',typing_indicator:{type:'text'}});
    assert.equal((await incoming('wa-marta-name','Como se chama?')).status,200);
    assert.equal(whatsappReplies.length,1);
    assert.equal((await db.query("select marta_reply_message_id from public.cms_enquiries where id=$1",[martaContact.id])).rows[0].marta_reply_message_id,'wa-marta-name');
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${admin}'`);
    const martaNotifications=(await db.query('select public.cms_customer_reply_notifications() as result')).rows[0].result;
    assert.ok(martaNotifications.items.some(item=>item.id===martaContact.id && item.reply_kind==='marta'));
    const martaFiltered=(await db.query("select public.cms_search_referral_leads('',null,0,false,'{\"unread\":\"marta\"}'::jsonb) as result")).rows[0].result;
    assert.ok(martaFiltered.items.some(item=>item.id===martaContact.id && item.has_unread_marta_reply));
    await db.query('select public.cms_mark_customer_reply_read($1)',[martaContact.id]);
    assert.ok(!(await db.query('select public.cms_customer_reply_notifications() as result')).rows[0].result.items.some(item=>item.id===martaContact.id));
    await db.exec('reset role; set role service_role');
    assert.equal((await incoming('wa-marta-drive','Quero marcar um test drive do Raider S4.')).status,200);
    assert.equal(whatsappReplies[1].interactive.type,'flow');
    assert.equal(whatsappReplies[1].interactive.action.parameters.flow_cta,'Agendar test drive');
    assert.equal(whatsappReplies[1].interactive.action.parameters.flow_id,'123456789012345');
    assert.equal((await db.query("select count(*)::int as total from public.cms_enquiries where source='whatsapp'")).rows[0].total,3);
    const completed={type:'interactive',interactive:{type:'nfm_reply',nfm_reply:{response_json:JSON.stringify({
      flow_token:'luzion_test_drive:wa-marta-drive',name:'Pessoa de teste',product:'Raider S4',date:'2027-01-15',period:'manha',note:'Prefiro azul'
    })}}};
    assert.equal((await incoming('wa-marta-form',completed)).status,200);
    assert.equal((await incoming('wa-marta-form',completed)).status,200);
    assert.equal(whatsappReplies.length,3);
    const {rows:whatsappLeads}=await db.query(`select e.source,e.status,e.product_id,e.details->>'tipo_pedido' as type,l.chat_context
      from public.cms_enquiries e join public.luzion_whatsapp_leads l on l.crm_enquiry_id=e.id where l.phone_number='351910000004'`);
    assert.deepEqual(whatsappLeads,[{source:'whatsapp',status:'qualified',product_id:null,type:'test-drive',chat_context:{language:'pt',contactNameMissing:false,commercialIntent:'test-drive'}}]);
    assert.match((await db.query("select message from public.cms_enquiries where phone='+351910000004'")).rows[0].message,/Raider S4.*2027-01-15.*manhã.*Prefiro azul/);
    assert.equal((await incoming('wa-marta-follow-up','Qual é o valor?')).status,200);
    assert.match(whatsappReplies[3].text.body,/7\.995/);
    assert.ok(geminiRequests.at(-1).contents.length>1);
    const conversation=(await db.query("select crm_enquiry_id from public.luzion_whatsapp_leads where phone_number='351910000004'")).rows[0].crm_enquiry_id;
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${admin}'`);
    await db.query('select public.cms_take_over_whatsapp_conversation($1)',[conversation]);
    assert.equal((await incoming('wa-marta-paused','Posso passar amanhã?')).status,200);
    assert.equal(whatsappReplies.length,4);
    assert.equal((await db.query('select customer_reply_message_id from public.cms_enquiries where id=$1',[conversation])).rows[0].customer_reply_message_id,'wa-marta-paused');
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${admin}'`);
    const teamNotifications=(await db.query('select public.cms_customer_reply_notifications() as result')).rows[0].result;
    assert.ok(teamNotifications.items.some(item=>item.id===conversation && item.reply_kind==='team'));
    await db.query('select public.cms_mark_customer_reply_read($1)',[conversation]);
    const readNotifications=(await db.query('select public.cms_customer_reply_notifications() as result')).rows[0].result;
    assert.ok(!readNotifications.items.some(item=>item.id===conversation));
    await db.exec('reset role; set role service_role');
    await db.query('update public.luzion_whatsapp_leads set operator_taken_over_at=null where crm_enquiry_id=$1',[conversation]);

    setGraphFailure(true);
    const failedPhone='351910000005';
    assert.equal((await incoming('wa-marta-delivery-failed','Como se chama?',{phone:failedPhone})).status,500);
    setGraphFailure(false);
    assert.equal((await db.query('select handoff_at is not null as flagged from public.luzion_whatsapp_leads where phone_number=$1',[failedPhone])).rows[0].flagged,false);
    assert.equal((await db.query('select count(*)::int as total from public.cms_enquiries where phone=$1',['+'+failedPhone])).rows[0].total,1);
    const attempted=whatsappReplies.length;
    assert.equal((await incoming('wa-marta-delivery-failed','Como se chama?',{phone:failedPhone})).status,200);
    assert.equal(whatsappReplies.length,attempted+1);

    const sessionId='d5d9dfee-636d-4c48-b81b-53276eb37b78';
    const webTurn=(turnId,message)=>http('/api/support-chat',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({sessionId,turnId,message})});
    const firstTurn='d5d9dfee-636d-4c48-b81b-53276eb37b79';
    const nextTurn='d5d9dfee-636d-4c48-b81b-53276eb37b80';
    assert.equal((await webTurn(firstTurn,'Marta quero o carro. O meu email é teste@example.pt.')).status,200);
    const beforeWebRetry=geminiRequests.length;
    const secondWeb=await webTurn(nextTurn,'Sou de Santarém mas já tenho carta');
    assert.equal(secondWeb.status,200);
    assert.equal(JSON.parse(secondWeb.body).context.licence,'held');
    assert.equal(JSON.parse(secondWeb.body).context.locality,'Santarém');
    assert.deepEqual(geminiRequests.slice(beforeWebRetry).map(call=>call.contents.length),[3,1]);
    assert.doesNotMatch(JSON.stringify(geminiRequests[beforeWebRetry].contents),/teste@example.pt/);
    const requestCount=geminiRequests.length;
    assert.equal((await webTurn(nextTurn,'Sou de Santarém mas já tenho carta')).status,200);
    assert.equal(geminiRequests.length,requestCount);
    const thirdWeb=await webTurn('d5d9dfee-636d-4c48-b81b-53276eb37b81','Prefiro pronto pagamento');
    assert.equal(thirdWeb.status,200);
    assert.match(JSON.parse(thirdWeb.body).reply,/A pronto pagamento.*7\.995/);

    const identifiedForm=new URLSearchParams({
      nome:'Contacto teste Marta',email:'teste-marta@example.invalid',mensagem:'Quero saber como reservar.',
      origem:'sandrine',preferencia_contacto:'email',privacidade_confirmada:'sim',chat_session_id:sessionId,request_id:randomUUID()
    });
    const identifiedOptions={method:'POST',remoteAddress:'127.0.0.31',headers:{'content-type':'application/x-www-form-urlencoded'},body:identifiedForm.toString()};
    const identified=await http('/api/enquiries',identifiedOptions);
    assert.equal(identified.status,201,identified.body);
    const webContact=JSON.parse(identified.body).leadId;
    assert.equal((await http('/api/enquiries',identifiedOptions)).status,200);
    const qualificationFor=async id=>(await db.query('select location_zone,license_status,age_info,parental_support,payment_preference,'+
      'campaign_choice,campaign_choice_confirmed,qualification_intent,qualification_source,qualification_summary from public.cms_enquiries where id=$1',[id])).rows[0];
    const webQualification=await qualificationFor(webContact);
    assert.equal(webQualification.location_zone,'Santarém');
    assert.equal(webQualification.license_status,'held');
    assert.equal(webQualification.payment_preference,'cash');
    assert.equal(webQualification.qualification_source,'web');
    const changedWeb=await webTurn(randomUUID(),'Moro em Caldas da Rainha. Tenho 17 anos e a minha mãe pode participar.');
    assert.equal(changedWeb.status,200,changedWeb.body);
    const updatedWeb=await qualificationFor(webContact);
    assert.equal(updatedWeb.location_zone,'Caldas da Rainha');
    assert.equal(updatedWeb.age_info,17);
    assert.equal(updatedWeb.parental_support,true);
    assert.equal(updatedWeb.payment_preference,'cash');

    const phone='351910000006';
    assert.equal((await incoming('wa-sales-1','Marta quero o carro',{phone})).status,200);
    assert.match(whatsappReplies.at(-1).text.body,/De onde és/);
    const beforeWhatsAppRetry=geminiRequests.length;
    assert.equal((await incoming('wa-sales-2','Sou de Santarém mas já tenho carta',{phone})).status,200);
    assert.deepEqual(geminiRequests.slice(beforeWhatsAppRetry).map(call=>call.contents.length),[3,1]);
    assert.match(whatsappReplies.at(-1).text.body,/7\.995/);
    assert.equal((await incoming('wa-sales-3','Prefiro pronto pagamento',{phone})).status,200);
    assert.match(whatsappReplies.at(-1).text.body,/A pronto pagamento.*7\.995/);
    const salesContact=(await db.query('select chat_context from public.luzion_whatsapp_leads where phone_number=$1',[phone])).rows[0];
    assert.equal(salesContact.chat_context.locality,'Santarém');
    assert.equal(salesContact.chat_context.payment,'cash');
    const whatsappContact=(await db.query('select crm_enquiry_id from public.luzion_whatsapp_leads where phone_number=$1',[phone])).rows[0].crm_enquiry_id;
    const waQualification=await qualificationFor(whatsappContact);
    assert.equal(waQualification.location_zone,'Santarém');
    assert.equal(waQualification.license_status,'held');
    assert.equal(waQualification.payment_preference,'cash');
    assert.equal(waQualification.qualification_source,'whatsapp');
    assert.equal((await incoming('wa-sales-3','Prefiro pronto pagamento',{phone})).status,200);
    assert.deepEqual(await qualificationFor(whatsappContact),waQualification);

    // Campaign updates must survive later turns that omit the campaign context.
    await db.query('update public.luzion_whatsapp_leads set chat_context=chat_context || $2::jsonb where phone_number=$1',[phone,
      JSON.stringify({campaignBenefit:'delivery',campaignBenefitConfirmed:true,commercialIntent:'reserve'})]);
    await db.query("update public.luzion_whatsapp_leads set chat_context=chat_context - 'campaignBenefit' - 'campaignBenefitConfirmed' - 'locality' where phone_number=$1",[phone]);
    const waAfter=await qualificationFor(whatsappContact);
    assert.equal(waAfter.campaign_choice,'delivery');
    assert.equal(waAfter.campaign_choice_confirmed,true);
    assert.equal(waAfter.qualification_intent,'reserve');
    assert.equal(waAfter.location_zone,'Santarém');
    assert.match(waAfter.qualification_summary,/Santarém.*Pronto pagamento.*Entrega gratuita/);

    await db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+admin+"'");
    const searchContacts=async(search,filters={})=>(await db.query(
      'select public.cms_search_referral_leads($1,null,0,false,$2) as result',[search,JSON.stringify(filters)])).rows[0].result;
    assert.deepEqual((await searchContacts('santarem',{payment:'cash'})).items.map(item=>item.id),[whatsappContact]);
    assert.deepEqual((await searchContacts('pronto pagamento',{zone:'Caldas'})).items.map(item=>item.id),[webContact]);
    await db.exec("set request.jwt.claim.sub='"+agent+"'");
    assert.equal((await searchContacts('Santarém')).total,0);
    await assert.rejects(db.exec("select public.luzion_submit_web_chat_enquiry('{}',null,null,null,null)"),/permission denied/);
    await db.exec('reset role; set role service_role');

    const agentSettings=(method,values,token='qa-admin')=>({method,
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:values?JSON.stringify(values):undefined});
    assert.equal((await http('/admin/sales-agents')).status,401);
    assert.equal((await http('/admin/sales-agents',agentSettings('GET',null,'qa-agent'))).status,403);
    const roster=JSON.parse((await http('/admin/sales-agents',agentSettings('GET'))).body).agents;
    assert.deepEqual(roster.map(entry=>entry.phone),['+351924698832','+351936626909']);
    const agentDraft={name:'Comercial teste',phone:'+351910000055',active:true,crm_user_id:null};
    const third=await http('/admin/sales-agents',agentSettings('POST',agentDraft));
    assert.equal(third.status,201,third.body);
    const thirdPath='/admin/sales-agents/'+JSON.parse(third.body).id;
    const edited=await http(thirdPath,agentSettings('PATCH',{...agentDraft,name:'Comercial revisto',active:false}));
    assert.equal(edited.status,200,edited.body);
    assert.equal(JSON.parse(edited.body).active,false);
    assert.equal((await http(thirdPath,agentSettings('DELETE'))).status,200);
    assert.equal((await http('/admin/sales-agents',agentSettings('POST',{...agentDraft,phone:'919000000'}))).status,400);
    assert.equal((await http('/admin/sales-agents/'+roster[0].id,agentSettings('PATCH',{...roster[0],crm_user_id:agent}))).status,200);

    await db.exec('update public.luzion_sales_agents set last_whatsapp_inbound_at=now() where active');
    const dispatchStart=whatsappReplies.length;
    const acceptedCall=await incoming('wa-sales-call','Podem ligar-me depois das 12h.',{phone});
    assert.equal(acceptedCall.status,200,acceptedCall.body);
    const alerts=whatsappReplies.slice(dispatchStart).filter(payload=>payload.interactive?.type==='button');
    assert.deepEqual(alerts.map(payload=>payload.to).sort(),roster.map(entry=>entry.phone.slice(1)).sort());
    for(const alert of alerts) {
      assert.match(alert.interactive.body.text,/Santarém[\s\S]*Pronto pagamento[\s\S]*depois das 12h/);
    }
    const latest=await db.query('select lead_notified_at is not null as notified from public.cms_enquiries where id=$1',[whatsappContact]);
    assert.equal(latest.rows[0].notified,true);
    const beforeAck=whatsappReplies.length;
    assert.equal((await incoming('wa-sales-call','Podem ligar-me depois das 12h.',{phone})).status,200);
    assert.equal(whatsappReplies.length,beforeAck);
    assert.equal((await incoming('wa-sales-ok','Ok',{phone})).status,200);
    assert.equal(whatsappReplies.at(-1).text.body,'Combinado! Até já.');

    const click=(alert,index)=>incoming('agent-claim-'+index,{type:'interactive',interactive:{type:'button_reply',
      button_reply:{id:alert.interactive.action.buttons[0].reply.id}}},{phone:alert.to});
    const startClaims=whatsappReplies.length;
    const simultaneous=await Promise.all(alerts.map(click));
    assert.ok(simultaneous.every(response=>response.status===200));
    const claimReplies=whatsappReplies.slice(startClaims).filter(payload=>payload.type==='text');
    assert.equal(claimReplies.filter(payload=>payload.text.body.includes('atribuída a ti')).length,1);
    assert.equal(claimReplies.filter(payload=>payload.text.body.includes('já foi assumida por')).length,1);
    const assigned=(await db.query('select e.assigned_agent_id,e.assigned_agent_name,w.operator_taken_over_at is not null as paused '+
      'from public.cms_enquiries e join public.luzion_whatsapp_leads w on w.crm_enquiry_id=e.id where e.id=$1',[whatsappContact])).rows[0];
    assert.equal(assigned.paused,true);
    assert.ok(roster.some(entry=>entry.id===assigned.assigned_agent_id && entry.name===assigned.assigned_agent_name));
    const beforeRepeatedClick=whatsappReplies.length;
    assert.equal((await click(alerts[0],0)).status,200);
    assert.equal(whatsappReplies.length,beforeRepeatedClick);
    assert.equal((await incoming('wa-sales-while-paused','Posso escolher outra cor?',{phone})).status,200);
    assert.equal(whatsappReplies.length,beforeRepeatedClick);
    const claimWeb=await http('/admin/sales-leads/'+webContact+'/claim',agentSettings('POST',null,'qa-agent'));
    assert.equal(claimWeb.status,200,claimWeb.body);
    assert.equal((await db.query('select assigned_to from public.cms_enquiries where id=$1',[webContact])).rows[0].assigned_to,agent);
    const pausedWebsite=await webTurn(randomUUID(),'Mais uma pergunta.');
    assert.deepEqual(JSON.parse(pausedWebsite.body),{paused:true});
    assert.equal((await db.query('select customer_reply_message_id from public.cms_enquiries where id=$1',[webContact])).rows[0].customer_reply_message_id.startsWith('web:'),true);
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${agent}'`);
    const agentUnread=(await db.query('select public.cms_customer_reply_notifications() as result')).rows[0].result;
    assert.ok(agentUnread.total>=1);
    assert.ok(agentUnread.items.some(item=>item.id===webContact));
    assert.ok(agentUnread.items.some(item=>item.id===webContact && item.reply_kind==='team'));
    await db.query('select public.cms_mark_customer_reply_read($1)',[webContact]);
    assert.ok(!(await db.query('select public.cms_customer_reply_notifications() as result')).rows[0].result.items.some(item=>item.id===webContact));

    await db.exec(`reset role; update public.cms_users set enabled=false where user_id='${admin}'; set role authenticated; set request.jwt.claim.sub='${admin}'`);
    await assert.rejects(db.exec('select public.cms_traffic_report(7,0,null)'),/Permission denied/);
    assert.equal((await db.query("select id from public.cms_products where status='draft'")).rows.length,0);
    await assert.rejects(db.exec("insert into public.cms_categories(id,slug,name) values ('revoked','revoked','Sem acesso')"),/row-level security/);
  } finally {await db.close();}
});

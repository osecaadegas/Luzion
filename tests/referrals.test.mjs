import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {runInNewContext} from 'node:vm';
import {PGlite} from '@electric-sql/pglite';
import {referralCode,referralHandlers,safeReferralDestination} from '../cms/referrals.mjs';

test('affiliate reports wait six hours before refreshing automatically',async()=>{
  const script=await readFile(new URL('../assets/site/public-account.mjs',import.meta.url),'utf8');
  const interval=script.match(/^const affiliateRefreshInterval=.*$/m)[0];
  const dashboard=script.slice(script.indexOf('async function partnerDashboard('),script.indexOf('async function supplierDashboard('));
  const sixHours=21600000;
  const listeners=new Map();
  const control=()=>({setAttribute(){},replaceChildren(){}});
  const document={hidden:false,addEventListener:(type,fn)=>listeners.set(type,fn)};
  const navigator={onLine:true};
  let now=0,timer,requests=0;
  await runInNewContext(interval+'\n'+dashboard+"\npartnerDashboard({}, {affiliate_id:'partner'});",{
    document,navigator,window:{addEventListener:(type,fn)=>listeners.set(type,fn)},
    Date:class extends Date {static now(){return now;}},
    setTimeout:(fn,delay)=>{assert.equal(delay,sixHours);timer=fn;},
    clearTimeout(){},portal:control(),section:control,make:control,rows(){},button(){},
    past:()=> '2026-11-04',today:()=> '2026-12-03',field:(_box,_label,_type,value)=>({value}),
    amount:()=> '0 €',documents:async()=>{},
    rpc:async()=>{requests++;return {codes:[],conversions:[],payouts:[]};}
  });
  assert.equal(requests,1);
  now=sixHours-1;
  await listeners.get('visibilitychange')();
  await listeners.get('online')();
  assert.equal(requests,1);
  now=sixHours;
  document.hidden=true;
  await timer();
  assert.equal(requests,1);
  document.hidden=false;
  await listeners.get('visibilitychange')();
  await listeners.get('online')();
  assert.equal(requests,2);
  now+=sixHours;
  await timer();
  assert.equal(requests,3);
});

test('referral input only accepts a code and a relative public destination',()=>{
  assert.equal(referralCode(' creator01 '),'CREATOR01');
  for(const path of ['//example.invalid/','/admin/','/produtos/../','https://example.invalid/','/account/','/produtos/?x=1']) {
    assert.equal(safeReferralDestination(path),false,path);
  }
  assert.equal(safeReferralDestination('/produtos/raider-s4/'),true);
});

test('referral HTTP routes only create a tracking cookie on consent and serve first-party QR codes',async()=>{
  const calls=[];
  const service={async rpc(name,args) {
    calls.push(name);
    if(name==='cms_resolve_referral') return {data:{status:'active',code:args.p_code,destination:args.p_code==='BAD'?'//elsewhere.invalid/':'/produtos/'}};
    if(name==='cms_record_referral') return {data:{id:randomUUID(),code:'CREATOR01',max_age:172800}};
    throw new Error(name);
  }};
  const send=(_res,status,body,_type,headers)=>({status,body,headers});
  const handlers=referralHandlers({db:null,service,send,origin:'https://luzion.invalid',fromSite:()=>true,allow:()=>true});
  const blocked=await handlers.redirect({url:'/r/BAD'},null,'BAD');
  assert.equal(blocked.status,404);
  assert.equal(blocked.headers.Location,undefined);
  const landing=await handlers.redirect({url:'/r/CREATOR01?utm_source=instagram'},null,'CREATOR01');
  assert.equal(landing.headers.Location,'/produtos/?ref=CREATOR01&utm_source=instagram');
  assert.equal(landing.headers['Set-Cookie'],undefined);
  const req=input=>Object.assign(Readable.from([Buffer.from(JSON.stringify(input))]),{headers:{}});
  const denied=await handlers.post(req({code:'CREATOR01',event:randomUUID(),consent:false}),null,'/api/referrals/visit');
  assert.equal(denied.status,400);
  assert.ok(!calls.includes('cms_record_referral'));
  const accepted=await handlers.post(req({code:'CREATOR01',event:randomUUID(),consent:true}),null,'/api/referrals/visit');
  assert.equal(accepted.status,200);
  assert.ok(accepted.headers['Set-Cookie'].every(value=>value.includes('HttpOnly; SameSite=Lax; Secure')));
  const qr=await handlers.qr(null,'CREATOR01');
  assert.equal(qr.status,200);
  assert.match(qr.body,/^<svg/);
  assert.match(qr.headers['Content-Security-Policy'],/default-src 'none'/);
});

test('referral attribution, verified accounts, completion, commission and payout remain tenant-scoped',async()=>{
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(
        id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz not null default now());
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;
      grant usage on schema auth to anon,authenticated,service_role;
      create schema storage; create table storage.buckets(id text primary key,name text, public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(bucket_id text,name text); alter table storage.objects enable row level security;
      grant usage on schema storage to anon,authenticated;
      grant select,insert on storage.objects to anon,authenticated;
    `);
    const migrations=['20261202193511_luzion_cms','20261202231000_luzion_traffic','20261203100000_luzion_commerce',
      '20261203101000_luzion_business_intelligence','20261203102000_luzion_catalogue_workflows',
      '20261203143000_luzion_vehicle_configurations','20261203145150_luzion_procurement','20261203173000_luzion_referrals',
      '20261203174000_luzion_affiliate_finance','20261203175000_luzion_partner_documents','20261203180000_luzion_supplier_portal',
      '20261203181000_luzion_campaign_archive','20261204093137_luzion_supplier_catalogue_workflow','20261204100000_luzion_admin_overview',
      '20261204130515_luzion_standard_vat','20261209120000_luzion_staff_email_directory'];
    for (const migration of migrations) await db.exec(await readFile(new URL('../supabase/migrations/'+migration+'.sql',import.meta.url),'utf8'));
    const [admin,firstUser,secondUser,customer,existing]=Array.from({length:5},()=>randomUUID());
    await db.query(`insert into auth.users(id,email,email_confirmed_at) values
      ($1,'admin@example.invalid',now()),($2,'first@example.invalid',now()),($3,'second@example.invalid',now()),($4,'existing@example.invalid',now())`,[admin,firstUser,secondUser,existing]);
    await db.query("insert into public.cms_users(user_id,role) values ($1,'admin'),($2,'commercial')",[admin,existing]);
    await db.exec(`insert into public.cms_categories(id,slug,name,status) values ('urban','mobilidade','Mobilidade','published');
      insert into public.cms_products(id,category_id,slug,name,status,stock_quantity,data)
        values('car','urban','carro','Veículo de teste','published',10,'{"shortDescription":"Veículo comercial"}');`);
    const as=async(role,id='')=>{
      await db.exec('reset role; set role '+role);
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    };
    const call=async(name,args=[])=>{
      const placeholders=args.map((_,index)=>'$'+(index+1)).join(',');
      return (await db.query('select public.'+name+'('+placeholders+') as value',args)).rows[0].value;
    };
    await as('authenticated',admin);
    const directory=await db.query('select user_id,email,role from public.cms_staff_directory()');
    assert.deepEqual(directory.rows.find(item=>item.user_id===existing),
      {user_id:existing,email:'existing@example.invalid',role:'commercial'});
    await as('authenticated',existing);
    await assert.rejects(db.query('select * from public.cms_staff_directory()'),{code:'42501'});
    await as('authenticated',admin);
    await assert.rejects(call('cms_revoke_staff_access',[admin]),{code:'42501'});
    await call('cms_revoke_staff_access',[existing]);
    assert.deepEqual((await db.query('select role,enabled from public.cms_users where user_id=$1',[existing])).rows,
      [{role:'commercial',enabled:false}]);
    const campaign=(await db.query("insert into public.cms_campaigns(name,code,channel,starts_on) values('Campanha de teste','teste-arquivo','social',current_date-1) returning id")).rows[0].id;
    const first=await call('cms_save_affiliate',[null,'Parceiro A','first@example.invalid',true]);
    const second=await call('cms_save_affiliate',[null,'Parceiro B','second@example.invalid',true]);
    const terms={destination:'/produtos/',platform:'Instagram',rate:300,window_days:90,starts_on:'2000-01-01',status:'active',notes:''};
    const firstCode=await call('cms_save_referral_code',[null,{...terms,affiliate_id:first,code:'CREATOR01',product_id:'car',campaign_id:campaign}]);
    await call('cms_save_referral_code',[null,{...terms,affiliate_id:second,code:'CREATOR02'}]);
    const quickCode=await call('cms_save_referral_code',[null,{affiliate_id:second,code:'QUICK03',destination:'/',
      platform:'',rate:200,window_days:90,starts_on:'2000-01-01',status:'active',notes:''}]);
    await db.exec('reset role');
    assert.deepEqual((await db.query('select platform,notes from public.cms_referral_codes where id=$1',[quickCode])).rows,
      [{platform:'',notes:''}]);
    await as('authenticated',admin);
    await assert.rejects(call('cms_save_referral_code',[null,{...terms,affiliate_id:second,code:'EVIL03',destination:'//example.invalid/'}]),{code:'23514'});
    await as('anon');
    await assert.rejects(db.query('select * from public.cms_staff_directory()'),{code:'42501'});
    await assert.rejects(call('cms_revoke_staff_access',[existing]),{code:'42501'});
    await assert.rejects(call('cms_resolve_referral',['CREATOR01']),{code:'42501'});
    await as('service_role');
    assert.equal((await call('cms_resolve_referral',['creator01'])).status,'active');
    const visitor=randomUUID();
    const event=randomUUID();
    const visit=await call('cms_record_referral',['CREATOR01',visitor,null,'/produtos/','instagram.com',{},event]);
    const previousTraffic=randomUUID(),archivedTraffic=randomUUID();
    const traffic=id=>db.query("insert into public.cms_traffic_visits(visit_id,entry_path,device,campaign_id) values($1,'/','desktop',$2) returning campaign_id",[id,campaign]);
    assert.equal((await traffic(previousTraffic)).rows[0].campaign_id,campaign);
    await as('authenticated',admin);
    await db.query('update public.cms_campaigns set archived=true where id=$1',[campaign]);
    await as('service_role');
    assert.equal((await call('cms_resolve_referral',['CREATOR01'])).status,'inactive');
    assert.equal(await call('cms_record_referral',['CREATOR01',randomUUID(),null,'/',null,{}]),null);
    assert.equal((await traffic(archivedTraffic)).rows[0].campaign_id,null);
    assert.equal((await db.query('select campaign_id from public.cms_traffic_visits where visit_id=$1',[previousTraffic])).rows[0].campaign_id,campaign);
    await as('authenticated',admin);
    await db.query('update public.cms_campaigns set archived=false where id=$1',[campaign]);
    await as('service_role');
    assert.equal((await call('cms_resolve_referral',['CREATOR01'])).status,'active');
    await call('cms_record_referral',['CREATOR01',visitor,visit.id,'/produtos/','instagram.com',{},event]);
    const returning=await call('cms_record_referral',['CREATOR02',visitor,visit.id,'/produtos/',null,{}]);
    assert.equal(returning.id,visit.id);
    assert.equal(returning.code,'CREATOR01');
    assert.equal(await call('cms_bind_referral',[visit.id,existing]),false);
    await db.exec('reset role');
    await db.query("insert into auth.users(id,email,email_confirmed_at) values ($1,'buyer@example.invalid',now())",[customer]);
    await as('service_role');
    assert.equal(await call('cms_bind_referral',[visit.id,customer]),true);
    assert.equal(await call('cms_bind_referral',[visit.id,customer]),true);
    const lead=randomUUID();
    const form={id:lead,name:'Cliente reservado',email:'buyer@example.invalid',phone:'910000000',source:'/contactos/',
      message:'Pedido de veículo',product_id:'car',details:{tipo_pedido:'test-drive'}};
    assert.equal(await call('cms_referral_enquiry',[form,'CREATOR02',visit.id,customer]),true);
    assert.equal(await call('cms_referral_enquiry',[form,'CREATOR02',visit.id,customer]),false);
    assert.equal((await db.query('select referral_code_id from public.cms_enquiries where id=$1',[lead])).rows[0].referral_code_id,firstCode);
    await as('authenticated',customer);
    assert.equal((await call('cms_customer_portal')).affiliate,false);
    assert.equal((await call('cms_customer_portal')).enquiries.length,1);
    await assert.rejects(call('cms_save_affiliate',[null,'Intruso','bad@example.invalid',true]),{code:'42501'});
    await as('authenticated',admin);
    const crm=await call('cms_search_referral_leads',['','',0,false,{code:'CREATOR01'}]);
    assert.equal(crm.total,0);
    const filtered=await call('cms_search_referral_leads',['',null,0,false,{code:'CREATOR01',category:'urban'}]);
    assert.equal(filtered.items[0].affiliate,'Parceiro A');
    const documentPath='enquiries/'+lead+'/'+randomUUID()+'.pdf';
    await db.query("insert into storage.objects(bucket_id,name) values('luzion-commercial-documents',$1)",[documentPath]);
    await call('cms_save_commercial_document',[lead,documentPath,'Proposta']);
    await as('authenticated',customer);
    assert.equal((await call('cms_my_commercial_documents',['enquiries']))[0].path,documentPath);
    await as('authenticated',secondUser);
    assert.deepEqual(await call('cms_my_commercial_documents',['enquiries']),[]);
    await as('authenticated',admin);
    const {today}=(await db.query("select (now() at time zone 'Europe/Lisbon')::date::text as today")).rows[0];
    const register=async(id,qty,payment)=>call('cms_register_configured_sale',[id,'car',lead,null,null,today,qty,1000,0,6,500,40,payment,null,null]);
    const sale=randomUUID(), secondSale=randomUUID();
    await register(sale,1,'pending');
    const saleTax=(await db.query('select vat_rate::int,vat_amount::int from public.cms_sales where id=$1',[sale])).rows[0];
    assert.deepEqual(saleTax,{vat_rate:23,vat_amount:230});
    await assert.rejects(call('cms_finish_affiliate_sale',[sale,null,'not_applicable','pending']),/pagamento integral/);
    await db.query("update public.cms_sales set payment_status='paid' where id=$1",[sale]);
    await call('cms_finish_affiliate_sale',[sale,'STOCK-1','not_applicable','pending']);
    await call('cms_finish_affiliate_sale',[sale,'STOCK-1','not_applicable','pending']);
    await register(secondSale,2,'paid');
    await call('cms_finish_affiliate_sale',[secondSale,null,'not_applicable','delivered']);
    await call('cms_save_referral_code',[firstCode,{...terms,affiliate_id:first,code:'CREATOR01',product_id:'car',revision:1,rate:950}]);
    let report=await call('cms_affiliate_report',[today,today,first]);
    assert.equal(report.units,3);
    assert.equal(report.clicks,1);
    assert.equal(report.registrations,1);
    assert.equal(report.daily[0].units,3);
    assert.deepEqual(report.conversions.map(item=>item.commission).sort((a,b)=>a-b),[300,600]);
    assert.equal(report.gross,1420);
    assert.equal(report.contribution,520);
    assert.equal(report.revenueVat,3690);
    assert.equal(report.productPerformance[0].units,3);
    assert.ok(report.conversions.every(item=>item.cost>0 && item.contribution>0));
    const overview=await call('cms_admin_overview',[today,today,'urban',null,'social',first]);
    assert.equal(overview.gross,3690);
    assert.equal(overview.net,3000);
    assert.equal(overview.profit,1420);
    assert.equal(overview.units,3);
    assert.equal(overview.affiliateSales,2);
    assert.equal(overview.commissions,900);
    assert.equal(overview.daily[0].units,3);
    assert.equal(overview.stock,7);
    assert.ok((await call('cms_admin_channels',[])).includes('social'));
    assert.equal((await call('cms_admin_overview',[today,today,'urban',null,'__direct__',null])).units,0);
    assert.equal((await call('cms_admin_overview',[today,today,null,randomUUID(),null,null])).units,0);
    await assert.rejects(call('cms_move_lead_stage',[lead,'new','qualified']),/já foi atualizado/);
    await call('cms_move_lead_stage',[lead,'won','negotiation']);
    assert.equal((await db.query("select event from public.cms_lead_activity where lead_id=$1 and stage='negotiation'",[lead])).rows[0].event,'stage_changed');
    await call('cms_move_lead_stage',[lead,'negotiation','won']);
    const proposal=randomUUID();
    assert.equal(await call('cms_make_lead_proposal',[proposal,lead,'car',2,990,13,today,'Entrega a combinar.']),proposal);
    const quote=(await db.query('select product_name,unit_net,quantity,vat_rate,terms from public.cms_lead_proposals where id=$1',[proposal])).rows[0];
    assert.equal(quote.product_name,'Veículo de teste');
    assert.equal(Number(quote.unit_net),990);
    assert.equal(quote.quantity,2);
    assert.equal(Number(quote.vat_rate),23);
    const supplier=(await db.query("insert into public.cms_partners(kind,name) values('supplier','Fornecedor de teste') returning id")).rows[0].id;
    const model=(await db.query("insert into public.cms_supplier_models(supplier_id,manufacturer,name,reference,category,currency,product_id) values($1,'Fábrica','Veículo de teste','A','Microcarros','EUR','car') returning id",[supplier])).rows[0].id;
    const order=randomUUID();
    await call('cms_save_purchase_order',[order,null,{supplier_id:supplier,currency:'EUR',target:1,shipping:0},
      [{model_id:model,quantity:1,unit_price:550,configuration:{}}]]);
    for(const [index,state] of ['pending_approval','ready','sent','confirmed','production','ready_shipping','shipped','received'].entries()) {
      await call('cms_transition_purchase_order',[order,index+1,state,'']);
    }
    await call('cms_receive_vehicle',[order,1,'VIN-001']);
    assert.equal(await call('cms_set_vehicle_locations',[['VIN-001'],'Armazém A']),1);
    await assert.rejects(call('cms_set_vehicle_locations',[['VIN-001','UNKNOWN'],'Armazém B']),/já não está disponível/);
    const inventory=await call('cms_admin_inventory_units',['armazém a',0]);
    assert.equal(inventory.total,1);
    assert.equal(inventory.items[0].order_id,order);
    assert.equal(Number(inventory.items[0].unit_price),550);
    assert.equal(inventory.items[0].storage_location,'Armazém A');
    const adjustment=randomUUID();
    await call('cms_reverse_affiliate_sale',[adjustment,secondSale,1,1000,500,'Devolução parcial']);
    await call('cms_reverse_affiliate_sale',[adjustment,secondSale,1,1000,500,'Devolução parcial']);
    await call('cms_review_commission',[sale,'approved']);
    const payout=await call('cms_schedule_affiliate_payout',[first,[sale],'Transferência de teste']);
    assert.equal(await call('cms_schedule_affiliate_payout',[first,[sale],'Transferência de teste']),payout);
    await call('cms_confirm_affiliate_payout',[payout,'Referência de confirmação']);
    await as('authenticated',firstUser);
    await assert.rejects(call('cms_admin_overview',[today,today,null,null,null,null]),{code:'42501'});
    await assert.rejects(call('cms_set_vehicle_locations',[['VIN-001'],'Armazém']),{code:'42501'});
    await assert.rejects(call('cms_move_lead_stage',[lead,'won','new']),/indisponível/);
    await assert.rejects(call('cms_make_lead_proposal',[randomUUID(),lead,'car',1,990,23,today,'']),{code:'42501'});
    assert.equal((await db.query('select * from public.cms_lead_proposals')).rows.length,0);
    assert.equal((await call('cms_customer_portal')).affiliate,true);
    report=await call('cms_affiliate_report',[today,today,first]);
    assert.equal(report.units,2);
    assert.equal(report.paid,300);
    assert.equal(report.pending,300);
    assert.equal(report.payouts.length,1);
    assert.equal(report.revenue,null);
    assert.ok(!JSON.stringify(report).includes('Cliente reservado'));
    assert.ok(!JSON.stringify(report).includes('buyer@example.invalid'));
    assert.ok(!Object.hasOwn(report.conversions[0],'gross'));
    assert.ok(!Object.hasOwn(report.conversions[0],'cost'));
    assert.ok(!Object.hasOwn(report.conversions[0],'contribution'));
    assert.ok(!Object.hasOwn(report.codes[0],'notes'));
    await assert.rejects(call('cms_affiliate_report',[today,today,second]),{code:'42501'});
    await assert.rejects(db.exec('select * from public.cms_affiliate_commissions'),{code:'42501'});
    await assert.rejects(call('cms_review_commission',[secondSale,'approved']),{code:'42501'});
    await as('authenticated',secondUser);
    await call('cms_customer_portal');
    assert.equal((await call('cms_affiliate_report',[today,today,second])).conversions.length,0);
    await as('authenticated',admin);
    await call('cms_reverse_affiliate_sale',[randomUUID(),sale,1,1000,500,'Devolução após pagamento']);
    await call('cms_review_commission',[secondSale,'approved']);
    await assert.rejects(call('cms_schedule_affiliate_payout',[first,[secondSale],'Saldo insuficiente']),/saldo.*positivo/i);
    const thirdSale=randomUUID();
    await register(thirdSale,1,'paid');
    await call('cms_finish_affiliate_sale',[thirdSale,null,'not_applicable','delivered']);
    await call('cms_review_commission',[thirdSale,'approved']);
    const recovered=await call('cms_schedule_affiliate_payout',[first,[secondSale,thirdSale],'Lote mensal']);
    report=await call('cms_affiliate_report',[today,today,first]);
    assert.equal(report.payouts.find(item=>item.id===recovered).amount,950);
    assert.equal(report.recoveries,0);
    await call('cms_cancel_affiliate_payout',[recovered]);
    await assert.rejects(call('cms_confirm_affiliate_payout',[recovered,'Transferência cancelada']),/agendado por confirmar/);
    report=await call('cms_affiliate_report',[today,today,first]);
    assert.equal(report.approved,1250);
    assert.equal(report.recoveries,300);
    await as('service_role');
    const explicit={...form,id:randomUUID(),email:'guest@example.invalid'};
    assert.equal(await call('cms_referral_enquiry',[explicit,'CREATOR02',null,null]),true);
    assert.ok((await db.query('select referral_code_id from public.cms_enquiries where id=$1',[explicit.id])).rows[0].referral_code_id);
    await as('authenticated',secondUser);
    await assert.rejects(call('cms_revoke_affiliate_access',[second]),{code:'42501'});
    await as('authenticated',admin);
    await call('cms_revoke_affiliate_access',[second]);
    await as('authenticated',secondUser);
    assert.equal((await call('cms_customer_portal')).affiliate,false);
    await assert.rejects(call('cms_affiliate_report',[today,today,second]),{code:'42501'});
  }finally{await db.close();}
});

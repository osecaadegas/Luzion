import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import Excel from 'exceljs';
import {buildReportWorkbook} from '../src/modules/relatorios/workbook.js';
import {includesGoal,salesIntervals} from '../src/modules/relatorios/data.js';
import {referenceOptions} from '../src/modules/parceiros/index.js';

const migration=name=>readFile(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8');

test('editing a referral preserves its current campaign even when the campaigns table is filtered by RLS',()=>{
  const current=randomUUID();
  assert.deepEqual(referenceOptions([],'Sem campanha',current,'Campanha atual'),{'':'Sem campanha',[current]:'Campanha atual'});
  assert.deepEqual(referenceOptions([{id:current,name:'Nome publicado'}],'Sem campanha',current,'Nome anterior'),
    {'':'Sem campanha',[current]:'Nome publicado'});
  assert.deepEqual(referenceOptions([],'Sem campanha',null),{'':'Sem campanha'});
});

test('reports preserve overview scopes, isolate personal goals and keep partner data private',async()=>{
  const db=new PGlite();
  const [admin,analyst,affiliate,client,partner,code,lead,sale,manager,finance,commercial,supplier,order]=Array.from({length:13},()=>randomUUID());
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
    `);
    for (const name of ['20261202193511_luzion_cms','20261202231000_luzion_traffic','20261203100000_luzion_commerce',
      '20261203101000_luzion_business_intelligence','20261203102000_luzion_catalogue_workflows',
      '20261203143000_luzion_vehicle_configurations','20261203145150_luzion_procurement','20261203173000_luzion_referrals',
      '20261203174000_luzion_affiliate_finance','20261203175000_luzion_partner_documents','20261203180000_luzion_supplier_portal',
      '20261203181000_luzion_campaign_archive','20261204093137_luzion_supplier_catalogue_workflow','20261204100000_luzion_admin_overview',
      '20261204123028_luzion_purchase_order_receiving','20261204123920_luzion_purchase_order_trash',
      '20261204125449_luzion_purchase_order_container_costs','20261204143738_luzion_colour_options_quoted_price',
      '20261208204756_luzion_stock_adjustment_reason','20261208204803_luzion_purchase_order_batch_receipts',
      '20261208204812_luzion_order_stock_movement_links','20261208204822_luzion_supplier_order_checklist',
      '20261209091500_luzion_supplier_receipt_actual_variants','20261216104422_luzion_pending_processing_orders',
      '20261216105147_luzion_pending_order_drilldown',
      '20261216205932_luzion_sales_breakdown','20261216205932_luzion_sales_breakdown']) await db.exec(await migration(name));
    const as=async id=>{
      await db.exec('reset role; set role authenticated');
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    };
    const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
    const today=await scalar("select (now() at time zone 'Europe/Lisbon')::date::text");
    const month=today.slice(0,7)+'-01';
    await db.query('insert into auth.users(id) values($1),($2),($3),($4)',[admin,analyst,affiliate,client]);
    await db.query("insert into public.cms_users(user_id,role,display_name) values($1,'admin','Gestão'),($2,'analyst','Análise'),($3,'affiliate_manager','Parceiros')",[admin,analyst,affiliate]);
    await db.query('insert into auth.users(id) values($1),($2),($3)',[manager,finance,commercial]);
    await db.query("insert into public.cms_users(user_id,role) values($1,'manager'),($2,'finance_manager'),($3,'commercial')",[manager,finance,commercial]);
    await db.query("insert into public.cms_partners(id,kind,name,private_data) values($1,'supplier','Fornecedor','{}')",[supplier]);
    await db.query(`insert into public.cms_purchase_orders(id,supplier_id,number,created_by,supplier_snapshot,company_snapshot,status,currency,target)
      values($1,$2,'A-123',$3,'{"name":"Fornecedor"}','{}','processing','EUR',4)`,[order,supplier,admin]);
    await db.exec(`insert into public.cms_categories(id,slug,name,status) values ('urban','mobilidade','Mobilidade','published');
      insert into public.cms_products(id,category_id,slug,name,status,stock_quantity,data)
        values('car','urban','carro','Veículo de teste','published',10,'{"shortDescription":"Veículo comercial"}');`);
    await db.query("insert into public.cms_affiliates(id,name,email) values($1,'Loja','team@example.invalid')",[partner]);
    await db.query("insert into public.cms_referral_codes(id,affiliate_id,code,rate) values($1,$2,'LOJA',50)",[code,partner]);
    await db.query(`insert into public.cms_enquiries(id,name,email,source,message,product_id,referral_code_id) values
      ($1,'Cliente','client@example.invalid','website','Comprar um carro','car',$2),($3,'Cliente 2','other@example.invalid','website','Oferta','car',$2)`,[lead,code,randomUUID()]);
    await db.query(`insert into public.cms_sales(id,product_id,category_id,lead_id,salesperson,sold_on,quantity,unit_price_net,
      discount_net,vat_rate,unit_cost,additional_cost,payment_status,completed_at,financing_status)
      values($1,'car','urban',$2,$3,$4,2,1000,0,23,500,40,'paid',now(),'approved')`,[sale,lead,admin,today]);
    await db.query(`insert into public.cms_affiliate_commissions(sale_id,affiliate_id,code_id,agreement_revision,unit_rate,units,amount,revenue,gross_profit)
      values($1,$2,$3,1,50,2,100,2000,960)`,[sale,partner,code]);
    const overview=(channel=null,scope=null)=>scalar("select public.cms_sales_breakdown($1,$1,'urban',null,$2,$3)",[today,channel,scope]);
    const ranking=()=>scalar("select public.cms_partner_performance($1,$1,null)",[today]);
    const goal=()=>scalar("select count(*)::int from public.cms_sales_goals");
    await as(admin);
    const allSales=()=>scalar('select public.cms_sales_breakdown($1,$1)',[today]);
    const general=await allSales();
    assert.equal(general.pendingOrders,1);
    assert.deepEqual(general.pendingOrderRows.map(entry=>[entry.id,entry.status]),[[order,'processing']]);
    const stats=await overview('website',partner);
    assert.equal(stats.net,2000);
    assert.deepEqual(stats.byProduct,[{label:'Veículo de teste',units:2,revenue:2000,profit:960}]);
    assert.deepEqual(stats.byEmployee,[{label:'Gestão',units:2,revenue:2000,profit:960}]);
    assert.deepEqual(stats.byChannel,[{label:'website',units:2,revenue:2000}]);
    assert.deepEqual(stats.financing,{approved:1});
    assert.deepEqual(stats.partnerOptions,[{id:partner,name:'Loja'}]);
    const report=buildReportWorkbook(Excel,{data:stats,applied:[['De',today],['Até',today],['Canal','Website']],goal:20});
    const exportFile=new Excel.Workbook();
    await exportFile.xlsx.load(await report.xlsx.writeBuffer());
    assert.equal(exportFile.getWorksheet('Resumo').getCell('B4').value,'Website');
    assert.equal(exportFile.getWorksheet('Modelos').getCell('C2').value,stats.net);
    assert.equal(exportFile.getWorksheet('Modelos').getCell('D2').value,stats.profit);
    assert.equal(exportFile.getWorksheet('Modelos').getCell('E2').value,stats.profit/stats.net);
    assert.equal(exportFile.getWorksheet('Comerciais').getCell('A2').value,'Gestão');
    assert.equal(exportFile.getWorksheet('Canais').getCell('A2').value,'Website');
    assert.equal(exportFile.getWorksheet('Financiamento').getCell('B2').value,1);
    assert.deepEqual(salesIntervals(stats.daily,today,today),[{from:today,until:today,units:2,revenue:2000}]);
    assert.equal(includesGoal({from:month,until:today}),true);
    assert.equal(includesGoal({from:month,until:today,channel:'website'}),false);
    assert.equal((await overview('__direct__')).byChannel.length,0);
    assert.equal((await overview(null,randomUUID())).byProduct.length,0);
    const partners=await ranking();
    assert.deepEqual(partners.partnerRanking,[{id:partner,label:'Loja',codes:['LOJA'],leads:2,sales:1,commissions:100}]);
    assert.equal(partners.periodCommissions,partners.partnerRanking[0].commissions);
    await db.query("insert into public.cms_sales_goals(goal_month,units) values($1,10)",[month]);
    await db.query("insert into public.cms_sales_goals(goal_month,units) values($1,20) on conflict(user_id,goal_month) do update set units=excluded.units",[month]);
    assert.equal(await scalar('select units from public.cms_sales_goals'),20);
    await assert.rejects(db.query("insert into public.cms_sales_goals(goal_month,units) values($1::date + 1,10)",[month]),{code:'23514'});
    await as(manager);
    assert.equal((await allSales()).byEmployee[0].label,'Gestão');
    assert.equal(await goal(),0);
    await as(analyst);
    assert.equal(await goal(),0);
    await assert.rejects(db.query("insert into public.cms_sales_goals(user_id,goal_month,units) values($1,$2,10)",[admin,month]),{code:'42501'});
    const aggregate=await overview();
    assert.equal(aggregate.byEmployee,null);
    assert.equal(aggregate.partnerOptions,null);
    assert.equal(aggregate.pendingOrderRows,null);
    assert.equal(aggregate.byProduct[0].units,2);
    assert.equal(buildReportWorkbook(Excel,{data:aggregate,applied:[]}).getWorksheet('Comerciais'),undefined);
    await assert.rejects(overview(null,partner),{code:'42501'});
    await assert.rejects(ranking(),{code:'42501'});
    await as(affiliate);
    const affiliateReport=await ranking();
    assert.equal(affiliateReport.revenue,null);
    assert.equal(affiliateReport.partnerRanking[0].sales,1);
    await assert.rejects(overview(),{code:'42501'});
    await as(finance);
    assert.equal((await ranking()).revenue,2000);
    await assert.rejects(overview(),{code:'42501'});
    for (const [remaining,amount] of [[1,50],[0,0]]) {
      await db.exec('reset role');
      await db.query(`insert into public.cms_affiliate_adjustments(id,sale_id,units,commission,revenue,profit_reduction,reason)
        values ($1,$2,1,50,1000,480,'Devolução')`,[randomUUID(),sale]);
      await as(finance);
      const afterReturn=await ranking();
      assert.equal(afterReturn.partnerRanking[0].commissions,amount);
      assert.equal(afterReturn.periodCommissions,amount);
      assert.equal(afterReturn.partnerRanking[0].sales,remaining);
      assert.equal(afterReturn.sales,remaining);
    }
    await as(commercial);
    await assert.rejects(ranking(),{code:'42501'});
    await assert.rejects(overview(),{code:'42501'});
    await as(client);
    await assert.rejects(ranking(),{code:'42501'});
    await assert.rejects(overview(),{code:'42501'});
    await assert.rejects(db.query("insert into public.cms_sales_goals(goal_month,units) values($1,10)",[month]),{code:'42501'});
    await db.exec('reset role; set role anon');
    await assert.rejects(ranking(),{code:'42501'});
    await assert.rejects(overview(),{code:'42501'});
    await assert.rejects(goal(),{code:'42501'});
  } finally {await db.close();}
});

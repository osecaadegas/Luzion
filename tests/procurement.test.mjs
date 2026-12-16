import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {DOMParser} from '@xmldom/xmldom';
import {unzipSync} from 'fflate';
import Excel from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import {inspectCatalogue,suggestedMapping,mappedColours,purchaseWorkbook,receivingLines,containerAllocation,orderTotals,landedCosts,initialReferences} from '../cms/admin.procurement-xlsx.mjs';

const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uQAAAAASUVORK5CYII=','base64');

test('container freight and unit charges are allocated to vehicles even when the order includes parts',()=>{
  const vehicles=[{quantity:2,unit_price:100,snapshot:{retail_price:300}}];
  const parts=[{quantity:1,unit_price:200,snapshot:{retail_price:200}}];
  const order={currency:'USD',eur_rate:.5,shipping:80,discount:10,expenses:10,container_cost_eur:20,per_vehicle_cost_eur:15};
  const result=landedCosts(vehicles,order,parts);
  assert.deepEqual(result.container,{total:60,perVehicle:30});
  assert.equal(orderTotals(vehicles,order,parts).total,480);
  assert.equal(result.landed,290);
  assert.equal(result.vat,66.70);
  assert.equal(result.landedWithVat,356.70);
  assert.equal(result.perVehicle,95);
  assert.equal(result.profit,510);
  assert.equal(landedCosts([],order,parts).perVehicle,null);
  assert.equal(landedCosts(vehicles,{...order,eur_rate:null},parts).landed,null);
  assert.deepEqual(containerAllocation({...order,shipping:null},14),{total:null,perVehicle:null});
  assert.deepEqual(containerAllocation({currency:'EUR',eur_rate:20,shipping:0,container_cost_eur:1400},14),{total:1400,perVehicle:100});
});

test('proforma AS261204 keeps supplier discount and Portuguese vehicle costs separate',()=>{
  const vehicles=[{quantity:13,unit_price:2900},{quantity:1,unit_price:3146}];
  const profile={shipping_mode:'included',discount_mode:'deduct',proforma_discount:700,
    legalisation_per_vehicle_eur:100,other_costs:[]};
  const order={currency:'USD',eur_rate:.9,discount:700,shipping:0,expenses:0,cost_profile:profile};
  assert.equal(orderTotals(vehicles,order).subtotal,40846);
  assert.equal(orderTotals(vehicles,order).total,40146);
  assert.equal(orderTotals(vehicles,{...order,shipping:null}).supplierTotal,40146);
  assert.equal(orderTotals(vehicles,{...order,shipping:null}).total,null);
  assert.equal(landedCosts(vehicles,order).legalisation,1400);
  assert.equal(landedCosts(vehicles,order).landed,37531.4);
  assert.equal(landedCosts(vehicles,{...order,eur_rate:null}).landed,null);
  assert.equal(orderTotals(vehicles,{...order,eur_rate:null}).total,40146);
  assert.equal(landedCosts(vehicles,{...order,shipping:300,cost_profile:{...profile,shipping_mode:'separate'}}).landed,37801.4);
  const alreadyDiscounted=[{quantity:13,unit_price:2850},{quantity:1,unit_price:3096}];
  assert.equal(orderTotals(alreadyDiscounted,{...order,discount:0,cost_profile:{...profile,discount_mode:'already_in_prices'}}).total,40146);
  assert.equal(landedCosts(vehicles,order,[{quantity:2,unit_price:100}]).legalisation,1400);
  assert.equal(landedCosts(vehicles,order,[{quantity:2,unit_price:100}]).landed,37711.4);
});

async function sourceWorkbook() {
  if(process.env.LUZION_TEST_MASTER_XLSX)return readFile(process.env.LUZION_TEST_MASTER_XLSX);
  const book=new Excel.Workbook();
  const colours=book.addWorksheet('Colour Catalogue');
  colours.getRow(4).values=['Colour No.','Suggested colour name','Supplier photo'];
  const image=book.addImage({buffer:pixel,extension:'png'});
  for(let n=1;n<=30;n++) {
    colours.addRow([n,'Sample '+n]);
    colours.addImage(image,{tl:{col:2,row:n+3},ext:{width:50,height:50}});
  }
  const options=book.addWorksheet('Supplier Options');
  options.getRow(4).values=['Option','Supplier information','Reference photo'];
  for(let n=1;n<=5;n++){
    options.addRow(['Example '+n,'Test configuration '+n]);
    options.addImage(image,{tl:{col:2,row:n+3},ext:{width:50,height:50}});
  }
  options.addRow(['Supplier note']);
  return book.xlsx.writeBuffer();
}

test('imports 30 anchored supplier images, creates the initial draft, isolates data and exports a real workbook',async()=>{
  const sheets=await inspectCatalogue(await sourceWorkbook(),{unzipSync,DOMParser});
  const sheet=sheets.find(item=>item.name==='Colour Catalogue');
  const mapping=suggestedMapping(sheet);
  assert.equal(mapping.reference,'A');
  assert.equal(mapping.image,'C');
  const parsed=mappedColours(sheet,mapping);
  assert.deepEqual(parsed.map(item=>Number(item.reference)),Array.from({length:30},(_,index)=>index+1));
  assert.equal(parsed.filter(item=>item.image && !item.issue).length,30);
  assert.equal(mappedColours(sheet,mapping,[{reference:'30'}]).at(-1).issue,'Referência duplicada.');
  const optionSheet=sheets.find(item=>item.name==='Supplier Options');
  assert.equal(optionSheet.pictures.size,5);
  const images=new Map(parsed.map(item=>['photo/'+item.reference,item.image]));
  const catalogue=parsed.map(item=>({reference:item.reference,name:item.name,image:'photo/'+item.reference}));
  const examples=optionSheet.rows.filter(item=>optionSheet.pictures.has(item.number)).map(item=>{
    const image='examples/'+item.number;images.set(image,optionSheet.pictures.get(item.number)[0]);
    return {image,label:item.values.A,description:item.values.B};
  });
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz not null default now());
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
      '20261203101000_luzion_business_intelligence','20261203102000_luzion_catalogue_workflows','20261203143000_luzion_vehicle_configurations',
      '20261203145150_luzion_procurement','20261203173000_luzion_referrals','20261203174000_luzion_affiliate_finance',
      '20261203175000_luzion_partner_documents','20261203180000_luzion_supplier_portal','20261203181000_luzion_campaign_archive',
      '20261204093137_luzion_supplier_catalogue_workflow','20261204100000_luzion_admin_overview',
      '20261204123028_luzion_purchase_order_receiving','20261204123920_luzion_purchase_order_trash','20261204125449_luzion_purchase_order_container_costs',
      '20261204143738_luzion_colour_options_quoted_price','20261208204756_luzion_stock_adjustment_reason',
      '20261208204803_luzion_purchase_order_batch_receipts','20261208204812_luzion_order_stock_movement_links',
      '20261208204822_luzion_supplier_order_checklist','20261208225254_luzion_purchase_order_cost_profiles',
      '20261209091500_luzion_supplier_receipt_actual_variants'];
    for (const migration of migrations)await db.exec(await readFile(new URL('../supabase/migrations/'+migration+'.sql',import.meta.url),'utf8'));
    const [admin,commercial,external,supplier,otherSupplier,orderKey,otherAccount]=Array.from({length:7},randomUUID);
    await db.query('insert into auth.users(id) values($1),($2),($3)',[admin,commercial,external]);
    await db.query("update auth.users set email='supplier@example.invalid',email_confirmed_at=now() where id=$1",[external]);
    await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'other@example.invalid',now())",[otherAccount]);
    await db.query("insert into public.cms_users(user_id,role) values($1,'admin'),($2,'commercial')",[admin,commercial]);
    const as=async(role,id='')=>{
      await db.exec('reset role; set role '+role);
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    };
    const call=async(name,args=[])=>{
      const placeholders=args.map((_,index)=>'$'+(index+1)).join(',');
      return (await db.query('select public.'+name+'('+placeholders+') as value',args)).rows[0].value;
    };
    const json=value=>JSON.stringify(value);
    await as('authenticated',admin);
    await call('cms_set_staff_access',[commercial,'editor',true,'Colaborador']);
    await assert.rejects(call('cms_set_staff_access',[commercial,'admin',true,'Colaborador']),{code:'42501'});
    await assert.rejects(call('cms_set_staff_access',[admin,'editor',true,'Administrador']),{code:'42501'});
    await call('cms_set_staff_access',[commercial,'commercial',true,'Colaborador']);
    await db.query(`insert into public.cms_partners(id,kind,name,private_data) values
      ($1,'supplier','Supplier under test','{"currency":"EUR","email":"sales@example.invalid"}'),
      ($2,'supplier','Another supplier','{"currency":"USD"}')`,[supplier,otherSupplier]);
    const initial=[orderKey,supplier,'EUR','Master.xlsx',json(catalogue),json(examples),'source/master.xlsx',json(['Supplier notes'])];
    assert.equal(await call('cms_import_initial_supplier_catalogue',initial),orderKey);
    assert.equal(await call('cms_import_initial_supplier_catalogue',initial),orderKey);
    let data=await call('cms_procurement_export',[orderKey]);
    assert.match(data.order.number,/^LUZ-PO-\d{4}-0001$/);
    assert.equal(data.order.target,14);
    assert.equal(data.catalogue[0].colours.length,30);
    assert.equal(data.catalogue[0].options.examples.length,5);
    assert.deepEqual(data.lines.map(line=>line.snapshot.colour_reference),initialReferences);
    assert.ok(data.lines.every(line=>line.quantity===0));
    const draftPath=orderKey+'/1/'+randomUUID()+'.xlsx';
    await db.query("insert into storage.objects(bucket_id,name) values('luzion-supplier-orders',$1)",[draftPath]);
    await assert.rejects(call('cms_publish_supplier_order',[orderKey,1,draftPath,'Luzion_PO.xlsx']),/pronta a enviar/);
    const before=data.catalogue[0].colours.find(item=>item.reference==='30').name;
    const order={supplier_id:supplier,currency:'EUR',target:14,discount:50,shipping:120,expenses:20,expected_date:data.order.order_date};
    const [base,next]=data.lines;
    const black={model_id:base.model_id,colour_id:base.colour_id,quantity:2,unit_price:4200,configuration:{interior:'Black'}};
    const beige={...black,quantity:1,configuration:{interior:'Beige',wheels:'Silver'}};
    const unpriced={...black,colour_id:next.colour_id,quantity:11,unit_price:null};
    const save=(version,items)=>call('cms_save_purchase_order',[orderKey,version,json(order),json(items)]);
    await assert.rejects(save(1,[{...black,configuration:{interior:'Purple'}}]),/configuração indisponível/);
    assert.equal((await call('cms_procurement_export',[orderKey])).lines.length,10,'invalid save rolls back');
    await save(1,[black,beige,unpriced]);
    await assert.rejects(save(1,[black]),/foi alterada/);
    data=await call('cms_procurement_export',[orderKey]);
    const totals=orderTotals(data.lines,data.order);
    assert.equal(totals.units,14);
    assert.equal(totals.absent,1);
    assert.equal(totals.total,null);
    assert.equal(totals.subtotal,12600);
    assert.equal(data.lines[0].colour_id,data.lines[1].colour_id);
    assert.equal(data.lines[1].configuration.interior,'Beige');
    await db.query("update public.cms_supplier_colours set name='Updated colour' where id=$1",[black.colour_id]);
    await db.query("update public.cms_supplier_models set price=7000 where id=$1",[black.model_id]);
    data=await call('cms_procurement_export',[orderKey]);
    assert.equal(data.lines[0].snapshot.colour_name,before);
    assert.equal(data.lines[0].unit_price,4200);
    assert.equal(data.catalogue[0].colours.find(item=>item.id===black.colour_id).name,'Updated colour');
    const version=data.order.version;
    assert.equal(version,2);
    await assert.rejects(call('cms_transition_purchase_order',[orderKey,version,'completed','']),/Transição/);
    for(const [index,state] of ['pending_approval','ready','sent','quotation','confirmed','production','ready_shipping','shipped','received','completed'].entries()) {
      await call('cms_transition_purchase_order',[orderKey,version+index,state,'']);
    }
    data=await call('cms_procurement_export',[orderKey]);
    assert.equal(data.order.status,'completed');
    await assert.rejects(save(data.order.version,[black]),/foi alterada/);
    const report=await call('cms_procurement_report',[data.order.order_date,data.order.order_date,supplier]);
    assert.equal(report.models[0].units,14);
    assert.equal(report.cost[0].incomplete,1);
    assert.equal(report.cost[0].known_total,null);
    assert.equal(report.suppliers[0].measured,1);
    const catalogueWithPreview=data.catalogue.map(model=>({...model,options:{...model.options,examples:[...(model.options.examples || []),
      {label:'Simulação de cor',image:model.image,kind:'visualisation'}]}}));
    const workbook=await purchaseWorkbook(Excel,{...data,catalogue:catalogueWithPreview,logo:pixel,loadImage:async path=>images.get(path)});
    const bytes=await workbook.xlsx.writeBuffer();
    const restored=new Excel.Workbook();
    await restored.xlsx.load(bytes);
    assert.deepEqual(restored.worksheets.map(item=>item.name),['Purchase Order','Vehicle Catalogue','Supplier Options','Order Summary']);
    const purchase=restored.getWorksheet('Purchase Order');
    assert.equal(purchase.getCell('B2').value,data.order.number);
    assert.equal(purchase.getCell('F5').value.result,14);
    assert.equal(purchase.getCell('O9').value.result,8400);
    assert.equal(purchase.getCell('N11').value,null);
    assert.equal(purchase.getImages().length,4);
    assert.equal(restored.getWorksheet('Vehicle Catalogue').getImages().length,31);
    assert.equal(restored.getWorksheet('Supplier Options').getImages().length,6);
    assert.ok(!JSON.stringify(restored.getWorksheet('Supplier Options').getSheetValues()).includes('Simulação de cor'));
    assert.ok(Object.keys(unzipSync(new Uint8Array(bytes))).filter(path=>path.startsWith('xl/media/')&&!path.endsWith('/')).length>=36);
    assert.match(purchase.getCell('H9').dataValidation.formulae[0],/Black,Beige,White/);
    assert.equal(purchase.views[0].ySplit,8);
    assert.equal((await db.query('select count(*)::integer as count from public.cms_purchase_order_history where order_id=$1',[orderKey])).rows[0].count,12);
    await db.query("insert into storage.objects(bucket_id,name) values('luzion-procurement','supplier-private')");
    const path=orderKey+'/'+data.order.version+'/'+randomUUID()+'.xlsx';
    await db.query("insert into storage.objects(bucket_id,name) values('luzion-supplier-orders',$1)",[path]);
    await call('cms_set_supplier_access',[supplier,'Supplier@example.invalid',true]);
    await call('cms_set_supplier_access',[otherSupplier,'other@example.invalid',true]);
    await assert.rejects(call('cms_publish_supplier_order',[orderKey,data.order.version-1,path,'Luzion_PO.xlsx']),/Reabra/);
    await call('cms_publish_supplier_order',[orderKey,data.order.version,path,'Luzion_PO.xlsx']);
    const visibleFiles=async()=>(await db.query("select name from storage.objects where bucket_id='luzion-supplier-orders' order by name")).rows;
    await as('authenticated',external);
    assert.deepEqual(await call('cms_supplier_portal'),{enabled:true,orders:[
      {number:data.order.number,order_date:data.order.order_date,status:'completed',path,filename:'Luzion_PO.xlsx'}
    ]});
    assert.deepEqual(await visibleFiles(),[{name:path}]);
    assert.equal((await db.query('select * from public.cms_supplier_order_files')).rows.length,0);
    assert.equal((await db.query('select * from public.cms_purchase_order_items')).rows.length,0);
    await assert.rejects(call('cms_publish_supplier_order',[orderKey,data.order.version,null,null]),{code:'42501'});
    await assert.rejects(call('cms_set_supplier_access',[otherSupplier,'supplier@example.invalid',true]),{code:'42501'});
    await assert.rejects(call('cms_set_staff_access',[external,'editor',true,'Fornecedor']),{code:'42501'});
    await as('authenticated',otherAccount);
    assert.deepEqual(await call('cms_supplier_portal'),{enabled:true,orders:[]});
    assert.deepEqual(await visibleFiles(),[]);
    await as('authenticated',admin);
    await call('cms_set_supplier_access',[supplier,'supplier@example.invalid',false]);
    await as('authenticated',external);
    assert.deepEqual(await call('cms_supplier_portal'),{enabled:false,orders:[]});
    assert.deepEqual(await visibleFiles(),[]);
    for(const user of [commercial,external,randomUUID()]){
      await as('authenticated',user);
      assert.equal(await call('cms_procurement_export',[orderKey]),null);
      assert.equal((await db.query('select * from public.cms_supplier_models')).rows.length,0);
      assert.equal((await db.query("select * from storage.objects where bucket_id='luzion-procurement'")).rows.length,0);
      await assert.rejects(call('cms_save_purchase_order',[orderKey,null,json(order),json([black])]),{code:'42501'});
    }
    await as('authenticated',admin);
    assert.equal(await call('cms_import_supplier_records',[supplier,'models',json([
      {reference:'第二',name:'Second unpublished model',category:'Microcar',manufacturer:'Factory',price:400,retail_price:1200},
      {reference:'第三',name:'Third unpublished model',category:'Microcar',manufacturer:'Factory',price:500,retail_price:1300}
    ])]),2);
    await assert.rejects(call('cms_import_supplier_records',[supplier,'models',json([
      {reference:'ROLLBACK',name:'Uncommitted',category:'Microcar',manufacturer:'Factory'},
      {row_number:4,reference:'第二',name:'Duplicate',category:'Microcar',manufacturer:'Factory'}
    ])]),/Linha 4/);
    assert.equal((await db.query("select id from public.cms_supplier_models where reference='ROLLBACK'")).rows.length,0);
    const [second,third]=(await db.query(
      "select id from public.cms_supplier_models where reference in ('第二','第三') order by price"
    )).rows.map(item=>item.id);
    assert.equal(await call('cms_import_supplier_records',[supplier,'options',json([
      {reference:'RED',name:'Red',supplier_name:'红色',category:'Exterior',slot:'exterior',price:50,hex:'#AA0000'},
      {reference:'PAN',name:'Panoramic',category:'Roof',price:100,compatibility:['第三']}
    ])]),2);
    assert.equal(await call('cms_import_supplier_records',[supplier,'parts',json([
      {reference:'OEM-001',name:'Charger',category:'Chargers',price:25,retail_price:40,compatibility:['第二']}
    ])]),1);
    const [roof,red]=(await db.query('select id from public.cms_supplier_options order by reference')).rows.map(item=>item.id);
    const part=(await db.query('select id from public.cms_supplier_parts')).rows[0].id;
    const mixed=randomUUID();
    const mixedOrder={...order,shipping:0,expenses:0,discount:0,insurance:150,recoverable_vat:85,internal_notes:'PRIVATE-NOTES',eur_rate:1,
      parts:[{part_id:part,quantity:2}]};
    const selected=(model,quantity,supplier_options)=>({model_id:model,quantity,unit_price:1,configuration:{supplier_options}});
    const saveMixed=lines=>call('cms_save_purchase_order',[mixed,null,json(mixedOrder),json(lines)]);
    const quotedOrder=randomUUID();
    await db.query('update public.cms_supplier_models set price=null where id=$1',[second]);
    await call('cms_save_purchase_order',[quotedOrder,null,json(order),json([{...selected(second,1,[red]),unit_price:1234}])]);
    const quoted=(await call('cms_procurement_export',[quotedOrder])).lines[0];
    assert.equal(Number(quoted.unit_price),1234);
    assert.equal(quoted.snapshot.supplier_options[0].reference,'RED');
    await db.query('update public.cms_supplier_models set price=400 where id=$1',[second]);
    await assert.rejects(saveMixed([selected(second,14,[roof])]),/incompatíveis/);
    await db.query("insert into public.cms_supplier_option_exclusions values($1,least($2::uuid,$3::uuid),greatest($2::uuid,$3::uuid))",[supplier,red,roof]);
    await assert.rejects(saveMixed([selected(third,14,[red,roof])]),/incompatíveis/);
    await db.query('insert into public.cms_supplier_option_models(supplier_id,option_id,model_id,surcharge) values($1,$2,$3,70)',[supplier,red,second]);
    await db.query("insert into public.cms_categories(id,slug,name) values('receipt','receipt','Receipt')");
    await db.query("insert into public.cms_products(id,category_id,slug,name) values('receipt-product','receipt','receipt-product','Receipt vehicle')");
    await db.query("update public.cms_supplier_models set product_id='receipt-product' where id=$1",[second]);
    assert.equal(await saveMixed([selected(second,1,[red]),selected(third,6,[red]),selected(third,7,[roof])]),mixed);
    const saved=(await call('cms_procurement_export',[mixed]));
    const parts=(await db.query('select * from public.cms_purchase_order_parts where order_id=$1',[mixed])).rows;
    assert.deepEqual(saved.lines.map(line=>Number(line.unit_price)),[470,550,600]);
    assert.equal(orderTotals(saved.lines,saved.order,parts).units,14);
    assert.equal(landedCosts(saved.lines,saved.order,parts).landed,8170);
    assert.equal(landedCosts(saved.lines,saved.order,parts).profit,10010);
    const containerDraft=randomUUID();
    const containerLines=json([selected(second,2,[red])]);
    await call('cms_save_purchase_order',[containerDraft,null,json({...mixedOrder,container_cost_eur:41.21,per_vehicle_cost_eur:65}),containerLines]);
    await call('cms_save_purchase_order',[containerDraft,1,json(mixedOrder),containerLines]);
    const savedContainer=(await call('cms_procurement_export',[containerDraft])).order;
    assert.equal(Number(savedContainer.container_cost_eur),41.21);
    assert.equal(Number(savedContainer.per_vehicle_cost_eur),65);
    assert.equal(Number(savedContainer.shipping),0);
    const mixedWorkbook=await purchaseWorkbook(Excel,{...saved,parts,loadImage:async path=>images.get(path)});
    assert.equal(mixedWorkbook.getWorksheet('Spare Parts').getCell('A9').value,'OEM-001');
    assert.equal(mixedWorkbook.getWorksheet('Configuration Details').getCell('F9').value,'红色');
    assert.equal(mixedWorkbook.getWorksheet('Purchase Order').getCell('D9').value,'RED');
    assert.equal(mixedWorkbook.worksheets.length,4);
    const xml=unzipSync(new Uint8Array(await mixedWorkbook.xlsx.writeBuffer()));
    const sharedText=new TextDecoder().decode(xml['xl/sharedStrings.xml']);
    assert.doesNotMatch(sharedText,/PRIVATE-NOTES|Gross profit|Recoverable VAT/);
    await db.query('update public.cms_supplier_options set surcharge=900 where id=$1',[red]);
    assert.equal(Number((await call('cms_procurement_export',[mixed])).lines[0].unit_price),470);
    let mixedVersion=1;
    for(const state of ['pending_approval','ready','sent','confirmed','deposit','production','ready_shipping','shipped','customs']) {
      await call('cms_transition_purchase_order',[mixed,mixedVersion++,state,'']);
    }
    assert.deepEqual(await call('cms_supplier_parts_on_order',[supplier]),{[part]:2});
    await call('cms_track_purchase_order',[mixed,mixedVersion++,1000,'CONTAINER',data.order.order_date]);
    await call('cms_transition_purchase_order',[mixed,mixedVersion++,'received','']);
    assert.deepEqual(await call('cms_supplier_parts_on_order',[supplier]),{});
    assert.equal((await db.query('select stock from public.cms_supplier_parts where id=$1',[part])).rows[0].stock,2);
    assert.equal(receivingLines({status:'received'},saved.lines,saved.parts,[],[]).partLines[0].pending,0);
    await assert.rejects(call('cms_receive_vehicle',[mixed,2,'UNLINKED']),/inventário/);
    await call('cms_receive_new_inventory_vehicle',[mixed,2,'CHASSIS-UNPUBLISHED','receipt']);
    const createdProduct=(await db.query('select status,stock_quantity from public.cms_products where id=$1',['supplier-'+third])).rows[0];
    assert.deepEqual(createdProduct,{status:'draft',stock_quantity:1});
    await call('cms_receive_vehicle',[mixed,1,' chassis-001 ']);
    await assert.rejects(call('cms_receive_vehicle',[mixed,1,'CHASSIS-002']),/unidades por receber/);
    assert.equal((await db.query("select stock_quantity from public.cms_products where id='receipt-product'")).rows[0].stock_quantity,1);
    const partsOnly=randomUUID();
    await call('cms_save_purchase_order',[partsOnly,null,json(mixedOrder),json([])]);
    await call('cms_transition_purchase_order',[partsOnly,1,'pending_approval','']);
    const colours=Array.from({length:13},(_,index)=>({reference:'C-'+index,name:'Color '+index,category:'Exterior'}));
    await call('cms_import_supplier_records',[supplier,'options',json(colours)]);
    const colourRows=(await db.query("select id from public.cms_supplier_options where reference='RED' or reference like 'C-%'")).rows;
    const fourteen=randomUUID();
    await call('cms_save_purchase_order',[fourteen,null,json(mixedOrder),
      json(colourRows.map(colour=>selected(second,1,[colour.id])))]);
    const fullOrder=await call('cms_procurement_export',[fourteen]);
    assert.equal(fullOrder.lines.length,14);
    assert.equal(new Set(fullOrder.lines.map(line=>line.snapshot.supplier_options[0].reference)).size,14);
    assert.equal(fullOrder.parts[0].quantity,2);
    const batchOrder=randomUUID();
    await call('cms_save_purchase_order',[batchOrder,null,json({...mixedOrder,parts:[]}),
      json(colourRows.map(colour=>selected(second,1,[colour.id])))]);
    const stockBeforeBatch=(await db.query("select stock_quantity from public.cms_products where id='receipt-product'")).rows[0].stock_quantity;
    assert.equal((await call('cms_procurement_export',[batchOrder])).lines.length,14);
    let batchVersion=1;
    for(const state of ['pending_approval','ready','sent','confirmed','production','ready_shipping','shipped'])
      await call('cms_transition_purchase_order',[batchOrder,batchVersion++,state,'']);
    assert.equal((await db.query("select stock_quantity from public.cms_products where id='receipt-product'")).rows[0].stock_quantity,stockBeforeBatch);
    const batchReceipt=(version,key,entries)=>call('cms_receive_purchase_order_batch',[batchOrder,version,key,json(entries)]);
    const firstBatch=[{kind:'vehicles',position:1,serials:['BATCH-VIN-01']}];
    const firstBatchId=randomUUID();
    await batchReceipt(batchVersion,firstBatchId,firstBatch);batchVersion++;
    await batchReceipt(batchVersion-1,firstBatchId,firstBatch);
    assert.equal((await call('cms_procurement_export',[batchOrder])).order.status,'shipped');
    assert.equal((await db.query("select stock_quantity from public.cms_products where id='receipt-product'")).rows[0].stock_quantity,stockBeforeBatch+1);
    const badId=randomUUID();
    await assert.rejects(batchReceipt(batchVersion,badId,[
      {kind:'vehicles',position:2,serials:['BATCH-REPEATED']},
      {kind:'vehicles',position:3,serials:['BATCH-REPEATED']}
    ]),/já deu entrada/);
    assert.equal((await db.query("select stock_quantity from public.cms_products where id='receipt-product'")).rows[0].stock_quantity,stockBeforeBatch+1);
    const balance=Array.from({length:13},(_,index)=>({kind:'vehicles',position:index+2,
      serials:['BATCH-VIN-'+String(index+2).padStart(2,'0')]}));
    const balanceId=randomUUID();
    await batchReceipt(batchVersion,balanceId,balance);
    await batchReceipt(batchVersion,balanceId,balance);
    assert.equal((await call('cms_procurement_export',[batchOrder])).order.status,'received');
    assert.equal((await db.query("select stock_quantity from public.cms_products where id='receipt-product'")).rows[0].stock_quantity,stockBeforeBatch+14);
    assert.equal((await db.query('select count(*)::int as count from public.cms_received_vehicles where order_id=$1',[batchOrder])).rows[0].count,14);
    const savedBatch=await call('cms_procurement_export',[batchOrder]);
    const secondVariant=await call('cms_admin_inventory_units',['BATCH-VIN-02',0]);
    assert.equal(secondVariant.items[0].product_id,'receipt-product');
    assert.equal(secondVariant.items[0].colour,savedBatch.lines[1].snapshot.supplier_options[0].name);
    assert.equal((await db.query('select count(*)::int as count from public.cms_stock_history where order_id=$1',[batchOrder])).rows[0].count,14);
    assert.equal((await db.query('select count(distinct receipt_id)::int as count from public.cms_stock_history where order_id=$1',[batchOrder])).rows[0].count,14);
    await db.query("update public.cms_categories set status='published' where id='receipt'");
    await db.query("update public.cms_products set data=jsonb_build_object('shortDescription','Viatura disponível para entrega') where id='receipt-product'");
    const checklistOrder=randomUUID();
    await call('cms_save_purchase_order',[checklistOrder,null,json({...mixedOrder,parts:[]}),
      json([selected(second,7,[red]),selected(second,7,[colourRows[1].id])])]);
    const checklistSaved=await call('cms_procurement_export',[checklistOrder]);
    const baseline=(await db.query("select stock_quantity from public.cms_products where id='receipt-product'")).rows[0].stock_quantity;
    await call('cms_finalize_purchase_order',[checklistOrder,1]);
    assert.equal((await call('cms_procurement_export',[checklistOrder])).order.status,'processing');
    assert.equal((await db.query("select stock_quantity from public.cms_products where id='receipt-product'")).rows[0].stock_quantity,baseline);
    const receipt=(version,key,entries)=>call('cms_confirm_supplier_receipt',[checklistOrder,version,key,json(entries)]);
    const correctedColour=randomUUID();
    await db.query("insert into public.cms_supplier_colours(id,model_id,reference,name) values($1,$2,'RECEIVED-BLUE','Azul recebido')",[correctedColour,second]);
    const firstChecklist=[{kind:'vehicle',position:1,accepted:7,discrepancy:'',discrepancy_quantity:0,note:'',
      allocations:[{quantity:6,model_id:second,configuration:checklistSaved.lines[0].configuration},
        {quantity:1,model_id:second,colour_id:correctedColour,
          configuration:{...checklistSaved.lines[0].configuration,supplier_options:[]}}]},
      {kind:'vehicle',position:2,accepted:5,discrepancy:'damaged',discrepancy_quantity:2,note:'Duas unidades com danos'}];
    const firstChecklistId=randomUUID();
    await receipt(2,firstChecklistId,firstChecklist);
    await receipt(2,firstChecklistId,firstChecklist);
    assert.equal((await call('cms_procurement_export',[checklistOrder])).order.status,'processing');
    assert.equal((await db.query("select stock_quantity from public.cms_products where id='receipt-product'")).rows[0].stock_quantity,baseline+12);
    assert.equal((await db.query("select status from public.cms_products where id='receipt-product'")).rows[0].status,'published');
    const corrected=(await db.query('select colour_id,quantity,original_colour_id from public.cms_supplier_receipt_allocations where receipt_id=$1 order by allocation_index',[firstChecklistId])).rows;
    assert.equal(corrected.length,2);
    assert.equal(corrected[1].colour_id,correctedColour);
    assert.equal(corrected[1].quantity,1);
    assert.equal(corrected[1].original_colour_id,checklistSaved.lines[0].colour_id);
    assert.deepEqual((await call('cms_procurement_export',[checklistOrder])).lines[0].configuration,
      checklistSaved.lines[0].configuration);
    assert.equal((await db.query('select stock_quantity from public.cms_supplier_stock_variants where colour_id=$1 and product_id=$2',[correctedColour,'receipt-product'])).rows[0].stock_quantity,1);
    const firstVariants=(await db.query('select configuration,stock_quantity from public.cms_supplier_stock_variants where product_id=$1',
      ['receipt-product'])).rows;
    assert.equal(firstVariants.filter(item=>JSON.stringify(item.configuration)===JSON.stringify(checklistSaved.lines[0].configuration))
      .reduce((sum,item)=>sum+item.stock_quantity,0),6);
    assert.equal(firstVariants.find(item=>JSON.stringify(item.configuration)===JSON.stringify(checklistSaved.lines[1].configuration))?.stock_quantity,5);
    await assert.rejects(receipt(3,randomUUID(),[
      {kind:'vehicle',position:1,accepted:1,discrepancy:'',discrepancy_quantity:0,note:''},
      {kind:'vehicle',position:2,accepted:2,discrepancy:'',discrepancy_quantity:0,note:''}
    ]),/ultrapassa/);
    const lastChecklist=[{kind:'vehicle',position:1,accepted:0,discrepancy:'',discrepancy_quantity:0,note:''},
      {kind:'vehicle',position:2,accepted:2,discrepancy:'',discrepancy_quantity:0,note:''}];
    const lastChecklistId=randomUUID();
    await receipt(3,lastChecklistId,lastChecklist);
    await receipt(3,lastChecklistId,lastChecklist);
    assert.equal((await call('cms_procurement_export',[checklistOrder])).order.status,'received');
    assert.equal((await db.query("select stock_quantity from public.cms_products where id='receipt-product'")).rows[0].stock_quantity,baseline+14);
    assert.equal((await db.query('select count(*)::int as count from public.cms_purchase_order_receipts where order_id=$1',[checklistOrder])).rows[0].count,2);
    assert.equal((await db.query('select count(*)::int as count from public.cms_stock_history where order_id=$1',[checklistOrder])).rows[0].count,4);
    const costOrder=randomUUID();
    const profile={shipping_mode:'included',discount_mode:'already_in_prices',proforma_discount:700,
      legalisation_per_vehicle_eur:100,other_costs:[{description:'Descarga',amount_eur:80,unit:'order'}]};
    const costValues={...mixedOrder,parts:[],discount:0,shipping:0,cost_profile:profile};
    const stockBeforeCosts=(await db.query("select stock_quantity from public.cms_products where id='receipt-product'")).rows[0].stock_quantity;
    await call('cms_save_purchase_order',[costOrder,null,json(costValues),json([selected(second,14,[red])])]);
    const reopenedProfile=(await db.query('select * from public.cms_purchase_order_cost_profiles where order_id=$1',[costOrder])).rows[0];
    assert.equal(Number(reopenedProfile.legalisation_per_vehicle_eur),100);
    assert.equal(reopenedProfile.other_costs[0].description,'Descarga');
    assert.equal(Number((await call('cms_procurement_export',[costOrder])).order.discount),0);
    await call('cms_finalize_purchase_order',[costOrder,1]);
    await call('cms_update_purchase_order_costs',[costOrder,2,json({...costValues,
      cost_profile:{...profile,legalisation_per_vehicle_eur:120}})]);
    const updatedCosts=await call('cms_procurement_export',[costOrder]);
    assert.equal(updatedCosts.order.status,'processing');
    assert.equal(updatedCosts.order.version,3);
    assert.equal(Number((await db.query('select legalisation_per_vehicle_eur from public.cms_purchase_order_cost_profiles where order_id=$1',
      [costOrder])).rows[0].legalisation_per_vehicle_eur),120);
    assert.equal((await db.query("select stock_quantity from public.cms_products where id='receipt-product'")).rows[0].stock_quantity,stockBeforeCosts);
    assert.equal((await db.query('select count(*)::int as count from public.cms_stock_history where order_id=$1',[costOrder])).rows[0].count,0);
    await assert.rejects(call('cms_update_purchase_order_costs',[costOrder,2,json(costValues)]),/Reabra/);
    assert.equal((await db.query('select count(*)::int as count from public.cms_purchase_order_cost_profiles where order_id=$1',[mixed])).rows[0].count,0,
      'old orders without a cost profile remain readable');
    const receiving=randomUUID();
    await call('cms_save_purchase_order',[receiving,null,json(mixedOrder),json([selected(second,3,[red])])]);
    const receive=(version,id,entry)=>call('cms_receive_purchase_order',[receiving,version,id,json(entry)]);
    const vehicle={kind:'vehicles',position:1,serials:[' new-vin-01 '],model_id:third,colour:'Azul',interior:'Cinzento',
      configuration:'Teto fixo',reason:'Modelo trocado pelo fornecedor',location:'Armazém B'};
    await assert.rejects(receive(1,randomUUID(),vehicle),/após a expedição/);
    let receiptVersion=1;
    for(const state of ['pending_approval','ready','sent','confirmed','production','ready_shipping','shipped']) {
      await call('cms_transition_purchase_order',[receiving,receiptVersion++,state,'']);
    }
    const receiptId=randomUUID();
    await assert.rejects(receive(receiptVersion,receiptId,{...vehicle,reason:''}),/motivo/);
    await receive(receiptVersion++,receiptId,vehicle);
    await receive(receiptVersion-1,receiptId,vehicle);
    await assert.rejects(receive(receiptVersion,receiptId,{...vehicle,location:'Armazém C'}),/já utilizada/);
    await assert.rejects(receive(receiptVersion-1,randomUUID(),vehicle),/foi atualizada/);
    await assert.rejects(receive(receiptVersion,randomUUID(),{...vehicle,serials:['CHASSIS-001']}),/já deu entrada/);
    await assert.rejects(call('cms_transition_purchase_order',[receiving,receiptVersion,'received','']),/Ainda há material/);
    const partial=await call('cms_procurement_export',[receiving]);
    assert.equal(partial.order.status,'shipped');
    assert.equal(partial.lines[0].model_id,second);
    assert.equal(partial.lines[0].quantity,3);
    const arrived=await call('cms_admin_inventory_units',['NEW-VIN',0]);
    assert.equal(arrived.total,1);
    assert.equal(arrived.items[0].product_id,'supplier-'+third);
    assert.equal(arrived.items[0].colour,'Azul');
    assert.equal(arrived.items[0].interior,'Cinzento');
    assert.equal(arrived.items[0].configuration,'Teto fixo');
    assert.equal(arrived.items[0].storage_location,'Armazém B');
    assert.equal((await db.query('select stock_quantity from public.cms_products where id=$1',['supplier-'+third])).rows[0].stock_quantity,2);
    await call('cms_import_supplier_records',[supplier,'parts',json([{reference:'OEM-002',name:'Replacement charger',category:'Chargers'}])]);
    const replacement=(await db.query("select id from public.cms_supplier_parts where reference='OEM-002'")).rows[0].id;
    await receive(receiptVersion++,randomUUID(),{kind:'parts',ordered_part_id:part,part_id:replacement,quantity:1,reason:'Referência trocada'});
    assert.equal((await call('cms_supplier_parts_on_order',[supplier]))[part],1);
    const receivedParts=(await db.query('select ordered_part_id,quantity from public.cms_received_parts where order_id=$1',[receiving])).rows;
    const receipts=(await db.query('select position from public.cms_received_vehicles where order_id=$1',[receiving])).rows;
    const progress=receivingLines(partial.order,partial.lines,partial.parts,receipts,receivedParts);
    assert.equal(progress.vehicleLines[0].pending,2);
    assert.equal(progress.partLines[0].pending,1);
    await receive(receiptVersion++,randomUUID(),{kind:'vehicles',position:1,serials:['NEW-VIN-02','NEW-VIN-03']});
    assert.equal((await call('cms_admin_inventory_units',['NEW-VIN-02',0])).items[0].colour,'Red');
    await receive(receiptVersion++,randomUUID(),{kind:'parts',ordered_part_id:part,quantity:1});
    assert.equal((await call('cms_procurement_export',[receiving])).order.status,'received');
    assert.deepEqual((await db.query('select reference,stock from public.cms_supplier_parts where id in ($1,$2) order by reference',[part,replacement])).rows,
      [{reference:'OEM-001',stock:3},{reference:'OEM-002',stock:1}]);
    assert.equal((await db.query('select count(*)::int as count from public.cms_purchase_order_receipts where order_id=$1',[receiving])).rows[0].count,4);
    const stockBefore=(await db.query("select stock_quantity from public.cms_products where id='receipt-product'")).rows[0].stock_quantity;
    await assert.rejects(call('cms_adjust_inventory_with_reason',['receipt-product',stockBefore,stockBefore+1,0,null,'']),/motivo/);
    await call('cms_adjust_inventory_with_reason',['receipt-product',stockBefore,stockBefore+1,0,null,'Contagem física no armazém']);
    assert.equal((await db.query("select reason from public.cms_stock_history where product_id='receipt-product' order by id desc limit 1")).rows[0].reason,
      'Contagem física no armazém');
    const setDeleted=(id,version,deleted)=>call('cms_set_purchase_order_deleted',[id,version,deleted]);
    await assert.rejects(setDeleted(receiving,receiptVersion,true),/rascunhos e encomendas canceladas/);
    await call('cms_transition_purchase_order',[partsOnly,2,'cancelled','Teste de cancelamento']);
    const reportWithTrashFilter=()=>call('cms_procurement_report',[data.order.order_date,data.order.order_date,supplier]);
    const beforeTrash=await reportWithTrashFilter();
    await setDeleted(fourteen,1,true);
    await setDeleted(partsOnly,3,true);
    const afterTrash=await reportWithTrashFilter();
    assert.equal(afterTrash.total,beforeTrash.total-2);
    assert.equal(afterTrash.drafts,beforeTrash.drafts-1);
    assert.equal((await call('cms_procurement_export',[fourteen])).lines.length,14);
    await assert.rejects(call('cms_save_purchase_order',[fourteen,2,json(mixedOrder),json([selected(second,1,[red])])]),/Restaure a encomenda/);
    await assert.rejects(call('cms_transition_purchase_order',[fourteen,2,'pending_approval','']),/Restaure a encomenda/);
    await assert.rejects(setDeleted(fourteen,1,false),/foi atualizada/);
    await setDeleted(fourteen,2,false);
    await setDeleted(partsOnly,4,false);
    assert.equal((await reportWithTrashFilter()).total,beforeTrash.total);
    const restoredCancelled=await call('cms_procurement_export',[partsOnly]);
    assert.equal(restoredCancelled.order.status,'cancelled');
    assert.equal(restoredCancelled.order.deleted_at,null);
    assert.deepEqual((await db.query("select action from public.cms_purchase_order_history where order_id=$1 and action in ('deleted','restored') order by id",[fourteen])).rows,
      [{action:'deleted'},{action:'restored'}]);
    await as('authenticated',external);
    assert.equal((await db.query('select * from public.cms_supplier_options')).rows.length,0);
    assert.equal((await db.query('select * from public.cms_purchase_order_parts')).rows.length,0);
    await assert.rejects(call('cms_receive_vehicle',[mixed,1,'CHASSIS-003']),{code:'42501'});
    await assert.rejects(receive(receiptVersion,randomUUID(),vehicle),{code:'42501'});
    await assert.rejects(batchReceipt(batchVersion,randomUUID(),[{kind:'vehicles',position:1,serials:['DENIED-VIN']}]),{code:'42501'});
    await assert.rejects(call('cms_finalize_purchase_order',[orderKey,2]),{code:'42501'});
    await assert.rejects(receipt(4,randomUUID(),lastChecklist),{code:'42501'});
    await assert.rejects(call('cms_update_purchase_order_costs',[costOrder,3,json(costValues)]),{code:'42501'});
    assert.equal((await db.query('select * from public.cms_supplier_receipt_lines')).rows.length,0);
    assert.equal((await db.query('select * from public.cms_purchase_order_cost_profiles')).rows.length,0);
    await assert.rejects(setDeleted(fourteen,3,true),{code:'42501'});
    assert.equal((await db.query('select id from public.cms_purchase_order_receipts where order_id=$1',[receiving])).rows.length,0);
    await as('anon');
    await assert.rejects(setDeleted(fourteen,3,true),{code:'42501'});
    await assert.rejects(call('cms_supplier_portal'),{code:'42501'});
    await assert.rejects(call('cms_procurement_export',[orderKey]),{code:'42501'});
    await assert.rejects(db.exec('select * from public.cms_supplier_colours'),{code:'42501'});
    await db.exec('reset role');
    const manufacturer='Taizhou Xiangyuan New Energy Technology Co., Ltd.';
    await db.query('update public.cms_partners set name=$2 where id=$1',[supplier,manufacturer]);
    await db.query(`insert into public.cms_products(id,category_id,slug,name,model,data) values
      ('xiangyuan-sx-sq4','receipt','xiangyuan-sx-sq4','Mini carro elétrico SX-SQ4','SX-SQ4',jsonb_build_object('manufacturer',$1::text)),
      ('xiangyuan-sq4-pickup','receipt','xiangyuan-sq4-pickup','Veículo de carga AERA-SQ4 Pickup','AERA-SQ4-Pickup Truck',jsonb_build_object('manufacturer',$1::text)),
      ('xiangyuan-sq3-pickup','receipt','xiangyuan-sq3-pickup','Unverified pickup','AERA-SQ3-Pickup Truck','{}')`,[manufacturer]);
    const backfill=await readFile(new URL('../supabase/migrations/20261204110354_luzion_xiangyuan_supplier_models.sql',import.meta.url),'utf8');
    await db.exec(backfill);
    await db.exec(backfill);
    const registered=(await db.query("select id,reference,product_id,price from public.cms_supplier_models where supplier_id=$1 and product_id like 'xiangyuan-%' order by reference",[supplier])).rows;
    assert.deepEqual(registered.map(item=>item.product_id),['xiangyuan-sq4-pickup','xiangyuan-sx-sq4']);
    assert.equal(registered[0].price,null);
    assert.equal(registered[1].id,base.model_id);
    assert.equal(Number(registered[1].price),7000);
  }finally{await db.close();}
});

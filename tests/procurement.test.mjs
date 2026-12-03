import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {DOMParser} from '@xmldom/xmldom';
import {unzipSync} from 'fflate';
import Excel from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import {inspectCatalogue,suggestedMapping,mappedColours,purchaseWorkbook,orderTotals,initialReferences} from '../cms/admin.procurement-xlsx.mjs';

const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uQAAAAASUVORK5CYII=','base64');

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
      '20261203145150_luzion_procurement','20261203180000_luzion_supplier_portal'];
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
    const workbook=await purchaseWorkbook(Excel,{...data,logo:pixel,loadImage:async path=>images.get(path)});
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
    await as('anon');
    await assert.rejects(call('cms_supplier_portal'),{code:'42501'});
    await assert.rejects(call('cms_procurement_export',[orderKey]),{code:'42501'});
    await assert.rejects(db.exec('select * from public.cms_supplier_colours'),{code:'42501'});
  }finally{await db.close();}
});

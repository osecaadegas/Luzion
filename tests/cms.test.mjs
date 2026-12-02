import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';
import { createRenderer } from '../scripts/render-site.mjs';
import { loadSite } from '../cms/data.mjs';

test('CMS migration, repeated import, role isolation and dynamic publication', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key);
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
    const seed=execFileSync(process.execPath,['scripts/seed-cms.mjs'],{encoding:'utf8'});
    await db.exec(seed);await db.exec(seed);
    const count=(await db.query('select count(*)::int from public.cms_products')).rows[0].count;
    assert.equal(count,12);
    const admin='00000000-0000-0000-0000-000000000001';
    const outsider='00000000-0000-0000-0000-000000000002';
    await db.exec(`insert into auth.users values ('${admin}'),('${outsider}'); insert into public.cms_users values ('${admin}','admin',true)`);
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${outsider}'`);
    assert.equal((await db.query("select id from public.cms_products where status='draft'")).rows.length,0);
    await assert.rejects(db.exec("insert into public.cms_categories(id,slug,name) values ('blocked','blocked','Bloqueado')"),/row-level security/);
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
    const renderer=createRenderer({...await loadSite(adapter),dynamic:true,enquiryEndpoint:'/api/enquiries'});
    const pages=await renderer.getPages();
    assert.match(pages.get('/produtos/produto-cms/'),/1\.234 €/);
    assert.match(pages.get('/nova/filha/neta/'),/Veículo CMS/);
    assert.match(pages.get('/nova/filha/'),/Veículo CMS/);
    assert.match(pages.get('/'),/Nova categoria/);
    assert.match(pages.get('/contactos/'),/action="\/api\/enquiries"/);
    assert.ok(!pages.has('/produtos/luzion-jiaji-l6e/'));
    await db.exec("reset role; update public.cms_products set price=1675 where id='produto-cms'; set role anon");
    const updated=await createRenderer({...await loadSite(adapter),dynamic:true}).getPages();
    assert.match(updated.get('/produtos/produto-cms/'),/1\.675 €/);
    await db.exec("reset role; update public.cms_categories set status='archived' where id='nova'; set role anon");
    const archived=await createRenderer({...await loadSite(adapter),dynamic:true}).getPages();
    assert.ok(!archived.has('/produtos/produto-cms/'));
    assert.equal((await db.query('select name from storage.objects')).rows.length,0);
  } finally {await db.close();}
});

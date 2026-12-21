import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {legacyAppointments,conversationStatus} from '../src/services/contacts.js';
import {startLiveRefresh} from '../src/core/liveRefresh.js';

test('duas sessões do CRM recebem alterações sem mudar de contacto e recuperam ao voltar ao separador',async()=>{
  let stored={id:'same-lead',zone:'Braga'},fail=false;
  const sessions=Array.from({length:2},()=>{
    const target=new EventTarget(),windowTarget=new EventTarget();
    let tick,connected=true,visible=true,cancelled=false,value;
    const live=startLiveRefresh({target,windowTarget,connected:()=>connected,visible:()=>visible,
      schedule:run=>{tick=run;return 1;},cancel:()=>{cancelled=true;},
      refresh:async current=>{if(fail)throw Error('offline');await Promise.resolve();if(current())value={...stored};}});
    return {live,tick:()=>tick(),hide:()=>{visible=false;},show:()=>{visible=true;target.dispatchEvent(new Event('visibilitychange'));},
      value:()=>value,disconnect:()=>{connected=false;},cancelled:()=>cancelled,windowTarget};
  });
  await Promise.all(sessions.map(s=>s.tick()));
  stored={id:'same-lead',zone:'Vila Verde',qualification:'Carta AM'};
  sessions[1].hide();await Promise.all(sessions.map(s=>s.tick()));
  assert.equal(sessions[0].value().zone,'Vila Verde');assert.equal(sessions[1].value().zone,'Braga');
  sessions[1].show();await new Promise(setImmediate);assert.deepEqual(sessions[1].value(),stored);
  fail=true;await Promise.all(sessions.map(s=>s.tick()));fail=false;
  stored={...stored,qualification:'Financiamento'};
  for(const s of sessions)s.windowTarget.dispatchEvent(new Event('online'));
  await new Promise(setImmediate);for(const s of sessions)assert.deepEqual(s.value(),stored);
  for(const s of sessions){s.disconnect();await s.tick();assert.equal(s.cancelled(),true);}
});

test('atualização não sobrepõe pedidos nem aplica resultados depois de sair do CRM',async()=>{
  let tick,resolve,requests=0,applied=0;
  const live=startLiveRefresh({target:new EventTarget(),windowTarget:new EventTarget(),visible:()=>true,
    schedule:run=>{tick=run;return 1;},cancel:()=>{},refresh:async current=>{
      requests++;await new Promise(done=>{resolve=done;});if(current())applied++;
    }});
  const pending=tick();await tick();assert.equal(requests,1);
  live.stop();resolve();await pending;assert.equal(applied,0);
});

test('consulta partilhada só recua para o RPC antigo quando falta a migração',async()=>{
  for(const code of ['PGRST202','42883','42501']){
    const calls=[];
    const db={rpc:async name=>{calls.push(name);return name==='cms_shared_conversation_status'?{error:{code}}:{data:{paused:true}};}};
    const result=await conversationStatus(db,'contact');
    assert.equal(calls.length,code==='42501'?1:2);
    if(code==='42501')assert.equal(result.error.code,code);else assert.equal(result.data.paused,true);
  }
});

test('comerciais ativos leem todos os contactos e conversas mantendo escrita e assunção por responsável',async t=>{
  const db=new PGlite();t.after(()=>db.close());const appointmentsMigration=await setup(db);await appointmentsMigration();
  const apply=async name=>db.exec(await readFile(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8'));
  await apply('20261218120000_luzion_conversation_last_actor');await apply('20261221160000_luzion_operator_reply_window');
  const definitions=async()=>(await db.query(`select proname,pg_get_functiondef(p.oid) as definition from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and proname in
    ('cms_whatsapp_conversation_status','cms_take_over_whatsapp_conversation','cms_release_whatsapp_conversation','cms_update_assigned_enquiry','cms_claim_operator_reply') order by proname`)).rows;
  const before=await definitions();
  await apply('20261221145849_luzion_shared_crm_read_access');await apply('20261221145849_luzion_shared_crm_read_access');
  assert.deepEqual(await definitions(),before);
  await apply('20261221150252_luzion_shared_crm_schema_compatibility');
  const expected=before.map(entry=>entry.proname!=='cms_whatsapp_conversation_status'?entry:{...entry,definition:entry.definition
    .replaceAll('e.last_actor',"(to_jsonb(e)->>'last_actor')").replaceAll('e.last_responder',"(to_jsonb(e)->>'last_responder')")
    .replaceAll('e.conversation_state',"(to_jsonb(e)->>'conversation_state')")});
  assert.deepEqual(await definitions(),expected);
  // The earlier-generated shared migration also survives the later legacy status definition.
  await apply('20261221160000_luzion_operator_reply_window');
  const [admin,owner,other,disabled,guest,editor,lead,web,free]=Array.from({length:9},()=>randomUUID());
  await db.query('insert into auth.users(id) values($1),($2),($3),($4),($5),($6)',[admin,owner,other,disabled,guest,editor]);
  await db.query("insert into public.cms_users(user_id,role,enabled) values($1,'admin',true),($2,'commercial',true),($3,'commercial',true),($4,'commercial',false),($5,'editor',true)",[admin,owner,other,disabled,editor]);
  await db.query(`insert into public.cms_enquiries(id,name,message,source,phone,assigned_to,marta_reply_at) values
    ($1,'Contacto WhatsApp','Teste','whatsapp','+351912345678',$4,now()),
    ($2,'Contacto web','Teste','web','+351919999999',$4,now()),($3,'Sem atribuição','Teste','web','+351918888888',null,now())`,[lead,web,free,owner]);
  await db.query("insert into public.luzion_whatsapp_leads(phone_number,crm_enquiry_id) values('351912345678',$1)",[lead]);
  await db.query("insert into public.luzion_web_chat_sessions(session_key,revision,last_turn,history,answer,crm_enquiry_id) values(repeat('a',64),1,$1,'[]','{}',$2)",[randomUUID(),web]);
  await db.query("insert into public.cms_crm_appointments(lead_id,kind,scheduled_on,starts_at) values($1,'visit',current_date,'10:00')",[lead]);
  const row=async(sql,params=[])=>(await db.query(sql,params)).rows[0];
  const asUser=async user=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);};
  const shared=id=>row('select public.cms_shared_conversation_status($1) as value',[id]);
  const search=()=>row("select public.cms_search_referral_leads(null,null,0,false,'{}') as value");
  for(const user of [admin,owner,other]){
    await asUser(user);assert.equal((await row('select count(*)::int as n from public.cms_enquiries')).n,3);
    assert.equal((await search()).value.total,3);
    assert.equal((await shared(lead)).value.channel,'whatsapp');assert.equal((await shared(web)).value.channel,'web');
    assert.equal((await shared(lead)).value.canOperate,user!==other);
    assert.equal((await row('select public.cms_contact_day() as value')).value.total,3);
    assert.equal((await row('select count(*)::int as n from public.cms_crm_appointments')).n,1);
    assert.equal((await row('select public.cms_customer_reply_notifications() as value')).value.martaTotal,3);
  }
  await asUser(other);
  await assert.rejects(row('select public.cms_whatsapp_conversation_status($1)',[lead]),{code:'42501'});
  for(const fn of ['cms_take_over_whatsapp_conversation','cms_release_whatsapp_conversation'])
    await assert.rejects(row('select public.'+fn+'($1)',[lead]),{code:'42501'});
  await assert.rejects(row("select public.cms_update_assigned_enquiry($1,'qualified','Alteração indevida',null)",[lead]),{code:'42501'});
  assert.equal(await row("update public.cms_crm_appointments set starts_at='12:00' returning id"),undefined);
  await assert.rejects(row("insert into public.cms_crm_appointments(lead_id,kind,scheduled_on,starts_at) values($1,'test_drive',current_date,'12:00')",[lead]),{code:'42501'});
  await row('select public.cms_mark_customer_reply_read($1)',[lead]);
  assert.equal((await row('select public.cms_customer_reply_notifications() as value')).value.martaTotal,2);
  await asUser(owner);assert.equal((await row('select public.cms_customer_reply_notifications() as value')).value.martaTotal,3);
  await row('select public.cms_take_over_whatsapp_conversation($1)',[lead]);
  await row("select public.cms_update_assigned_enquiry($1,'qualified','Nota do responsável',null)",[lead]);
  assert.ok(await row("update public.cms_crm_appointments set starts_at='11:00' returning id"));
  for(const user of [disabled,guest,editor]){
    await asUser(user);assert.equal((await row('select count(*)::int as n from public.cms_enquiries')).n,0);
    await assert.rejects(shared(lead),{code:'42501'});await assert.rejects(search(),{code:'42501'});
  }
  await db.exec('reset role;set role anon');await assert.rejects(shared(lead),{code:'42501'});
  await db.exec('reset role');await db.query('update public.cms_users set enabled=false where user_id=$1',[other]);
  await asUser(other);await assert.rejects(shared(lead),{code:'42501'});
});

test('consulta partilhada e autorização de resposta suportam o esquema antigo sem colunas de apresentação',async t=>{
  const db=new PGlite();t.after(()=>db.close());const appointmentsMigration=await setup(db);await appointmentsMigration();
  for(const name of ['20261221160000_luzion_operator_reply_window','20261221145849_luzion_shared_crm_read_access',
    '20261221150252_luzion_shared_crm_schema_compatibility'])
    await db.exec(await readFile(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8'));
  const owner=randomUUID(),other=randomUUID(),lead=randomUUID();
  await db.query('insert into auth.users(id) values($1),($2)',[owner,other]);
  await db.query("insert into public.cms_users(user_id,role) values($1,'commercial'),($2,'commercial')",[owner,other]);
  await db.query("insert into public.cms_enquiries(id,name,message,source,phone,assigned_to) values($1,'Cliente','Teste','whatsapp','+351912345678',$2)",[lead,owner]);
  await db.query("insert into public.luzion_whatsapp_leads(phone_number,crm_enquiry_id) values('351912345678',$1)",[lead]);
  await db.exec('set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  let state=(await db.query('select public.cms_whatsapp_conversation_status($1) as value',[lead])).rows[0].value;
  assert.equal(state.channel,'whatsapp');assert.equal(state.lastActor,null);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  state=(await db.query('select public.cms_shared_conversation_status($1) as value',[lead])).rows[0].value;
  assert.equal(state.channel,'whatsapp');assert.equal(state.canOperate,false);
  await assert.rejects(db.query('select public.cms_whatsapp_conversation_status($1)',[lead]),{code:'42501'});
});

test('a agenda de compatibilidade descarta datas inválidas e dados não usados do formulário',()=>{
  const details=['2027-02-28','2027-02-29','2028-02-29','2026-03-10','9999-99-99','sexta-feira',null];
  const rows=details.map((date,id)=>({id,name:'Visita',details:{data_preferida:date,horario_preferido:'Tarde',extra:'Privado'}}));
  assert.deepEqual(legacyAppointments(rows,'2027-02-28'),[
    {id:0,name:'Visita',day:'2027-02-28',slot:'Tarde',kind:'test_drive'},
    {id:2,name:'Visita',day:'2028-02-29',slot:'Tarde',kind:'test_drive'}
  ]);
});

async function setup(db){
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth to anon,authenticated,service_role;
    create schema storage;
    create table storage.buckets(id text primary key,name text, public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon,authenticated;
  `);
  const apply=async name=>db.exec(await readFile(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8'));
  for(const name of [
    '20261202193511_luzion_cms','20261202135153_luzion_whatsapp_leads','20261202231000_luzion_traffic',
    '20261203100000_luzion_commerce','20261203101000_luzion_business_intelligence','20261203102000_luzion_catalogue_workflows',
    '20261203143000_luzion_vehicle_configurations','20261203162000_luzion_whatsapp_crm','20261203173000_luzion_referrals',
    '20261207175126_luzion_marta_whatsapp','20261214123014_luzion_whatsapp_human_follow_up',
    '20261215183000_luzion_whatsapp_commercial_referral','20261215190000_luzion_whatsapp_crm_contacts',
    '20261215200000_luzion_marta_conversations','20261215211918_luzion_marta_lead_qualification',
    '20261215221504_luzion_sales_lead_dispatch','20261216101356_luzion_operator_replies',
    '20261216110815_luzion_conversation_media','20261216150000_luzion_marta_reply_notifications'
  ]) await apply(name);
  return ()=>apply('20261216205934_luzion_crm_appointments');
}

test('agenda, indicadores e permissões do CRM com as migrações reais',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  const apply=await setup(db);
  const row=async(sql,params=[])=>(await db.query(sql,params)).rows[0];
  const day=async()=>(await row('select public.cms_contact_day() as data')).data;
  const asUser=async id=>{
    await db.exec('reset role; set role authenticated;');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  };
  const [admin,manager,owner,other,editor,guest,lead,late,free]=Array.from({length:9},()=>randomUUID());
  const {today,tomorrow}=await row(`select d::text as today,(d+1)::text as tomorrow
    from (select (now() at time zone 'Europe/Lisbon')::date d) dates`);
  await db.query('insert into auth.users(id) values($1),($2),($3),($4),($5),($6)',[admin,manager,owner,other,editor,guest]);
  await db.query(`insert into public.cms_users(user_id,role) values
    ($1,'admin'),($2,'manager'),($3,'commercial'),($4,'commercial'),($5,'editor')`,[admin,manager,owner,other,editor]);
  await db.query(`insert into public.cms_enquiries(id,name,source,message,email,assigned_to,status,follow_up,details) values
    ($1,'Teste A','website','Teste legado','a@example.invalid',$4,'test_drive',$5,
      jsonb_build_object('data_preferida',$6::text,'horario_preferido','12:00')),
    ($2,'Teste B','website','Em atraso','b@example.invalid',$4,'new',$5::date-1,'{}'),
    ($3,'Teste C','website','Sem atribuição','c@example.invalid',null,'new',$5::date+1,'{}'),
    (gen_random_uuid(),'Teste D','website','Encerrado','d@example.invalid',$4,'won',$5,'{}'),
    (gen_random_uuid(),'Teste E','website','Perdido','e@example.invalid',$4,'lost',$5,'{}'),
    (gen_random_uuid(),'Teste F','website','Data inválida','f@example.invalid',null,'test_drive',null,
      '{"data_preferida":"9999-99-99"}')`,[lead,late,free,owner,today,tomorrow]);
  await apply();
  const book=(id,kind='test_drive')=>row(`insert into public.cms_crm_appointments
    (lead_id,kind,scheduled_on,starts_at,place) values ($1,$2,$3,'14:30','Braga') returning id,created_by`,[id,kind,tomorrow]);
  const forbidden=operation=>assert.rejects(operation,{code:'42501'});

  await t.test('pedidos antigos válidos, totais e seguimentos coincidem com os filtros',async()=>{
    await asUser(admin);
    const data=await day();
    assert.equal(data.total,6);
    assert.equal(data.active,4);
    assert.equal(data.testDrives,1);
    assert.deepEqual(data.agenda,[{id:lead,name:'Teste A',kind:'test_drive',day:tomorrow,slot:'12:00',place:null}]);
    assert.deepEqual(data.tasks.map(item=>item.id),[late,lead]);
    assert.deepEqual(data.pipeline,{new:2,test_drive:2,won:1,lost:1});
    assert.equal(data.today,1);
    const {list}=await row("select public.cms_search_referral_leads('',null,0,true,'{}') as list");
    assert.equal(data.due,list.total);
    assert.equal(data.due,2);
    await asUser(manager);
    assert.equal((await day()).total,6);
    await asUser(owner);
    assert.equal((await day()).total,4);
  });

  await asUser(owner);
  const booking=await book(lead);
  await db.exec('reset role');
  await apply(); // Reaplicação com uma marcação existente.
  await t.test('um agendamento ativo por tipo, sem duplicar o pedido legado',async()=>{
    await asUser(owner);
    assert.equal(booking.created_by,owner);
    await assert.rejects(book(lead),{code:'23505'});
    await book(lead,'visit');
    const data=await day();
    assert.equal(data.testDrives,1);
    assert.equal(data.agenda.length,2);
    assert.equal(data.agenda.find(a=>a.kind==='test_drive').slot,'14:30');
    await forbidden(book(free));
    await forbidden(row('update public.cms_crm_appointments set lead_id=$1',[free]));
    await forbidden(row('delete from public.cms_crm_appointments'));
    await assert.rejects(book(lead,'phone'),{code:'23514'});
  });

  await t.test('sem acesso ao contacto não é possível consultar, criar ou editar marcações',async()=>{
    for(const user of [other,editor,guest]){
      await asUser(user);
      const data=await day();
      assert.equal(data.total,0);
      assert.deepEqual(data.agenda,[]);
      assert.deepEqual(data.cards,[]);
      assert.equal(await row('select id from public.cms_crm_appointments'),undefined);
      await forbidden(book(late));
      assert.equal(await row("update public.cms_crm_appointments set status='done' returning id"),undefined);
    }
    await db.exec('reset role; set role anon');
    await forbidden(day());
    await forbidden(row('select id from public.cms_crm_appointments'));
  });

  await t.test('reagendar, recusar alterações desatualizadas e preservar o histórico após reatribuir',async()=>{
    await asUser(admin);
    const move=()=>row(`update public.cms_crm_appointments set scheduled_on=$2,starts_at='10:00'
      where id=$1 and status='scheduled' and starts_at='14:30' returning id`,[booking.id,today]);
    assert.equal((await move()).id,booking.id);
    assert.equal(await move(),undefined);
    assert.equal((await day()).agenda[0].slot,'10:00');
    await db.query('update public.cms_enquiries set assigned_to=$1 where id=$2',[other,lead]);
    await asUser(owner);
    assert.equal((await day()).agenda.length,0);
    await asUser(other);
    assert.equal((await day()).agenda.length,2);
    await db.exec(`update public.cms_crm_appointments set status=case when kind='visit' then 'done' else 'cancelled' end`);
    assert.deepEqual((await day()).agenda,[]);
    assert.equal(await row("update public.cms_crm_appointments set status='scheduled' returning id"),undefined);
    await book(lead);
    assert.equal((await day()).testDrives,1);
    assert.equal((await row('select count(*)::int as n from public.cms_crm_appointments')).n,3);
  });
});


test('respostas WhatsApp reconhecem formatos antigos sem reabrir janelas expiradas',async t=>{
 const db=new PGlite();t.after(()=>db.close());await setup(db);
 await db.exec(await readFile(new URL('../supabase/migrations/20261218120000_luzion_conversation_last_actor.sql',import.meta.url),'utf8'));
 const migration=await readFile(new URL('../supabase/migrations/20261221160000_luzion_operator_reply_window.sql',import.meta.url),'utf8');
 await db.exec(migration);await db.exec(migration);
 const row=async(sql,params=[])=>(await db.query(sql,params)).rows[0];
 const admin=randomUUID(),other=randomUUID(),lead=randomUUID(),sentId=randomUUID();
 await db.query('insert into auth.users(id) values($1),($2)',[admin,other]);
 await db.query("insert into public.cms_users(user_id,role) values($1,'admin'),($2,'commercial')",[admin,other]);
 await db.query("insert into public.cms_enquiries(id,name,message,source,phone) values($1,'Cliente','Teste','whatsapp','+351 912 345 678')",[lead]);
 await db.query("insert into public.luzion_whatsapp_leads(phone_number,crm_enquiry_id,operator_taken_over_at) values('+351 912 345 678',$1,now())",[lead]);
 await db.exec("insert into public.luzion_whatsapp_leads(phone_number) values('912345678'),('351912345678'),('351919999999')");
 await db.exec("insert into public.luzion_whatsapp_messages(message_id,phone_number,direction,body) values('customer','912345678','inbound','Olá')");
 const claim=(phone,id=randomUUID())=>row('select public.cms_claim_operator_reply($1,$2,$3,$4,$5) as state',[id,lead,admin,phone,'Resposta']);
 for(const phone of ['351912345678','+351 912 345 678','00351912345678','912345678'])assert.equal((await claim(phone)).state,'claimed');
 assert.equal((await claim('351912345678',sentId)).state,'claimed');
 await db.query('update public.cms_operator_replies set sent_at=now() where id=$1',[sentId]);
 await db.exec('set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[admin]);
 let status=(await row('select public.cms_whatsapp_conversation_status($1) as value',[lead])).value;
 assert.equal(status.replyWindowOpen,true);assert.ok(Date.parse(status.replyWindowEndsAt)>Date.now());
 await assert.rejects(claim('351912345678'),{code:'42501'});
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);await assert.rejects(row('select public.cms_whatsapp_conversation_status($1)',[lead]),{code:'42501'});
 await db.exec('reset role');
 await db.exec("update public.luzion_whatsapp_messages set received_at=now()-interval '25 hours'; insert into public.luzion_whatsapp_messages(message_id,phone_number,direction,body) values('marta','351912345678','outbound','Resposta'),('unrelated','351919999999','inbound','Olá')");
 assert.equal((await claim('351912345678')).state,'window_expired');
 assert.equal((await claim('351912345678',sentId)).state,'sent');
 await db.exec("update public.luzion_whatsapp_messages set received_at=now()-interval '24 hours' where message_id='customer'");assert.equal((await claim('351912345678')).state,'window_expired');
 await db.exec("update public.luzion_whatsapp_messages set received_at=now()+interval '1 day' where message_id='customer'");assert.equal((await claim('351912345678')).state,'window_expired');
 await db.exec("update public.luzion_whatsapp_messages set received_at=now() where message_id='customer';update public.luzion_whatsapp_leads set operator_taken_over_at=null");assert.equal((await claim('351912345678')).state,'not_assumed');
 await db.exec("update public.luzion_whatsapp_leads set operator_taken_over_at=now();set role service_role");assert.equal((await claim('351912345678')).state,'claimed');
});

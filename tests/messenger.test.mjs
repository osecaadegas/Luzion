import test from 'node:test';import assert from 'node:assert/strict';import {createHmac,randomUUID} from 'node:crypto';import {Readable} from 'node:stream';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {messengerEvent,messengerWebhook,createMessengerTransport,messengerMetadata} from '../cms/messenger.mjs';import {salesInstructions} from '../cms/support-chat-prompt.mjs';
const page='100001',sender='200001';const event=()=>({sender:{id:sender},recipient:{id:page},timestamp:Date.now(),message:{mid:'test-mid',text:'Hello, what are your opening hours?'}});
test('Messenger parses only recent customer events for the correct Page and ignores self echoes',()=>{
 const input=event();assert.equal(messengerEvent(input,page).sender,sender);assert.equal(messengerEvent({...input,recipient:{id:'999999'}},page),null);assert.equal(messengerEvent({...input,timestamp:Date.now()-700000},page),null);
 assert.equal(messengerEvent({...input,sender:{id:page},recipient:{id:sender},message:{mid:'echo',is_echo:true,text:'Hi',metadata:messengerMetadata}},page),null);
 const human=messengerEvent({...input,sender:{id:page},recipient:{id:sender},message:{mid:'echo',is_echo:true,text:'A human reply'}},page);assert.equal(human.echo,true);assert.equal(human.sender,sender);
});
test('Messenger transport uses the scoped Page and RESPONSE with secrets in headers only',async()=>{
 let request;const transport=createMessengerTransport({pageId:page,accessToken:'secret',graphVersion:'v27.0'},async(url,options)=>{request={url,...options};return Response.json({message_id:'sent'});});
 assert.equal(await transport.sendText(sender,'Hello'),'sent');assert.ok(!request.url.includes('secret'));assert.equal(JSON.parse(request.body).messaging_type,'RESPONSE');assert.equal(JSON.parse(request.body).message.metadata,messengerMetadata);assert.equal(request.headers.Authorization,'Bearer secret');
});
function fixture(state='claimed',fail=false){let code,sent=0,answerCalls=0;const calls=[];
 const service={rpc:async(name,args)=>{calls.push({name,args});return {data:name==='luzion_messenger_receive'?{state,enquiryId:randomUUID(),context:{language:'fr'}}:name==='luzion_messenger_begin_send'?state==='paused-before-send'?false:true:null};},from(table){const builder={select(){return this;},update(){return this;},eq(){return this;},neq(){return this;},order(){return this;},limit(){return this;},async maybeSingle(){return {data:{}};},then(resolve){resolve({data:table==='luzion_messenger_messages'?[]:{}});}};return builder;}};
 const handler=messengerWebhook({service,settings:{enabled:true,pageId:page,verifyToken:'verify',appSecret:'secret'},assistant:{isAvailable:()=>true,answer:async(req,payload,channel)=>{answerCalls++;assert.equal(channel,'messenger');return {reply:'Our team can help.',context:{language:'en'}};}},transport:{available:true,sendText:async()=>{sent++;if(fail)throw Error('uncertain');return 'outbound-id';}},send:(res,status)=>{code=status;}});
 const run=async(signature=true,item=event())=>{const raw=JSON.stringify({object:'page',entry:[{id:page,messaging:[item]}]});const req=Object.assign(Readable.from([Buffer.from(raw)]),{method:'POST',url:'/api/messenger',headers:{'x-hub-signature-256':signature?'sha256='+createHmac('sha256','secret').update(raw).digest('hex'):'invalid'}});await handler(req,{});return {code,sent,answerCalls,calls};};return {run,handler};}
test('Messenger authenticates webhook payloads, ignores duplicates and only sends reserved answers',async()=>{
 const invalid=await fixture().run(false);assert.equal(invalid.code,403);assert.equal(invalid.answerCalls,0);
 const duplicate=await fixture('duplicate').run();assert.equal(duplicate.code,200);assert.equal(duplicate.sent,0);
 const paused=await fixture('paused').run();assert.equal(paused.sent,0);
 const normal=await fixture().run();assert.equal(normal.sent,1);const send=normal.calls.find(c=>c.name==='luzion_messenger_begin_send');assert.match(send.args.p_body,/AI virtual assistant/);assert.equal(send.args.p_context.language,'en');assert.ok(normal.calls.some(c=>c.name==='luzion_messenger_finish'&&c.args.p_success));
 const uncertain=await fixture('claimed',true).run();assert.equal(uncertain.code,200);assert.ok(uncertain.calls.some(c=>c.name==='luzion_messenger_finish'&&c.args.p_success===false));
});
test('Messenger prompt never treats a Page-scoped ID or Meta IP as a customer phone or location',()=>{const prompt=salesInstructions('messenger','en');assert.match(prompt,/identificador Messenger não é um telefone/);assert.match(prompt,/localização da ligação pertence à Meta/);});
test('Messenger SQL enforces scoped identities, operator ownership, pause, window and deduplication',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema luzion_private;grant usage on schema luzion_private,auth to authenticated,service_role;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.cms_users(user_id uuid primary key,role text,enabled boolean default true);
 create table public.cms_enquiries(id uuid primary key default gen_random_uuid(),name text not null,source text not null,message text not null,phone text,email text,assigned_to uuid,qualification_source text check(qualification_source in ('web','whatsapp')),details jsonb default '{}',customer_reply_at timestamptz,marta_reply_at timestamptz,constraint cms_enquiry_contact_required check(email is not null or length(btrim(coalesce(phone,'')))>=5));
 create function luzion_private.has_role(variadic roles text[]) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.cms_users where user_id=auth.uid() and enabled and role=any(roles))$$;
 create function luzion_private.shared_conversation_status(uuid) returns jsonb language sql as $$select null::jsonb$$;
 grant all on public.cms_enquiries,public.cms_users to service_role;`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261223170000_luzion_messenger.sql',import.meta.url),'utf8'));
 const admin=randomUUID(),owner=randomUUID(),other=randomUUID();await db.query('insert into cms_users values($1,\'admin\',true),($2,\'commercial\',true),($3,\'commercial\',true)',[admin,owner,other]);
 await db.exec('set role service_role');const receive=async(mid)=>((await db.query('select public.luzion_messenger_receive($1,$2,$3,$4,now()) as result',[page,sender,mid,'Hello'])).rows[0].result);
 const first=await receive('one');assert.equal(first.state,'claimed');const enquiry=first.enquiryId;
 assert.equal((await receive('one')).state,'busy');
 const reserve=async(mid)=>((await db.query('select public.luzion_messenger_begin_send($1,$2,$3,$4,$5,false) as ok',[page,sender,mid,'Hello','{}'])).rows[0].ok);
 assert.equal(await reserve('one'),true);assert.equal((await receive('one')).state,'duplicate');await db.query('select public.luzion_messenger_finish($1,$2,$3,$4,true)',[page,sender,'one','sent-one']);
 assert.equal((await receive('two')).state,'claimed');assert.equal((await receive('three')).state,'busy');assert.equal(await reserve('two'),false);assert.equal((await receive('three')).state,'claimed');
 await db.query('update cms_enquiries set assigned_to=$1 where id=$2',[owner,enquiry]);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
 const status=async()=>((await db.query('select public.cms_shared_conversation_status($1) as status',[enquiry])).rows[0].status);
 assert.equal((await status()).canOperate,false);await assert.rejects(db.query('select public.cms_set_messenger_paused($1,true)',[enquiry]));
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);assert.equal((await status()).canOperate,true);await db.query('select public.cms_set_messenger_paused($1,true)',[enquiry]);assert.equal((await status()).paused,true);
 await db.exec('reset role;set role service_role');assert.equal(await reserve('three'),false);assert.equal((await receive('four')).state,'paused');
 const reserveHuman=async(user,mid)=>((await db.query('select public.luzion_messenger_operator_reserve($1,$2,$3,$4) as result',[enquiry,user,mid,'Human reply'])).rows[0].result);
 assert.equal((await reserveHuman(other,'operator-denied')).state,'denied');assert.equal((await reserveHuman(owner,'operator-one')).state,'claimed');assert.equal((await reserveHuman(owner,'operator-one')).state,'duplicate');
 await db.query('select public.luzion_messenger_operator_finish($1,$2,$3,true)',[page,'operator-one','human-external']);
 assert.equal((await db.query('select count(*)::int as n from cms_enquiries where phone is null and messenger_sender_id=$1',[sender])).rows[0].n,1);
 await db.query("update luzion_messenger_conversations set last_customer_at=now()-interval '25 hours'");await db.exec('reset role;set role authenticated');assert.equal((await status()).replyWindowOpen,false);
 await assert.rejects(db.query('select * from public.luzion_messenger_messages'));await assert.rejects(db.query('select public.luzion_messenger_receive($1,$2,$3,$4,now())',[page,sender,'forbidden','Hello']));
 await db.exec('reset role;set role service_role');await assert.rejects(db.query("insert into cms_enquiries(name,source,message) values('Invalid','messenger','No identity')"));
 }finally{await db.close();}
});

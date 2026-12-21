import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeInboundChatMedia,verifyChatMedia } from '../cms/chat-media.mjs';
import { crmConversation } from '../cms/crm-conversation.mjs';
import {whatsappWebhook} from '../cms/whatsapp.mjs';
import {createHmac} from 'node:crypto';
import {Readable} from 'node:stream';

test('WhatsApp atualiza a qualificação com Marta pausada, modelo indisponível ou falha de envio',async()=>{
  for(const mode of ['paused','model-failed','send-failed','ambiguous']){
    let saved={},writes=0,status;
    const service={from(table){
      let updates;
      const data=()=>table==='cms_enquiries'?{marta_profile:saved.marta_profile || {model:'SQ4'}}:
        table==='luzion_whatsapp_leads'?{chat_context:{},operator_taken_over_at:mode==='paused'?'now':null}:[];
      const builder={upsert(){return this;},select(){return this;},eq(){return this;},neq(){return this;},lte(){return this;},order(){return this;},limit(){return this;},is(){return this;},
        update(value){updates=value;return this;},async single(){return {data:data()};},async maybeSingle(){return {data:data()};},
        then(resolve,reject){return Promise.resolve().then(()=>{
          if(table==='cms_enquiries' && updates){saved={...saved,...updates};writes++;}
          return {data:data()};
        }).then(resolve,reject);}};
      return builder;
    },async rpc(name){return {data:name==='luzion_whatsapp_sync_contact'?{status:mode==='ambiguous'?'ambiguous':'matched',contact_id:'contact'}:
      name==='luzion_whatsapp_claim_reply'?'claimed':null};}};
    const handler=whatsappWebhook({service,publicOrigin:'https://example.invalid',
      settings:{verifyToken:'test',appSecret:'test-secret',phoneNumberId:'test-number'},
      sales:{registerAgentMessage:async()=>null,flush:async()=>{}},
      assistant:{answer:async()=>{if(mode==='model-failed')throw Error('offline');return {reply:'Podemos continuar por aqui.',context:{}};}},
      transport:{available:true,graphRequest:async()=>Response.json({}),sendPayload:async()=>{throw Error('send unavailable');}},
      send:(_res,code)=>{status=code;}});
    const raw=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{value:{metadata:{phone_number_id:'test-number'},
      messages:[{from:'351912345678',id:'isolated-message',type:'text',timestamp:String(Math.floor(Date.now()/1000)),
        text:{body:'Sou de Braga, prefiro financiamento e já tenho carta AM.'}}]}}]}]});
    const req=Object.assign(Readable.from([Buffer.from(raw)]),{method:'POST',headers:{'content-type':'application/json',
      'x-hub-signature-256':'sha256='+createHmac('sha256','test-secret').update(raw).digest('hex')}});
    await handler(req,{});
    if(mode==='ambiguous'){assert.equal(writes,0);continue;}
    assert.ok(writes>0,mode);assert.equal(saved.location_zone,'Braga',mode);assert.equal(saved.payment_preference,'finance',mode);
    assert.equal(saved.marta_profile.model,'SQ4',mode);assert.equal(status,mode==='paused'?200:500);
  }
});

const image=Buffer.from('89504e470d0a1a0a00000000','hex');
const id='00000000-0000-4000-8000-000000000001';
const requestId='00000000-0000-4000-8000-000000000002';

test('stores an incoming image from a Meta media URL and validates the bytes',async()=>{
  let upload;
  const service={
    from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:null})})})}),
    storage:{from:()=>({upload:async(path,bytes,options)=>{upload={path,bytes,options};return {};}})}
  };
  const input={service,settings:{accessToken:'test-token'},message:{type:'image',id:'wamid.test',image:{id:'123'}},
    fetchImpl:async(url,options)=>{
      assert.equal(options.headers.Authorization,'Bearer test-token');
      if(String(url).includes('graph.facebook.com'))
        return Response.json({url:'https://lookaside.fbsbx.com/whatsapp_business/attachments/',mime_type:'image/png',file_size:String(image.length)});
      return new Response(image);
    }
  };
  const result=await storeInboundChatMedia(input);
  assert.equal(result.media_type,'image');
  assert.match(result.media_path,/^inbound\/[a-f0-9]{64}\.png$/);
  assert.deepEqual(upload.bytes,image);
  assert.equal(upload.options.contentType,'image/png');
  assert.equal(await verifyChatMedia(new Blob([image]),'video/mp4'),false);
});

test('sends an uploaded photo with a caption and reuses the existing idempotency claim',async()=>{
  let claim='claimed',payload,update,sends=0;
  const service={
    rpc:async(_name,input)=>{assert.equal(input.p_id,requestId);return {data:claim};},
    from:()=>({update:fields=>({eq:async()=>{update=fields;return {};}})}),
    storage:{from:()=>({
      download:async()=>({data:new Blob([image],{type:'image/png'})}),
      createSignedUrl:async()=>({data:{signedUrl:'https://storage.example.invalid/signed'}})
    })}
  };
  const identity={user:id,authenticated:{rpc:async()=>({data:{paused:true,phone:'351900000000',channel:'whatsapp'}})}};
  const transport={available:true,sendPayload:async(_phone,message)=>{sends++;payload=message;return 'wamid.outbound';}};
  async function send() {
    const req={method:'POST',async *[Symbol.asyncIterator](){
      yield Buffer.from(JSON.stringify({id:requestId,body:'Uma fotografia',mime:'image/png'}));
    }};
    return crmConversation({req,res:{},id,service,identity,transport,json:(_res,status)=>status});
  }
  assert.equal(await send(),200);
  assert.equal(payload.image.caption,'Uma fotografia');
  assert.equal(payload.image.link,'https://storage.example.invalid/signed');
  assert.equal(update.media_type,'image');
  claim='sent';
  assert.equal(await send(),200);
  assert.equal(sends,1);
});


test('operator reply states distinguish ownership and expiry and preserve normalized recipients',async()=>{
 const {operatorReplyState,operatorReplyNotice,operatorPhone}=await import('../cms/operator-reply-state.mjs');
 assert.equal(operatorPhone('+351 912 345 678'),'351912345678');assert.equal(operatorPhone('00351912345678'),'351912345678');assert.equal(operatorPhone('912345678'),'351912345678');
 assert.match(operatorReplyNotice({paused:true,windowOpen:false}),/24 horas.*template aprovado.*rascunho/s);
 assert.match(operatorReplyNotice({paused:false,windowOpen:true}),/Assumir conversa/);
 assert.equal(operatorReplyNotice({paused:true,windowOpen:true}),'');
 assert.equal(operatorReplyState({paused:true,replyWindowOpen:true,replyWindowEndsAt:'2020-01-01'}).windowOpen,false);
 for(const [claim,code] of [['window_expired','whatsapp_window_expired'],['not_assumed','conversation_not_assumed']]) {
  let sends=0;const req={method:'POST',async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify({id:requestId,body:'Rascunho'}));}};
  const result=await crmConversation({req,res:{},id,identity:{user:id,authenticated:{rpc:async()=>({data:{paused:true,channel:'whatsapp',phone:'+351 912 345 678'}})}},service:{rpc:async()=>({data:claim})},transport:{available:true,sendPayload:()=>sends++},json:(_,status,data)=>({status,...data})});
  assert.equal(result.status,409);assert.equal(result.code,code);assert.equal(sends,0);
 }
});


test('unchanged conversation polling still refreshes the reply window state',async()=>{
 let open=true;
 const builder=()=>({select(){return this;},or(){return this;},eq(){return this;},not(){return this;},order(){return this;},limit:async()=>({data:[]})});
 const input={res:{},id,identity:{authenticated:{rpc:async()=>({data:{paused:true,phone:'351912345678',channel:'whatsapp',replyWindowOpen:open}})}},service:{from:builder},json:(_,status,data)=>({status,...data})};
 const first=await crmConversation({...input,req:{method:'GET',headers:{}}});
 assert.equal(first.replyState.windowOpen,true);
 open=false;const second=await crmConversation({...input,req:{method:'GET',headers:{'x-chat-revision':first.revision}}});
 assert.equal(second.unchanged,true);assert.equal(second.replyState.windowOpen,false);
});

test('outro vendedor recebe novas mensagens sem ganhar autorização de resposta',async()=>{
  const calls=[],rows=[{direction:'inbound',body:'Primeira mensagem',received_at:'2026-12-21T12:00:00Z'}];
  let reads=0,sends=0;
  const input={res:{},id,identity:{authenticated:{rpc:async name=>{
    calls.push(name);return name==='cms_shared_conversation_status'
      ?{data:{channel:'whatsapp',phone:'351912345678',paused:true,canOperate:false,replyWindowOpen:true}}
      :{error:{code:'42501'}};
  }}},service:{from(table){reads++;return {select(){return this;},or(){return this;},eq(){return this;},not(){return this;},order(){return this;},
    limit:async()=>({data:table==='luzion_whatsapp_messages'?rows:[]})};}},
    transport:{available:true,sendPayload:()=>sends++},json:(_,status,data)=>({status,...data})};
  const first=await crmConversation({...input,req:{method:'GET',headers:{}}});
  assert.equal(first.status,200);assert.equal(first.canOperate,false);assert.equal(first.messages.length,1);
  rows.push({direction:'outbound',body:'Resposta atualizada da Marta',received_at:'2026-12-21T12:01:00Z'});
  const second=await crmConversation({...input,req:{method:'GET',headers:{'x-chat-revision':first.revision}}});
  assert.equal(second.status,200);assert.equal(second.messages.at(-1).body,'Resposta atualizada da Marta');
  assert.notEqual(first.revision,second.revision);
  const readsBeforePost=reads;
  const blocked=await crmConversation({...input,req:{method:'POST'}});
  assert.equal(blocked.status,403);assert.equal(reads,readsBeforePost);assert.equal(sends,0);
  assert.deepEqual(calls,['cms_shared_conversation_status','cms_shared_conversation_status','cms_whatsapp_conversation_status']);
});

test('migração em curso conserva a consulta antiga sem recuar após uma recusa de acesso',async()=>{
  for(const code of ['PGRST202','42501']){
    const calls=[];
    const result=await crmConversation({req:{method:'GET'},res:{},id,
      identity:{authenticated:{rpc:async name=>{calls.push(name);return name==='cms_shared_conversation_status'?{error:{code}}:{data:{channel:'web',canOperate:true}};}}},
      service:{from:()=>({select(){return this;},eq(){return this;},gt(){return this;},order(){return this;},limit(){return this;},
        maybeSingle:async()=>({data:{history:[{role:'user',text:'Mensagem do site'}]}})})},
      json:(_,status,data)=>({status,...data})});
    assert.equal(result.status,code==='42501'?403:200);assert.equal(calls.length,code==='42501'?1:2);
    if(result.status===200)assert.equal(result.messages[0].body,'Mensagem do site');
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeInboundChatMedia,verifyChatMedia } from '../cms/chat-media.mjs';
import { crmConversation } from '../cms/crm-conversation.mjs';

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

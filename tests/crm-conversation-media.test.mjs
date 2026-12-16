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

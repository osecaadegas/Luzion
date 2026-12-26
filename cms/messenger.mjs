import {createHash,timingSafeEqual} from 'node:crypto';
import {verifyMetaSignature} from '../supabase/functions/luzion-whatsapp/logic.mjs';
import {recentConversation} from './whatsapp.mjs';
import {validatedContext} from './support-chat-policy.mjs';
import {explicitHumanRequest} from './support-chat-commercial.mjs';
import {stripInternalNotes} from './support-chat-privacy.mjs';
import {classify,loadProfile,saveSummary} from './marta-triage.mjs';
import {martaLanguageCopy} from '../assets/site/languages.mjs';
const id=value=>typeof value==='string'&&/^\d{5,32}$/.test(value);
const read=({data,error})=>{if(error)throw error;return data;};
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest());
export const messengerMetadata='luzion:marta:messenger:v1';
export function messengerEvent(event,pageId,appId,now=Date.now()){
 if(!id(pageId)||!Number.isSafeInteger(event?.timestamp)||event.timestamp<now-600000||event.timestamp>now+120000)return null;
 const echo=event.message?.is_echo===true;
 if(echo&&(event.message.metadata===messengerMetadata||event.message.metadata==='luzion:operator:messenger:v1'||appId&&String(event.message.app_id)===appId))return null;
 const sender=echo?event.recipient?.id:event.sender?.id;
 if(!id(sender)||sender===pageId||(!echo&&event.recipient?.id!==pageId)||(echo&&event.sender?.id!==pageId))return null;
 const mid=event.message?.mid||event.postback?.mid;
 if(typeof mid!=='string'||!mid||mid.length>512)return null;
 const text=typeof event.message?.text==='string'?event.message.text.trim():event.postback?.payload==='GET_STARTED'?'Olá':'';
 if(!text&&!event.message?.attachments?.length)return null;
 return {page:pageId,sender,mid,echo,text:text.slice(0,4000),at:new Date(event.timestamp).toISOString(),attachment:!text};
}
export function createMessengerTransport(settings={},fetchImpl=fetch){
 const {pageId,accessToken,graphVersion}=settings;
 const available=id(pageId)&&Boolean(accessToken)&&/^v\d{1,2}\.\d+$/.test(graphVersion||'');
 return {available,pageId,async sendText(recipient,text,operator=false){
  if(!available||!id(recipient)||typeof text!=='string'||!text.trim()||text.length>2000)throw Error('Messenger unavailable');
  const response=await fetchImpl(`https://graph.facebook.com/${graphVersion}/${pageId}/messages`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${accessToken}`},body:JSON.stringify({recipient:{id:recipient},messaging_type:'RESPONSE',message:{text,metadata:operator?'luzion:operator:messenger:v1':messengerMetadata}}),signal:AbortSignal.timeout(10000)});
  const result=await response.json().catch(()=>({}));if(!response.ok||typeof result.message_id!=='string')throw Error('Messenger send not confirmed');return result.message_id;
 }};
}
export function messengerWebhook({service,assistant,send,settings={},transport=createMessengerTransport(settings),publicOrigin='https://www.luzion.pt',now=Date.now}){
 const configured=Boolean(service&&settings.verifyToken&&settings.appSecret&&id(settings.pageId));
 const reply=(res,status,text)=>send(res,status,text,'text/plain; charset=utf-8',{'Cache-Control':'no-store'});
 async function process(req,event){
  const input={p_page:event.page,p_sender:event.sender,p_mid:event.mid,p_body:event.text||'[Anexo recebido no Messenger]',p_at:event.at};
  if(event.echo){read(await service.rpc('luzion_messenger_echo',input));return;}
  const claim=read(await service.rpc('luzion_messenger_receive',input));
  if(claim?.state==='busy')throw Error('Messenger busy');
  if(claim?.state!=='claimed')return;
  try{
   if(event.attachment){
    read(await service.from('luzion_messenger_conversations').update({paused_at:new Date(now()).toISOString(),handoff_at:new Date(now()).toISOString()}).eq('enquiry_id',claim.enquiryId));
    read(await service.rpc('luzion_messenger_retry_generation',{p_page:event.page,p_sender:event.sender,p_mid:event.mid}));return;
   }
   const rows=read(await service.from('luzion_messenger_messages').select('direction,body,reply_body,sent_at,received_at').eq('page_id',event.page).eq('sender_id',event.sender).neq('message_id',event.mid).order('created_at',{ascending:false}).limit(18));
   const turns=[];for(const row of [...(rows||[])].reverse()){
    if(row.direction==='inbound')turns.push({direction:'inbound',body:row.body});
    if(row.direction==='operator')turns.push({direction:'outbound',body:row.body});
    if(row.sent_at&&row.reply_body)turns.push({direction:'outbound',body:row.reply_body});
   }
   // recentConversation expects newest-first input and complete alternating turns.
   const {history,pending}=recentConversation(turns.reverse());
   const message=[pending,event.text].filter(Boolean).join('\n').slice(-700);
   const answer=await assistant.answer(req,{message,history,context:validatedContext(claim.context)},'messenger');
   if(!answer?.reply?.trim())throw Error('Messenger answer unavailable');
   const human=explicitHumanRequest(event.text)||Boolean(answer.handoff);
   const context=validatedContext({...claim.context,...answer.context});
   const profile=await loadProfile(service,claim.enquiryId);await saveSummary(service,claim.enquiryId,classify([event.text],human,profile));
   let body=stripInternalNotes(answer.reply).trim();
   if(!body)throw Error('Messenger answer unavailable');
   const links=(answer.links||[]).filter(link=>/^\/(?:produtos\/[a-z0-9-]+\/|assistencia\/|contactos\/)$/.test(link.path)).slice(0,2);
   if(links.length)body+='\n'+links.map(link=>new URL(link.path,publicOrigin).href).join('\n');
   if(!rows?.some(row=>row.sent_at&&row.reply_body)&&!/(?:atendimento automático|automated support|servicio automático|service automatique|servizio automatico|automatisc|assistente virtual|virtual assistant|asistente virtual|assistante virtuelle|KI-Assistentin|assistente virtuale)/i.test(body))body='Marta · '+(martaLanguageCopy[context.language?.split('-')[0]]?.virtual||martaLanguageCopy.pt.virtual)+'\n'+body;
   body=body.slice(0,2000);
   const args={p_page:event.page,p_sender:event.sender,p_mid:event.mid};
   const reserved=read(await service.rpc('luzion_messenger_begin_send',{...args,p_body:body,p_context:context,p_handoff:human}));
   if(!reserved)return;
   let external;
   try{external=await transport.sendText(event.sender,body);}catch{read(await service.rpc('luzion_messenger_finish',{...args,p_external:null,p_success:false}));return;}
   read(await service.rpc('luzion_messenger_finish',{...args,p_external:external,p_success:true}));
  }catch(error){await service.rpc('luzion_messenger_retry_generation',{p_page:event.page,p_sender:event.sender,p_mid:event.mid});throw error;}
 }
 return async(req,res)=>{
  if(!configured)return reply(res,503,'Messenger is not configured.');
  if(req.method==='GET'){
   const params=new URL(req.url,'https://www.luzion.pt').searchParams;
   return params.get('hub.mode')==='subscribe'&&equal(params.get('hub.verify_token'),settings.verifyToken)&&/^\d{1,100}$/.test(params.get('hub.challenge')||'')?reply(res,200,params.get('hub.challenge')):reply(res,403,'Verification failed.');
  }
  if(req.method!=='POST')return reply(res,405,'Method not allowed.');
  const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>1000000)return reply(res,413,'Payload too large.');chunks.push(Buffer.from(chunk));}
  const raw=Buffer.concat(chunks);if(!await verifyMetaSignature(raw,req.headers['x-hub-signature-256'],settings.appSecret))return reply(res,403,'Invalid signature.');
  let payload;try{payload=JSON.parse(raw.toString('utf8'));}catch{return reply(res,400,'Invalid JSON.');}
  if(payload.object!=='page')return reply(res,200,'EVENT_RECEIVED');
  // Receiving can be configured before production sending is explicitly enabled.
  if(settings.enabled!==true||!transport.available||!assistant.isAvailable(req))return reply(res,503,'Messenger replies are disabled.');
  try{
   for(const entry of payload.entry||[])if(entry.id===settings.pageId)for(const item of entry.messaging||[]){const event=messengerEvent(item,entry.id,settings.appId,now());if(event)await process(req,event);}
   return reply(res,200,'EVENT_RECEIVED');
  }catch{console.warn('Messenger event processing unavailable');return reply(res,503,'Please retry.');}
 };
}

import {messengerCrmConversation} from './messenger-crm.mjs';
import {expiredReplyMessage,unclaimedReplyMessage,operatorReplyState,operatorPhone} from './operator-reply-state.mjs';
import { createHash } from 'node:crypto';
import { chatMediaBucket,mediaType,operatorMediaPath,verifyChatMedia } from './chat-media.mjs';
import { salesId } from './sales-dispatch.mjs';

const read = result => {
  if(result.error)throw result.error;
  return result.data;
};

export async function crmConversation({req,res,id,identity,service,transport,messengerTransport,json}) {
  const reply=(status,message,code)=>json(res,status,{message,...(code && {code})});
  if(!salesId.test(id))return reply(404,'Conversa indisponível.');
  // Reading the shared inbox must not grant the ownership required to reply.
  let messengerPost=false;
  if(req.method==='POST'&&messengerTransport){
    const enquiry=read(await identity.authenticated.from('cms_enquiries').select('source').eq('id',id).maybeSingle());
    messengerPost=enquiry?.source==='messenger';
  }
  let permission=await identity.authenticated.rpc(req.method==='GET'||messengerPost?'cms_shared_conversation_status':'cms_whatsapp_conversation_status',{p_enquiry:id});
  if(req.method==='GET' && ['PGRST202','42883'].includes(permission.error?.code))
    permission=await identity.authenticated.rpc('cms_whatsapp_conversation_status',{p_enquiry:id});
  if(permission.error)return reply(permission.error.code==='42501'?403:503,'Não foi possível abrir a conversa.');
  const conversation=permission.data;
  const replyState=conversation && operatorReplyState(conversation);
  if(!conversation)return reply(404,'Conversa indisponível.');
  if(req.method==='POST'&&conversation.canOperate===false)return reply(403,'Acesso recusado.');
  if(conversation.channel==='messenger')return messengerCrmConversation({req,res,id,identity,service,transport:messengerTransport,json,conversation});
  if(req.method==='GET') {
    if(conversation.channel==='web') {
      const session=read(await service.from('luzion_web_chat_sessions').select('history')
        .eq('crm_enquiry_id',id).gt('expires_at',new Date().toISOString()).order('expires_at',{ascending:false}).limit(1).maybeSingle());
      return json(res,200,{canOperate:conversation.canOperate,messages:(session?.history || []).map(turn=>({
        author:turn.role==='user'?'customer':'marta',body:turn.text
      })).filter(turn=>typeof turn.body==='string')});
    }
    // Older WhatsApp imports stored the same phone with different punctuation
    // (e.g. "+351 912 345 678" vs "351912345678"). Query both forms so the
    // preview and the contact detail always receive the complete history.
    const phone=String(conversation.phone || '');
    const phoneDigits=phone.replace(/\D/g,'');
    const localDigits=phoneDigits.replace(/^351(?=9\d{8}$)/,'');
    const phoneVariants=[...new Set([phone,phoneDigits,localDigits].filter(Boolean))];
    const [chat,staff]=await Promise.all([
      service.from('luzion_whatsapp_messages').select('direction,body,received_at,media_path,media_type')
        .or(phoneVariants.map(value=>`phone_number.eq.${value}`).join(',')).order('received_at',{ascending:false}).limit(100),
      service.from('cms_operator_replies').select('body,sent_at,media_path,media_type')
        .eq('enquiry_id',id).or(phoneVariants.map(value=>`phone.eq.${value}`).join(',')).not('sent_at','is',null).order('sent_at',{ascending:false}).limit(100)
    ]);
    const messages=[
      ...read(chat).map(row=>({author:row.direction==='inbound'?'customer':'marta',body:row.body,at:row.received_at,mediaPath:row.media_path,mediaType:row.media_type})),
      ...read(staff).map(row=>({author:'operator',body:row.media_path && row.body==='[Anexo]'?'':row.body,at:row.sent_at,mediaPath:row.media_path,mediaType:row.media_type}))
    ].sort((a,b)=>a.at.localeCompare(b.at)).slice(-100);
    const revision=createHash('sha256').update(JSON.stringify([Math.floor(Date.now()/3600000),messages])).digest('hex');
    if(req.headers?.['x-chat-revision']===revision)return json(res,200,{unchanged:true,replyState,canOperate:conversation.canOperate});
    const paths=[...new Set(messages.map(message=>message.mediaPath).filter(Boolean))];
    const urls=paths.length?read(await service.storage.from(chatMediaBucket).createSignedUrls(paths,7200)):[];
    const byPath=new Map(urls.map(item=>[item.path,item.signedUrl]));
    return json(res,200,{revision,replyState,canOperate:conversation.canOperate,messages:messages.map(({mediaPath,mediaType,...message})=>({
      ...message,media:mediaPath?{type:mediaType,url:byPath.get(mediaPath)}:null
    }))});
  }
  if(req.method!=='POST')return reply(405,'Método indisponível.');
  if(conversation.channel!=='whatsapp' || !conversation.paused)return reply(409,unclaimedReplyMessage,'conversation_not_assumed');
  if(!transport.available)return reply(503,'O envio pelo WhatsApp está indisponível.');
  const chunks=[];
  let size=0;
  for await(const chunk of req) {
    size+=chunk.length;
    if(size>10000)return reply(413,'Mensagem demasiado longa.');
    chunks.push(chunk);
  }
  let input;
  try {input=JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {return reply(400,'Formato inválido.');}
  const body=typeof input?.body==='string'?input.body.trim():'';
  if(!salesId.test(input?.id))return reply(400,'Identificador de envio inválido.');
  const media=mediaType(input.mime);
  if(input.mime && !media)return reply(400,'Formato de ficheiro não suportado.');
  const storage=media?service.storage.from(chatMediaBucket):null;
  const path=media?operatorMediaPath(id,identity.user,input.id,media):null;
  if(input.action==='prepareMedia') {
    if(replyState.windowOpen===false)return reply(409,expiredReplyMessage,'whatsapp_window_expired');
    if(!media || !Number.isSafeInteger(input.size) || input.size<=0 || input.size>media.limit)
      return reply(400,'O ficheiro excede o tamanho permitido ou tem um formato inválido.');
    const {token}=read(await storage.createSignedUploadUrl(path));
    return json(res,200,{bucket:chatMediaBucket,path,token});
  }
  if((!body && !media) || body.length>(media?1024:2000))return reply(400,'Escreve uma mensagem ou legenda válida.');
  let mediaUrl;
  if(media) {
    const file=read(await storage.download(path));
    if(!await verifyChatMedia(file,input.mime))return reply(400,'O conteúdo do ficheiro não corresponde ao formato permitido.');
    mediaUrl=read(await storage.createSignedUrl(path,7200)).signedUrl;
  }
  const claim=read(await service.rpc('cms_claim_operator_reply',{
    p_id:input.id,p_enquiry:id,p_user:identity.user,p_phone:conversation.phone,p_body:body || '[Anexo]'
  }));
  if(claim==='sent')return json(res,200,{sent:true});
  if(claim==='not_assumed')return reply(409,unclaimedReplyMessage,'conversation_not_assumed');
  if(claim==='window_expired')return reply(409,expiredReplyMessage,'whatsapp_window_expired');
  if(claim==='closed')return reply(409,'A janela de resposta do WhatsApp terminou ou a conversa deixou de estar assumida.');
  if(claim!=='claimed')return reply(409,'Este envio já foi registado. Atualiza a conversa antes de tentar novamente.');
  let externalId;
  try {
    externalId=await transport.sendPayload(operatorPhone(conversation.phone),media
      ?{messaging_product:'whatsapp',type:media.kind,[media.kind]:{link:mediaUrl,...(body && {caption:body})}}
      :{messaging_product:'whatsapp',type:'text',text:{body}});
  } catch(error) {
    // A definitive provider rejection is safe to retry. An uncertain delivery stays reserved.
    if(Number.isInteger(error.cause) && error.cause>=400 && error.cause<500)
      read(await service.from('cms_operator_replies').delete().eq('id',input.id).is('sent_at',null));
    if(error.metaCode===131047)return reply(409,expiredReplyMessage,'whatsapp_window_expired');
    return reply(502,'O WhatsApp não confirmou o envio. Verifica a conversa antes de reenviar.');
  }
  read(await service.from('cms_operator_replies').update({sent_at:new Date().toISOString(),external_id:externalId,...(media && {media_path:path,media_type:media.kind})}).eq('id',input.id));
  return json(res,200,{sent:true});
}

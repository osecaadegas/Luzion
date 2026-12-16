import { salesId } from './sales-dispatch.mjs';

const read = result => {
  if(result.error)throw result.error;
  return result.data;
};

export async function crmConversation({req,res,id,identity,service,transport,json}) {
  const reply=(status,message)=>json(res,status,{message});
  if(!salesId.test(id))return reply(404,'Conversa indisponível.');
  const permission=await identity.authenticated.rpc('cms_whatsapp_conversation_status',{p_enquiry:id});
  if(permission.error)return reply(permission.error.code==='42501'?403:503,'Não foi possível abrir a conversa.');
  const conversation=permission.data;
  if(!conversation)return reply(404,'Conversa indisponível.');
  if(req.method==='GET') {
    if(conversation.channel==='web') {
      const session=read(await service.from('luzion_web_chat_sessions').select('history')
        .eq('crm_enquiry_id',id).gt('expires_at',new Date().toISOString()).order('expires_at',{ascending:false}).limit(1).maybeSingle());
      return json(res,200,{messages:(session?.history || []).map(turn=>({
        author:turn.role==='user'?'customer':'marta',body:turn.text
      })).filter(turn=>typeof turn.body==='string')});
    }
    const [chat,staff]=await Promise.all([
      service.from('luzion_whatsapp_messages').select('direction,body,received_at')
        .eq('phone_number',conversation.phone).order('received_at',{ascending:false}).limit(100),
      service.from('cms_operator_replies').select('body,sent_at')
        .eq('enquiry_id',id).eq('phone',conversation.phone).not('sent_at','is',null).order('sent_at',{ascending:false}).limit(100)
    ]);
    const messages=[
      ...read(chat).map(row=>({author:row.direction==='inbound'?'customer':'marta',body:row.body,at:row.received_at})),
      ...read(staff).map(row=>({author:'operator',body:row.body,at:row.sent_at}))
    ].sort((a,b)=>a.at.localeCompare(b.at)).slice(-100);
    return json(res,200,{messages});
  }
  if(req.method!=='POST')return reply(405,'Método indisponível.');
  if(conversation.channel!=='whatsapp' || !conversation.paused)return reply(409,'Assume a conversa no WhatsApp antes de responder.');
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
  if(!salesId.test(input?.id) || !body || body.length>2000)return reply(400,'Escreve uma mensagem válida.');
  const claim=read(await service.rpc('cms_claim_operator_reply',{
    p_id:input.id,p_enquiry:id,p_user:identity.user,p_phone:conversation.phone,p_body:body
  }));
  if(claim==='sent')return json(res,200,{sent:true});
  if(claim==='closed')return reply(409,'A janela de resposta do WhatsApp terminou ou a conversa deixou de estar assumida.');
  if(claim!=='claimed')return reply(409,'Este envio já foi registado. Atualiza a conversa antes de tentar novamente.');
  let externalId;
  try {
    externalId=await transport.sendPayload(conversation.phone,{messaging_product:'whatsapp',type:'text',text:{body}});
  } catch(error) {
    // A definitive provider rejection is safe to retry. An uncertain delivery stays reserved.
    if(Number.isInteger(error.cause) && error.cause>=400 && error.cause<500)
      read(await service.from('cms_operator_replies').delete().eq('id',input.id).is('sent_at',null));
    return reply(502,'O WhatsApp não confirmou o envio. Verifica a conversa antes de reenviar.');
  }
  read(await service.from('cms_operator_replies').update({sent_at:new Date().toISOString(),external_id:externalId}).eq('id',input.id));
  return json(res,200,{sent:true});
}

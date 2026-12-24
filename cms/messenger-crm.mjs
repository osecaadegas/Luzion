import {createHash} from 'node:crypto';
import {operatorReplyState} from './operator-reply-state.mjs';
const read=({data,error})=>{if(error)throw error;return data;};
export async function messengerCrmConversation({req,res,id,identity,service,transport,json,conversation}){
 const denied=(code,message)=>json(res,code,{message});
 const chat=read(await service.from('luzion_messenger_conversations').select('page_id,sender_id').eq('enquiry_id',id).maybeSingle());
 if(!chat)return denied(404,'Conversa indisponível.');
 const replyState=operatorReplyState(conversation);
 if(req.method==='GET'){
  const rows=read(await service.from('luzion_messenger_messages').select('direction,body,received_at,reply_body,sent_at,state').eq('page_id',chat.page_id).eq('sender_id',chat.sender_id).order('created_at',{ascending:false}).limit(100));
  const messages=[];for(const row of [...rows].reverse()){
   if(row.direction==='inbound'||['sent','ignored'].includes(row.state))messages.push({author:row.direction==='inbound'?'customer':'operator',body:row.body,at:row.received_at});
   if(row.direction==='inbound'&&row.sent_at&&row.reply_body)messages.push({author:'marta',body:row.reply_body,at:row.sent_at});
  }
  const revision=createHash('sha256').update(JSON.stringify([messages,replyState,conversation.canOperate])).digest('hex');
  return json(res,200,{revision,replyState,canOperate:conversation.canOperate,...(req.headers['x-chat-revision']===revision?{unchanged:true}:{messages:messages.slice(-100)})});
 }
 if(req.method!=='POST')return denied(405,'Método indisponível.');
 if(conversation.canOperate!==true||!conversation.paused)return denied(403,'Assuma a conversa antes de responder.');
 if(!transport?.available||transport.pageId!==chat.page_id)return denied(503,'O Messenger não está configurado para esta página.');
 if(replyState.windowOpen===false)return denied(409,'A janela de 24 horas terminou. Aguarde uma nova mensagem do cliente.');
 const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>10000)return denied(413,'Mensagem demasiado longa.');chunks.push(Buffer.from(chunk));}
 let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return denied(400,'Formato inválido.');}
 if(typeof input.id!=='string'||!/^[-a-f0-9]{36}$/.test(input.id)||typeof input.body!=='string'||!input.body.trim()||input.body.length>2000||input.mime||input.action)return denied(400,'Envie uma mensagem de texto com até 2000 caracteres.');
 const mid='operator:'+input.id;
 const claim=read(await service.rpc('luzion_messenger_operator_reserve',{p_enquiry:id,p_user:identity.user,p_mid:mid,p_body:input.body.trim()}));
 if(claim?.state!=='claimed')return denied(409,claim?.state==='expired'?'A janela de resposta terminou.':'O envio já foi registado ou a conversa deixou de estar assumida. Verifique a conversa antes de reenviar.');
 let external;try{external=await transport.sendText(chat.sender_id,input.body.trim(),true);}catch{read(await service.rpc('luzion_messenger_operator_finish',{p_page:chat.page_id,p_mid:mid,p_external:null,p_success:false}));return denied(502,'O Messenger não confirmou o envio. Verifique a conversa antes de reenviar.');}
 read(await service.rpc('luzion_messenger_operator_finish',{p_page:chat.page_id,p_mid:mid,p_external:external,p_success:true}));
 return json(res,200,{sent:true});
}

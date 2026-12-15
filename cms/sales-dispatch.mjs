const e164 = /^\+[1-9]\d{6,14}$/;
const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const salesId = new RegExp('^' + uuid + '$', 'i');
const claimId = new RegExp('^claim_lead:(' + uuid + '):(' + uuid + ')$', 'i');

const unwrap = ({data,error}) => {
  if (error) throw error;
  return data;
};

export function createMetaTransport({accessToken,phoneNumberId,graphVersion='v27.0'}, fetchImpl=fetch) {
  const available=Boolean(accessToken && /^\d+$/.test(phoneNumberId || '') && /^v\d{1,3}\.0$/.test(graphVersion));
  const graphRequest=(payload,timeout)=>fetchImpl('https://graph.facebook.com/'+graphVersion+'/'+phoneNumberId+'/messages',{
    method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(timeout)
  });
  async function sendPayload(phone,payload) {
    const response=await graphRequest({...payload,to:phone},6000);
    if(!response.ok) {
      const problem=await response.json().catch(()=>null);
      const error=new Error('WhatsApp delivery failed',{cause:response.status});
      error.metaCode=Number.isInteger(problem?.error?.code)?problem.error.code:null;
      throw error;
    }
    const id=(await response.json()).messages?.[0]?.id;
    if(typeof id!=='string' || !id)throw new Error('WhatsApp delivery missing ID');
    return id;
  }
  return {available,graphRequest,sendPayload};
}

export function salesClaimFromMessage(message) {
  const data=message?.type==='button'?message.button?.payload
    : message?.interactive?.type==='button_reply'?message.interactive.button_reply?.id:null;
  if(typeof data!=='string' || !data.startsWith('claim_lead:'))return null;
  const match=claimId.exec(data);
  return match?{leadId:match[1],agentId:match[2]}:{};
}

const licence={am:'Carta AM',held:'Carta, categoria por confirmar',other:'Outra carta',none:'Sem carta'};
const payment={cash:'Pronto pagamento',finance:'Financiamento'};
const benefit={licence:'Licença AM',delivery:'Entrega gratuita',insurance:'Seguro automóvel'};
const intent={call:'Pedido de chamada',reserve:'Reserva',finance:'Financiamento','test-drive':'Test drive'};
const neat=(value,length=100)=>String(value??'').replace(/\s+/gu,' ').trim().slice(0,length) || 'Por indicar';

export function salesAlertPayload(alert, template, claimURL) {
  const button='claim_lead:'+alert.lead_id+':'+alert.agent_id;
  const fields=[
    neat(alert.name,85),e164.test(alert.phone)?alert.phone:neat(alert.phone,25),neat(alert.zone,61),
    neat([alert.age && alert.age+' anos',licence[alert.licence]].filter(Boolean).join(' · '),66),
    neat(payment[alert.payment],30),
    neat(benefit[alert.benefit] && benefit[alert.benefit]+(alert.confirmed?' (escolha)':' (interesse)'),45),
    neat(alert.availability,100),neat(alert.summary || intent[alert.intent] || 'Pedido de contacto recebido pela Marta.',230)
  ];
  if(template) return {messaging_product:'whatsapp',type:'template',template:{
    name:template.name,language:{code:template.language},components:[
      {type:'body',parameters:fields.map(text=>({type:'text',text}))},
      {type:'button',sub_type:'quick_reply',index:'0',parameters:[{type:'payload',payload:button}]}
    ]
  }};
  const labels=['Cliente','Telefone','Zona','Idade e carta','Pagamento','Campanha','Melhor hora','Resumo'];
  return {messaging_product:'whatsapp',type:'interactive',interactive:{type:'button',
    body:{text:['Nova lead Luzion',...labels.map((label,index)=>label+': '+fields[index]),claimURL].filter(Boolean).join('\n')},
    action:{buttons:[{type:'reply',reply:{id:button,title:'Assumir lead'}}]}
  }};
}

export function createSalesDispatch({service,transport,publicOrigin,settings={}}) {
  const template=/^[a-z0-9_]{1,512}$/.test(settings.salesLeadTemplateName || '') ? {
    name:settings.salesLeadTemplateName,
    language:/^[a-z]{2}(?:_[A-Z]{2})?$/.test(settings.salesLeadTemplateLanguage || '')?settings.salesLeadTemplateLanguage:'pt_PT'
  }:null;
  const rpc=async(name,args)=>unwrap(await service.rpc(name,args));
  const contactURL=id=>new URL('/admin/?contacto='+id,publicOrigin).href;
  const claimURL=id=>new URL('/admin/?assumir-lead='+id,publicOrigin).href;
  const prepare=(leadId,phone,availability)=>rpc('luzion_sales_request',{
    p_lead:leadId,p_phone:phone || null,p_availability:availability || null
  });
  const registerAgentMessage=(phone,at)=>rpc('luzion_sales_agent_inbound',{p_phone:phone,p_at:at});
  const claim=(leadId,{agentId=null,phone=null,user=null,click=null})=>rpc('luzion_sales_claim',{
    p_lead:leadId,p_agent:agentId,p_phone:phone,p_user:user,p_click:click
  });
  async function flush({leadId=null,agentId=null,retry=false}={}) {
    if(!service || !transport.available)return {sent:0,failed:0};
    const alerts=await rpc('luzion_sales_take_alerts',{p_lead:leadId,p_agent:agentId,p_template:Boolean(template),p_retry:retry});
    const result={sent:0,failed:0};
    // Each recipient is claimed in SQL before contacting Meta. An uncertain delivery
    // stays recorded and cannot be sent again by a webhook retry.
    await Promise.all(alerts.map(async alert=>{
      let external=null,error=null;
      try {
        try {
          external=await transport.sendPayload(alert.to.slice(1),salesAlertPayload(alert,alert.direct?null:template,claimURL(alert.lead_id)));
        } catch (failure) {
          if(!alert.direct || !template || failure.metaCode!==131047)throw failure;
          external=await transport.sendPayload(alert.to.slice(1),salesAlertPayload(alert,template));
        }
      } catch (failure) {error=failure;}
      const status=Number.isInteger(error?.cause)?error.cause:null;
      await rpc('luzion_sales_finish_alert',{p_lead:alert.lead_id,p_agent:alert.agent_id,p_external:external,
        p_error:error && String(error.metaCode || status || 'unknown'),p_uncertain:Boolean(error && (!status || status>=500))});
      result[external?'sent':'failed']++;
    }));
    return result;
  }
  function claimReply(result) {
    if(result.status==='won' || result.status==='owned')return 'A lead está atribuída a ti. Abre a ficha em '+contactURL(result.leadId);
    if(result.status==='taken')return result.winner?'Esta lead já foi assumida por '+result.winner+'.':'Esta lead já está com a equipa ou foi encerrada.';
    if(result.status==='forbidden')return 'Este alerta não está disponível para o teu número.';
    return null;
  }
  return {prepare,flush,registerAgentMessage,claim,claimReply,contactURL,hasTemplate:Boolean(template)};
}

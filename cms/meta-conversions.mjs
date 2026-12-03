import { createHash } from 'node:crypto';

export function metaConversionsConfigured() {
  return Boolean(process.env.LUZION_META_CONVERSIONS_TOKEN && /^v\d{1,2}\.\d$/.test(process.env.LUZION_META_GRAPH_VERSION || ''));
}

export async function sendMetaLead({pixel,id,email,userAgent,eventUrl}) {
  if(!metaConversionsConfigured() || !/^\d{5,30}$/.test(pixel || '') || !userAgent) return false;
  const hash=createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
  const version=process.env.LUZION_META_GRAPH_VERSION;
  const response=await fetch('https://graph.facebook.com/'+version+'/'+pixel+'/events',{
    method:'POST',headers:{Authorization:'Bearer '+process.env.LUZION_META_CONVERSIONS_TOKEN,'Content-Type':'application/json'},
    signal:AbortSignal.timeout(4000),body:JSON.stringify({data:[{
      event_name:'Lead',event_id:id,event_time:Math.floor(Date.now()/1000),action_source:'website',
      event_source_url:eventUrl,user_data:{em:[hash],client_user_agent:userAgent.slice(0,512)}
    }]})
  });
  if(!response.ok) return false;
  const data=await response.json();
  return Number(data.events_received)>0;
}

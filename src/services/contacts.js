import {query} from '../core/apiClient.js';
import {todayInLisbon} from '../core/formatters.js';

export async function conversationStatus(db,id){
  const args={p_enquiry:id};
  const result=await db.rpc('cms_shared_conversation_status',args);
  // Keep the existing inbox usable while the database migration is being applied.
  return ['PGRST202','42883'].includes(result.error?.code)
    ? db.rpc('cms_whatsapp_conversation_status',args):result;
}

// O formulário antigo guardava a data pretendida como texto livre.
// Uma data mal preenchida não deve impedir a apresentação do resto da agenda.
export function legacyAppointments(rows,today){
  return rows.flatMap(({id,name,details})=>{
    const day=details?.data_preferida;
    if(typeof day!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day<today)return [];
    const date=new Date(day+'T12:00:00Z');
    if(!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==day)return [];
    return [{id,name,day,slot:details.horario_preferido,kind:'test_drive'}];
  });
}

export async function contactDay(db){
  const {data,error}=await db.rpc('cms_contact_day');
  if(!error && data?.pipeline)return data;
  if(error && !['42883','PGRST202'].includes(error.code))throw Error('Não foi possível consultar a agenda.');
  // Durante uma atualização gradual continuam disponíveis os pedidos antigos.
  const today=todayInLisbon();
  const [agenda,tasks,records]=await Promise.all([
    query(db.from('cms_enquiries').select('id,name,details').eq('status','test_drive')
      .gte('details->>data_preferida',today).order('details->>data_preferida').limit(30)),
    db.from('cms_enquiries').select('id,name,follow_up',{count:'exact'}).lte('follow_up',today)
      .not('status','in','(won,lost)').order('follow_up').order('id').limit(8),
    query(db.rpc('cms_search_referral_leads',{p_search:'',p_stage:null,p_page:0,p_due:false,p_filters:{}}))
  ]);
  if(tasks.error)throw Error('Não foi possível consultar os seguimentos.');
  return {legacy:true,total:records.total,cards:records.items,tasks:tasks.data,due:tasks.count,
    agenda:legacyAppointments(agenda,today)};
}

export function appointments(db,id){
  const base=()=>db.from('cms_crm_appointments');
  return {
    // “scheduled” vem antes de “done” e “cancelled” nesta ordenação, mesmo com histórico longo.
    list:()=>query(base().select('id,kind,scheduled_on,starts_at,status,place').eq('lead_id',id)
      .order('status',{ascending:false}).order('scheduled_on',{ascending:false}).limit(100)),
    create:values=>query(base().insert({...values,lead_id:id}).select('id').single()),
    change:(item,patch)=>query(base().update(patch).eq('lead_id',id).eq('id',item.id)
      .eq('status','scheduled').eq('scheduled_on',item.scheduled_on).eq('starts_at',item.starts_at)
      .eq('place',item.place).select('id').single())
  };
}

export function setConversationPaused(db,id,paused,channel){
 return channel==='messenger'?db.rpc('cms_set_messenger_paused',{p_enquiry:id,p_paused:paused}):db.rpc(paused?'cms_take_over_whatsapp_conversation':'cms_release_whatsapp_conversation',{p_enquiry:id});
}

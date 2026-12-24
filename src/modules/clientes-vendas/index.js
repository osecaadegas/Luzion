import {createApiClient} from '../../core/apiClient.js';
import {startLiveRefresh} from '../../core/liveRefresh.js';
import {element,field} from '../../components/controls.js';
import {metricRow,avatar,badge} from '../../components/metrics.js';
import {formatDay,todayInLisbon,lisbonDateTime} from '../../core/formatters.js';
import {appointments,contactDay,conversationStatus,setConversationPaused} from '../../services/contacts.js';
import {icon} from '../../../cms/admin.ui.mjs';

const types={visit:'Visita',test_drive:'Test drive'};
const states={done:'Realizada',cancelled:'Cancelada',scheduled:'Agendada'};
const events={lead_created:'Contacto criado',lead_qualified:'Contacto qualificado',proposal_sent:'Proposta enviada',
  stage_changed:'Estado alterado',follow_up_changed:'Seguimento alterado',assignment_changed:'Atribuição alterada',notes_changed:'Notas atualizadas'};

export function agendaEditor({parent,db,lead,button,submitButton,onChange}){
  const area=element('details',null,parent);area.className='appointment-editor';
  const summary=element('summary','Visitas e test drives',area);
  const api=appointments(db,lead.id);
  const body=element('div',null,area);
  async function load(){
    body.replaceChildren();
    const status=element('p','A consultar agenda…',body);
    status.setAttribute('role','status');
    let items;
    try{items=await api.list();}
    catch(error){
      status.textContent=['PGRST205','42P01'].includes(error.code)?'Agenda indisponível até à atualização do CRM. Podes usar o próximo contacto.':'Não foi possível consultar a agenda.';
      button('Tentar novamente',body,load);return;
    }
    if(!body.isConnected)return;
    const active=items.filter(a=>a.status==='scheduled');
    summary.textContent='Visitas e test drives'+(active.length?' · '+active.length+' em agenda':'');
    status.textContent=active.length?'Hora de Portugal continental':'Sem marcações ativas.';
    const editor=element('div');
    const update=async fn=>{
      try{await fn();}
      catch(error){
        throw Error(error.code==='23505'?'Já existe uma marcação deste tipo. Usa Reagendar.':'Não foi possível guardar. Confirma se outra pessoa alterou a marcação.');
      }
      await load();onChange?.();
    };
    function formFor(item){
      editor.replaceChildren();
      const form=element('form',null,editor);
      const kind=field(form,'Marcação',item?.kind||'test_drive','text',types);
      kind.disabled=!!item;
      const date=field(form,'Data',item?.scheduled_on||'','date');
      date.min=todayInLisbon();date.required=true;
      const time=field(form,'Hora',item?.starts_at.slice(0,5)||'','time');time.required=true;
      const place=field(form,'Local',item?.place||'');place.maxLength=180;
      submitButton(form,item?'Guardar marcação':'Agendar',()=>{
        const values={scheduled_on:date.value,starts_at:time.value,place:place.value.trim()};
        return update(()=>item?api.change(item,values):api.create({...values,kind:kind.value}));
      });
      if(item)button('Voltar',form,()=>formFor());
    }
    const history=element('details');
    element('summary','Histórico de marcações',history);
    for(const a of items){
      const target=a.status==='scheduled'?body:history;
      element('p',[types[a.kind],formatDay(a.scheduled_on),a.starts_at.slice(0,5),a.place,states[a.status]].filter(Boolean).join(' · '),target);
      if(a.status!=='scheduled')continue;
      const controls=element('div',null,body);controls.className='actions';
      button('Reagendar',controls,()=>formFor(a));
      for(const [label,status] of [['Concluir','done'],['Cancelar','cancelled']])
        button(label,controls,()=>{if(confirm(label+' a marcação?'))return update(()=>api.change(a,{status}));});
    }
    if(items.length>active.length)body.append(history);
    body.append(editor);
    formFor();
  }
  area.ontoggle=()=>{if(area.open&&!body.childElementCount)void load();};
}

export function contactLinks(parent,item){
  const number=String(item.phone||'').replace(/[\s().-]/g,'');
  if(!/^\+?\d{7,15}$/.test(number))return;
  const digits=number.replace(/^\+|^00/,'');
  const wa=/^9[1236]\d{7}$/.test(digits)?'351'+digits:digits;
  const links=element('span',null,parent);links.className='contact-links';
  for(const [symbol,label,url] of [['phone','Ligar','tel:'+number],['message','WhatsApp','https://wa.me/'+wa]]){
    const link=element('a',null,links);link.href=url;
    link.title=label+' · '+item.phone;
    link.setAttribute('aria-label',label+' · '+(item.name||item.phone));
    if(symbol==='message'){link.target='_blank';link.rel='noopener noreferrer';}
    link.append(icon(symbol));
  }
}
export function decorateContact(row,item,stage){
  const cell=row.cells[0];cell.replaceChildren();
  const identity=element('div',null,cell);identity.className='lead-identity';
  avatar(identity,item.name);
  const copy=element('div',null,identity);
  element('strong',item.name||item.phone||item.email||'Contacto',copy);
  element('small',[item.source==='whatsapp'?'WhatsApp':item.source==='sandrine'?'Marta':item.source,item.location_zone].filter(Boolean).join(' · '),copy);
  if(item.phone)element('small',item.phone,copy).className='mobile-phone';
  row.cells[3].replaceChildren();
  badge(row.cells[3],stage[item.status],item.status);
  row.classList.toggle('needs-attention',!!item.has_unread_team_reply);
}

export async function contactIndicators({parent,button,db,filter,unread,today}){
  try{
    const [day,count]=await Promise.all([contactDay(db),db.rpc('cms_customer_reply_notifications')]);
    if(!parent.isConnected)return;
    parent.replaceChildren();
    const metrics=metricRow(parent,[
      ['users','Contactos',day.total,()=>filter('')],
      ['phone','Por contactar',day.pipeline && (day.pipeline.new??0),()=>filter('new')],
      ['message','Respondeu à Marta',count.data?.martaTotal,()=>unread('marta')],
      ['bell','Atenção da equipa',count.data?.teamTotal,()=>unread('team')],
      ['calendar','Seguimentos até hoje',day.due,today]
    ],button);
    metrics.children[2].dataset.unread='marta';
    metrics.children[3].dataset.unread='team';
  }catch{parent.textContent='Indicadores indisponíveis. A lista continua acessível.';}
}

export async function contactPreview({db,item,button,parent,stage,open,submitButton,onChange}){
  const head=element('div',null,parent);head.className='preview-identity';
  avatar(head,item.name);badge(head,stage[item.status],item.status);
  contactLinks(head,item);
  element('p',[item.phone,item.email,item.location_zone].filter(Boolean).join(' · '),parent);
  const attention=element('div',null,parent);
  if(item.has_unread_team_reply)badge(attention,'Atenção humana','attention');
  const actions=element('div',null,parent);actions.className='actions';
  button('Abrir ficha e conversa',actions,open,true);
  element('h3','Resumo da Marta',parent);
  element('p',item.qualification_summary||'Sem qualificação registada.',parent);
  element('h3','Próximo seguimento',parent);
  element('p',item.follow_up?formatDay(item.follow_up):'Por agendar',parent);
  if(item.assigned_agent_name)element('p','Comercial · '+item.assigned_agent_name,parent);
  agendaEditor({parent,db,lead:item,button,submitButton,onChange});
  element('h3','Atividade recente',parent);
  const timeline=element('div',null,parent);
  const [activity,conversation]=await Promise.all([
    db.from('cms_lead_activity').select('event,occurred_at').eq('lead_id',item.id).order('occurred_at',{ascending:false}).limit(5),
    conversationStatus(db,item.id)
  ]);
  if(!timeline.isConnected)return;
  if(conversation.data){
    const paused=conversation.data.paused;
    if(conversation.data.followUp && !paused)badge(attention,'Acompanhamento pedido','attention');
    if(conversation.data.canOperate!==false)button(paused?'Retomar a Marta':'Assumir conversa',actions,async()=>{
      const {error}=await setConversationPaused(db,item.id,!paused,conversation.data.channel);
      if(error)throw Error('Não foi possível mudar o atendimento. Atualiza a ficha.');
      return open();
    });
  }
  for(const event of activity.data||[]){
    const line=element('p',events[event.event]||'Atualização',timeline);
    element('small',lisbonDateTime.format(new Date(event.occurred_at)),line);
  }
  if(!activity.data?.length)element('p',activity.error?'Histórico indisponível.':'Ainda sem interações.',timeline);
}

export async function inlineConversationPreview({parent,item,db,button,open,onChange}){
  parent.className='lead-inline-preview';
  const header=element('div',null,parent);header.className='lead-inline-preview__header';
  const title=element('strong','Conversa · '+(item.source==='messenger'?'Messenger':item.source==='whatsapp'?'WhatsApp':'Site'),header);
  const state=item.conversation_state || (item.last_actor==='comercial'?'Aguardar resposta do cliente':item.last_actor==='cliente'?'Respondeu à Marta':'Marta ativa');
  element('span',state,header).className='status-tag';
  const actions=element('div',null,header);actions.className='actions';
  const takeover=button('Assumir conversa',actions,async()=>{await onChange?.('takeover');});
  takeover.hidden=true;
  const openButton=button('Abrir contacto ↗',actions,open);openButton.className='quiet';
  button('Fechar preview',actions,()=>parent.closest('tr')?.previousElementSibling?.click()).className='quiet';
  const body=element('div',null,parent);body.className='lead-inline-preview__messages';
  body.textContent='A carregar mensagens…';
  const request=createApiClient(db);
  let revision;
  const live=startLiveRefresh({connected:()=>parent.isConnected,interval:2500,
    refresh:async current=>{
      const data=await request('/admin/sales-leads/'+encodeURIComponent(item.id)+'/conversation','GET',null,
        revision?{'X-Chat-Revision':revision}:{});
      if(!current())return;
      takeover.hidden=data.canOperate===false;
      if(data.unchanged)return;
      revision=data.revision;
      const follow=!body.querySelector('article') || body.scrollHeight-body.scrollTop-body.clientHeight<48;
      const scroll=body.scrollTop;
      body.replaceChildren();
      for(const message of data.messages||[]) {
        const bubble=element('article',null,body);bubble.dataset.author=message.author;
        element('strong',({customer:'Cliente',marta:'Marta',operator:'Comercial'})[message.author]||message.author,bubble);
        if(message.at)element('small',lisbonDateTime.format(new Date(message.at)),bubble);
        if(message.body)element('p',message.body,bubble);
        if(message.media?.url){
          const media=element(message.media.type==='video'?'video':'img',null,bubble);
          media.src=message.media.url;
          if(media.tagName==='VIDEO'){media.controls=true;media.preload='metadata';}
          else {media.alt='Fotografia da conversa';media.loading='lazy';}
        }
      }
      if(!data.messages?.length)element('p','Ainda sem mensagens nesta conversa.',body);
      body.scrollTop=follow?body.scrollHeight:scroll;
    },onError:()=>{if(!body.querySelector('article'))body.textContent='Não foi possível carregar a pré-visualização. A tentar novamente…';}
  });
  await live.refresh();
}

import {lisbonDateTime} from '../../core/formatters.js';
import {pendingInterventions,flagIntervention} from '../../services/martaLearning.js';
import {events,failures,topics,learningMessage} from './learning.styles.js';

export function caseLabel(entry) {
  const channel=entry.channel==='web'?'Site':'WhatsApp';
  return [events[entry.event_type],channel,lisbonDateTime.format(new Date(entry.created_at))].join(' · ');
}

// Render the original exchange as plain text in the authorised CRM only.
export function showExchange(element, parent, entry) {
  const fields=[
    ['Cliente',entry.client_last_message],
    ['Marta',entry.marta_previous_reply],
    ['Resposta enviada pela equipa',entry.human_reply_sent]
  ];
  const chat=element('dl',null,parent);
  chat.className='learning-exchange';
  for(const [label,text] of fields) if(text) {
    element('dt',label,chat);
    element('dd',text,chat);
  }
  if(!chat.childElementCount) element('p','Sem texto associado a este momento da conversa.',parent);
}

export function mountLearningCapture({parent,id,db,element,button,field,announce}) {
  const panel=element('details',null,parent);
  panel.className='learning-panel';
  element('summary','Sinalizar uma resposta da Marta ou da equipa',panel);
  const status=element('p',null,panel);
  status.setAttribute('role','status');
  const body=element('div',null,panel);
  let version=0, edited=false;

  async function load() {
    const request=++version;
    status.textContent='A consultar as intervenções recentes…';
    body.replaceChildren();
    try {
      const entries=await pendingInterventions(db,id);
      if(!panel.isConnected || version!==request) return;
      edited=false;
      status.textContent='A equipa revê a sinalização antes de usar qualquer orientação. O texto da conversa não é enviado como exemplo.';
      const choice=field(body,'Intervenção',entries[0]?.id || '','text',{
        '':'Momento atual da conversa',
        ...Object.fromEntries(entries.map(item=>[item.id,caseLabel(item)]))
      });
      const exchange=element('div',null,body);
      const fields=element('div',null,body);
      fields.className='learning-fields';
      const reason=field(fields,'Motivo','','text',failures);
      const topic=field(fields,'Assunto','','text',topics);
      const notes=field(body,'Nota interna (opcional)','','textarea');
      notes.maxLength=500;
      notes.placeholder='Explica o que ajudou ou o que faltou, sem dados pessoais.';
      let selected=choice.value;
      const canDiscard=()=>!edited || confirm('Descartar a nota e as alterações desta sinalização?');
      function select() {
        if(!canDiscard()) {
          choice.value=selected;
          return;
        }
        selected=choice.value;
        const entry=entries.find(item=>item.id===choice.value);
        exchange.replaceChildren();
        if(entry) showExchange(element,exchange,entry);
        reason.value=entry?.failure_type || 'atencao_humana';
        topic.value=entry?.topic || 'outro';
        notes.value=entry?.notes || '';
        edited=false;
      }
      choice.onchange=select;
      for (const input of [reason,topic,notes]) input.oninput=()=>{edited=true;};
      select();
      const actions=element('div',null,body);
      actions.className='actions';
      button('Enviar para revisão',actions,async()=>{
        try {
          await flagIntervention(db,{contact:id,log:choice.value,failure:reason.value,topic:topic.value,notes:notes.value});
          if(!panel.isConnected || version!==request) return;
          edited=false;
          panel.open=false;
          body.replaceChildren();
          announce('Sinalização guardada para revisão.');
        } catch(error) {
          if(panel.isConnected && version===request) status.textContent=learningMessage(error);
        }
      },true);
      button('Atualizar intervenções',actions,()=>{if(canDiscard()) return load();});
    } catch(error) {
      if(!panel.isConnected || version!==request) return;
      status.textContent=learningMessage(error);
      button('Tentar novamente',body,load);
    }
  }
  panel.ontoggle=()=>{if(panel.open && !edited) void load();};
  parent.closest('.lead-detail')?.addEventListener('luzion:operator-replied',()=>{
    if(!panel.open) return;
    if(edited) status.textContent='Há uma resposta nova. Guarda a sinalização ou atualiza as intervenções para a consultar.';
    else void load();
  });
}

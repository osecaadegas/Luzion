import {pageSize,reviewQueue,reviewIntervention} from '../../services/martaLearning.js';
import {caseLabel,showExchange} from '../clientes-vendas/learning.js';
import {events,failures,styles,topics,learningMessage} from '../clientes-vendas/learning.styles.js';

export function styleOptions(entry) {
  const allowed=Object.entries(styles).filter(([key])=>{
    if(['direct','empathy'].includes(key)) return !!entry.human_reply_sent;
    if(key.startsWith('avoid_')) return !!entry.marta_previous_reply;
    return true;
  });
  return {'':'Escolher orientação', ...Object.fromEntries(allowed.map(([key,[label]])=>[key,label]))};
}

export function mountLearningReview({parent,db,element,button,field,announce}) {
  const panel=element('section',null,parent);
  panel.className='panel learning-review';
  element('h2','Aprendizagem da Marta',panel);
  element('p','Revê a conversa e escolhe uma orientação de escrita. A Marta recebe apenas a frase pré-definida que aprovares. Preços, ofertas, prazos e requisitos continuam a depender das fontes oficiais.',panel);
  const filters=element('div',null,panel);
  filters.className='learning-fields';
  const state=field(filters,'Estado','pending','text',{pending:'Por rever',active:'Ativas',inactive:'Inativas'});
  const topic=field(filters,'Assunto','','text',{'':'Todos os assuntos',...topics});
  const event=field(filters,'Intervenção','','text',{'':'Todas as intervenções',...events});
  const notice=element('p',null,panel);
  notice.setAttribute('role','status');
  const body=element('div',null,panel);
  let version=0;

  function render(entry,page) {
    const item=element('details',null,body);
    item.className='learning-panel';
    const summary=element('summary',null,item);
    element('strong',entry.review_status==='active'?styles[entry.sanitized_pattern?.style]?.[0]:failures[entry.failure_type],summary);
    element('small',topics[entry.topic]+' · '+caseLabel(entry),summary);
    if(entry.marked_at && entry.review_status==='pending') element('span','Sinalizada',summary).className='status-tag';
    showExchange(element,item,entry);
    if(entry.notes) {
      element('strong','Nota interna',item);
      element('p',entry.notes,item);
    }
    const current=entry.sanitized_pattern?.style || '';
    const weight=entry.marta_learned_patterns?.weight || entry.marta_learned_patterns?.[0]?.weight || 1;
    const priorities={1:'Normal',2:'Alta',3:'Muito alta'};
    const active=entry.review_status==='active';
    let rule,subject,priority;
    if(!active) {
      const inputs=element('div',null,item);
      inputs.className='learning-fields';
      rule=field(inputs,'Orientação',current,'text',styleOptions(entry));
      subject=field(inputs,'Aplicar a',entry.topic,'text',{...topics,outro:'Todos os assuntos'});
      priority=field(inputs,'Prioridade',weight,'text',priorities);
    } else {
      element('p',failures[entry.failure_type]+' · Prioridade '+priorities[weight].toLowerCase(),item);
    }
    const preview=element('p',null,item);
    preview.className='learning-preview';
    preview.setAttribute('aria-live','polite');
    const result=element('p',null,item);
    result.setAttribute('role','status');
    const actions=element('div',null,item);
    actions.className='actions';
    async function decide(style) {
      const label=style?'Ativar esta orientação de escrita para '+(subject.value==='outro'?'todos os assuntos':topics[subject.value])+'?':
        active?'Desativar esta orientação nas próximas respostas da Marta?':'Arquivar esta intervenção sem aplicar uma orientação?';
      if(!confirm(label)) return;
      item.setAttribute('aria-busy','true');
      const controls=[...item.querySelectorAll('button,select')];
      controls.forEach(control=>{control.disabled=true;});
      try {
        await reviewIntervention(db,entry,style,subject?.value || entry.topic,priority?.value || weight);
        if(!item.isConnected) return;
        announce(style?'Orientação aprovada.':active?'Orientação desativada.':'Intervenção arquivada.');
        return load(page);
      } catch(error) {
        item.removeAttribute('aria-busy');
        controls.forEach(control=>{control.disabled=false;});
        rule?.onchange();
        result.textContent=learningMessage(error);
      }
    }
    if(active) {
      preview.textContent=styles[current]?.[1] || 'Orientação indisponível nesta versão.';
      button('Desativar orientação',actions,()=>decide(null));
    } else {
      const approve=button('Aprovar orientação',actions,()=>rule.value && decide(rule.value),true);
      rule.onchange=()=>{
        approve.disabled=!rule.value;
        preview.textContent=styles[rule.value]?.[1] || 'Escolhe uma orientação para veres o texto que a Marta vai receber.';
      };
      rule.onchange();
      if(entry.review_status==='pending') button('Arquivar sem aplicar',actions,()=>decide(null));
    }
  }

  async function load(page=0) {
    const request=++version;
    notice.textContent='A consultar intervenções…';
    body.replaceChildren();
    try {
      const rows=await reviewQueue(db,{status:state.value,topic:topic.value,event:event.value,page});
      if(!panel.isConnected || version!==request) return;
      if(!rows.length && page>0) return load(page-1);
      notice.textContent=!rows.length?'Não há intervenções para estes filtros.':
        state.value==='pending'?'As intervenções sinalizadas aparecem primeiro. Abre uma para a rever.':'Abre uma intervenção para consultar a decisão.';
      for(const row of rows.slice(0,pageSize)) render(row,page);
      if(page>0 || rows.length>pageSize) {
        const pager=element('div',null,body);
        pager.className='actions';
        if(page>0) button('Anterior',pager,()=>load(page-1));
        element('span','Página '+(page+1),pager);
        if(rows.length>pageSize) button('Seguinte',pager,()=>load(page+1));
      }
    } catch(error) {
      if(!panel.isConnected || version!==request) return;
      notice.textContent=learningMessage(error);
      button('Tentar novamente',body,()=>load(page));
    }
  }
  for(const input of [state,topic,event]) input.onchange=()=>load();
  button('Atualizar',filters,()=>load());
  return load();
}

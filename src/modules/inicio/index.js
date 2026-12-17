import {element,skeleton} from '../../components/controls.js';
import {metricRow,badge} from '../../components/metrics.js';
import {todayInLisbon,formatDay} from '../../core/formatters.js';
import {contactDay} from '../../services/contacts.js';
import {productPhoto} from '../../components/productPhoto.js';
import {query} from '../../core/apiClient.js';

function section(root,title){
  const box=element('section',null,root);
  box.className='panel day-section';
  element('h2',title,box);
  return box;
}

async function stockCards(db){
  const products=await query(db.from('cms_products').select('id,name,slug,stock_quantity,data,status')
    .order('stock_quantity',{ascending:false,nullsFirst:false}).limit(500));
  const held=new Map();
  for(let page=0;;page++){
    const items=await query(db.from('cms_reservations').select('product_id,quantity').eq('status','active')
      .order('id').range(page*500,page*500+499));
    for(const entry of items)held.set(entry.product_id,(held.get(entry.product_id)||0)+Number(entry.quantity));
    if(items.length<500)break;
  }
  return products.map(p=>({...p,free:Number(p.stock_quantity)-(held.get(p.id)||0)}))
    .filter(p=>p.free>0).sort((a,b)=>b.free-a.free).slice(0,3);
}

export async function renderDay(ui){
  const {db,main,heading,button,stage,go,openStage,openLead,canManage,openDue,newLead,openStock}=ui;
  heading('Visão geral');
  const header=main.querySelector('.page-header');
  header.classList.add('daily-heading');
  button('+ Novo contacto',header,newLead,true);
  const root=element('div',null,main);
  root.className='day-board';
  skeleton(root);
  const today=todayInLisbon();
  const [day,summary,models,inventory]=await Promise.allSettled([
    contactDay(db),
    canManage()?query(db.rpc('cms_admin_overview',{p_from:today.slice(0,7)+'01',p_until:today})):null,
    query(db.from('cms_products').select('id,name').limit(500)),
    canManage()?stockCards(db):null
  ]);
  if(!root.isConnected)return;
  root.replaceChildren();
  const data=day.value;
  const stats=summary.value;
  const products=new Map(models.value?.map(p=>[p.id,p.name]));
  const pipeline=data?.pipeline || stats?.pipeline;
  const agenda=data?.agenda || [];
  const tasks=data?.tasks || stats?.tasks || [];
  const openAgenda=()=>root.querySelector('.day-agenda').scrollIntoView({block:'center'});
  metricRow(root,[
    ['users','Contactos ativos',data?.active??stats?.activeLeads,()=>go('Contactos comerciais')],
    canManage()?['receipt','Unidades vendidas este mês',stats?.units,()=>go('Vendas')]:['bell','Seguimentos até hoje',data?.due,openDue],
    ['calendar','Test drives agendados',data?.testDrives,openAgenda],
    canManage()?['box','Stock disponível',stats?.stock,()=>go('Stock')]:['phone','Por contactar',pipeline && (pipeline.new??0),()=>openStage('new')]
  ],button);
  if(!data || data.legacy || (canManage()&&!stats)){
    const message=element('p',data?.legacy?'Modo de compatibilidade. Agenda e carteira limitadas aos registos disponíveis.':'Alguns indicadores estão indisponíveis.',root);
    message.setAttribute('role','status');
    button('Voltar a carregar',message,()=>renderDay(ui));
  }
  const split=element('div',null,root);split.className='day-split';
  const pipelineBox=section(split,'Carteira comercial');
  const lanes=element('div',null,pipelineBox);lanes.className='day-lanes';
  for(const [label,keys] of [['Novo contacto',['new','contacted']],['Interessado',['qualified','test_drive','proposal','negotiation']],
    ['Financiamento',['finance']],['Venda concluída',['won']]]){
    const lane=element('section',null,lanes);
    const title=element('h3',label,lane);
    element('span',pipeline?keys.reduce((total,k)=>total+Number(pipeline[k]||0),0):'—',title);
    const records=(data?.cards||[]).filter(item=>keys.includes(item.status)).slice(0,3);
    for(const item of records){
      const card=button(null,lane,()=>openLead(item.id));
      element('strong',item.name||item.phone||'Contacto',card);
      element('small',products.get(item.product_id)||item.location_zone||item.phone||'Ficha de contacto',card);
      badge(card,stage[item.status],item.status);
    }
    if(!records.length)element('p',data?'Sem fichas em destaque':'Indisponível',lane);
  }
  const stages=element('details',null,pipelineBox);
  element('summary','Ver todos os estados',stages);
  const list=element('div',null,stages);list.className='actions';
  for(const [key,name] of Object.entries(stage))button(name+(pipeline?' · '+(pipeline[key]||0):''),list,()=>openStage(key));
  const follow=section(split,'Tarefas de hoje');
  for(const task of tasks){
    const action=button(null,follow,()=>openLead(task.id));action.className='day-task';
    element('strong',task.name,action);
    element('small',task.follow_up<today?'Em atraso · '+formatDay(task.follow_up):'Contactar hoje',action);
  }
  if(!tasks.length)element('p',data?'Sem contactos pendentes até hoje.':'Seguimentos indisponíveis.',follow);
  button('Ver seguimentos',follow,openDue).classList.add('quiet');
  const lower=element('div',null,root);lower.className='day-split';
  if(canManage()){
    const stock=section(lower,'Stock disponível');
    const shelves=element('div',null,stock);shelves.className='day-stock';
    for(const product of inventory.value||[]){
      const card=button(null,shelves,()=>openStock(product.id));
      productPhoto(element('img',null,card),db,product,{canSign:true});
      element('strong',product.name,card);
      badge(card,product.free+' em stock','won');
    }
    if(!inventory.value?.length)element('p',inventory.value?'Sem unidades disponíveis.':'Resumo indisponível.',stock);
    button('Ver inventário',stock,()=>go('Stock')).className='quiet';
    if(ui.canProcure())button('Encomendas pendentes · '+(stats?.pendingOrders??'—'),stock,
      ()=>ui.openPendingOrders(stats?.pendingOrderRows));
  }
  const agendaBox=section(lower,'Visitas e test drives');agendaBox.classList.add('day-agenda');
  if(!agenda.length)element('p',data?'Sem marcações futuras.':'Agenda indisponível.',agendaBox);
  for(const item of agenda){
    const action=button(null,agendaBox,()=>openLead(item.id));action.className='day-task';
    element('strong',item.name+' · '+(item.kind==='visit'?'Visita':'Test drive'),action);
    element('small',[formatDay(item.day),item.slot,item.place].filter(Boolean).join(' · '),action);
  }
  if(agenda.length===30)element('small','Próximas 30 marcações',agendaBox);
  if(canManage())button('Abrir indicadores e filtros',root,ui.openReports);
  ui.renderCampaignDocuments();
}

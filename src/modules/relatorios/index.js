import {downloadFile,formatDay,loadLibrary,viewSwitcher} from '../../../cms/admin.ui.mjs';
import {channelLabel,fundingStages,includesGoal,monthlyGoal,salesIntervals,share} from './data.js';
import {buildReportWorkbook} from './workbook.js';
import {count,money,ratio,metrics,section} from './summary.js';

export function reportActions({main,element,button},getReport,selectedFilters){
  const header=main.querySelector('.page-header');
  const menu=element('details',null,header);
  menu.className='report-export';
  element('summary','Exportar relatório',menu);
  const links=element('div',null,menu);
  async function current(){
    const report=getReport();
    if(!report)throw Error('Aguarde pelo carregamento do relatório.');
    await report.goalReady;
    if(!menu.isConnected || getReport()!==report)return;
    const selection=selectedFilters();
    if(Object.keys(selection).some(key=>selection[key]!==report.selection[key])){
      menu.open=false;
      throw Error('Aplique os filtros antes de exportar o relatório.');
    }
    return report;
  }
  button('Exportar Excel',links,async()=>{
    const report=await current();
    if(!report)return;
    const Excel=await loadLibrary('procurement-excel.js','ExcelJS');
    const book=buildReportWorkbook(Excel,report);
    const bytes=await book.xlsx.writeBuffer();
    if(!menu.isConnected || getReport()!==report)return;
    downloadFile(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),
      'Luzion_Relatorio_'+report.selection.until+'.xlsx');
    menu.open=false;
  });
  button('Imprimir ou guardar PDF',links,async()=>{
    if(!await current())return;
    menu.open=false;
    window.print();
  });
}

function evolution(ui,parent,{data,selection}){
  const {element,makeTable,row}=ui;
  const chart=section(parent,'Evolução das vendas','report-evolution');
  if(!data.daily.length){
    element('p','Sem vendas registadas neste período.',chart);
    return;
  }
  const bins=salesIntervals(data.daily,selection.from,selection.until);
  const date=d=>d.slice(8,10)+'/'+d.slice(5,7);
  const label=bin=>formatDay(bin.from)+(bin.until===bin.from?'':' – '+formatDay(bin.until));
  const controls=element('div',null,chart);
  const caption=element('p',null,chart);
  caption.className='report-axis-title';
  const plot=element('div',null,chart);
  plot.className='report-plot';
  plot.setAttribute('aria-hidden','true');
  const details=element('details',null,chart);
  element('summary','Ver valores do gráfico',details);
  const table=makeTable(['Período','Unidades','Receita sem IVA'],details);
  for(const bin of bins)row(table,[label(bin),count(bin.units),money(bin.revenue)]);
  function paint(metric) {
    plot.replaceChildren();
    caption.textContent=metric==='units'?'Unidades vendidas':'Receita sem IVA (€)';
    const maximum=Math.max(1,...bins.map(bin=>bin[metric]));
    for(const bin of bins) {
      const col=element('div',null,plot);
      const value=bin[metric];
      const text=metric==='units'?count(value):money(value);
      col.title=label(bin)+' · '+text;
      element('strong',metric==='units'?text:new Intl.NumberFormat('pt-PT',{notation:'compact'}).format(value),col);
      col.style.setProperty('--bar-height',100*value/maximum+'%');
      element('span',null,col);
      element('small',date(bin.from),col);
    }
  }
  viewSwitcher(controls,'Indicador do gráfico',{units:'Unidades',revenue:'Receita sem IVA'},'units',paint);
  paint('units');
}

async function editGoal(ui,parent,report){
  const {element,field,submitButton}=ui;
  const block=section(parent,'Meta mensal','report-goal');
  const feedback=element('p','A carregar a meta…',block);
  feedback.setAttribute('role','status');
  const {selection,data}=report;
  const month=selection.until.slice(0,7);
  let goal;
  try {goal=await monthlyGoal(ui,selection.until);}
  catch {feedback.textContent='Não foi possível consultar a meta mensal.';return;}
  if(!block.isConnected)return;
  report.goal=goal.units;
  const progress=element('progress',null,block);
  progress.setAttribute('aria-label','Progresso da meta mensal');
  const details=element('details',null,block);
  const heading=element('summary',null,details);
  const form=element('form',null,details);
  const input=field(form,'Unidades para '+month,goal.units || '','number');
  Object.assign(input,{min:1,max:100000,step:1,required:true});
  const note=element('small',null,details);
  function draw(){
    const target=report.goal;
    heading.textContent=target?'Editar meta':'Definir meta';
    progress.hidden=!target || !includesGoal(selection);
    if(!target)feedback.textContent='Ainda não há uma meta para '+month+'.';
    else if(progress.hidden)feedback.textContent='Meta de '+count(target)+' unidades em '+month+'. Selecione o mês desde o dia 1, sem outros filtros, para ver o progresso.';
    else {
      progress.max=target;
      progress.value=Math.min(data.units,target);
      feedback.textContent=count(data.units)+' de '+count(target)+' unidades até '+formatDay(selection.until)+' · '+ratio(share(data.units,target));
    }
  }
  draw();
  note.textContent=goal.local?'Guardada apenas neste navegador.':goal.units && !goal.migrated
    ? 'Meta deste navegador. Guarde para sincronizar.':'Meta pessoal sincronizada com a conta.';
  submitButton(form,'Guardar meta',async()=>{
    const units=input.valueAsNumber;
    await goal.save(units);
    report.goal=units;
    draw();
    note.textContent=goal.local?'Meta guardada neste navegador.':'Meta guardada na conta.';
    details.open=false;
    feedback.textContent='Meta guardada. '+feedback.textContent;
  });
}

function breakdown(ui,parent,title,entries,print=count){
  const {element}=ui;
  const panel=section(parent,title);
  if(!entries.length){element('p','Sem registos no período.',panel);return panel;}
  const bars=element('dl',null,panel);
  bars.className='report-bars';
  const max=Math.max(1,...entries.map(([,value])=>value));
  for(const [label,value] of entries) {
    element('dt',label,bars);
    const item=element('dd',null,bars);
    const level=element('progress',null,item);
    level.setAttribute('aria-hidden','true');
    level.max=max;
    level.value=value;
    element('strong',print(value),item);
  }
  return panel;
}

function performance(ui,parent,title,label,items,detailed=true) {
  const {element,makeTable,row}=ui;
  const card=section(parent,title,'report-performance');
  if(!items.length){element('p','Sem vendas neste período.',card);return;}
  const columns=[label,'Unidades'];
  if(detailed)columns.push('Receita sem IVA','Lucro bruto','Margem');
  const table=makeTable(columns,card);
  for(const item of items) {
    const values=[item.label,count(item.units)];
    if(detailed)values.push(money(item.revenue),money(item.profit),ratio(share(item.profit,item.revenue)));
    row(table,values);
  }
}

export function renderReport(ui,output,report,alerts,names) {
  const {data,selection,applied}=report;
  const {element,button,go,canManage,canProcure,canViewLeads}=ui;
  output.className='sales-report';
  const filters=applied.slice(2).map(([label,value])=>label+' · '+value);
  element('p',[formatDay(selection.from)+' – '+formatDay(selection.until),...filters].join('  /  '),output).className='report-caption';
  metrics(output,[
    ['receipt','Receita sem IVA',money(data.net),'Com IVA '+money(data.gross)],
    ['chart','Lucro bruto',money(data.profit),'Margem '+ratio(share(data.profit,data.net))],
    ['box','Unidades vendidas',count(data.units)],
    ['users','Conversão',ratio(share(data.converted,data.newLeads)),count(data.converted)+' de '+count(data.newLeads)+' contactos']
  ]);
  if(!data.byProduct)element('p','Vista básica. A análise por canal, por comercial e de financiamento requer a atualização da base de dados.',output);
  const summary=element('div',null,output);
  summary.className='report-summary';
  evolution(ui,summary,report);
  const side=element('div',null,summary);
  side.className='report-side';
  report.goalReady=editGoal(ui,side,report);
  if(data.byChannel)breakdown(ui,side,'Unidades por canal',data.byChannel.map(item=>[channelLabel(item.label),item.units]));
  const grid=element('div',null,output);grid.className='report-detail';
  performance(ui,grid,'Desempenho por produto','Modelo',data.byProduct || data.models,!!data.byProduct);
  const operations=section(grid,'Estado das operações');
  element('p',canManage()?'Contactos, stock e encomendas refletem o estado atual. As vendas por liquidar referem-se ao período selecionado.':'Os contactos ativos refletem o estado atual. As vendas por liquidar referem-se ao período selecionado.',operations);
  const values=element('dl',null,operations);values.className='report-values';
  function line(label,value,action){
    const term=element('dt',null,values);
    if(action)button(label,term,action).className='quiet';
    else term.textContent=label;
    element('dd',value,values);
  }
  if(selection.channel!=='__direct__')line('Contactos ativos',count(data.activeLeads));
  if(canManage()){
    line('Stock disponível',count(data.stock),()=>go('Inventário'));
    line('Encomendas pendentes',count(data.pendingOrders),canProcure?.()?()=>ui.openPendingOrders(data.pendingOrderRows):null);
    if(alerts.error)line('Alertas de stock','Indisponíveis');
    else if(alerts.data>0)line('Stock baixo',count(alerts.data),ui.openLowStock);
    line('Vendas de parceiros',count(data.affiliateSales));
    line('Comissões em aberto',money(data.commissions));
  }
  line('Vendas por liquidar',count(data.pendingSales));
  button('Ver indicadores',operations,()=>go('Indicadores')).className='quiet';
  if(data.byEmployee)performance(ui,grid,'Desempenho por comercial','Comercial',data.byEmployee);
  if(data.financing)breakdown(ui,grid,'Financiamento das vendas',Object.entries(fundingStages).map(([stage,label])=>[label,data.financing[stage] || 0]));
  const pipeline=breakdown(ui,grid,'Carteira comercial',Object.entries(ui.stage).map(([key,label])=>[label,data.pipeline[key] || 0]));
  if(canViewLeads?.()){
    button('Abrir contactos',pipeline,()=>go('Contactos comerciais'));
    const stage=ui.field(pipeline,'Ver contactos por estado','','text',{'':'Selecione',...ui.stage});
    stage.onchange=()=>{if(stage.value)ui.openStage(stage.value);};
  }
  breakdown(ui,grid,'Origem dos contactos',data.sources.map(item=>[channelLabel(item.label),item.value]));
  function list(title,items,label,open){
    const card=section(grid,title);
    if(!items.length){element('p','Sem registos para apresentar.',card);return card;}
    const entries=element('ul',null,card);
    entries.className='dashboard-list';
    for(const item of items){
      const entry=element('li',null,entries);
      element('span',label(item),entry);
      if(open)button('Abrir',entry,()=>open(item)).setAttribute('aria-label','Abrir '+label(item));
    }
    return card;
  }
  list('Vendas recentes',data.activity,x=>[x.name,formatDay(x.sold_on),count(x.quantity)+' un.'].join(' · '));
  if(canManage()){
    const tasks=list('Seguimentos até hoje',data.tasks,x=>x.name+' · '+formatDay(x.follow_up),x=>ui.openLead(x.id));
    if(data.tasks.length)button('Ver todos os seguimentos',tasks,ui.openDue);
    list('Entregas previstas',data.deliveries,x=>[x.number,x.supplier,names[x.status],formatDay(x.expected_date)].filter(Boolean).join(' · '),
      canProcure?.()?x=>ui.openOrder(x.id):null);
    breakdown(ui,grid,'Unidades por parceiro',data.affiliates.map(item=>[item.label,item.units]));
  }
}

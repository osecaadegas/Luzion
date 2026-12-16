import { analyticsPeriod } from './admin.analytics.mjs';
import { formatDay,readPreference,writePreference } from './admin.ui.mjs';

const eur=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
const integer=new Intl.NumberFormat('pt-PT',{maximumFractionDigits:0});
const percent=new Intl.NumberFormat('pt-PT',{style:'percent',maximumFractionDigits:1});
const money=value=>value==null?'Indisponível':eur.format(value);
const count=value=>value==null?'Indisponível':integer.format(value);
const names={
  draft:'Rascunho',processing:'Em processamento',pending_approval:'A aguardar aprovação',ready:'Pronta a enviar',sent:'Enviada',
  quotation:'A aguardar cotação',confirmed:'Confirmada',deposit:'Sinal pago',production:'Em produção',
  ready_shipping:'Pronta para expedir',shipped:'Em trânsito',customs:'Na alfândega',
  website:'Website',manual:'Registo manual',whatsapp:'WhatsApp',paid:'Publicidade paga',social:'Redes sociais',
  partner:'Parceiro ou influenciador',email:'Email',organic:'Pesquisa orgânica',other:'Outro',
  __direct__:'Venda sem contacto ou campanha'
};

function groupDays(values,from,until) {
  const day=86400000;
  const start=Date.parse(from),end=Date.parse(until);
  const span=(end-start)/day+1;
  const size=span>100?14:span>35?7:1;
  const key=value=>new Date(value).toISOString().slice(0,10);
  const days=Array.from({length:Math.ceil(span/size)},(_,index)=>({
    from:key(start+index*size*day),until:key(Math.min(end,start+((index+1)*size-1)*day)),revenue:0,units:0
  }));
  for(const item of values) {
    const index=Math.floor((Date.parse(item.day)-start)/day/size);
    const group=days[index];
    if(!group)continue;
    group.revenue+=Number(item.revenue);
    group.units+=Number(item.units);
  }
  return days;
}

function performance(parent,items,from,until,ui) {
  const {element,field,makeTable,row}=ui;
  const bins=groupDays(items,from,until);
  if(!items.length) {element('p','Sem vendas registadas neste período.',parent).className='dashboard-empty';return;}
  const type=field(parent,'Indicador','revenue','text',{revenue:'Receita sem IVA',units:'Unidades vendidas'});
  const graph=element('figure',null,parent);graph.className='chart-figure';
  const details=element('details',null,parent);
  element('summary','Ver valores do gráfico',details);
  const table=makeTable(['Período','Receita sem IVA','Unidades'],details);
  const label=item=>formatDay(item.from)+(item.until===item.from?'':' – '+formatDay(item.until));
  for(const bin of bins) row(table,[label(bin),money(bin.revenue),count(bin.units)]);
  function paint() {
    graph.replaceChildren();
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 640 178');svg.setAttribute('aria-hidden','true');
    graph.append(svg);
    const values=bins.map(item=>item[type.value]);
    const maximum=Math.max(...values,1);
    const node=(name,attrs)=>{
      const item=document.createElementNS(svg.namespaceURI,name);
      for(const [key,value] of Object.entries(attrs))item.setAttribute(key,value);
      svg.append(item);return item;
    };
    for(const y of [10,62,114,166])node('line',{x1:0,x2:640,y1:y,y2:y,stroke:'var(--line)'});
    const step=640/bins.length;
    values.forEach((value,i)=>{
      const height=Math.max(1,value/maximum*156);
      const width=Math.min(step*.72,70);
      const bar=node('rect',{x:i*step+(step-width)/2,y:166-height,width,height,rx:Math.min(3,width/4),fill:'currentColor'});
      const title=document.createElementNS(svg.namespaceURI,'title');
      title.textContent=label(bins[i])+' · '+(type.value==='revenue'?money(value):count(value));bar.append(title);
    });
    const caption=element('figcaption',null,graph);caption.className='chart-axis';
    element('span',formatDay(from),caption);element('span',formatDay(until),caption);
  }
  type.onchange=paint;paint();
}

export async function renderBusinessDashboard(ui) {
  const {db,query,main,heading,field,element,panel,submitButton,button,makeTable,row,skeleton,canManage,
    canProcure=canManage,stage,go,openLead,openOrder,openDue,openLowStock,newProduct,newOrder,newLead,newPartnerLink,
    canCreatePartnerLink=()=>false,compact=false,openReports,renderCampaignDocuments}=ui;
  heading(compact?'Visão geral':'Desempenho geral',compact?'O essencial do negócio e os próximos passos.':'Vendas, carteira comercial e operações de hoje.');
  if(compact)main.querySelector('.page-header').hidden=true;
  if(compact)renderCampaignDocuments();
  const dates=analyticsPeriod(30);
  const saved=readPreference('dashboard') || {};
  const filters=panel('Filtrar atividade');filters.className='dashboard-filters';filters.oninput=null;
  const grid=element('div',null,filters);grid.className='list-controls';
  const from=field(grid,'De',saved.from || dates.start,'date');from.required=true;from.max=dates.end;
  const until=field(grid,'Até',saved.until || dates.end,'date');until.required=true;until.max=dates.end;
  const select=(name,columns)=>query(db.from(name).select(columns).order('name').limit(500));
  const options=(results,label)=>({'':label,...Object.fromEntries((results.status==='fulfilled'?results.value:[]).map(item=>[item.id,item.name]))});
  const available=await Promise.allSettled([
    select('cms_categories','id,name'),query(db.rpc('cms_admin_channels')),
    canManage()?query(db.from('cms_partners').select('id,name').eq('kind','supplier').order('name').limit(500)):[],
    canManage()?select('cms_affiliates','id,name'):[]
  ]);
  if(!filters.isConnected)return;
  const category=field(grid,'Categoria',saved.category || '','text',options(available[0],'Todas'));
  if(category.selectedIndex<0)category.value='';
  const channel=field(grid,'Canal',saved.channel || '','text',{'':'Todos',__direct__:names.__direct__,
    ...Object.fromEntries((available[1].status==='fulfilled'?available[1].value:[]).map(value=>[value,names[value] || value]))});
  if(channel.selectedIndex<0)channel.value='';
  const supplier=canManage()?field(grid,'Fornecedor',saved.supplier || '','text',options(available[2],'Todos')):null;
  const affiliate=canManage()?field(grid,'Afiliado',saved.affiliate || '','text',options(available[3],'Todos')):null;
  for(const input of [supplier,affiliate])if(input && input.selectedIndex<0)input.value='';
  const controls=element('div',null,filters);controls.className='actions';
  if(available.some(result=>result.status==='rejected'))element('p','Alguns filtros estão indisponíveis.',filters).className='section-note';
  const note=element('p','Os valores de stock, contactos ativos e encomendas pendentes refletem o estado atual. O fornecedor é apurado pelos modelos ligados ao catálogo.',main);
  note.className='section-note';
  filters.hidden=compact;note.hidden=compact;
  const output=element('div',null,main);
  let request=0;
  const section=(parent,title)=>{
    const card=element('section',null,parent);card.className='panel';element('h2',title,card);return card;
  };
  function list(parent,items,{primary,secondary,action,value,empty='Sem registos para apresentar.'}) {
    if(!items.length){element('p',empty,parent).className='dashboard-empty';return;}
    const entries=element('ul',null,parent);entries.className='dashboard-list';
    for(const entry of items) {
      const row=element('li',null,entries);
      const text=element('div',null,row);
      element('strong',primary(entry),text);
      if(secondary)element('small',secondary(entry),text);
      if(action) button('Abrir',row,()=>action(entry)).setAttribute('aria-label','Abrir '+primary(entry));
      else if(value)element('span',value(entry),row);
    }
  }
  async function load() {
    const version=++request;
    const selection=compact?{from:dates.start,until:dates.end,category:'',channel:'',supplier:'',affiliate:''}:
      {from:from.value,until:until.value,category:category.value,channel:channel.value,
        supplier:supplier?.value || '',affiliate:affiliate?.value || ''};
    if(!selection.from || !selection.until || selection.until<selection.from || selection.until>dates.end ||
      (Date.parse(selection.until)-Date.parse(selection.from))/86400000>365) {
      output.replaceChildren();element('p','Selecione um período válido de até 366 dias.',output).setAttribute('role','alert');return;
    }
    if(!compact)writePreference('dashboard',selection);
    output.replaceChildren();output.setAttribute('aria-busy','true');skeleton(output);
    try {
      const [data,alerts]=await Promise.all([
        query(db.rpc('cms_admin_overview',{p_from:selection.from,p_until:selection.until,p_category:selection.category || null,
          p_supplier:selection.supplier || null,p_channel:selection.channel || null,p_affiliate:selection.affiliate || null})),
        canManage()?db.rpc('cms_low_stock_count'):{data:null}
      ]);
      if(version!==request || !output.isConnected)return;
      output.replaceChildren();
      if(compact) {
        const hero=element('section',null,output);hero.className='dashboard-hero';
        const copy=element('div',null,hero);copy.className='dashboard-hero-copy';
        element('span','LUZION · VISÃO GERAL',copy).className='dashboard-hero-eyebrow';
        const title=element('h1',null,copy);
        title.append(document.createTextNode('Do primeiro contacto '));
        element('span','à venda.',title);
        element('p','Acompanhe o negócio e avance para as tarefas mais importantes.',copy);
        const actions=element('div',null,copy);actions.className='dashboard-hero-actions';
        if(canManage()) {
          button('Novo produto',actions,newProduct,true);
          if(newOrder)button('Nova encomenda',actions,newOrder);
        }
        if(newLead)button('Novo contacto',actions,newLead,!canManage());
        if(canCreatePartnerLink())button('Criar link de parceiro',actions,newPartnerLink);
        if(!canManage() && !newLead)button('Ver relatórios',actions,openReports,true);
        const highlights=element('div',null,hero);highlights.className='dashboard-hero-highlights';
        for(const [label,value] of [
          ['Novos contactos',count(data.newLeads)],
          ['Unidades vendidas',count(data.units)],
          ['Conversão',data.newLeads?percent.format(data.converted/data.newLeads):'—']
        ]) {
          const item=element('div',null,highlights);
          element('strong',value,item);
          element('span',label,item);
        }
      }
      const metrics=element('div',null,output);metrics.className='dashboard-metrics';
      const card=(label,value,context,action)=>{
        const metric=element('article',null,metrics);
        if(action)button(label,metric,action).className='quiet';
        else metric.append(document.createTextNode(label));
        element('strong',value,metric);
        if(context)element('small',context,metric);
      };
      card('Receita total',money(data.gross),'Com IVA');
      card('Unidades vendidas',count(data.units));
      card('Contactos ativos',selection.channel==='__direct__'?'Indisponível':count(data.activeLeads),'Estado atual');
      if(compact) {
        if(canProcure())card('Encomendas pendentes',count(data.pendingOrders),'Inclui encomendas em processamento e em trânsito',
          Array.isArray(data.pendingOrderRows)?()=>ui.openPendingOrders(data.pendingOrderRows):null);
        const workspace=element('div',null,output);workspace.className='dashboard-home-grid';
        const followups=section(workspace,canManage()?'Seguimentos para hoje':'Vendas recentes');
        followups.classList.add('dashboard-home-primary');
        if(canManage()) {
          button('Abrir contactos',followups,()=>go('Contactos comerciais')).className='quiet dashboard-panel-link';
          list(followups,data.tasks,{primary:item=>item.name,secondary:item=>'Seguimento · '+formatDay(item.follow_up),
            action:item=>openLead(item.id),empty:'Sem seguimentos em atraso ou previstos para hoje.'});
        } else list(followups,data.activity,{primary:item=>item.name,secondary:item=>formatDay(item.sold_on),
          value:item=>count(item.quantity)+' un.',empty:'Sem vendas recentes neste período.'});
        if(canManage()) {
          if(canProcure()) {
            const deliveries=section(workspace,'Encomendas a receber');deliveries.classList.add('dashboard-home-orders');
            button('Ver encomendas',deliveries,()=>go('Encomendas')).className='quiet dashboard-panel-link';
            list(deliveries,data.deliveries,{primary:item=>item.number,
              secondary:item=>[item.supplier,formatDay(item.expected_date)].filter(Boolean).join(' · '),
              action:item=>openOrder(item.id),empty:'Sem entregas previstas neste período.'});
          }
          const stock=section(workspace,'Stock a verificar');stock.classList.add('dashboard-home-stock');
          if(alerts.error)element('p','Não foi possível consultar os alertas de stock.',stock).setAttribute('role','alert');
          else element('p',alerts.data?count(alerts.data)+' produto(s) com stock baixo.':'Sem alertas de stock.',stock);
          button('Ver stock baixo',stock,openLowStock).className='quiet';
        }
        const pipeline=section(workspace,'Carteira comercial');pipeline.classList.add('dashboard-home-pipeline');
        const activeStages=Object.entries(stage).filter(([key])=>key!=='lost' && key!=='won' && Number(data.pipeline[key])>0);
        const maximum=Math.max(1,...activeStages.map(([key])=>Number(data.pipeline[key])));
        if(!activeStages.length)element('p','Sem oportunidades ativas.',pipeline).className='dashboard-empty';
        else {
          const stages=element('ul',null,pipeline);stages.className='dashboard-stage-list';
          for(const [key,label] of activeStages.slice(0,6)) {
            const item=element('li',null,stages);
            element('span',label,item);
            element('strong',count(data.pipeline[key]),item);
            const track=element('div',null,item);track.className='dashboard-stage-track';
            const fill=element('span',null,track);fill.style.width=Math.max(8,Number(data.pipeline[key])/maximum*100)+'%';
          }
        }
        if(canManage())button('Ver contactos',pipeline,()=>go('Contactos comerciais')).className='quiet dashboard-panel-link';
        const trend=section(workspace,'Evolução de vendas');trend.classList.add('dashboard-home-trend');
        element('p','Últimos 30 dias',trend).className='section-note';
        performance(trend,data.daily,selection.from,selection.until,ui);
        const products=section(workspace,'Produtos mais vendidos');products.classList.add('dashboard-home-products');
        list(products,data.models.slice(0,5),{primary:item=>item.label,value:item=>count(item.units)+' un.',
          empty:'Sem vendas de produtos neste período.'});
        if(canManage())button('Abrir catálogo',products,()=>go('Produtos')).className='quiet dashboard-panel-link';
        return;
      }
      card('Receita sem IVA',money(data.net));
      card('Lucro bruto',money(data.profit));
      card('Vendas por liquidar',count(data.pendingSales));
      card('Conversão de contactos',data.newLeads?percent.format(data.converted/data.newLeads):'Indisponível','Contactos e vendas no período');
      if(canManage()) {
        card('Stock disponível',count(data.stock),'Unidades com stock registado');
        card('Encomendas pendentes',count(data.pendingOrders),'Inclui encomendas em processamento e em trânsito',
          Array.isArray(data.pendingOrderRows)?()=>ui.openPendingOrders(data.pendingOrderRows):null);
        card('Vendas de afiliados',count(data.affiliateSales),'Vendas concluídas');
        card('Comissões em aberto',money(data.commissions),'Das vendas no período');
      }
      const boards=element('div',null,output);boards.className='dashboard-layout';
      const chart=section(boards,'Desempenho de vendas');chart.classList.add('dashboard-chart');
      performance(chart,data.daily,selection.from,selection.until,ui);
      const pipeline=section(boards,'Carteira comercial');
      list(pipeline,Object.entries(stage).filter(([key])=>key!=='lost').map(([key,label])=>({label,value:data.pipeline[key] || 0})),{
        primary:item=>item.label,value:item=>count(item.value)});
      list(section(boards,'Vendas por modelo'),data.models,{primary:item=>item.label,value:item=>count(item.units)});
      list(section(boards,'Origem dos contactos'),data.sources,{primary:item=>names[item.label] || item.label || 'Origem indisponível',value:item=>count(item.value)});
      list(section(boards,'Vendas recentes'),data.activity,{primary:item=>item.name,secondary:item=>formatDay(item.sold_on),value:item=>count(item.quantity)});
      if(canManage()) {
        const operations=section(boards,'A acompanhar');
        if(alerts.data>0)button(alerts.data+' alertas de stock · Ver inventário',operations,()=>go('Inventário'));
        if(alerts.error)element('p','Alertas de stock indisponíveis.',operations);
        if(data.tasks.length)button('Ver contactos com seguimento',operations,openDue);
        list(operations,data.tasks,{primary:item=>item.name,secondary:item=>'Seguimento · '+formatDay(item.follow_up),
          action:item=>openLead(item.id),empty:'Sem seguimentos em atraso ou previstos para hoje.'});
        if(canProcure())list(section(boards,'Entregas previstas'),data.deliveries,{primary:item=>item.number,
          secondary:item=>[item.supplier,names[item.status],formatDay(item.expected_date)].filter(Boolean).join(' · '),
          action:item=>openOrder(item.id),empty:'Sem entregas com data prevista.'});
        list(section(boards,'Afiliados'),data.affiliates,{primary:item=>item.label,value:item=>count(item.units)+' un.'});
      }
    } catch {
      if(version!==request || !output.isConnected)return;
      output.replaceChildren();
      if(compact)main.querySelector('.page-header').hidden=false;
      element('p','Não foi possível carregar o relatório. Confirme se a atualização da base de dados foi aplicada.',output).setAttribute('role','alert');
      button('Tentar novamente',output,load);
    } finally {if(version===request)output.removeAttribute('aria-busy');}
  }
  submitButton(filters,'Aplicar filtros',load,controls);
  button('Últimos 30 dias',controls,()=>{
    from.value=dates.start;until.value=dates.end;
    for(const input of [category,channel,supplier,affiliate])if(input)input.value='';
    return load();
  });
  await load();
}

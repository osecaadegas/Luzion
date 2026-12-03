import { analyticsPeriod, summariseEnquiries } from './admin.analytics.mjs';
import { createCommerce } from './admin.commerce.mjs';
import { createReferralAdmin, uploadCommercialPdf } from './admin.referrals.mjs';
import { createProcurement } from './admin.procurement.mjs';
import { catalogueCard } from '/assets/site/product-card.mjs';
import { studioCover } from '/assets/site/product-studio.mjs';
import { vendorFields, vendorConfig } from '/assets/site/vendor-config.mjs';

const main = document.querySelector('#main');
const nav = document.querySelector('#navigation');
const sidebar = document.querySelector('#sidebar');
const navToggle = document.querySelector('#navigation-toggle');
const accountRole = document.querySelector('#account-role');
const account = document.querySelector('#account');
const sidebarToggle = document.querySelector('#sidebar-toggle');
const themeToggle = document.querySelector('#theme-toggle');
const globalSearch = document.querySelector('#global-search');
const notifications = document.querySelector('#notifications');
const dialog = document.querySelector('#admin-dialog');
const dialogContent = document.querySelector('#admin-dialog-content');
const logout = document.querySelector('#logout');
const feedback = document.querySelector('#feedback');
const response = await fetch('/admin/config.json');
const { url, key, publicOrigin } = await response.json();
const db = window.supabase.createClient(url,key,{auth:{flowType:'pkce'}});
const loginUrl = location.origin + '/admin/login/';
let member, dirty = false, recovering = false, sessionVersion = 0;
let activeArea = null, openingArea = false;
const productFilters = { search: '', category: '', status: '', stock: '', sort: 'name', page: 0 };
const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-PT');
const euro = new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
const stage = {new:'Novo contacto',contacted:'Contactado',qualified:'Interessado',test_drive:'Test drive agendado',proposal:'Proposta enviada',finance:'Financiamento em análise',negotiation:'Negociação',won:'Venda concluída',lost:'Perdido'};
const status = {draft:'Rascunho',published:'Publicado',archived:'Arquivado'};
const priceModes = {request:'Sob consulta',fixed:'Preço fixo',from:'Desde',promotion:'Promoção',unavailable:'Indisponível'};
const roles = {super:'Super administrador',admin:'Administrador',manager:'Gestor',commercial:'Colaborador comercial',editor:'Editor de conteúdo',analyst:'Analista',
  affiliate_manager:'Gestor de parceiros',finance_manager:'Gestor financeiro'};
const canManage = () => ['super','admin','manager'].includes(member?.role);
const canViewReports = () => canManage() || member?.role==='analyst';
const canViewLeads = () => canManage() || member?.role==='commercial';
const canEditContent = () => canManage() || member?.role==='editor';
const areas=new Map();

function element(tag,text,parent) {
  const node=document.createElement(tag);
  if (text != null) node.textContent=text;
  parent?.append(node);
  return node;
}
function button(text,parent,action,primary=false) {
  const node=element('button',text,parent);
  node.type='button';
  if(primary) node.className='primary';
  node.onclick=async () => {
    node.disabled=true;
    try { await action(); }
    catch(error) { announce(error.message || 'Não foi possível concluir a operação.', 'error'); }
    finally { node.disabled=false; }
  };
  return node;
}
function field(parent,label,value='',type='text',options) {
  const wrapper=element('label',label,parent);
  const input=element(options?'select':type==='textarea'?'textarea':'input',null,wrapper);
  if(options) for(const [key,name] of Object.entries(options)) {
    const option=element('option',name,input);
    option.value=key;
  }
  else if(type!=='textarea') input.type=type;
  if(type==='checkbox') { input.checked=Boolean(value); wrapper.prepend(input); }
  else input.value=value ?? '';
  return input;
}
function panel(title,parent=main) {
  const form=element('form',null,parent);
  form.onsubmit=event=>event.preventDefault();
  form.oninput=()=>markDirty();
  element('h2',title,form);
  return form;
}
function requireClean() { return !dirty || confirm('Descartar as alterações por guardar?'); }
window.addEventListener('beforeunload',event=>{if(dirty) event.preventDefault();});
async function query(operation) {
  const {data,error}=await operation;
  if(error) throw new Error(error.message);
  return data;
}
const list = (table,sort='id') => query(db.from(table).select().order(sort).limit(500));
const save = (table,data,conflict) => query(db.from(table).upsert(data,conflict?{onConflict:conflict}:{}).select().single());
const areaDescriptions = {
  'Visão geral':'Consulta o estado do catálogo e acede às tarefas mais frequentes.',
  'Analytics comercial':'Acompanha os pedidos recebidos no painel por período, estado e produto.',
  'Tráfego do site':'Acompanha a evolução das visitas, a origem do tráfego e os dispositivos utilizados.',
  'Produtos':'Pesquisa fichas, atualiza preços e controla o que aparece no catálogo.',
  'Inventário':'Acompanha as unidades em stock, os alertas e as reservas.',
  'Vendas':'Regista transações e acompanha o pagamento.',
  'Campanhas':'Atribui pedidos e vendas às campanhas da Luzion.',
  'Integrações':'Consulta a configuração e verifica as ligações externas disponíveis.',
  'Categorias':'Organiza os produtos em categorias e subcategorias.',
  'Especificações':'Define os campos técnicos disponíveis nas fichas de cada categoria.',
  'Multimédia':'Carrega fotografias e consulta os ficheiros originais.',
  'Páginas':'Edita o conteúdo e os títulos que aparecem no site.',
  'Contactos comerciais':'Consulta e acompanha os pedidos que entraram pelo catálogo.',
  'Financiamento':'Organiza os contactos e dados dos parceiros de financiamento.',
  'Fornecedores':'Consulta e atualiza os dados dos fornecedores.',
  'Utilizadores':'Gere os papéis e o acesso de cada conta.',
  'Histórico de alterações':'Consulta as alterações registadas pelo sistema.',
  'Definições':'Atualiza a identidade, os contactos e a navegação do site.'
};
function heading(title, description = areaDescriptions[title]) {
  main.replaceChildren();
  const header = element('div',null,main);
  header.className='page-header';
  if(member && activeArea) {
    const breadcrumbs=element('nav',null,header);breadcrumbs.className='admin-crumbs';breadcrumbs.setAttribute('aria-label','Percurso no painel');
    button('Painel',breadcrumbs,()=>openArea(areas.get('Visão geral'))).className='quiet';
    const location=element('span',activeArea.label,breadcrumbs);
    if(title===activeArea.label) location.setAttribute('aria-current','page');
  }
  if(member && activeArea && title!==activeArea.label) {
    const back=button('← Voltar a '+activeArea.label.toLocaleLowerCase('pt-PT'),header,()=>openArea(activeArea));
    back.className='quiet back-button';
  }
  element('h1',title,header);
  if(description) element('p',description,header);
}
function announce(message, kind='success') {
  feedback.dataset.kind=kind;
  feedback.textContent=message;
}
function resetNavigation() {
  sidebar.hidden=true; nav.replaceChildren(); account.hidden=true; account.open=false;
  for(const control of [globalSearch,notifications,themeToggle,sidebarToggle]) control.hidden=true;
  areas.clear();
  navToggle.setAttribute('aria-expanded','false');
  activeArea=null;
}
navToggle.onclick=()=>navToggle.setAttribute('aria-expanded',String(navToggle.getAttribute('aria-expanded')!=='true'));
async function openArea(area) {
  if(!area || openingArea || !requireClean()) return;
  openingArea=true;
  activeArea=area;
  dirty=false;
  announce('');
  for(const control of nav.querySelectorAll('button')) control.removeAttribute('aria-current');
  area.control?.setAttribute('aria-current','page');
  navToggle.setAttribute('aria-expanded','false');
  main.setAttribute('aria-busy','true');
  try {
    await area.action();
    main.focus();
  } finally {
    main.removeAttribute('aria-busy');
    openingArea=false;
  }
}
function markDirty() {
  dirty=true;
  const indicator=main.querySelector('.save-state');
  if(indicator) indicator.textContent='Alterações por guardar';
}
function priceLabel(product) {
  if(product.price_mode==='from' && product.price!=null) return 'Desde '+euro.format(product.price);
  if(product.price_mode==='promotion' && product.promotional_price!=null) return euro.format(product.promotional_price)+' · Promoção';
  if(product.price_mode==='fixed' && product.price!=null) return euro.format(product.price);
  return priceModes[product.price_mode] || 'Sem preço';
}
const text = input => input.value.trim();
const number = input => input.value === '' ? null : Number(input.value);
const slugify = input => input.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100);
const commerce=createCommerce({db,main,heading,element,button,field,panel,submitButton,query,makeTable,row,done,
  text,number,slugify,validatedSlug,downloadCsv,memberId:()=>member?.user_id,enquiriesPage});
const referrals=createReferralAdmin({db,query,main,heading,field,element,button,panel,submitButton,toolbar,makeTable,row,done,downloadCsv,
  role:()=>member?.role,publicOrigin:publicOrigin || location.origin,
  showLeads:code=>openArea({...areas.get('Contactos comerciais'),action:()=>enquiriesPage(code)})});
const procurement=createProcurement({db,query,main,heading,field,element,button,panel,submitButton,toolbar,makeTable,row,done,requireClean});

function preference(key,value) {
  try {
    if(value!==undefined) localStorage.setItem(key,value);
    return localStorage.getItem(key);
  } catch {return null;}
}
function setTheme(dark) {
  document.documentElement.dataset.theme=dark?'dark':'light';
  themeToggle.setAttribute('aria-pressed',String(dark));
  themeToggle.textContent=dark?'Modo claro':'Modo escuro';
}
function setSidebar(open) {
  document.documentElement.dataset.sidebar=open?'open':'collapsed';
  sidebarToggle.setAttribute('aria-expanded',String(open));
  sidebarToggle.textContent=open?'Recolher menu':'Mostrar menu';
}
setTheme(preference('luzion-admin-theme')==='dark');
setSidebar(preference('luzion-admin-sidebar')!=='collapsed');
themeToggle.onclick=()=>{
  const dark=themeToggle.getAttribute('aria-pressed')!=='true';
  setTheme(dark);preference('luzion-admin-theme',dark?'dark':'light');
};
sidebarToggle.onclick=()=>{
  const open=sidebarToggle.getAttribute('aria-expanded')!=='true';
  setSidebar(open);preference('luzion-admin-sidebar',open?'open':'collapsed');
};
function dialogTitle(title) {
  dialogContent.replaceChildren();
  element('h2',title,dialogContent).id='admin-dialog-title';
  dialog.showModal();
}
globalSearch.onclick=()=>{
  dialogTitle('Pesquisar no painel');
  const input=field(dialogContent,'Área ou produto','','search');input.focus();
  const results=element('div',null,dialogContent);
  let version=0,timer;
  const paint=async()=>{
    const request=++version;
    const term=normalize(text(input));
    results.replaceChildren();
    const links=[...areas.values()].filter(area=>normalize(area.label).includes(term));
    for(const area of links) button(area.label,toolbar(results),()=>{dialog.close();return openArea(area);});
    if(term.length<2 || !areas.has('Produtos')) return;
    try {
      const searchTerm=text(input).replace(/[\\%_]/g,'\\$&').slice(0,100);
      const products=await query(db.from('cms_products').select('name').ilike('name','%'+searchTerm+'%').order('name').limit(8));
      if(request!==version || !dialog.open) return;
      if(!products.length && !links.length) element('p','Sem resultados.',results);
      for(const product of products) button(product.name,toolbar(results),()=>{
        productFilters.search=product.name;productFilters.page=0;
        dialog.close();return openArea(areas.get('Produtos'));
      });
    } catch {if(request===version) element('p','Não foi possível pesquisar produtos.',results);}
  };
  input.oninput=()=>{clearTimeout(timer);version++;timer=setTimeout(paint,180);};
  void paint();
};
notifications.onclick=async()=>{
  dialogTitle('Notificações');
  const result=element('p','A carregar lembretes…',dialogContent);
  try {
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const [{count,error},stock]=await Promise.all([
      db.from('cms_enquiries').select('id',{head:true,count:'exact'}).lte('follow_up',today).not('status','in','(won,lost)'),
      canManage()?db.rpc('cms_low_stock_count'):{data:null}
    ]);
    if(error) throw error;
    result.textContent=count?count+' contacto(s) com seguimento previsto até hoje.':'Sem contactos a acompanhar até hoje.';
    if(count) button('Abrir contactos',dialogContent,()=>{dialog.close();return openArea(areas.get('Contactos comerciais'));});
    if(stock.data>0) {
      element('p',stock.data+' produto(s) com stock baixo.',dialogContent);
      button('Abrir inventário',dialogContent,()=>{dialog.close();return openArea(areas.get('Inventário'));});
    }
  } catch {result.textContent='Não foi possível carregar os lembretes.';}
};

function toolbar(parent=main) {
  const bar=element('div',null,parent);bar.className='actions';return bar;
}
async function integrationsPage() {
  heading('Integrações');
  const {data:{session}}=await db.auth.getSession();
  if(!session) throw new Error('Inicie sessão para consultar integrações.');
  async function get(provider) {
    const response=await fetch('/admin/integrations/'+provider,{headers:{Authorization:'Bearer '+session.access_token}});
    const data=await response.json();
    if(!response.ok) throw new Error(data.message || 'Não foi possível verificar a integração.');
    return data;
  }
  const configured=await get('status');
  if(canManage()) button('Configurar identificadores públicos',toolbar(),()=>openArea(areas.get('Definições')),true);
  const providers=[
    ['Google Analytics 4','ga4','Google Analytics Data API','https://analytics.google.com/',configured.tags?.ga4Tag],
    ['Google Search Console','search','Search Console API','https://search.google.com/search-console/',null],
    ['Google Ads',null,'Gestão de campanhas no Google Ads','https://ads.google.com/',configured.tags?.adsTag],
    ['Meta Pixel',null,'Gestão de origens de dados na Meta','https://business.facebook.com/events_manager2/',configured.tags?.metaPixel],
    ['Meta Conversions API',null,'Configuração da API no Gestor de Eventos','https://business.facebook.com/events_manager2/',configured.metaConversions],
    ['TikTok Pixel',null,'Gestão de origens de dados no TikTok','https://ads.tiktok.com/',configured.tags?.tiktokPixel]
  ];
  const grid=element('div',null,main);grid.className='traffic-distribution';
  const labels={sessions:'Sessões',totalUsers:'Utilizadores',screenPageViews:'Páginas vistas',
    clicks:'Cliques',impressions:'Impressões',ctr:'Taxa de cliques',position:'Posição média'};
  const numberFormat=new Intl.NumberFormat('pt-PT',{maximumFractionDigits:2});
  for(const [name,provider,description,href,tag] of providers) {
    const card=element('section',null,grid);card.className='panel';
    element('h2',name,card);
    element('p',description,card);
    if(tag) element('p',(typeof tag==='string'?tag+' · ':'')+'Recolha configurada para o site publicado, sujeita a consentimento.',card);
    const state=element('p',provider?(configured[provider]?'API disponível para verificação.':'API desligada. Configure a propriedade e a credencial de leitura no alojamento.'):
      tag?'Confirme a receção no gestor de eventos do fornecedor.':'Desligado. Configure os identificadores nas Definições e, quando aplicável, a credencial de servidor.',card);
    state.setAttribute('role','status');
    const link=element('a','Abrir '+name,card);link.href=href;link.target='_blank';link.rel='noopener';
    if(provider && configured[provider]) {
      const report=element('div',null,card);
      button('Verificar e consultar dados',toolbar(card),async()=>{
        report.replaceChildren();state.textContent='A verificar o acesso…';
        try {
          const data=await get(provider);
          state.textContent='Acesso confirmado pela Google. '+data.dates.startDate+' a '+data.dates.endDate;
          if(!data.values) {element('p','Sem dados disponíveis para este período.',report);return;}
          const list=element('dl',null,report);list.className='analytics-breakdown';
          for(const [key,value] of Object.entries(data.values)) {
            element('dt',labels[key],list);
            element('dd',value==null?'—':key==='ctr'?numberFormat.format(value*100)+'%':numberFormat.format(value),list);
          }
        } catch(error) {state.textContent=error.message;}
      });
    }
  }
}
function validatedSlug(value) {
  if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) || value.length>100) throw new Error('Introduza um endereço válido com letras minúsculas, números e hífenes.');
  return value;
}
function submitButton(form,label,action,parent=form) {
  const control=element('button',label,parent);
  control.type='submit';
  control.className='primary';
  form.onsubmit=async event=>{
    event.preventDefault();
    if(control.disabled) return;
    if(form.querySelector('input[type="file"]:disabled')) {
      announce('Aguarda que o carregamento das fotografias termine.','error');
      return;
    }
    control.disabled=true;
    try { await action(); }
    catch(error) { announce(error.message || 'Não foi possível guardar.','error'); }
    finally { control.disabled=false; }
  };
  return control;
}
function done(message='Alterações guardadas.') { dirty=false; announce(message); }
function makeTable(headers,body) {
  const scroll=element('div',null,body);
  scroll.className='table-scroll';
  const table=element('table',null,scroll);
  const header=element('tr',null,element('thead',null,table));
  for (const label of headers) element('th',label,header).scope='col';
  return element('tbody',null,table);
}
function row(parent,values) {
  const tr=element('tr',null,parent);
  for (const value of values) element('td',value,tr);
  return tr;
}

function login() {
  heading(recovering?'Nova palavra-passe':'Entrar na Luzion');
  const form=panel(recovering?'Recuperação da conta':'Acesso de colaboradores');
  if(recovering) {
    const password=field(form,'Nova palavra-passe','','password');
    password.minLength=12; password.autocomplete='new-password';
    password.required=true;
    submitButton(form,'Guardar palavra-passe',async()=>{
      await query(db.auth.updateUser({password:password.value}));
      recovering=false;
      done();
      await initialize();
    });
    return;
  }
  const email=field(form,'Email','','email');
  email.required=true; email.autocomplete='email';
  const password=field(form,'Palavra-passe','','password');
  password.required=true; password.autocomplete='current-password';
  submitButton(form,'Entrar',async()=>{
    await query(db.auth.signInWithPassword({email:text(email),password:password.value}));
    done();
    await initialize();
  });
  const actions=element('div',null,form);
  actions.className='actions';
  button('Entrar com Google',actions,()=>query(db.auth.signInWithOAuth({provider:'google',options:{redirectTo:loginUrl}})));
  button('Recuperar palavra-passe',actions,async()=>{
    if(!email.reportValidity()) return;
    await query(db.auth.resetPasswordForEmail(text(email),{redirectTo:loginUrl}));
    done('Se a conta aceitar recuperação, receberá um email.');
  });
}

async function dashboard(version = sessionVersion) {
  heading('Visão geral');
  const [products,categories,requestCount]=await Promise.all([
    list('cms_products'),list('cms_categories'),
    db.from('cms_enquiries').select('id',{count:'exact',head:true}).eq('status','new')
  ]);
  if(version !== sessionVersion) return;
  const area=element('div',null,main); area.className='overview';
  const summary=element('section',null,area); summary.className='panel';
  element('h2','Estado do catálogo',summary);
  const metrics=element('div',null,summary); metrics.className='metrics';
  const totals=[['Produtos',products.length],['Publicados',products.filter(item=>item.status==='published').length],
    ['Rascunhos',products.filter(item=>item.status==='draft').length],['Categorias',categories.length],
    ['Sem fotografia',products.filter(item=>!item.data.images?.length).length],
    ['Sem especificações',products.filter(item=>!Object.keys(item.data.specs || {}).length).length]];
  if(!requestCount.error && member.role!=='editor') totals.push(['Novos contactos',requestCount.count]);
  for(const [label,value] of totals) {const item=element('article',label,metrics); element('strong',value,item);}
  const actions=element('div',null,summary); actions.className='actions';
  if(canManage()) button('Novo produto',actions,async()=>{
    const [available,defs]=await Promise.all([list('cms_categories','name'),list('cms_specifications','label')]);
    if(version!==sessionVersion) return;
    nav.querySelector('[data-area="Produtos"]')?.setAttribute('aria-current','page');
    nav.querySelector('[data-area="Visão geral"]')?.removeAttribute('aria-current');
    activeArea={label:'Produtos',action:productsPage,control:nav.querySelector('[data-area="Produtos"]')};
    await productEditor(null,available,defs);
  },true);
  if(areas.has('Produtos')) button('Abrir catálogo',actions,()=>openArea(areas.get('Produtos')));
  if(canViewReports()) button('Abrir Analytics',actions,()=>openArea(areas.get('Analytics')));
  if(canViewLeads()) button('Ver contactos',actions,()=>openArea(areas.get('Contactos comerciais')));
  const recent=element('section',null,area); recent.className='panel';
  element('h2','Produtos atualizados recentemente',recent);
  const listNode=element('ul',null,recent); listNode.className='recent-list';
  for(const product of [...products].sort((a,b)=>(b.updated_at||'').localeCompare(a.updated_at||'')).slice(0,5)) {
    const item=element('li',null,listNode);
    element('strong',product.name,item);
    element('span',status[product.status]+' · '+new Date(product.updated_at).toLocaleDateString('pt-PT'),item);
  }
  if(!products.length) element('p','Ainda não existem produtos.',recent);
}
async function analyticsPage() {
  heading('Analytics comercial');
  const filters=element('div',null,main);filters.className='analytics-toolbar';
  const range=field(filters,'Período','30','text',{7:'Últimos 7 dias',30:'Últimos 30 dias',90:'Últimos 90 dias'});
  const notice=element('p',null,main);notice.className='section-note';notice.setAttribute('role','status');
  const content=element('div',null,main);content.className='analytics-content';
  let loadVersion=0;
  const session=sessionVersion;
  const update=async()=>{
    const version=++loadVersion;
    const isCurrent=()=>content.isConnected && version===loadVersion && session===sessionVersion;
    const period=analyticsPeriod(Number(range.value));
    notice.textContent='A carregar pedidos…';
    content.replaceChildren();
    content.setAttribute('aria-busy','true');
    try {
      const enquiries=[];
      const batchSize=500;
      for(let offset=0;;offset+=batchSize) {
        const batch=await query(db.from('cms_enquiries').select('created_at,status,product_id')
          .gte('created_at',period.since).lte('created_at',period.until).order('created_at').order('id')
          .range(offset,offset+batchSize-1));
        if(!isCurrent()) return;
        enquiries.push(...batch);
        if(batch.length<batchSize) break;
      }
      const summary=summariseEnquiries(enquiries,period);
      const ranked=[...summary.products.entries()].filter(([id])=>id!==null)
        .sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,8);
      const products=ranked.length?await query(db.from('cms_products').select('id,name,slug,status')
        .in('id',ranked.map(([id])=>id))):[];
      if(!isCurrent()) return;
      const won=summary.stages.get('won') ?? 0;
      const lost=summary.stages.get('lost') ?? 0;
      const newRequests=summary.stages.get('new') ?? 0;
      const tiles=element('div',null,content);tiles.className='metrics analytics-metrics';
      for(const [label,value] of [['Pedidos recebidos',summary.total],['Novos por tratar',newRequests],
        ['Em acompanhamento',summary.total-newRequests-won-lost],['Vendas concluídas',won]]) {
        const card=element('article',label,tiles);element('strong',value,card);
      }
      notice.textContent=summary.total
        ? 'Pedidos registados no painel. Os estados são os atuais. O período usa a hora de Portugal continental e inclui hoje.'
        : 'Ainda não existem pedidos registados no painel neste período.';
      if(!summary.total) return;
      const sections=element('div',null,content);sections.className='analytics-grid';
      const timeline=element('section',null,sections);timeline.className='panel';
      element('h2','Pedidos ao longo do período',timeline);
      const list=element('ul',null,timeline);list.className='analytics-list';
      const peak=Math.max(...summary.intervals.map(item=>item.count));
      for(const item of summary.intervals) {
        const entry=element('li',null,list);
        element('span',item.label,entry);
        const bar=element('span',null,entry);bar.className='analytics-track';bar.setAttribute('aria-hidden','true');
        const fill=element('span',null,bar);fill.style.width=100*item.count/peak+'%';
        element('strong',item.count,entry);
      }
      const pipeline=element('section',null,sections);pipeline.className='panel';
      element('h2','Estado dos pedidos',pipeline);
      const states=element('dl',null,pipeline);states.className='analytics-breakdown';
      for(const [key,label] of Object.entries(stage)) {
        element('dt',label,states);element('dd',summary.stages.get(key) ?? 0,states);
      }
      const interest=element('section',null,content);interest.className='panel';
      element('h2','Produtos mais procurados',interest);
      const unassigned=summary.products.get(null) ?? 0;
      if(!ranked.length) element('p','Nenhum pedido do período está associado a um produto.',interest);
      else {
        const names=new Map(products.map(product=>[product.id,product]));
        const results=element('dl',null,interest);results.className='analytics-breakdown';
        for(const [id,count] of ranked) {
          const product=names.get(id);
          const label=element('dt',null,results);
          if(product?.status==='published') element('a',product.name,label).href='/produtos/'+product.slug+'/';
          else label.textContent=product?.name || 'Produto não disponível';
          element('dd',count,results);
        }
        if(unassigned) element('p',unassigned===1?'1 pedido sem produto associado.':unassigned+' pedidos sem produto associado.',interest).className='section-note';
      }
    } catch {
      if(!isCurrent()) return;
      notice.textContent='Não foi possível carregar os dados de Analytics.';
      button('Tentar novamente',content,update);
    } finally {
      if(isCurrent()) content.removeAttribute('aria-busy');
    }
  };
  range.onchange=update;
  void update();
}
async function trafficPage() {
  heading('Tráfego do site');
  const filters=element('div',null,main);filters.className='traffic-filters';
  const devices={mobile:'Telemóvel',tablet:'Tablet',desktop:'Computador',unknown:'Desconhecido'};
  const period=field(filters,'Período','30','text',{7:'Últimos 7 dias',30:'Últimos 30 dias',90:'Últimos 90 dias'});
  const device=field(filters,'Dispositivo','','text',{'':'Todos',...devices});
  const notice=element('p',null,main);notice.className='section-note';notice.setAttribute('role','status');
  const report=element('div',null,main);
  const session=sessionVersion;
  const siteDate=new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'});
  const dateLabels=new Intl.DateTimeFormat('pt-PT',{timeZone:'UTC',day:'numeric',month:'short'});
  const countryNames=new Intl.DisplayNames(['pt-PT'],{type:'region'});
  const place=(country,region,city)=>[city,region,country ? countryNames.of(country) : null].filter(Boolean).join(', ') || 'Localização desconhecida';
  const source=host=>host || 'Direto ou origem indisponível';
  const breakdown=(parent,title,items,label)=>{
    const section=element('section',null,parent);section.className='panel';
    element('h2',title,section);
    if(!items.length) {element('p','Sem dados no período selecionado.',section);return;}
    const list=element('dl',null,section);list.className='analytics-breakdown';
    for(const item of items) {element('dt',label(item),list);element('dd',item.count,list);}
  };
  let page=0, version=0;
  const update=async()=>{
    const request=++version;
    const current=()=>report.isConnected && request===version && session===sessionVersion;
    notice.textContent='A carregar visitas…';
    report.replaceChildren();
    report.setAttribute('aria-busy','true');
    const days=Number(period.value);
    try {
      const data=await query(db.rpc('cms_traffic_report',{p_days:days,p_page:page,p_device:device.value || null}));
      if(!current()) return;
      const metrics=element('div',null,report);metrics.className='metrics analytics-metrics';
      for(const [label,value] of [['Visitas registadas',data.total],['Visualizações nessas visitas',data.pageViews]]) {
        element('strong',value,element('article',label,metrics));
      }
      if(data.previous!==null) {
        const change=data.previous===0 ? (data.total>0 ? 'Sem base de comparação' : '0 visitas') :
          new Intl.NumberFormat('pt-PT',{style:'percent',maximumFractionDigits:0,signDisplay:'exceptZero'}).format((data.total-data.previous)/data.previous);
        const card=element('article','Face ao período anterior',metrics);
        element('strong',change,card);element('span',data.previous+' visitas no período anterior até à mesma hora',card);
      }
      notice.textContent=data.total ? 'Visitas com estatísticas autorizadas. Horas de Portugal continental. Localização aproximada.' :
        'Ainda não há visitas registadas neste período. A recolha começa quando o visitante autoriza as estatísticas.';
      if(!data.total) return;
      const timeline=element('section',null,report);timeline.className='panel';
      element('h2','Evolução das visitas',timeline);
      const chart=element('ul',null,timeline);chart.className='analytics-list';
      const step=analyticsPeriod(days).interval;
      const groups=[];
      for(let index=0;index<data.daily.length;index+=step) {
        const entries=data.daily.slice(index,index+step);
        const start=Date.parse(entries[0].date), end=Date.parse(entries.at(-1).date);
        groups.push({label:start===end?dateLabels.format(start):dateLabels.formatRange(start,end),count:entries.reduce((sum,item)=>sum+item.count,0)});
      }
      const maximum=Math.max(1,...groups.map(group=>group.count));
      for(const group of groups) {
        const item=element('li',null,chart);
        element('span',group.label,item);
        const bar=element('span',null,item);bar.className='analytics-track';bar.setAttribute('aria-hidden','true');
        element('span',null,bar).style.width=100*group.count/maximum+'%';
        element('strong',group.count,item);
      }
      const distribution=element('div',null,report);distribution.className='traffic-distribution';
      breakdown(distribution,'Origens mais frequentes',data.origins,item=>source(item.label));
      breakdown(distribution,'Localizações mais frequentes',data.locations,item=>place(item.country,item.region,item.city));
      breakdown(distribution,'Dispositivos',data.devices,item=>devices[item.label]);
      const visits=element('section',null,report);visits.className='panel';
      element('h2','Histórico de visitas',visits);
      const table=makeTable(['Data e hora','Localização','Dispositivo','Origem','Página de entrada','Páginas vistas'],visits);
      table.closest('.table-scroll').tabIndex=0;
      table.closest('.table-scroll').setAttribute('aria-label','Histórico de visitas');
      for(const visit of data.visits) row(table,[siteDate.format(new Date(visit.started_at)),
        place(visit.country,visit.region,visit.city),devices[visit.device],source(visit.source_host),visit.entry_path,visit.page_views]);
      const controls=element('div',null,visits);controls.className='actions';
      if(page>0) button('Anterior',controls,()=>{page--;return update();});
      element('span','Página '+(page+1)+' de '+Math.ceil(data.total/25),controls);
      if((page+1)*25<data.total) button('Seguinte',controls,()=>{page++;return update();});
    } catch {
      if(!current()) return;
      notice.textContent='Não foi possível carregar as visitas. Confirma se a base de dados de tráfego está configurada.';
      button('Tentar novamente',report,update);
    } finally {if(current()) report.removeAttribute('aria-busy');}
  };
  for(const filter of [period,device]) filter.onchange=()=>{page=0;void update();};
  void update();
}
function readProduct(product,category,definitions) {
  heading(product.name,'Consulta a informação guardada nesta ficha.');
  const card=element('section',null,main); card.className='panel';
  element('h2','Resumo',card);
  const info=element('dl',null,card); info.className='details-list';
  for(const [label,value] of [['Categoria',category],['Modelo',product.model],['Marca',product.data.brand],
    ['Estado',status[product.status]],['Preço',priceLabel(product)],['Disponibilidade',product.availability],
    ['Descrição',product.data.description || product.data.shortDescription]]) {
    if(!value) continue;
    element('dt',label,info); element('dd',value,info);
  }
  const specs=Object.entries(product.data.specs || {});
  if(specs.length) {
    const details=element('section',null,main); details.className='panel';
    element('h2','Ficha técnica',details);
    const values=element('dl',null,details); values.className='details-list';
    for(const [key,value] of specs) {
      element('dt',definitions.find(item=>item.key===key)?.label || key,values);
      element('dd',Array.isArray(value)?value.join(' · '):typeof value==='boolean'?value?'Sim':'Não':String(value),values);
    }
  }
}

async function productsPage() {
  heading('Produtos');
  const [categories,definitions]=await Promise.all([list('cms_categories','name'),list('cms_specifications','label')]);
  const categoryNames=Object.fromEntries(categories.map(c=>[c.id,c.name]));
  const edit=(product,duplicate=false)=>productEditor(product,categories,definitions,duplicate);
  const actions=toolbar();
  let view=preference('luzion-products-view') || 'cards';
  const layout=button(view==='cards'?'Vista em tabela':'Vista em cartões',actions,()=>{
    view=view==='cards'?'table':'cards';preference('luzion-products-view',view);
    layout.textContent=view==='cards'?'Vista em tabela':'Vista em cartões'; return paint();
  });
  const controls=element('div',null,main);controls.className='list-controls';
  const search=field(controls,'Pesquisar',productFilters.search,'search');search.placeholder='Nome, modelo ou referência';
  const category=field(controls,'Categoria',productFilters.category,'text',{'':'Todas',...categoryNames});
  const publication=field(controls,'Publicação',productFilters.status,'text',{'':'Todas',...status});
  const stock=field(controls,'Stock',productFilters.stock,'text',{'':'Todos',available:'Disponível',empty:'Esgotado',unknown:'Por confirmar'});
  const sorting=field(controls,'Ordenar por',productFilters.sort,'text',{name:'Nome',price:'Preço mais baixo',updated_at:'Alteração mais recente'});
  button('Limpar filtros',actions,()=>{search.value='';category.value='';publication.value='';stock.value='';sorting.value='name';return update();});
  if(canManage()) button('Adicionar produto',actions,()=>edit(null),true);
  const notice=element('p',null,main);notice.setAttribute('role','status');
  const body=element('div',null,main);
  const selected=new Set();
  let version=0,timer;
  if(canManage()) {
    const bulk=toolbar();
    const operation=field(bulk,'Ação para selecionados','','text',{'':'Escolher ação',published:'Publicar',draft:'Retirar do site',archived:'Arquivar',
      featured:'Marcar em destaque',unfeatured:'Retirar destaque',vat:'Alterar IVA',category:'Mudar categoria'});
    const targetCategory=field(bulk,'Categoria de destino','','text',{'':'Selecionar categoria',...categoryNames});
    const targetVat=field(bulk,'IVA','included','text',{included:'Incluído',excluded:'Não incluído',unknown:'Por confirmar'});
    const toggleBulkFields=()=>{
      targetCategory.parentElement.hidden=operation.value!=='category';
      targetVat.parentElement.hidden=operation.value!=='vat';
    };
    operation.onchange=toggleBulkFields;toggleBulkFields();
    button('Aplicar ação',bulk,async()=>{
      if(!operation.value || !selected.size) throw new Error('Selecione uma ação e pelo menos um produto.');
      if(operation.value==='category' && !targetCategory.value) throw new Error('Selecione a categoria de destino.');
      if(!confirm('Aplicar a alteração a '+selected.size+' produto(s)?')) return;
      const changes={
        vat:{vat_included:{included:true,excluded:false,unknown:null}[targetVat.value]},
        category:{category_id:targetCategory.value},featured:{featured:true},unfeatured:{featured:false}
      }[operation.value] || {status:operation.value};
      const updated=await query(db.from('cms_products').update(changes).in('id',[...selected]).select('id'));
      selected.clear();done(updated.length+' produto(s) atualizado(s).');await paint();
    });
  }
  async function change(product,changes,message) {
    await query(db.from('cms_products').update(changes).eq('id',product.id).eq('updated_at',product.updated_at).select('id').single());
    done(message);await paint();
  }
  function quick(product) {
    dialogTitle('Preço e stock — '+product.name);
    const form=panel('Edição rápida',dialogContent);
    form.oninput=null;
    const mode=field(form,'Apresentação do preço',product.price_mode,'text',priceModes);
    const price=field(form,'Preço (€)',product.price,'number');price.step='.01';price.min='0';
    const promotion=field(form,'Preço promocional (€)',product.promotional_price,'number');promotion.step='.01';promotion.min='0';
    const quantity=field(form,'Stock físico',product.stock_quantity,'number');quantity.min='0';quantity.step='1';
    submitButton(form,'Guardar',async()=>{
      await change(product,{price_mode:mode.value,price:number(price),promotional_price:number(promotion),stock_quantity:number(quantity)},'Preço e stock atualizados.');
      dialog.close();
    });
  }
  function itemActions(product,parent) {
    parent.classList.add('table-actions');
    if(canManage()) {
      button('Editar',parent,()=>edit(product),true);
      button('Duplicar',parent,()=>edit(product,true));
      button('Preço e stock',parent,()=>quick(product));
      button(product.featured?'Retirar destaque':'Destacar',parent,()=>change(product,{featured:!product.featured},'Destaque atualizado.'));
      const publish=product.status!=='published';
      button(publish?'Publicar':'Retirar do site',parent,()=>{
        if(confirm(publish?'Publicar este produto?':'Retirar este produto do site?')) return change(product,{status:publish?'published':'draft'},'Publicação atualizada.');
      });
      if(product.status!=='archived') button('Arquivar',parent,()=>{
        if(confirm('Arquivar este produto?')) return change(product,{status:'archived'},'Produto arquivado.');
      });
      if(['draft','archived'].includes(product.status)) button('Eliminar produto',parent,async()=>{
        if(!confirm(`Eliminar definitivamente «${product.name}»? Só é possível eliminar produtos sem stock nem histórico comercial ou de publicação.`)) return;
        await query(db.rpc('cms_remove_draft',{p_id:product.id,p_updated_at:product.updated_at}));
        selected.delete(product.id);done('Produto eliminado.');await paint();
      });
      button('Desempenho',parent,()=>openArea({...areas.get('Analytics'),action:()=>commerce.intelligence(product.id)}));
    } else {
      button('Consultar',parent,()=>readProduct(product,categoryNames[product.category_id],definitions));
      if(member.role==='editor' && product.status==='draft') button('Editar rascunho',parent,()=>editorDraft(product));
    }
    if(product.status==='published') {
      const link=element('a','Ver no site',parent);link.href='/produtos/'+product.slug+'/';link.target='_blank';link.rel='noopener';
    }
  }
  function pick(product,parent) {
    if(!canManage()) return;
    const checkbox=field(parent,'Selecionar '+product.name,selected.has(product.id),'checkbox');
    checkbox.onchange=()=>{if(checkbox.checked) selected.add(product.id);else selected.delete(product.id);};
  }
  function card(product,metrics,grid) {
    const block=element('article',null,grid);block.className='stock-card';
    const cover=studioCover(product,product.data.images?.[0]);
    const initial=cover || product.data.images?.[0];
    const thumb=initial?.thumbnailPath || initial?.storagePath;
    const photo=initial?.src?.startsWith('/assets/')?initial.src:
      thumb && product.status==='published'?'/media/'+thumb:null;
    const model=catalogueCard({name:product.name,slug:product.slug,images:cover?[cover]:product.data.images,
      shortDescription:product.data.shortDescription,price:{mode:product.price_mode,amount:product.price_mode==='promotion'?product.promotional_price:product.price}},
      {imagePath:photo,categoryName:categoryNames[product.category_id]});
    const picture=element('img',null,block);picture.className='stock-card-image';picture.alt=model.alt;picture.loading='lazy';picture.src=model.image;
    picture.addEventListener('error',()=>{picture.src='/assets/site/product-fallback.svg';},{once:true});
    if(thumb && !photo && canEditContent()) void db.storage.from('luzion-derivatives').createSignedUrl(thumb,300).then(result=>{
      if(result.data && picture.isConnected) picture.src=result.data.signedUrl;
    });
    const content=element('div',null,block);content.className='stock-card-body';
    element('small',model.category || 'Categoria indisponível',content);
    element('h2',model.name,content);
    if(model.description) element('p',model.description,content);
    element('span',status[product.status],content).className='status-tag status-'+product.status;
    if(product.featured) element('span','Em destaque',content).className='status-tag';
    const facts=element('dl',null,content);facts.className='analytics-breakdown';
    for(const [label,value] of [['Preço',model.price],['Preço normal',product.price_mode==='promotion' && product.price!=null?euro.format(product.price):null],
      ['Referência',product.sku || 'Por definir'],['Stock físico',product.stock_quantity ?? 'Por confirmar'],['Disponibilidade',product.availability],
      ['Vistas (30 dias)',metrics?.views],['Contactos (30 dias)',metrics?.leads]]) {
      if(value!=null) {element('dt',label,facts);element('dd',value,facts);}
    }
    pick(product,content);
    itemActions(product,element('div',null,content));
  }
  async function paint() {
    const request=++version;
    notice.textContent='A carregar produtos…';body.replaceChildren();
    try {
      const {items,total}=await query(db.rpc('cms_find_products',{p_search:text(search),p_category:category.value || null,
        p_status:publication.value || null,p_stock:stock.value || null,p_sort:sorting.value,p_page:productFilters.page}));
      if(request!==version || !body.isConnected) return;
      if(productFilters.page>0 && !items.length) {productFilters.page--;return paint();}
      const stats=canManage() && items.length?await query(db.rpc('cms_catalogue_metrics',{p_products:items.map(item=>item.id)})):null;
      if(request!==version || !body.isConnected) return;
      const metrics=new Map((stats?.products || []).map(item=>[item.id,item]));
      notice.textContent=total===1?'1 produto encontrado':total+' produtos encontrados';
      if(view==='cards') {
        const grid=element('div',null,body);grid.className='stock-grid';
        if(canManage()) addCard(grid,'Adicionar produto',()=>edit(null));
        for(const product of items) card(product,metrics.get(product.id),grid);
      } else {
        const table=makeTable(['Produto','Categoria','Preço','Publicação','Stock','Ações'],body);
        for(const product of items) {
          const tr=row(table,[product.name,categoryNames[product.category_id],priceLabel(product),status[product.status],product.stock_quantity ?? 'Por confirmar']);
          pick(product,tr.cells[0]);itemActions(product,element('td',null,tr));
        }
      }
      if(!items.length) element('p','Sem produtos neste filtro.',body);
      const pager=toolbar(body);
      if(productFilters.page>0) button('Anterior',pager,()=>{productFilters.page--;return paint();});
      if((productFilters.page+1)*20<total) button('Seguinte',pager,()=>{productFilters.page++;return paint();});
    } catch {if(request===version && body.isConnected) {
      notice.textContent='Não foi possível carregar o catálogo. Verifique as migrações do painel.';
      button('Tentar novamente',body,paint);
    }}
  }
  function update() {
    Object.assign(productFilters,{search:search.value,category:category.value,status:publication.value,stock:stock.value,sort:sorting.value,page:0});
    return paint();
  }
  search.oninput=()=>{version++;clearTimeout(timer);timer=setTimeout(update,230);};
  for(const control of [category,publication,stock,sorting]) control.onchange=()=>{clearTimeout(timer);return update();};
  void paint();
}

function addCard(parent,label,action) {
  const card=button(label,parent,action);card.className='create-card';
  const plus=element('span','+',null);plus.setAttribute('aria-hidden','true');card.prepend(plus);
  return card;
}

async function editorDraft(product) {
  heading('Editar rascunho');
  const form=panel(product.name);
  const summary=field(form,'Descrição breve',product.data.shortDescription,'textarea');
  const description=field(form,'Descrição completa',product.data.description,'textarea');
  const images=await imageEditor(group(form,'Fotografias'),product.data.images || []);
  submitButton(form,'Guardar rascunho',async()=>{
    await query(db.rpc('cms_save_editor_draft',{product_key:product.id,expected_update:product.updated_at,
      short_description:text(summary),full_description:text(description),gallery:images()}));
    done();await productsPage();
  });
}

function group(form,title) {
  const fs=element('fieldset',null,form);
  element('legend',title,fs);
  return fs;
}
function formSections(form, sections) {
  const tabs=element('div');
  tabs.className='editor-tabs';
  tabs.setAttribute('role','tablist');
  tabs.setAttribute('aria-label','Secções da ficha');
  sections[0].before(tabs);
  const controls=sections.map((section,index)=>{
    section.classList.add('editor-section');
    section.id='editor-section-'+index;
    section.setAttribute('role','tabpanel');
    const control=element('button',section.firstElementChild.textContent,tabs);
    control.type='button';
    control.id='editor-tab-'+index;
    control.setAttribute('role','tab');
    control.setAttribute('aria-controls',section.id);
    section.setAttribute('aria-labelledby',control.id);
    control.onclick=()=>select(index);
    control.onkeydown=event=>{
      const positions={ArrowLeft:(index-1+sections.length)%sections.length,ArrowRight:(index+1)%sections.length,Home:0,End:sections.length-1};
      if(!Object.hasOwn(positions,event.key)) return;
      event.preventDefault();
      select(positions[event.key]);
      controls[positions[event.key]].focus();
    };
    return control;
  });
  function select(index) {
    for(const [position,section] of sections.entries()) {
      section.hidden=position!==index;
      controls[position].tabIndex=position===index?0:-1;
      controls[position].setAttribute('aria-selected',String(position===index));
    }
  }
  let firstInvalid;
  form.addEventListener('invalid',event=>{
    if(firstInvalid) {
      event.preventDefault();
      return;
    }
    const index=sections.findIndex(section=>section.contains(event.target));
    if(index>=0) select(index);
    firstInvalid=event.target;
    queueMicrotask(()=>{firstInvalid=null;});
  },true);
  select(0);
  return section=>select(sections.indexOf(section));
}
function specEditor(parent,definitions,values) {
  parent.replaceChildren();
  const inputs=[];
  for(const def of definitions) {
    const value=values[def.key];
    const label=def.label+(def.unit?' ('+def.unit+')':'');
    const options=def.value_type==='choice'?{'':'',...Object.fromEntries(def.choices.map(value=>[value,value]))}:
      def.value_type==='boolean'?{'':'',true:'Sim',false:'Não'}:undefined;
    const type=['integer','decimal'].includes(def.value_type)?'number':'text';
    const input=field(parent,label,Array.isArray(value)?value.join(def.value_type==='range'?' – ':', '):value,type,options);
    if(type==='number') input.step=def.value_type==='integer'?'1':'any';
    inputs.push([def,input]);
  }
  return () => Object.fromEntries(inputs.flatMap(([def,input])=>{
    const value=text(input);
    if(!value) return [];
    if(['integer','decimal'].includes(def.value_type)) return [[def.key,Number(value)]];
    if(def.value_type==='boolean') return [[def.key,value==='true']];
    if(def.value_type==='multiple') return [[def.key,value.split(',').map(part=>part.trim()).filter(Boolean)]];
    if(def.value_type==='range') {
      const range=value.split(/\s+[–-]\s+/).map(item=>Number(item.replace(',','.')));
      if(range.length!==2 || range.some(item=>!Number.isFinite(item)) || range[0]>range[1]) throw new Error('Introduza o intervalo de '+def.label+' no formato 10 – 20.');
      return [[def.key,range]];
    }
    return [[def.key,value]];
  }));
}
function variantEditor(parent,initial) {
  const editors=[];
  const grid=element('div',null,parent);
  function add(value={}) {
    const section=group(grid,'Configuração');
    const name=field(section,'Nome',value.name);
    name.required=true;
    const values=element('div',null,section);
    const facts=[];
    function addFact(key='',value='') {
      const area=element('div',null,values);
      const identifier=field(area,'Identificador do campo técnico',key);
      identifier.pattern='[a-zA-Z][a-zA-Z0-9_]*';
      const detail=field(area,'Valor',value);
      const fact={area,identifier,detail};
      facts.push(fact);
      button('Retirar valor',area,()=>{facts.splice(facts.indexOf(fact),1);area.remove();dirty=true;});
    }
    for(const [key,detail] of Object.entries(value.specs || {})) addFact(key,detail);
    button('Adicionar valor técnico',section,()=>{addFact();dirty=true;});
    const editor={name,facts};
    editors.push(editor);
    button('Retirar configuração',section,()=>{editors.splice(editors.indexOf(editor),1);section.remove();dirty=true;});
  }
  for(const item of initial) add(item);
  button('Adicionar configuração',parent,()=>{add();dirty=true;});
  return ()=>editors.map(({name,facts})=>({name:text(name),specs:Object.fromEntries(facts
    .filter(({identifier,detail})=>text(identifier)&&text(detail))
    .map(({identifier,detail})=>[text(identifier),text(detail)]))}));
}

async function productEditor(source,categories,definitions,duplicate) {
  heading(source&&!duplicate?'Editar '+source.name:'Novo produto');
  const initial=source || {};
  const data=structuredClone(initial.data || {});
  const form=panel('Ficha de produto');
  form.classList.add('product-form');
  const general=group(form,'Informação geral');
  general.classList.add('editor-field-grid');
  const name=field(general,'Nome',duplicate?'':initial.name);name.required=true;
  const slug=field(general,'Endereço',duplicate?'':initial.slug);
  if(source&&!duplicate) element('small','Ao mudar o endereço, o anterior redireciona para a nova ficha publicada.',general);
  name.onchange=()=>{if(!slug.value) slug.value=slugify(name.value);};
  const category=field(general,'Categoria',initial.category_id || '','text',{'':'Selecionar categoria',...Object.fromEntries(categories.map(c=>[c.id,c.name+(c.parent_id?' · '+(categories.find(p=>p.id===c.parent_id)?.name || ''):'')]))});
  category.required=true;
  const model=field(general,'Modelo',initial.model);
  const sku=field(general,'Referência interna',duplicate?'':initial.sku);
  const brand=field(general,'Marca',data.brand);
  const manufacturer=field(general,'Fabricante',data.manufacturer);
  const summary=field(general,'Descrição breve',data.shortDescription,'textarea');
  const description=field(general,'Descrição completa',data.description,'textarea');
  const benefits=field(general,'Benefícios (um por linha)',(data.keyFeatures || []).join('\n'),'textarea');
  const deliveryInfo=field(general,'Informação de entrega',data.deliveryInfo,'textarea');
  const pricing=group(form,'Preços e disponibilidade');
  pricing.classList.add('editor-field-grid');
  const mode=field(pricing,'Apresentação do preço',initial.price_mode || 'request','text',priceModes);
  const price=field(pricing,'Preço (€)',initial.price,'number'); price.step='.01';price.min='0';
  const promotion=field(pricing,'Preço promocional (€)',initial.promotional_price,'number');promotion.step='.01';promotion.min='0';
  const vat=field(pricing,'IVA',String(initial.vat_included ?? ''),'text',{'':'Por confirmar',true:'Incluído',false:'Não incluído'});
  const stock=field(pricing,'Quantidade em stock',duplicate?'':initial.stock_quantity,'number');stock.min='0';
  const operation=source&&!duplicate?await query(db.from('cms_product_operations').select('unit_cost').eq('product_id',source.id).maybeSingle()):null;
  const purchaseCost=field(pricing,'Custo de compra unitário sem IVA (€)',operation?.unit_cost,'number');purchaseCost.step='.01';purchaseCost.min='0';
  const availability=field(pricing,'Disponibilidade',initial.availability);
  const media=group(form,'Fotografias e vídeo');
  const images=await imageEditor(media,data.images || []);
  const video=field(media,'Vídeo incorporado do YouTube',data.videoUrl,'url');
  const tech=group(form,'Especificações técnicas');
  const specFields=element('div',null,tech);
  let collectSpecs, activeDefinitions;
  function updateSpecs(values) {
    let c=categories.find(item=>item.id===category.value);
    while(c?.parent_id && !c.template_id) c=categories.find(item=>item.id===c.parent_id);
    activeDefinitions=definitions.filter(def=>def.category_id===(c?.template_id || c?.id));
    collectSpecs=specEditor(specFields,activeDefinitions,values);
    if(!activeDefinitions.length) element('p','Seleciona uma categoria com campos técnicos para introduzires as especificações.',specFields);
  }
  updateSpecs(data.specs || {});
  category.onchange=()=>{
    try {updateSpecs(collectSpecs());}
    catch(error) {
      category.value=previousCategory;
      announce(error.message,'error');
    }
    previousCategory=category.value;
  };
  let previousCategory=category.value;
  const configurations=group(form,'Variantes e configurações');
  const variants=variantEditor(configurations,data.variants || []);
  const colours=field(general,'Cores disponíveis (separadas por vírgula)',(data.colours || []).join(', '));
  const extras=group(form,'Garantia, financiamento e documentação');
  const warranty=field(extras,'Garantia',data.warranty,'textarea');
  const finance=field(extras,'Financiamento',data.financing,'textarea');
  const doc=field(extras,'Documentação (uma ligação por linha)',(data.documentation || []).map(item=>item.url).join('\n'),'textarea');
  const seo=group(form,'SEO e publicação');
  const seoTitle=field(seo,'Título SEO',data.seoTitle);
  const seoDescription=field(seo,'Descrição SEO',data.seoDescription,'textarea');
  const publication=field(seo,'Estado',duplicate?'draft':initial.status || 'draft','text',status);
  const featured=field(seo,'Produto em destaque',initial.featured,'checkbox');
  const order=field(seo,'Ordem',initial.display_order || 0,'number');
  element('p','Os produtos publicados aparecem no catálogo. Os rascunhos e produtos arquivados ficam disponíveis no painel.',seo);
  const showSection=formSections(form,[general,pricing,media,tech,configurations,extras,seo]);
  function collect(validatePublication=false) {
    const currentSlug=validatedSlug(text(slug) || slugify(text(name)));
    const specs=collectSpecs();
    if(validatePublication && publication.value==='published') {
      if(!text(summary)) {
        showSection(general); summary.focus();
        throw new Error('Preenche a descrição breve para publicar o produto.');
      }
      const missing=activeDefinitions.find(def=>def.required && !Object.hasOwn(specs,def.key));
      if(missing) {
        showSection(tech);
        throw new Error('Preenche o campo «'+missing.label+'» para publicar o produto.');
      }
    }
    return {id:source&&!duplicate?source.id:currentSlug,slug:currentSlug,name:text(name),category_id:category.value,model:text(model)||null,
      sku:text(sku)||null,status:publication.value,price_mode:mode.value,price:number(price),promotional_price:number(promotion),
      vat_included:vat.value===''?null:vat.value==='true',stock_quantity:number(stock),availability:text(availability)||null,
      featured:featured.checked,display_order:number(order)||0,data:{...data,brand:text(brand),manufacturer:text(manufacturer),
        shortDescription:text(summary),description:text(description),specs,variants:variants(),colours:text(colours).split(',').map(colour=>colour.trim()).filter(Boolean),images:images(),videoUrl:text(video),warranty:text(warranty),
        financing:text(finance),deliveryInfo:text(deliveryInfo),keyFeatures:text(benefits).split('\n').map(line=>line.trim()).filter(Boolean),
        documentation:text(doc).split('\n').map(line=>line.trim()).filter(Boolean).map(url=>data.documentation?.find(item=>item.url===url)||{url,label:'Consultar documento'}),
        seoTitle:text(seoTitle),seoDescription:text(seoDescription)}};
  }
  const preview=element('section',null,form);
  preview.className='editor-preview';
  preview.hidden=true;
  preview.tabIndex=-1;
  const previewTools=toolbar(preview);
  const previewSize=field(previewTools,'Formato','desktop','text',{desktop:'Computador',mobile:'Telemóvel'});
  const frame=element('iframe',null,preview);frame.title='Pré-visualização da ficha pública';frame.setAttribute('sandbox','');
  previewSize.onchange=()=>{frame.dataset.size=previewSize.value;};
  const message=element('p',null,preview);message.setAttribute('role','status');
  let version=0,timer;
  async function renderPreview() {
    if(preview.hidden) return;
    const request=++version;
    try {
      const draft=collect();
      if(!draft.name || !draft.category_id) throw new Error('Dê um nome ao produto e selecione a categoria.');
      message.textContent='A atualizar a pré-visualização…';
      const {data:{session}}=await db.auth.getSession();
      if(!session) throw new Error('Inicie sessão para ver a pré-visualização.');
      const response=await fetch('/admin/product-preview',{method:'POST',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify(draft)});
      if(!response.ok) throw new Error('Não foi possível gerar a ficha pública.');
      const html=await response.text();
      if(request!==version || !preview.isConnected || preview.hidden) return;
      frame.srcdoc=html;
      message.textContent='Pré-visualização da versão em edição.';
    } catch(error) {
      if(request!==version || preview.hidden) return;
      frame.removeAttribute('srcdoc');message.textContent=error.message;
    }
  }
  form.addEventListener('input',()=>{
    if(preview.hidden) return;
    clearTimeout(timer);version++;timer=setTimeout(renderPreview,420);
  });
  form.addEventListener('luzion:image-change',()=>{if(!preview.hidden) void renderPreview();});
  const actions=element('div',null,form);
  actions.className='editor-actions';
  element('span',dirty?'Alterações por guardar':'Sem alterações por guardar',actions).className='save-state';
  const previewButton=button('Pré-visualizar ficha',actions,async()=>{
    preview.hidden=!preview.hidden;
    previewButton.textContent=preview.hidden?'Pré-visualizar ficha':'Fechar pré-visualização';
    if(!preview.hidden) {preview.focus();await renderPreview();}
  });
  const saveButton=submitButton(form,'Guardar produto',async()=>{
    const product=collect(true);
    const existingStatus=source&&!duplicate?source.status:null;
    if(product.status==='published' && !confirm('Guardar e disponibilizar esta ficha no catálogo?')) return;
    if(existingStatus==='published' && product.status!=='published' && !confirm('Retirar esta ficha do catálogo público?')) return;
    await query(db.rpc('cms_save_product_form',{p_data:product,p_expected:source&&!duplicate?source.updated_at:null,p_cost:number(purchaseCost)}));
    done();await productsPage();
  },actions);
  function updateSaveLabel() {
    saveButton.textContent={
      draft:'Guardar rascunho',
      published:source?.status==='published'&&!duplicate?'Guardar e publicar alterações':'Publicar produto',
      archived:'Guardar como arquivado'
    }[publication.value];
  }
  publication.addEventListener('change',updateSaveLabel);
  updateSaveLabel();
}

async function derivative(bitmap,max) {
  const scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));
  canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.84));
  if(blob?.type!=='image/webp' || blob.size>3000000) throw new Error('Não foi possível otimizar esta fotografia.');
  return blob;
}
async function uploadImage(file,progress=()=>{}) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>12000000) throw new Error('Selecione uma fotografia JPEG, PNG ou WebP até 12 MB.');
  const bitmap=await createImageBitmap(file);
  let display,thumb;
  try {
    if(bitmap.width*bitmap.height>40000000) throw new Error('A fotografia excede 40 megapíxeis.');
    [display,thumb]=await Promise.all([derivative(bitmap,1600),derivative(bitmap,360)]);
  } finally {bitmap.close();}
  const id=crypto.randomUUID();
  const original=id+'/original.'+{'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type];
  const storagePath=id+'/display.webp';
  const thumbnailPath=id+'/thumb.webp';
  progress('A enviar o ficheiro original…');
  await query(db.storage.from('luzion-originals').upload(original,file,{contentType:file.type}));
  progress('A enviar as versões WebP…');
  await query(db.storage.from('luzion-derivatives').upload(storagePath,display,{contentType:'image/webp'}));
  await query(db.storage.from('luzion-derivatives').upload(thumbnailPath,thumb,{contentType:'image/webp'}));
  const alt=file.name.replace(/\.[^.]+$/,'').replace(/[-_]/g,' ').trim().slice(0,250) || 'Fotografia do produto';
  await query(db.from('cms_media').insert({id,original_path:original,display_path:storagePath,thumbnail_path:thumbnailPath,alt}));
  return {storagePath,thumbnailPath,alt,kind:'studio',preview:URL.createObjectURL(display)};
}
async function selectMedia(onSelect) {
  dialogTitle('Selecionar da biblioteca');
  const input=field(dialogContent,'Pesquisar pelo texto alternativo','','search');
  const results=element('div',null,dialogContent);results.className='stock-grid';
  let version=0,timer;
  async function paint() {
    const request=++version;
    results.replaceChildren();element('p','A carregar fotografias…',results);
    try {
      let operation=db.from('cms_media').select('id,display_path,thumbnail_path,alt').order('created_at',{ascending:false}).limit(14);
      if(text(input)) operation=operation.ilike('alt','%'+text(input).replace(/[\\%_]/g,'\\$&')+'%');
      const entries=await query(operation);
      if(request!==version || !dialog.open) return;
      results.replaceChildren();
      if(!entries.length) element('p','Nenhuma fotografia encontrada. Pode carregar uma fotografia diretamente no editor.',results);
      for(const entry of entries) {
        const choose=button(entry.alt,results,async()=>{dialog.close();await onSelect(entry);});
        choose.className='media-picker-item';
        const thumb=element('img',null);thumb.alt='';thumb.loading='lazy';choose.prepend(thumb);
        void db.storage.from('luzion-derivatives').createSignedUrl(entry.thumbnail_path,180).then(result=>{
          if(result.data && thumb.isConnected) thumb.src=result.data.signedUrl;
        });
      }
    } catch {if(request===version) {results.replaceChildren();element('p','Não foi possível consultar a biblioteca.',results);}}
  }
  input.oninput=()=>{clearTimeout(timer);version++;timer=setTimeout(paint,220);};
  await paint();
}

async function imageEditor(parent,initial,{library=false,onUpload}={}) {
  const images=structuredClone(initial);
  const area=element('div',null,parent);
  area.className='drop';
  const input=field(area,'Adicionar fotografias (ou arraste os ficheiros)','','file');
  input.multiple=true;
  input.accept='image/jpeg,image/png,image/webp';
  const progress=element('p',null,area);progress.setAttribute('role','status');
  const stateChanged=()=>{
    if(!library) {
      markDirty();
      parent.dispatchEvent(new CustomEvent('luzion:image-change',{bubbles:true}));
    }
  };
  const grid=element('div',null,parent);
  grid.className='image-editor-grid';
  if(!library) button('Escolher da biblioteca',area,()=>selectMedia(async entry=>{
    if(images.some(item=>item.storagePath===entry.display_path)) throw new Error('Esta fotografia já está na ficha.');
    images.push({storagePath:entry.display_path,thumbnailPath:entry.thumbnail_path,alt:entry.alt,kind:'studio'});
    stateChanged();await paint();
  }));
  const kinds={studio:'Estúdio',front:'Frente',rear:'Traseira',side:'Lateral',angle:'Três quartos',interior:'Interior',detail:'Pormenor',lifestyle:'Em utilização'};
  async function paint() {
    grid.replaceChildren();
    for(const [index,image] of images.entries()) {
      const figure=element('figure',null,grid);
      const img=element('img',null,figure);
      img.alt=image.alt;
      if(image.preview || image.src) img.src=image.preview || image.src;
      else if(image.storagePath) {
        const {data}=await db.storage.from('luzion-derivatives').createSignedUrl(image.thumbnailPath || image.storagePath,300);
        if(data) img.src=data.signedUrl;
      }
      const alt=field(figure,'Texto alternativo',image.alt);
      alt.required=true; alt.maxLength=250;
      alt.oninput=()=>{image.alt=text(alt);};
      const kind=field(figure,'Vista',image.kind || 'studio','text',kinds);
      kind.onchange=()=>{image.kind=kind.value;};
      const scale=field(figure,'Escala de apresentação (%)',image.scale || 100,'number');
      scale.min='60';scale.max='100';
      scale.onchange=()=>{image.scale=number(scale);};
      const fit=field(figure,'Enquadramento',image.fit || 'contain','text',{contain:'Mostrar fotografia completa',cover:'Preencher com recorte'});
      const x=field(figure,'Posição horizontal (%)',image.x ?? 50,'number');
      const y=field(figure,'Posição vertical (%)',image.y ?? 50,'number');
      for(const control of [x,y]) {control.min='0';control.max='100';control.step='10';}
      function updateCrop() {
        image.fit=fit.value;image.x=number(x) ?? 50;image.y=number(y) ?? 50;
        img.style.objectFit=image.fit;img.style.objectPosition=image.x+'% '+image.y+'%';
      }
      for(const control of [fit,x,y]) control.addEventListener('input',updateCrop);
      updateCrop();
      if(index) button('Definir como principal',figure,async()=>{images.unshift(images.splice(index,1)[0]);stateChanged();await paint();});
      else element('p','Imagem principal',figure);
      if(index) button('Mover para cima',figure,async()=>{[images[index-1],images[index]]=[image,images[index-1]];stateChanged();await paint();});
      if(index<images.length-1) button('Mover para baixo',figure,async()=>{[images[index+1],images[index]]=[image,images[index+1]];stateChanged();await paint();});
      const replace=field(figure,'Substituir fotografia','','file');replace.accept=input.accept;
      replace.onchange=async()=>{
        const file=replace.files[0];if(!file) return;
        replace.disabled=true;
        try {
          const next=await uploadImage(file,label=>{progress.textContent=label;});
          images[index]={...image,...next,alt:image.alt || next.alt};
          if(image.preview) URL.revokeObjectURL(image.preview);
          progress.textContent='Fotografia substituída na ficha.';stateChanged();await paint();
        } catch(error){announce(error.message,'error');}
        finally{replace.disabled=false;}
      };
      button('Retirar da ficha',figure,async()=>{if(image.preview) URL.revokeObjectURL(image.preview);images.splice(index,1);stateChanged();await paint();});
    }
  }
  async function add(files) {
    input.disabled=true;
    try {
      for(const [index,file] of files.entries()) {
        progress.textContent='A preparar '+(index+1)+' de '+files.length+' fotografias…';
        const uploaded=await uploadImage(file,label=>{progress.textContent=(index+1)+' de '+files.length+' · '+label;});
        if(library) URL.revokeObjectURL(uploaded.preview);
        else {images.push(uploaded);stateChanged();}
      }
      progress.textContent=files.length===1?'Fotografia carregada.':files.length+' fotografias carregadas.';
      if(onUpload) await onUpload();
    } catch(error) {announce(error.message,'error');}
    finally {input.disabled=false;input.value='';await paint();}
  }
  input.onchange=()=>add([...input.files]);
  area.ondragover=event=>event.preventDefault();
  area.ondrop=event=>{event.preventDefault();if(!input.disabled) void add([...event.dataTransfer.files]);};
  await paint();
  return ()=>images.map(({preview,...image})=>image);
}
async function categoriesPage() {
  heading('Categorias');
  const categories=await list('cms_categories','display_order');
  const names=Object.fromEntries(categories.map(item=>[item.id,item.name]));
  const chooser=field(toolbar(),'Categoria superior','','text',{'':'Categorias principais',...names});
  const area=element('div',null,main);
  let version=0;
  const siblings=()=>categories.filter(item=>item.parent_id===(chooser.value||null)).sort((a,b)=>a.display_order-b.display_order || a.name.localeCompare(b.name,'pt'));
  async function reorder(item,target) {
    const records=siblings().filter(category=>category.id!==item.id);
    records.splice(target,0,item);
    await query(db.rpc('cms_reorder_categories',{p_ids:records.map(category=>category.id)}));
    records.forEach((category,index)=>{category.display_order=index*10;});
    done('Ordem atualizada.');await paint();
  }
  async function paint() {
    const request=++version;
    const items=siblings();
    area.replaceChildren();
    const grid=element('div',null,area);grid.className='stock-grid';
    addCard(grid,'Adicionar categoria',()=>edit(null,false,chooser.value));
    let stats=[];
    for(let offset=0;offset<items.length;offset+=50) {
      const data=await query(db.rpc('cms_catalogue_metrics',{p_categories:items.slice(offset,offset+50).map(item=>item.id)}));
      stats=stats.concat(data.categories);
    }
    if(request!==version || !area.isConnected) return;
    const metrics=new Map(stats.map(item=>[item.id,item]));
    let dragged=null;
    for(const [index,item] of items.entries()) {
      const card=element('article',null,grid);card.className='stock-card';
      card.ondragover=event=>{if(dragged) event.preventDefault();};
      card.ondrop=event=>{
        event.preventDefault();
        if(dragged && dragged!==item) void reorder(dragged,index).catch(error=>announce(error.message,'error'));
      };
      const photo=element('img',null,card);photo.className='stock-card-image';photo.alt=item.data.imageAlt || '';
      photo.src=item.data.image?.startsWith('/assets/')?item.data.image:'/assets/site/product-fallback.svg';
      if(item.data.imageStoragePath) void db.storage.from('luzion-derivatives').createSignedUrl(item.data.imageStoragePath,300).then(result=>{
        if(result.data && photo.isConnected) photo.src=result.data.signedUrl;
      });
      photo.addEventListener('error',()=>{photo.src='/assets/site/product-fallback.svg';},{once:true});
      const details=element('div',null,card);details.className='stock-card-body';
      const name=element('h2',item.name,details);name.draggable=true;
      name.ondragstart=event=>{dragged=item;event.dataTransfer.setData('text/plain',item.id);event.dataTransfer.effectAllowed='move';};
      name.ondragend=()=>{dragged=null;};
      element('p',item.data.description,details);
      element('p',status[item.status]+' · '+(item.navigation?'No menu':'Fora do menu')+' · Ordem '+item.display_order,details);
      const numbers=metrics.get(item.id);
      if(numbers) element('p',numbers.products+' produto(s) direto(s) · '+numbers.views+' vistas · '+numbers.leads+' pedidos (30 dias)',details);
      const actions=toolbar(details);
      button('Editar',actions,()=>edit(item),true);
      button('Duplicar',actions,()=>edit(item,true));
      button(item.status==='published'?'Retirar do site':'Publicar',actions,()=>change(item,item.status==='published'?'draft':'published'));
      if(item.status!=='archived') button('Arquivar',actions,()=>change(item,'archived'));
      if(index>0) button('Subir',actions,()=>reorder(item,index-1));
      if(index<items.length-1) button('Descer',actions,()=>reorder(item,index+1));
      button('Ver subcategorias',actions,()=>{chooser.value=item.id;return paint();});
    }
  }
  async function change(item,next) {
    if(!confirm(next==='published'?'Publicar esta categoria?':'Ocultar esta categoria e os produtos associados?')) return;
    await query(db.from('cms_categories').update({status:next}).eq('id',item.id).eq('status',item.status).select('id').single());
    item.status=next;done('Categoria atualizada.');await paint();
  }
  chooser.onchange=()=>paint().catch(error=>announce(error.message,'error'));
  await paint();
  async function edit(item,duplicate=false,parentId='') {
    heading(item?'Editar '+item.name:'Nova categoria');
    const form=panel('Dados da categoria');
    const name=field(form,'Nome',duplicate?'':item?.name);name.required=true;
    const slug=field(form,'Endereço',duplicate?'':item?.slug);slug.readOnly=Boolean(item && !duplicate);
    const parent=field(form,'Categoria superior',item?.parent_id || parentId,'text',{'':'Nenhuma',...names});
    parent.disabled=Boolean(item && !duplicate);
    const description=field(form,'Descrição',item?.data.description,'textarea');
    const template=field(form,'Modelo de especificações',item?.template_id || '','text',{'':'Utilizar modelo da categoria principal',...names});
    const image=field(form,'Caminho da fotografia',item?.data.image);
    const alt=field(form,'Texto alternativo da fotografia',item?.data.imageAlt);
    const categoryImage=await imageEditor(group(form,'Fotografia de categoria'),item?.data.imageStoragePath ? [{storagePath:item.data.imageStoragePath,alt:item.data.imageAlt}] : []);

    const seoTitle=field(form,'Título SEO',item?.data.seoTitle);
    const seoDescription=field(form,'Descrição SEO',item?.data.seoDescription);
    const publication=field(form,'Estado',duplicate?'draft':item?.status || 'draft','text',status);
    const navigation=field(form,'Mostrar na navegação',item?.navigation ?? true,'checkbox');
    const homepage=field(form,'Mostrar na página inicial',item?.homepage,'checkbox');
    const order=field(form,'Ordem',item?.display_order || 0,'number');
    submitButton(form,'Guardar categoria',async()=>{
      const address=validatedSlug(text(slug)||slugify(text(name)));
      if(publication.value==='published'&&!confirm('Publicar esta categoria no site?')) return;
      if(!duplicate && item?.status==='published'&&publication.value!=='published'&&!confirm('Ocultar esta categoria, as subcategorias e os produtos associados?')) return;
      const payload={id:!duplicate && item?item.id:(parent.value?parent.value+'-':'')+address,slug:address,name:text(name),parent_id:parent.value || null,
        template_id:template.value || null,status:publication.value,navigation:navigation.checked,homepage:homepage.checked,display_order:number(order)||0,
        data:{...item?.data,description:text(description),image:text(image),imageStoragePath:categoryImage()[0]?.storagePath || null,imageAlt:categoryImage()[0]?.alt || text(alt),seoTitle:text(seoTitle),seoDescription:text(seoDescription)}};
      const operation=item && !duplicate?db.from('cms_categories').update(payload).eq('id',item.id):db.from('cms_categories').insert(payload);
      await query(operation.select('id').single());
      done();await categoriesPage();
    });
  }
}
async function specificationsPage() {
  heading('Especificações');
  const [categories,definitions]=await Promise.all([list('cms_categories','name'),list('cms_specifications','label')]);
  const names=Object.fromEntries(categories.map(item=>[item.id,item.name]));
  const table=makeTable(['Campo','Modelo de categoria','Tipo','Unidade','Ações'],main);
  button('Nova especificação',main,()=>edit(null),true);
  for(const item of definitions) {
    const tr=row(table,[item.label,names[item.category_id],item.value_type,item.unit]);
    button('Editar',element('td',null,tr),()=>edit(item));
  }
  function edit(item) {
    heading('Editar especificação');
    const form=panel('Campo técnico');
    const category=field(form,'Modelo de categoria',item?.category_id || categories[0]?.id,'text',names);category.disabled=Boolean(item);
    const label=field(form,'Designação',item?.label);label.required=true;
    const id=field(form,'Identificador',item?.key);id.readOnly=Boolean(item);
    const group=field(form,'Grupo',item?.group_name || 'Características');
    const type=field(form,'Tipo de valor',item?.value_type || 'text','text',
      {text:'Texto',integer:'Número inteiro',decimal:'Número decimal',boolean:'Sim/Não',choice:'Lista de opções',range:'Intervalo',multiple:'Vários valores'});
    type.disabled=Boolean(item);
    const unit=field(form,'Unidade',item?.unit);
    const choices=field(form,'Opções separadas por vírgula',item?.choices.join(', '));
    const order=field(form,'Ordem',item?.display_order || 0,'number');
    const required=field(form,'Obrigatória para publicação',item?.required,'checkbox');
    const filterable=field(form,'Disponível como filtro',item?.filterable,'checkbox');
    const comparable=field(form,'Disponível para comparação',item?.comparable ?? true,'checkbox');
    const card=field(form,'Mostrar no cartão',item?.card,'checkbox');
    submitButton(form,'Guardar especificação',async()=>{
      const key=text(id)||slugify(text(label)).replaceAll('-','_');
      if(!/^[a-zA-Z][a-zA-Z0-9_]{0,79}$/.test(key)) throw new Error('Identificador de campo inválido.');
      await save('cms_specifications',{category_id:category.value,key,label:text(label),group_name:text(group),value_type:type.value,unit:text(unit),
        choices:text(choices).split(',').map(part=>part.trim()).filter(Boolean),display_order:number(order)||0,required:required.checked,
        filterable:filterable.checked,comparable:comparable.checked,card:card.checked},'category_id,key');
      done();await specificationsPage();
    });
  }
}
async function pagesPage() {
  heading('Páginas');
  const pages=await query(db.from('cms_pages').select('id,title,published').order('title'));
  const drafts=await list('cms_page_drafts');
  for(const page of pages) button(page.title,main,()=>edit(page));
  function edit(page) {
    heading(page.title);
    const data=drafts.find(item=>item.id===page.id)?.data || page.published || {};
    const form=panel('Conteúdo da página');
    const title=field(form,'Título do bloco',data.heading);
    const body=field(form,'Texto do bloco',data.body,'textarea');
    const seoTitle=field(form,'Título SEO',data.seoTitle);
    const seoDescription=field(form,'Descrição SEO',data.seoDescription);
    const heroHeading=page.id==='home'?field(form,'Título da secção inicial',data.heroHeading):null;
    const heroImage=page.id==='home'?field(form,'Caminho da imagem principal',data.heroImage):null;
    let heroStorage=data.heroImageStorage || null;
    if(heroImage) {
      button('Selecionar imagem da biblioteca',form,()=>selectMedia(entry=>{
        heroStorage=entry.display_path;heroImage.value='/media/'+entry.display_path;markDirty();
      }));
      heroImage.addEventListener('input',()=>{heroStorage=null;});
    }
    const visible=field(form,'Mostrar bloco na página',data.visible ?? true,'checkbox');
    const legal=['privacy','cookies','terms'].includes(page.id)
      ?field(form,'Substituir o conteúdo base pelos blocos publicados',data.replaceLegal,'checkbox'):null;
    const blocks=structuredClone(Array.isArray(data.blocks)?data.blocks:[]);
    let blockEditors=[];
    {
      const box=group(form,'Blocos de conteúdo');
      const entries=element('div',null,box);
      function currentBlocks() {return blockEditors.map(editor=>editor());}
      function paintBlocks() {
        entries.replaceChildren();blockEditors=[];
        for(const [index,block] of blocks.entries()) {
          const item=group(entries,'Bloco '+(index+1));
          const kind=field(item,'Tipo',block.kind || 'text','text',{text:'Texto',banner:'Destaque promocional',faq:'Pergunta frequente',financing:'Financiamento'});
          const name=field(item,'Título',block.title);
          const copy=field(item,'Texto',block.body,'textarea');
          const label=field(item,'Texto da ligação (opcional)',block.linkLabel);
          const path=field(item,'Destino da ligação (opcional)',block.linkPath);
          const shown=field(item,'Visível',block.visible ?? true,'checkbox');
          blockEditors.push(()=>({kind:kind.value,title:text(name),body:text(copy),linkLabel:text(label),linkPath:text(path),visible:shown.checked}));
          const change=(offset,remove=false)=>{
            const updated=currentBlocks();
            if(remove) updated.splice(index,1);
            else [updated[index+offset],updated[index]]=[updated[index],updated[index+offset]];
            blocks.splice(0,blocks.length,...updated);markDirty();paintBlocks();
          };
          if(index) button('Subir bloco',item,()=>change(-1));
          if(index<blocks.length-1) button('Descer bloco',item,()=>change(1));
          button('Retirar bloco',item,()=>change(0,true));
        }
      }
      button('Adicionar bloco',box,()=>{
        const updated=currentBlocks();blocks.splice(0,blocks.length,...updated,{kind:'text'});markDirty();paintBlocks();
      });
      paintBlocks();
    }
    const collect=()=>({...data,seoTitle:text(seoTitle),seoDescription:text(seoDescription),
      heading:text(title),body:text(body),visible:visible.checked,blocks:blockEditors.map(editor=>editor()),
      ...(legal?{replaceLegal:legal.checked}:{}),
      ...(heroHeading?{heroHeading:text(heroHeading),heroImage:text(heroImage),heroImageStorage:heroStorage}:{})});
    button('Pré-visualizar conteúdo',toolbar(form),()=>{
      const values=collect();
      if(values.replaceLegal && !values.blocks.some(block=>block.visible && block.body)) throw new Error('Adicione pelo menos um bloco de texto visível antes de substituir a página legal.');
      dialogTitle('Pré-visualização — '+page.title);
      if(values.heroHeading) element('h3',values.heroHeading,dialogContent);
      for(const block of [{title:values.heading,body:values.body,visible:values.visible},...values.blocks]) {
        if(!block.visible || (!block.title && !block.body)) continue;
        const content=element('section',null,dialogContent);content.className='panel';
        element('h3',block.title,content);element('p',block.body,content);
        if(block.linkLabel) element('small',block.linkLabel+' · '+block.linkPath,content);
      }
    });
    button('Guardar rascunho',form,async()=>{await save('cms_page_drafts',{id:page.id,data:collect()});done();});
    if(canManage()) submitButton(form,'Publicar página',async()=>{
      if(!confirm('Publicar este conteúdo?')) return;
      const published=collect();
      await query(db.from('cms_pages').update({published}).eq('id',page.id).select('id').single());
      page.published=published;
      done();
    });
  }
}
function csvCell(value) {
  const safe=String(value??'').replace(/^[\s\u0000-\u001f]*[=+@-]/u, match=>"'"+match);
  return '"'+safe.replaceAll('"','""')+'"';
}
function downloadCsv(filename,headers,rows) {
  const content=[headers,...rows].map(items=>items.map(csvCell).join(',')).join('\r\n');
  const blob=URL.createObjectURL(new Blob(['\ufeff',content],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=blob;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(blob),1000);
}
async function enquiriesPage(initialCode='') {
  heading('Contactos comerciais');
  const commands=toolbar();
  button('Adicionar contacto',commands,commerce.manualLead,true);
  const controls=element('div',null,main);controls.className='list-controls';
  const search=field(controls,'Pesquisar contactos','','search');
  search.placeholder='Nome, email, empresa ou telefone';
  const filter=field(controls,'Estado','','text',{'':'Todos',...stage});
  const display=field(controls,'Vista','table','text',{table:'Tabela',board:'Quadro de seguimento'});
  const due=field(controls,'Seguimento até hoje',false,'checkbox');
  const advanced=element('details',null,main);advanced.open=Boolean(initialCode);element('summary','Filtros de referência',advanced);
  const filters=element('div',null,advanced);filters.className='list-controls';
  const [people,products,categories,campaigns]=await Promise.all([canManage()?list('cms_users'):[],list('cms_products','name'),
    list('cms_categories','name'),list('cms_campaigns','name')]);
  const selections=items=>({'':'Todos',...Object.fromEntries(items.map(item=>[item.id,item.name]))});
  const refCode=field(filters,'Código de referência',typeof initialCode==='string'?initialCode:'');
  const affiliate=field(filters,'Nome do parceiro');
  const product=field(filters,'Produto','','text',selections(products));
  const category=field(filters,'Categoria','','text',selections(categories));
  const campaign=field(filters,'Campanha','','text',selections(campaigns));
  const employee=field(filters,'Colaborador','','text',selections(people.map(person=>({id:person.user_id,name:person.display_name || person.user_id.slice(0,8)}))));
  const from=field(filters,'Recebido desde','','date'),until=field(filters,'Recebido até','','date');
  const result=element('p',null,main);result.setAttribute('role','status');
  const content=element('div',null,main);
  const params=page=>({p_search:text(search),p_stage:filter.value||null,p_page:page,p_due:due.checked,p_filters:{
    code:text(refCode)||null,affiliate:text(affiliate)||null,product:product.value||null,category:category.value||null,
    campaign:campaign.value||null,employee:employee.value||null,from:from.value||null,until:until.value||null
  }});
  let version=0,timer;
  async function paint(page=0) {
    const request=++version;
    result.textContent='A carregar contactos…';content.replaceChildren();
    try {
      const {items,total}=await query(db.rpc('cms_search_referral_leads',params(page)));
      if(request!==version || !content.isConnected) return;
      result.textContent=total===1?'1 contacto encontrado':total+' contactos encontrados';
      if(!items.length) {element('p','Sem contactos para os filtros atuais.',content);return;}
      if(display.value==='board') {
        const board=element('div',null,content);board.className='lead-board';board.tabIndex=0;
        board.setAttribute('aria-label','Quadro de contactos nesta página');
        for(const [key,label] of Object.entries(stage)) {
          if(filter.value && filter.value!==key) continue;
          const lane=element('section',null,board);lane.className='panel';element('h2',label,lane);
          const matches=items.filter(item=>item.status===key);
          for(const item of matches) {
            const card=element('article',null,lane);
            button(item.name,card,()=>edit(item.id));
            if(item.code)element('p',item.affiliate+' · '+item.code,card);
            if(item.follow_up) element('p','Seguimento '+item.follow_up,card);
          }
          if(!matches.length) element('p','Sem contactos nesta página.',lane);
        }
      } else {
        const table=makeTable(['Nome','Email','Telefone','Estado','Referência','Seguimento','Ações'],content);
        for(const item of items) {
          const tr=row(table,[item.name,item.email,item.phone,stage[item.status],item.code?item.affiliate+' · '+item.code:'—',item.follow_up || '—']);
          button('Abrir contacto',element('td',null,tr),()=>edit(item.id));
        }
      }
      const pages=toolbar(content);
      if(page>0) button('Anterior',pages,()=>paint(page-1));
      element('span','Página '+(page+1)+' de '+Math.ceil(total/25),pages);
      if((page+1)*25<total) button('Seguinte',pages,()=>paint(page+1));
    } catch {
      if(request!==version || !content.isConnected) return;
      result.textContent='Não foi possível carregar contactos. Confirme se as migrações comerciais estão instaladas.';
      button('Tentar novamente',content,()=>paint(page));
    }
  }
  async function edit(id) {
    const [item,users,activity,campaigns,attribution]=await Promise.all([
      query(db.from('cms_enquiries').select().eq('id',id).single()),
      canManage()?list('cms_users'):[],
      query(db.from('cms_lead_activity').select('event,stage,occurred_at').eq('lead_id',id).order('occurred_at',{ascending:false}).limit(50)),
      canManage()?query(db.from('cms_campaigns').select('id,name,archived').order('name').limit(500)):[],
      db.rpc('cms_lead_referral',{p_id:id})
    ]);
    heading(item.name);
    const whatsappNumber=String(item.phone || '').replace(/^\+/,'');
    if(item.source==='whatsapp' && /^\d{7,15}$/.test(whatsappNumber)) {
      const actions=toolbar();
      const link=element('a','Abrir conversa no WhatsApp ↗',actions);
      link.href='https://wa.me/'+whatsappNumber;link.target='_blank';link.rel='noopener noreferrer';
      if(item.details?.whatsapp_assistant===true) button('Retomar assistente',actions,async()=>{
        if(!confirm('Reativar as respostas automáticas para futuras mensagens deste contacto?')) return;
        await query(db.rpc('cms_resume_whatsapp_assistant',{p_enquiry:item.id}));
        done('O assistente voltará a responder às próximas mensagens.');
      });
    }
    if(canManage()) button('Registar venda deste contacto',toolbar(),async()=>{
      if(!requireClean()) return;
      await openArea({...areas.get('Vendas'),action:()=>commerce.sales(item)});
    });
    const form=panel('Pedido comercial');
    const contact=element('dl',null,form);contact.className='details-list';
    for(const [label,value] of [['Email',item.email],['Telefone',item.phone],['Empresa',item.company]]) {
      if(!value) continue;
      element('dt',label,contact);element('dd',value,contact);
    }
    element('p',item.message,form);
    element('p','Origem: '+item.source,form);
    if(attribution.data?.code) {
      element('p','Referência: '+attribution.data.code+' · '+attribution.data.affiliate,form);
      if(attribution.data.date)element('p','Atribuição: '+new Date(attribution.data.date).toLocaleString('pt-PT',{timeZone:'Europe/Lisbon'}),form);
    }
    if(item.customer_id)element('p','Conta do cliente: '+item.customer_id,form);
    else if(item.email)button('Ligar conta por email verificado',form,async()=>{
      if(!confirm('Confirmas que este pedido pertence ao titular do email indicado?'))return;
      await query(db.rpc('cms_link_customer_enquiry',{p_lead:id}));
      done('Conta ligada.');await edit(id);
    });
    const detailLabels={tipo_pedido:'Tipo de pedido',purchase_timing:'Prazo indicado'};
    for(const [key,value] of Object.entries(item.details || {})) if(value && key!=='whatsapp_assistant') element('p',(detailLabels[key] || key)+': '+value,form);
    const state=field(form,'Estado',item.status,'text',stage);
    const notes=field(form,'Notas internas',item.notes,'textarea');
    const follow=field(form,'Próximo contacto',item.follow_up,'date');
    const assigned=canManage()?field(form,'Colaborador',item.assigned_to || '','text',{'':'Sem atribuição',...Object.fromEntries(users.filter(user=>user.enabled || user.user_id===item.assigned_to).map(user=>[user.user_id,user.display_name || roles[user.role]+' · '+user.user_id.slice(0,8)]))}):null;
    const campaign=canManage()?field(form,'Campanha',item.campaign_id || '','text',{'':'Sem campanha',...Object.fromEntries(
      campaigns.filter(entry=>!entry.archived || entry.id===item.campaign_id).map(entry=>[entry.id,entry.name]))}):null;
    const estimate=canManage()?field(form,'Valor estimado (€)',item.estimated_value,'number'):null;
    if(estimate){estimate.min='0';estimate.step='.01';}
    submitButton(form,'Guardar contacto',async()=>{
      const updates={status:state.value,notes:text(notes),follow_up:follow.value || null};
      if(assigned) await query(db.from('cms_enquiries').update({...updates,assigned_to:assigned.value || null,
        campaign_id:campaign.value || null,estimated_value:number(estimate)}).eq('id',item.id).select().single());
      else await query(db.rpc('cms_update_assigned_enquiry',{enquiry_id:item.id,new_status:updates.status,new_notes:updates.notes,new_follow_up:updates.follow_up}));
      done();await enquiriesPage();
    });
    if(canManage()) {
      const review=panel('Rever atribuição de referência');
      const code=field(review,'Código de referência',attribution.data?.code || '');code.maxLength=40;
      const reference=field(review,'Referência recebida no WhatsApp',attribution.data?.reference || '');reference.maxLength=36;
      const reason=field(review,'Motivo da alteração');reason.required=true;reason.minLength=3;reason.maxLength=500;
      submitButton(review,'Guardar atribuição',async()=>{
        if(!confirm('Confirmar esta atribuição comercial?'))return;
        await query(db.rpc('cms_reassign_referral',{p_lead:id,p_code:text(code) || null,p_reference:text(reference) || null,p_reason:text(reason)}));
        done('Atribuição guardada.');await edit(id);
      });
      if(item.customer_id) {
        const documentForm=panel('Publicar documento na conta do cliente');
        const label=field(documentForm,'Título do documento');label.required=true;label.maxLength=150;
        const file=field(documentForm,'Ficheiro PDF','','file');file.accept='application/pdf';file.required=true;
        submitButton(documentForm,'Disponibilizar documento',async()=>{
          if(!confirm('Disponibilizar este documento ao titular da conta ligada?'))return;
          await uploadCommercialPdf(db,'enquiries',id,file.files[0],text(label));done('Documento disponibilizado.');await edit(id);
        });
      }
    }
    const timeline=element('section',null,main);timeline.className='panel';
    element('h2','Histórico do contacto',timeline);
    if(!activity.length) element('p','Sem alterações registadas.',timeline);
    else {
      const events={lead_created:'Contacto criado',lead_qualified:'Contacto qualificado',proposal_sent:'Proposta enviada',
        stage_changed:'Estado alterado',follow_up_changed:'Seguimento alterado',assignment_changed:'Atribuição alterada',notes_changed:'Notas atualizadas'};
      const history=makeTable(['Quando','Atividade','Estado'],timeline);
      for(const entry of activity) row(history,[new Date(entry.occurred_at).toLocaleString('pt-PT',{timeZone:'Europe/Lisbon'}),
        events[entry.event],stage[entry.stage]]);
    }
  }
  if(canManage()) button('Exportar resultados CSV',commands,async()=>{
    const entries=[];
    const criteria=params(0);
    for(let page=0;;page++) {
      const {items,total}=await query(db.rpc('cms_search_referral_leads',{...criteria,p_page:page}));
      entries.push(...items);
      if(entries.length>=total || items.length<25) break;
    }
    downloadCsv('contactos-luzion.csv',['Nome','Email','Telefone','Empresa','Origem','Estado','Parceiro','Código','Recebido','Seguimento'],
      entries.map(item=>[item.name,item.email,item.phone,item.company,item.source,stage[item.status],item.affiliate,item.code,item.created_at,item.follow_up]));
  });
  search.oninput=()=>{version++;clearTimeout(timer);timer=setTimeout(paint,220);};
  for(const control of [filter,display,due,refCode,affiliate,product,category,campaign,employee,from,until]) control.onchange=()=>{clearTimeout(timer);void paint();};
  void paint();
}
async function mediaPage() {
  heading('Multimédia');
  const form=panel('Biblioteca de fotografias');
  form.oninput=null;
  const search=field(toolbar(),'Pesquisar fotografias','','search');
  const results=element('div',null,main);
  let version=0,timer;
  async function paint(page=0) {
    const request=++version;
    results.replaceChildren();
    let operation=db.from('cms_media').select('*',{count:'exact'}).order('created_at',{ascending:false}).order('id');
    if(text(search)) operation=operation.ilike('alt','%'+text(search).replace(/[\\%_]/g,'\\$&')+'%');
    const {data:media,count,error}=await operation.range(page*20,page*20+19);
    if(request!==version || !results.isConnected) return;
    if(error) {element('p','Não foi possível carregar a biblioteca.',results);return;}
    if(!media.length) {element('p','Não existem fotografias nesta pesquisa.',results);return;}
    const grid=element('div',null,results);grid.className='stock-grid';
    const {data:urls}=await db.storage.from('luzion-derivatives').createSignedUrls(media.map(item=>item.thumbnail_path),300);
    if(request!==version || !results.isConnected) return;
    const images=new Map((urls || []).map(item=>[item.path,item.signedUrl]));
    for(const item of media) {
      const card=element('article',null,grid);card.className='stock-card';
      const picture=element('img',null,card);picture.className='stock-card-image';picture.alt=item.alt;
      picture.src=images.get(item.thumbnail_path) || '/assets/site/product-fallback.svg';
      const detail=element('div',null,card);detail.className='stock-card-body';
      element('h2',item.alt,detail);
      element('p',new Date(item.created_at).toLocaleDateString('pt-PT'),detail);
      button('Descarregar original',detail,async()=>{
        const result=await query(db.storage.from('luzion-originals').createSignedUrl(item.original_path,60,{download:true}));
        location.assign(result.signedUrl);
      });
      if(canManage()) button('Editar texto alternativo',detail,()=>{
        dialogTitle('Editar fotografia');
        const options=panel('Descrição para acessibilidade',dialogContent);options.oninput=null;
        const alt=field(options,'Texto alternativo',item.alt);alt.required=true;alt.maxLength=250;
        submitButton(options,'Guardar',async()=>{
          await query(db.from('cms_media').update({alt:text(alt)}).eq('id',item.id).select('id').single());
          dialog.close();done();await paint(page);
        });
      });
    }
    const pages=toolbar(results);
    if(page>0) button('Anterior',pages,()=>paint(page-1));
    if((page+1)*20<count) button('Seguinte',pages,()=>paint(page+1));
  }
  search.oninput=()=>{clearTimeout(timer);version++;timer=setTimeout(paint,220);};
  await imageEditor(form,[],{library:true,onUpload:paint});
  await paint();
}
async function partnersPage(kind) {
  heading(kind==='supplier'?'Fornecedores':'Financiamento');
  const items=await query(db.from('cms_partners').select().eq('kind',kind).order('name'));
  button('Novo registo',main,()=>edit(null),true);
  for(const item of items) button(item.name,main,()=>edit(item));
  function edit(item) {
    heading(item?.name || 'Novo parceiro');
    const form=panel('Dados comerciais privados');
    const name=field(form,'Nome',item?.name);name.required=true;
    const fields=Object.fromEntries(Object.entries({contact:'Pessoa de contacto',email:'Email',phone:'Telefone',website:'Website',lastContact:'Último contacto',notes:'Notas internas'}).map(([key,label])=>[key,field(form,label,item?.private_data[key],key==='notes'?'textarea':key==='lastContact'?'date':'text')]));
    submitButton(form,'Guardar',async()=>{
      await save('cms_partners',{id:item?.id || crypto.randomUUID(),kind,name:text(name),private_data:Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,text(input)]))});
      done();await partnersPage(kind);
    });
  }
}
async function usersPage() {
  heading('Utilizadores');
  const access=toolbar();
  button('Acesso de influenciadores',access,referrals.dashboard);
  button('Acesso de fornecedores',access,()=>openArea(areas.get('Fornecedores')));
  const users=await list('cms_users','user_id');
  const form=panel('Permissões de colaboradores');
  const id=field(form,'Email confirmado ou identificador da conta (UUID)');id.required=true;id.maxLength=254;
  const name=field(form,'Nome a apresentar');name.maxLength=120;
  const availableRoles=member.role==='super'?roles:Object.fromEntries(
    ['commercial','editor','analyst'].map(key=>[key,roles[key]]));
  const role=field(form,'Papel','editor','text',availableRoles);
  const active=field(form,'Acesso ativo',true,'checkbox');
  submitButton(form,'Guardar permissões',async()=>{
    if(!confirm('Alterar permissões desta conta?')) return;
    await query(db.rpc('cms_set_staff_access',{p_account:text(id),p_role:role.value,p_enabled:active.checked,p_name:text(name)}));
    done();await usersPage();
  });
  const table=makeTable(['Conta','Nome','Papel','Ativa','Ações'],main);
  for(const user of users) {
    const tr=row(table,[user.user_id,user.display_name || '—',roles[user.role],user.enabled?'Sim':'Não']);
    const actions=element('td',null,tr);
    if(!Object.hasOwn(availableRoles,user.role)) continue;
    button('Editar',actions,()=>{id.value=user.user_id;name.value=user.display_name || '';role.value=user.role;active.checked=user.enabled;id.focus();});
    if(user.enabled && user.user_id!==member.user_id) button('Revogar acesso',actions,async()=>{
      if(!confirm('Revogar o acesso de '+(user.display_name || user.user_id)+' ao painel?')) return;
      await query(db.rpc('cms_revoke_staff_access',{p_user:user.user_id}));
      done('Acesso revogado.');await usersPage();
    });
  }
}
async function settingsPage() {
  heading('Definições');
  const setting=await query(db.from('cms_settings').select().eq('id','business').single());
  const form=panel('Identidade e contactos');
  const labels={name:'Empresa',brand:'Marca',strapline:'Assinatura da marca',streetAddress:'Morada',postalArea:'Código postal e localidade',hours:'Horário',phone:'Telefone',phoneHref:'Telefone para ligações',email:'Email',mapCoordinates:'Coordenadas',
    whatsapp:'WhatsApp com indicativo internacional',instagram:'Ligação Instagram',facebook:'Ligação Facebook',tiktok:'Ligação TikTok',footerNote:'Texto adicional do rodapé'};
  const inputs=Object.fromEntries(Object.entries(labels).map(([key,label])=>[key,field(form,label,setting.data[key],key==='tiktok'?'url':'text')]));
  inputs.tiktok.placeholder='https://www.tiktok.com/@utilizador';
  inputs.tiktok.pattern='https://(?:www\\.)?tiktok\\.com(?:/.*)?';
  inputs.tiktok.title='Introduza a ligação HTTPS do perfil TikTok.';
  const providers=group(form,'Integrações públicas');
  element('p','Preencha apenas identificadores públicos. Tokens e chaves privadas são configurados no alojamento.',providers);
  const tags=Object.fromEntries(Object.entries(vendorFields).map(([key,[label,pattern]])=>{
    const input=field(providers,label,setting.data.integrations?.[key]);input.pattern=pattern;
    return [key,input];
  }));
  const menus=group(form,'Menu principal');
  const menu=(setting.data.mainRoutes || []).map(([path,label])=>[field(menus,'Endereço',path),field(menus,'Etiqueta',label)]);
  button('Adicionar ligação',menus,()=>{menu.push([field(menus,'Endereço','/'),field(menus,'Etiqueta')]);dirty=true;});
  submitButton(form,'Guardar definições',async()=>{
    const data={...setting.data,...Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,text(input)])),
      integrations:vendorConfig(Object.fromEntries(Object.entries(tags).map(([key,input])=>[key,text(input)]))),
      mainRoutes:menu.map(([path,label])=>[text(path),text(label)]).filter(([path,label])=>/^\/(?!\/)[a-z0-9/\-]*$/.test(path)&&label)};
    await query(db.from('cms_settings').update({data}).eq('id','business').select('id').single());
    done();
  });
}
async function auditPage() {
  heading('Histórico de alterações');
  const events=await query(db.from('cms_audit').select().order('id',{ascending:false}).limit(100));
  const table=makeTable(['Data','Conta','Área','Operação','Alterações'],main);
  for(const event of events) {
    const tr=row(table,[new Date(event.created_at).toLocaleString('pt-PT'),event.actor || 'Sistema',event.entity,event.operation]);
    const details=element('details',null,element('td',null,tr));element('summary','Ver valores',details);
    element('pre',JSON.stringify({anterior:event.previous,atual:event.current},null,2),details);
  }
}
async function initialize() {
  const version=++sessionVersion;
  resetNavigation();
  member=null;
  heading('A verificar a sessão…');
  if(recovering) return login();
  const {data:{user},error}=await db.auth.getUser();
  if(version !== sessionVersion) return;
  if(error && error.name!=='AuthSessionMissingError') throw error;
  if(!user) {history.replaceState(null,'','/admin/login/');return login();}
  account.hidden=false;
  member=await query(db.from('cms_users').select().eq('user_id',user.id).eq('enabled',true).maybeSingle());
  if(version !== sessionVersion) return;
  if(!member) {history.replaceState(null,'','/admin/login/');heading('Acesso por aprovar');element('p','A sua conta precisa de aprovação da Luzion antes de poder abrir a administração.',main);return;}
  preference('luzion-traffic-admin-v1','true');
  history.replaceState(null,'','/admin/');
  const groups = [
    ['Início',[['Visão geral',dashboard],...(canViewReports()?[['Analytics',commerce.intelligence]]:[]),
      ...(canManage()?[['Tráfego do site',trafficPage],['Analytics comercial',analyticsPage]]:[])]],
    ['Catálogo',canManage() || ['editor','commercial'].includes(member.role)?[
      ['Produtos',productsPage],
      ...(canManage()?[['Categorias',categoriesPage],['Inventário',commerce.inventory],['Especificações',specificationsPage]]:[]),
      ...(canEditContent()?[['Multimédia',mediaPage]]:[])
    ]:[]],
    ['Site',[...(canEditContent()?[['Páginas',pagesPage]]:[]),
      ...(canViewReports()?[['Integrações',integrationsPage]]:[])]],
    ['Comercial',[
      ...(canViewLeads()?[['Contactos comerciais',enquiriesPage]]:[]),
      ...(canManage()?[['Vendas',commerce.sales],['Campanhas',commerce.campaigns],['Financiamento',()=>partnersPage('finance')]]:[]),
      ...(canManage() || ['affiliate_manager','finance_manager'].includes(member.role)?[['Referências e parceiros',referrals.dashboard]]:[])
    ]],
    ['',canManage()?[['Fornecedores',procurement.suppliers]]:[]],
    ['Administração',[...(['super','admin'].includes(member.role)?[['Utilizadores',usersPage]]:[]),
      ...(member.role==='super'?[['Histórico de alterações',auditPage]]:[]),
      ...(canManage()?[['Definições',settingsPage]]:[])]]
  ];
  sidebar.hidden=false;
  for(const control of [globalSearch,themeToggle,sidebarToggle]) control.hidden=false;
  notifications.hidden=!canViewLeads();
  accountRole.textContent=member.display_name || roles[member.role] || 'Conta Luzion';
  for(const [title,sections] of groups) {
    if(!sections.length) continue;
    const group=element('div',null,nav); group.className='nav-group';
    if(title) element('p',title,group).className='nav-title';
    for(const [label,action] of sections) {
      const area={label,action};
      areas.set(label,area);
      area.control=button(label,group,()=>openArea(area));
      area.control.dataset.area=label;
      if(!activeArea) activeArea=area;
    }
  }
  if(['affiliate_manager','finance_manager'].includes(member.role)) await openArea(areas.get('Referências e parceiros'));
  else {activeArea.control.setAttribute('aria-current','page');await dashboard(version);}
}
function showUnavailable(error) {
  resetNavigation(); member=null;
  heading('Administração indisponível');
  announce(error.message || 'Não foi possível verificar a sessão.','error');
}
logout.onclick=async()=>{
  if(!requireClean()) return;
  try { await query(db.auth.signOut()); }
  catch(error) { feedback.textContent=error.message || 'Não foi possível terminar a sessão.'; }
};
db.auth.onAuthStateChange(event=>{
  if(event==='PASSWORD_RECOVERY') {
    sessionVersion++; recovering=true;
    resetNavigation(); member=null;
    setTimeout(login,0);
  }
  if(event==='SIGNED_OUT') {
    sessionVersion++;
    dirty=false;
    resetNavigation(); member=null;
    heading('A verificar a sessão…');
    setTimeout(()=>initialize().catch(showUnavailable),0);
  }
});
try {await initialize();} catch(error) {showUnavailable(error);}

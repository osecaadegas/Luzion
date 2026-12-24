import {conversationStatus,setConversationPaused} from '../src/services/contacts.js';
import {startLiveRefresh} from '../src/core/liveRefresh.js';
import {operatorReplyState,operatorReplyNotice} from './operator-reply-state.mjs';
import { analyticsPeriod, summariseEnquiries } from './admin.analytics.mjs';
import {productPhoto} from '../src/components/productPhoto.js';
import {groupRows} from '../src/core/collections.js';
import { vendorFields, vendorConfig } from '/assets/site/vendor-config.mjs';
import {viewSwitcher,icon,paintIcon,readPreference,writePreference} from './admin.ui.mjs';
import {getConnection} from '../src/core/supabaseClient.js';
import {createApiClient,query} from '../src/core/apiClient.js';
import {roles,permissions} from '../src/core/permissions.js';
import {createRegistry} from '../src/core/registry.js';
import {areaRoute,routeURL,crmId,productId,slugify,navigate} from '../src/core/router.js';
import {normalize,euro,todayInLisbon,formatDay,lisbonDateTime,VAT_RATE,vatAmount,withVat,withoutVat,productNetPrice,productGrossPrice} from '../src/core/formatters.js';
import {element,field,skeleton} from '../src/components/controls.js';
import {productVideos} from '../assets/site/product-videos.mjs';
import {mountLearningCapture} from '../src/modules/clientes-vendas/learning.js';
import {mountLearningReview} from '../src/modules/definicoes/learning.js';
import {renderDay} from '../src/modules/inicio/index.js';
import {quickProduct} from '../src/modules/produtos/index.js';
import {contactPreview,inlineConversationPreview,contactLinks,contactIndicators,agendaEditor,decorateContact} from '../src/modules/clientes-vendas/index.js';
import {settingsNavigation} from '../src/modules/definicoes/index.js';

const main = document.querySelector('#main');
const shell = document.querySelector('#admin-shell');
const authScreen = document.querySelector('#auth-screen');
const authContent = document.querySelector('#auth-content');
document.querySelector('#admin-font').media='all';
const drawer = document.querySelector('#navigation-drawer');
const topCrumbs = document.querySelector('#admin-crumbs');
const nav = document.querySelector('#navigation');
const tableLabels=new MutationObserver(records=>{
  const tables=new Set();
  for(const record of records)for(const node of record.addedNodes) {
    if(node.nodeType!==1)continue;
    const table=node.closest('table');
    if(table)tables.add(table);
    for(const nested of node.querySelectorAll('table'))tables.add(nested);
  }
  for(const table of tables) {
    if(!table.closest('.table-scroll') || table.closest('.lead-table'))continue;
    const headings=table.tHead?.rows[0]?.cells;
    if(!headings?.length)continue;
    table.classList.add('crm-responsive-table');
    for(const body of table.tBodies)for(const row of body.rows)
      for(const cell of row.cells)
        if(cell.colSpan===1 && headings[cell.cellIndex])cell.dataset.column=headings[cell.cellIndex].textContent;
  }
});
tableLabels.observe(document.querySelector('#main'),{childList:true,subtree:true});
const mobileNav=document.querySelector('#mobile-navigation');
const sidebar = document.querySelector('#sidebar');
const navToggle = document.querySelector('#navigation-toggle');
const accountRole = document.querySelector('#account-role');
const account = document.querySelector('#account');
const sidebarToggle = document.querySelector('#sidebar-toggle');
const themeToggle = document.querySelector('#theme-toggle');
const globalSearch = document.querySelector('#global-search');
const notifications = document.querySelector('#notifications');
const notificationCount = document.querySelector('#notification-count');
const quickCreate = document.querySelector('#quick-create');
const dialog = document.querySelector('#admin-dialog');
const dialogContent = document.querySelector('#admin-dialog-content');
const logout = document.querySelector('#logout');
const feedback = document.querySelector('#feedback');
const {db,publicOrigin,supportAssistantName}=await (async()=>{
  try {
    return await getConnection();
  } catch(error) {
    authHeading('Administração indisponível','Não foi possível estabelecer a ligação.');
    button('Tentar novamente',authContent,()=>location.reload(),true);
    throw error;
  }
})();
const salesRequest=createApiClient(db);
const loginUrl = location.origin + '/admin/login/';
let member, signedInUser, dirty = false, recovering = false, sessionVersion = 0;
let activeArea = null, openingArea = false, activeListPage = 0;
let commerce,referrals,procurement,uploadCommercialPdf;
const productFilters = {search:'',category:'',status:'',stock:'',sort:'name',...readPreference('products'),page:0};
const stage = {new:'Novo contacto',contacted:'Contactado',qualified:'Interessado',test_drive:'Test drive agendado',proposal:'Proposta enviada',finance:'Financiamento em análise',negotiation:'Negociação',won:'Venda concluída',lost:'Perdido'};
const status = {draft:'Rascunho',published:'Publicado',archived:'Arquivado'};
const priceModes = {request:'Sob consulta',fixed:'Preço fixo',from:'Desde',promotion:'Promoção',unavailable:'Indisponível'};
const {canManageSales,canManage,canReviewWhatsAppContacts,canProcure,canViewReports,canViewLeads,canEditContent,canViewPartners}=permissions(()=>member);
const registry=createRegistry();
const {areas}=registry;
registry.state.subscribe(({state})=>{
  main.dataset.workspace=state.area || '';
  if(state.loading)main.setAttribute('aria-busy','true');
  else main.removeAttribute('aria-busy');
});
registry.events.on('mounted',({root})=>root.focus({preventScroll:true}));
function button(text,parent,action,primary=false) {
  const node=element('button',text,parent);
  node.type='button';
  if(primary) node.className='primary';
  node.onclick=async () => {
    node.disabled=true;
    try { await action(); }
    catch(error) { announce(error.message || 'Não foi possível concluir a operação.', 'error'); }
    finally { node.disabled=node.getAttribute('aria-disabled')==='true'; }
  };
  return node;
}
function panel(title,parent=main) {
  const form=element('form',null,parent);
  form.onsubmit=event=>event.preventDefault();
  form.oninput=()=>markDirty();
  if(title) element('h2',title,form);
  return form;
}
function requireClean() { return !dirty || confirm('Descartar as alterações por guardar?'); }
window.addEventListener('beforeunload',event=>{if(dirty) event.preventDefault();});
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
  'Contactos comerciais':'Acompanha contactos, propostas e pedidos de financiamento.',
  'Financiamento':'Organiza os contactos e dados dos parceiros de financiamento.',
  'Fornecedores':'Consulta e atualiza os dados dos fornecedores.',
  'Utilizadores':'Gere os papéis e o acesso de cada conta.',
  'Histórico de alterações':'Consulta as alterações registadas pelo sistema.',
  'Definições':'Atualiza a identidade, os contactos e a navegação do site.'
};
function heading(title, description = areaDescriptions[title]) {
  main.replaceChildren();
  main.classList.remove('catalog-workspace');
  const header = element('div',null,main);
  header.className='page-header';
  const currentTitle=title==='Contactos comerciais'?'Clientes e vendas':title===activeArea?.label?activeArea.title:title;
  const isDetail=activeArea && currentTitle!==activeArea.title &&
    !(activeArea.label==='Contactos comerciais' && title==='Contactos comerciais') &&
    !(activeArea.label==='Encomendas' && title==='Encomendas a fornecedores') &&
    !(activeArea.label==='Início' && title==='Visão geral');
  topCrumbs.replaceChildren();
  if(member && activeArea) {
    button('Painel',topCrumbs,()=>openArea(areas.get('Visão geral'))).className='quiet';
    if(isDetail) element('span',activeArea.title,topCrumbs);
    element('span',currentTitle,topCrumbs).setAttribute('aria-current','page');
    document.title=currentTitle+' | Luzion';
  }
  if(member && isDetail) {
    const back=button('← Voltar',header,()=>backToArea(activeArea.label));
    back.className='quiet back-button';
  }
  element('h1',currentTitle,header);
  if(description) element('p',description,header);
}
function authHeading(title,description) {
  authContent.replaceChildren();
  element('h1',title,authContent);
  if(description) element('p',description,authContent);
  document.title=title+' | Luzion';
}
let feedbackTimer;
function announce(message, kind='success') {
  clearTimeout(feedbackTimer);
  if(!authScreen.hidden) {
    authContent.querySelector('.auth-message')?.remove();
    if(message) {
      const notice=element('p',message,authContent);notice.className='auth-message';notice.dataset.kind=kind;
      notice.setAttribute('role',kind==='error'?'alert':'status');
    }
    return;
  }
  feedback.dataset.kind=kind;
  feedback.textContent=message;
  if(message && kind!=='error') feedbackTimer=setTimeout(()=>{feedback.textContent='';},5200);
}
function resetNavigation() {
  closeDrawer();
  if(dialog.open) dialog.close();
  shell.hidden=true;authScreen.hidden=false;
  main.replaceChildren();nav.replaceChildren();mobileNav.replaceChildren();account.open=false;
  feedback.textContent='';notificationCount.hidden=true;
  areas.clear();
  cachedNotificationCounts={};
  registry.state.set({area:null,loading:false});
  activeArea=null;
  signedInUser=null;
  dirty=false;
}
function closeDrawer() {
  if(drawer.open) drawer.close();
  if(sidebar.parentElement===drawer) shell.prepend(sidebar);
  navToggle.setAttribute('aria-expanded','false');
}
navToggle.onclick=()=>{
  drawer.append(sidebar);drawer.showModal();
  navToggle.setAttribute('aria-expanded','true');
  document.querySelector('#drawer-close').focus();
};
drawer.addEventListener('close',()=>{if(!drawer.open)closeDrawer();});
drawer.addEventListener('click',event=>{if(event.target===drawer) closeDrawer();});
matchMedia('(min-width: 821px)').addEventListener('change',event=>{if(event.matches) closeDrawer();});
document.querySelector('#drawer-close').onclick=closeDrawer;
let renderedRoute = '';
let renderedPosition = 0;
let pendingHistory = false;
let ignoringPop = false;
function routeDetail(label,params,replace=false) {
  if(pendingHistory)return;
  const url=routeURL({...areaRoute(label),...params});
  renderedPosition=navigate(url,replace);
  renderedRoute=url;
}
function backToArea(label) {
  if(!requireClean())return;
  dirty=false;
  if(history.state?.luzion?.position>0)history.back();
  else return openArea(areas.get(label),{replace:true});
}
async function restoreRoute(replace=true) {
  if(!member || shell.hidden)return;
  const params=new URLSearchParams(location.search);
  const values=Object.fromEntries(params);
  const fallback=['affiliate_manager','finance_manager'].includes(member.role)?areas.get('Parceiros'):areas.get('Início');
  const area=[...areas.values()].find(item=>slugify(item.label)===values.vista) || fallback;
  if(!area)return;
  let action=area.action;
  if(['Clientes e vendas','Contactos comerciais'].includes(area.label)) {
    const contact=crmId.test(values.contacto || '')?values.contacto:null;
    action=values.contacto==='novo'?commerce.manualLead:()=>enquiriesPage('',contact,false,values);
  } else if(area.label==='Stock' && productId.test(values.produto || '')) {
    action=()=>commerce.inventory(false,values.produto);
  } else if(area.label==='Stock' && values.separador) {
    action=()=>commerce.inventory(false,null,values.separador);
  } else if(area.label==='Vendas' && crmId.test(values.venda || '')) {
    action=()=>commerce.sales(null,false,values.venda);
  } else if(area.label==='Vendas' && values.venda==='nova') {
    action=async()=>commerce.sales(crmId.test(values.contacto || '')?await query(db.from('cms_enquiries').select('id,name,product_id').eq('id',values.contacto).single()):null,true);
  } else if(area.label==='Encomendas' && crmId.test(values.encomenda || '')) {
    action=()=>procurement.openOrder(values.encomenda,values.rececao==='1');
  } else if(area.label==='Encomendas' && !values.compras) {
    action=()=>procurement.orders(values);
  } else if(area.label==='Produtos' && canManage() && productId.test(values.produto || '')) {
    action=async()=>{
      const [product,categories,definitions]=await Promise.all([
        query(db.from('cms_products').select().eq('id',values.produto).single()),
        list('cms_categories','name'),list('cms_specifications','label')
      ]);
      await productEditor(product,categories,definitions,false);
    };
  } else if(area.label==='Produtos') {
    Object.assign(productFilters,{search:values.q || '',category:values.categoria || '',status:values.estado || '',stock:values.stock || '',
      sort:['name','price','updated_at'].includes(values.ordem)?values.ordem:'name',page:/^\d{1,5}$/.test(values.pagina || '')?Number(values.pagina):0});
  } else if(area.label==='Fornecedores' && crmId.test(values.fornecedor || '')) {
    action=()=>procurement.openSupplier(values.fornecedor);
  } else if(values.compras && canProcure() && ['Encomendas','Peças','Gestão de compras'].includes(area.label)) {
    action=()=>procurement.openView(values.compras);
  }
  return openArea({...area,route:values.vista===slugify(area.label)?values:areaRoute(area.label),action},{replace,restoring:true});
}
window.addEventListener('popstate',()=>{
  if(ignoringPop){ignoringPop=false;return;}
  if(!member || shell.hidden)return;
  if(!requireClean()) {
    const delta=renderedPosition-(history.state?.luzion?.position || 0);
    if(delta){ignoringPop=true;history.go(delta);}
    else if(renderedRoute)history.replaceState({luzion:{position:renderedPosition}},'',renderedRoute);
    return;
  }
  dirty=false;
  if(openingArea){pendingHistory=true;return;}
  void restoreRoute();
});
function openContact(id) {
  const area=areas.get('Contactos comerciais');
  if(area)return openArea({...area,route:{...areaRoute(area.label),contacto:id},action:()=>enquiriesPage('',id)});
}
function newContact(){
  return openArea({...areas.get('Contactos comerciais'),route:{contacto:'novo'},action:commerce.manualLead});
}
async function openArea(area,{replace=false,restoring=false}={}) {
  if(!areas.has(area?.label) || openingArea || (!restoring && !requireClean())) return;
  openingArea=true;
  selectArea(area);
  const {vista,...state}=area.route || {};
  routeDetail(area.label,state,replace);
  dirty=false;
  announce('');
  closeDrawer();
  registry.state.set({loading:true});
  heading(area.title);
  skeleton(main);
  try {
    await area.action();
    registry.mounted(area,main);
    window.scrollTo(0,0);
  } catch(error) {
    if(!shell.hidden) {
      heading(area.title);
      element('p','Não foi possível abrir esta área.',main);
      button('Tentar novamente',main,()=>openArea(area),true);
      announce(error.message,'error');
    }
  } finally {
    registry.state.set({loading:false});
    openingArea=false;
    if(pendingHistory){pendingHistory=false;void restoreRoute();}
  }
}
function selectArea(area) {
  activeArea=area;
  registry.state.set({area:area?.control?.dataset.area || area?.label});
  for(const control of mobileNav.querySelectorAll("[data-area]")) {
    if([area?.label,area?.control?.dataset.area].includes(control.dataset.area))control.setAttribute("aria-current","page");
    else control.removeAttribute("aria-current");
  }
  for(const control of nav.querySelectorAll('button[aria-current]'))control.removeAttribute('aria-current');
  if(area?.control) {
    area.control.setAttribute('aria-current','page');
  }
}
function markDirty() {
  dirty=true;
  const indicator=main.querySelector('.save-state');
  if(indicator) indicator.textContent='Alterações por guardar';
}
function priceLabel(product) {
  const final=productGrossPrice(product);
  if(product.price_mode==='from' && final!=null) return 'Desde '+euro.format(final);
  if(product.price_mode==='promotion' && final!=null) return euro.format(final)+' · Promoção';
  if(product.price_mode==='fixed' && final!=null) return euro.format(final);
  return priceModes[product.price_mode] || 'Sem preço';
}
const text = input => input.value.trim();
const number = input => input.value === '' ? null : Number(input.value);

function productPriceFields(parent,product) {
  function amountField(label,key) {
    const stored=product[key]==null?null:Number(product[key]);
    const origin=product.vat_included===false?stored:withoutVat(stored);
    const wrapper=element('div',null,parent);
    const control=field(wrapper,label,origin,'number');control.min='0';control.step='.01';
    const output=element('small',null,wrapper);output.setAttribute('role','status');
    const priceWithVat=()=>number(control)===origin && product.vat_included!==false?stored:withVat(number(control));
    const update=()=>{
      const final=priceWithVat();
      output.textContent=final==null?'IVA ('+VAT_RATE+'%): — · Com IVA: —':
        'IVA ('+VAT_RATE+'%): '+euro.format(Math.round((final-number(control))*100)/100)+' · Com IVA: '+euro.format(final);
    };
    control.addEventListener('input',update);update();
    return {control,priceWithVat,changed:()=>number(control)!==origin,stored};
  }
  const normal=amountField('Preço sem IVA (€)','price');
  const special=amountField('Preço promocional sem IVA (€)','promotional_price');
  return {price:normal.control,promotion:special.control,values:()=>{
    if(!normal.changed() && !special.changed())return {price:normal.stored,promotional_price:special.stored,vat_included:product.vat_included ?? null};
    const price=normal.priceWithVat(),promotional_price=special.priceWithVat();
    return {price,promotional_price,vat_included:price!=null || promotional_price!=null?true:null};
  }};
}
async function loadWorkspaces(version) {
  const [commercial,affiliate,purchasing]=await Promise.all([
    import('./admin.commerce.mjs'),import('./admin.referrals.mjs'),import('./admin.procurement.mjs')
  ]);
  if(version!==sessionVersion)return false;
  commerce=commercial.createCommerce({db,main,heading,element,button,field,panel,submitButton,query,makeTable,row,done,
    text,number,slugify,validatedSlug,downloadCsv,memberId:()=>member?.user_id,enquiriesPage,
    onSaleRoute:(params,replace)=>routeDetail('Vendas',params,replace),
    onStockRoute:params=>routeDetail('Stock',params),
    backToArea,canProcure:canProcure(),openParts:()=>openArea(areas.get('Peças')),
    openOrder:(id,focusReceiving)=>openArea({...areas.get('Encomendas'),route:{encomenda:id,rececao:focusReceiving?'1':''},action:()=>procurement.openOrder(id,focusReceiving)})});
  referrals=affiliate.createReferralAdmin({db,query,main,heading,field,element,button,panel,submitButton,toolbar,makeTable,row,done,downloadCsv,
    role:()=>member?.role,publicOrigin:publicOrigin || location.origin,
    openCampaigns:canManage()?()=>openArea(areas.get('Campanhas')):null,
    showLeads:code=>openArea({...areas.get('Contactos comerciais'),action:()=>enquiriesPage(code)})});
  uploadCommercialPdf=affiliate.uploadCommercialPdf;
  procurement=purchasing.createProcurement({db,query,main,heading,element,button,panel,field,submitButton,toolbar,makeTable,row,done,requireClean,
    openStock:()=>openArea({...areas.get('Stock'),route:{separador:'receber'},action:()=>commerce.inventory(false,null,'receber')}),
    orderPreview:async(order,state,open,receive,preview)=>{
      dialogTitle(order.number,'side');
      element('p',order.supplier_snapshot.name,dialogContent);
      element('p',[state,formatDay(order.order_date)].filter(Boolean).join(' · '),dialogContent);
      const units=order.cms_purchase_order_items.reduce((total,item)=>total+item.quantity,0);
      element('p',units+' unidades na encomenda',dialogContent);
      button('Abrir documentos e custos',dialogContent,()=>{dialog.close();return open();},true);
      if(receive)button('Abrir receção',dialogContent,()=>{dialog.close();return receive();});
      if(preview)await preview(dialogContent);
    },
    onOrderFilters:params=>routeDetail('Encomendas',params,true),
    onRoute:(key,params={})=>{
      const labels={orders:'Encomendas',new:'Encomendas',shipments:'Encomendas',parts:'Peças',suppliers:'Fornecedores',overview:'Gestão de compras'};
      const label=labels[key] || 'Gestão de compras';
      if(areas.has(label))routeDetail(label,['orders','overview','parts','suppliers'].includes(key)?params:{compras:key,...params});
    },
    onSection:key=>{
      const owner={overview:'Gestão de compras',suppliers:'Gestão de compras',models:'Gestão de compras',colours:'Gestão de compras',
        options:'Gestão de compras',parts:'Peças',orders:'Encomendas',new:'Encomendas',shipments:'Encomendas',
        cost:'Gestão de compras',imports:'Gestão de compras',settings:'Gestão de compras'}[key];
      if(areas.has(owner) && activeArea?.label!==owner)selectArea(areas.get(owner));
    }
  });
  return true;
}

function preference(key,value) {
  try {
    if(value!==undefined) localStorage.setItem(key,value);
    return localStorage.getItem(key);
  } catch {return null;}
}
function setTheme(dark) {
  document.documentElement.dataset.theme=dark?'dark':'light';
  themeToggle.setAttribute('aria-pressed',String(dark));
  const label=dark?'Ativar modo claro':'Ativar modo escuro';
  themeToggle.setAttribute('aria-label',label);themeToggle.title=label;
  paintIcon(themeToggle,dark?'sun':'moon');
}
function setSidebar(open) {
  document.documentElement.dataset.sidebar=open?'open':'collapsed';
  sidebarToggle.setAttribute('aria-expanded',String(open));
  const label=open?'Recolher menu':'Expandir menu';
  sidebarToggle.setAttribute('aria-label',label);sidebarToggle.title=label;
}
setTheme(preference('luzion-admin-theme')!=='light');
setSidebar(preference('luzion-admin-sidebar')!=='collapsed');
for(const [control,name] of [[sidebarToggle,'panel'],[navToggle,'menu'],[globalSearch,'search'],[quickCreate,'plus'],
  [notifications,'bell'],[document.querySelector('#public-site'),'external'],[document.querySelector('#drawer-close'),'close']]) paintIcon(control,name);
themeToggle.onclick=()=>{
  const dark=themeToggle.getAttribute('aria-pressed')!=='true';
  setTheme(dark);preference('luzion-admin-theme',dark?'dark':'light');
};
sidebarToggle.onclick=()=>{
  const open=sidebarToggle.getAttribute('aria-expanded')!=='true';
  setSidebar(open);preference('luzion-admin-sidebar',open?'open':'collapsed');
};
function dialogTitle(title,kind='') {
  dialogContent.replaceChildren();
  const bar=kind==='side'?element('header',null,dialogContent):dialogContent;
  element('h2',title,bar).id='admin-dialog-title';
  if(kind==='side'){
    bar.className='drawer-heading';
    const close=button('×',bar,()=>dialog.close());
    close.setAttribute('aria-label','Fechar painel');
  }
  dialog.dataset.kind=kind;
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
}
globalSearch.onclick=()=>{
  dialogTitle('Pesquisar no painel','palette');
  const input=field(dialogContent,'Pesquisa','','search');input.placeholder='Área, produto, fornecedor, contacto ou encomenda';input.focus();
  const notice=element('p',null,dialogContent);notice.setAttribute('role','status');notice.className='section-note';
  const results=element('div',null,dialogContent);results.className='command-results';
  let version=0,timer;
  const pick=(label,type,action)=>{
    const item=button(label,results,()=>{dialog.close();return action();});
    element('small',type,item);
  };
  const paint=async()=>{
    const request=++version;
    const term=normalize(text(input));
    results.replaceChildren();notice.textContent='';
    const links=[...areas.values()].filter(area=>normalize(area.label+' '+area.title).includes(term));
    for(const area of links) pick(area.title,'Área',()=>openArea(area));
    if(term.length<2) {notice.textContent='Escreva pelo menos dois caracteres para pesquisar registos.';return;}
    const match='%'+text(input).slice(0,100).replace(/[\\%_]/g,'\\$&')+'%';
    const lookups=[];
    const add=(table,columns,column,type,makeAction,filter=operation=>operation)=>{
      lookups.push(query(filter(db.from(table).select(columns)).ilike(column,match).order(column).limit(6))
        .then(items=>items.map(item=>({label:item.name || item.number,type,run:makeAction(item)}))));
    };
    if(areas.has('Produtos')) add('cms_products','id,name','name','Produto',item=>()=>{
      Object.assign(productFilters,{search:item.name,page:0,category:'',status:'',stock:''});
      return openArea(areas.get('Produtos'));
    });
    if(canViewLeads()) lookups.push(query(db.rpc('cms_search_referral_leads',{p_search:text(input).slice(0,100),p_stage:null,p_page:0,p_due:false,p_filters:{}}))
      .then(result=>result.items.slice(0,6).map(item=>({label:item.name,type:'Contacto',run:()=>openArea({
        ...areas.get('Contactos comerciais'),route:{contacto:item.id},action:()=>enquiriesPage('',item.id)
      })}))));
    if(canProcure()) {
      add('cms_partners','id,name','name','Fornecedor',item=>()=>openArea({
        ...areas.get('Fornecedores'),route:{fornecedor:item.id},action:()=>procurement.openSupplier(item.id)
      }),operation=>operation.eq('kind','supplier'));
      add('cms_purchase_orders','id,number','number','Encomenda',item=>()=>openArea({
        ...areas.get('Encomendas'),route:{encomenda:item.id},action:()=>procurement.openOrder(item.id)
      }),operation=>operation.is('deleted_at',null));
    }
    if(!lookups.length)return;
    notice.textContent='A pesquisar…';
    const matches=await Promise.allSettled(lookups);
    if(request!==version || !dialog.open || !results.isConnected) return;
    for(const item of matches.flatMap(result=>result.status==='fulfilled'?result.value:[]))pick(item.label,item.type,item.run);
    notice.textContent=matches.some(result=>result.status==='rejected')?'Alguns resultados estão indisponíveis.':results.childElementCount?'':'Sem resultados.';
  };
  let pending;
  const search=()=>{timer=null;pending=paint();};
  input.oninput=()=>{
    clearTimeout(timer);
    version++;
    results.replaceChildren();
    notice.textContent='A pesquisar…';
    timer=setTimeout(search,180);
  };
  dialogContent.onkeydown=function move(event) {
    const items=[...results.querySelectorAll('button')];
    if(!items.length || !['ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const current=items.indexOf(document.activeElement);
    (items[current+(event.key==='ArrowDown'?1:-1)] || input).focus();
  };
  dialog.addEventListener('close',()=>{
    clearTimeout(timer);version++;
    dialogContent.onkeydown=null;
  },{once:true});
  input.addEventListener('keydown',async event=>{
    if(event.key!=='Enter' || event.isComposing)return;
    event.preventDefault();
    if(timer){clearTimeout(timer);search();}
    const request=version;
    await pending;
    if(request===version && results.isConnected && dialog.open)results.querySelector('button')?.click();
  });
  search();
};
document.addEventListener('keydown',event=>{
  if(!shell.hidden && (event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='k') {
    event.preventDefault();
    if(!dialog.open || dialog.dataset.kind==='palette') {closeDrawer();globalSearch.click();}
  }
});
function quickActions() {
  const actions=[];
  if(canManage()) actions.push(['Novo produto','Produtos',newProduct],['Registar venda','Vendas',()=>commerce.sales(undefined,true)]);
  if(canProcure()) actions.push(['Nova encomenda','Encomendas',procurement.newOrder],['Novo fornecedor','Fornecedores',procurement.newSupplier]);
  if(canViewLeads()) actions.push(['Novo contacto','Contactos comerciais',commerce.manualLead,{contacto:'novo'}]);
  if(canManage() || member?.role==='affiliate_manager')
    actions.push(['Criar link de parceiro','Parceiros',referrals.createLink]);
  return actions;
}
quickCreate.onclick=()=>{
  dialogTitle('Criar registo','palette');
  const results=element('div',null,dialogContent);results.className='command-results';
  for(const [label,area,action,route] of quickActions()) button(label,results,()=>{
    dialog.close();return openArea({...areas.get(area),action,route});
  });
};
document.querySelector('#account-settings').onclick=()=>{
  account.open=false;
  dialogTitle('A minha conta');
  element('p',signedInUser?.email || member.display_name || 'Conta Luzion',dialogContent);
  element('p',roles[member.role] || 'Colaborador',dialogContent);
  if(signedInUser?.email) button('Enviar ligação para alterar a palavra-passe',dialogContent,async()=>{
    await query(db.auth.resetPasswordForEmail(signedInUser.email,{redirectTo:loginUrl}));
    element('p','Se a conta aceitar recuperação, receberá um email.',dialogContent).setAttribute('role','status');
  });
};
document.addEventListener('click',event=>{if(!account.contains(event.target))account.open=false;});
async function reminderCounts() {
  const [leads,stock,replies]=await Promise.all([
    db.from('cms_enquiries').select('id',{head:true,count:'exact'}).lte('follow_up',todayInLisbon()).not('status','in','(won,lost)'),
    canManage()?db.rpc('cms_low_stock_count'):{data:null},
    canViewLeads()?db.rpc('cms_customer_reply_notifications'):{data:null}
  ]);
  return {leads:leads.error?null:leads.count,stock:stock.error?null:stock.data,
    unreadCount:replies.error?null:replies.data?.total,unreadMartaCount:replies.error?null:replies.data?.martaTotal,
    unreadTeamCount:replies.error?null:replies.data?.teamTotal,unreadItems:replies.error?[]:replies.data?.items || []};
}
let cachedNotificationCounts={};
const notificationPreferences=()=>readPreference('alerts:'+member?.user_id) || {};
function setNotificationBadge(next) {
  cachedNotificationCounts={...cachedNotificationCounts,...next};
  const preferences=notificationPreferences();
  const leads=preferences.leads===false?0:cachedNotificationCounts.leads;
  const stock=preferences.stock===false?0:cachedNotificationCounts.stock;
  const unreadCount=preferences.team===false||preferences.marta===false
    ?(preferences.team===false?0:cachedNotificationCounts.unreadTeamCount||0)+(preferences.marta===false?0:cachedNotificationCounts.unreadMartaCount||0)
    :cachedNotificationCounts.unreadCount;
  for(const [kind,value] of [['team',cachedNotificationCounts.unreadTeamCount],['marta',cachedNotificationCounts.unreadMartaCount]]){
    const target=main.querySelector('[data-unread="'+kind+'"] strong');
    if(target&&value!=null)target.textContent=value;
  }
  const count=(leads || 0)+(stock || 0)+(unreadCount || 0);
  notificationCount.hidden=!count;
  notificationCount.textContent=count>99?'99+':count;
  notifications.setAttribute('aria-label',count?'Notificações ('+count+')':'Notificações');
  for(const [key,value] of [['Contactos comerciais',(leads || 0)+(unreadCount || 0)],['Inventário',stock]]) {
    const area=areas.get(key);
    if(!area)continue;
    area.control.querySelector('.nav-count')?.remove();
    if(value) {
      const badge=element('span',value>99?'99+':value,area.control);badge.className='nav-count';
      badge.setAttribute('aria-label',value+' alertas');
    }
  }
}
notifications.onclick=async()=>{
  dialogTitle('Notificações');
  const result=element('p','A carregar lembretes…',dialogContent);
  try {
    const counts=await reminderCounts();
    if(!result.isConnected || shell.hidden)return;
    setNotificationBadge(counts);
    result.textContent=counts.unreadCount==null?'Novas mensagens indisponíveis.':counts.unreadCount
      ?`${counts.unreadMartaCount || 0} resposta(s) à Marta · ${counts.unreadTeamCount || 0} resposta(s) em conversa assumida.`
      :'Sem respostas novas à Marta ou à equipa.';
    for(const item of counts.unreadItems || []) {
      const target=button(null,dialogContent,()=>{dialog.close();return openContact(item.id);});
      target.className='notification-lead '+(item.reply_kind==='team'?'notification-reply-team':'notification-reply-marta');
      element('strong',item.name || item.phone || 'Contacto',target);
      element('span',`${item.reply_kind==='team'?'Resposta em conversa assumida':'Resposta à Marta'}${[item.phone,item.location_zone].filter(Boolean).length?' · '+[item.phone,item.location_zone].filter(Boolean).join(' · '):''}`,target);
      element('small',item.reply_at?lisbonDateTime.format(new Date(item.reply_at)):'Nova mensagem',target);
    }
    if(counts.leads) {
      element('p',counts.leads+' contacto(s) com seguimento previsto até hoje.',dialogContent);
      button('Abrir seguimentos',dialogContent,()=>{dialog.close();return openArea({
        ...areas.get('Contactos comerciais'),action:()=>enquiriesPage('',null,true)
      });});
    }
    if(counts.stock>0) {
      element('p',counts.stock+' produto(s) com stock baixo.',dialogContent);
      button('Abrir inventário',dialogContent,()=>{dialog.close();return openArea(areas.get('Inventário'));});
    }
  } catch {result.textContent='Não foi possível carregar os lembretes.';}
};
let unreadPollBusy=false;
setInterval(async()=>{
  if(shell.hidden || notifications.hidden || document.hidden || unreadPollBusy)return;
  unreadPollBusy=true;
  try {
    const {data,error}=await db.rpc('cms_customer_reply_notifications');
    if(!error && !shell.hidden)setNotificationBadge({unreadCount:data?.total,unreadTeamCount:data?.teamTotal,unreadMartaCount:data?.martaTotal});
  } catch {} finally {unreadPollBusy=false;}
},7000);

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
    form.setAttribute('aria-busy','true');
    let errorNotice=form.querySelector(':scope > .form-error');
    if(errorNotice)errorNotice.hidden=true;
    try { await action(); }
    catch(error) {
      if(form.closest('#admin-dialog')) {
        if(!errorNotice) {
          errorNotice=element('p',null,form);errorNotice.className='form-error';errorNotice.setAttribute('role','alert');
        }
        errorNotice.textContent=error.message || 'Não foi possível guardar.';errorNotice.hidden=false;
      } else announce(error.message || 'Não foi possível guardar.','error');
    }
    finally {control.disabled=false;form.removeAttribute('aria-busy');}
  };
  return control;
}
function done(message='Alterações guardadas.') { dirty=false; announce(message); }
const columnSettings=new WeakMap();
function makeTable(headers,body,preferenceKey=null) {
  const scroll=element('div',null,body);
  scroll.className='table-scroll';
  scroll.tabIndex=0;
  scroll.setAttribute('role','region');
  scroll.setAttribute('aria-label','Tabela · '+headers[0]);
  const table=element('table',null,scroll);
  const header=element('tr',null,element('thead',null,table));
  for (const label of headers) element('th',label,header).scope='col';
  const rows=element('tbody',null,table);
  if(preferenceKey) {
    const defaults={leads:[1,2,5,7,8,9],inventory:[2,3,4]};
    const hidden=new Set(readPreference('table-'+preferenceKey) ?? defaults[preferenceKey] ?? []);
    const options=element('details',null,null);options.className='table-columns';
    scroll.before(options);
    element('summary','Colunas visíveis',options);
    const controls=toolbar(options);
    headers.forEach((label,index)=>{
      if(index===0 || label==='Ações')return;
      const input=field(controls,label,!hidden.has(index),'checkbox');
      header.cells[index].hidden=hidden.has(index);
      input.onchange=()=>{
        if(input.checked)hidden.delete(index);else hidden.add(index);
        for(const entry of table.rows) if(entry.cells.length>index)entry.cells[index].hidden=hidden.has(index);
        writePreference('table-'+preferenceKey,[...hidden]);
      };
    });
    columnSettings.set(rows,hidden);
  }
  return rows;
}
function row(parent,values) {
  const tr=element('tr',null,parent);
  const hidden=columnSettings.get(parent);
  values.forEach((value,index)=>{element('td',value,tr).hidden=Boolean(hidden?.has(index));});
  return tr;
}

function login() {
  authHeading(recovering?'Definir palavra-passe':'Entrar na administração',
    recovering?'Escolha uma palavra-passe com pelo menos 12 caracteres.':'Use a sua conta de colaborador Luzion.');
  const form=panel(null,authContent);
  form.oninput=null;
  const passwordInput=label=>{
    const input=field(form,label,'','password');
    const wrapper=input.parentElement;
    const controls=element('div',null,form);controls.className='password-input';
    input.id='admin-password';
    wrapper.htmlFor=input.id;
    controls.append(wrapper);
    controls.append(input);
    const toggle=button('Mostrar',controls,()=>{
      const visible=input.type==='password';
      input.type=visible?'text':'password';
      toggle.textContent=visible?'Ocultar':'Mostrar';
      toggle.setAttribute('aria-label',visible?'Ocultar palavra-passe':'Mostrar palavra-passe');
      toggle.setAttribute('aria-pressed',String(visible));
    });
    toggle.setAttribute('aria-label','Mostrar palavra-passe');toggle.setAttribute('aria-pressed','false');
    return input;
  };
  if(recovering) {
    const password=passwordInput('Nova palavra-passe');
    password.minLength=12; password.autocomplete='new-password';
    password.required=true;
    submitButton(form,'Guardar palavra-passe',async()=>{
      await query(db.auth.updateUser({password:password.value}));
      recovering=false;
      await initialize();
    });
    return;
  }
  const email=field(form,'Email','','email');
  email.required=true; email.autocomplete='email';
  const password=passwordInput('Palavra-passe');
  password.required=true; password.autocomplete='current-password';
  submitButton(form,'Entrar',async()=>{
    await query(db.auth.signInWithPassword({email:text(email),password:password.value}));
    await initialize();
  });
  const actions=element('div',null,form);
  actions.className='auth-secondary';
  button('Entrar com Google',actions,()=>query(db.auth.signInWithOAuth({provider:'google',options:{redirectTo:loginUrl}})));
  button('Recuperar palavra-passe',actions,async()=>{
    const value=email.value;
    authHeading('Recuperar palavra-passe','Receba uma ligação de recuperação no email da sua conta.');
    const recovery=panel(null,authContent);recovery.oninput=null;
    const address=field(recovery,'Email',value,'email');address.required=true;address.autocomplete='email';address.focus();
    submitButton(recovery,'Enviar ligação',async()=>{
      await query(db.auth.resetPasswordForEmail(text(address),{redirectTo:loginUrl}));
      announce('Se a conta aceitar recuperação, receberá um email.');
    });
    const secondary=element('div',null,recovery);secondary.className='auth-secondary';
    button('Voltar a entrar',secondary,login);
  }).className='quiet';
}

async function newProduct() {
  const [categories,definitions]=await Promise.all([list('cms_categories','name'),list('cms_specifications','label')]);
  if(member && canManage()) await productEditor(null,categories,definitions);
}

async function downloadCampaignDocument(id,filename) {
  const {data,error}=await db.auth.getSession();
  if(error || !data?.session) throw new Error('Inicie sessão para descarregar este documento.');
  const response=await fetch('/admin/documents/'+id+'.pdf',{
    headers:{Authorization:'Bearer '+data.session.access_token},cache:'no-store'
  });
  if(!response.ok) throw new Error(response.status===403?'Sem acesso a este documento.':'Não foi possível descarregar o documento.');
  if(!response.headers.get('Content-Type')?.includes('application/pdf')) throw new Error('O documento recebido não é um PDF.');
  const url=URL.createObjectURL(await response.blob());
  const link=element('a',null,document.body);
  link.href=url;link.download=filename;link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  announce('Transferência iniciada: '+filename);
}

function renderCampaignDocuments() {
  const documents=[
    {id:'termos-natal-2026',title:'Termos da Campanha de Natal 2026',state:'Minuta para validação',
      description:'Condições da campanha para consulta da equipa.',filename:'Luzion_Termos_Campanha_Natal_2026.pdf'},
    {id:'inscricao-antecipada-am',title:'Pedido de inscrição antecipada na carta AM',state:'Formulário do cliente',
      description:'Para o cliente preencher e assinar antes de iniciar a inscrição enquanto aguarda a viatura.',
      filename:'Luzion_Autorizacao_Inscricao_Antecipada_AM.pdf'}
  ];
  const section=element('section',null,main);section.className='panel campaign-documents';
  element('span','CAMPANHA DE NATAL 2026',section).className='campaign-documents-eyebrow';
  element('h2','Documentos da campanha',section);
  const grid=element('div',null,section);grid.className='campaign-documents-grid';
  for(const document of documents) {
    const card=element('article',null,grid);
    element('span',document.state,card).className='campaign-document-state';
    element('h3',document.title,card);
    element('p',document.description,card);
    const action=button('Descarregar PDF',card,()=>downloadCampaignDocument(document.id,document.filename));
    action.setAttribute('aria-label','Descarregar '+document.title+' em PDF');
  }
}

async function dashboard(version = sessionVersion, detailed = false) {
  if(canViewReports() || canViewLeads()) {
    const {renderBusinessDashboard}=await import('./admin.dashboard.mjs');
    if(version!==sessionVersion)return;
    const render=!detailed && canViewLeads()?renderDay:renderBusinessDashboard;
    return render({
      db,query,main,heading,field,element,panel,submitButton,button,makeTable,row,skeleton,canManage,canProcure,stage,
      renderCampaignDocuments,memberId:()=>member?.user_id,
      openStock:id=>openArea({...areas.get('Stock'),route:{produto:id},action:()=>commerce.inventory(false,id)}),
      compact:!detailed,openReports:()=>openArea(areas.get('Desempenho')),
      go:key=>openArea(areas.get(key)),
      openLead:openContact,
      canViewLeads,
      goalKey:'sales-goals:'+member.user_id,
      openStage:estado=>{const area=areas.get('Contactos comerciais');if(area)return openArea({...area,route:{estado,modo:'board'},action:()=>enquiriesPage('',null,false,{estado,modo:'board'})});},
      openPendingOrders:orders=>openArea({...areas.get('Encomendas'),action:()=>procurement.pendingOrders(orders)}),
      openOrder:id=>openArea({...areas.get('Encomendas'),route:{encomenda:id},action:()=>procurement.openOrder(id)}),
      openDue:()=>openArea({...areas.get('Contactos comerciais'),action:()=>enquiriesPage('',null,true)}),
      openLowStock:()=>openArea({...areas.get('Stock'),action:()=>commerce.inventory(true)}),
      newProduct:()=>openArea({...areas.get('Produtos'),action:newProduct}),
      newOrder:canProcure()?()=>openArea({...areas.get('Encomendas'),route:{compras:'new'},action:procurement.newOrder}):null,
      newLead:newContact,
      newPartnerLink:()=>openArea({...areas.get('Parceiros'),action:referrals.createLink}),
      canCreatePartnerLink:()=>canManage() || member?.role==='affiliate_manager'
    });
  }
  heading('Visão geral');
  renderCampaignDocuments();
  const [products,categories,requestCount]=await Promise.all([
    list('cms_products'),list('cms_categories'),
    db.from('cms_enquiries').select('id',{count:'exact',head:true}).eq('status','new')
  ]);
  if(version !== sessionVersion) return;
  const area=element('div',null,main); area.className='overview';
  const published=products.filter(item=>item.status==='published').length;
  const drafts=products.filter(item=>item.status==='draft').length;
  const noImage=products.filter(item=>!item.data.images?.length).length;
  const noSpecs=products.filter(item=>!Object.keys(item.data.specs || {}).length).length;
  const summary=element('section',null,area); summary.className='panel overview-summary';
  element('h2','Catálogo em resumo',summary);
  const metrics=element('div',null,summary); metrics.className='metrics overview-metrics';
  const totals=[['Produtos',products.length],['Publicados',published],['Rascunhos',drafts],['Categorias',categories.length]];
  for(const [label,value] of totals) {
    const item=element('article',null,metrics);
    element('span',label,item);element('strong',value,item);
  }
  const attention=element('section',null,area);attention.className='panel overview-attention';
  element('h2','A acompanhar',attention);
  const attentionList=element('div',null,attention);attentionList.className='attention-list';
  for(const [label,value,target] of [
    ['Produtos sem fotografia',noImage,'Produtos'],
    ['Produtos sem especificações',noSpecs,'Produtos'],
    ...(!requestCount.error && member.role!=='editor'?[['Novos contactos',requestCount.count,'Contactos comerciais']]:[])
  ]) {
    if(!areas.has(target)) continue;
    const row=element('div',null,attentionList);row.className='attention-item';
    element('span',label,row);
    element('strong',value,row);
    button('Ver',row,()=>openArea(areas.get(target))).setAttribute('aria-label','Ver '+label.toLocaleLowerCase('pt-PT'));
  }
  if(!attentionList.children.length) element('p','Sem tarefas pendentes nesta vista.',attention);
  const shortcuts=element('section',null,area);shortcuts.className='panel overview-shortcuts';
  element('h2','Acesso rápido',shortcuts);
  const actions=element('div',null,shortcuts); actions.className='actions';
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
  const recent=element('section',null,area); recent.className='panel overview-recent';
  element('h2','Produtos atualizados recentemente',recent);
  const listNode=element('ul',null,recent); listNode.className='recent-list';
  for(const product of [...products].sort((a,b)=>(b.updated_at||'').localeCompare(a.updated_at||'')).slice(0,5)) {
    const item=element('li',null,listNode);
    element('strong',product.name,item);
    element('span',(status[product.status] || product.status)+' · '+(product.updated_at?new Date(product.updated_at).toLocaleDateString('pt-PT'):'Sem data'),item);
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
  main.classList.add('catalog-workspace');
  const [categories,definitions]=await Promise.all([list('cms_categories','name'),list('cms_specifications','label')]);
  const categoryNames=Object.fromEntries(categories.map(c=>[c.id,c.name]));
  const edit=(product,duplicate=false)=>productEditor(product,categories,definitions,duplicate);
  let view=preference('luzion-products-view') || 'cards';
  const controls=element('div',null,main);controls.className='list-controls';
  const search=field(controls,'Pesquisar',productFilters.search,'search');search.placeholder='Nome, modelo ou referência';
  const category=field(controls,'Categoria',productFilters.category,'text',{'':'Todas',...categoryNames});
  const actions=toolbar(controls);
  const toggle=button('Filtros',actions,()=>toggleFilters(extra.hidden));
  const extra=element('div',null,controls);extra.className='list-controls';extra.id='catalog-filters';
  toggle.setAttribute('aria-controls',extra.id);
  function toggleFilters(open){
    extra.hidden=!open;
    toggle.setAttribute('aria-expanded',String(open));
  }
  const publication=field(extra,'Publicação',productFilters.status,'text',{'':'Todas',...status});
  const stock=field(extra,'Stock',productFilters.stock,'text',{'':'Todos',available:'Disponível',empty:'Esgotado',unknown:'Por confirmar'});
  const sorting=field(extra,'Ordenar por',productFilters.sort,'text',{name:'Nome',price:'Preço mais baixo',updated_at:'Alteração mais recente'});
  toggleFilters(Boolean(publication.value||stock.value||sorting.value!=='name'));
  button('Limpar filtros',extra,()=>{search.value='';category.value='';publication.value='';stock.value='';sorting.value='name';return update();});
  viewSwitcher(actions,'Vista do catálogo',{cards:'Grelha',table:'Lista'},view,key=>{
    view=key;preference('luzion-products-view',view);void paint().catch(error=>announce(error.message,'error'));
  });
  if(canManage()) button('+ Adicionar produto',main.querySelector('.page-header'),()=>edit(null),true);
  const notice=element('p',null,main);notice.setAttribute('role','status');
  const body=element('div',null,main);
  const selected=new Set();
  let version=0,timer;
  if(canManage()) {
    const batch=element('details');
    batch.className='product-batch';
    notice.before(batch);
    element('summary','Ações em lote',batch);
    const bulk=toolbar(batch);
    const operation=field(bulk,'Ação para selecionados','','text',{'':'Escolher ação',published:'Publicar',draft:'Retirar do site',archived:'Arquivar',
      featured:'Marcar em destaque',unfeatured:'Retirar destaque',category:'Mudar categoria'});
    const targetCategory=field(bulk,'Categoria de destino','','text',{'':'Selecionar categoria',...categoryNames});
    const toggleBulkFields=()=>{
      targetCategory.parentElement.hidden=operation.value!=='category';
    };
    operation.onchange=toggleBulkFields;toggleBulkFields();
    button('Aplicar ação',bulk,async()=>{
      if(!operation.value || !selected.size) throw new Error('Selecione uma ação e pelo menos um produto.');
      if(operation.value==='category' && !targetCategory.value) throw new Error('Selecione a categoria de destino.');
      if(!confirm('Aplicar a alteração a '+selected.size+' produto(s)?')) return;
      const changes={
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
  function itemActions(product,parent) {
    parent.classList.add('table-actions');
    if(canManage()) {
      button('Editar',parent,()=>{
        dialogTitle('Editar produto','side');
        quickProduct({product,parent:dialogContent,status,priceModes,db,
          button,submitButton,edit,change,dialog});
      },true);
      button('Pré-visualizar',parent,()=>showProductPreview(product));
      const menu=element('details',null,parent);menu.className='card-menu';
      element('summary','Mais ações',menu);
      const actions=toolbar(menu);
      button('Duplicar',actions,()=>edit(product,true));
      button('Gerir stock',actions,()=>openArea({...areas.get('Stock'),route:{produto:product.id},action:()=>commerce.inventory(false,product.id)}));
      button(product.featured?'Retirar destaque':'Destacar',actions,()=>change(product,{featured:!product.featured},'Destaque atualizado.'));
      if(['draft','archived'].includes(product.status)) button('Eliminar produto',actions,async()=>{
        if(!confirm(`Eliminar definitivamente «${product.name}»? Só é possível eliminar produtos sem stock nem histórico comercial ou de publicação.`)) return;
        await query(db.rpc('cms_remove_draft',{p_id:product.id,p_updated_at:product.updated_at}));
        selected.delete(product.id);done('Produto eliminado.');await paint();
      });
      button('Desempenho',actions,()=>openArea({...areas.get('Analytics'),action:()=>commerce.intelligence(product.id)}));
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
  function card(product,grid) {
    const block=element('article',null,grid);block.className='stock-card';
    const picture=element('img',null,block);picture.className='stock-card-image';picture.loading='lazy';
    productPhoto(picture,db,product,{decorative:false,canSign:canEditContent()});
    const content=element('div',null,block);content.className='stock-card-body';
    element('small',categoryNames[product.category_id] || 'Categoria indisponível',content);
    element('h2',product.name,content);
    element('span',status[product.status],content).className='status-tag status-'+product.status;
    if(product.featured) element('span','Em destaque',content).className='status-tag';
    const net=productNetPrice(product);
    element('strong',priceLabel(product)+(net==null?'':' com IVA'),content).className='catalog-price';
    if(net!=null)element('small',euro.format(net)+' sem IVA',content);
    const facts=element('dl',null,content);facts.className='analytics-breakdown catalog-secondary';
    for(const [label,value] of [['Referência',product.sku || 'Por definir'],['Stock',product.stock_quantity ?? 'Por confirmar']]) {
      element('dt',label,facts);element('dd',value,facts);
    }
    pick(product,content);
    itemActions(product,element('div',null,content));
  }
  async function paint() {
    routeDetail('Produtos',{q:search.value,categoria:category.value,estado:publication.value,stock:stock.value,
      ordem:sorting.value==='name'?'':sorting.value,pagina:productFilters.page || ''},true);
    const request=++version;
    notice.textContent='A carregar produtos…';body.replaceChildren();skeleton(body);
    try {
      const {items,total}=await query(db.rpc('cms_find_products',{p_search:text(search),p_category:category.value || null,
        p_status:publication.value || null,p_stock:stock.value || null,p_sort:sorting.value,p_page:productFilters.page}));
      if(request!==version || !body.isConnected) return;
      if(productFilters.page>0 && !items.length) {productFilters.page--;return paint();}
      const ids=items.map(item=>item.id);
      const relations=canManage() && view==='table' && items.length?
        await db.from('cms_supplier_models').select('product_id,cms_partners(name)').in('product_id',ids).eq('active',true):{data:[]};
      if(request!==version || !body.isConnected) return;
      const suppliersByProduct=groupRows(relations.data || [],item=>item.product_id);
      const supplierName=id=>[...new Set((suppliersByProduct.get(id) || []).map(item=>item.cms_partners?.name).filter(Boolean))].join(', ');
      // Consolidated records remain available explicitly in the archive, never as
      // a second active product. The server total still includes their history.
      const visibleItems=items.filter(product=>publication.value==='archived' || !product.data?.mergedInto);
      notice.textContent=total===1?'1 produto encontrado':total+' registos encontrados';
      if(visibleItems.length!==items.length) notice.textContent+=' · Fichas consolidadas disponíveis no filtro Arquivado.';
      body.replaceChildren();
      if(view==='cards') {
        const grid=element('div',null,body);grid.className='stock-grid';
        for(const product of visibleItems) card(product,grid);
      } else {
        const table=makeTable(['Produto','Categoria',...(canManage()?['Fornecedor']:[]),'Preço','Publicação','Stock','Ações'],body,
          canManage()?'products-staff':'products-read');
        for(const product of visibleItems) {
          const tr=row(table,[product.name,categoryNames[product.category_id],...(canManage()?[supplierName(product.id) || '—']:[]),
            priceLabel(product),status[product.status],product.stock_quantity ?? 'Por confirmar']);
          pick(product,tr.cells[0]);itemActions(product,element('td',null,tr));
        }
      }
      if(!visibleItems.length) element('p','Sem produtos neste filtro.',body);
      const pager=toolbar(body);
      if(productFilters.page>0) button('Anterior',pager,()=>{productFilters.page--;return paint();});
      if((productFilters.page+1)*20<total) button('Seguinte',pager,()=>{productFilters.page++;return paint();});
    } catch {if(request===version && body.isConnected) {
      body.replaceChildren();
      notice.textContent='Não foi possível carregar o catálogo. Verifique as migrações do painel.';
      button('Tentar novamente',body,paint);
    }}
  }
  function update() {
    Object.assign(productFilters,{search:search.value,category:category.value,status:publication.value,stock:stock.value,sort:sorting.value,page:0});
    const {category:categoryId,status:state,stock:availability,sort}=productFilters;
    writePreference('products',{category:categoryId,status:state,stock:availability,sort});
    return paint();
  }
  search.oninput=()=>{version++;clearTimeout(timer);timer=setTimeout(update,230);};
  for(const control of [category,publication,stock,sorting]) control.onchange=()=>{clearTimeout(timer);return update();};
  void paint();
}
async function productPreviewHtml(product) {
  const {data:{session}}=await db.auth.getSession();
  if(!session) throw new Error('Inicie sessão para ver a pré-visualização.');
  const response=await fetch('/admin/product-preview',{method:'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify(product)});
  if(!response.ok) throw new Error('Não foi possível gerar a ficha pública.');
  return response.text();
}
async function showProductPreview(product) {
  dialogTitle('Pré-visualização · '+product.name);
  const box=element('div',null,dialogContent);box.className='editor-preview';
  const notice=element('p','A preparar a ficha pública…',box);notice.setAttribute('role','status');
  try {
    const html=await productPreviewHtml(product);
    if(!box.isConnected || !dialog.open)return;
    const frame=element('iframe',null,box);frame.title='Pré-visualização da ficha pública';
    frame.setAttribute('sandbox','');frame.srcdoc=html;
    notice.textContent='Versão guardada.';
  } catch(error) {
    if(box.isConnected)notice.textContent=error.message;
  }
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
  if(source && !duplicate)routeDetail('Produtos',{produto:source.id});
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
  if(canManage()) button('Adicionar categoria',general,()=>{
    dialogTitle('Nova categoria');
    const categoryForm=element('form',null,dialogContent);
    const categoryName=field(categoryForm,'Nome da categoria');categoryName.required=true;
    const parent=field(categoryForm,'Categoria superior','','text',{'':'Nenhuma',...Object.fromEntries(categories.map(item=>[item.id,item.name]))});
    const categoryStatus=field(categoryForm,'Estado','draft','text',{draft:'Rascunho',published:'Publicado'});
    submitButton(categoryForm,'Guardar categoria',async()=>{
      const address=validatedSlug(slugify(text(categoryName)));
      const created=await query(db.from('cms_categories').insert({id:(parent.value?parent.value+'-':'')+address,
        slug:address,name:text(categoryName),parent_id:parent.value || null,status:categoryStatus.value}).select().single());
      categories.push(created);
      const option=element('option',created.name+(created.parent_id?' · '+(categories.find(item=>item.id===created.parent_id)?.name || ''):''),category);
      option.value=created.id;
      category.value=created.id;
      category.dispatchEvent(new Event('change',{bubbles:true}));
      dialog.close();markDirty();announce('Categoria criada. A ficha do produto continua em edição.');
    });
    categoryName.focus();
  }).className='quiet add-category-inline';
  const model=field(general,'Modelo',initial.model);
  const sku=field(general,'Referência interna',duplicate?'':initial.sku);
  const brand=field(general,'Marca',data.brand);
  const manufacturer=field(general,'Fabricante',data.manufacturer);
  const summary=field(general,'Descrição breve',data.shortDescription,'textarea');
  const description=field(general,'Descrição completa',data.description,'textarea');
  const benefits=field(general,'Benefícios (um por linha)',(data.keyFeatures || []).join('\n'),'textarea');
  const deliveryInfo=field(general,'Informação de entrega',data.deliveryInfo,'textarea');
  const pricing=group(form,'Preços e margens');
  pricing.classList.add('editor-field-grid');
  const mode=field(pricing,'Apresentação do preço',initial.price_mode || 'request','text',priceModes);
  const priceFields=productPriceFields(pricing,initial);
  const {price,promotion}=priceFields;
  const inventory=group(form,'Inventário');inventory.classList.add('editor-field-grid');
  element('p','Registe entradas e ajustes de quantidade na área Stock. A ficha de produto não altera o stock físico.',inventory);
  const operation=source&&!duplicate?await query(db.from('cms_product_operations').select('unit_cost').eq('product_id',source.id).maybeSingle()):null;
  const purchaseCost=field(pricing,'Custo de compra unitário sem IVA (€)',operation?.unit_cost,'number');purchaseCost.step='.01';purchaseCost.min='0';
  const costPreview=element('output',null,pricing);costPreview.className='vat-preview';costPreview.setAttribute('role','status');
  const updateCostPreview=()=>{
    const net=number(purchaseCost);
    costPreview.textContent=net==null || !Number.isFinite(net)?'IVA ('+VAT_RATE+'%): — · Custo com IVA: —':
      'IVA ('+VAT_RATE+'%): '+euro.format(vatAmount(net))+' · Custo com IVA: '+euro.format(withVat(net));
  };
  purchaseCost.addEventListener('input',updateCostPreview);updateCostPreview();
  const availability=field(inventory,'Disponibilidade',initial.availability);
  const margin=element('output',null,pricing);
  const updateMargin=()=>{
    const unitPrice=number(mode.value==='promotion'?promotion:price),cost=number(purchaseCost);
    margin.textContent=cost==null || unitPrice==null || !['fixed','from','promotion'].includes(mode.value)?
      'Margem disponível com preço e custo sem IVA.' :
      'Margem unitária estimada sem IVA: '+euro.format(unitPrice-cost);
  };
  for(const control of [mode,price,promotion,purchaseCost])control.addEventListener('input',updateMargin);
  updateMargin();
  const media=group(form,'Fotografias e vídeo');
  const images=await imageEditor(media,data.images || []);
  const video=field(media,'Vídeo incorporado do YouTube',data.videoUrl,'url');
  const savedClips=productVideos(data.videos);
  const clips=field(media,'Vídeos MP4 (um endereço /assets/ por linha)',savedClips.map(item=>item.src).join('\n'),'textarea');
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
  const showSection=formSections(form,[general,pricing,media,tech,configurations,inventory,extras,seo]);
  function collect(validatePublication=false) {
    const currentSlug=validatedSlug(text(slug) || slugify(text(name)));
    const specs=collectSpecs();
    const clipSources=text(clips).split(/\r?\n/).map(src=>src.trim()).filter(Boolean);
    const clipValues=productVideos(clipSources.map(src=>savedClips.find(item=>item.src===src)||{src}));
    if(clipValues.length!==clipSources.length)throw new Error('Indique um endereço MP4 válido em /assets/ por linha.');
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
      sku:text(sku)||null,status:publication.value,price_mode:mode.value,...priceFields.values(),
      stock_quantity:duplicate?null:(initial.stock_quantity ?? null),availability:text(availability)||null,
      featured:featured.checked,display_order:number(order)||0,data:{...data,brand:text(brand),manufacturer:text(manufacturer),
        shortDescription:text(summary),description:text(description),specs,variants:variants(),colours:text(colours).split(',').map(colour=>colour.trim()).filter(Boolean),images:images(),videoUrl:text(video),videos:clipValues,warranty:text(warranty),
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
      const html=await productPreviewHtml(draft);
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
async function businessSectorsPage() {
  heading('Empresas e Setores','Organiza as páginas empresariais e os equipamentos apresentados em cada setor.');
  const [rows,drafts,products]=await Promise.all([
    query(db.from('cms_pages').select('id,title,published').like('id','sector:%').order('title')),
    list('cms_page_drafts'),
    query(db.from('cms_products').select('id,slug,name,status,data').eq('status','published').order('name'))
  ]);
  const ordered=rows.sort((a,b)=>(a.published?.order ?? 999)-(b.published?.order ?? 999));
  if(canManage()) button('Adicionar setor',main,async()=>{
    const title=prompt('Nome do novo setor');
    if(!title?.trim())return;
    const slug=slugify(title.trim());
    if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))throw new Error('Nome do setor inválido.');
    if(rows.some(row=>row.id==='sector:'+slug))throw new Error('Este setor já existe.');
    await save('cms_pages',{id:'sector:'+slug,title:title.trim(),published:{title:title.trim(),published:false,order:rows.length}});
    await businessSectorsPage();
  },true);
  const grid=element('div',null,main);grid.className='business-admin-grid';
  async function reorder(source,target) {
    if(source===target || !canManage())return;
    const sourceRow=ordered.find(row=>row.id===source), targetRow=ordered.find(row=>row.id===target);
    if(!sourceRow||!targetRow)return;
    const sourceOrder=sourceRow.published?.order ?? ordered.indexOf(sourceRow);
    const targetOrder=targetRow.published?.order ?? ordered.indexOf(targetRow);
    await query(db.from('cms_pages').update({published:{...sourceRow.published,order:targetOrder}}).eq('id',sourceRow.id));
    await query(db.from('cms_pages').update({published:{...targetRow.published,order:sourceOrder}}).eq('id',targetRow.id));
    await businessSectorsPage();
  }
  for(const [index,row] of ordered.entries()) {
    const card=element('article',null,grid);card.className='business-admin-card';card.draggable=canManage();
    card.addEventListener('dragstart',event=>event.dataTransfer.setData('text/plain',row.id));
    card.addEventListener('dragover',event=>event.preventDefault());
    card.addEventListener('drop',event=>{event.preventDefault();void reorder(event.dataTransfer.getData('text/plain'),row.id).catch(error=>announce(error.message,'error'));});
    if(row.published?.coverImage){const photo=element('img',null,card);photo.src=row.published.coverImage;photo.alt='';photo.loading='lazy';}
    element('h2',row.published?.title || row.title,card);
    element('p',row.published?.published===false?'Rascunho':'Publicada',card).className='status-tag';
    element('p',(row.published?.productSlugs?.length || 0)+' produtos associados',card);
    const actions=element('div',null,card);actions.className='toolbar';
    button('Editar',actions,()=>edit(row));
    const preview=element('a','Pré-visualizar',actions);preview.href='/empresas/'+row.id.slice(7)+'/';preview.target='_blank';preview.rel='noopener';
    if(canManage()) {
      button('Duplicar',actions,async()=>{
        const title=prompt('Nome do novo setor');if(!title?.trim())return;
        const slug=slugify(title.trim());if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||rows.some(item=>item.id==='sector:'+slug))throw new Error('Nome do setor inválido ou já utilizado.');
        await save('cms_pages',{id:'sector:'+slug,title:title.trim(),published:{...row.published,title:title.trim(),published:false,order:ordered.length}});
        await businessSectorsPage();
      });
      button(row.published?.published===false?'Ativar':'Desativar',actions,async()=>{
        const next=row.published?.published===false;
        if(next && (!row.published?.description || !row.published?.productSlugs?.length))throw new Error('Adicione uma descrição e produtos verificados antes de publicar.');
        if(!confirm((next?'Publicar':'Desativar')+' este setor?'))return;
        await query(db.from('cms_pages').update({published:{...row.published,published:next}}).eq('id',row.id));
        await businessSectorsPage();
      });
      if(index)button('↑',actions,()=>reorder(row.id,ordered[index-1].id));
      if(index<ordered.length-1)button('↓',actions,()=>reorder(row.id,ordered[index+1].id));
    }
  }
  function edit(row) {
    heading('Editar setor');
    const data=drafts.find(item=>item.id===row.id)?.data || row.published || {};
    const form=panel('Conteúdo empresarial');
    const title=field(form,'Nome do setor',data.title || row.title);
    const slug=field(form,'Endereço da página',row.id.slice(7));slug.disabled=true;
    const heroTitle=field(form,'Título principal',data.heroTitle);
    const description=field(form,'Descrição do setor',data.description,'textarea');
    const heroDescription=field(form,'Texto principal',data.heroDescription,'textarea');
    const coverImage=field(form,'Imagem principal',data.coverImage);
    button('Selecionar imagem da biblioteca',form,()=>selectMedia(entry=>{coverImage.value='/media/'+entry.display_path;markDirty();}));
    const situations=field(form,'Aplicações (uma por linha)',(data.situations || []).join('\n'),'textarea');
    const faq=field(form,'Perguntas frequentes (pergunta | resposta, uma por linha)',(data.faqs || []).map(item=>item.join(' | ')).join('\n'),'textarea');
    const cta=field(form,'Texto do botão de proposta',data.ctaLabel);
    const calculator=field(form,'Mostrar simulador de aquisição',data.calculator || false,'checkbox');
    const seoTitle=field(form,'Título SEO',data.seoTitle);
    const seoDescription=field(form,'Descrição SEO',data.seoDescription,'textarea');
    const picker=group(form,'Produtos associados');
    const search=field(picker,'Pesquisar produtos');
    const items=element('div',null,picker);items.className='business-product-picker';
    const checked=new Set(data.productSlugs || []);
    for(const product of products) {
      const label=element('label',null,items);label.dataset.search=product.name.toLocaleLowerCase('pt-PT');
      const input=element('input',null,label);input.type='checkbox';input.value=product.slug;input.checked=checked.has(product.slug);
      const img=element('img',null,label);img.loading='lazy';
      productPhoto(img,db,product,{canSign:canEditContent()});
      element('span',product.name,label);
    }
    search.addEventListener('input',()=>{for(const item of items.children)item.hidden=!item.dataset.search.includes(search.value.toLocaleLowerCase('pt-PT'));});
    const collect=()=>({...data,title:text(title),heroTitle:text(heroTitle),description:text(description),heroDescription:text(heroDescription),coverImage:text(coverImage),ctaLabel:text(cta),calculator:calculator.checked,seoTitle:text(seoTitle),seoDescription:text(seoDescription),situations:text(situations).split('\n').map(value=>value.trim()).filter(Boolean),faqs:text(faq).split('\n').map(value=>value.split('|').map(part=>part.trim())).filter(value=>value.length===2&&value.every(Boolean)),productSlugs:[...items.querySelectorAll('input:checked')].map(input=>input.value)});
    button('Guardar rascunho',form,async()=>{await save('cms_page_drafts',{id:row.id,data:collect()});done();});
    if(canManage())button('Publicar alterações',form,async()=>{
      const values=collect();
      if(values.published!==false && (!values.description || !values.productSlugs.length))throw new Error('Indique uma descrição e pelo menos um produto publicado.');
      if(!confirm('Publicar estas alterações?'))return;
      await query(db.from('cms_pages').update({title:values.title,published:values}).eq('id',row.id));
      done();await businessSectorsPage();
    },true);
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
const martaQualification = {
  licence:{am:'Carta AM',other:'Outra carta',held:'Carta indicada, categoria por confirmar',none:'Sem carta'},
  payment:{cash:'Pronto pagamento',finance:'Financiamento'},
  benefit:{licence:'Oferta da licença AM',delivery:'Entrega gratuita',insurance:'Seguro automóvel'},
  intent:{finance:'Pedido de financiamento',reserve:'Interesse em reserva',call:'Pedido de chamada','test-drive':'Pedido de test drive'}
};

async function enquiriesPage(initialCode='',initialLead=null,initialDue=false,route={}) {
  heading('Contactos comerciais');
  const indicators=element('div',null,main);
  const commands=toolbar();
  commands.classList.add('contact-commands');
  button('+ Novo contacto',main.querySelector('.page-header'),newContact,true);
  const options=element('details',null,commands);
  element('summary','Mais opções',options);
  const secondaryActions=toolbar(options);
  const controls=element('div',null,main);controls.className='list-controls contact-controls';
  const search=field(controls,'Pesquisar contactos','','search');
  search.placeholder='Nome, email, telefone, zona ou qualificação';
  const filter=field(controls,'Estado','','text',{'':'Todos',...stage});
  const display=field(controls,'Vista','table','text',{table:'Tabela',board:'Quadro de seguimento'});
  const savedView=readPreference('lead-view');
  if(['table','board'].includes(savedView))display.value=savedView;
  const due=field(controls,'Seguimento até hoje',initialDue,'checkbox');
  const advanced=element('details',null,main);advanced.open=Boolean(initialCode);element('summary','Filtros',advanced);
  commands.append(advanced);
  for(const input of [filter,due])advanced.append(input.closest('label'));
  display.closest('label').hidden=true;
  const switcher=viewSwitcher(controls,'Vista dos contactos',{table:'Lista',board:'Kanban'},display.value,key=>{
    display.value=key;display.dispatchEvent(new Event('change'));
  });
  display.addEventListener('change',()=>switcher.select(display.value));
  const filters=element('div',null,advanced);filters.className='list-controls';
  const [people,products,categories,campaigns]=await Promise.all([canManage()?list('cms_users','user_id'):[],list('cms_products','name'),
    list('cms_categories','name'),list('cms_campaigns','name')]);
  const selections=items=>({'':'Todos',...Object.fromEntries(items.map(item=>[item.id,item.name]))});
  const refCode=field(filters,'Código de referência',typeof initialCode==='string'?initialCode:'');
  const zone=field(filters,'Localização ou zona');
  const payment=field(filters,'Modalidade de pagamento','','text',{'':'Todas',...martaQualification.payment});
  const affiliate=field(filters,'Nome do parceiro');
  const product=field(filters,'Produto','','text',selections(products));
  const category=field(filters,'Categoria','','text',selections(categories));
  const campaign=field(filters,'Campanha','','text',selections(campaigns));
  const employee=field(filters,'Colaborador','','text',selections(people.map(person=>({id:person.user_id,name:person.display_name || person.user_id.slice(0,8)}))));
  const from=field(filters,'Recebido desde','','date'),until=field(filters,'Recebido até','','date');
  const result=element('p',null,main);result.setAttribute('role','status');
  const content=element('div',null,main);
  const params=page=>({p_search:text(search),p_stage:filter.value||null,p_page:page,p_due:due.checked,p_filters:{
    zone:text(zone)||null,payment:payment.value||null,code:text(refCode)||null,affiliate:text(affiliate)||null,product:product.value||null,category:category.value||null,
    campaign:campaign.value||null,employee:employee.value||null,from:from.value||null,until:until.value||null,unread:route.naoLidas||''
  }});
  const quickFilters=toolbar(controls);quickFilters.classList.add('lead-quick-filters');
  const choices=[['Todos','',''],['Por contactar','new',''],['Em negociação','negotiation','']];
  if(people.some(person=>person.user_id===signedInUser?.id))choices.push(['Meus','',signedInUser.id]);
  const pills=choices.map(([label,status,owner])=>({
    status,owner,control:button(label,quickFilters,()=>{resetFilters();filter.value=status;employee.value=owner;return paint();})
  }));
  const listControls={q:search,estado:filter,modo:display,seguimento:due,referencia:refCode,zona:zone,
    pagamento:payment,parceiro:affiliate,produto:product,categoria:category,campanha:campaign,
    colaborador:employee,desde:from,ate:until};
  for(const [key,control] of Object.entries(listControls))if(route[key]!==undefined) {
    if(control.type==='checkbox')control.checked=route[key]==='1';
    else if(control.tagName!=='SELECT' || Array.from(control.options).some(option=>option.value===route[key]))control.value=route[key];
  }
  switcher.select(display.value);
  if(Object.keys(route).some(key=>key in listControls && !['q','modo'].includes(key)))advanced.open=true;
  const saveListRoute=page=>{
    const filters=Object.fromEntries(Object.entries(listControls).map(([key,control])=>[key,
      control.type==='checkbox'?(control.checked?'1':''):control.value]));
    if(route.naoLidas)filters.naoLidas=route.naoLidas;
    if(filters.modo==='table')delete filters.modo;
    routeDetail(activeArea?.label==='Clientes e vendas'?'Clientes e vendas':'Contactos comerciais',
      {...filters,pagina:page>0?page:''},true);
  };
  const unreadFilters=[['marta','Respondeu à Marta'],['team','Conversa assumida']].map(([kind,label])=>{
    const control=button(label,quickFilters,()=>{route.naoLidas=route.naoLidas===kind?'':kind;return paint();});
    control.classList.add(kind==='team'?'filter-reply-team':'filter-reply-marta');
    return {kind,control};
  });
  let version=0,timer;
  let expandedPreview=null,listSnapshot;
  if(initialLead) return edit(initialLead);
  const resetFilters=()=>{
    for(const input of Object.values(listControls)){
      if(input===display)continue;
      if(input.type==='checkbox')input.checked=false;
      else input.value='';
    }
    route.naoLidas='';
    advanced.open=false;
  };
  const refreshIndicators=()=>contactIndicators({parent:indicators,db,button,
    filter:value=>{resetFilters();filter.value=value;return paint();},
    unread:value=>{resetFilters();route.naoLidas=value;return paint();},
    today:()=>{resetFilters();due.checked=true;advanced.open=true;return paint();}
  });
  void refreshIndicators();
  button('Limpar filtros',advanced,()=>{resetFilters();return paint();});
  async function paint(page=0,snapshot) {
    activeListPage=page;
    const request=++version;
    if(!content.isConnected)return;
    saveListRoute(page);
    for(const {kind,control} of unreadFilters)control.setAttribute('aria-pressed',String(route.naoLidas===kind));
    for(const {status,owner,control} of pills)control.setAttribute('aria-pressed',String(!route.naoLidas && !due.checked && filter.value===status && employee.value===owner));
    result.textContent='A carregar contactos…';content.replaceChildren();
    try {
      const {items,total}=snapshot || await query(db.rpc('cms_search_referral_leads',params(page)));
      if(request!==version || !content.isConnected) return;
      listSnapshot=JSON.stringify({items,total});
      expandedPreview=null;
      result.textContent=total===1?'1 contacto encontrado':total+' contactos encontrados';
      if(!items.length) {element('p','Sem contactos para os filtros atuais.',content);return;}
      if(display.value==='board') {
        const board=element('div',null,content);board.className='lead-board';board.tabIndex=0;
        board.setAttribute('aria-label','Quadro de contactos nesta página');
        for(const [key,label] of Object.entries(stage)) {
          if(filter.value && filter.value!==key) continue;
          const lane=element('section',null,board);lane.className='panel';
          const matches=items.filter(item=>item.status===key);
          const heading=element('h2',label,lane);
          element('span',matches.length,heading).className='status-tag';
          for(const item of matches) {
            const card=element('article',null,lane);
            card.dataset.leadId=item.id;
            button(item.name,card,()=>edit(item.id));
            contactLinks(card,item);
            if(item.has_unread_marta_reply)element('span','Respondeu à Marta',card).className='status-tag status-unread status-reply-marta';
            if(item.has_unread_team_reply)element('span','Resposta à equipa',card).className='status-tag status-unread status-reply-team';
            if(item.code)element('p',item.affiliate+' · '+item.code,card);
            if(item.location_zone) element('p',item.location_zone,card);
            if(item.assigned_agent_name) element('p','Comercial · '+item.assigned_agent_name,card);
            if(item.follow_up) element('p','Seguimento · '+formatDay(item.follow_up),card);
            const move=field(card,'Mover para',item.status,'text',stage);
            move.setAttribute('aria-label','Mover '+item.name+' para outro estado');
            move.onchange=async()=>{
              if(move.value===item.status)return;
              move.disabled=true;
              try {
                await query(db.rpc('cms_move_lead_stage',{p_id:item.id,p_previous:item.status,p_stage:move.value}));
                announce('Estado do contacto atualizado.');
                void refreshIndicators();
                await paint(page);
              } catch(error) {
                move.value=item.status;
                announce(error.message,'error');
              } finally {move.disabled=false;}
            };
          }
          if(!matches.length) element('p','Sem contactos nesta página.',lane);
        }
      } else {
        const table=makeTable(['Nome','Email','Telefone','Estado','Mensagem','Referência','Seguimento','Localização','Qualificação','Comercial','Ações'],content,'leads');
        table.closest('.table-scroll').classList.add('lead-table');
        for(const item of items) {
          const shortQualification=[martaQualification.licence[item.license_status],martaQualification.payment[item.payment_preference],
            martaQualification.benefit[item.campaign_choice]].filter(Boolean).join(' · ');
          const tr=row(table,[item.name,item.email,item.phone,null,null,item.code?item.affiliate+' · '+item.code:'—',formatDay(item.follow_up),
            item.location_zone,shortQualification || (item.qualification_summary?'Ver ficha':null),item.assigned_agent_name]);
          tr.dataset.leadId=item.id;
          decorateContact(tr,item,stage);
          if(item.has_unread_marta_reply)element('span','Respondeu à Marta',tr.cells[4]).className='status-tag status-unread status-reply-marta';
          if(item.has_unread_team_reply)element('span','Resposta à equipa',tr.cells[4]).className='status-tag status-unread status-reply-team';
          const phone=String(item.phone || '').replace(/[\s().-]/g,'');
          if(/^\+?\d{7,15}$/.test(phone)) {
            tr.cells[2].replaceChildren();
            element('a',item.phone,tr.cells[2]).href='tel:'+phone;
          }
          const actions=element('td',null,tr);
          contactLinks(actions,item);
          button('Abrir contacto',actions,()=>edit(item.id));
          const preview=button(null,actions,()=>{
            dialogTitle(item.name||'Contacto','side');
            return contactPreview({db,item,button,parent:dialogContent,stage,submitButton,onChange:refreshIndicators,
              open:()=>{dialog.close();return edit(item.id);}});
          });
          preview.className='lead-preview';
          preview.title='Vista rápida';
          preview.setAttribute('aria-label','Vista rápida de '+(item.name||item.phone||'contacto'));
          preview.append(icon('eye'));
          element('span','Vista rápida',preview);
          const openInlinePreview=event=>{
            if(event?.target?.closest?.('a,button,input,select,textarea'))return;
            if(expandedPreview){expandedPreview.remove();expandedPreview=null;}
            if(tr.classList.contains('lead-row-expanded')){tr.classList.remove('lead-row-expanded');return;}
            tr.classList.add('lead-row-expanded');
            const expanded=document.createElement('tr');
            expanded.className='lead-inline-row';
            const cell=document.createElement('td');
            cell.colSpan=table.querySelector('thead tr')?.cells.length || tr.cells.length;
            expanded.append(cell);
            tr.after(expanded);
            const panel=element('div',null,cell);
            expandedPreview=expanded;
            void inlineConversationPreview({parent:panel,item,db,button,open:()=>edit(item.id),onChange:async action=>{
              if(action==='takeover') await query(setConversationPaused(db,item.id,true,item.source));
              await paint(page);
            }});
          };
          tr.addEventListener('click',openInlinePreview);
          const inlineButton=button('Abrir preview',actions,()=>openInlinePreview());
          inlineButton.className='quiet lead-inline-trigger';
          inlineButton.setAttribute('aria-label','Abrir pré-visualização de '+(item.name||item.phone||'contacto'));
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
    if(!requireClean())return;
    clearTimeout(timer);
    const entryURL=location.href;
    const [item,users,activity,campaigns,attribution,whatsapp]=await Promise.all([
      query(db.from('cms_enquiries').select().eq('id',id).single()),
      canManage()?list('cms_users','user_id'):[],
      query(db.from('cms_lead_activity').select('event,stage,occurred_at').eq('lead_id',id).order('occurred_at',{ascending:false}).limit(50)),
      canManage()?query(db.from('cms_campaigns').select('id,name,archived').order('name').limit(500)):[],
      db.rpc('cms_lead_referral',{p_id:id}),
      conversationStatus(db,id)
    ]);
    if(entryURL!==location.href || pendingHistory)return;
    routeDetail('Contactos comerciais',{contacto:id,...(route.proposta==='1' && {proposta:'1'})});
    if(route.proposta==='1')return leadProposal(item,products,()=>backToArea('Contactos comerciais'));
    heading(item.name);
    const workspace=element('div',null,main);workspace.className='lead-detail';
    const columns=element('div',null,workspace);columns.className='lead-detail-columns';
    const overview=panel(null,columns);overview.classList.add('lead-overview');
    const commercial=element('section',null,columns);commercial.className='lead-commercial';
    const shortcuts=toolbar(overview);
    button('Voltar aos contactos',shortcuts,()=>backToArea('Contactos comerciais'));
    const phone=String(item.phone || '').replace(/[\s().-]/g,'');
    if(/^\+?\d{7,15}$/.test(phone))element('a','Ligar · '+item.phone,shortcuts).href='tel:'+phone;
    if(item.location_zone)element('span',item.location_zone,shortcuts).className='muted';
    const whatsappNumber=whatsapp.data?.phone || (item.source==='whatsapp' ? String(item.phone || '').replace(/^\+/,'') : '');
    if(/^\d{7,15}$/.test(whatsappNumber) || ['web','messenger'].includes(whatsapp.data?.channel)) {
      const actions=shortcuts;actions.classList.add('lead-conversation-actions');
      if(whatsappNumber) {
        const link=element('a','Abrir conversa no WhatsApp ↗',actions);
        link.href='https://wa.me/'+whatsappNumber;link.target='_blank';link.rel='noopener noreferrer';
      }
      if(whatsapp.data) {
        const {paused}=whatsapp.data;
        element('strong',paused?(item.assigned_agent_name?'Assumida por '+item.assigned_agent_name:'Equipa em atendimento'):'Marta ativa',actions).className='status-tag';
        if(whatsapp.data.canOperate!==false)button(paused?'Retomar a Marta':'Assumir conversa',actions,async()=>{
          if(!requireClean()) return;
          await query(setConversationPaused(db,item.id,!paused,whatsapp.data.channel));
          done(paused?'A Marta volta a responder às próximas mensagens.':'A equipa ficou responsável pelas próximas mensagens.');
          await edit(id);
        });
      }
    }
    if(whatsapp.data)renderContactChat(overview,id,whatsapp.data);
    if(item.qualification_summary || ['sandrine','web'].includes(item.source) || whatsapp.data || item.sales_contact_requested_at) {
      const qualification=panel('Qualificação da Marta');
      const renderQualification=()=>{
        qualification.replaceChildren();element('h2','Qualificação da Marta',qualification);
        const fields=element('dl',null,qualification);fields.className='details-list';
        const profile=item.qualification_summary?.startsWith('Temperatura: ');
        if(profile){
          for(const line of item.qualification_summary.split('\n')){
            const at=line.indexOf(': ');
            if(at<1)continue;
            element('dt',line.slice(0,at),fields);
            element('dd',line.slice(at+2),fields);
          }
        }else if(item.qualification_summary)element('p',item.qualification_summary,qualification).style.whiteSpace='pre-line';
        const benefit=martaQualification.benefit[item.campaign_choice];
        const conversation=whatsapp.data?.channel==='messenger'
          ? whatsapp.data.paused?'Messenger · Equipa em atendimento':'Messenger · Marta ativa'
          : whatsapp.data?.channel==='web'
          ? whatsapp.data.paused?'Chat do site · Equipa em atendimento':'Chat do site · Acompanhamento pedido, Marta ativa'
          : whatsapp.data
          ? whatsapp.data.paused?'WhatsApp · Equipa em atendimento':whatsapp.data.followUp?'WhatsApp · Acompanhamento pedido, Marta ativa':'WhatsApp · Marta ativa'
          : item.source==='sandrine'?'Chat do site · Pedido de contacto recebido':null;
        for(const [label,value] of [
          ['Localização',!profile && item.location_zone],['Carta de condução',!profile && martaQualification.licence[item.license_status]],
          ['Idade indicada',!profile && item.age_info && item.age_info+' anos'],
          ['Apoio dos pais ou encarregado de educação',item.age_info && item.age_info<18 && item.parental_support!==null && item.parental_support!==undefined
            ? item.parental_support?'Confirmado':'Sem apoio indicado pelo cliente':null],
          ['Modalidade de pagamento',!profile && martaQualification.payment[item.payment_preference]],
          ['Campanha',benefit && (item.campaign_choice_confirmed?'Escolha confirmada · ':'Interesse indicado · ')+benefit],
          ['Intenção',martaQualification.intent[item.qualification_intent]],['Conversa',conversation],
          ['Melhor hora para ligar',item.sales_contact_availability],['Comercial que assumiu a lead',item.assigned_agent_name],
          ['Alerta à equipa',item.sales_contact_requested_at && (item.lead_notified_at?'Primeiro alerta enviado':'A aguardar envio')]
        ]) {
          if(!value)continue;
          element('dt',label,fields);element('dd',value,fields);
        }
        if(!item.qualification_summary) element('p','Ainda sem dados de qualificação.',qualification);
        if(canManageSales() && item.sales_contact_requested_at && !item.assigned_agent_id) {
          button('Tentar alertas pendentes',qualification,async()=>{
            if(!requireClean())return;
            const result=await salesRequest('/admin/sales-leads/'+id+'/retry','POST');
            done(result.sent?result.sent+' alerta(s) aceite(s) pela Meta.':'Não foram enviados novos alertas.');
            await edit(id);
          });
        }
      };
      renderQualification();
      const qualificationColumns='qualification_summary,location_zone,license_status,age_info,parental_support,payment_preference,campaign_choice,campaign_choice_confirmed,qualification_intent,sales_contact_availability,assigned_agent_name,sales_contact_requested_at,lead_notified_at,assigned_agent_id';
      let qualificationSnapshot=JSON.stringify(qualificationColumns.split(',').map(key=>item[key]));
      startLiveRefresh({connected:()=>qualification.isConnected,refresh:async current=>{
        const fresh=await query(db.from('cms_enquiries').select(qualificationColumns).eq('id',id).single());
        if(!current())return;
        const snapshot=JSON.stringify(qualificationColumns.split(',').map(key=>fresh[key]));
        if(snapshot===qualificationSnapshot)return;
        qualificationSnapshot=snapshot;Object.assign(item,fresh);renderQualification();
      }});
    }
    const commercialActions=toolbar(commercial);commercialActions.classList.add('lead-commercial-actions');
    if(canManage()) button('Registar venda deste contacto',commercialActions,async()=>{
      if(!requireClean()) return;
      await openArea({...areas.get('Vendas'),route:{venda:'nova',contacto:item.id},action:()=>commerce.sales(item)});
    });
    button('Criar proposta comercial',commercialActions,async()=>{
      if(!requireClean())return;
      done('');
      routeDetail('Contactos comerciais',{contacto:id,proposta:'1'});
      await leadProposal(item,products,()=>backToArea('Contactos comerciais'));
    },true);
    const form=panel('Pedido comercial',commercial);form.classList.add('lead-request');
    const contact=element('dl',null,form);contact.className='details-list';
    for(const [label,value] of [['Email',item.email],['Telefone',item.phone],['Empresa',item.company]]) {
      if(!value) continue;
      element('dt',label,contact);
      const detail=element('dd',null,contact);
      const email=label==='Email' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
      const phone=label==='Telefone' && /^\+?[\d\s()-]{6,30}$/.test(value);
      if(email || phone) element('a',value,detail).href=email?'mailto:'+encodeURIComponent(value):'tel:'+value.replace(/[^\d+]/g,'');
      else detail.textContent=value;
    }
    element('p',item.message,form);
    const source=item.source==='sandrine'?(supportAssistantName || 'Assistente virtual'):item.source;
    element('p','Origem: '+source,form);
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
    const detailLabels={tipo_pedido:'Tipo de pedido',purchase_timing:'Prazo indicado',preferencia_contacto:'Canal de contacto preferido'};
    for(const [key,value] of Object.entries(item.details || {})) if(value && key!=='whatsapp_assistant') {
      const displayed=key==='preferencia_contacto'?({email:'Email',telefone:'Telefone'}[value] || value):value;
      element('p',(detailLabels[key] || key)+': '+displayed,form);
    }
    const requestFields=element('div',null,form);requestFields.className='lead-request-fields';
    const state=field(requestFields,'Estado',item.status,'text',stage);
    const notes=field(requestFields,'Notas internas',item.notes,'textarea');
    notes.closest('label').classList.add('lead-request-notes');
    const follow=field(requestFields,'Próximo contacto',item.follow_up,'date');
    const assigned=canManage()?field(requestFields,'Colaborador',item.assigned_to || '','text',{'':'Sem atribuição',...Object.fromEntries(users.filter(user=>user.enabled || user.user_id===item.assigned_to).map(user=>[user.user_id,user.display_name || roles[user.role]+' · '+user.user_id.slice(0,8)]))}):null;
    const campaign=canManage()?field(requestFields,'Campanha',item.campaign_id || '','text',{'':'Sem campanha',...Object.fromEntries(
      campaigns.filter(entry=>!entry.archived || entry.id===item.campaign_id).map(entry=>[entry.id,entry.name]))}):null;
    const estimate=canManage()?field(requestFields,'Valor estimado (€)',item.estimated_value,'number'):null;
    if(estimate){estimate.min='0';estimate.step='.01';}
    submitButton(form,'Guardar contacto',async()=>{
      const updates={status:state.value,notes:text(notes),follow_up:follow.value || null};
      if(assigned) await query(db.from('cms_enquiries').update({...updates,assigned_to:assigned.value || null,
        campaign_id:campaign.value || null,estimated_value:number(estimate)}).eq('id',item.id).select().single());
      else await query(db.rpc('cms_update_assigned_enquiry',{enquiry_id:item.id,new_status:updates.status,new_notes:updates.notes,new_follow_up:updates.follow_up}));
      done();await edit(id);
    });
    agendaEditor({parent:commercial,db,lead:item,button,submitButton});
    if(whatsapp.data)mountLearningCapture({parent:commercial,id,db,element,button,field,announce});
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
      for(const entry of activity) row(history,[lisbonDateTime.format(new Date(entry.occurred_at)),
        events[entry.event],stage[entry.stage]]);
    }
    const proposals=element('section',null,main);proposals.className='panel';
    element('h2','Propostas comerciais',proposals);
    const saved=await db.from('cms_lead_proposals').select().eq('lead_id',id).order('created_at',{ascending:false}).limit(25);
    if(!proposals.isConnected)return;
    if(saved.error || !saved.data.length)element('p',saved.error?'Propostas indisponíveis.':'Ainda não existem propostas para este contacto.',proposals);
    else {
      const entries=makeTable(['Proposta','Produto','Validade','Ações'],proposals);
      for(const proposal of saved.data) {
        const tr=row(entries,[proposal.id.slice(0,8).toUpperCase(),proposal.product_name,formatDay(proposal.valid_until)]);
        button('Consultar',element('td',null,tr),async()=>{
          if(!requireClean())return;
          done('');showProposal(proposal,()=>edit(id));
        });
      }
    }
    if(canManage()) {
      const sales=element('section',null,main);sales.className='panel';
      element('h2',item.customer_id?'Vendas da conta verificada':'Vendas deste contacto',sales);
      const salesQuery=db.from('cms_sales').select('sold_on,quantity,net_revenue,vat_amount,payment_status,delivery_status,cms_products(name)')
        .order('sold_on',{ascending:false}).limit(25);
      const {data,error}=await salesQuery.eq(item.customer_id?'customer_id':'lead_id',item.customer_id || id);
      if(!sales.isConnected)return;
      if(error || !data.length)element('p',error?'Histórico de vendas indisponível.':'Ainda não existem vendas associadas.',sales);
      else {
        const results=makeTable(['Venda','Produto','Unidades','Total com IVA','Pagamento','Entrega'],sales);
        for(const entry of data) row(results,[formatDay(entry.sold_on),entry.cms_products?.name || '—',entry.quantity,
          euro.format(Number(entry.net_revenue)+Number(entry.vat_amount)),({pending:'Pendente',partial:'Parcial',paid:'Pago'})[entry.payment_status],
          ({pending:'Pendente',scheduled:'Agendada',delivered:'Entregue'})[entry.delivery_status]]);
      }
    }
  }
  if(canManage()) button('Exportar resultados CSV',secondaryActions,async()=>{
    const entries=[];
    const criteria=params(0);
    for(let page=0;;page++) {
      const {items,total}=await query(db.rpc('cms_search_referral_leads',{...criteria,p_page:page}));
      entries.push(...items);
      if(entries.length>=total || items.length<25) break;
    }
    downloadCsv('contactos-luzion.csv',['Nome','Email','Telefone','Empresa','Origem','Estado','Parceiro','Código','Recebido','Seguimento','Localização','Qualificação'],
      entries.map(item=>[item.name,item.email,item.phone,item.company,item.source,stage[item.status],item.affiliate,item.code,item.created_at,item.follow_up,item.location_zone,item.qualification_summary]));
  });
  if(canReviewWhatsAppContacts()) button('Pré-visualizar contactos do WhatsApp',secondaryActions,()=>whatsappContactRecoveryPreview());
  search.oninput=()=>{version++;clearTimeout(timer);timer=setTimeout(paint,220);};
  for(const control of [filter,display,due,refCode,zone,payment,affiliate,product,category,campaign,employee,from,until]) control.onchange=()=>{
    clearTimeout(timer);
    if(control===display)writePreference('lead-view',display.value);
    void paint();
  };
  const initialPage=/^\d{1,5}$/.test(route.pagina || '')?Number(route.pagina):0;
  void paint(initialPage);
  const listPoll=startLiveRefresh({connected:()=>content.isConnected,
    refresh:async current=>{
      const polledVersion=version;
      const snapshot=await query(db.rpc('cms_search_referral_leads',params(activeListPage)));
      if(!current() || polledVersion!==version)return;
      // Do not replace an open preview, focused control or unsaved inline edit.
      if(JSON.stringify({items:snapshot.items,total:snapshot.total})!==listSnapshot && !content.contains(document.activeElement) && !expandedPreview?.isConnected){
        await paint(activeListPage,snapshot);
      }
      if(current())await refreshIndicators();
    },onError:()=>{result.textContent='Atualização automática interrompida. Voltaremos a tentar.';}
  });
  const listObserver=new MutationObserver(()=>{
    if(!content.isConnected){listPoll.stop();listObserver.disconnect();}
  });
  listObserver.observe(main,{childList:true});
  async function whatsappContactRecoveryPreview() {
    dialogTitle('Contactos recebidos pelo WhatsApp','whatsapp-recovery');
    const result=element('p','A analisar o histórico guardado da Marta…',dialogContent);
    const body=element('div',null,dialogContent);
    async function refresh() {
      body.replaceChildren();result.textContent='A analisar o histórico guardado da Marta…';
      try {
        const preview=await query(db.rpc('cms_whatsapp_contact_recovery_preview'));
        const counts=preview.counts || {new:0,existing:0,ambiguous:0};
        result.textContent=`${counts.new} novos · ${counts.existing} já existentes · ${counts.ambiguous} ambíguos. A pré-visualização não altera contactos.`;
        const items=Array.isArray(preview.contacts)?preview.contacts:[];
        if(!items.length) {element('p','Ainda não existem conversas guardadas para recuperar.',body);return;}
        const table=makeTable(['Classificação','Nome','Email','Telefone','Fichas encontradas'],body,'whatsapp-recovery');
        for(const item of items.slice(0,200)) {
          const label={novo:'Novo contacto',existente:'Já existe',ambiguo:'Rever manualmente'}[item.classification] || 'Por classificar';
          const tr=row(table,[label,item.name || 'Nome por indicar',item.email || '—',item.phone,
            item.classification==='ambiguo'?`${item.matches?.length || item.enquiryIds?.length || 0} fichas`:'—']);
          tr.cells[0].querySelector('span')?.classList.add(item.classification==='ambiguo'?'status-warning':'status-tag');
          for(const match of Array.isArray(item.matches)?item.matches:[]) {
            const action=button('Abrir ficha: '+(match.name || match.id.slice(0,8)),element('td',null,tr),()=>{
              dialog.close();return openArea({...areas.get('Contactos comerciais'),action:()=>enquiriesPage('',match.id)});
            });
            action.className='quiet';
          }
        }
        if(items.length>200)element('p',`A pré-visualização mostra 200 de ${items.length} conversas.`,body);
        if(counts.new>0) button(`Importar ${counts.new} contactos novos`,body,async()=>{
          if(!confirm(`Importar ${counts.new} contactos sem ficha correspondente? As fichas existentes e os casos ambíguos serão preservados.`))return;
          const imported=await query(db.rpc('cms_import_whatsapp_contacts'));
          announce(`${imported.imported || 0} contactos importados; ${imported.ambiguous || 0} números ficaram para revisão.`);
          await refresh();
          await paint();
        },true);
      } catch(error) {
        result.textContent=error.message || 'Não foi possível preparar a pré-visualização.';
      }
    }
    await refresh();
  }
}
async function leadProposal(lead,products,back) {
  heading('Criar proposta comercial',lead.name);
  button('Voltar ao contacto',toolbar(),()=>{
    if(requireClean()){done('');return back();}
  });
  const form=panel('Produto e condições');
  const vehicle=field(form,'Produto',lead.product_id || '','text',{'':'Selecione um produto',
    ...Object.fromEntries(products.filter(item=>item.status!=='archived' && (canManage() || item.status==='published')).map(item=>[item.id,item.name]))});
  vehicle.required=true;
  const quantity=field(form,'Quantidade',1,'number');quantity.required=true;quantity.min='1';quantity.max='1000';quantity.step='1';
  const unit=field(form,'Preço por unidade sem IVA (€)','','number');unit.required=true;unit.min='0';unit.step='.01';
  const tax=field(form,'Taxa de IVA (%)',VAT_RATE,'number');tax.readOnly=true;
  const until=field(form,'Válida até','','date');until.required=true;until.min=todayInLisbon();
  const terms=field(form,'Condições para o cliente','','textarea');terms.maxLength=3000;
  const total=element('output',null,form);total.setAttribute('aria-live','polite');
  const update=()=>{
    const count=number(quantity),price=number(unit);
    total.textContent=count==null || price==null?'Indique o preço unitário sem IVA.':
      'Total com IVA ('+VAT_RATE+'%) · '+euro.format(withVat(count*price));
  };
  const updateProduct=()=>{unit.value=productNetPrice(products.find(item=>item.id===vehicle.value)) ?? '';update();};
  for(const input of [quantity,unit])input.addEventListener('input',update);
  vehicle.onchange=updateProduct;updateProduct();
  const id=crypto.randomUUID();
  submitButton(form,'Guardar proposta',async()=>{
    const proposalId=await query(db.rpc('cms_make_lead_proposal',{p_id:id,p_lead:lead.id,p_product:vehicle.value,
      p_quantity:number(quantity),p_unit_net:number(unit),p_vat_rate:VAT_RATE,p_valid_until:until.value,p_terms:text(terms)}));
    const saved=await query(db.from('cms_lead_proposals').select().eq('id',proposalId).single());
    done('Proposta guardada.');
    showProposal(saved,back);
  });
}
function showProposal(proposal,back) {
  heading('Consultar proposta');
  const actions=toolbar();
  button('Voltar ao contacto',actions,back);
  button('Imprimir ou guardar PDF',actions,()=>window.print(),true);
  const document=element('article',null,main);document.className='panel proposal-document';document.id='lead-proposal-print';
  element('p','Luzion',document).className='proposal-brand';
  element('h2','Proposta comercial',document);
  const values=element('dl',null,document);values.className='details-list';
  const subtotal=Number(proposal.unit_net)*proposal.quantity;
  for(const [label,value] of [
    ['Referência',proposal.id.slice(0,8).toUpperCase()],['Cliente',proposal.recipient],
    ['Data de emissão',formatDay(proposal.created_at)],['Válida até',formatDay(proposal.valid_until)],
    ['Produto',proposal.product_name],['Unidades',proposal.quantity],['Preço unitário sem IVA',euro.format(proposal.unit_net)],
    ['Subtotal sem IVA',euro.format(subtotal)],['IVA',Number(proposal.vat_rate).toLocaleString('pt-PT')+'%'],
    ['Total com IVA',euro.format(subtotal*(1+Number(proposal.vat_rate)/100))]
  ]) {
    element('dt',label,values);element('dd',value,values);
  }
  if(proposal.terms) {
    element('h3','Condições',document);
    element('p',proposal.terms,document).className='proposal-terms';
  }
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
  const users=await query(db.rpc('cms_account_directory'));
  const commands=toolbar();
  button('Acesso de influenciadores',commands,referrals.dashboard);
  button('Acesso de fornecedores',commands,()=>openArea(areas.get('Fornecedores')));
  const availableRoles=member.role==='super'?roles:Object.fromEntries(['admin','commercial','editor','analyst'].map(key=>[key,roles[key]]));
  const groups=[
    ['','Todas as contas',()=>true],
    ['active','Equipa ativa',user=>user.enabled],
    ['pending','Por aprovar',user=>!user.role && user.requested],
    ['none','Sem acesso ao CRM',user=>!user.role && !user.requested],
    ['admins','Administradores',user=>['admin','super'].includes(user.role)]
  ];
  const stats=element('div',null,main);stats.className='metrics';
  const surface=panel('Contas');
  const controls=toolbar(surface);
  const search=field(controls,'Pesquisar por nome ou email','','search');
  const filters=toolbar(surface);
  const status=element('p',null,surface);status.setAttribute('role','status');
  const table=makeTable(['Utilizador','Cargo','Acesso ao CRM','Conta criada','Ações'],surface);
  const normalize=value=>String(value || '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
  let selected='';
  const groupButtons=new Map();
  const select=key=>{selected=key;paint();};
  for(const [key,label,test] of groups) {
    const card=element('article',null,stats);
    const control=button(null,card,()=>select(key));
    element('strong',String(users.filter(test).length),control);
    element('div',label,control);
    groupButtons.set(key,control);
  }
  const chips=new Map();
  for(const [key,label] of [['','Todos'],['pending','Por aprovar'],['none','Sem acesso'],...Object.entries(roles)]) {
    chips.set(key,button(label,filters,()=>select(key)));
  }
  const rows=users.map(user=>{
    const account=user.display_name || user.email || 'Conta sem email';
    const access=user.role?(user.enabled?'Ativo':'Inativo'):(user.requested?'Por aprovar':'Sem acesso');
    const tr=row(table,[account,null,null,user.joined_at?new Intl.DateTimeFormat('pt-PT',{dateStyle:'medium',timeZone:'Europe/Lisbon'}).format(new Date(user.joined_at)):'—']);
    if(user.email && user.display_name) element('div',user.email,tr.cells[0]).className='muted';
    element('span',roles[user.role] || user.role || 'Sem cargo',tr.cells[1]).className='status-tag';
    element('span',access,tr.cells[2]).className=user.enabled?'status-tag status-active':'status-tag';
    button('Gerir',element('td',null,tr),()=>manage(user,account));
    return {user,tr};
  });
  function paint() {
    const matches=groups.find(([key])=>key===selected)?.[2] || (user=>user.role===selected);
    const term=normalize(search.value);
    let count=0;
    for(const {user,tr} of rows) {
      tr.hidden=!matches(user) || !normalize([user.display_name,user.email].join(' ')).includes(term);
      if(!tr.hidden)count++;
    }
    for(const set of [chips,groupButtons]) for(const [key,control] of set) {
      control.setAttribute('aria-pressed',String(key===selected));
      control.classList.toggle('primary',key===selected);
    }
    status.textContent=count?count+(count===1?' conta':' contas'):'Sem contas para estes filtros.';
  }
  function manage(user,account) {
    dialogTitle('Gerir utilizador');
    element('p',account,dialogContent);
    if(user.email && user.email!==account)element('p',user.email,dialogContent);
    if((user.role && (member.role!=='super' && user.role==='admin' || !Object.hasOwn(availableRoles,user.role))) || !user.email_confirmed) {
      element('p',user.email_confirmed?'As permissões deste cargo são geridas por um superadministrador.':'A conta precisa de confirmar o endereço de email.',dialogContent);
    } else {
      const role=field(dialogContent,'Cargo',user.role || '','text',{'':'Escolher cargo',...availableRoles});
      const active=field(dialogContent,'Acesso ao CRM',user.enabled || !user.role,'checkbox');
      if(user.user_id===member.user_id)active.disabled=true;
      button(user.role?'Guardar acesso':'Atribuir cargo',dialogContent,async()=>{
        if(!role.value)throw new Error('Escolhe um cargo.');
        await query(db.rpc('cms_set_staff_access',{p_account:user.user_id,p_role:role.value,p_enabled:active.checked,p_name:user.display_name || ''}));
        dialog.close();done('Acesso atualizado.');await usersPage();
      },true);
    }
    button('Fechar',dialogContent,()=>dialog.close());
  }
  search.oninput=paint;paint();
}
function renderContactChat(overview,id,conversation) {
  const section=element('section',null,overview);
  section.className='contact-chat';
  element('h2','Conversa · '+(conversation.channel==='messenger'?'Messenger':conversation.channel==='web'?'Site':'WhatsApp'),section);
  const windowNotice=element('p',null,section);windowNotice.setAttribute('role','status');
  let replyState=operatorReplyState(conversation),sendButton,sending=false;
  const paintReplyState=()=>{windowNotice.textContent=conversation.canOperate===false?'Acesso de leitura. As respostas e alterações mantêm as permissões do responsável.':operatorReplyNotice(replyState);if(conversation.channel==='messenger'&&replyState.windowOpen===false)windowNotice.textContent='A janela de 24 horas terminou. Aguarde uma nova mensagem do cliente.';windowNotice.hidden=!['whatsapp','messenger'].includes(conversation.channel)||!windowNotice.textContent;if(sendButton){const blocked=conversation.canOperate===false||!replyState.paused||replyState.windowOpen===false;sendButton.setAttribute('aria-disabled',String(blocked));sendButton.disabled=sending||blocked;}};
  paintReplyState();
  const history=element('div',null,section);history.className='contact-chat-history';
  history.setAttribute('role','log');
  const endpoint='/admin/sales-leads/'+id+'/conversation';
  let revision,refreshing=false,retryTimer;
  let markedRead=false;
  const live=element('span','A carregar conversa…',section);live.className='contact-chat-live';
  const markRead=async()=>{
    await query(db.rpc('cms_mark_customer_reply_read',{p_enquiry:id}));
    markedRead=true;
    const {data,error}=await db.rpc('cms_customer_reply_notifications');
    if(!error)setNotificationBadge({unreadCount:data?.total,unreadMartaCount:data?.martaTotal,unreadTeamCount:data?.teamTotal});
  };
  const refresh=async(manual=false)=>{
    if(refreshing || !section.isConnected || (document.hidden && !manual))return;
    refreshing=true;
    try {
      const result=await salesRequest(endpoint,'GET',null,revision?{'X-Chat-Revision':revision}:{});
      if(!section.isConnected)return;
      live.textContent='';
      if(typeof result.canOperate==='boolean')conversation.canOperate=result.canOperate;
      if(result.replyState)replyState=result.replyState;
      paintReplyState();
      if(result.unchanged) {
        if(!markedRead) {
          await markRead();
        }
        return;
      }
      revision=result.revision;
      const follow=!history.childElementCount || history.scrollHeight-history.scrollTop-history.clientHeight<48;
      const scroll=history.scrollTop;
      history.replaceChildren();
      if(!result.messages.length)element('p','Ainda sem mensagens nesta conversa.',history);
      for(const message of result.messages) {
        const bubble=element('article',null,history);
        bubble.dataset.author=message.author;
        element('strong',({customer:'Cliente',marta:'Marta',operator:'Comercial'})[message.author],bubble);
        if(message.at)element('small',lisbonDateTime.format(new Date(message.at)),bubble);
        if(message.body)element('p',message.body,bubble);
        if(message.media?.url)renderMedia(bubble,message.media.type,message.media.url);
        else if(message.media)element('p','Anexo temporariamente indisponível.',bubble);
      }
      history.scrollTop=follow?history.scrollHeight:scroll;
      await markRead();
    } catch {
      live.textContent='Ligação interrompida. A tentar novamente…';
    } finally {refreshing=false;}
  };
  function renderMedia(parent,type,url) {
    if(type==='video') {
      const video=element('video',null,parent);video.src=url;video.controls=true;video.preload='metadata';video.playsInline=true;
    } else {
      const link=element('a',null,parent);link.href=url;link.target='_blank';link.rel='noopener noreferrer';
      const image=element('img',null,link);image.src=url;image.alt='Abrir fotografia';image.loading='lazy';
    }
  }
  button('Atualizar conversa',section,()=>refresh(true)).className='quiet contact-chat-refresh';
  async function poll() {
    await refresh();
    if(section.isConnected)retryTimer=setTimeout(poll,2500);
  }
  void poll();
  const observer=new MutationObserver(()=>{
    if(section.isConnected)return;
    clearTimeout(retryTimer);observer.disconnect();
    for(const entry of attachments)URL.revokeObjectURL(entry.preview);
  });
  const attachments=[];
  observer.observe(main,{childList:true});

  if(conversation.channel==='messenger'){
    if(conversation.canOperate===false)return;
    if(!conversation.paused){element('p','Assume a conversa para poderes responder.',section);return;}
    const composer=element('div',null,section);composer.className='contact-chat-composer';
    const message=field(composer,'Mensagem','','textarea');message.maxLength=2000;let pending;
    sendButton=button('Enviar no Messenger',composer,async()=>{
      const body=message.value.trim();if(!body)return;
      if(pending?.body!==body)pending={id:crypto.randomUUID(),body};
      sending=true;message.readOnly=true;paintReplyState();
      try{await salesRequest(endpoint,'POST',pending);message.value='';pending=null;await refresh(true);}
      finally{sending=false;message.readOnly=false;paintReplyState();}
    });paintReplyState();return;
  }
  if(conversation.canOperate===false || conversation.channel!=='whatsapp')return;
  if(!conversation.paused) {element('p','Assume a conversa para poderes responder.',section);return;}
  const composer=element('div',null,section);composer.className='contact-chat-composer';
  const previews=element('div',null,composer);previews.className='contact-chat-previews';
  const reply=field(composer,'Mensagem ou legenda','','textarea');reply.maxLength=2000;
  const picker=field(composer,'Anexar fotos ou vídeos','','file');
  picker.multiple=true;picker.accept='image/jpeg,image/png,video/mp4,video/3gpp';
  let request=null;
  function paintPreviews() {
    previews.replaceChildren();
    for(const entry of attachments) {
      const item=element('div',null,previews);
      renderMedia(item,entry.file.type.startsWith('video/')?'video':'image',entry.preview);
      button('Retirar',item,()=>{
        if(sending)return;
        attachments.splice(attachments.indexOf(entry),1);URL.revokeObjectURL(entry.preview);paintPreviews();
      });
    }
  }
  picker.onchange=()=>{
    for(const file of picker.files) {
      const limit=file.type.startsWith('image/')?5:16;
      if(!picker.accept.split(',').includes(file.type) || !file.size || file.size>limit*1024*1024) {
        announce('Formato ou tamanho inválido: '+file.name,'error');continue;
      }
      attachments.push({file,id:crypto.randomUUID(),preview:URL.createObjectURL(file)});
    }
    picker.value='';paintPreviews();
  };
  sendButton=button('Enviar resposta',composer,async()=>{
    replyState=operatorReplyState({paused:replyState.paused,replyWindowOpen:replyState.windowOpen,replyWindowEndsAt:replyState.windowEndsAt});paintReplyState();
    if(!replyState.paused||replyState.windowOpen===false)throw Error(operatorReplyNotice(replyState));
    const body=reply.value.trim();
    if(!body && !attachments.length)throw Error('Escreve uma mensagem ou seleciona um ficheiro.');
    if(body.length>1024 && attachments.length)throw Error('A legenda pode ter até 1024 caracteres.');
    sending=true;picker.disabled=true;reply.readOnly=true;
    try {
      if(!attachments.length) {
        if(request?.body!==body)request={body,id:crypto.randomUUID()};
        await salesRequest(endpoint,'POST',request);
      } else {
        for(const entry of [...attachments]) {
          const mime=entry.file.type;
          if(!entry.uploaded) {
            const upload=await salesRequest(endpoint,'POST',{action:'prepareMedia',id:entry.id,mime,size:entry.file.size});
            await query(db.storage.from(upload.bucket).uploadToSignedUrl(upload.path,upload.token,entry.file,{contentType:mime}));
            entry.uploaded=true;
          }
          entry.caption??=reply.value.trim();
          await salesRequest(endpoint,'POST',{body:entry.caption,id:entry.id,mime});
          attachments.splice(attachments.indexOf(entry),1);URL.revokeObjectURL(entry.preview);
          reply.value='';paintPreviews();
        }
      }
      reply.value='';request=null;
      section.closest('.lead-detail')?.dispatchEvent(new Event('luzion:operator-replied'));
      await refresh(true);
    } catch(error) {
      if(error.code==='whatsapp_window_expired')replyState.windowOpen=false;
      if(error.code==='conversation_not_assumed')replyState.paused=false;
      paintReplyState();throw error;
    } finally {sending=false;picker.disabled=false;reply.readOnly=false;paintReplyState();}
  },true);
  paintReplyState();
}


async function salesTeamPage(selectedId=null) {
  heading('Equipa comercial');
  const [{agents,templateConfigured},staff]=await Promise.all([salesRequest('/admin/sales-agents'),query(db.rpc('cms_account_directory'))]);
  const accounts=new Map(staff.map(user=>[user.user_id,user]));
  const accountLabel=user=>[user.email || 'Email indisponível',user.display_name || roles[user.role]].filter(Boolean).join(' · ');
  element('p','Os comerciais ativos recebem os alertas de leads da Marta com o botão «Assumir lead». Associa uma conta CRM para permitir a atribuição no painel.');
  if(!templateConfigured)element('p','O template de alertas da Meta ainda não está configurado. Só podem ser enviados alertas dentro da janela de atendimento.');
  const functions=toolbar();
  button('Adicionar comercial',functions,()=>editAgent(null),true);
  const table=makeTable(['Nome','WhatsApp','Estado','Conta CRM','Ações'],main);
  for(const agent of agents) {
    const linkedAccount=accounts.get(agent.crm_user_id);
    const tr=row(table,[agent.name,agent.phone,agent.active?'Ativo':'Inativo',linkedAccount?accountLabel(linkedAccount):agent.crm_user_id?'Conta indisponível':'Sem conta ligada']);
    const actions=element('td',null,tr);
    button('Editar',actions,()=>editAgent(agent));
    button(agent.active?'Desativar':'Ativar',actions,async()=>{
      await salesRequest('/admin/sales-agents/'+agent.id,'PATCH',{...agent,active:!agent.active});
      done(agent.active?'Comercial desativado.':'Comercial ativado.');await salesTeamPage();
    });
    const extra=element('details',null,actions);element('summary','Mais ações',extra);
    button('Remover comercial',extra,async()=>{
      if(!confirm('Remover '+agent.name+' da equipa? As atribuições anteriores ficam no CRM.'))return;
      await salesRequest('/admin/sales-agents/'+agent.id,'DELETE');
      done('Comercial removido.');await salesTeamPage();
    });
  }
  if(!agents.length)element('p','Ainda não existem comerciais na equipa.',main);
  const editor=element('div',null,main);
  if(selectedId)editAgent(agents.find(agent=>agent.id===selectedId) || null);
  function editAgent(agent) {
    if(!requireClean())return;
    editor.replaceChildren();
    const form=panel(agent?'Editar comercial':'Adicionar comercial',editor);
    const name=field(form,'Nome',agent?.name || '');name.required=true;name.maxLength=100;
    const phone=field(form,'Número WhatsApp internacional',agent?.phone || '','tel');
    phone.required=true;phone.pattern='\\+[1-9][0-9]{6,14}';phone.placeholder='+351900000000';
    const account=field(form,'Conta CRM',agent?.crm_user_id || '','text',{
      '':'Sem conta ligada',...Object.fromEntries(staff.filter(user=>user.enabled && ['super','admin','commercial'].includes(user.role))
        .map(user=>[user.user_id,accountLabel(user)]))
    });
    const active=field(form,'Receber alertas',agent?.active ?? true,'checkbox');
    submitButton(form,'Guardar comercial',async()=>{
      await salesRequest('/admin/sales-agents'+(agent?'/'+agent.id:''),agent?'PATCH':'POST',
        {name:text(name),phone:text(phone),crm_user_id:account.value || null,active:active.checked});
      done('Comercial guardado.');await salesTeamPage();
    });
    name.focus();
  }
}

async function claimSalesLead(id) {
  heading('Assumir lead');
  const card=panel('Pedido de contacto da Marta');
  element('p','A primeira pessoa a assumir fica responsável pelo seguimento.',card);
  button('Assumir lead',card,async()=>{
    const result=await salesRequest('/admin/sales-leads/'+id+'/claim','POST');
    done(result.message);
    await openArea({...areas.get('Contactos comerciais'),route:{contacto:result.leadId},action:()=>enquiriesPage('',result.leadId)},{replace:true});
  },true);
}

async function settingsPage() {
  heading('Definições');
  const setting=await query(db.from('cms_settings').select().eq('id','business').single());
  const searchBar=toolbar();
  const settingsSearch=field(searchBar,'Pesquisar definições','','search');
  const form=panel('Empresa e website');
  const labels={name:'Empresa',brand:'Marca',strapline:'Assinatura da marca',streetAddress:'Morada',postalArea:'Código postal e localidade',hours:'Horário',phone:'Telefone',phoneHref:'Telefone para ligações',email:'Email',mapCoordinates:'Coordenadas',
    whatsapp:'WhatsApp público com indicativo internacional',chatbotWhatsapp:'WhatsApp da Marta com indicativo internacional',
    instagram:'Ligação Instagram',facebook:'Ligação Facebook',tiktok:'Ligação TikTok',footerNote:'Texto adicional do rodapé'};
  const identity=group(form,'Identidade da empresa');
  const contact=group(form,'Morada, contactos e redes sociais');
  const hours=group(form,'Horário');
  const accountFields=new Set(['name','brand','strapline','footerNote']);
  const inputs=Object.fromEntries(Object.entries(labels).map(([key,label])=>{
    const section=key==='hours'?hours:accountFields.has(key)?identity:contact;
    return [key,field(section,label,setting.data[key],key==='tiktok'?'url':'text')];
  }));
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
  const preferences=element('section');preferences.className='panel';
  element('p','Contadores no sino e no menu deste dispositivo. A lista de notificações mantém todos os avisos.',preferences);
  for(const [key,label] of [['leads','Seguimentos'],['stock','Stock baixo'],['team','Respostas à equipa'],['marta','Respostas à Marta']]){
    const input=field(preferences,label,notificationPreferences()[key]!==false,'checkbox');
    input.onchange=()=>{
      writePreference('alerts:'+member.user_id,{...notificationPreferences(),[key]:input.checked});
      setNotificationBadge({});
    };
  }
  submitButton(form,'Guardar definições',async()=>{
    const data={...setting.data,...Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,text(input)])),
      integrations:vendorConfig(Object.fromEntries(Object.entries(tags).map(([key,input])=>[key,text(input)]))),
      mainRoutes:menu.map(([path,label])=>[text(path),text(label)]).filter(([path,label])=>/^\/(?!\/)[a-z0-9/\-]*$/.test(path)&&label)};
    await query(db.from('cms_settings').update({data}).eq('id','business').select('id').single());
    setting.data=data;
    form.querySelector('.save-state').textContent='Guardado';
    done();
  });
  settingsNavigation({main,form,search:settingsSearch,button,areas,openArea,identity,contact,hours,providers,menus,notifications:preferences});
}
function learningPage(){
  if(!canManageSales())return;
  heading('Aprendizagem da Marta');
  mountLearningReview({parent:main,db,element,button,field,announce});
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
  const pendingOrder=/^#encomenda-([a-f0-9-]{36})$/i.exec(location.hash)?.[1] ||
    (()=>{try{return sessionStorage.getItem('luzion-pending-order');}catch{return null;}})();
  const searchParams=new URLSearchParams(location.search);
  const urlLead=searchParams.get('assumir-lead') || (!searchParams.has('vista') && searchParams.get('contacto'));
  const loginRoute=location.search || (()=>{try{return sessionStorage.getItem('luzion-login-route') || '';}catch{return '';}})();
  let leadBookmark=urlLead?{id:urlLead,claim:searchParams.has('assumir-lead')}:null;
  if(!leadBookmark)try{leadBookmark=JSON.parse(sessionStorage.getItem('luzion-pending-lead'));}catch{}
  if(!crmId.test(leadBookmark?.id || ''))leadBookmark=null;
  const orderBookmark=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(pendingOrder || '')?pendingOrder:null;
  resetNavigation();
  member=null;
  authHeading('A verificar a sessão','A confirmar o acesso à administração.');
  if(recovering) return login();
  const {data:{user},error}=await db.auth.getUser();
  if(version !== sessionVersion) return;
  if(error && error.name!=='AuthSessionMissingError') throw error;
  if(!user) {
    if(loginRoute)try{sessionStorage.setItem('luzion-login-route',loginRoute);}catch{}
    if(orderBookmark)try{sessionStorage.setItem('luzion-pending-order',orderBookmark);}catch{}
    if(leadBookmark)try{sessionStorage.setItem('luzion-pending-lead',JSON.stringify(leadBookmark));}catch{}
    history.replaceState(null,'','/admin/login/');return login();
  }
  const staff=await query(db.from('cms_users').select().eq('user_id',user.id).eq('enabled',true).maybeSingle());
  if(version !== sessionVersion) return;
  if(!staff) {
    const {error:requestError}=await db.rpc('cms_request_staff_access');
    if(version!==sessionVersion)return;
    history.replaceState(null,'','/admin/login/');
    authHeading('Acesso por aprovar',requestError?'Ainda não foi possível registar o pedido. Volte a abrir o painel ou contacte a administração.':'A administração da Luzion pode aprovar o seu acesso em Utilizadores.');
    button('Entrar com outra conta',authContent,()=>query(db.auth.signOut()));
    return;
  }
  member=staff;signedInUser=user;
  if(!await loadWorkspaces(version))return;
  preference('luzion-traffic-admin-v1','true');
  const sections=[
    ['Início',dashboard,'dashboard'],
    ...(canManage() || ['editor','commercial'].includes(member.role)?[['Produtos',productsPage,'box']]:[]),
    ...(canManage()?[['Stock',commerce.inventory,'layers']]:[]),
    ...(canViewLeads()?[['Clientes e vendas',enquiriesPage,'users']]:[]),
    ...(canProcure()?[['Encomendas',procurement.orders,'receipt']]:[]),
    ...(canViewPartners()?[['Parceiros',referrals.dashboard,'link']]:[]),
    ...(canViewReports()?[['Relatórios',()=>dashboard(sessionVersion,true),'chart']]:[]),
    ...(canManage() || canEditContent()?[['Definições',canManage()?settingsPage:pagesPage,'sliders']]:[])
  ];
  const secondary=[
    ['Visão geral','Início',dashboard],
    ['Categorias','Produtos',categoriesPage],['Especificações','Produtos',specificationsPage],
    ['Inventário','Stock',commerce.inventory],['Peças','Stock',procurement.parts],
    ['Fornecedores','Encomendas',procurement.suppliers],['Gestão de compras','Encomendas',procurement.overview],
    ['Contactos comerciais','Clientes e vendas',enquiriesPage],
    ['Vendas','Clientes e vendas',commerce.sales],['Financiamento','Clientes e vendas',()=>partnersPage('finance')],
    ['Referências e parceiros','Parceiros',referrals.dashboard],['Campanhas','Parceiros',commerce.campaigns],
    ['Desempenho','Relatórios',()=>dashboard(sessionVersion,true)],['Analytics','Relatórios',commerce.intelligence],
    ['Indicadores','Relatórios',commerce.intelligence],
    ['Tráfego do site','Relatórios',trafficPage],['Analytics comercial','Relatórios',analyticsPage],
    ['Páginas','Definições',pagesPage],['Multimédia','Definições',mediaPage],
    ['Integrações','Definições',integrationsPage],['Configurações de fornecedores','Definições',procurement.options],
    ['Equipa comercial','Definições',salesTeamPage],['Utilizadores','Definições',usersPage],['Histórico de alterações','Definições',auditPage],
    ['Aprendizagem da Marta','Definições',learningPage]
  ];
  notifications.hidden=!canViewLeads();
  quickCreate.hidden=!quickActions().length;
  const name=member.display_name || roles[member.role] || 'Conta Luzion';
  accountRole.replaceChildren();
  element('span',name,accountRole).className='account-name';
  const initials=name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toLocaleUpperCase('pt-PT');
  element('span',initials,accountRole).className='account-initials';
  accountRole.setAttribute('aria-label','Menu da conta de '+name);
  const tabs={
    Produtos:['Produtos','Categorias','Especificações'],
    Stock:['Stock','Peças'],
    'Clientes e vendas':['Clientes e vendas','Vendas','Financiamento'],
    Parceiros:['Parceiros','Campanhas'],
    Relatórios:['Relatórios','Indicadores','Tráfego do site','Analytics comercial'],
    Definições:['Definições','Páginas','Multimédia','Integrações','Configurações de fornecedores','Equipa comercial','Utilizadores','Aprendizagem da Marta','Histórico de alterações']
  };
  const visible=label=>{
    if(['Categorias','Especificações','Stock','Vendas','Financiamento','Campanhas','Configurações de fornecedores','Peças'].includes(label))return canManage();
    if(['Tráfego do site','Analytics comercial'].includes(label))return canManage();
    if(['Páginas','Multimédia'].includes(label))return canEditContent();
    if(label==='Equipa comercial'||label==='Aprendizagem da Marta')return canManageSales();
    if(label==='Utilizadores')return ['super','admin'].includes(member.role);
    if(label==='Histórico de alterações')return member.role==='super';
    if(label==='Integrações')return canViewReports();
    return true;
  };
  const showTabs=(section,current)=>{
    if(section==='Stock' && main.querySelector('.workspace-tabs'))return;
    if(section==='Parceiros' && current!=='Campanhas')return;
    if(section==='Definições' && main.querySelector('.settings-layout'))return;
    const choices=(tabs[section] || []).filter(label=>label===section || visible(label));
    if(choices.length<2)return;
    const header=main.querySelector('.page-header');
    if(!header)return;
    const bar=element('nav');bar.className='workspace-tabs';bar.setAttribute('aria-label','Áreas de '+section);
    for(const label of choices) {
      const tab=button(({'Clientes e vendas':'Contactos','Relatórios':'Visão geral','Stock':'Por produto'})[label]||label,bar,()=>openArea(areas.get(label)));
      if(label===current || (label==='Clientes e vendas' && current==='Contactos comerciais') ||
        (label==='Relatórios' && current==='Desempenho'))tab.setAttribute('aria-current','page');
    }
    header.after(bar);
  };
  function registerArea(label,action,section=label,control){
    const area=registry.register({label,title:label,action,control});
    registry.extend(label,{onEnter:()=>showTabs(section,label)});
    return area;
  }
  const groups=[
    ['Visão geral',['Início']],
    ['Vendas e contactos',['Clientes e vendas','Encomendas']],
    ['Catálogo e stock',['Produtos','Stock']],
    ['Gestão',['Parceiros','Relatórios','Definições']]
  ];
  const containers=new Map();
  for(const [title,labels] of groups) {
    if(!sections.some(([label])=>labels.includes(label)))continue;
    const group=element('section',null,nav);group.className='crm-nav-group';
    element('h2',title,group).className='nav-title';
    for(const label of labels)containers.set(label,group);
  }
  for(const [label,action,glyph] of sections) {
    const area=registerArea(label,action);
    area.control=button(null,containers.get(label),()=>openArea(area));
    area.control.title=label;
    area.control.append(icon(glyph));
    element('span',label,area.control).className='nav-label';
    area.control.dataset.area=label;
    if(!activeArea)activeArea=area;
  }
  for(const [label,section,action] of secondary) {
    const parent=areas.get(section);
    if(parent && visible(label))registerArea(label,action,section,parent.control);
  }
  for(const [key,label,glyph] of [['Início','Início','dashboard'],['Clientes e vendas','Contactos','users'],
    ['Vendas','Vendas','receipt'],['Stock','Stock','layers']]) {
    if(!areas.has(key))continue;
    const shortcut=button(null,mobileNav,()=>openArea(areas.get(key)));
    shortcut.dataset.area=key;shortcut.append(icon(glyph));element('span',label,shortcut);
  }
  const more=button(null,mobileNav,()=>navToggle.click());
  more.append(icon('sliders'));element('span','Mais',more);
  more.setAttribute('aria-controls','navigation-drawer');
  authScreen.hidden=true;shell.hidden=false;
  if(!notifications.hidden) void reminderCounts().then(counts=>{
    if(version===sessionVersion) setNotificationBadge(counts);
  }).catch(()=>{});
  try {
    sessionStorage.removeItem('luzion-login-route');
    sessionStorage.removeItem('luzion-pending-lead');
    sessionStorage.removeItem('luzion-pending-order');
  } catch {}
  if(leadBookmark?.claim && areas.has('Contactos comerciais'))return openArea({...areas.get('Contactos comerciais'),
    route:{contacto:leadBookmark.id},action:()=>claimSalesLead(leadBookmark.id)},{replace:true});
  if(orderBookmark && areas.has('Encomendas')) {
    history.replaceState(history.state,'',routeURL({vista:'encomendas',encomenda:orderBookmark}));
  } else if(leadBookmark && areas.has('Contactos comerciais')) {
    history.replaceState(history.state,'',routeURL({vista:'contactos-comerciais',contacto:leadBookmark.id}));
  } else if(loginRoute && !location.search) {
    history.replaceState(history.state,'','/admin/'+loginRoute);
  }
  await restoreRoute();
}
function showUnavailable(error) {
  resetNavigation(); member=null;
  authHeading('Administração indisponível','Não foi possível verificar a sessão.');
  button('Tentar novamente',authContent,()=>initialize().catch(showUnavailable),true);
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
    authHeading('Sessão terminada','A regressar à página de entrada.');
    setTimeout(()=>initialize().catch(showUnavailable),0);
  }
});
try {await initialize();} catch(error) {
  console.error('[Luzion CRM] Falha ao validar a sessão ou preparar a administração.',{
    name:error?.name || 'Error',code:error?.code || null,message:error?.message || 'Erro desconhecido'
  });
  showUnavailable(error);
}

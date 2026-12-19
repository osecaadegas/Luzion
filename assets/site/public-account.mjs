import { accountClient, localFavourites, storeFavourites, websiteSession } from './account-auth.mjs';
import { bindReferral, referralInput, referralPost } from './referrals.mjs';

const money=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'});
const labels={new:'Novo',contacted:'Contactado',qualified:'Qualificado',test_drive:'Test drive agendado',proposal:'Proposta enviada',finance:'Financiamento',
  negotiation:'Negociação',won:'Venda concluída',lost:'Perdido',pending:'Pendente',review:'Em validação',approved:'Aprovada',
  scheduled:'Agendada',paid:'Paga',rejected:'Rejeitada',reversed:'Revertida',delivered:'Entregue',partial:'Parcial',
  active:'Ativo',inactive:'Inativo',archived:'Arquivado',financiamento:'Financiamento','test-drive':'Test drive',proposta:'Proposta'};
const today=()=>day.format(new Date());
const past=days=>day.format(new Date(Date.now()-days*86400000));
const amount=value=>money.format(Number(value)||0);
const affiliateRefreshInterval=6*60*60*1000;
const make=(tag,label,parent)=>{
  const node=document.createElement(tag);if(label!=null) node.textContent=label;parent?.append(node);return node;
};
const anchor=(parent,label,href)=>{
  const link=make('a',label,parent);link.href=href;return link;
};
const section=(label,parent)=>{
  const box=make('section',null,parent);box.className='account-panel';make('h2',label,box);return box;
};
const button=(parent,label,action)=>{
  const control=make('button',label,parent);control.type='button';control.className='button button-outline';
  control.onclick=async()=>{control.disabled=true;try{await action();}catch(error){show(error.message);}finally{control.disabled=false;}};
  return control;
};
function field(parent,label,type,value='') {
  const wrapper=make('label',label,parent),input=make('input',null,wrapper);input.type=type;input.value=value;return input;
}
function rows(parent,headers,values) {
  if(!values.length) {make('p','Sem registos para apresentar.',parent);return;}
  const wrapper=make('div',null,parent);wrapper.className='account-table-scroll';
  const table=make('table',null,wrapper);const head=make('tr',null,make('thead',null,table));
  for(const name of headers) {const item=make('th',name,head);item.scope='col';}
  const body=make('tbody',null,table);
  for(const line of values) {
    const row=make('tr',null,body);
    for(const value of line) make('td',value ?? '—',row);
  }
}
const portal=document.querySelector('[data-portal]');
const notice=portal?make('p',null,portal):null;notice?.setAttribute('role','status');
function show(message){if(notice) notice.textContent=message;}
async function rpc(db,name,input) {
  const {data,error}=await db.rpc(name,input);if(error)throw new Error(error.message);return data;
}
const enquiryCode=document.querySelector('#referral-code');
referralInput(enquiryCode,document.querySelector('#referral-feedback'),document.querySelector('#use-referral-code'));
if(enquiryCode) {
  try {
    const queued=sessionStorage.getItem('luzion-referral-entry');
    if(queued) {enquiryCode.value=queued;sessionStorage.removeItem('luzion-referral-entry');enquiryCode.dispatchEvent(new Event('change'));}
  }catch { /* The visitor can enter the code directly. */ }
  void websiteSession().then(session=>{
    const email=document.querySelector('#form-email');
    if(email && !email.value && session?.user?.email_confirmed_at) email.value=session.user.email;
    const login=document.querySelector('#enquiry-account-link');
    if(login && !session) {
      login.href='/account/?next='+encodeURIComponent(location.pathname+location.search);
      login.hidden=false;
    }
  });
}
function safeReturn(value) {
  if(typeof value!=='string' || value.length>350 || !/^\/(?:contactos|produtos)\//.test(value)
    || /[\\\u0000-\u0020]/.test(value)) return null;
  const parsed=new URL(value,location.origin);
  return parsed.origin===location.origin && /^\/(?:contactos\/|produtos\/(?:[a-z0-9-]+\/)?)$/.test(parsed.pathname)
    ? parsed.pathname+parsed.search : null;
}

async function documents(db,kind,parent) {
  const items=await rpc(db,'cms_my_commercial_documents',{p_kind:kind});
  const box=section(kind==='enquiries'?'Documentos da sua conta':'Comprovativos de pagamento',parent);
  if(!items.length) make('p','Ainda não existem documentos disponíveis.',box);
  for(const item of items) {
    const control=button(box,item.label,async()=>{
      const {data,error}=await db.storage.from('luzion-commercial-documents').createSignedUrl(item.path,60,{download:true});
      if(error) throw error;
      location.assign(data.signedUrl);
    });
    control.title='Descarregar PDF';
  }
}

for(const control of document.querySelectorAll('[data-favourite-product]')) {
  const id=control.dataset.favouriteProduct;
  const paint=value=>{control.setAttribute('aria-pressed',String(value));control.textContent=value?'Produto guardado':'Guardar produto';};
  paint(localFavourites().includes(id));
  void (async()=>{
    if(await websiteSession()) {
      try {const profile=await rpc(await accountClient(),'cms_customer_portal');paint(profile.favourites.some(item=>item.id===id) || localFavourites().includes(id));}
      catch { /* The product page can still be browsed. */ }
    }
  })();
  control.onclick=async()=>{
    const saved=control.getAttribute('aria-pressed')!=='true';
    control.disabled=true;
    try {
      if(await websiteSession()) await rpc(await accountClient(),'cms_save_customer_favourite',{p_product:id,p_saved:saved});
      const current=localFavourites().filter(value=>value!==id);
      storeFavourites(saved?[...current,id]:current);paint(saved);
    }catch{control.textContent='Tentar guardar novamente';}
    finally{control.disabled=false;}
  };
}

function exportStatement(entries) {
  const escape=value=>{
    const text=String(value ?? '');
    return '"'+(/^[=+@\-\t\r]/.test(text)?"'":'')+text.replaceAll('"','""')+'"';
  };
  const data=[['Referência','Produto','Unidades','Código','Campanha','Data','Comissão (€)','Estado'],
    ...entries.map(item=>[item.reference,item.product,item.units,item.code,item.campaign,item.date,item.commission,labels[item.stage] || item.stage])];
  const url=URL.createObjectURL(new Blob(['\ufeff'+data.map(line=>line.map(escape).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='comissoes-luzion.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

async function partnerDashboard(db,profile) {
  const filters=section('Período',portal);
  const start=field(filters,'De','date',past(29)),end=field(filters,'Até','date',today());
  make('p','Atualização automática a cada 6 horas.',filters);
  const updates=make('p','A carregar…',filters);updates.setAttribute('role','status');
  const body=make('div',null,portal);let latest, version=0, busy=false, nextRefresh=0, timer;
  function render(report) {
    body.replaceChildren();
    const totals=section('Desempenho',body),cards=make('dl',null,totals);cards.className='account-metrics';
    for(const [name,value] of [['Visitas registadas',report.clicks],['Visitantes únicos',report.visitors],['Contas associadas',report.registrations],
      ['Contactos confirmados',report.leads],['Qualificados',report.qualified],['Vendas',report.sales],['Unidades vendidas',report.units],
      ['Conversão',report.leads?new Intl.NumberFormat('pt-PT',{style:'percent',maximumFractionDigits:1}).format(report.sales/report.leads):'—'],
      ['Comissões pendentes',amount(report.pending)],['Saldo aprovado',amount(report.approved)],['Agendado',amount(report.scheduled)],['Pago',amount(report.paid)],
      ['Estornos por compensar',amount(report.recoveries)]]) {
      const card=make('div',null,cards);make('dt',name,card);make('dd',value,card);
    }
    const links=section('Os seus códigos',body);
    if(!report.codes.length) make('p','Ainda não existem códigos atribuídos.',links);
    for(const entry of report.codes) {
      const card=make('article',null,links);card.className='account-ref-link';make('h3',entry.code,card);
      make('p',[entry.platform,entry.campaign,labels[entry.status]].filter(Boolean).join(' · '),card);
      const url=new URL('/r/'+encodeURIComponent(entry.code),location.origin).href;
      anchor(card,url,url);button(card,'Copiar ligação',async()=>{await navigator.clipboard.writeText(url);show('Ligação copiada.');});
      if(entry.status==='active') anchor(card,'Código QR','/r/'+encodeURIComponent(entry.code)+'/qr.svg');
    }
    const conversion=section('Vendas e comissões',body);
    button(conversion,'Exportar extrato de comissões',()=>exportStatement(report.conversions));
    rows(conversion,['Referência','Produto','Unidades','Código','Campanha','Data','Comissão','Estado'],
      report.conversions.map(item=>[item.reference,item.product,item.units,item.code,item.campaign,item.date,amount(item.commission),labels[item.stage]]));
    const payouts=section('Pagamentos',body);
    rows(payouts,['Referência','Valor','Estado','Data'],report.payouts.map(item=>[item.reference,amount(item.amount),
      item.cancelled_at?'Cancelado':item.paid_at?'Pago':'Agendado',day.format(new Date(item.cancelled_at || item.paid_at || item.created_at))]));
  }
  async function refresh(poll=false) {
    if(poll && (busy || document.hidden || !navigator.onLine || Date.now()<nextRefresh)) return;
    if(!start.value || !end.value || start.value>end.value) {updates.textContent='Escolha um período válido.';return;}
    const request=++version;busy=true;
    clearTimeout(timer);
    nextRefresh=Date.now()+affiliateRefreshInterval;
    timer=setTimeout(()=>refresh(true),affiliateRefreshInterval);
    if(!poll) updates.textContent='A carregar…';
    try {
      const data=await rpc(db,'cms_affiliate_report',{p_start:start.value,p_end:end.value,p_affiliate:profile.affiliate_id});
      if(request!==version) return;
      const changed=JSON.stringify(latest)!==JSON.stringify(data);
      if(changed) {
        if(poll && latest) {
          if(data.paid>latest.paid) show('Foi confirmado um pagamento.');
          else if(data.approved>latest.approved) show('Foi aprovada uma comissão.');
          else if(data.sales>latest.sales) show('Foi registada uma venda atribuída a si.');
          else if(data.leads>latest.leads) show('Foi registado um novo contacto.');
        }
        render(data);
      }
      latest=data;
      updates.textContent='Ligado · Atualizado às '+new Date().toLocaleTimeString('pt-PT',{timeZone:'Europe/Lisbon'});
    }catch(error){if(request===version) updates.textContent=poll?'Ligação indisponível. A atualização será repetida.':error.message;}
    finally{if(request===version)busy=false;}
  }
  start.onchange=end.onchange=()=>refresh();
  button(filters,'Atualizar',()=>refresh());
  window.addEventListener('online',()=>refresh(true));
  document.addEventListener('visibilitychange',()=>refresh(true));
  await refresh();
  await documents(db,'payments',portal);
}

async function supplierDashboard(db,supplier) {
  const box=section('Encomendas de fornecedor',portal);
  if(!supplier.orders.length) make('p','A Luzion ainda não disponibilizou ficheiros de encomenda.',box);
  for(const order of supplier.orders) {
    const article=make('article',null,box);article.className='account-ref-link';
    make('h3',order.number,article);
    make('p',order.order_date,article);
    button(article,'Descarregar encomenda Excel (.xlsx)',async()=>{
      const {data,error}=await db.storage.from('luzion-supplier-orders').download(order.path);
      if(error) throw Error('Não foi possível descarregar a encomenda. Atualize a página e tente novamente.');
      const url=URL.createObjectURL(data);
      const download=document.createElement('a');download.href=url;download.download=order.filename;download.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    });
  }
}

async function customerDashboard(db,profile,supplier) {
  const actions=make('div',null,portal);actions.className='actions';
  if(profile.affiliate || supplier.enabled) anchor(actions,'Portal de parceiros','/parceiros/');
  if(profile.staff) anchor(actions,'Administração','/admin/');
  const personal=section('Perfil',portal);
  make('p',profile.email,personal);
  const name=field(personal,'Nome','text',profile.profile?.name || '');name.maxLength=150;
  const phone=field(personal,'Telefone','tel',profile.profile?.phone || '');phone.maxLength=80;
  button(personal,'Guardar perfil',async()=>{
    await rpc(db,'cms_save_customer_profile',{p_name:name.value,p_phone:phone.value});show('Perfil atualizado.');
  });
  const referral=field(personal,'Código de referência para o próximo pedido','text');referral.maxLength=40;
  const feedback=make('span',null,personal);feedback.setAttribute('role','status');
  referralInput(referral,feedback);
  button(personal,'Usar código num pedido',async()=>{
    const code=referral.value.trim().toUpperCase();
    const response=await referralPost('validate',{code});
    if((await response.json()).status!=='active') throw new Error('Código indisponível.');
    sessionStorage.setItem('luzion-referral-entry',code);
    location.assign('/contactos/');
  });
  const pending=localFavourites();
  if(pending.length) {
    const imports=await Promise.allSettled(pending.map(id=>rpc(db,'cms_save_customer_favourite',{p_product:id,p_saved:true})));
    storeFavourites(pending.filter((id,index)=>imports[index].status==='rejected'));
    profile=await rpc(db,'cms_customer_portal');
  }
  const favourites=section('Produtos guardados',portal);
  if(!profile.favourites.length) make('p','Guarde produtos a partir do catálogo.',favourites);
  for(const item of profile.favourites) {
    const line=make('p',null,favourites);
    anchor(line,item.name,'/produtos/'+encodeURIComponent(item.slug)+'/');
    button(line,'Remover',async()=>{await rpc(db,'cms_save_customer_favourite',{p_product:item.id,p_saved:false});line.remove();});
  }
  const enquiries=section('Pedidos e propostas',portal);
  rows(enquiries,['Data','Produto','Tipo de pedido','Estado'],profile.enquiries.map(item=>[
    day.format(new Date(item.created_at)),item.product,labels[item.type] || item.type,labels[item.status] || item.status]));
  anchor(enquiries,'Fazer um pedido','/contactos/');
  const sales=section('Compras e entregas',portal);
  rows(sales,['Data','Produto','Unidades','Valor com IVA','Pagamento','Entrega'],profile.sales.map(item=>[
    item.sold_on,item.product,item.quantity,amount(item.total),labels[item.payment_status],labels[item.delivery_status]]));
  const privacy=section('Apoio e privacidade',portal);
  anchor(privacy,'Contactar a Luzion','/assistencia/');
  anchor(privacy,'Consultar a política de privacidade','/politica-privacidade/');
  const support=anchor(privacy,'Pedir acesso aos dados ou eliminação da conta','/contactos/?tipo=privacidade');
  support.rel='nofollow';
  await documents(db,'enquiries',portal);
}

function accountEntry(description) {
  const card = make('div', null);
  card.className = 'account-entry-card';
  make('h1', portal.dataset.portal === 'partner' ? 'Parceiros Luzion' : 'A minha conta', card);
  make('p', description, card);
  card.append(notice);
  portal.replaceChildren(card);
  const links = make('nav', null, card);
  links.className = 'account-entry-links';
  links.setAttribute('aria-label', 'Informação e apoio');
  anchor(links, 'Privacidade', '/politica-privacidade/');
  anchor(links, 'Termos e cookies', '/termos-utilizacao/');
  anchor(links, 'Preciso de ajuda', '/assistencia/');
  return { card, links };
}

if(portal) void (async()=>{
  try {
    const db=await accountClient();
    const query=new URLSearchParams(location.search);
    const oauthCode=query.has('code');
    const oauthError=query.has('error');
    const {data,error}=await db.auth.getSession();
    if(oauthCode || oauthError) {
      for (const key of ['code', 'error', 'error_code', 'error_description']) query.delete(key);
      history.replaceState(history.state,'',location.pathname+(query.size ? '?' + query : ''));
    }
    const session=data?.session;
    if(!session) {
      const description = portal.dataset.portal === 'partner'
        ? 'Entre com a conta Google associada ao seu acesso de parceiro.'
        : 'Entre para consultar os seus produtos guardados e pedidos à Luzion.';
      const {card, links} = accountEntry(description);
      show(error || oauthError || oauthCode ? 'Não foi possível iniciar sessão. Pode tentar novamente.' : '');
      const control = make('button', null);
      control.type = 'button';
      control.className = 'account-google';
      const logo = make('img', null, control);
      logo.src = '/assets/site/google-g.png';
      logo.alt = '';
      logo.width = 18;
      logo.height = 18;
      make('span', 'Continuar com Google', control);
      card.insertBefore(control, links);
      control.addEventListener('click', async () => {
        if (control.disabled) return;
        control.disabled = true;
        show('A abrir o início de sessão da Google…');
        try {
          const next = safeReturn(query.get('next'));
          try {
            if (next) sessionStorage.setItem('luzion-account-next', next);
            else sessionStorage.removeItem('luzion-account-next');
          } catch { /* The return destination is optional. */ }
          const result = await db.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname}});
          if (result.error) throw result.error;
        } catch {
          show('Não foi possível abrir o início de sessão. Tente novamente.');
          control.disabled = false;
          control.focus();
        }
      });
      return;
    }
    portal.replaceChildren(notice);
    make('h1', portal.dataset.portal === 'partner' ? 'Parceiros Luzion' : 'A minha conta', portal);
    show('');
    await bindReferral(session.access_token).catch(()=>{});
    const [profile,supplier]=await Promise.all([rpc(db,'cms_customer_portal'),rpc(db,'cms_supplier_portal')]);
    if(oauthCode) {
      let intended;
      try {
        intended = safeReturn(sessionStorage.getItem('luzion-account-next'));
        sessionStorage.removeItem('luzion-account-next');
      } catch { /* The return destination is optional. */ }

      if(intended) {location.replace(intended);return;}
      if((profile.affiliate || supplier.enabled) && portal.dataset.portal==='customer') {location.replace('/parceiros/');return;}
    }
    button(portal,'Terminar sessão',async()=>{const result=await db.auth.signOut();if(result.error)throw result.error;location.reload();});
    if(portal.dataset.portal==='partner') {
      if(!profile.affiliate && !supplier.enabled) make('p','A Luzion precisa de autorizar o email desta conta para abrir o portal.',portal);
      if(supplier.enabled) await supplierDashboard(db,supplier);
      if(profile.affiliate) await partnerDashboard(db,profile);
    }else await customerDashboard(db,profile,supplier);
  }catch{
    const {card, links} = accountEntry('Tente carregar a página novamente.');
    show('Não foi possível carregar a conta.');
    const retry = button(card, 'Tentar novamente', () => location.reload());
    card.insertBefore(retry, links);
  }
})();

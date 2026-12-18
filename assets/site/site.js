import { chatEnquirySessionStorage } from './support-chat-links.mjs';
const embedded = document.querySelector('#catalogue-state');
const track = (name, context = {}) => document.dispatchEvent(new CustomEvent('luzion:analytics',{detail:{name,...context}}));
const {categories,publishedProducts,specificationLabels} = embedded
  ? JSON.parse(embedded.textContent)
  : await import('../../data/catalogue.mjs');
const getCategory = id => categories.find(category => category.id === id);
import { estimateMicrocarDelivery, submitEnquiry } from './logic.mjs';
import { validEnquiryPhone } from './support-chat-links.mjs';

const adminLink=document.querySelector('[data-admin-link]');
if(adminLink) void (async()=>{
  try {
    const {websiteSession,accountClient}=await import('./account-auth.mjs');
    if(!await websiteSession()) return;
    const db=await accountClient();
    const {data:{user},error}=await db.auth.getUser();
    if(error || !user) return;
    const accountLink=document.querySelector('[data-luzion-account]');
    if(accountLink) accountLink.textContent='Minha conta';
    const {data:member, error:memberError}=await db.from('cms_users').select('role').eq('user_id',user.id).eq('enabled',true).maybeSingle();
    if(!memberError && ['admin','super'].includes(member?.role)) adminLink.hidden=false;
  } catch { /* The public site remains usable when account services are unavailable. */ }
})();

const menuToggle = document.getElementById('menu-toggle');
const nav = document.getElementById('primary-nav');
const submenuToggle = document.querySelector('.submenu-toggle');
const megaMenu = document.getElementById('products-menu');
const closeMenu = () => {
  menuToggle?.setAttribute('aria-expanded', 'false');
  menuToggle?.setAttribute('aria-label', 'Abrir menu');
  nav?.classList.remove('open');
  submenuToggle?.setAttribute('aria-expanded', 'false');
  megaMenu?.classList.remove('open');
  document.querySelectorAll('.nav-dropdown details[open]').forEach(item => { item.open = false; });
};
menuToggle?.addEventListener('click', () => {
  const open = menuToggle.getAttribute('aria-expanded') !== 'true';
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
  nav.classList.toggle('open', open);
});
submenuToggle?.addEventListener('click', () => {
  const open = submenuToggle.getAttribute('aria-expanded') !== 'true';
  submenuToggle.setAttribute('aria-expanded', String(open));
  megaMenu.classList.toggle('open', open);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (megaMenu?.classList.contains('open')) submenuToggle?.focus();
    else if (nav?.classList.contains('open')) menuToggle?.focus();
    closeMenu();
  }
});
document.addEventListener('click', event => {
  if (!event.target.closest('.menu-product')) {
    submenuToggle?.setAttribute('aria-expanded', 'false');
    megaMenu?.classList.remove('open');
  }
});
document.querySelectorAll('#primary-nav a').forEach(link => link.addEventListener('click', () => closeMenu()));
document.querySelectorAll('[data-year]').forEach(node => { node.textContent = new Date().getFullYear(); });
document.querySelectorAll('.luzion-carousel').forEach(carousel => {
  const rail = carousel.querySelector('.premium-product-track');
  if (!rail) return;
  const move = direction => {
    const card = rail.querySelector('.premium-product-card');
    const gap = Number.parseFloat(getComputedStyle(rail).columnGap) || 0;
    rail.scrollBy({ left: direction * ((card?.getBoundingClientRect().width || rail.clientWidth) + gap), behavior: 'smooth' });
  };
  carousel.querySelector('[data-carousel-prev]')?.addEventListener('click', () => move(-1));
  carousel.querySelector('[data-carousel-next]')?.addEventListener('click', () => move(1));
});
document.querySelectorAll('[data-load-video]').forEach(poster => poster.addEventListener('click', event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const frame = poster.parentElement.querySelector('iframe[data-src]');
  if (!frame) return;
  event.preventDefault();
  frame.src = frame.dataset.src;
  frame.hidden = false;
  poster.hidden = true;
  frame.focus();
}));

// Existing fragment links remain usable after the page split.
const legacyFragments = {
  '#models': '/mobilidade-urbana/', '#technology': '/sobre-nos/', '#vantagens': '/sobre-nos/',
  '#about': '/sobre-nos/', '#awareness': '/calculadora-poupanca/', '#calculator': '/calculadora-poupanca/',
  '#contact-form': '/contactos/', '#location': '/contactos/#loja', '#new-model': '/mobilidade-urbana/',
  '#video': '/produtos/luzion-microcarro-eletrico/'
};
if (location.pathname === '/' && legacyFragments[location.hash]) location.replace(legacyFragments[location.hash]);

const cards = [...document.querySelectorAll('#product-results .product-card')];
const search = document.getElementById('catalogue-search') || document.getElementById('category-search');
const filter = document.getElementById('catalogue-category');
const count = document.getElementById('result-count');
const empty = document.getElementById('catalogue-empty');
const searchText = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-PT');
const bySlug = new Map(publishedProducts.map(product => [product.slug, product]));
const filterControls = new Map();
const technicalControls = new Map();
let technicalPanel;

function filterInput(panel, key, label, options) {
  const wrapper = document.createElement('label');
  wrapper.textContent = label;
  const input = document.createElement(options ? 'select' : 'input');
  if (options) for (const [value,name] of options) input.add(new Option(name,value));
  else { input.type = 'number'; input.min = '0'; }
  input.value = new URLSearchParams(location.search).get(key) || '';
  input.addEventListener('change', () => { saveFilterState(); updateResults(); track('product_filter',{category:filter?.value || search?.dataset.category}); });
  wrapper.append(input);
  panel.append(wrapper);
  return input;
}

document.querySelectorAll('[data-finance-simulator]').forEach(form => {
  const model=form.querySelector('[data-finance-model]');
  const entry=form.querySelector('[data-finance-entry]');
  const term=form.querySelector('[data-finance-term]');
  const entryLabel=form.querySelector('[data-finance-entry-label]');
  const termLabel=form.querySelector('[data-finance-term-label]');
  const monthly=form.querySelector('[data-finance-monthly]');
  const balance=form.querySelector('[data-finance-balance]');
  const entryValue=form.querySelector('[data-finance-entry-value]');
  const termValue=form.querySelector('[data-finance-term-value]');
  const monthlyValue=form.querySelector('[data-finance-monthly-value]');
  const makeControl=(id,label,type,value,min,max,step)=>{const wrap=document.createElement('label');wrap.htmlFor=id;wrap.textContent=label+' ';const out=document.createElement('output');out.dataset.financeOutput=id;wrap.append(out);const input=document.createElement('input');input.id=id;input.type=type;input.value=value;input.min=min;input.max=max;input.step=step;input.dataset.financeExtra=id;wrap.append(input);form.insertBefore(wrap,form.querySelector('.finance-estimate'));return {input,out};};
  const commission=makeControl('finance-commission','Comissão da financeira (€)','range',350,0,1000,50);
  const tan=makeControl('finance-tan','TAN (%)','range',8.5,0,20,0.1);
  const commissionMode=document.createElement('label');commissionMode.textContent='Comissão: ';const mode=document.createElement('select');mode.dataset.financeCommissionMode='';mode.innerHTML='<option value="capital">Somar ao capital financiado</option><option value="upfront">Pagar à cabeça</option>';commissionMode.append(mode);form.insertBefore(commissionMode,form.querySelector('.finance-estimate'));
  const financeExtra=document.createElement('div');financeExtra.className='finance-extra-results';financeExtra.innerHTML='<p>Imposto de Selo estimado: <strong data-finance-stamp>—</strong></p><p>TAEG estimada: <strong data-finance-apr>—</strong></p><p>MTIC estimado: <strong data-finance-mtic>—</strong></p>';form.insertBefore(financeExtra,form.querySelector('.finance-disclaimer'));
  const euros=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR',maximumFractionDigits:0});
  const update=()=>{
    const option=model.selectedOptions[0];
    const price=Number(option?.dataset.price||0);
    const deposit=Math.min(Number(entry.value),price||Number(entry.max));
    const months=Number(term.value);
    const fee=Number(commission.input.value), rate=Number(tan.input.value)/100/12, netVehicle=Math.max(0,price-deposit), financed=netVehicle+(mode.value==='capital'?fee:0);
    const estimate=price?Math.ceil(financed/months):null;
    const stampRate=months<=60?0.0176:0.0216;const interest=estimate?Math.max(0,estimate*months-financed):0;const stamp=financed*stampRate+0.04*(interest+fee);const mtic=estimate?estimate*months+(mode.value==='upfront'?fee:0)+stamp:null;
    const payment=rate&&financed?financed*rate/(1-Math.pow(1+rate,-months)):estimate;
    const netReceived=Math.max(1,financed-(mode.value==='upfront'?fee:0)-stamp);
    let irr=rate;
    if(payment && netReceived){for(let i=0;i<20;i++){const pv=payment*(1-Math.pow(1+irr,-months))/Math.max(irr,1e-9);const derivative=payment*((months*Math.pow(1+irr,-months-1))*(1+irr)-(1-Math.pow(1+irr,-months)))/Math.max(irr*irr,1e-9);const delta=(pv-netReceived)/Math.max(Math.abs(derivative),1e-9);irr=Math.max(0,irr-delta);if(Math.abs(delta)<1e-8)break;}}
    const apr=payment?((Math.pow(1+irr,12)-1)*100):null;
    entry.max=String(Math.min(5000,Math.max(0,(price||5000)-500)));
    if(Number(entry.value)>Number(entry.max)){entry.value=entry.max;return update();}
    entryLabel.textContent=euros.format(deposit);termLabel.textContent=months+' meses';
    balance.textContent=price?euros.format(financed):'Sob consulta';
    monthly.textContent=estimate?`~${euros.format(estimate)}/mês`:'Sob consulta';
    commission.out.textContent=euros.format(fee);tan.out.textContent=tan.input.value.replace('.',',')+'%';form.querySelector('[data-finance-stamp]').textContent=euros.format(stamp);form.querySelector('[data-finance-apr]').textContent=apr!=null?`${(apr*100).toFixed(2).replace('.',',')}%`:'—';form.querySelector('[data-finance-mtic]').textContent=mtic?euros.format(mtic):'Sob consulta';
    entryValue.value=String(deposit);termValue.value=String(months);monthlyValue.value=estimate?String(estimate):'';
  };
  [model,entry,term,commission.input,tan.input,mode].forEach(control=>control.addEventListener('input',update));
  update();
});
document.querySelectorAll('[data-fuel-savings]').forEach(form=>{
  const q=s=>form.querySelector(s), euro=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR',maximumFractionDigits:0});
  const controls={km:q('[data-fuel-km]'),gas:q('[data-fuel-consumption]'),gasPrice:q('[data-fuel-price]'),elecPrice:q('[data-electricity-price]'),elec:q('[data-electricity-consumption]')};
  const update=()=>{
    const km=Number(controls.km.value), gas=Number(controls.gas.value), gasPrice=Number(controls.gasPrice.value), elecPrice=Number(controls.elecPrice.value), elec=Number(controls.elec.value);
    const monthlyKm=km*30, gasCost=monthlyKm/100*gas*gasPrice, electricCost=monthlyKm/100*elec*elecPrice, saving=Math.max(0,gasCost-electricCost);
    q('[data-fuel-km-label]').textContent=`${km} km`;q('[data-fuel-consumption-label]').textContent=`${gas.toFixed(1).replace('.',',')} L/100 km`;q('[data-fuel-price-label]').textContent=`${gasPrice.toFixed(2).replace('.',',')} €/L`;q('[data-electricity-price-label]').textContent=`${elecPrice.toFixed(2).replace('.',',')} €/kWh`;q('[data-electricity-consumption-label]').textContent=`${elec.toFixed(1).replace('.',',')} kWh/100 km`;
    q('[data-fuel-monthly]').textContent=euro.format(gasCost);q('[data-electric-monthly]').textContent=euro.format(electricCost);q('[data-fuel-saving-monthly]').textContent=euro.format(saving);q('[data-fuel-saving-yearly]').textContent=euro.format(saving*12);q('[data-fuel-saving-five]').textContent=euro.format(saving*60);
    const finance=form.closest('main')?.querySelector('[data-finance-monthly]')?.textContent?.replace(/[^0-9,.-]/g,'').replace(',','.')||'';const monthlyFinance=Number(finance)||0;q('[data-fuel-real-cost]').textContent=euro.format(monthlyFinance-saving);
    const link=q('[data-fuel-whatsapp]');link.href=`https://wa.me/351932559621?text=${encodeURIComponent(`Olá Marta, quero uma proposta/test-drive. Poupança estimada: ${euro.format(saving)}/mês, ${km} km/dia. Prestação indicativa: ${monthlyFinance?euro.format(monthlyFinance):'a calcular'}.`)}`;
  }; Object.values(controls).forEach(control=>control.addEventListener('input',update));document.querySelectorAll('[data-finance-simulator] input,[data-finance-simulator] select').forEach(control=>control.addEventListener('input',update));update();
});
function buildTechnicalFilters() {
  if (!technicalPanel) return;
  technicalControls.clear();
  technicalPanel.replaceChildren();
  const category = filter?.value || search?.dataset.category;
  if (!category) return;
  const fields = new Map();
  for (const card of cards.filter(card => card.dataset.category === category)) {
    const product = bySlug.get(card.dataset.slug);
    for (const key of product?.filters || []) {
      if (!fields.has(key)) fields.set(key,{ label:product.specLabels[key], values:new Set() });
      fields.get(key).values.add(product.specs[key]);
    }
  }
  for (const [key,{label,values}] of fields) {
    const options = [['','Todos'],...Array.from(values).sort().map(value => [value,value])];
    technicalControls.set(key,filterInput(technicalPanel,'spec_'+key,label,options));
  }
}
function saveFilterState(clearTechnical = false) {
  if (!embedded || !search) return;
  const current = new URL(location.href);
  for (const key of [...current.searchParams.keys()]) if (key.startsWith('spec_')) current.searchParams.delete(key);
  const controls = [['q',search],['categoria',filter],...filterControls];
  if (!clearTechnical) controls.push(...Array.from(technicalControls,([key,input])=>['spec_'+key,input]));
  for (const [key,input] of controls) {
    if (input?.value) current.searchParams.set(key,input.value);
    else current.searchParams.delete(key);
  }
  history.replaceState(null,'',current);
}
function updateResults() {
  const term = searchText(search?.value.trim() || '');
  const category = filter?.value || search?.dataset.category || '';
  const min = filterControls.get('de')?.value;
  const max = filterControls.get('ate')?.value;
  const availability = filterControls.get('disponibilidade')?.value;
  const sort = filterControls.get('ordem')?.value;
  let visible = 0;
  for (const card of cards) {
    const product = bySlug.get(card.dataset.slug);
    const price = product?.price?.amount;
    const matches = searchText(card.dataset.search).includes(term) && (!category || card.dataset.category === category)
      && (!min || (price != null && price >= Number(min))) && (!max || (price != null && price <= Number(max)))
      && (!availability || product?.availability === availability)
      && [...technicalControls].every(([key,input])=>!input.value || product?.specs[key] === input.value);
    card.hidden = !matches;
    if (matches) visible++;
  }
  if (sort) {
    const ordered = [...cards].sort((a,b)=>{
      const x=bySlug.get(a.dataset.slug), y=bySlug.get(b.dataset.slug);
      if (sort==='price') return (x.price?.amount ?? Infinity)-(y.price?.amount ?? Infinity) || x.name.localeCompare(y.name,'pt');
      if (sort==='name') return x.name.localeCompare(y.name,'pt');
      return Number(y.featured)-Number(x.featured);
    });
    cards[0]?.parentNode.append(...ordered);
  }
  if (count) count.textContent = `${visible} ${visible === 1 ? 'produto encontrado' : 'produtos encontrados'}`;
  if (empty) empty.hidden = visible !== 0;
}
if (embedded && search && cards.length) {
  const params=new URLSearchParams(location.search);
  search.value=params.get('q') || '';
  if (filter && params.has('categoria')) filter.value=params.get('categoria');
  const panel=document.createElement('div');
  panel.className='cms-catalogue-filters';
  search.closest('.catalogue-tools,.category-tools').after(panel);
  const fields=[['de','Preço mínimo (€)'],['ate','Preço máximo (€)'],
    ['ordem','Ordenar por',[['','Ordem do catálogo'],['featured','Destaques'],['name','Nome'],['price','Preço crescente']]]];
  const availability=[...new Set(cards.map(card=>bySlug.get(card.dataset.slug)?.availability).filter(Boolean))];
  if (availability.length) fields.push(['disponibilidade','Disponibilidade',[['','Todas'],...availability.map(value=>[value,value])]]);
  for (const [key,label,options] of fields) filterControls.set(key,filterInput(panel,key,label,options));
  technicalPanel=document.createElement('div');
  technicalPanel.className=panel.className;
  panel.after(technicalPanel);
  buildTechnicalFilters();
}
let searchTimer;
search?.addEventListener('input', () => {
  saveFilterState(); updateResults(); clearTimeout(searchTimer);
  if (search.value.trim()) searchTimer=setTimeout(()=>track('product_search'),400);
});
filter?.addEventListener('change', () => {saveFilterState(true); buildTechnicalFilters(); updateResults();track('product_filter',{category:filter.value});});
if (cards.length) updateResults();

// Compare products only when they share a product family, including secondary listings.
const comparePanel = document.getElementById('compare-panel');
document.querySelectorAll('[data-compare]').forEach(control => control.addEventListener('change', () => {
  const selected = [...document.querySelectorAll('[data-compare]:checked')].map(input => publishedProducts.find(product => product.slug === input.value)).filter(Boolean);
  const sharedSubcategories = selected.length ? selected.slice(1).reduce((shared, product) => shared.filter(slug => [product.subcategory, ...(product.additionalSubcategories || [])].includes(slug)), [selected[0].subcategory, ...(selected[0].additionalSubcategories || [])]) : [];
  if (selected.length > 1 && (selected.some(product => product.categoryId !== selected[0].categoryId) || !sharedSubcategories.length)) {
    control.checked = false;
    comparePanel.hidden = false;
    comparePanel.textContent = 'Compare apenas produtos do mesmo tipo.';
    return;
  }
  if (selected.length < 2) { comparePanel.hidden = true; comparePanel.replaceChildren(); return; }
  const category = getCategory(selected[0].categoryId);
  const keys = [...new Set(selected.flatMap(product => product.compareKeys || Object.keys(product.specs)))];
  comparePanel.replaceChildren();
  const title = document.createElement('h2'); title.textContent = `Comparar ${category.name.toLocaleLowerCase('pt-PT')}`; comparePanel.append(title);
  const wrap = document.createElement('div'); wrap.className = 'compare-scroll';
  const table = document.createElement('table');
  const head = document.createElement('thead'); const heading = document.createElement('tr');
  for (const value of ['Característica', ...selected.map(product => product.name)]) { const cell = document.createElement('th'); cell.scope = 'col'; cell.textContent = value; heading.append(cell); }
  head.append(heading); table.append(head);
  const body = document.createElement('tbody');
  for (const key of keys) {
    const row = document.createElement('tr');
    for (const value of [selected.find(product=>product.specLabels?.[key])?.specLabels[key] || specificationLabels[category.id]?.[key] || key, ...selected.map(product => product.compareKeys && !product.compareKeys.includes(key) ? '—' : product.specs[key] || '—')]) { const cell = document.createElement('td'); cell.textContent = value; row.append(cell); }
    body.append(row);
  }
  table.append(body); wrap.append(table); comparePanel.append(wrap); comparePanel.hidden = false;
}));

const gallery = document.querySelector('[data-product-gallery]');
if (gallery) {
  const thumbnails = [...gallery.querySelectorAll('[data-gallery-index]')];
  const mainImage = gallery.querySelector('.gallery-main img');
  const zoomImage = document.querySelector('#image-dialog img');
  const position = gallery.querySelector('[data-gallery-position]');
  const thumbnailStrip = gallery.querySelector('.gallery-thumbs');
  const visibleThumbnails = () => thumbnailStrip?.hidden ? [] : thumbnails.filter(button => !button.hidden);
  const showImage = index => {
    const visible = visibleThumbnails();
    const thumbnail = visible[(index + visible.length) % visible.length];
    const selected = thumbnail?.querySelector('img');
    if (!selected || !mainImage) return;
    if (!gallery.dataset.vehicleMounted) {
      mainImage.src = selected.src;
      mainImage.alt = selected.alt;
      mainImage.style.objectFit = selected.style.objectFit;
      mainImage.style.objectPosition = selected.style.objectPosition;
      if (zoomImage) { zoomImage.src = selected.src; zoomImage.alt = selected.alt; }
    }
    thumbnails.forEach(button => button.setAttribute('aria-pressed', String(button === thumbnail)));
    if (position) position.textContent = `${visible.indexOf(thumbnail) + 1} de ${visible.length} fotografias`;
    thumbnail.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    gallery.dispatchEvent(new CustomEvent('luzion:gallery-change', { detail:Number(thumbnail.dataset.galleryIndex) }));
  };
  thumbnails.forEach((button, index) => button.addEventListener('click', () => showImage(index)));
  const currentIndex = () => visibleThumbnails().findIndex(button => button.getAttribute('aria-pressed') === 'true');
  gallery.querySelector('[data-gallery-previous]')?.addEventListener('click', () => showImage(currentIndex() - 1));
  gallery.querySelector('[data-gallery-next]')?.addEventListener('click', () => showImage(currentIndex() + 1));
  gallery.addEventListener('keydown', event => {
    if (visibleThumbnails().length < 2 || !['ArrowLeft', 'ArrowRight'].includes(event.key) ||
        !event.target.closest('[data-gallery-index], [data-gallery-previous], [data-gallery-next], [data-zoom]')) return;
    event.preventDefault();
    showImage(currentIndex() + (event.key === 'ArrowRight' ? 1 : -1));
  });
  const config = gallery.querySelector('[data-vehicle-config]');
  if (config) void import('./vehicle-configurator.mjs?v=cores-luzion-2').then(({mountConfigurator}) => mountConfigurator(config));
}
const dialog = document.getElementById('image-dialog');
document.querySelector('[data-zoom]')?.addEventListener('click', () => dialog?.showModal());
document.querySelector('.dialog-close')?.addEventListener('click', () => dialog?.close());
dialog?.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

const form = document.getElementById('enquiry-form');
if (form) {
  const params = new URLSearchParams(location.search);
  const type = form.querySelector('#form-type');
  const product = form.querySelector('#form-product');
  const categorySelect = form.querySelector('#form-category-select');
  const enquiryContext = () => ({product:product.value,category:categorySelect.value});
  form.addEventListener('input',()=>track('contact_form_started',enquiryContext()),{once:true});
  const selectedType = params.get('tipo');
  const selectedProduct = publishedProducts.find(item => item.slug === params.get('produto'));
  const selectedCategory = categories.find(item => item.id === params.get('categoria'));
  if (selectedType && [...type.options].some(option => option.value === selectedType)) type.value = selectedType;
  else if (location.pathname === '/contactos/') type.value = 'test-drive';
  if (selectedProduct) product.value = selectedProduct.slug;
  if (selectedProduct || selectedCategory) categorySelect.value = selectedProduct?.categoryId || selectedCategory.id;
  if (params.get('campanha') === 'natal-2026' && selectedType === 'produto') {
    const message = form.querySelector('#form-message');
    if (!message.value) message.value = 'Gostaria de saber como reservar ' + (selectedProduct?.name || 'um microcarro SQ3 ou SQ4') + ' na Campanha de Natal Luzion.';
  }
  if (selectedProduct && ['cor','interior','jantes','acabamento'].some(key => params.has(key))) {
    void import('./vehicle-configurations.mjs?v=cores-luzion-2').then(({selectionSummary}) => {
      const message = form.querySelector('#form-message');
      const selection = selectionSummary(selectedProduct.slug, params);
      if (selection && product.value === selectedProduct.slug && (!message.value || message.value.startsWith('Gostaria de saber como reservar '))) message.value = `Configuração pretendida: ${selection}\n\n${message.value}`;
    });
  }
  form.querySelector('#source-page').value = document.referrer && new URL(document.referrer).origin === location.origin ? new URL(document.referrer).pathname : location.pathname;
  const preference = form.querySelector('#form-contact-preference');
  const updateContactPreference = () => {
    if (!preference) return;
    const wantsPhone = preference.value === 'telefone';
    form.querySelector('#form-email').required = !wantsPhone;
    form.querySelector('#form-phone').required = wantsPhone;
    form.querySelector('#sandrine-email-required').hidden = wantsPhone;
    form.querySelector('#sandrine-phone-required').hidden = !wantsPhone;
  };
  preference?.addEventListener('change', updateContactPreference);
  updateContactPreference();
  const updateContext = () => {
    const selected = publishedProducts.find(item => item.slug === product.value);
    form.querySelectorAll('#form-product option[data-category]').forEach(option => { option.hidden = Boolean(categorySelect.value && option.dataset.category !== categorySelect.value); });
    form.querySelector('#form-product-id').value = selected?.id || '';
    form.querySelector('#form-category').value = selected ? getCategory(selected.categoryId)?.name || '' : getCategory(categorySelect.value)?.name || '';
    const dateFields = form.querySelector('.date-fields');
    dateFields.hidden = !['test-drive', 'demonstracao'].includes(type.value);
    const deliveryFields = form.querySelector('.delivery-fields');
    deliveryFields.hidden = !(type.value === 'entrega' && selected?.categoryId === 'urban' && selected?.subcategory === 'microcarros');
    form.querySelectorAll('.b2b-fields').forEach(field => { field.hidden = !['proposta', 'orcamento'].includes(type.value); });
  };
  type.addEventListener('change', updateContext);
  product.addEventListener('change', () => {
    const selected = publishedProducts.find(item => item.slug === product.value);
    if (selected) categorySelect.value = selected.categoryId;
    updateContext();
  });
  categorySelect.addEventListener('change', () => {
    const selected = publishedProducts.find(item => item.slug === product.value);
    if (selected && selected.categoryId !== categorySelect.value) product.value = '';
    updateContext();
  });
  updateContext();
  form.querySelector('#form-date').min = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  form.querySelector('#estimate-delivery').addEventListener('click', () => {
    const output = form.querySelector('#delivery-output');
    try {
      const estimate = estimateMicrocarDelivery(form.querySelector('#delivery-postcode').value.trim());
      output.textContent = estimate ? `Distância regional estimada: ${estimate.distanceKm} km. Custo indicativo pelo critério anterior: ${new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(estimate.estimatedEuro)}. Valor final sujeito a orçamento.` : 'Não existe estimativa para este código postal. Peça um orçamento à equipa.';
    } catch (error) { output.textContent = error.message; }
  });
  const required = [['form-name', 'error-name'], ['form-email', 'error-email'], ['form-type', 'error-type'], ['form-message', 'error-message']];
  let requestId;
  const validate = () => {
    let first = null;
    for (const [id, errorId] of required) {
      const input = form.querySelector(`#${id}`); const error = form.querySelector(`#${errorId}`);
      const valid = input.value.trim() ? input.checkValidity() : !input.required;
      error.textContent = valid ? '' : 'Preencha este campo corretamente.';
      input.setAttribute('aria-invalid', String(!valid));
      if (!valid && !first) first = input;
    }
    const phone = form.querySelector('#form-phone'); const phoneError = form.querySelector('#error-phone');
    const phoneValue = phone.value.trim();
    const validPhone = phoneValue ? (preference ? validEnquiryPhone(phoneValue) : /^(\+351)?[29]\d{8}$/.test(phoneValue.replace(/[\s()-]/g, ''))) : !phone.required;
    phoneError.textContent = validPhone ? '' : preference ? 'Introduza um número de telefone válido.' : 'Introduza um número português válido ou deixe o campo vazio.';
    phone.setAttribute('aria-invalid', String(!validPhone)); if (!validPhone && !first) first = phone;
    if(form.dataset.b2bForm && !phoneValue && !form.querySelector('#form-email').value.trim()) {
      phoneError.textContent='Indique um email ou um telefone para podermos responder.';
      phone.setAttribute('aria-invalid','true');
      if(!first) first=phone;
    }
    const consent = form.querySelector('#form-privacy');
    form.querySelector('#error-privacy').textContent = consent.checked ? '' : 'Confirme que leu a Política de Privacidade.';
    if (!consent.checked && !first) first = consent;
    first?.focus(); return !first;
  };
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!validate()) return;
    const button = form.querySelector('.submit-button'); const status = form.querySelector('#form-status');
    button.disabled = true; button.textContent = 'A enviar…'; status.textContent = '';
    try {
      const payload=new FormData(form);
      if (new URL(form.action).pathname === '/api/enquiries') {
        payload.set('category_id',categorySelect.value);
        if (selectedProduct && product.value === selectedProduct.slug) {
          for (const key of ['cor','interior','jantes','acabamento']) {
            if (params.has(key)) payload.set(key,params.get(key));
          }
        }
        if (params.get('campanha') === 'natal-2026' && (!product.value || ['luzion-tres-rodas','xiangyuan-sx-sq4'].includes(product.value))) {
          payload.set('campanha','natal-2026');
        }
      }
      if(new URL(form.action).pathname==='/api/enquiries' && globalThis.crypto?.randomUUID) {
        requestId ??= crypto.randomUUID();
        payload.set('request_id',requestId);
        if(payload.get('origem')==='sandrine') {
          try {
            const chatSession=sessionStorage.getItem(chatEnquirySessionStorage);
            if(chatSession)payload.set('chat_session_id',chatSession);
          } catch {}
        }
      }
      let send=fetch;
      if(new URL(form.action).pathname==='/api/enquiries' && document.querySelector('[data-luzion-account]')) {
        const {websiteSession}=await import('./account-auth.mjs');
        const session=await websiteSession();
        if(session) send=(endpoint,options)=>fetch(endpoint,{...options,headers:{...options.headers,Authorization:'Bearer '+session.access_token}});
      }
      const confirmation=await submitEnquiry(form.action,payload,send);
      if(payload.has('chat_session_id')) {
        try { sessionStorage.removeItem(chatEnquirySessionStorage); } catch {}
      }
      if(confirmation.leadId) document.dispatchEvent(new CustomEvent('luzion:verified-lead',{detail:{id:confirmation.leadId,source:payload.get('origem')==='sandrine'?'website_chat':'website_form'}}));
      requestId=null;
      track('contact_form_submitted',enquiryContext());
      if(form.dataset.b2bForm) track('b2b_proposal_submitted',{sector:form.querySelector('#form-business-sector')?.value || '',product:product.value});
      if(type.value==='financiamento') track('financing_requested',enquiryContext());
      if(type.value==='test-drive') track('test_drive_requested',enquiryContext());
      status.textContent = 'Pedido recebido. A equipa entrará em contacto consigo.';
      form.reset(); updateContext(); updateContactPreference();
    } catch (error) { status.textContent = `Não foi possível enviar o pedido: ${error.message}`; }
    finally { button.disabled = false; button.textContent = 'Enviar pedido'; }
  });
}

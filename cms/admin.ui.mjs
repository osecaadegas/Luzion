/* Lucide icon paths, distributed under the ISC licence: https://lucide.dev/license */
const icons = {
  phone: '<path d="M7 3H4a2 2 0 0 0-2 2C3 14 10 21 19 22a2 2 0 0 0 2-2v-3l-5-2-2 2a16 16 0 0 1-7-7l2-2z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M7 14h2m4 0h3m-9 3h2"/>',
  message: '<path d="M4 16a9 9 0 1 1 4 4l-6 2zM8 10h8m-8 4h5"/>',
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  chart: '<path d="M3 3v18h18M8 16v-3m5 3V8m5 8v-6"/>',
  box: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12m-4.5-7.5 9 5.2"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7Zm10 10-10 5-10-5m20 5-10 5-10-5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/>',
  receipt: '<path d="M4 3l2 1 2-1 2 1 2-1 2 1 2-1 2 1 2-1v18l-2-1-2 1-2-1-2 1-2-1-2 1-2-1-2 1zm4 5h8m-8 4h8m-8 4h5"/>',
  truck: '<path d="M1 3h15v13H1zm15 5h4l3 3v5h-7"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
  sliders: '<path d="M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3M1 14h6m2-6h6m2 8h6"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm0 0v6h6M8 13h8m-8 4h6"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20m-10-10a15 15 0 0 1 0 20 15 15 0 0 1 0-20Z"/>',
  link: '<path d="M10 13.5a4 4 0 0 0 6 .5l4-4a4 4 0 0 0-6-6l-2 2m2 4.5a4 4 0 0 0-6-.5l-4 4a4 4 0 0 0 6 6l2-2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
  moon: '<path d="M20.9 13.3A9 9 0 0 1 10.7 3.1a9 9 0 1 0 10.2 10.2Z"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  external: '<path d="M13 5h6v6m0-6-9 9m7-1v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2"/>'
};

export function icon(name) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'18',height:'18',fill:'none',stroke:'currentColor',
    'stroke-width':'1.65','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'})) svg.setAttribute(key,value);
  svg.innerHTML=icons[name] || icons.file;
  return svg;
}

export function paintIcon(control,name) {
  control.querySelector('svg')?.remove();
  control.prepend(icon(name));
}

export function readPreference(key) {
  try {return JSON.parse(localStorage.getItem('luzion-admin-'+key));}
  catch {return null;}
}

export function writePreference(key,value) {
  try {localStorage.setItem('luzion-admin-'+key,JSON.stringify(value));}
  catch { /* Preferences still work until the page closes. */ }
}

export const lisbonDate=new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',dateStyle:'medium'});
export const lisbonDateTime=new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',dateStyle:'medium',timeStyle:'short'});
export const formatDay=value=>value?lisbonDate.format(new Date(value.length===10?value+'T12:00:00Z':value)):'—';

export const VAT_RATE=23;
const cents=value=>Math.round((Number(value)+Number.EPSILON)*100);
const vatCents=net=>Math.round(cents(net)*VAT_RATE/100);
export const vatAmount=net=>net==null?null:vatCents(net)/100;
export const withVat=net=>net==null?null:(cents(net)+vatCents(net))/100;
export const withoutVat=gross=>gross==null?null:Math.round(cents(gross)*100/(100+VAT_RATE))/100;
function advertisedPrice(product) {
  if(!['fixed','from','promotion'].includes(product?.price_mode))return null;
  const amount=product.price_mode==='promotion'?product.promotional_price:product.price;
  return amount==null?null:Number(amount);
}
export const productNetPrice=product=>product?.vat_included===false?advertisedPrice(product):withoutVat(advertisedPrice(product));
export const productGrossPrice=product=>product?.vat_included===false?withVat(advertisedPrice(product)):advertisedPrice(product);

const libraries=new Map();
export function loadLibrary(name,global) {
  if(window[global])return Promise.resolve(window[global]);
  if(!libraries.has(name)) libraries.set(name,new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='/admin/'+name;
    script.onload=()=>window[global]?resolve(window[global]):reject(Error('Biblioteca Excel indisponível.'));
    script.onerror=()=>reject(Error('Não foi possível carregar a biblioteca Excel.'));
    document.head.append(script);
  }).catch(error=>{libraries.delete(name);throw error;}));
  return libraries.get(name);
}

export function downloadFile(blob,name) {
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;
  link.download=name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}

export function viewSwitcher(parent, label, options, selected, onChange) {
  const group = document.createElement('div');
  group.className = 'crm-segmented';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  parent.append(group);
  const controls = new Map();
  function select(key) {
    for (const [value, control] of controls) control.setAttribute('aria-pressed', String(value === key));
  }
  for (const [key, caption] of Object.entries(options)) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = caption;
    control.addEventListener('click', () => {
      if (control.getAttribute('aria-pressed') === 'true') return;
      select(key);
      onChange(key);
    });
    controls.set(key, control);
    group.append(control);
  }
  select(selected);
  return { select };
}

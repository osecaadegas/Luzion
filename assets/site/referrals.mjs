const consentKey='luzion-traffic-choice-v1';
const staffKey='luzion-traffic-admin-v1';
const params=new URLSearchParams(location.search);
const incoming=params.get('ref')?.toUpperCase();
const validCode=/^[A-Z0-9][A-Z0-9-]{2,39}$/;
const parseStorage=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)) ?? fallback;}catch{return fallback;}};
export const permitsReferral=()=>{
  const choice=parseStorage(consentKey,null);
  const vendors=document.querySelector('[data-traffic-page]')?.dataset.vendors || '{}';
  return choice?.value==='accepted' && choice.expires>Date.now() && (vendors==='{}' || choice.vendors===vendors) && parseStorage(staffKey,false)!==true;
};
export function referralPost(path,data={},token) {
  return fetch('/api/referrals/'+path,{method:'POST',credentials:'same-origin',keepalive:true,
    signal:AbortSignal.timeout(6000),headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});
}
let registration;
let eventId;
function register() {
  if(registration || !permitsReferral() || !validCode.test(incoming || '')) return registration;
  const source=document.referrer ? new URL(document.referrer) : null;
  const utm=Object.fromEntries([...params].filter(([key])=>['utm_source','utm_medium','utm_campaign','utm_content','utm_term'].includes(key)));
  if(!globalThis.crypto?.randomUUID) return;
  eventId ??=crypto.randomUUID();
  registration=referralPost('visit',{code:incoming,event:eventId,landing:location.pathname,source:source?.origin!==location.origin?source?.hostname:null,utm,consent:true})
    .catch(()=>{registration=null;});
  return registration;
}
export async function bindReferral(token) {
  if(!permitsReferral()) return;
  await register();
  await referralPost('bind',{},token);
}
function reconcileConsent() {
  if(permitsReferral()) void register();
  else {
    const pending=registration;
    registration=null;
    void Promise.resolve(pending).then(()=>referralPost('clear')).catch(()=>{});
  }
}
document.addEventListener('luzion:consent-change',reconcileConsent);
window.addEventListener('storage',event=>{if(event.key===consentKey || event.key===staffKey || event.key===null) reconcileConsent();});
document.querySelector('#enquiry-form')?.addEventListener('formdata',event=>{
  if(permitsReferral()) event.formData.set('referral_consent','sim');
});
void register();

export function referralInput(input,notice,accept) {
  if(!input || !notice) return;
  let version=0;
  input.addEventListener('change',async()=>{
    const current=++version;
    const code=input.value.trim().toUpperCase();
    input.value=code;
    notice.textContent='';
    if(!code) return;
    if(!validCode.test(code)) {notice.textContent='Código de referência inválido.';return;}
    try {
      const response=await referralPost('validate',{code});
      const reply=await response.json();
      if(current!==version) return;
      notice.textContent=({active:'Código válido. A atribuição é confirmada ao enviar o pedido.',expired:'Este código expirou.',
        inactive:'O código está inativo.',unknown:'Código de referência inválido.'})[reply.status] || 'A validação ficará disponível ao enviar o pedido.';
      if(reply.status==='active' && Number(reply.discount)>0) {
        const discount=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(reply.discount);
        notice.textContent+=' Esta campanha prevê '+discount+' de desconto, sujeito à confirmação de elegibilidade pela equipa.';
      }
    } catch {if(current===version) notice.textContent='Não foi possível verificar o código agora.';}
  });
  if(accept && validCode.test(incoming || '')) {
    accept.textContent='Usar o código '+incoming;
    accept.hidden=false;
    accept.addEventListener('click',()=>{input.value=incoming;input.dispatchEvent(new Event('change'));input.focus();});
  }
}

document.addEventListener('click',async event=>{
  const link=event.target.closest('a[href]');
  if(!link || !['wa.me','api.whatsapp.com'].includes(link.hostname) || !permitsReferral() ||
    event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target==='_blank') return;
  event.preventDefault();
  const destination=new URL(link.href);
  try {
    await register();
    const response=await referralPost('contact',{product:link.dataset.product || document.querySelector('[data-favourite-product]')?.dataset.favouriteProduct});
    const {reference}=await response.json();
    if(reference) destination.searchParams.set('text',(destination.searchParams.get('text') || 'Olá, gostaria de informações.')+' Referência Luzion: '+reference);
  } catch { /* Continue opening the requested conversation. */ }
  location.assign(destination.href);
});

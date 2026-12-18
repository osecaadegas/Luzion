const panel = document.querySelector('[data-traffic-page]');
const settings = document.querySelector('[data-traffic-settings]');
const consentKey = 'luzion-traffic-choice-v1';
const sessionKey = 'luzion-traffic-visit-v1';
const visitorKey = 'luzion-traffic-browser-v1';
const staffKey = 'luzion-traffic-admin-v1';
const advertisingKey = 'luzion-advertising-choice-v1';
const inactivity = 30 * 60 * 1000;
const consentLifetime = 180 * 86400000;
const visitorLifetime = 90 * 86400000;
let choice, recorded = false, sending = false;
let viewIdentifiers;
let vendors={};
try {vendors=JSON.parse(panel?.dataset.vendors || '{}');} catch { /* Optional configuration. */ }
const firstParty=panel?.dataset.firstParty!=='false';
const vendorStamp=JSON.stringify(vendors);
let vendorModule;

function read(storage, key) {
  try { return JSON.parse(window[storage].getItem(key)); }
  catch { return null; }
}

function write(storage, key, value) {
  try {
    if (value) window[storage].setItem(key,JSON.stringify(value));
    else window[storage].removeItem(key);
  } catch { /* The preference still applies to the current page. */ }
}

function savedChoice(key=consentKey) {
  const saved = read('localStorage',key);
  return saved?.expires > Date.now() && (vendorStamp==='{}' || saved.vendors===vendorStamp) ? saved.value : null;
}

function sourceHost() {
  try {
    const referrer = new URL(document.referrer);
    if (['http:','https:'].includes(referrer.protocol) && referrer.origin !== location.origin) return referrer.hostname;
  } catch { /* Direct entry or no referrer provided by the browser. */ }
  return null;
}

function currentVisit() {
  if (!firstParty || choice !== 'accepted' || read('localStorage',staffKey)===true || !globalThis.crypto?.randomUUID) return null;
  const now = Date.now();
  const identity=read('localStorage',visitorKey);
  const visitor=identity?.expires>now ? identity : { id:crypto.randomUUID(),expires:now+visitorLifetime };
  if(visitor!==identity) write('localStorage',visitorKey,visitor);
  const params=new URLSearchParams(location.search);
  const attribution=Object.fromEntries(['utm_source','utm_medium','utm_campaign','utm_content','utm_term'].flatMap(key=>{
    const value=params.get(key);
    return value && /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(value) ? [[key,value.toLowerCase()]] : [];
  }));
  const previous = read('sessionStorage',sessionKey);
  const insideCampaign = !attribution.utm_campaign || attribution.utm_campaign===previous?.attribution?.utm_campaign;
  const visit = insideCampaign && previous?.visitor===visitor.id && now >= previous.last && now - previous.last < inactivity
    ? { ...previous, last: now }
    : { id:crypto.randomUUID(),visitor:visitor.id,last:now,path:panel.dataset.trafficPage,source:sourceHost(),attribution };
  write('sessionStorage',sessionKey,visit);
  return visit;
}

async function postEvent(event, visit, eventId, context={}) {
  try {
    const response=await fetch('/api/traffic',{
      method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,
      body:JSON.stringify({id:visit.id,path:visit.path,source:visit.source,visitor:visit.visitor,
        eventId,event,page:panel.dataset.trafficPage,attribution:visit.attribution,
        product:context.product || panel.dataset.trafficProduct,category:context.category || panel.dataset.trafficCategory})
    });
    return response.ok;
  } catch { return false; }
}

async function recordView() {
  if (recorded || sending || document.visibilityState !== 'visible') return;
  const visit=currentVisit();
  if(!visit) return;
  viewIdentifiers ??= { page:crypto.randomUUID(),entity:crypto.randomUUID() };
  sending = true;
  try {
    recorded=await postEvent('page_view',visit,viewIdentifiers.page);
    if(recorded && choice==='accepted') {
      if(panel.dataset.trafficProduct) await postEvent('product_view',visit,viewIdentifiers.entity);
      else if(panel.dataset.trafficCategory) await postEvent('category_view',visit,viewIdentifiers.entity);
    }
  }
  finally { sending = false; }
}

function clearVisit() {
  write('sessionStorage',sessionKey,null);
  write('localStorage',visitorKey,null);
}

async function updateVendors() {
  if(!Object.keys(vendors).length || read('localStorage',staffKey)===true) return;
  if(!vendorModule && choice!=='accepted' && savedChoice(advertisingKey)!=='accepted') return;
  try {
    vendorModule ??=await import('./vendors.mjs');
    vendorModule.applyVendorConsent(vendors,choice==='accepted',savedChoice(advertisingKey)==='accepted');
  } catch { /* Provider scripts are optional. */ }
}

function choose(value,advertising=false) {
  const hadFocus = panel.contains(document.activeElement);
  choice = value;
  write('localStorage',consentKey,{value,expires:Date.now()+consentLifetime,vendors:vendorStamp});
  if(panel.querySelector('[data-marketing-save]') && Object.keys(vendors).length) {
    write('localStorage',advertisingKey,{value:advertising?'accepted':'declined',expires:Date.now()+consentLifetime,vendors:vendorStamp});
  }
  if (value !== 'accepted') clearVisit();
  panel.hidden = true;
  settings.setAttribute('aria-expanded','false');
  if (hadFocus) settings.focus({preventScroll:true});
  document.dispatchEvent(new CustomEvent('luzion:consent-change',{detail:{accepted:value==='accepted'}}));
  void recordView();
  void updateVendors();
}

if (panel && settings) {
  choice = savedChoice();
  panel.hidden = Boolean(choice);
  settings.setAttribute('aria-expanded',String(!panel.hidden));
  settings.addEventListener('click',()=>{
    panel.hidden = !panel.hidden;
    settings.setAttribute('aria-expanded',String(!panel.hidden));
    if (!panel.hidden) {
      const checkbox=panel.querySelector('[data-marketing-choice]');
      if(checkbox) checkbox.checked=savedChoice(advertisingKey)==='accepted';
      panel.querySelector('h2').focus();
    }
  });
  panel.querySelector('[data-traffic-accept]').addEventListener('click',()=>choose('accepted',Boolean(panel.querySelector('[data-marketing-choice]')?.checked)));
  panel.querySelector('[data-traffic-reject]').addEventListener('click',()=>choose('declined'));
  panel.querySelector('[data-marketing-save]')?.addEventListener('click',()=>choose('declined',Boolean(panel.querySelector('[data-marketing-choice]')?.checked)));
  window.addEventListener('storage',event=>{
    if (event.key !== consentKey && event.key !== advertisingKey && event.key !== null) return;
    choice = savedChoice();
    panel.hidden = Boolean(choice);
    settings.setAttribute('aria-expanded',String(!panel.hidden));
    if (choice !== 'accepted') clearVisit();
    else void recordView();
    void updateVendors();
  });
  document.addEventListener('luzion:analytics',event=>{
    const visit=currentVisit();
    if(visit) void postEvent(event.detail.name,visit,crypto.randomUUID(),event.detail);
  });
  document.addEventListener('click',event=>{
    const link=event.target.closest('a[href]');
    if(!link) return;
    const name=link.protocol==='tel:'?'phone_click':link.protocol==='mailto:'?'email_click':
      ['wa.me','api.whatsapp.com'].includes(link.hostname)?'whatsapp_click':null;
    if(!name) return;
    const visit=currentVisit();
    if(visit) void postEvent(name,visit,crypto.randomUUID());
  });
  document.addEventListener('formdata',event=>{
    if(event.target.id!=='enquiry-form' || new URL(event.target.action).pathname!=='/api/enquiries' || read('localStorage',staffKey)===true) return;
    if(vendors.metaConversions && savedChoice(advertisingKey)==='accepted') event.formData.set('advertising_consent','sim');
    if(choice!=='accepted') return;
    const data=read('sessionStorage',sessionKey);
    if(data?.attribution && data.last>=Date.now()-inactivity) {
      for (const key of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term']) {
        if (data.attribution[key]) event.formData.set(key,data.attribution[key]);
      }
    }
  });
  document.addEventListener('luzion:marta-conversation',()=>vendorModule?.sendVendorMartaConversation());
  document.addEventListener('luzion:verified-lead',event=>{
    if(event.detail.id) vendorModule?.sendVendorLead(event.detail.id,event.detail.source);
  });
  document.addEventListener('visibilitychange',recordView);
  void recordView();
  void updateVendors();
}

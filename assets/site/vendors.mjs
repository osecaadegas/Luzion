const loaded=new Set();
let active={};
let googleReady=false;

function install(url) {
  const script=document.createElement('script');
  script.src=url;script.async=true;script.referrerPolicy='strict-origin-when-cross-origin';
  document.head.append(script);
}

function initGoogle(id) {
  if(googleReady) return;
  googleReady=true;
  window.dataLayer=window.dataLayer || [];
  window.gtag=window.gtag || function(){window.dataLayer.push(arguments);};
  window.gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
  window.gtag('js',new Date());
  install('https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(id));
}

function initMeta(id) {
  if(!window.fbq) {
    const queue=function(...args) {if(queue.callMethod) queue.callMethod.apply(queue,args);else queue.queue.push(args);};
    queue.push=queue;queue.loaded=true;queue.version='2.0';queue.queue=[];
    window.fbq=queue;window._fbq=queue;
    install('https://connect.facebook.net/en_US/fbevents.js');
  }
  window.fbq('consent','grant');
  if(loaded.has('meta')) return;
  loaded.add('meta');
  window.fbq('init',id);
  window.fbq('trackSingle',id,'PageView');
}

function initTikTok(id) {
  const ttq=window.ttq || [];
  window.ttq=ttq;window.TiktokAnalyticsObject='ttq';
  if(loaded.has('tiktok')) {ttq.grantConsent?.();return;}
  loaded.add('tiktok');
  const methods=['page','track','identify','instances','debug','on','off','once','ready','alias','group','enableCookie','disableCookie','holdConsent','revokeConsent','grantConsent'];
  const wire=(target,name)=>{target[name]=(...args)=>target.push([name,...args]);};
  ttq.methods=methods;ttq.setAndDefer=wire;
  for(const name of methods) wire(ttq,name);
  ttq._i=ttq._i || {};ttq._t=ttq._t || {};ttq._o=ttq._o || {};
  ttq.instance=key=>{
    const queue=ttq._i[key] || [];
    for(const name of methods) wire(queue,name);
    return queue;
  };
  const base='https://analytics.tiktok.com/i18n/pixel/events.js';
  const queue=[];queue._u=base;ttq._i[id]=queue;
  ttq._t[id]=Date.now();ttq._o[id]={};
  install(base+'?sdkid='+encodeURIComponent(id)+'&lib=ttq');
  ttq.grantConsent();
  ttq.page();
}

export function applyVendorConsent(config,statistics,advertising) {
  active={ga4:statistics?config.ga4Tag:null,ads:advertising?config.adsTag:null,
    adsConversion:advertising?config.adsConversion:null,meta:advertising?config.metaPixel:null,tiktok:advertising?config.tiktokPixel:null};
  if(active.ga4 || active.ads) initGoogle(active.ga4 || active.ads);
  if(googleReady) {
    if(config.ga4Tag) window['ga-disable-'+config.ga4Tag]=!statistics;
    window.gtag('consent','update',{analytics_storage:statistics?'granted':'denied',
      ad_storage:advertising?'granted':'denied',ad_user_data:advertising?'granted':'denied',ad_personalization:'denied'});
    for(const id of [active.ga4,active.ads]) if(id && !loaded.has(id)) {
      loaded.add(id);
      window.gtag('config',id,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false});
      if(id===active.ga4) window.gtag('event','page_view',{send_to:id,page_location:location.origin+location.pathname});
    }
  }
  if(active.meta) initMeta(active.meta);
  else window.fbq?.('consent','revoke');
  if(active.tiktok) initTikTok(active.tiktok);
  else window.ttq?.revokeConsent?.();
}

export function sendVendorMartaConversation() {
  if(active.ga4) window.gtag('event','marta_conversation_started',{send_to:active.ga4});
  if(active.meta) window.fbq('trackSingleCustom',active.meta,'MartaConversationStarted');
}

export function sendVendorLead(id,source) {
  if(active.ga4) window.gtag('event','generate_lead',{send_to:active.ga4,lead_source:source});
  if(active.ads && active.adsConversion) window.gtag('event','conversion',{send_to:active.ads+'/'+active.adsConversion,transaction_id:id});
  if(active.meta) window.fbq('trackSingle',active.meta,'Lead',{lead_source:source}, {eventID:id});
  if(active.tiktok) window.ttq.instance(active.tiktok).track('SubmitForm',{}, {event_id:id});
}

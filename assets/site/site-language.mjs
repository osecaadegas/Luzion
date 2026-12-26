import {siteLanguages,supportedLanguage} from './languages.mjs';
const selector=document.querySelector('[data-site-language-select]');
if(selector){
 const skip='script,style,textarea,input,[data-support-chat],[data-no-translate],[translate="no"],.language-picker';
 const originals=new WeakMap(),attributes=new WeakMap();let dictionary=new Map(),sequence=0,applying=false;
 const status=document.querySelector('[data-site-language-status]');
 const originalTitle=document.title;
 let saved;try{saved=sessionStorage.getItem('luzion-site-language');}catch{}
 let language=supportedLanguage(saved)||supportedLanguage(document.documentElement.dataset.siteLanguage)||'pt';
 const labels={pt:['Idioma','A traduzir…','A tradução está indisponível. O original em português continua disponível.'],en:['Language','Translating…','Translation is unavailable. The Portuguese original is still available.'],es:['Idioma','Traduciendo…','La traducción no está disponible. Puede consultar el original en portugués.'],fr:['Langue','Traduction…','La traduction est indisponible. L’original portugais reste disponible.'],de:['Sprache','Wird übersetzt…','Übersetzung nicht verfügbar. Das portugiesische Original ist weiterhin verfügbar.'],it:['Lingua','Traduzione…','Traduzione non disponibile. L’originale portoghese resta disponibile.']};
 function translateNode(node){
  if(node.nodeType!==Node.TEXT_NODE||!node.parentElement||node.parentElement.closest(skip))return;
  if(node.parentElement.tagName==='OPTION'&&!node.parentElement.hasAttribute('value'))node.parentElement.setAttribute('value',node.parentElement.textContent);
  const current=node.nodeValue,prior=originals.get(node);const original=prior&&current===prior.output?prior.original:current;
  const key=original.trim();const value=language==='pt'?key:dictionary.get(key);if(value===undefined)return;
  const output=original.replace(key,value);originals.set(node,{original,output});if(output!==current)node.nodeValue=output;
 }
 function apply(){
  if(applying)return;applying=true;observer.disconnect();
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(walker.nextNode())translateNode(walker.currentNode);
  for(const element of document.querySelectorAll('[placeholder],[aria-label],[alt],[title]')){
   if(element.closest(skip))continue;
   let record=attributes.get(element);if(!record){record={};attributes.set(element,record);}
   for(const name of ['placeholder','aria-label','alt','title']){if(!element.hasAttribute(name))continue;const current=element.getAttribute(name),prior=record[name],original=prior&&current===prior.output?prior.original:current;const output=language==='pt'?original:dictionary.get(original);if(output!==undefined){record[name]={original,output};if(output!==current)element.setAttribute(name,output);}}
  }
  observer.observe(document.body,{subtree:true,childList:true,characterData:true});applying=false;
 }
 let scheduled=false;const observer=new MutationObserver(records=>{if(records.every(record=>(record.target.nodeType===Node.ELEMENT_NODE?record.target:record.target.parentElement)?.closest(skip)))return;if(!scheduled){scheduled=true;queueMicrotask(()=>{scheduled=false;apply();});}});
 async function choose(next,manual=false){
  const request=++sequence;language='pt';dictionary=new Map();apply();language=next;selector.value=next;selector.setAttribute('aria-label',labels[next][0]);
  if(manual)try{sessionStorage.setItem('luzion-site-language',next);}catch{}
  document.documentElement.dataset.siteLanguage=next;document.dispatchEvent(new CustomEvent('luzion:language',{detail:{language:next,explicit:manual}}));
  dictionary=new Map();apply();
  if(next==='pt'){document.documentElement.lang='pt-PT';document.title=originalTitle;status.textContent='';return;}
  status.textContent=labels[next][1];
  try{
   const response=await fetch('/api/site-language?'+new URLSearchParams({page:location.pathname,lang:next}),{credentials:'same-origin',signal:AbortSignal.timeout(90000)});
   if(!response.ok)throw Error('Translation unavailable');const result=await response.json();if(request!==sequence)return;
   if(!Array.isArray(result.source)||!Array.isArray(result.translations)||result.source.length!==result.translations.length||result.language!==next)throw Error('Invalid translations');
   dictionary=new Map(result.source.map((text,index)=>[text,result.translations[index]]).filter(([a,b])=>typeof a==='string'&&typeof b==='string'));
   apply();document.documentElement.lang=next;document.title=dictionary.get(originalTitle)||originalTitle;status.textContent='';
  }catch{if(request===sequence){status.textContent=labels[next][2];document.documentElement.lang='pt-PT';document.title=originalTitle;}}
 }
 selector.addEventListener('change',()=>{const next=supportedLanguage(selector.value);if(next)void choose(next,true);});
 void choose(language);
}

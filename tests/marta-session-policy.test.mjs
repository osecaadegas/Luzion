import test from 'node:test';
import assert from 'node:assert/strict';
import {createSupportAssistant} from '../cms/support-chat.mjs';
import {conversationLanguage} from '../cms/support-chat-policy.mjs';
import {sessionTelemetry,guardSessionLanguage} from '../cms/marta-session-policy.mjs';
const turns=text=>[{role:'user',parts:[{text}]}];
const setup=reply=>createSupportAssistant({apiKey:'test',loadSite:async()=>({business:{},categories:[],publishedProducts:[]}),fetchImpl:async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({reply,paths:[]})}]}}]})});
for(const channel of ['web','whatsapp','messenger']){
 test(`${channel}: explicit language beats GEO and phone; ambiguous inputs retain lock`,async()=>{
  const first=await setup('The team can confirm availability.').answer({headers:{'x-vercel-ip-country':'FR','accept-language':'fr'}},{message:'Where is your shop?',phoneCountryCode:'+351'},channel);
  assert.equal(first.context.language,'en');assert.match(first.reply,/Marta from Luzion/);assert.doesNotMatch(first.reply,/AI virtual assistant|assistente virtual|Olá/);
  const second=await setup('The team can confirm availability.').answer({}, {message:'sim',context:first.context},channel);
  assert.equal(second.context.language,'en');assert.doesNotMatch(second.reply,/I[’']m Marta|assistente virtual|Olá/);
  const pt=await setup('Pode esclarecer o que pretende?').answer({headers:{'x-vercel-ip-country':'US'}},{message:'ok',phoneCountryCode:'+351'},channel);
  assert.equal(pt.context.language,'pt');assert.match(pt.reply,/Sou a Marta, da Luzion/);assert.doesNotMatch(pt.reply,/\bIA\b/);
 });
 test(`${channel}: charging facts do not promise universal compatibility or removable batteries`,async()=>{
  const a=setup('Pode esclarecer?');
  const adapter=await a.answer({}, {message:'Têm adaptador para carregar num posto público?'},channel);
  assert.match(adapter.reply,/em stock.*Braga/);assert.match(adapter.reply,/confirmar.*compatibilidade/);assert.match(adapter.reply,/não é universal.*nem reduz a tarifa/);
  const removable=await a.answer({}, {message:'A bateria é removível para carregar no apartamento?'},channel);
  assert.match(removable.reply,/não inclui baterias removíveis/);
  const risk=await a.answer({}, {message:'Só tenho postos públicos caros e não tenho tomada.'},channel);
  assert.match(risk.reply,/poupança.*podem ser limitadas/);assert.equal(risk.telemetry.lead_tier,'COLD_FIT_RISK');
 });
}
test('all ambiguous tokens retain the session language; substantive messages can switch',()=>{
 for(const message of ['ok','sim','Sq3','SQ4','preço'])assert.equal(conversationLanguage(turns(message),{language:'en'}),'en');
 assert.equal(conversationLanguage(turns('Quero saber o preço do carro'),{language:'en'}),'pt');
});
test('mixed provider output falls back in the locked language, including link labels',()=>{
 const r=guardSessionLanguage({reply:'The team can help. Pode indicar a sua localidade?',links:[{label:'Contactar a assistência',path:'/assistencia/'}],handoff:{type:'assistencia'}},'en');
 assert.doesNotMatch(r.reply,/Pode|localidade/);assert.equal(r.handoff,undefined);assert.deepEqual(r.links,[]);
});
test('telemetry requires charging evidence for HOT and explicit ownership plus fault for support',()=>{
 const context={product:'sx-sq3'};
 assert.equal(sessionTelemetry(turns('Quero uma simulação'),context,'pt').lead_tier,'WARM');
 assert.equal(sessionTelemetry(turns('Tenho tomada na garagem e quero uma simulação'),context,'pt').lead_tier,'HOT');
 assert.equal(sessionTelemetry(turns('Têm registo de avarias nas baterias?'),context,'pt').support_handoff_allowed,false);
 assert.equal(sessionTelemetry(turns('O meu Luzion SQ3 não carrega'),context,'pt').support_handoff_allowed,true);
});
test('a batched WhatsApp turn uses the latest actual customer message for language',async()=>{
 const r=await setup('The team can help.').answer({}, {message:'Quero saber o preço. Where is your shop?',currentMessage:'Where is your shop?',phoneCountryCode:'351924000000'},'whatsapp');
 assert.equal(r.context.language,'en');
});
test('support gating also distinguishes English and Spanish ownership from pre-sale questions',async()=>{
 for(const [language,message] of [['en','Is your SQ3 reliable?'],['es','¿Tiene problemas crónicos el SQ3?']]){
  const r=await setup(language==='en'?'Our team can help.':'El equipo puede ayudarle.').answer({}, {message,context:{language}},'web');
  assert.equal(r.telemetry.support_handoff_allowed,false);
 }
 assert.equal(sessionTelemetry(turns('My Luzion SQ3 does not charge'),{},'en').support_handoff_allowed,true);
 assert.equal(sessionTelemetry(turns('Mi Luzion SQ3 no carga'),{},'es').support_handoff_allowed,true);
});

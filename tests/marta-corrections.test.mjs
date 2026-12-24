import test from 'node:test';
import assert from 'node:assert/strict';
import {createSupportAssistant} from '../cms/support-chat.mjs';

const products=[
 {status:'published',categoryId:'urban',id:'luzion-tres-rodas',slug:'sx-sq3',model:'SQ3',name:'Luzion SQ3',price:{mode:'from',amount:8123,vatIncluded:true}},
 {status:'published',categoryId:'urban',slug:'xiangyuan-sx-sq4',model:'SQ4',name:'Luzion SQ4',price:{mode:'promotion',amount:9234,vatIncluded:true}}
];
const site={business:{},categories:[],publishedProducts:products};
const setup=(reply,loadSite=async()=>site)=>createSupportAssistant({apiKey:'test',loadSite,
 fetchImpl:async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({reply,paths:[]})}]}}]})});

for(const channel of ['web','whatsapp','messenger']) {
 test(`${channel}: family can ask on behalf of mother without restarting conversation`,async()=>{
  const assistant=setup('Ótimo! Seria importante que a sua mãe manifestasse diretamente o interesse em avançar.');
  const first=await assistant.answer({}, {message:'Quero informações para a minha mãe. Ela tem dinheiro.'},channel);
  assert.equal(first.context.speakerRole,'Familiar');
  assert.equal(first.context.payment,undefined);
  assert.doesNotMatch(first.reply,/manifestasse|importante que/);
  assert.match(first.reply,/Pode esclarecer/);
  const followup=await setup('Olá! Sou a Marta, da Luzion, em Braga. Pode ver as opções por ela. Ela já tem carta AM?').answer({}, {
   message:'Ela foi que me mandou escrever',context:first.context,
   history:[{role:'user',text:'É para a minha mãe.'},{role:'model',text:first.reply}]
  },channel);
  assert.equal(followup.context.speakerRole,'Familiar');
  assert.doesNotMatch(followup.reply,/Sou a Marta|Olá!/);
  assert.match(followup.reply,/carta AM/);
 });
 test(`${channel}: cash and generic purchase prices use each live product including SQ3 alias`,async()=>{
  const assistant=setup('Os microcarros SQ3 e SQ4 começam nos 7.995 € com IVA incluído.');
  for(const message of ['A pronto','Qual é o preço dos carros?']) {
   const r=await assistant.answer({}, {message},channel);
   assert.match(r.reply,/SQ3[^.]*8123,00/s);
   assert.match(r.reply,/SQ4[^.]*9234,00/s);
   assert.doesNotMatch(r.reply,/7[.]995|7995|ambos/);
  }
 });
 test(`${channel}: unavailable catalogue never falls back to a shared price`,async()=>{
  const r=await setup('Os microcarros SQ3 e SQ4 começam nos 7.995 € com IVA.',async()=>{throw Error('offline')}).answer({}, {message:'A pronto'},channel);
  assert.match(r.reply,/SQ3.*sob consulta.*SQ4.*sob consulta/s);
  assert.doesNotMatch(r.reply,/7995|7[.]995/);
 });
 test(`${channel}: stored model cash quote does not switch back to both models`,async()=>{
  const r=await setup('Preço desatualizado.').answer({}, {message:'A pronto',context:{product:'sx-sq3',payment:'Pronto pagamento'}},channel);
  assert.match(r.reply,/8123,00/);assert.doesNotMatch(r.reply,/SQ4|9234/);
 });
}

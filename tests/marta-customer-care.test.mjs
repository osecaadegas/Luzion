import test from 'node:test';
import assert from 'node:assert/strict';
import {createSupportAssistant} from '../cms/support-chat.mjs';
import {validatedContext} from '../cms/support-chat-policy.mjs';

const site={business:{},categories:[],publishedProducts:[
 {status:'published',id:'luzion-tres-rodas',categoryId:'urban',slug:'sx-sq3',model:'SQ3',name:'Luzion SQ3',price:{mode:'from',amount:7995,vatIncluded:true}},
 {status:'published',categoryId:'urban',slug:'xiangyuan-sx-sq4',model:'SQ4',name:'Luzion SQ4',price:{mode:'from',amount:8995,vatIncluded:true}}
]};
const setup=(reply='Tens dúvidas? Qual é o teu concelho?',paths=[])=>createSupportAssistant({apiKey:'test',loadSite:async()=>site,
 fetchImpl:async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({reply,paths})}]}}]})});

for(const channel of ['web','whatsapp','messenger']){
 test(`${channel}: always formal, even if customer asks for tu`,async()=>{
  const r=await setup('Tu tens o teu carro e costumas carregar em casa. Para te ajudar, pretendes fotos?').answer({}, {message:'Podes tratar-me por tu e dizer o que achas?'},channel);
  assert.doesNotMatch(r.reply,/\b(?:tu|tens|te|teu|tua|costumas|pretendes)\b/i);
  assert.match(r.reply,/seu carro.*costuma/);
 });
 test(`${channel}: introduction occurs only on first message including after history compaction`,async()=>{
  const a=setup('Olá! Sou a Marta, da Luzion, em Braga. Pode esclarecer o que pretende.');
  const first=await a.answer({}, {message:'Olá'},channel);assert.match(first.reply,/Sou a Marta/);
  const next=await a.answer({}, {message:'Pode continuar',context:first.context},channel);assert.doesNotMatch(next.reply,/Sou a Marta/);
  const old=await a.answer({}, {message:'Pode continuar',history:[{role:'user',text:'Olá'},{role:'model',text:'Como posso ajudar?'}]},channel);assert.doesNotMatch(old.reply,/Sou a Marta/);
 });
 test(`${channel}: screenshot reliability questions never become assistance or invented records`,async()=>{
  for(const message of ['Mas o carro é fiável?','Dentro da cidade mas pretendo saber se tem algum problema crónico','43 mas não têm tido problemas de baterias?','Têm registo de avarias nas baterias?','Não tenho nenhum problema com nenhum produto, pretendo saber se têm registo de problemas nas baterias.']){
   const r=await setup('Não temos registo de problemas crónicos. Podemos simular financiamento?').answer({}, {message,context:{product:'sx-sq3'}},channel);
   assert.match(r.reply,/histórico técnico validado/);
   assert.doesNotMatch(r.reply,/Lamento|financiamento|Não temos registo|Quantos anos/);
   assert.deepEqual(r.links,[]);assert.equal(r.handoff,undefined);
  }
 });
 test(`${channel}: explicit owned vehicle fault activates assistance`,async()=>{
  const r=await setup().answer({}, {message:'O meu Luzion SQ3 tem uma avaria e a bateria não carrega.'},channel);
  assert.match(r.reply,/Lamento.*assistência/);assert.match(r.reply,/SQ3/);
  if(channel==='whatsapp')assert.equal(r.handoff.type,'assistencia');else assert.match(r.links[0].path,/tipo=assistencia/);
 });
 test(`${channel}: assistance without an owned fault only asks for clarification`,async()=>{
  const r=await setup('Lamento o transtorno.').answer({}, {message:'Como funciona a assistência?'},channel);
  assert.equal(r.handoff,undefined);assert.deepEqual(r.links,[]);assert.match(r.reply,/antes da compra/);assert.doesNotMatch(r.reply,/Lamento/);
 });
 test(`${channel}: legal consumer warranty is three years, without inventing battery terms`,async()=>{
  const r=await setup('A garantia é de 2 anos conforme a lei portuguesa.').answer({}, {message:'Qual é o tempo de garantia da bateria?'},channel);
  assert.match(r.reply,/3 anos/);assert.match(r.reply,/ficha contratual/);assert.doesNotMatch(r.reply,/2 anos/);
  assert.deepEqual(r.links,[]);
  const business=await setup().answer({}, {message:'Qual é a garantia?',context:{client:'business'}},channel);
  assert.doesNotMatch(business.reply,/3 anos/);assert.match(business.reply,/empresa/);
 });
 test(`${channel}: screenshot simulation preserves 60 and 120 months, SQ3, Vila Verde and zero deposit`,async()=>{
  const a=setup();
  const first=await a.answer({}, {message:'Pretendo 2 simulações 1 a 5 anos e outra a 10 anos',context:{product:'xiangyuan-sx-sq4'}},channel);
  assert.deepEqual(first.context.financeMonths,[60,120]);
  const second=await a.answer({}, {message:'Sq3',context:first.context},channel);
  assert.equal(second.context.product,'sx-sq3');assert.match(second.reply,/Que entrada pretende dar/);assert.doesNotMatch(second.reply,/SQ4/);
  const third=await a.answer({}, {message:'Vila Verde sem entrada',context:second.context},channel);
  assert.equal(third.context.financeDeposit,0);assert.equal(third.context.zone,'Vila Verde');
  assert.deepEqual(third.context.financeMonths,[60,120]);assert.match(third.reply,/60 e 120 meses.*sem entrada.*Vila Verde/s);
  assert.match(third.reply,/depende das condições e da aprovação/);assert.doesNotMatch(third.reply,/qual.*modelo|qual.*concelho|que entrada/i);
  assert.equal((third.reply.match(/\?/g)||[]).length,1);
 });
 test(`${channel}: published SQ3 alias links cannot point to SQ4`,async()=>{
  const r=await setup('Pode consultar a ficha do Luzion SQ3.',['/produtos/xiangyuan-sx-sq4/','/produtos/luzion-tres-rodas/']).answer({}, {message:'Detalhes do SQ3',context:{product:'xiangyuan-sx-sq4'}},channel);
  assert.equal(r.context.product,'sx-sq3');assert.deepEqual(r.links,[{path:'/produtos/sx-sq3/',label:'Luzion SQ3'}]);
 });
 if(channel!=='whatsapp')test(`${channel}: screenshot yes/photos requests link to correct page without promising gallery`,async()=>{
  for(const message of ['Podes me dar aqui as fotos','Sim claro']){
   const r=await setup().answer({}, {message,context:{product:'sx-sq3'},history:[{role:'user',text:'SQ3 estou curioso'},{role:'model',text:'Gostaria de ver as especificações ou algumas fotos?'}]},channel);
   assert.match(r.reply,/fotografias.*página.*\/produtos\/sx-sq3\//);
   assert.deepEqual(r.links,[{path:'/produtos/sx-sq3/',label:'Luzion SQ3'}]);assert.doesNotMatch(r.reply,/SQ4|aqui tem|galeria/i);
  }
 });
}
test('finance memory validation rejects malformed or unsupported context',()=>{
 const r=validatedContext({financeMonths:[120,60,999,'120',-1],financeDeposit:-1});
 assert.deepEqual(r.financeMonths,[120,60]);assert.equal(r.financeDeposit,undefined);
});

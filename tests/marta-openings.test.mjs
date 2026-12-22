import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupportAssistant } from '../cms/support-chat.mjs';
import { shortOpening, guardPrivateFollowUp } from '../cms/marta-dialogue.mjs';
import { pendingContactName, sendConversationReply } from '../cms/whatsapp.mjs';
import { salesInstructions } from '../cms/support-chat-prompt.mjs';

const site = {business:{phone:'+351 924 698 832',address:'Braga'},categories:[],publishedProducts:[]};
function assistantFor(reply,paths=[]) {
  return createSupportAssistant({apiKey:'test-only',loadSite:async()=>site,
    fetchImpl:async()=>new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({reply,paths})}]}}]}),{status:200})});
}
for (const channel of ['web','whatsapp']) {
  test(`${channel}: short named greeting, no links and no repeated presentation`,async()=>{
    const assistant = assistantFor('Compreendo perfeitamente o seu entusiasmo. Veja https://example.test e todos os nossos modelos.');
    const first = await assistant.answer({}, {message:'Olá'},channel);
    assert.match(first.reply,/Olá! Sou a Marta da Luzion, em Braga/);
    assert.ok(first.reply.split('\n').length<=3);
    assert.equal((first.reply.match(/\?/g)||[]).length,1);
    assert.doesNotMatch(first.reply,/http|entusiasmo|modelos/);
    assert.deepEqual(first.links,[]);
    if(channel==='whatsapp') {
      const sent=[];
      await sendConversationReply({answer:first,question:'Olá',previousReply:'',phone:'test',publicOrigin:'https://www.luzion.pt',reply:first.reply,sendPayload:async(_,payload)=>{sent.push(payload);return 'test-id';}});
      assert.equal(sent.length,1);
      assert.equal(sent[0].type,'text');
      assert.equal(sent[0].text.body,first.reply);
      assert.doesNotMatch(sent[0].text.body,/https?:/);
    }
    const next = await assistant.answer({}, {message:'Bom dia',history:[{role:'user',text:'Olá'},{role:'model',text:first.reply}]},channel);
    assert.doesNotMatch(next.reply,/Sou a Marta/);
  });
  test(`${channel}: first and second factual turns keep the answer and honest identity`,async()=>{
    const assistant=assistantFor('O Luzion SQ3 e o Luzion SQ4 começam nos 7.995 € com IVA incluído. Prefere conhecer os dois modelos?');
    const first=await assistant.answer({}, {message:'Qual é o preço dos carros?'},channel);
    assert.match(first.reply,/Marta.*[\s\S]*7\.995 €.*IVA/);
    assert.ok((first.reply.match(/\?/g)||[]).length<=1);
    const identity=await assistant.answer({}, {message:'És um bot?'},channel);
    assert.match(identity.reply,/assistente virtual/i);
    const second=await assistant.answer({}, {message:'Qual é o preço dos carros?',history:[{role:'user',text:'Olá'},{role:'model',text:'Olá, como posso ajudar?'}]},channel);
    assert.match(second.reply,/Sou a Marta/);
  });
  test(`${channel}: Saturday, custom colours and official contact use the same guardrails`,async()=>{
    const assistant=assistantFor('Estamos fechados ao sábado.');
    const saturday=await assistant.answer({}, {message:'Estão abertos ao sábado?'},channel);
    assert.match(saturday.reply,/por marcação/);
    assert.match(saturday.reply,/08h.*19h/);
    const colour=await assistant.answer({}, {message:'Quero o SQ4 em verde água.'},channel);
    assert.match(colour.reply,/personalização sob consulta/);
    for (const name of ['Rosa Morandi','Orquídea Glaciar','Orquídea Névoa']) assert.ok(colour.reply.includes(name));
    const contact=await assistant.answer({}, {message:'Qual é o contacto oficial da Luzion?'},channel);
    assert.match(contact.reply,/924 698 832/);
    assert.match(contact.reply,/\/contactos\//);
    assert.equal(contact.salesContact,undefined);
    assert.equal(contact.handoff,undefined);
    const prompt=salesInstructions(channel);
    for (const rule of ['nome','consentimento','NIF','por marcação','Rosa Morandi','924 698 832']) assert.ok(prompt.includes(rule));
  });
  test(`${channel}: no open-chat NIF request or follow-up promise without required data`,async()=>{
    const nif=await assistantFor('Pode enviar o seu NIF?').answer({}, {message:'Precisa dos meus dados?'},channel);
    assert.doesNotMatch(nif.reply,/Pode enviar o seu NIF/);
    assert.match(nif.reply,/processo seguro/);
    const contact=await assistantFor('A equipa vai contactar para confirmar.').answer({}, {message:'Estou a comparar opções.'},channel);
    assert.doesNotMatch(contact.reply,/equipa vai contactar/);
    assert.match(contact.reply,/nome.*autorização/);
    if(channel==='whatsapp') assert.doesNotMatch(contact.reply,/telefone|email/);
    const authorized={reply:'A equipa vai contactar para confirmar.'};
    guardPrivateFollowUp(authorized,{name:'Joana',contact:'canal atual',consent:true},channel);
    assert.match(authorized.reply,/equipa vai contactar/);
    if(channel==='whatsapp') {
      const currentChannel={reply:'A equipa vai contactar para confirmar.'};
      guardPrivateFollowUp(currentChannel,{name:'Joana',consent:true},channel);
      assert.match(currentChannel.reply,/equipa vai contactar/);
    }
  });
}
test('opening guard preserves other languages and established conversations',()=>{
  assert.equal(shortOpening({reply:'Hello!'},{question:'Hello',language:'en'}).reply,'Hello!');
  assert.equal(shortOpening({reply:'Até 100 km.'},{question:'Qual a autonomia?',previous:['Sou a Marta.','Prefere o SQ4?']}).reply,'Até 100 km.');
});
test('consent follow-up accepts names without treating questions and acknowledgements as names',()=>{
  assert.equal(pendingContactName('Joana Silva'),'Joana Silva');
  assert.equal(pendingContactName('Sou a Maria Costa'),'Maria Costa');
  for(const text of ['Sim','Não','Quero fotos','Qual o preço?','912345678','Tenho dúvidas']) assert.equal(pendingContactName(text),null);
});

for(const channel of ['web','whatsapp']){
  test(`${channel}: shared sales rules preserve transparency, brevity and progressive qualification`,()=>{
    const prompt=salesInstructions(channel);
    assert.match(prompt,/assistente virtual na apresentação inicial/);
    assert.doesNotMatch(prompt,/apenas quando o cliente perguntar diretamente/);
    assert.match(prompt,/2 a 4 linhas/);assert.match(prompt,/no máximo um emoji/);
    assert.match(prompt,/idade ou requisito.*zona\/concelho.*prazo.*financiamento/);
    assert.match(prompt,/primeiro à pergunta concreta/);assert.match(prompt,/uma pergunta de cada vez/);
    assert.match(prompt,/valor exato de campanha ou uma taxa, não inventes/);
    assert.match(prompt,/melhor hora/);assert.match(prompt,/nunca neste chat aberto/);
  });
  test(`${channel}: finance documents stay simple and use a secure follow-up`,async()=>{
    const assistant=createSupportAssistant({loadSite:async()=>site,fetchImpl:async()=>{throw Error('offline');}});
    const r=await assistant.answer({}, {message:'Que documentos preciso para financiamento?'},channel);
    assert.match(r.reply,/3 últimos recibos.*comprovativo de pensão.*vínculo laboral/);
    assert.match(r.reply,/equipa acompanha.*análise junto da financeira/);
    assert.match(r.reply,/processo seguro/);assert.equal((r.reply.match(/\?/g)||[]).length,1);
    assert.ok(r.reply.split('\n').length<=4,r.reply);
  });
}

test('priority qualification uses customer intent and short timing without treating curiosity as a request',async()=>{
  const {classify}=await import('../cms/marta-triage.mjs');
  for(const text of ['Quero avançar.','Quero financiamento.','Preciso de crédito.','Quero uma simulação.','Preciso do carro esta semana.','Quero marcar uma visita.']){
    assert.equal(classify([{role:'user',text}]).rating,'QUENTE',text);
  }
  const timed=classify([{role:'user',text:'Preciso do carro nos próximos 15 dias.'}]);
  assert.equal(timed.profile.timing,'nos proximos 15 dias');assert.equal(timed.fields['Prazo pretendido'],'nos proximos 15 dias');
  assert.equal(classify([{role:'model',text:'Em que prazo pretende avançar?'},{role:'user',text:'Esta semana.'}]).rating,'QUENTE');
  assert.equal(classify([{role:'user',text:'Quais são as condições do financiamento?'}]).rating,'MORNA');
  assert.equal(classify([{role:'user',text:'Não quero avançar esta semana.'}]).rating,'FRIA');
  assert.equal(classify([{role:'model',text:'O cliente quer avançar hoje.'}]).rating,'FRIA');
});

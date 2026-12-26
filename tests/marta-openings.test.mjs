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
    assert.match(first.reply,/Olá! Sou a Marta, assistente virtual com IA da Luzion, em Braga/);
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
    assert.match(first.reply,/Marta.*[\s\S]*SQ3.*sob consulta.*SQ4.*sob consulta/);
    assert.ok((first.reply.match(/\?/g)||[]).length<=1);
    const identity=await assistant.answer({}, {message:'És um bot?'},channel);
    assert.match(identity.reply,/assistente virtual/i);
    const second=await assistant.answer({}, {message:'Qual é o preço dos carros?',history:[{role:'user',text:'Olá'},{role:'model',text:'Olá, como posso ajudar?'}]},channel);
    assert.doesNotMatch(second.reply,/Sou a Marta/);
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
    assert.match(prompt,/site mostra a identificação como assistente virtual/);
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

test('localidades livres exigem contexto geográfico e não corrompem a intenção financeira',async()=>{
  const {recordProfile,profileLocality}=await import('../cms/marta-profile.mjs');
  for(const zone of ['Ponte da Barca','Freixo de Espada à Cinta','São Brás de Alportel','Vila Nova de Cerveira']){
    assert.equal(profileLocality(zone,'Em que concelho reside?'),zone);
    assert.equal(profileLocality('Moro em '+zone),zone);
  }
  assert.equal(profileLocality('Preciso de financiamento.'),undefined);
  assert.equal(profileLocality('Estou em dúvida.'),undefined);
  assert.equal(profileLocality('Tenho recibos de vencimento.'),undefined);
  const p={zone:'Ponte da Barca',model:'SQ4',role:'Próprio',speakerAge:40,speakerLicence:'am',consent:true};
  recordProfile(p,'Quero uma simulação.');assert.equal(p.payment,'finance');assert.equal(p.zone,'Ponte da Barca');assert.equal(p.licence,'am');assert.equal(p.model,'SQ4');assert.equal(p.consent,true);
  recordProfile(p,'Quais as condições do financiamento?');assert.equal(p.payment,'finance');
  recordProfile(p,'Ainda não sei se quero financiamento.');assert.equal(p.payment,'unsure');
});

test('memória web partilha a leitura de zona e pagamento sem transformar perguntas em decisões',async()=>{
  const {webMemory}=await import('../cms/marta-triage.mjs');
  const saved={zone:'Ponte da Barca',name:'Joana',contact:'joana@example.invalid',consent:true,payment:'Pronto pagamento'};
  const unchanged=webMemory([{role:'user',text:'Como funciona o financiamento?'}],saved);
  assert.deepEqual(unchanged,saved);
  const updated=webMemory([{role:'model',text:'Em que concelho reside?'},{role:'user',text:'São Brás de Alportel'},{role:'user',text:'Quero pedir uma simulação.'}],saved);
  assert.equal(updated.zone,'São Brás de Alportel');assert.equal(updated.payment,'Financiamento');assert.equal(updated.contact,saved.contact);assert.equal(updated.consent,true);
});

test('documentos distinguem declaração, dúvida, alternativa e disponibilidade recuperada',async()=>{
  const {documentState}=await import('../cms/marta-triage.mjs');
  for(const [text,prior,expected] of [
    ['Tenho os três recibos de vencimento e contrato de trabalho.','','ready'],
    ['Tenho comprovativo de pensão.','','ready'],
    ['Não tenho recibos, mas tenho comprovativo de pensão.','','ready'],
    ['Tenho recibos de vencimento, mas não tenho vínculo laboral.','','explain'],
    ['Tenho recibos verdes.','','invalid'],['Tenho recibos de renda.','','invalid'],
    ['Que documentos são precisos?','','explain'],['Se eu não tenho recibos, posso financiar?','','explain'],
    ['Não tenho.','Consegue reunir esses comprovativos?','blocked'],
    ['Consigo reunir.','Consegue reunir os recibos de vencimento e o vínculo laboral?','ready'],
    ['Sim.','Quer conhecer os documentos?','explain'],
    ['Não quero reservar.','',''],['Quero marcar uma visita.','Não tenho recibos.','']
  ])assert.equal(documentState(text,prior),expected,text);
});

test('a triagem recupera de etapas antigas quando o cliente pede uma ação concreta',async()=>{
  const {classify}=await import('../cms/marta-triage.mjs');
  for(const [text,expected] of [['Quero pedir uma simulação.','preparar simulação'],['Quero marcar uma visita.','combinar visita'],['Quero reservar o SQ4.','avançar com a reserva ou compra']]){
    const result=classify([{role:'user',text}],false,{step:'sem avanço',model:'SQ4',zone:'Freixo de Espada à Cinta'});
    assert.equal(result.rating,'QUENTE');assert.equal(result.profile.step,expected);assert.equal(result.profile.zone,'Freixo de Espada à Cinta');
  }
  const recovered=classify([{role:'user',text:'Já tenho os recibos de vencimento e vínculo laboral.'}],false,{step:'sem viabilidade de crédito por falta de comprovativos'});
  assert.equal(recovered.rating,'QUENTE');assert.equal(recovered.profile.step,'validar comprovativos declarados');
  assert.equal(classify([{role:'user',text:'Obrigado.'}],false,{step:'combinar visita',model:'SQ4'}).profile.step,'combinar visita');
});

for(const channel of ['web','whatsapp'])test(`${channel}: o primeiro pedido sobre AM recebe resposta imediata e apresentação natural`,async()=>{
  const assistant=createSupportAssistant({apiKey:'test',now:()=>new Date('2026-12-21T12:00Z'),loadSite:async()=>site,
    fetchImpl:async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({reply:'Olá! Pode escrever aqui o que pretende saber?',paths:[]})}]}}]})});
  const r=await assistant.answer({}, {message:'Preciso da carta AM. Como funciona a oferta.'},channel);
  assert.match(r.reply,/Sou a Marta, assistente virtual com IA da Luzion/);assert.match(r.reply,/400 €.*impostos incluídos.*diretamente à escola/);
  assert.match(r.reply,/zona.*escola/);assert.equal((r.reply.match(/\?/g)||[]).length,1);
  assert.doesNotMatch(r.reply,/Pode escrever|Como posso ajudar|NIF|envie.*document|telefone|email/i);
  assert.ok(r.reply.split('\n').length<=4);assert.equal(r.handoff,undefined);
});

test('saudação natural mantém a identificação no aviso do WhatsApp e na interface do site',async()=>{
  const first=await assistantFor('Olá!').answer({}, {message:'Olá'},'whatsapp');
  assert.match(first.reply,/^Olá! Sou a Marta, assistente virtual com IA da Luzion, em Braga\./);
  assert.match(first.reply,/assistente virtual com IA/);
  const sent=[];
  await sendConversationReply({answer:first,question:'Olá',previousReply:'',phone:'test',publicOrigin:'https://www.luzion.pt',reply:first.reply,discloseAI:true,sendPayload:async(_,payload)=>{sent.push(payload);return 'test-id';}});
  assert.match(sent[0].text.body,/^Olá! Sou a Marta, assistente virtual com IA da Luzion, em Braga\./);
  const {readFile}=await import('node:fs/promises');
  const ui=await readFile(new URL('../scripts/render-support-chat.mjs',import.meta.url),'utf8');
  assert.match(ui,/Está a conversar com uma assistente virtual com IA/);
});

for(const channel of ['web','whatsapp'])test(`${channel}: brincadeira sobre a cozinha esclarece o carregamento sem fechar a conversa`,async()=>{
  const assistant=assistantFor('Entendido. Que outras dúvidas tem?');
  const r=await assistant.answer({}, {message:'Não me cabe na cozinha.',history:[{role:'user',text:'Como carrego o SQ4?'},{role:'model',text:'O SQ4 pode carregar numa tomada doméstica adequada.'}]},channel);
  assert.match(r.reply,/cozinha fica para os cozinhados/);assert.match(r.reply,/garagem comum.*trabalho.*posto público.*compatibilidade/);
  assert.match(r.reply,/Tem acesso a algum destes locais\?/);assert.equal((r.reply.match(/\?/g)||[]).length,1);
  assert.doesNotMatch(r.reply,/Entendido|outras dúvidas|Como posso ajudar/i);assert.equal(r.handoff,undefined);assert.deepEqual(r.links,[]);
});

test('o reconhecimento da brincadeira não substitui dúvidas sobre medidas nem reclamações',async()=>{
  const {chargingObjectionReply}=await import('../cms/marta-dialogue.mjs');
  for(const text of ['Não cabe na garagem.','Qual a largura? Não me cabe na cozinha.','A tomada da cozinha deitou fumo.','O carro tem uma avaria e não cabe na cozinha.'])assert.equal(chargingObjectionReply(text,'Carregamento do SQ4','sq4'),null);
  assert.equal(chargingObjectionReply('Não me cabe na cozinha.','Como carregar?','scooter'),null);
  const known=chargingObjectionReply('Não me cabe na cozinha.','Pode carregar em casa.','sq4','Tenho uma garagem.');
  assert.match(known.reply,/Tem uma tomada acessível na garagem\?/);assert.doesNotMatch(known.reply,/Onde pensa carregar/);
});

for(const channel of ['web','whatsapp'])test(`${channel}: apartamento e escadas levam a alternativas reais de carregamento`,async()=>{
  const assistant=assistantFor('Subir escadas não é viável. Que outras dúvidas tem?');
  for(const message of ['Não consigo subir as escadas para o 3.º andar.','Não posso levar o carro para dentro de casa.','Vivo num apartamento e não tenho garagem nem tomada à porta.']){
    const r=await assistant.answer({}, {message,history:[{role:'user',text:'Como carrego o SQ4?'},{role:'model',text:'É preciso um local com tomada adequada.'}]},channel);
    assert.match(r.reply,/garagem comum.*trabalho.*posto público.*compatibilidade/);
    assert.match(r.reply,/autorização.*tomada adequada/);assert.equal((r.reply.match(/\?/g)||[]).length,1);
    assert.doesNotMatch(r.reply,/Entendido|não é viável|não pode subir|bateria removível|adaptador|outras dúvidas/i);
    assert.equal(r.handoff,undefined);assert.deepEqual(r.links,[]);
  }
});

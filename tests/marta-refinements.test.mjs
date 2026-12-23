import test from 'node:test';
import assert from 'node:assert/strict';
import {createSupportAssistant,redact,upsertWebLead} from '../cms/support-chat.mjs';
import {modelConversation,modelContext} from '../cms/support-chat-privacy.mjs';
import {whatsappAIDisclosure,classifyCommercialConsent} from '../cms/whatsapp.mjs';
import {createRenderer} from '../scripts/render-site.mjs';

const site={business:{address:'Braga',phone:'+351 924 698 832',hours:'08h–19h'},categories:[{id:'urban',name:'Mobilidade Urbana'}],publishedProducts:[
 {status:'published',categoryId:'urban',slug:'luzion-tres-rodas',name:'Luzion SQ3',model:'SQ3',price:{mode:'from',amount:8123,vatIncluded:true},specs:{}},
 {status:'published',categoryId:'urban',slug:'xiangyuan-sx-sq4',name:'Luzion SQ4',model:'SQ4',price:{mode:'from',amount:9234,vatIncluded:true},specs:{}}
]};
const offline=async()=>{throw Error('offline')};
const modelAnswer=reply=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({reply,paths:[]})}]}}]});
const setup=options=>createSupportAssistant({loadSite:async()=>site,now:()=>new Date('2026-12-21T12:00Z'),fetchImpl:offline,...options});
const sentences=s=>s.split(/[.!?]+/u).filter(x=>x.trim()).length;

for(const channel of ['web','whatsapp']){
 test(channel+': AM stays short and progressive while keeping the parent separate from the driver',async()=>{
  const assistant=setup({apiKey:'test',fetchImpl:async()=>Response.json(modelAnswer('Envie já o NIF e email. Os exames médicos são excluídos.'))});
  const first=await assistant.answer({}, {message:'Sou a mãe, tenho 43 anos e tenho carta B. O meu filho tem 16 anos e ainda não tem carta AM. Como funciona a oferta?',context:{name:'Joana Oliveira'}},channel);
  assert.ok(sentences(first.reply)<=4,first.reply);assert.equal((first.reply.match(/\?/g)||[]).length,1);
  assert.match(first.reply,/400 €.*impostos incluídos.*diretamente à escola/);assert.match(first.reply,/zona.*escola/);assert.match(first.reply,/condutor.*elegibilidade/);
  assert.doesNotMatch(first.reply,/exames médicos|documentos|tentativas|email|telefone|consent|autoriz/i);
  assert.equal(first.context.speakerAge,43);assert.equal(first.context.driverAge,16);assert.equal(first.context.speakerLicence,'other');assert.equal(first.context.driverLicence,'none');
  const second=await assistant.answer({}, {message:'O que inclui? Há custos extra?',context:first.context,history:[{role:'user',text:'Como funciona a oferta da carta AM?'},{role:'model',text:first.reply}]},channel);
  assert.match(second.reply,/inscrição.*formação obrigatória.*primeira apresentação.*emissão inicial/s);assert.match(second.reply,/Exames médicos, documentos, deslocações, aulas facultativas e segundas tentativas/s);
  assert.equal(second.context.driverAge,16);assert.equal(second.context.speakerAge,43);assert.doesNotMatch(second.reply,/Sou a Marta/i);
  const last=await assistant.answer({}, {message:'Sou de Braga. A escola de condução é a Escola do Centro. Quero avançar com a reserva.',context:second.context},channel);
  assert.equal(last.context.speakerLicence,'other');assert.equal(last.context.driverLicence,'none');assert.equal(last.context.driverAge,16);
  if(channel==='whatsapp'){assert.match(last.reply,/neste mesmo número/);assert.doesNotMatch(last.reply,/indique.*(?:telefone|email)|qual.*(?:telefone|email)/i);}else assert.match(last.reply,/formulário seguro/);
 });
 test(channel+': complaints override humour, sales and photo suggestions',async()=>{
  const assistant=setup({apiKey:'test',fetchImpl:async()=>Response.json(modelAnswer('Ahah! Vamos trocar por um SQ4 novo. Quer comprar?'))});
  const r=await assistant.answer({}, {message:'O meu SQ4 tem uma avaria e quero apresentar uma reclamação.'},channel);
  assert.match(r.reply,/Lamento o transtorno/);assert.match(r.reply,/assistência/);assert.doesNotMatch(r.reply,/ahah|comprar|trocar|financi|fotograf|preto|branco/i);assert.ok((r.reply.match(/\?/g)||[]).length<=1);
 });
 test(channel+': Saturday requires confirmation by Braga even when a model promises a slot',async()=>{
  const assistant=setup({apiKey:'test',fetchImpl:async()=>Response.json(modelAnswer('Sim, sábado às 10h está confirmado, por marcação.'))});
  const r=await assistant.answer({}, {message:'Só posso fazer test drive ao sábado.'},channel);
  assert.match(r.reply,/por marcação/);assert.match(r.reply,/equipa de Braga.*confirmar/);assert.doesNotMatch(r.reply,/10h|está confirmado/);
 });
 test(channel+': comparisons start with current published prices and VAT',async()=>{
  const r=await setup().answer({}, {message:'Qual é o preço e a diferença entre SQ3 e SQ4?'},channel);
  const before=r.reply.split('?')[0];assert.match(before,/8123|8[. ]123/);assert.match(before,/9234|9[. ]234/);assert.match(before,/IVA incluído/);assert.ok(before.indexOf('IVA')<before.indexOf('ágil'));assert.doesNotMatch(before,/7[.]995/);
 });
}

test('WhatsApp photos suggest two quick colours and keep the selected model',async()=>{
 const a=setup();const r=await a.answer({}, {message:'Pode mostrar fotos do SQ4?'},'whatsapp');
 assert.match(r.reply,/preto ou branco/);assert.equal((r.reply.match(/\?/g)||[]).length,1);assert.equal(r.awaitingColour,true);assert.equal(r.media,undefined);
 const next=await a.answer({}, {message:'Preto',history:[{role:'user',text:'Pode mostrar fotos do SQ4?'},{role:'model',text:r.reply}]},'whatsapp');
 assert.equal(next.media?.length,1);assert.equal(next.media[0].id,'sx-sq4');
});

test('PII redaction retains roles and intent while removing names, full addresses, plates and private notes',()=>{
 const text='Chamo-me Joana Oliveira. A minha filha Leonor Silva tem 16 anos. O meu marido Pedro Costa tem carta B. Moro na Rua das Flores, n.º 12, 3.º Dto, 4700-123 Braga. Email joana@example.com, telefone +351 912 345 678 e matrícula AB-12-CD. Preciso de fotos do SQ4.\nTemperatura: QUENTE\nleadId: lead-secret';
 const clean=redact(text);
 assert.doesNotMatch(clean,/Joana|Oliveira|Leonor|Silva|Pedro|Costa|Flores|número 12|4700-123|example.com|912|AB-12-CD|QUENTE|lead-secret|leadId/i);
 assert.match(clean,/filha.*16 anos/);assert.match(clean,/marido.*carta B/);assert.match(clean,/fotos do SQ4/);
});

for(const gateway of [false,true])test((gateway?'gateway + direct fallback':'direct model + retry')+': every request is minimised and operational lead data survives',async()=>{
 const calls=[];
 const assistant=setup({apiKey:'test',...(gateway?{getGatewayToken:()=> 'test-gateway'}:{}),fetchImpl:async(url,options)=>{
  const body=JSON.parse(options.body);calls.push({url,body});if(calls.length===1)return Response.json({error:{status:'UNAVAILABLE'}},{status:503});return Response.json(modelAnswer('Pode comparar as opções com calma.'));
 }});
 const context={name:'Joana Oliveira',contact:'joana@example.com',school:'Escola do Centro',zone:'Rua Secreta, 12',leadId:'private-lead-42',qualification_summary:'Temperatura: QUENTE',driverName:'Leonor Silva',driverAge:16,speakerRole:'Mãe'};
 const result=await assistant.answer({}, {message:'O meu marido Pedro Costa tem carta B. Moro na Rua das Flores, n.º 12, 4700-123 Braga; a matrícula é AB-12-CD. Quero saber da autonomia do SQ4.',history:[{role:'user',text:'Chamo-me Joana Oliveira. A minha filha Leonor Silva tem 16 anos.'},{role:'model',text:'Olá, Joana! Sou a Marta da Luzion, em Braga.'}],context});
 assert.equal(calls.length,2);
 for(const c of calls){const wire=JSON.stringify(c.body);assert.doesNotMatch(wire,/Joana|Oliveira|Leonor|Silva|Pedro|Costa|Rua Secreta|Rua das Flores|AB-12-CD|private-lead-42|leadId|qualification_summary|Temperatura|QUENTE|joana@example\.com|Escola do Centro/i);assert.match(wire,/16 anos/);}
 assert.equal(result.context.name,'Joana Oliveira');assert.equal(result.context.contact,'joana@example.com');assert.equal(result.context.school,'Escola do Centro');assert.equal(result.context.driverAge,16);
});

test('names repeated in bare follow-ups are removed using the whole operational context',()=>{
 const turns=[{role:'user',parts:[{text:'Chamo-me Joana Oliveira.'}]},{role:'model',parts:[{text:'Olá, Joana!'}]},{role:'user',parts:[{text:'Joana quer fotos; Leonor é a condutora.'}]}];
 const clean=JSON.stringify(modelConversation(turns,{name:'Joana Oliveira',driverName:'Leonor'}));assert.doesNotMatch(clean,/Joana|Oliveira|Leonor/);
 const c=modelContext({name:'Joana',school:'Escola Joana',zone:'Rua Joana 4',contact:'x@example.com',driverAge:16,driverLicence:'none',speakerRole:'Mãe',leadId:'x',classification:'QUENTE'});
 assert.deepEqual(c,{driverAge:16,speakerRole:'Mãe',driverLicence:'none',hasZone:true,hasSchool:true});
});

test('model CRM leakage is blocked and the AI disclosure remains concise',async()=>{
 const r=await setup({apiKey:'test',fetchImpl:async()=>Response.json(modelAnswer('leadId: secret-123; Temperatura: QUENTE'))}).answer({}, {message:'Quero saber mais sobre a autonomia.'});
 assert.doesNotMatch(r.reply,/leadId|secret-123|Temperatura|QUENTE/);
 const reply=whatsappAIDisclosure('Olá! Sou a Marta da Luzion, em Braga.\nCobrimos até 400 €.\nDe que zona é?',true);
 assert.match(reply,/assistente virtual com IA/);assert.ok(reply.split('\n').length<=4);assert.equal(whatsappAIDisclosure(reply,true),reply);
});

test('Apoio links remain accessible with the transport dropdown and web widgets disclose AI',async()=>{
 const pages=await createRenderer().getPages();for(const [route,html] of pages){
  const header=html.match(/<header class="site-header"[\s\S]*?<\/header>/)?.[0];if(!header)continue;
  if(route==='/empresas/transporte-interno/'){
    assert.match(header,/<summary>Apoio<\/summary>/);assert.match(header,/<a href="\/assistencia\/">Apoio ao cliente<\/a>/);
  } else {assert.match(header,/<a href="\/assistencia\/"[^>]*>Apoio<\/a>/);assert.doesNotMatch(header,/<summary[^>]*>Apoio/);}
  if(html.includes('data-support-chat=')){assert.match(html,/Assistente virtual com IA/);assert.match(html,/href="\/privacidade\/"/);}
 }
 assert.match(pages.get('/privacidade/'),/url=\/politica-privacidade\//);
});

test('an email in an ordinary question preserves the lead without forcing consent or a form',async()=>{
 const a=setup({apiKey:'test',fetchImpl:async()=>Response.json(modelAnswer('De segunda a sexta-feira, das 08h às 19h.'))});
 const r=await a.answer({}, {message:'Quando abrem? O meu email é joana@example.com.'});
 assert.match(r.reply,/08h.*19h/);assert.doesNotMatch(r.reply,/ficha|consent|autoriza|falta apenas|formulário/);assert.equal(r.handoff,undefined);assert.equal(r.context.contact,'joana@example.com');
});

test('lower-case explicit names are redacted without removing the commercial request',()=>{
 const r=redact('chamo-me joana oliveira e quero fotos do SQ4. A minha filha chama-se leonor silva e tem 16 anos.');
 assert.doesNotMatch(r,/joana|oliveira|leonor|silva/i);assert.match(r,/quero fotos do SQ4/);assert.match(r,/16 anos/);
});

test('a parent licence is not enough to advance AM contact capture for an unknown or under-age driver',async()=>{
 for(const driverAge of [15,16]){
  const r=await setup().answer({}, {message:'Quero avançar com a reserva.',context:{speakerRole:'Pai',speakerAge:42,speakerLicence:'other',driverAge,amOffer:true,zone:'Braga',school:'Escola do Centro'}});
  assert.match(r.reply,/elegibilidade do condutor/);assert.doesNotMatch(r.reply,/autoriza|contacte neste|formulário seguro/);assert.equal(r.context.driverLicence,undefined);
 }
});

test('asking about AM or consent never becomes a licence or a contact authorisation',async()=>{
 const a=setup({apiKey:'test',fetchImpl:async()=>Response.json(modelAnswer('Pode esclarecer as dúvidas antes de decidir.'))});const first=await a.answer({}, {message:'Como funciona a oferta da carta AM?'});
 assert.notEqual(first.context.licence,'Carta AM');assert.equal(first.context.driverLicence,undefined);
 const q=await a.answer({}, {message:'O que significa consentimento? Tenho de dizer autorizo?',context:{name:'Joana'}});
 assert.notEqual(q.context?.consent,true);assert.equal(classifyCommercialConsent('O que quer dizer autorizo?'),'topic');assert.equal(classifyCommercialConsent('Não autorizo, qual é o preço?'),'no');
});

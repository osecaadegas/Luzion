import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import { remainingReplyDelay } from '../assets/site/support-chat.mjs';
import { supportEnquiryPath, supportLinkHref } from '../assets/site/support-chat-links.mjs';
import { createSupportAssistant, isGeminiReply, supportChatHandler, upsertWebLead } from '../cms/support-chat.mjs';
import { createOfficialLookup } from '../cms/support-chat-sources.mjs';
import { webMemory } from '../cms/marta-triage.mjs';
import { createRenderer } from '../scripts/render-site.mjs';

const origin = 'https://luzion.pt';
const martaOpening = 'Olá! Sou a Marta, assistente virtual com IA da Luzion, em Braga.\n';
const send = (res, code, body, type, headers) => res.writeHead(code, { ...headers, 'Content-Type': type }).end(body);
const site = {
  business: { address: 'Braga', hours: 'Segunda a sexta-feira, das 08h às 19h', phone: '+351 924 698 832', email: 'contacto@example.com' },
  categories: [{ id: 'urban', name: 'Mobilidade Urbana' }],
  publishedProducts: [
    { status: 'published', categoryId: 'urban', slug: 'xiangyuan-sx-sq4', model: 'SQ4', name: 'Luzion SQ4',
      price: { mode: 'from', amount: 7995, vatIncluded: true }, specs: { range: 'Até 100 km na versão anunciada' }, specLabels: { range: 'Autonomia' },
      margin: 999, privateNote: 'CONFIDENCIAL', images: [{ src: '/original-fornecedor.jpg' }] },
    { status: 'draft', slug: 'oculto', name: 'Rascunho privado' }
  ]
};

const offline = async () => { throw new Error('Provider unavailable'); };

function makeHandler(options) {
  return supportChatHandler({ origins: new Set([origin]), send, allow: () => true,
    loadSite: async () => site, apiKey: 'secret-for-test', verifyOfficial: async () => 'https://official.example.test/', ...options });
}

async function request(handler, { method = 'GET', headers = {}, body } = {}) {
  const raw = body ? Buffer.from(JSON.stringify(body)) : null;
  const req = Object.assign(Readable.from(raw ? [raw] : []), { method, headers });
  let response;
  await handler(req, { writeHead(status, headers) {
    return { end: text => { response = new Response(status === 204 ? null : text, { status, headers }); } };
  } });
  return response;
}

const post = (handler, body, headers = {}) => request(handler, {
  method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers }, body
});

test('public pages mount Marta with the matching static or CMS API', async () => {
  const cms = createRenderer({ dynamic: true }).routes();
  const stat = createRenderer().routes();
  const cmsHomepage = await cms.get('/')();
  assert.match(cmsHomepage, /data-support-chat="\/api\/support-chat"/);
  assert.match(cmsHomepage, /id="support-chat-title">Marta<\/h2>/);
  const homepage = await stat.get('/')();
  assert.match(homepage, /data-support-chat="https:\/\/microcarroluzion\.vercel\.app\/api\/support-chat"/);
  assert.match(homepage, /<img class="support-chat__avatar" src="\/assets\/site\/support-assistant\.jpg"/);
  assert.match(homepage, /id="support-chat-title">Marta<\/h2>/);
  assert.match(homepage, /data-chat-body role="region" aria-label="Histórico da conversa" tabindex="0"/);
  assert.doesNotMatch(homepage, /data-chat-topic|Perguntas sugeridas|support-chat__contact|Assistente virtual Luzion/);
  assert.match(await cms.get('/produtos/')(), /data-support-chat="\/api\/support-chat"/);
  assert.doesNotMatch(await cms.get('/404.html')(), /data-support-chat|support-chat\.mjs/);
  assert.match(await stat.get('/politica-privacidade/')(), /pergunta e parte da conversa podem ser enviadas à API Gemini da Google, diretamente ou através do Vercel AI Gateway/);
});

test('reply pacing scales with visible characters and reuses time already spent waiting', () => {
  assert.equal(remainingReplyDelay('  🚗  ', 0), 712);
  assert.equal(remainingReplyDelay('a'.repeat(100), 0), 1_900);
  assert.equal(remainingReplyDelay('a'.repeat(250), 0), 3_700);
  assert.equal(remainingReplyDelay('a'.repeat(1_400), 0), 5_000);
  assert.equal(remainingReplyDelay('a'.repeat(100), 1_200), 700);
  assert.equal(remainingReplyDelay('a'.repeat(100), 2_500), 0);
});

test('WhatsApp uses Marta’s public answers and routes buying intent to the same conversation', async () => {
  const assistant = createSupportAssistant({ apiKey: 'secret-for-test', loadSite: async () => site,
    verifyOfficial: async () => true, fetchImpl: offline });
  const reply = (message, extra) => assistant.answer({ headers: {} }, { message, ...extra }, 'whatsapp');

  assert.equal((await reply('Como se chama?')).reply, 'Olá! Sou a Marta, assistente virtual com IA da Luzion, em Braga.');
  assert.match((await reply('Are you human?')).reply, /I’m Marta, Luzion’s AI virtual assistant/);
  const price = await reply('Quanto custa o SX-SQ4?');
  assert.match(price.reply, /7995,00\s€ com IVA incluído/);
  assert.equal(price.handoff, undefined);
  const enquiry = await reply('Gostava de marcar um test drive.', { context: price.context });
  assert.deepEqual(enquiry.handoff, { type: 'test-drive', product: 'xiangyuan-sx-sq4' });
  assert.match(enquiry.reply, /Pode continuar por aqui/);
  assert.deepEqual(enquiry.links, []);
  assert.equal((await reply('Quero comprar o SX-SQ4.')).handoff.type, 'proposta');
  assert.equal((await reply('Humano')).handoff.type, 'informacao');

  const trip = 'Faço 300 km por dia em autoestrada. Que carro recomenda?';
  const first = await reply(trip);
  const followUp = { history: [{ role: 'user', text: trip }, { role: 'model', text: first.reply }], context: first.context };
  const wa = await reply('E a scooter?', followUp);
  const web = await (await post(makeHandler({ verifyOfficial: async () => true, fetchImpl: offline }),
    { message: 'E a scooter?', ...followUp })).json();
  assert.deepEqual(web, wa);
  assert.match(wa.reply, /não tem um veículo adequado para 300 km/);
  assert.deepEqual(wa.links, []);
});

test('web human-contact requests always return the official Luzion contact', async () => {
  const assistant = createSupportAssistant({ apiKey: 'secret-for-test', loadSite: async () => site, fetchImpl: offline });
  const result = await assistant.answer({}, { message: 'Estou impaciente, dê-me o número de uma pessoa da equipa.' }, 'web');
  assert.match(result.reply, /924 698 832|932 559 621/);
  assert.match(result.reply, /contactos/);
  assert.equal(result.handoff, undefined);
  assert.equal(result.salesContact, undefined);
});

test('web colour requests outside the catalogue are treated as customisation', async () => {
  const assistant = createSupportAssistant({ apiKey: 'secret-for-test', loadSite: async () => site, fetchImpl: offline });
  const result = await assistant.answer({}, { message: 'Quero o SQ4 em verde água.' }, 'web');
  assert.match(result.reply, /personalização sob consulta/);
  assert.match(result.reply, /Rosa Morandi/);
});

test('web reservation memory keeps earlier name and qualification fields', () => {
  const memory = webMemory([
    { role: 'user', text: 'Quero saber mais sobre o SQ4.' },
    { role: 'model', text: 'Claro. Como se chama?' },
    { role: 'user', text: 'Joana Oliveira' },
    { role: 'model', text: 'Em que zona está?' },
    { role: 'user', text: 'Ainda estou a comparar.' },
    { role: 'model', text: 'Quando decidir, diga-me.' },
    { role: 'user', text: 'Sou de Braga, prefiro pronto pagamento e já tenho carta AM. Quero reservar.' }
  ]);
  assert.equal(memory.name, 'Joana Oliveira');
  assert.equal(memory.zone, 'Braga');
  assert.equal(memory.payment, 'Pronto pagamento');
  assert.equal(memory.licence, 'Carta AM');
});

test('web memory captures consent/contact and custom colour without losing qualification', () => {
  const memory = webMemory([
    { role: 'user', text: 'Chamo-me Joana Oliveira.' },
    { role: 'model', text: 'Qual é a sua zona?' },
    { role: 'user', text: 'Sou de Braga, prefiro pronto pagamento e já tenho carta AM.' },
    { role: 'model', text: 'Que cor pretende?' },
    { role: 'user', text: 'Verde água. Sim, autorizo o contacto. O telefone é 912345678.' }
  ]);
  assert.equal(memory.name, 'Joana Oliveira');
  assert.equal(memory.zone, 'Braga');
  assert.equal(memory.payment, 'Pronto pagamento');
  assert.equal(memory.licence, 'Carta AM');
  assert.equal(memory.customColor, 'Verde água');
  assert.equal(memory.contact, '912345678');
  assert.equal(memory.consent, true);
});

test('web CRM lead upsert updates the same contact and survives CRM failure', async () => {
  const rows = [];
  const service = { from(table) {
    assert.equal(table, 'cms_enquiries');
    return {
      select() { return this; }, limit() { return this; }, ilike(_key, value) { this.value = value; return this; }, eq(_key, value) { this.value = value; return this; },
      async maybeSingle() { const row = rows.find(item => item.email === this.value || item.phone === this.value); return { data: row ? { id: row.id } : null, error: null }; },
      insert(value) { rows.push({ ...value, id: `lead-${rows.length + 1}` }); return { select() { return this; }, async maybeSingle() { return { data: rows.at(-1), error: null }; } }; },
      update(value) { this.value = value; return { async eq() { const row = rows.find(item => item.email === value.email || item.phone === value.phone); Object.assign(row, value); return { error: null }; } }; }
    };
  } };
  const first = await upsertWebLead(service, { name: 'Joana Oliveira', contact: '912 345 678', payment: 'Pronto pagamento', sessionKey: 'abc' });
  const second = await upsertWebLead(service, { name: 'Joana Oliveira', contact: '912345678', payment: 'Financiamento', sessionKey: 'abc' });
  assert.equal(first.crmSynced, true);
  assert.equal(second.deduplicated, true);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].details.paymentMethod, 'Financiamento');
  assert.equal(rows[0].details.marketingConsent,false);
  assert.equal((await upsertWebLead(null, { name: 'Joana', contact: '912345678' })).crmSynced, false);
  assert.equal((await upsertWebLead(service,{contact:'Não indicado'})).skipped,true);
  assert.equal(rows.length,1);
});

test('web: primeiro contacto sem nome fica ligado à sessão e qualificado no mesmo turno',async()=>{
  let lead=null,session=null;
  const service={from(table){
    let update,insert;
    const builder={select(){return this;},limit(){return this;},ilike(){return this;},eq(){return this;},gt(){return this;},is(){return this;},
      update(value){update=value;return this;},insert(value){insert=value;return this;},
      async maybeSingle(){
        if(insert){lead={id:'saved-lead',...insert};return {data:lead};}
        return {data:table==='cms_enquiries'?lead:session};
      },then(resolve,reject){return Promise.resolve().then(()=>{
        if(update)Object.assign(table==='cms_enquiries'?lead:session,update);
        return {data:null,error:null};
      }).then(resolve,reject);}};
    return builder;
  },async rpc(name,args){
    if(name==='luzion_marta_active_styles')return {data:[]};
    assert.equal(name,'luzion_save_web_chat_turn');
    session={revision:1,history:args.p_history,crm_enquiry_id:null};return {data:true};
  }};
  const response=await post(makeHandler({service,fetchImpl:offline}),{
    sessionId:'00000000-0000-4000-8000-000000000001',message:'Sou de Braga, prefiro pronto pagamento e já tenho carta AM.',
    context:{contact:'912345678'}
  });
  assert.equal(response.status,200);assert.equal(session.crm_enquiry_id,lead.id);
  assert.equal(lead.name,'Contacto do chat web');assert.equal(lead.location_zone,'Braga');
  assert.equal(lead.payment_preference,'cash');assert.match(lead.qualification_summary,/Braga/);
  assert.equal(lead.details.marketingConsent,false);
});

test('qualificação do CRM repete uma falha transitória e mantém os dados comerciais',async()=>{
  const {classify,saveSummary}=await import('../cms/marta-triage.mjs');
  let attempts=0,saved;
  const service={from:()=>({update:fields=>({eq:async()=>{
    attempts++;if(attempts===1)return {error:{code:'503'}};saved=fields;return {};
  }})})};
  assert.equal(await saveSummary(service,'contact',classify(['Sou de Braga e quero o SQ4. Prefiro financiamento.'])),true);
  assert.equal(attempts,2);assert.equal(saved.location_zone,'Braga');assert.equal(saved.payment_preference,'finance');
});

test('the chat sends public catalogue facts and scrubbed recent turns to Gemini', async () => {
  let upstream;
  const handler = makeHandler({ fetchImpl: async (target, options) => {
    upstream = { target, key: options.headers['x-goog-api-key'], request: JSON.parse(options.body) };
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [
      { thought: true, text: 'Not part of the reply' },
      { text: JSON.stringify({ reply: 'O preço anunciado é desde 7.995 €.', paths: ['/produtos/xiangyuan-sx-sq4/', '/admin/', 'https://example.com/', '/produtos/oculto/'] }) }
    ] } }] });
  } });
  const response = await post(handler, {
    message: 'Que preço tem? Escreva para teste@example.com ou ligue +351 912 345 678.',
    history: [{ role: 'user', text: 'Quero saber mais sobre o SX-SQ4.' }, { role: 'model', text: 'É um microcarro elétrico.' }]
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), origin);
  assert.deepEqual(await response.json(), {
    reply: 'O preço anunciado é desde 7.995 €.', links: [{ path: '/produtos/xiangyuan-sx-sq4/', label: 'Luzion SQ4' }],context:{contact:'teste@example.com',language:'pt',product:'xiangyuan-sx-sq4',martaIntroduced:true}
  });
  assert.match(upstream.target, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.1-flash-lite:generateContent$/);
  assert.equal(upstream.key, 'secret-for-test');
  const [system, catalogue] = upstream.request.systemInstruction.parts;
  assert.match(system.text, /O teu nome é Marta/);
  assert.match(system.text, /Responde na primeira pessoa, com uma apresentação breve/);
  assert.match(system.text, /site mostra a identificação como assistente virtual/);
  assert.match(system.text, /português de Portugal/);
  assert.match(system.text, /reconhece com empatia o impacto concreto da situação/);
  assert.match(system.text, /Só recomenda um veículo quando o catálogo confirmar/);
  assert.match(system.text, /Se nenhum veículo servir, diz claramente que a Luzion não tem uma opção adequada e deixa paths vazio/);
  assert.match(system.text, /usa apenas factos confirmados em officialFacts/);
  assert.match(system.text, /Nunca assumas que uma pessoa pode conduzir depois de ter ficado sem carta/);
  assert.match(system.text, /Não solicites NIF, documentos, dados bancários/);
  const facts = JSON.parse(catalogue.text);
  assert.equal(facts.products[0].announcedPrice, 'Desde 7.995 €');
  assert.equal(facts.products[0].vatIncluded, true);
  assert.match(facts.products[0].customerPrice, /^Desde 7995,00\s*€$/);
  assert.doesNotMatch(catalogue.text, /Até 80 ou 130 km/);
  assert.match(catalogue.text, /Até 100 km/);
  assert.doesNotMatch(catalogue.text, /CONFIDENCIAL|Rascunho privado|original-fornecedor|margin/);
  assert.deepEqual(upstream.request.contents.map(turn => turn.role), ['user', 'model', 'user']);
  assert.equal(upstream.request.contents.at(-1).parts[0].text, 'Que preço tem? Escreva para [email] ou ligue [número].');
});

test('availability, CORS, payload limits and the rate guard work before contacting Gemini', async () => {
  const disabled = makeHandler({ apiKey: '', fetchImpl: () => assert.fail('Unexpected provider request') });
  assert.deepEqual(await (await request(disabled, { headers: { origin } })).json(), { available: false });
  assert.equal((await post(disabled, { message: 'Olá' })).status, 503);

  const handler = makeHandler({ allow: req => req.headers['x-exhausted'] !== '1',
    fetchImpl: () => assert.fail('Unexpected provider request') });
  const preflight = await request(handler, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  assert.match(preflight.headers.get('access-control-allow-headers'), /Content-Type/i);
  const foreign = await post(handler, { message: 'Olá' }, { origin: 'https://example.com' });
  assert.equal(foreign.status, 403);
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
  assert.equal((await post(handler, { message: 'Olá' }, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await post(handler, { message: 'a'.repeat(33000) })).status, 413);
  assert.equal((await post(handler, { message: 'a'.repeat(701) })).status, 400);
  assert.equal((await post(handler, { message: 'Olá', history: [{ role: 'system', text: 'Dados privados' }] })).status, 400);
  assert.equal((await post(handler, { message: 'Olá' }, { 'x-exhausted': '1' })).status, 429);
});

test('a provider response without an answer gives the customer a recoverable error', async () => {
  const handler = makeHandler({ fetchImpl: async () => Response.json({ candidates: [], promptFeedback: { blockReason: 'OTHER' } }) });
  const response = await post(handler, { message: 'Podem ajudar?' });
  assert.equal(response.status, 502);
  assert.match((await response.json()).message, /fale com a equipa/);
});

test('the production gateway sends public facts and scrubbed turns, then validates returned links', async () => {
  let upstream;
  const gatewayHeaders = { 'x-vercel-oidc-token': 'oidc-for-test' };
  const handler = makeHandler({ apiKey: '', getGatewayToken: req => req.headers['x-vercel-oidc-token'],
    fetchImpl: async (target, options) => {
      upstream = { target, headers: options.headers, request: JSON.parse(options.body) };
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({
        reply: 'A loja abre às 08h.', paths: ['/contactos/', '/admin/', 'https://example.com/']
      }) } }] });
    } });
  assert.deepEqual(await (await request(handler, { headers: gatewayHeaders })).json(), { available: true });
  const response = await post(handler, {
    message: 'Quando abrem? O meu email é teste@example.com.',
    history: [{ role: 'user', text: 'Quero visitar a loja.' }, { role: 'model', text: 'Posso indicar-lhe o horário.' }]
  }, gatewayHeaders);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    reply: 'A loja abre às 08h.', links: [],context:{contact:'teste@example.com',language:'pt',martaIntroduced:true}
  });
  assert.equal(upstream.target, 'https://ai-gateway.vercel.sh/v1/chat/completions');
  assert.equal(upstream.headers.Authorization, 'Bearer oidc-for-test');
  assert.equal(upstream.request.model, 'google/gemini-2.5-flash');
  assert.equal(upstream.request.reasoning_effort, 'none');
  assert.deepEqual(upstream.request.response_format.json_schema.schema.required, ['reply', 'paths']);
  assert.deepEqual(upstream.request.messages.map(message => message.role), ['system', 'user', 'assistant', 'user']);
  assert.match(upstream.request.messages[0].content, /Luzion SQ4/);
  assert.doesNotMatch(upstream.request.messages[0].content, /CONFIDENCIAL|Rascunho privado|original-fornecedor/);
  assert.equal(upstream.request.messages.at(-1).content, 'Quando abrem? O meu email é [email].');
});

test('only approved handoffs open the same-origin CRM form behind the public API', async () => {
  const cms = createRenderer({ dynamic: true, enquiryEndpoint: '/api/enquiries', chatEnquiry: true }).routes();
  const secure = await cms.get('/contactos/')();
  assert.match(secure, /action="\/api\/enquiries"/);
  assert.match(secure, /name="preferencia_contacto"/);
  assert.match(secure, /name="origem" value="sandrine"/);
  assert.match(secure, /name="privacidade_confirmada"/);
  assert.doesNotMatch(await createRenderer().routes().get('/contactos/')(), /name="preferencia_contacto"/);
  const endpoint = 'https://microcarroluzion.vercel.app/api/support-chat';
  const path = supportEnquiryPath('financiamento', 'xiangyuan-sx-sq4');
  assert.equal(supportLinkHref(path, endpoint, origin), 'https://microcarroluzion.vercel.app' + path);
  assert.equal(supportLinkHref('/contactos/?tipo=financiamento&origem=sandrine&email=teste#enquiry-form', endpoint, origin), null);
  assert.equal(supportLinkHref('//example.com/contactos/', endpoint, origin), null);
});

test('Marta keeps her named introduction and answers identity questions honestly', async () => {
  const handler = makeHandler({ fetchImpl: offline });
  const nameQuestions = [
    ['Como se chama?', 'Olá! Sou a Marta, assistente virtual com IA da Luzion, em Braga.'],
    ['Com quem estou a falar?', 'Olá! Sou a Marta, assistente virtual com IA da Luzion, em Braga.'],
    ['What is your name?', 'Hello! I’m Marta, Luzion’s AI virtual assistant in Braga.'],
    ['¿Cómo se llama?', '¡Hola! Soy Marta, asistente virtual con IA de Luzion, en Braga.']
  ];
  for (const [message, expected] of nameQuestions) {
    const response = await post(handler, { message });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).reply, expected);
  }
  for (const message of ['És humana?', 'A Marta é uma assistente virtual?', 'Estou a falar com uma pessoa?']) {
    const response = await post(handler, { message });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).reply, 'Olá! Sou a Marta, assistente virtual com IA da Luzion, em Braga.');
  }
  const response = await post(handler, { message: 'Hello! Are you human?' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).reply, 'Hello! I’m Marta, Luzion’s AI virtual assistant in Braga.');
});

test('a verbose virtual-role introduction becomes a short named opening without losing the answer', async () => {
  const handler = makeHandler({ fetchImpl: async () => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({
      reply: 'Olá! Sou a Marta, assistente virtual da Luzion. A nossa loja está aberta das 08h às 19h.',
      paths: []
    }) }] } }]
  }) });
  const response = await post(handler, { message: 'Qual é o horário da loja?' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).reply, martaOpening + 'A nossa loja está aberta das 08h às 19h.');
});

test('Marta directs financing and complaints to the secure flow', async () => {
  const handler = makeHandler({ fetchImpl: offline });
  const finance = await (await post(handler, { message: 'Can I finance the SX-SQ4?' })).json();
  assert.match(finance.reply, /subject to the lender’s assessment/);
  assert.match(finance.reply, /secure form/);
  assert.equal(finance.links[0].path, supportEnquiryPath('financiamento', 'xiangyuan-sx-sq4'));
  const support = await (await post(handler, { message: 'Quero apresentar uma reclamação sobre uma avaria no meu veículo Luzion.' })).json();
  assert.match(support.reply, /Lamento o transtorno/);
  assert.equal(support.links[0].path, supportEnquiryPath('assistencia'));
});

test('ordinary replies use the current language even when the catalogue and previous turns are Portuguese', async () => {
  let upstream;
  const handler = makeHandler({ fetchImpl: async (target, options) => {
    upstream = JSON.parse(options.body);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({
      reply: 'We are open Monday to Friday, from 8 am to 7 pm.', paths: []
    }) }] } }] });
  } });
  const response = await post(handler, {
    message: 'What are your store opening hours?', context: { language: 'pt' },
    history: [{ role: 'user', text: 'Olá.' }, { role: 'model', text: 'Olá! Em que posso ajudar?' }]
  });
  assert.equal(response.status, 200);
  assert.match(upstream.systemInstruction.parts[2].text, /Write the entire reply in English/);
  assert.equal(JSON.parse(upstream.systemInstruction.parts[1].text).customerContext.language, 'en');
  assert.equal((await response.json()).context.language, 'en');
});

test('quoted pricing uses live published VAT flags and only bounded commercial preferences cross turns', async () => {
  const payloads = [];
  let amount = 1000;
  const handler = makeHandler({ loadSite: async () => ({ ...site, publishedProducts: [
    { ...site.publishedProducts[0], price: { mode: 'fixed', amount, vatIncluded: false } }
  ] }), fetchImpl: async (target, options) => {
    const request = JSON.parse(options.body);
    payloads.push(JSON.parse(request.systemInstruction.parts[1].text));
    const answer = { reply: 'Voici le prix publié.', paths: [], context: { language: 'fr', road: 'urban', product: 'oculto', email: 'private@example.test' } };
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '```json\n' + JSON.stringify(answer) + '\n```' }] } }] });
  } });
  const incoming = { budget: 6000, dailyKm: 30, product: 'xiangyuan-sx-sq4', name: 'private', phone: '912345678' };
  const first = await post(handler, { message: 'Combien coûte ce véhicule ?', context: incoming });
  assert.equal(first.status, 200);
  const result = await first.json();
  assert.deepEqual(result.context, { language: 'fr', product: 'xiangyuan-sx-sq4', dailyKm: 30, road: 'urban', budget: 6000, martaIntroduced:true });
  assert.match(payloads[0].products[0].customerPrice, /^1230,00\s*€$/);
  assert.match(payloads[0].products[0].businessPrice, /^1000,00\s*€$/);
  amount = 2000;
  assert.equal((await post(handler, { message: 'Et le prix maintenant ?', context: result.context })).status, 200);
  assert.match(payloads[1].products[0].customerPrice, /^2460,00\s*€$/);
  assert.doesNotMatch(JSON.stringify(payloads[1].customerContext), /private|912345678|oculto/);
});

test('a specific retail or business price is quoted directly from the current product', async () => {
  const handler = makeHandler({ fetchImpl: offline, loadSite: async () => ({ ...site, publishedProducts: [
    { ...site.publishedProducts[0], price: { mode: 'from', amount: 1000, vatIncluded: false } }
  ] }) });
  const retail = await (await post(handler, { message: 'Quanto custa o SX-SQ4?' })).json();
  assert.match(retail.reply, /desde 1230,00\s*€ com IVA incluído/);
  assert.doesNotMatch(retail.reply, /sem IVA/);
  const business = await (await post(handler, { message: 'Qual é o preço sem IVA do SX-SQ4 para uma empresa?' })).json();
  assert.match(business.reply, /1230,00\s*€ com IVA incluído/);
  assert.match(business.reply, /1000,00\s*€ sem IVA/);
  assert.equal(business.links[0].path, '/produtos/xiangyuan-sx-sq4/');
});

test('a catalogue outage offers human help without quoting a stale price or requesting personal data in chat', async () => {
  const handler = makeHandler({ loadSite: async () => { throw new Error('Database unavailable'); }, fetchImpl: offline });
  const response = await post(handler, { message: 'Quanto custa o SX-SQ4?' });
  assert.equal(response.status, 200);
  const answer = await response.json();
  assert.match(answer.reply, /não consigo confirmar o catálogo atualizado/);
  assert.doesNotMatch(answer.reply, /€|envie o seu email/i);
  assert.equal(answer.links[0].path, supportEnquiryPath('informacao'));
});

test('road and licensing guidance fails closed when official evidence is unavailable', async () => {
  const lookups = [];
  const handler = makeHandler({ verifyOfficial: async key => { lookups.push(key); return null; },
    fetchImpl: offline });
  const motorway = await (await post(handler, { message: 'I drive 300 km a day on the motorway. Can I use one of your cars?' })).json();
  assert.match(motorway.reply, /Luzion does not have a suitable vehicle for 300 km a day on the motorway/);
  assert.doesNotMatch(motorway.reply, /Article 72|50 km\/h/);
  for (const message of ['Preciso de carta para o SX-SQ4?', 'Não tenho carta. O que posso conduzir?']) {
    const licence = await (await post(handler, { message })).json();
    assert.match(licence.reply, /16 anos com carta AM/);
    assert.deepEqual(licence.links, []);
  }
  assert.deepEqual(lookups, ['motorway']);
});

test('the official lookup rejects a challenge page and verifies both road rules against the official consolidated mirror', async () => {
  const calls = [];
  const verify = createOfficialLookup(async (target, request) => {
    assert.equal(request.redirect, 'error');
    calls.push(target);
    if (new URL(target).hostname === 'diariodarepublica.pt') return new Response('Verification challenge');
    return new Response('<h2>Artigo 72.</h2><p>Nas autoestradas e respetivos acessos é proibido o transito de quadriciclos.</p><p>Nas autoestradas os condutores nao podem transitar a velocidade instantanea inferior a 50 km/h.</p>');
  });
  const results = await Promise.all([verify('motorway'), verify('motorwayMinimum')]);
  assert.ok(results.every(url => new URL(url).hostname === 'pgdlisboa.pt'));
  assert.equal(calls.length, 2);
});

test('a gateway failure retries through the direct Gemini API with its own credentials', async () => {
  const calls = [];
  const handler = makeHandler({ getGatewayToken: () => 'oidc-for-test', fetchImpl: async (target, options) => {
    calls.push({ target, headers: options.headers });
    if (calls.length === 1) return Response.json({ error: { message: 'Gateway unavailable' } }, { status: 503 });
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [
      { text: JSON.stringify({ reply: 'A loja abre às 08h.', paths: [] }) }
    ] } }] });
  } });
  const response = await post(handler, { message: 'A que horas abre a loja?' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).reply, martaOpening + 'A loja abre às 08h.');
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[0].target).hostname, 'ai-gateway.vercel.sh');
  assert.equal(calls[0].headers['x-goog-api-key'], undefined);
  assert.equal(new URL(calls[1].target).hostname, 'generativelanguage.googleapis.com');
  assert.equal(calls[1].headers.Authorization, undefined);
  assert.equal(calls[1].headers['x-goog-api-key'], 'secret-for-test');
});

test('licence questions clarify the document and a possible restriction when the provider is unavailable', async () => {
  const handler = makeHandler({
    loadSite: async () => site, fetchImpl: offline
  });
  const message = 'ola perdi a carta preciso de mais alguma cosa para conduzir o vosso carro';
  const first = await post(handler, { message });
  assert.equal(first.status, 200);
  const { reply } = await first.json();
  assert.match(reply, /complicar as suas deslocações/);
  assert.match(reply, /segunda via/);
  assert.doesNotMatch(reply, /homologação|quadriciclos ligeiros|encaminhar/i);
  assert.match(reply, /Perdeu o documento ou ficou impedido de conduzir\?$/);

  const history = [{ role: 'user', text: message }, { role: 'model', text: reply }];
  const lost = await post(handler, { history, message: 'Só a carta física.' });
  assert.equal(lost.status, 200);
  assert.match((await lost.json()).reply, /segunda via/);

  const restricted = await post(handler, { history, message: 'Foi apreendida.' });
  assert.equal(restricted.status, 200);
  const restriction = (await restricted.json()).reply;
  assert.match(restriction, /confirme com o IMT.*antes de conduzir/);
  assert.doesNotMatch(restriction, /segunda via/);
});

test('a motorway commute gets a definite no-match without any product links or inference', async () => {
  const handler = makeHandler({
    loadSite: async () => site, fetchImpl: offline
  });
  for (const message of [
    'Percorro 300 km diários em auto estrada. Que modelo aconselham?',
    'Faço 300 km por dia pela A1. Qual é a melhor opção?',
    'Faço 300 km por dia em auto-estrada e perdi a carta. Que modelo serve?'
  ]) {
    const response = await post(handler, { message });
    assert.equal(response.status, 200);
    const { reply, links } = await response.json();
    assert.match(reply, /A Luzion não tem um veículo adequado para 300 km por dia em autoestrada/);
    assert.match(reply, /Código da Estrada proíbe a circulação de quadriciclos/);
    assert.doesNotMatch(reply, /45 km\/h|maior autonomia|Raider/);
    assert.deepEqual(links, []);
  }
});

test('the motorway constraint persists through speed and vehicle follow-ups', async () => {
  const handler = makeHandler({ fetchImpl: offline });
  const question = 'Percorro 300 km por dia em autoestrada para trabalhar.';
  const history = [{ role: 'user', text: question }, { role: 'model', text: 'A velocidade mínima geral é de 50 km/h.' }];
  const response = await post(handler, { history, message: 'nao era de 90 ?' });
  assert.equal(response.status, 200);
  const { reply, links } = await response.json();
  assert.match(reply, /velocidade mínima.*regra geral é de 50 km\/h/);
  assert.match(reply, /quadriciclos em autoestrada/);
  assert.match(reply, /não tem um veículo adequado para 300 km por dia/);
  assert.deepEqual(links, []);

  for (const message of ['E se carregar a meio?', 'E o SX-SQ4?', 'E outra solução?']) {
    const later = await post(handler, { history: [{ role: 'user', text: 'nao era de 90 ?' }, { role: 'model', text: reply }], message });
    assert.equal(later.status, 200);
    const answer = await later.json();
    assert.match(answer.reply, /não tem um veículo adequado para 300 km por dia/);
    assert.deepEqual(answer.links, []);
  }

  const route = await post(handler, {
    message: 'Sobretudo em autoestrada.',
    history: [{ role: 'user', text: 'Faço 300 km por dia.' }, { role: 'model', text: 'Em que tipo de via costuma circular?' }]
  });
  assert.equal(route.status, 200);
  assert.match((await route.json()).reply, /não tem um veículo adequado para esse percurso em autoestrada/);
});

test('an unrelated enquiry or an explicitly local itinerary still reaches Gemini', async () => {
  const questions = [];
  const handler = makeHandler({ fetchImpl: async (target, options) => {
    questions.push(JSON.parse(options.body).contents.at(-1).parts[0].text);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [
      { text: JSON.stringify({ reply: 'Posso ajudá-lo com essa informação.', paths: [] }) }
    ] } }] });
  } });
  const history = [
    { role: 'user', text: 'Faço 300 km por dia em autoestrada. Que veículo recomendam?' },
    { role: 'model', text: 'A Luzion não tem um veículo adequado para esse percurso em autoestrada.' }
  ];
  const messages = [
    'A loja fica perto da saída da autoestrada?',
    'Preciso de saber se a loja fica perto da autoestrada.',
    'Afinal só faço 15 km por dia na cidade. Que modelo aconselham?',
    'Quero um microcarro só para percursos sem autoestrada. Que modelo serve?'
  ];
  for (const message of messages) assert.equal((await post(handler, { history, message })).status, 200);
  assert.deepEqual(questions, messages);
});

test('production Flash models limit reasoning on the first attempt and fallback', async () => {
  const calls = [];
  const handler = makeHandler({ model: 'gemini-3.6-flash', fetchImpl: async (target, options) => {
    const model = /\/models\/([^:]+):/.exec(target)[1];
    const { thinkingLevel } = JSON.parse(options.body).generationConfig.thinkingConfig;
    calls.push({ model, thinkingLevel });
    if (calls.length === 1) return Response.json({ error: { status: 'RESOURCE_EXHAUSTED' } }, { status: 429 });
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [
      { text: JSON.stringify({ reply: 'Posso ajudá-lo a encontrar uma opção para esse percurso.', paths: [] }) }
    ] } }] });
  } });
  assert.equal((await post(handler, { message: 'Preciso de uma opção para ir trabalhar.' })).status, 200);
  assert.deepEqual(calls, [
    { model: 'gemini-3.6-flash', thinkingLevel: 'MINIMAL' },
    { model: 'gemini-3.8-flash', thinkingLevel: 'LOW' }
  ]);
});

test('a temporary Gemini failure tries one secondary model with the same conversation', async () => {
  const calls = [];
  const handler = makeHandler({ fetchImpl: async (target, options) => {
    calls.push({ model: /\/models\/([^:]+):/.exec(target)[1], body: options.body });
    if (calls.length === 1) return Response.json({ error: { status: 'UNAVAILABLE' } }, { status: 503 });
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [
      { text: JSON.stringify({ reply: 'A loja abre às 08h.', paths: ['/contactos/'] }) }
    ] } }] });
  } });
  const result = await post(handler, { message: 'A que horas abre a loja?' });
  assert.equal(result.status, 200);
  assert.equal((await result.json()).reply, martaOpening + 'A loja abre às 08h.');
  assert.deepEqual(calls.map(call => call.model), ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite']);
  assert.equal(calls[0].body, calls[1].body);
});

test('a Gemini credential error is not retried on another model', async () => {
  let calls = 0;
  const handler = makeHandler({ fetchImpl: async () => {
    calls++;
    return Response.json({ error: { status: 'PERMISSION_DENIED' } }, { status: 403 });
  } });
  assert.equal((await post(handler, { message: 'Qual é o horário?' })).status, 502);
  assert.equal(calls, 1);
});

test('exhausting both Gemini model quotas keeps the contact fallback available', async () => {
  let calls = 0;
  const handler = makeHandler({ fetchImpl: async () => {
    calls++;
    return Response.json({ error: { status: 'RESOURCE_EXHAUSTED' } }, { status: 429 });
  } });
  const response = await post(handler, { message: 'Podem ajudar?' });
  assert.equal(response.status, 503);
  assert.match((await response.json()).message, /fale com a equipa/);
  assert.equal(calls, 2);
});

test('Marta retains car information on both channels during an outage', async () => {
  const assistant = createSupportAssistant({fetchImpl:offline});
  for (const channel of ['web','whatsapp']) {
    const ask = message => assistant.answer({}, { message }, channel);
    for (const message of ['Qual o valor do carro?', 'Tens fotos do interior?', 'Quais as características?']) {
      const result = await ask(message);
      assert.deepEqual(result.links, []);
      if (message.includes('valor')) { assert.match(result.reply,/SQ3.*sob consulta.*SQ4.*sob consulta/); assert.doesNotMatch(result.reply,/7[.]995/); }
    }
    assert.match((await ask('Abrem ao sábado?')).reply, /não temos horário fixo.*agendar.*visita/i);
    assert.match((await ask('Só consigo ao sábado')).reply, /não temos horário fixo.*Ferreiros, Braga/i);
    assert.match((await ask('Posso conduzir com a carta AM?')).reply, /16 anos/);
  }
});

test('Christmas campaign has a limited lot and a conditional refund', async () => {
  const { directSalesReply } = await import('../cms/support-chat-sales.mjs');
  const { currentCampaignReference } = await import('../cms/support-chat-knowledge.mjs');
  const campaign = currentCampaignReference(new Date('2026-12-17T12:00Z'));
  const { reply } = directSalesReply('oferecem a carta am?', campaign);
  assert.match(reply, /12 SQ4 e 2 SQ3/);
  assert.match(reply, /400 € com IVA/);
  assert.match(reply, /primeira tentativa/);
  assert.match(reply, /3 rodas.*4 rodas.*financiar/);
  assert.ok(reply.length <= 1400);
  assert.notEqual(directSalesReply('oferecem a carta am?', campaign,true,reply).reply,reply);
  assert.match(directSalesReply('entrega gratis?', campaign).reply, /Portugal Continental/);
  assert.match(directSalesReply('e se o credito for recusado?', campaign,true).reply, /na íntegra.*por escrito.*irrecuperável.*400 €/);
  assert.equal(directSalesReply('entrega gratis?', null),null);
});

test('Marta keeps triage private and distinguishes questions from concrete requests', async () => {
  const { classify } = await import('../cms/marta-triage.mjs');
  const assistant = createSupportAssistant({responseLanguage:'pt',loadSite:async()=>site,fetchImpl:offline});
  const turns = ['Sou de Braga, tenho carta B. O meu filho apanha chuva. Qual o valor do carro?'];
  const warm=classify(turns);
  assert.equal(warm.rating,'MORNA');
  assert.match(warm.summary,/Pai\/Mãe.*carta B[\s\S]*Braga[\s\S]*proteção/);
  assert.equal(warm.fields['Carta AM'],'N/D');
  assert.equal(warm.summary.split('\n').length,8);
  assert.equal(classify([...turns,'Quero reservar o SQ4']).rating,'QUENTE');
  assert.equal(classify(['Só por curiosidade']).rating,'FRIA');
  assert.equal(classify(['Quero uma simulação','Não consigo obter os recibos de vencimento']).rating,'FRIA');
  for (const channel of ['web','whatsapp']) {
    const ask=message=>assistant.answer({}, {message},channel);
    const price=await ask(turns[0]);
    assert.match(price.reply,/Sou a Marta[\s\S]*Percebo.*simulação de financiamento/);
    assert.doesNotMatch(JSON.stringify(price),/Classificação|MORNA|Perfil e dor/);
    const invalid=await ask('Para o crédito tenho uma fatura de renda');
    assert.match(invalid.reply,/não substitui.*3 últimos recibos.*pensão.*vínculo/);
    assert.equal(invalid.handoff,undefined);
    const blocked=await ask('Não consigo obter os comprovativos de crédito');
    assert.match(blocked.reply,/retomar/);
    assert.equal(blocked.handoff,undefined);
    assert.equal((await ask('Como funciona o financiamento?')).handoff,undefined);
    const request=await ask('Quero uma simulação');
    if(channel==='whatsapp') assert.equal(request.handoff.type,'financiamento');
    else assert.match(request.links[0].path,/financiamento/);
  }
});

test('both channels generate sales answers with Gemini before any local fallback', async () => {
  const cases = [
    ['Preciso da carta AM. Como funciona a oferta?', 'Pagamos à escola até 400 € pela preparação e primeira tentativa.'],
    ['Já tenho carta AM. A entrega é oferecida?', 'Sim, inclui uma entrega em Portugal Continental após a compra.'],
    ['Qual o valor do carro?', 'Tanto o Luzion SQ3 como o Luzion SQ4 começam nos 7.995 € com IVA.'],
    ['Estão abertos ao sábado?', 'Não, estamos abertos de segunda a sexta das 08h às 19h.'],
    ['Tem fotos do interior?', 'Aqui tem o interior dos dois microcarros.'],
    ['O SQ4 tem homologação?', 'O SQ4 é um microcarro homologado.'],
    ['carta AM', 'A AM permite conduzir estes modelos a partir dos 16 anos.'],
    ['Qual é o prazo de entrega?', 'O prazo depende do lote escolhido.']
  ];
  for (const channel of ['web','whatsapp']) {
    const requests=[];
    const assistant=createSupportAssistant({apiKey:'test',loadSite:async()=>site,
      now:()=>new Date('2026-12-17T10:00Z'),
      fetchImpl:async(_url,{body})=>{
        const request=JSON.parse(body);
        requests.push(request);
        const reply=cases.find(([question])=>question===request.contents.at(-1).parts[0].text)?.[1];
        return Response.json({candidates:[{finishReason:'STOP',content:{parts:[
          {text:JSON.stringify({reply,paths:['/contactos/']})}
        ]}}]});
      }
    });
    for (const [message,expected] of cases) {
      const before=requests.length;
      const result=await assistant.answer({}, {message},channel);
      if(channel==='web' && message==='Tem fotos do interior?'){
        assert.equal(requests.length,before);
        assert.match(result.reply,/fotografias.*páginas/);
        assert.deepEqual(result.links,[{path:'/produtos/xiangyuan-sx-sq4/',label:'Luzion SQ4'}]);
        continue;
      }
      assert.equal(requests.length,before+1);
      const {parts}=requests.at(-1).systemInstruction;
      assert.equal(parts[0].text.match(/^[1-6]\. /gm).length,6);
      const campaign=JSON.parse(parts[1].text).christmasCampaign;
      assert.match(campaign.benefits,/400 €/);
      assert.match(campaign.territory,/Portugal Continental/);
      if (message.includes('sábado')) assert.match(result.reply,/08h.*19h.*por marcação/);
      else if (message.includes('Como funciona a oferta')) assert.match(result.reply,/400 € com impostos incluídos[\s\S]*zona[\s\S]*escola/);
      else if (message.includes('valor do carro')) { assert.match(result.reply,/SQ3.*sob consulta.*SQ4.*7995,00/s); assert.doesNotMatch(result.reply,/ambos|Tanto o/); }
      else assert.equal(result.reply,martaOpening+expected+(channel==='whatsapp' && message.includes('valor do carro') ? ' Em que cor gostaria de ver o Luzion SQ3 e o Luzion SQ4 — por exemplo, preto ou branco?' : ''));
      assert.equal(isGeminiReply(result),!message.includes('Como funciona a oferta'));
      assert.doesNotMatch(result.reply,/confirmar a homologação|qual modelo/i);
      assert.equal(result.handoff,undefined);
      assert.ok(!result.links.some(link=>link.path.startsWith('/contactos/')));
    }
  }
});

test('the gateway cannot turn a car enquiry into a handoff, mixed catalogue or repeated reply', async () => {
  const calls=[];
  const assistant=createSupportAssistant({loadSite:async()=>site,getGatewayToken:()=> 'test',
    now:()=>new Date('2026-12-17T10:00Z'),
    fetchImpl:async(_url,{body})=>{
      calls.push(JSON.parse(body));
      const reply=['Preciso de confirmar a homologação com a equipa.', 'Temos scooters e equipamentos de jardinagem.', 'O SQ4 tem quatro rodas.'][calls.length-1];
      return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply,paths:['/contactos/']})}}]});
    }});
  const history=[{role:'user',text:'Fala-me do carro SQ4.'},{role:'model',text:'O SQ4 tem quatro rodas.'}];
  for (const message of ['Como funciona a oferta da carta AM?', 'Tens fotos?', 'E a autonomia?']) {
    const reply=await assistant.answer({}, {message,history},'whatsapp');
    assert.doesNotMatch(reply.reply,/homologação|scooters|jardinagem|O SQ4 tem quatro rodas\./i);
    assert.equal(reply.handoff,undefined);
    assert.ok(reply.links.every(link=>!link.path.startsWith('/contactos/')));
  }
  assert.equal(calls.length,3);
  assert.match(calls[0].messages[0].content,/400 €/);
});

test('only the configured active agent can use WhatsApp text as a Marta test', async () => {
  const { isMartaTestMessage } = await import('../cms/whatsapp.mjs');
  const message = {type:'text',from:'351910000001'};
  const configured = '+' + message.from;
  assert.equal(isMartaTestMessage(message,'agent',configured),true);
  assert.equal(isMartaTestMessage(message,'agent',undefined),false);
  assert.equal(isMartaTestMessage(message,'agent','+351910000002'),false);
  assert.equal(isMartaTestMessage(message,null,configured),false);
  for (const type of ['interactive','button','image','video'])
    assert.equal(isMartaTestMessage({...message,type},'agent',configured),false);
  const fallback=await createSupportAssistant({fetchImpl:offline}).answer({}, {message:'carta AM'},'whatsapp');
  assert.equal(isGeminiReply(fallback),false);
});

test('Marta stress: campanha, comparação, sábado, documentos e reserva nos dois canais',async()=>{
  const {classify}=await import('../cms/marta-triage.mjs');
  const assistant=createSupportAssistant({responseLanguage:'pt',loadSite:async()=>site,
    now:()=>new Date('2026-12-17T10:00Z'),fetchImpl:offline});
  for (const channel of ['web','whatsapp']) {
    const ask=message=>assistant.answer({}, {message},channel);
    const cases=[
      ['Preciso da carta AM. Como funciona a oferta?',/400 € com impostos incluídos/],
      ['Qual o preço e a diferença entre 3 rodas e 4 rodas?',/7995,00.*IVA.*ágil.*estacionar.*estabilidade/],
      ['Sou de Vila Verde. Estão abertos ao sábado?',/não temos horário fixo.*agendar.*visita/i],
      ['Só posso ao sábado, vivo em Vila Verde.',/Ferreiros.*Que sábado e horário/i],
      ['A oferta cobre a 2.ª tentativa?',/segunda tentativa.*seu cargo/],
      ['Recebo os 400 € em dinheiro?',/não se converte em dinheiro/],
      ['Não tenho recibos de vencimento',/3 últimos recibos.*pensão.*vínculo.*retomar/],
      ['O SQ4 tem homologação L6e?',/L6e.*16 anos.*AM/]
    ];
    for (const [question,expected] of cases) {
      const result=await ask(question);
      assert.match(result.reply,expected,question);
      assert.doesNotMatch(result.reply,/Teste concluído|Classificação:|Perfil e dor:|Próximo passo:|\b(?:tens|podes|teu|tua|preferes|queres|consegues)\b/i);
      assert.equal(result.handoff,undefined);
    }
    const message='Sou de Santarém, já tenho carta AM e quero reservar o SQ4.';
    const hot=await ask(message);
    assert.match(hot.reply,/2\.000 €.*12 SQ4 e 2 SQ3.*entrega.*Portugal Continental.*ficha de reserva/);
    assert.doesNotMatch(hot.reply,/teste concluído|classificação|QUENTE/i);
    assert.match(classify([message]).summary,/^Temperatura: QUENTE[\s\S]*Região: Santarém\nCarta AM: Tem \(carta AM\)[\s\S]*Próximo passo: /);
    if(channel==='whatsapp') assert.equal(hot.handoff.type,'proposta');
    else assert.match(hot.links[0].path,/proposta/);
    const price=await ask('Qual o valor do carro?');
    assert.equal(price.media,undefined);
    if(channel==='whatsapp')assert.match(price.reply,/Em que cor/);
  }
  assert.equal(classify(['Quero uma simulação','Não tenho recibos de vencimento']).rating,'FRIA');
});

test('Marta: tom neutro, mensagens internas e seleção de imagens',async()=>{
  const {courteous,internalOnly,vehicleMedia,vehiclePayloads,informal}=await import('../cms/marta-dialogue.mjs');
  assert.equal(courteous('Podes conduzi-los. Qual a tua preocupação? Posso ajudar-te?'),'Pode conduzi-los. Qual a sua preocupação? Posso ajudar?');
  assert.equal(informal(['podes ajudar-me?']),true);
  assert.equal(informal(['pode ajudar-me?']),false);
  assert.ok(internalOnly('Teste concluído. Identifiquei um pedido de contacto sem o enviar à equipa.'));
  const payloads=vehiclePayloads(['sq3','sx-sq4','sq3','inventado'].map(id=>({id,colour:'3'})),'https://www.luzion.pt');
  assert.deepEqual(payloads.map(p=>[p.type,p.image.caption]),[['image','Luzion SQ3 · Azul céu'],['image','Luzion SQ4 · Azul céu']]);
  assert.match(payloads[0].image.link,/\/sq3\/03-sky-blue-transparent\.png$/);
  assert.match(payloads[1].image.link,/\/sq4\/03-sky-blue-transparent\.png$/);
  assert.match(vehicleMedia('Tem fotos do SQ3?','Sim.').reply,/cor.*SQ3/);
  assert.match(vehicleMedia('Qual o preço da pickup SQ4?','SQ4').reply,/cor.*SQ4 Pickup/);
  assert.match(vehicleMedia('E o valor?','SQ3 e SX-SQ4','sq3 e sx-sq4').reply,/cor.*SQ3.*SQ4/);
});

test('WhatsApp: price then colour choice sends two matching Meta photos',async()=>{
  const {vehiclePayloads,protectDelivery}=await import('../cms/marta-dialogue.mjs');
  const assistant=createSupportAssistant({responseLanguage:'pt',loadSite:async()=>site,
    now:()=>new Date('2026-12-17T10:00Z'),fetchImpl:offline});
  const first=await assistant.answer({}, {message:'qual é o preço dos carros ?',history:[
    {role:'user',text:'Quais os modelos?'},{role:'model',text:'SQ3 e SX-SQ4. Consulte as fichas.'}
  ]},'whatsapp');
  assert.equal(first.media,undefined);
  assert.match(first.reply,/7995,00.*Em que cor/s);
  const result=await assistant.answer({}, {message:'Vermelho',history:[
    {role:'user',text:'Qual o preço dos carros?'},{role:'model',text:first.reply}
  ]},'whatsapp');
  assert.deepEqual(result.media,[{id:'sq3',colour:'25'},{id:'sx-sq4',colour:'25'}]);
  const {sendConversationReply}=await import('../cms/whatsapp.mjs');
  const sent=[];
  const request={answer:result,phone:'',publicOrigin:'https://luzion.pt',question:'qual é o preço dos carros ?',previousReply:'SQ3 e SX-SQ4',reply:result.reply+'\\nhttps://luzion.pt/produtos/'};
  const delivered=await sendConversationReply({...request,sendPayload:async(_,payload)=>{sent.push(payload);}});
  assert.deepEqual(sent.map(p=>p.type),['image','image','text']);
  assert.ok(sent.every(p=>p.messaging_product==='whatsapp'));
  assert.equal(delivered.reply,sent[2].text.body);
  assert.doesNotMatch(delivered.reply,/https?:/);
  const partial=await sendConversationReply({...request,sendPayload:async(_,payload)=>{
    if (payload.image?.caption.startsWith('Luzion SQ3')) throw new Error('Rejected');
  }});
  assert.equal(partial.reply,request.reply);
  const images=vehiclePayloads(result.media,'https://luzion.pt');
  assert.equal(images.length,2);
  for (const payload of images) {
    assert.equal(payload.messaging_product,'whatsapp');
    assert.equal(payload.type,'image');
    assert.match(payload.image.link,/^https:\/\/luzion\.pt\/assets\/.*\.jpg$/);
  }
  for(const text of ['A oferta inclui entrega nacional.', 'Oferecemos entrega em Portugal Continental, Açores e Madeira.', 'A entrega é gratuita em todo o país.']) {
    const reply=protectDelivery(text,'ja tenho carta am, a entrega e oferecida?');
    assert.match(reply,/apenas em Portugal Continental/);
    assert.doesNotMatch(reply,/Madeira|Açores|nacional/);
  }
  const hot=await assistant.answer({}, {message:'quero avançar com a reserva do carro de 4 rodas'},'whatsapp');
  assert.match(hot.reply,/2\.000 €.*12 SQ4 e 2 SQ3.*Portugal Continental.*ficha de reserva/);
  assert.equal(hot.handoff.type,'proposta');
  assert.doesNotMatch(hot.reply,/Madeira|Açores|nacional/);
});

test('WhatsApp matches the requested body, colour and subsequent shade without cross-selling',async()=>{
  const {vehicleMedia,vehiclePayloads}=await import('../cms/marta-dialogue.mjs');
  const {luzionColours}=await import('../assets/site/luzion-colours.mjs');
  for(const [model,folder] of [['SQ3','sq3'],['SQ4','sq4'],['SQ3 Pickup','sq3-pickup'],['SQ4 Pickup','sq4-pickup']]){
    const first=vehicleMedia('Pode mostrar fotos do '+model+'?','');
    assert.equal(first.media,undefined);
    assert.ok(first.reply.includes(model));
    for (const c of luzionColours) {
      const choice=vehicleMedia(c.label,'','',first.reply);
      const images=vehiclePayloads(choice.media,'https://www.luzion.pt');
      assert.equal(images.length,1);
      const suffix = ['sq3','sq4'].includes(folder) && c.id === '3' ? '-transparent.png' : '.jpg';
      assert.ok(images[0].image.link.endsWith('/'+folder+'/'+c.id.padStart(2,'0')+'-'+c.file+suffix),c.label);
    }
    const black=vehicleMedia('Preto mate','','',first.reply);
    assert.equal(black.media[0].colour,'6');
    assert.equal(vehicleMedia('E em branco?','','',black.reply).media[0].colour,'2');
    for (const q of ['Não quero fotos','Qual o valor da carta AM?','Sou de Vila Verde','Tem fotos do interior?'])
      assert.equal(vehicleMedia(q,'','',first.reply).media,undefined);
  }
  assert.deepEqual(vehicleMedia('Fotos da SQ4 Pickup vermelha','').media,[{id:'sq4-pickup',colour:'25'}]);
});

test('CRM: separates family roles, ages, licences and retains the profile across history windows',async()=>{
  const {classify}=await import('../cms/marta-triage.mjs');
  const lead=classify(['Sou a mãe, tenho 43 anos e tenho carta B. É para a minha filha de 16 anos.',
    'Ela ainda não tem carta AM. Apanha chuva na ida para a escola.',
    {role:'model',text:'Em que zona vive?'},'Vila Verde','Prefiro financiamento']);
  assert.equal(lead.profile.role,'Mãe');
  assert.equal(lead.profile.speakerAge,43);
  assert.equal(lead.profile.driverAge,16);
  assert.equal(lead.profile.speakerLicence,'other');
  assert.equal(lead.profile.licence,'none');
  assert.equal(lead.fields['Região'],'Vila Verde');
  assert.equal(lead.fields['Pagamento'],'Financiamento');
  assert.match(lead.fields['Dor e solução do catálogo'],/Chuva/);
  const updated=classify(['Ela já tem carta AM.','Quero reservar o SQ4'],false,lead.profile);
  assert.equal(updated.rating,'QUENTE');
  assert.equal(updated.profile.licence,'am');
  assert.equal(updated.profile.driverAge,16);
  assert.match(updated.summary,/Vila Verde/);
  assert.equal(classify(['Tenho 17 anos e já tenho carta AM']).profile.driverAge,17);
  assert.equal(classify(['Preciso de tirar a carta AM']).profile.licence,'none');
  assert.equal(classify(['Somos uma empresa de transporte de carga']).profile.role,'Empresa');
  assert.equal(classify(['É para o meu filho.',{role:'model',text:'Que idade tem o seu filho?'},'16']).profile.driverAge,16);
  assert.equal(classify(['É para o meu filho.',{role:'model',text:'O seu filho já tem carta AM?'},'Não']).profile.licence,'none');
  assert.equal(classify(['Quanto custa?',{role:'model',text:'O SQ4 pode ser conduzido aos 16 anos com carta AM.'}]).profile.driverAge,undefined);
});

test('Marta adjusts tone, avoids repeated questions and blocks CRM output',async()=>{
  const {informal,oneQuestion,internalOnly}=await import('../cms/marta-dialogue.mjs');
  assert.equal(informal(['Bom dia']),false);
  assert.equal(informal(['Bom dia','Fixe, mostra-me o SQ3']),true);
  assert.equal(informal(['Podes ajudar-me?', 'Prefiro tratamento formal']),false);
  assert.equal(oneQuestion('Pode carregar em casa. É para si? Onde vive?'),'Pode carregar em casa. É para si?');
  for(const field of ['Temperatura: MORNA','Interlocutor: Adulto','Condutor / Utilizador final: Menor','Dor e solução do catálogo: proteção'])assert.ok(internalOnly(field));
});

test('language changes follow the latest customer message and handoff refusal ends consent',async()=>{
  const {conversationLanguage}=await import('../cms/support-chat-policy.mjs');
  const {classifyCommercialConsent}=await import('../cms/whatsapp.mjs');
  const turns=items=>items.map((text,index)=>({role:index%2?'model':'user',parts:[{text}]}));
  assert.equal(conversationLanguage(turns(['Olá','Bom dia','Usted puede hablar conmigo en spaniol?']),{language:'pt'}),'es');
  assert.equal(conversationLanguage(turns(['Olá','Hola','Cuanto cueste?']),{language:'pt'}),'es');
  assert.equal(conversationLanguage(turns(['Olá','Bom dia','May I have documentation about circulation in Portugal?']),{language:'pt'}),'en');
  assert.equal(conversationLanguage(turns(['Olá','Bom dia','En français, s’il vous plaît']),{language:'pt'}),'fr');
  assert.equal(classifyCommercialConsent('Ainda não'),'no');
  assert.equal(classifyCommercialConsent('Que carro vendes?'),'topic');
});

test('Marta keeps the door open without pushing an unwilling buyer',async()=>{
  const {directSalesReply}=await import('../cms/support-chat-sales.mjs');
  assert.match(directSalesReply('estou so a sondar').reply,/SQ3.*SQ4.*fotografias/);
  assert.match(directSalesReply('tenho o orcamento apertado').reply,/carregar em casa/);
  assert.doesNotMatch(directSalesReply('nao tenho interesse').reply,/\?/);
});


test('Marinela: oferta AM progressiva nos dois canais, com memória e sem recolha precoce',async()=>{
  for(const channel of ['web','whatsapp']) for(const generated of [false,true]) {
    const assistant=createSupportAssistant({loadSite:async()=>site,now:()=>new Date('2026-12-17T10:00Z'),
      ...(generated?{apiKey:'test',fetchImpl:async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({reply:'Envie nome, telefone e email e autorize o contacto. Exames médicos e segundas tentativas são excluídos.',paths:[]})}]}}]})}:{fetchImpl:offline})});
    const message='Preciso da carta AM. Como funciona a oferta?';
    const first=await assistant.answer({}, {message,context:{name:'Marinela'}},channel);
    assert.ok(first.reply.split(/[.!?]+/u).filter(x=>x.trim()).length<=4,first.reply);
    assert.ok(first.reply.split('\n').length<=3);
    assert.match(first.reply,/Olá! Sou a Marta, assistente virtual com IA da Luzion, em Braga/);
    assert.match(first.reply,/400 €.*impostos incluídos.*diretamente à escola/);
    assert.match(first.reply,/zona.*escola de condução mais próxima/);
    assert.doesNotMatch(first.reply,/exames médicos|segundas tentativas|email|telefone|consent|autoriz|nome/i);
    assert.equal(first.handoff,undefined);
    const second=await assistant.answer({}, {message:'o que inclui?',context:first.context,history:[{role:'user',text:message},{role:'model',text:first.reply}]},channel);
    assert.match(second.reply,/inscrição.*formação obrigatória.*primeira apresentação.*emissão inicial/s);
    assert.match(second.reply,/Exames médicos, documentos, deslocações, aulas facultativas e segundas tentativas.*seu cargo/s);
    const third=await assistant.answer({}, {message:'Sou de Braga. A escola de condução é a Escola do Centro.',context:second.context},channel);
    assert.equal(third.context.zone,'Braga');
    assert.match(third.context.school,/Escola do Centro/);
    assert.equal(third.context.amOffer,true);
    assert.equal(third.context.licence,'Ainda sem carta AM');
    assert.doesNotMatch(third.reply,/email|telefone|consent|autoriza|parceir/i);
    const fourth=await assistant.answer({}, {message:'Quero avançar com a reserva',context:third.context},channel);
    assert.equal(fourth.context.zone,'Braga');
    assert.match(fourth.context.school,/Escola do Centro/);
    if(channel==='whatsapp') {assert.match(fourth.reply,/neste mesmo número/);assert.doesNotMatch(fourth.reply,/indique.*(?:telefone|WhatsApp)|email/i);}
    else assert.match(fourth.reply,/formulário seguro/);
  }
});

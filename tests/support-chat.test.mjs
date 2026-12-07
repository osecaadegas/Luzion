import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import { remainingReplyDelay } from '../assets/site/support-chat.mjs';
import { supportChatHandler } from '../cms/support-chat.mjs';
import { createRenderer } from '../scripts/render-site.mjs';

const origin = 'https://luzion.pt';
const send = (res, code, body, type, headers) => res.writeHead(code, { ...headers, 'Content-Type': type }).end(body);
const site = {
  business: { address: 'Braga', hours: 'Segunda a sexta-feira, das 08h às 19h', phone: '+351 924 698 832', email: 'contacto@example.com' },
  categories: [{ id: 'urban', name: 'Mobilidade Urbana' }],
  publishedProducts: [
    { status: 'published', categoryId: 'urban', slug: 'xiangyuan-sx-sq4', name: 'Mini carro elétrico SX-SQ4',
      price: { mode: 'from', amount: 7995, vatIncluded: true }, specs: { range: 'Até 100 km na versão anunciada' }, specLabels: { range: 'Autonomia' },
      margin: 999, privateNote: 'CONFIDENCIAL', images: [{ src: '/original-fornecedor.jpg' }] },
    { status: 'draft', slug: 'oculto', name: 'Rascunho privado' }
  ]
};

function makeHandler(options) {
  return supportChatHandler({ origins: new Set([origin]), send, allow: () => true,
    loadSite: async () => site, apiKey: 'secret-for-test', ...options });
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

test('only the homepage mounts the chat with the matching static or CMS API', async () => {
  const cms = createRenderer({ dynamic: true }).routes();
  const stat = createRenderer().routes();
  assert.match(await cms.get('/')(), /data-support-chat="\/api\/support-chat"/);
  const homepage = await stat.get('/')();
  assert.match(homepage, /data-support-chat="https:\/\/microcarroluzion\.vercel\.app\/api\/support-chat"/);
  assert.match(homepage, /<img class="support-chat__avatar" src="\/assets\/site\/support-assistant\.jpg"/);
  assert.match(homepage, /id="support-chat-title">Sandrine<\/h2>/);
  assert.match(homepage, /data-chat-body role="region" aria-label="Histórico da conversa" tabindex="0"/);
  assert.doesNotMatch(homepage, /data-chat-topic|Perguntas sugeridas|support-chat__privacy|support-chat__contact|Assistente virtual Luzion/);
  assert.doesNotMatch(await cms.get('/produtos/')(), /data-support-chat|support-chat\.mjs/);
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
    reply: 'O preço anunciado é desde 7.995 €.', links: [{ path: '/produtos/xiangyuan-sx-sq4/', label: 'Mini carro elétrico SX-SQ4' }]
  });
  assert.match(upstream.target, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.1-flash-lite:generateContent$/);
  assert.equal(upstream.key, 'secret-for-test');
  const [system, catalogue] = upstream.request.systemInstruction.parts;
  assert.match(system.text, /O teu nome é Sandrine/);
  assert.match(system.text, /Responde na primeira pessoa/);
  assert.match(system.text, /português de Portugal/);
  assert.match(system.text, /reconhece primeiro o impacto concreto nas suas deslocações/);
  assert.match(system.text, /Só recomenda um veículo quando o catálogo confirmar/);
  assert.match(system.text, /Se nenhum veículo servir, diz claramente que a Luzion não tem uma opção adequada e deixa paths vazio/);
  assert.match(system.text, /Só afirma que uma versão pode ser conduzida com AM se a homologação/);
  assert.match(system.text, /a categoria AM não permite contornar uma restrição aplicável/i);
  assert.match(system.text, /sem repetir o motivo ou mencionar a alegada infração/);
  assert.match(system.text, /conforme o alcance da decisão/);
  const facts = JSON.parse(catalogue.text);
  assert.equal(facts.products[0].announcedPrice, 'Desde 7.995 €');
  assert.equal(facts.products[0].vatIncluded, true);
  assert.match(catalogue.text, /Até 100 km na versão anunciada/);
  assert.match(catalogue.text, /Até 80 ou 130 km/);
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
    reply: 'A loja abre às 08h.', links: [{ path: '/contactos/', label: 'Contactar a Luzion' }]
  });
  assert.equal(upstream.target, 'https://ai-gateway.vercel.sh/v1/chat/completions');
  assert.equal(upstream.headers.Authorization, 'Bearer oidc-for-test');
  assert.equal(upstream.request.model, 'google/gemini-2.5-flash');
  assert.equal(upstream.request.reasoning_effort, 'none');
  assert.deepEqual(upstream.request.response_format.json_schema.schema.required, ['reply', 'paths']);
  assert.deepEqual(upstream.request.messages.map(message => message.role), ['system', 'user', 'assistant', 'user']);
  assert.match(upstream.request.messages[0].content, /Mini carro elétrico SX-SQ4/);
  assert.doesNotMatch(upstream.request.messages[0].content, /CONFIDENCIAL|Rascunho privado|original-fornecedor/);
  assert.equal(upstream.request.messages.at(-1).content, 'Quando abrem? O meu email é [email].');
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
  assert.equal((await response.json()).reply, 'A loja abre às 08h.');
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[0].target).hostname, 'ai-gateway.vercel.sh');
  assert.equal(calls[0].headers['x-goog-api-key'], undefined);
  assert.equal(new URL(calls[1].target).hostname, 'generativelanguage.googleapis.com');
  assert.equal(calls[1].headers.Authorization, undefined);
  assert.equal(calls[1].headers['x-goog-api-key'], 'secret-for-test');
});

test('licence questions clarify the document and a possible restriction without an upstream call', async () => {
  const handler = makeHandler({
    loadSite: () => assert.fail('Unexpected catalogue request'), fetchImpl: () => assert.fail('Unexpected provider request')
  });
  const message = 'ola perdi a carta preciso de mais alguma cosa para conduzir o vosso carro';
  const first = await post(handler, { message });
  assert.equal(first.status, 200);
  const { reply } = await first.json();
  assert.match(reply, /complicar as suas deslocações/);
  assert.match(reply, /segunda via/);
  assert.match(reply, /AM abrange os quadriciclos ligeiros/);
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
    loadSite: () => assert.fail('Unexpected catalogue request'), fetchImpl: () => assert.fail('Unexpected provider request')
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
  const handler = makeHandler({ fetchImpl: () => assert.fail('Unexpected provider request') });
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
  assert.equal((await result.json()).reply, 'A loja abre às 08h.');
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

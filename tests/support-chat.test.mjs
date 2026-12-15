import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import { remainingReplyDelay } from '../assets/site/support-chat.mjs';
import { supportEnquiryPath, supportLinkHref } from '../assets/site/support-chat-links.mjs';
import { createSupportAssistant, supportChatHandler } from '../cms/support-chat.mjs';
import { createOfficialLookup } from '../cms/support-chat-sources.mjs';
import { campaignReference, currentCampaignReference } from '../cms/support-chat-knowledge.mjs';
import { commercialFollowUp } from '../cms/support-chat-commercial.mjs';
import { classifyCommercialConsent, recentConversation, sendCommercialReferralNotification, whatsappReplyDelay } from '../cms/whatsapp.mjs';
import { createRenderer } from '../scripts/render-site.mjs';
import { createSalesDispatch,salesClaimFromMessage } from '../cms/sales-dispatch.mjs';

const origin = 'https://luzion.pt';
const send = (res, code, body, type, headers) => res.writeHead(code, { ...headers, 'Content-Type': type }).end(body);
const site = {
  business: { address: 'Braga', hours: 'Segunda a sexta-feira, das 08h às 19h', phone: '+351 924 698 832',
    whatsapp: '351924698832', chatbotWhatsapp: '351932559621', email: 'contacto@example.com' },
  categories: [{ id: 'urban', name: 'Mobilidade Urbana' }],
  publishedProducts: [
    { status: 'published', categoryId: 'urban', slug: 'xiangyuan-sx-sq4', model: 'SX-SQ4', name: 'Mini carro elétrico SX-SQ4',
      price: { mode: 'from', amount: 7995, vatIncluded: true }, specs: { range: 'Até 80 ou 110 km (ficha antiga)' }, specLabels: { range: 'Autonomia' },
      margin: 999, privateNote: 'CONFIDENCIAL', images: [{ src: '/original-fornecedor.jpg' }] },
    { status: 'draft', slug: 'oculto', name: 'Rascunho privado' }
  ]
};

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

const geminiResponse = (reply, context, paths = []) => Response.json({
  candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ reply, context, paths }) }] } }]
});

test('common AM questions reach Gemini with recent conversation and no unsolicited links', async () => {
  const requests = [];
  const assistant = createSupportAssistant({ apiKey: 'secret-for-test', loadSite: async () => site,
    verifyOfficial: async () => { throw new Error('ordinary sales question'); }, fetchImpl: async (_, options) => {
      requests.push(JSON.parse(options.body));
      return geminiResponse('Pode tratar da AM numa escola de condução. É para si? Já escolheu o carro?', {}, ['/produtos/xiangyuan-sx-sq4/']);
    } });
  for (const channel of ['web','whatsapp']) {
    const result = await assistant.answer({headers:{}}, { message: 'E onde tiro essa licença?',
      history:[{role:'user',text:'Tenho 16 anos e quero um carro.'},{role:'model',text:'Já pode tirar a carta AM.'}] }, channel);
    assert.deepEqual(result.links, []);
    assert.equal(result.handoff, undefined);
    assert.equal(result.reply, 'Pode tratar da AM numa escola de condução. É para si?');
  }
  for(const payload of requests) {
    assert.equal(payload.generationConfig.temperature,0.6);
    assert.deepEqual(payload.contents.map(turn=>turn.role),['user','model','user']);
    assert.match(payload.systemInstruction.parts[0].text,/Uma pergunta|uma única pergunta/);
    assert.match(payload.systemInstruction.parts[0].text,/escola perto de ti/);
  }
});

test('WhatsApp pacing and history keep short incoming messages before the same reply', () => {
  assert.equal(whatsappReplyDelay('Resposta curta', 0), 3140);
  assert.equal(whatsappReplyDelay('x'.repeat(500), 0), 5000);
  assert.equal(whatsappReplyDelay('Resposta curta', 1000), 2140);
  assert.equal(whatsappReplyDelay('Resposta curta', 5000), 0);
  assert.deepEqual(recentConversation([
    {direction:'inbound',body:'E o seguro?'},{direction:'outbound',body:'Pode escolher uma vantagem.'},
    {direction:'inbound',body:'É para o meu filho.'},{direction:'inbound',body:'Tenho uma dúvida sobre a reserva.'}
  ]),{history:[{role:'user',text:'Tenho uma dúvida sobre a reserva.\nÉ para o meu filho.'},
    {role:'model',text:'Pode escolher uma vantagem.'}],pending:'E o seguro?'});
});

test('only the homepage mounts the chat with the matching static or CMS API', async () => {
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

test('qualification requires concrete intent and location, with parental support when needed', () => {
  const minor = {minor:true,locality:'Braga'};
  assert.equal(commercialFollowUp('como funciona o financiamento?', {}, {...minor}, []),null);
  const wantsFinance = {...minor};
  assert.equal(commercialFollowUp('quero financiamento',{},wantsFinance,['sou de braga']),null);
  assert.equal(wantsFinance.commercialIntent,'finance');
  assert.equal(commercialFollowUp('a minha mae pode participar',wantsFinance,{...wantsFinance,parentParticipating:true},[]),'financiamento');
  assert.equal(commercialFollowUp('os meus pais nao querem avancar',wantsFinance,{...wantsFinance,parentParticipating:true},[]),null);
  assert.equal(commercialFollowUp('quero falar com uma pessoa',{}, {}, []),'informacao');
  assert.equal(commercialFollowUp('posso falar com os meus pais?',{}, {}, []),null);
});

test('asking about obtaining AM does not turn a missing licence into an existing one', async () => {
  const handler=makeHandler({fetchImpl:async()=>geminiResponse('Pode tratar da AM numa escola de condução.',{licence:'am'})});
  const first=await (await post(handler,{message:'Ainda não tenho carta. Posso tirar a AM?'})).json();
  assert.equal(first.context.licence,'none');
  const followUp=await (await post(handler,{message:'Onde tiro a licença?',context:first.context})).json();
  assert.equal(followUp.context.licence,'none');
  const correction=await (await post(handler,{message:'Já tenho carta AM.',context:first.context})).json();
  assert.equal(correction.context.licence,'am');
});

test('campaign and general microcar questions are grounded without pulling in the three-wheel catalogue', async () => {
  let facts;
  const assistant = createSupportAssistant({ apiKey:'secret-for-test', loadSite:async()=>({...site,publishedProducts:[
    ...site.publishedProducts,{status:'published',slug:'luzion-tres-rodas',name:'Microcarro de três rodas'}]}),
    fetchImpl: async (_,options)=>{
      facts=JSON.parse(JSON.parse(options.body).systemInstruction.parts[1].text);
      return geminiResponse('A reserva é de 2.000 €, com entrega prevista para março. Qual a vantagem que prefere?',{},['/produtos/luzion-tres-rodas/']);
    } });
  const result = await assistant.answer({headers:{}},{message:'Como funciona a reserva de Natal do microcarro?'},'whatsapp');
  assert.equal(facts.commercialProduct.basePriceEur,7995);
  assert.deepEqual(facts.campaignReference,currentCampaignReference());
  assert.equal(facts.products.some(product=>product.path.includes('tres-rodas')),false);
  assert.deepEqual(result.links,[]);
  assert.equal(result.handoff,undefined);
});

test('WhatsApp referral consent accepts clear yes/no, keeps ambiguity pending and resumes other questions', () => {
  assert.equal(classifyCommercialConsent('Sim, pode pedir.'), 'yes');
  assert.equal(classifyCommercialConsent('Não, obrigado.'), 'no');
  assert.equal(classifyCommercialConsent('Ok'), 'ambiguous');
  assert.equal(classifyCommercialConsent('Qual é a autonomia?'), 'topic');
});

test('commercial WhatsApp referral uses a fake provider, records failures and deduplicates retries', async () => {
  const notifications = new Map();
  let sends = 0;
  const service = { async rpc(name, args) {
    if (name === 'luzion_whatsapp_claim_commercial_notification') {
      const current = notifications.get(args.p_inbound);
      if (current) return { data: current.status };
      notifications.set(args.p_inbound, { status: 'sending' });
      return { data: 'claimed' };
    }
    if (name === 'luzion_whatsapp_capture_handoff') return { data: 'crm-test-id' };
    if (name === 'luzion_whatsapp_complete_commercial_notification') {
      const current = notifications.get(args.p_inbound);
      current.status = args.p_status;
      current.errorCode = args.p_error_code;
      return { data: true };
    }
    assert.fail(`Unexpected RPC ${name}`);
  } };
  const settings = { commercialPhone: '351900000000', commercialTemplateName: 'novo_lead_comercial', commercialTemplateLanguage: 'pt_PT' };
  const referral = { interest: 'microcarros elétricos de 4 rodas', model: null };
  const sendTemplate = async (phone, template) => {
    sends += 1;
    assert.equal(phone, settings.commercialPhone);
    assert.deepEqual(template.parameters.slice(2, 4), [referral.interest, 'Não indicado pelo cliente']);
    return 'wamid-test';
  };
  const first = await sendCommercialReferralNotification({ service, settings, sendTemplate, inboundId: 'inbound-accepted',
    phone: '351911111111', name: 'Cliente de teste', referral });
  const retry = await sendCommercialReferralNotification({ service, settings, sendTemplate, inboundId: 'inbound-accepted',
    phone: '351911111111', name: 'Cliente de teste', referral });
  assert.equal(first.sent, true);
  assert.equal(retry.sent, true);
  assert.equal(sends, 1);
  assert.equal(notifications.get('inbound-accepted').status, 'sent');

  const failed = await sendCommercialReferralNotification({ service, settings, sendTemplate: async () => { throw new Error('test only'); },
    inboundId: 'inbound-failed', phone: '351911111111', name: 'Cliente de teste', referral });
  assert.equal(failed.sent, false);
  assert.equal(notifications.get('inbound-failed').status, 'failed');
  assert.equal(notifications.get('inbound-failed').errorCode, 'provider_delivery_failed');
});

test('Marta offers the configured WhatsApp when a visitor asks to continue there', async () => {
  const handler=makeHandler({fetchImpl:()=>assert.fail('The channel request must not depend on AI wording')});
  const response=await post(handler,{message:'Posso falar contigo através do WhatsApp? Seria mais fácil.'});
  assert.equal(response.status,200);
  const answer=await response.json();
  assert.match(answer.reply,/Podes continuar comigo pelo WhatsApp/);
  assert.deepEqual(answer.links,[{path:'https://wa.me/351932559621',label:'Abrir WhatsApp da Luzion'}]);
  assert.equal(supportLinkHref(answer.links[0].path,'/api/support-chat',origin,'351932559621'),answer.links[0].path);
  assert.equal(supportLinkHref('https://wa.me/351999999999','/api/support-chat',origin,'351932559621'),null);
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
  const answer=await response.json();
  assert.equal(answer.reply,'O preço anunciado é desde 7.995 €.');
  assert.deepEqual(answer.links,[]);
  assert.match(upstream.target, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.1-flash-lite:generateContent$/);
  assert.equal(upstream.key, 'secret-for-test');
  const [system, catalogue] = upstream.request.systemInstruction.parts;
  assert.match(system.text, /O teu nome é Marta/);
  assert.match(system.text, /Responde na primeira pessoa, sem te apresentares por iniciativa própria/);
  assert.match(system.text, /Menciona que és a assistente virtual da Luzion apenas quando o cliente perguntar diretamente/);
  assert.match(system.text, /português de Portugal/);
  assert.match(system.text, /reconhece com empatia o impacto concreto da situação/);
  assert.match(system.text, /estiver apenas a desabafar/);
  assert.match(system.text, /condições comerciais atuais comunicadas pela Luzion/);
  assert.match(system.text, /Só recomenda um veículo quando a versão vendida se adequar/);
  assert.match(system.text, /Se nenhum veículo servir, diz claramente que a Luzion não tem uma opção adequada e deixa paths vazio/);
  assert.match(system.text, /factos oficiais verificados/);
  assert.match(system.text, /Nunca assumas que uma pessoa pode conduzir depois de ficar impedida de conduzir/);
  assert.match(system.text, /Nunca solicites documentos, dados bancários/);
  assert.match(system.text, /As notas serviceGuidance descrevem processos gerais/);
  const facts = JSON.parse(catalogue.text);
  assert.deepEqual(facts.campaignReference, currentCampaignReference());
  assert.match(campaignReference.benefits, /primeiro ano de seguro automóvel/);
  assert.match(campaignReference.reservation, /2\.000 €/);
  assert.match(campaignReference.models, /não stock atual/);
  assert.deepEqual(facts.serviceGuidance.map(item => item.topic), [
    'Visitas e test drives', 'Entregas', 'Carregamento sem garagem', 'Inscrição antecipada na carta AM', 'Assistência e peças'
  ]);
  assert.doesNotMatch(JSON.stringify({ products: facts.products, serviceGuidance: facts.serviceGuidance }),
    /1[.,]402[.,]70|1[.,]690|2[.,]000|Trata|A COMPLETAR|A DEFINIR NO CONTRATO/);
  assert.equal(facts.products[0].announcedPrice, 'Desde 7.995 €');
  assert.equal(facts.products[0].vatIncluded, true);
  assert.match(facts.products[0].customerPrice, /^Desde 7995,00\s*€$/);
  assert.match(catalogue.text, /Até 100 km, conforme a configuração Luzion/);
  assert.match(catalogue.text, /Até 100 km/);
  assert.doesNotMatch(catalogue.text, /110 km/);
  assert.doesNotMatch(catalogue.text, /CONFIDENCIAL|Rascunho privado|original-fornecedor|margin/);
  assert.deepEqual(upstream.request.contents.map(turn => turn.role), ['user', 'model', 'user']);
  assert.equal(upstream.request.contents.at(-1).parts[0].text, 'Que preço tem? Escreva para [email] ou ligue [número].');
});

test('Marta only presents the AMD mower version confirmed as available', async () => {
  let upstream;
  const mower = {
    status: 'published', categoryId: 'garden', slug: 'corta-relvas-amd', model: 'R80 / R100 / R120',
    name: 'Corta-relvas telecomandados AMD', shortDescription: 'Série AMD em três larguras de corte.',
    description: 'AMD-R80, AMD-R100 e AMD-R120.', availability: null,
    specs: { cuttingWidth: '800 / 1000 / 1200 mm, conforme o modelo', cuttingHeight: '20–200 mm' },
    specLabels: { cuttingWidth: 'Largura de corte', cuttingHeight: 'Altura de corte' },
    variants: [
      { name: 'AMD-R80', specs: { cuttingWidth: '800 mm' } },
      { name: 'AMD-R100', specs: { cuttingWidth: '1000 mm' } },
      { name: 'AMD-R120', specs: { cuttingWidth: '1200 mm' } }
    ], price: { mode: 'quote' }
  };
  const handler = makeHandler({ loadSite: async () => ({ ...site,
    categories: [...site.categories, { id: 'garden', name: 'Jardinagem e Manutenção' }],
    publishedProducts: [...site.publishedProducts.filter(product => product.status === 'published'), mower]
  }), fetchImpl: async (_target, options) => {
    upstream = JSON.parse(options.body);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [
      { text: JSON.stringify({ reply: 'Só temos disponível a versão de 1,20 m.', paths: [] }) }
    ] } }] });
  } });
  const response = await post(handler, { message: 'Que versões do corta-mato têm disponíveis?' });
  assert.equal(response.status, 200);
  const facts = JSON.parse(upstream.systemInstruction.parts[1].text);
  const mowerFacts = facts.products.find(product => product.path === '/produtos/corta-relvas-amd/');
  assert.equal(mowerFacts.model, 'AMD-R120');
  assert.match(mowerFacts.availability, /Só está disponível a versão AMD-R120/);
  assert.deepEqual(mowerFacts.availableVariants, ['AMD-R120 — largura de corte de 1,20 m']);
  assert.deepEqual(mowerFacts.unavailableVariants, ['AMD-R80 — 0,80 m (indisponível)', 'AMD-R100 — 1,00 m (indisponível)']);
  assert.deepEqual(mowerFacts.specifications.find(([label]) => label === 'Largura de corte'), ['Largura de corte', '1.200 mm (1,20 m)']);
  assert.doesNotMatch(JSON.stringify(mowerFacts), /800 mm|1000 mm|R80 \/ R100 \/ R120/);

});

test('seasonal campaign reference expires instead of advertising stale conditions', () => {
  assert.equal(currentCampaignReference(new Date('2026-12-14T12:00:00Z')), null);
  assert.match(currentCampaignReference(new Date('2026-12-15T12:00:00Z')).period, /15\/01\/2027/);
  assert.equal(currentCampaignReference(new Date('2027-01-16T12:00:00Z')), null);
});

test('WhatsApp receives the same reviewed service guidance', async () => {
  let upstream;
  const assistant = createSupportAssistant({ apiKey: 'secret-for-test', loadSite: async () => site,
    verifyOfficial: async () => null, fetchImpl: async (_target, options) => {
      upstream = JSON.parse(options.body);
      return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [
        { text: JSON.stringify({ reply: 'A equipa confirma as opções de carregamento compatíveis com o modelo.', paths: [] }) }
      ] } }] });
    } });
  const response = await assistant.answer({ headers: {} }, { message: 'Como funciona o carregamento sem garagem?' }, 'whatsapp');
  assert.match(response.reply, /A equipa confirma/);
  const facts = JSON.parse(upstream.systemInstruction.parts[1].text);
  assert.equal(facts.serviceGuidance.find(item => item.topic === 'Carregamento sem garagem')?.guidance.includes('catálogo publicado'), true);
  assert.match(upstream.systemInstruction.parts[0].text, /Canal WhatsApp/);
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

test('Marta retries an invalid second-turn context with a clean current turn and confirmed facts', async () => {
  const calls = [];
  const assistant = createSupportAssistant({ apiKey: 'secret-for-test', loadSite: async () => site,
    fetchImpl: async (_, options) => {
      const body = JSON.parse(options.body);
      calls.push(body);
      if (calls.length === 1) return Response.json({ error: {
        status: 'INVALID_ARGUMENT', message: 'sensitive diagnostic example'
      } }, { status: 400 });
      return geminiResponse('Compreendo o seu entusiasmo! O carro começa nos 7.995 €. Preferes pronto pagamento ou financiamento?');
    } });
  const reply = await assistant.answer({ headers: {} }, {
    message: 'Sou de Santarém mas já tenho carta',
    history: [null, { role: 'model', text: 'Resposta sem pergunta' },
      { role: 'user', text: 'Marta quero o carro' }, { role: 'user', text: 'Marta quero o carro' },
      { role: 'model', text: 'De onde és?' }, { role: 'model', text: null }]
  }, 'whatsapp');
  assert.deepEqual(calls.map(call => call.contents.map(turn => turn.role)), [['user', 'model', 'user'], ['user']]);
  assert.equal(calls[0].contents[1].parts[0].text, 'De onde és?');
  const facts = JSON.parse(calls[1].systemInstruction.parts[1].text);
  assert.equal(facts.customerContext.locality, 'Santarém');
  assert.equal(facts.customerContext.licence, 'held');
  assert.equal(calls[1].generationConfig.temperature, 0.6);
  assert.match(reply.reply, /^O carro começa nos 7\.995 €\. Preferes/);
  assert.equal(reply.handoff, undefined);
});

test('three sales turns recover when Gemini is unavailable and keep the confirmed payment choice', async () => {
  const handler = makeHandler({ fetchImpl: async () => Response.json({
    error: { status: 'UNAVAILABLE' }
  }, { status: 503 }) });
  const history=[];
  let context;
  for (const [message, expected] of [
    ['Marta quero o carro', /7\.995 €.*De onde és/],
    ['Sou de Santarém mas já tenho carta', /7\.995 €.*Preferes pronto pagamento ou financiamento/],
    ['Prefiro pronto pagamento', /A pronto pagamento.*7\.995 €/]
  ]) {
    const response=await post(handler,{message,history,context});
    assert.equal(response.status,200);
    const answer=await response.json();
    assert.match(answer.reply,expected);
    assert.ok((answer.reply.match(/\?/g) || []).length <= 1);
    assert.deepEqual(answer.links,[]);
    history.push({role:'user',text:message},{role:'model',text:answer.reply});
    context=answer.context;
  }
  assert.equal(context.payment,'cash');
  assert.equal(context.licence,'held');
  assert.equal(context.locality,'Santarém');
});


function commercialAssistant(...answers) {
  return createSupportAssistant({
    apiKey: 'secret-for-test', loadSite: async () => site,
    now: () => new Date('2026-12-20T12:00:00Z'),
    verifyOfficial: async () => { throw new Error('unexpected legal lookup'); },
    fetchImpl: async () => {
      assert.ok(answers.length, 'unexpected provider request');
      const [reply, context] = answers.shift();
      return geminiResponse(reply, context || {});
    }
  });
}

function salesConversation(assistant, channel, context) {
  const history = [];
  return async message => {
    const answer = await assistant.answer({ headers: {} }, { message, history, context }, channel);
    history.push({ role: 'user', text: message }, { role: 'model', text: answer.reply });
    context = answer.context;
    return answer;
  };
}

test('campaign remembers an AM preference after locality and never adds free delivery', async () => {
  for (const channel of ['web', 'whatsapp']) {
    const say = salesConversation(commercialAssistant(
      ['A disponibilidade depende da campanha. De onde és?'],
      ['Só podes escolher uma vantagem. Por seres de Caldas da Rainha, a entrega em Portugal continental está incluída. Qual a vantagem que preferes?'],
      ['Ficas com a carta AM e ainda tens transporte incluído.', { campaignBenefit: 'delivery' }],
      ['Sim, podes ter a carta AM, a entrega gratuita e o seguro.']
    ), channel);
    const interest = await say('Na campanha, gostava da oferta da carta AM.');
    assert.equal(interest.context.campaignBenefit, 'licence');
    assert.equal(interest.context.campaignBenefitConfirmed, false);
    const locality = await say('Caldas da Rainha');
    assert.equal(locality.context.locality, 'Caldas da Rainha');
    assert.match(locality.reply, /apenas uma vantagem.*licença AM.*Queres manter essa opção\?/);
    assert.doesNotMatch(locality.reply, /entrega em Portugal continental|está incluída/);
    assert.equal((locality.reply.match(/uma vantagem/g) || []).length, 1);
    const choice = await say('Sim');
    assert.equal(choice.context.campaignBenefit, 'licence');
    assert.equal(choice.context.campaignBenefitConfirmed, true);
    assert.doesNotMatch(choice.reply, /transporte incluído|manter essa opção/);
    const combination = await say('Posso acumular as duas ofertas?');
    assert.match(combination.reply, /apenas uma vantagem/);
    assert.doesNotMatch(combination.reply, /entrega gratuita|seguro/);
  }
});

test('the current campaign lists all three offers as alternatives with a single reservation', async () => {
  const say = salesConversation(commercialAssistant(
    ['A reserva de 2.000 € é para março e inclui licença AM, entrega gratuita e seguro.']
  ), 'web');
  const answer = await say('O que está incluído na reserva da campanha?');
  assert.match(answer.reply, /2\.000 €.*março.*apenas uma vantagem.*licença AM.*entrega gratuita.*ou o primeiro ano de seguro/);
});

test('explicit adult age wins over stale or generated minor data on later turns', async () => {
  for (const channel of ['web', 'whatsapp']) {
    const say = salesConversation(commercialAssistant(
      ['Como já tens 18 anos, não precisas dos pais. Podes tirar a carta AM.', { minor: true, parentParticipating: true }],
      ['Podes pedir uma simulação de financiamento. Um encarregado de educação pode acompanhar-te.', { minor: true, parentParticipating: true }]
    ), channel, { minor: true, parentParticipating: true });
    const first = await say('Tenho 18 anos e quero um carro.');
    assert.equal(first.reply, 'Podes tirar a carta AM.');
    assert.equal(first.context.minor, false);
    const next = await say('Como funciona o financiamento?');
    assert.equal(next.reply, 'Podes pedir uma simulação de financiamento.');
    assert.equal(next.context.minor, false);
    assert.equal(next.context.parentParticipating, undefined);
  }
});

test('a different wording of a recent qualification question is suppressed', async () => {
  const say = salesConversation(commercialAssistant(
    ['O carro começa nos 7.995 €. De onde és?'],
    ['A autonomia anunciada é de até 100 km. Em que zona moras?']
  ), 'whatsapp');
  assert.match((await say('Quero saber mais sobre o carro.')).reply, /De onde és\?/);
  assert.equal((await say('E qual é a autonomia?')).reply, 'A autonomia anunciada é de até 100 km.');
});

test('qualified buyers get a proposed call once and an accepted call uses the existing handoff', async () => {
  for (const channel of ['web', 'whatsapp']) {
    const say = salesConversation(commercialAssistant(
      ['O carro começa nos 7.995 €. De onde és?'],
      ['O microcarro parte dos 7.995 €. Preferes pronto pagamento ou financiamento?'],
      ['A pronto pagamento, começa nos 7.995 €. A reserva de 2.000 € garante a entrega prevista para março. Queres pagar a pronto ou financiar?'],
      ['Combinado.', {}],
      ['A autonomia anunciada é de até 100 km. Queres fazer uma chamada?']
    ), channel);
    await say('Quero o carro. Tenho 18 anos e já tenho carta.');
    await say('Santarém');
    const close = await say('Prefiro pronto pagamento.');
    assert.match(close.reply, /7\.995 €.*entrega prevista para março.*equipa te ligue/);
    assert.doesNotMatch(close.reply, /garante a entrega/);
    assert.equal(close.handoff, undefined);
    assert.deepEqual(close.links, []);
    const accepted = await say('Sim');
    if (channel === 'whatsapp') {
      assert.equal(accepted.handoff.type, 'informacao');
      assert.match(accepted.reply, /A que horas/);
    } else {
      assert.match(accepted.links[0].path, /contactos/);
    }
    const later = await say('E quanto à autonomia?');
    assert.equal(later.reply, 'A autonomia anunciada é de até 100 km.');
  }
});


test('short acknowledgements after a callback confirmation do not call the model or repeat the appointment', async () => {
  const assistant=createSupportAssistant({apiKey:'test-only',loadSite:async()=>site,
    fetchImpl:async()=>{throw new Error('Gemini must not be called for a final acknowledgement');}});
  for(const channel of ['web','whatsapp'])for(const message of ['Ok','Obrigado','Tá bem','👍']) {
    const result=await assistant.answer({headers:{}},{message,history:[
      {role:'user',text:'Podem ligar-me depois das 12h?'},
      {role:'model',text:'A equipa da Luzion vai ligar-te a partir das 12h.'}
    ]},channel);
    assert.equal(result.reply,'Combinado! Até já.');
    assert.equal(result.salesContact,undefined);
  }
});

test('commercial alerts use a direct button, fall back on the Meta window error and record uncertainty', async () => {
  const leadId='d5d9dfee-636d-4c48-b81b-53276eb37b78';
  const agents=['d5d9dfee-636d-4c48-b81b-53276eb37b79','d5d9dfee-636d-4c48-b81b-53276eb37b80'];
  let pending=agents.map((agentId,index)=>({lead_id:leadId,agent_id:agentId,to:'+35190000000'+index,direct:true,
    zone:'Braga',availability:'depois das 12h',age:18,licence:'am',payment:'finance',benefit:'insurance'}));
  const attempts=[],finished=[];
  const dispatcher=createSalesDispatch({publicOrigin:'https://luzion.pt',
    service:{rpc:async(name,params)=>{
      if(name==='luzion_sales_take_alerts'){
        const data=pending;pending=[];return {data};
      }
      finished.push(params);return {data:null};
    }},
    settings:{salesLeadTemplateName:'luzion_lead_equipa'},
    transport:{available:true,sendPayload:async(phone,payload)=>{
      attempts.push({phone,payload});
      if(phone.endsWith('1'))throw new TypeError('timeout');
      if(payload.type==='interactive')throw Object.assign(new Error('outside window',{cause:400}),{metaCode:131047});
      return 'wamid.sent';
    }}});
  assert.deepEqual(await dispatcher.flush({leadId}),{sent:1,failed:1});
  assert.deepEqual(await dispatcher.flush({leadId}),{sent:0,failed:0});
  assert.equal(attempts.length,3);
  const template=attempts.find(attempt=>attempt.payload.type==='template').payload.template;
  assert.equal(template.components[0].parameters.length,8);
  assert.equal(template.components[0].parameters[6].text,'depois das 12h');
  const payload=template.components[1].parameters[0].payload;
  assert.deepEqual(salesClaimFromMessage({type:'button',button:{payload}}),{leadId,agentId:agents[0]});
  assert.equal(finished.find(row=>row.p_agent===agents[0]).p_external,'wamid.sent');
  assert.equal(finished.find(row=>row.p_agent===agents[1]).p_uncertain,true);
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
  const answer=await response.json();
  assert.equal(answer.reply,'A loja abre às 08h.');
  assert.deepEqual(answer.links,[]);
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

test('Marta discloses her name alone unless asked whether the service is virtual', async () => {
  const handler = makeHandler({ fetchImpl: () => assert.fail('Unexpected provider request') });
  const nameQuestions = [
    ['Como se chama?', 'Sou a Marta.'],
    ['Com quem estou a falar?', 'Sou a Marta.'],
    ['What is your name?', 'I’m Marta.'],
    ['¿Cómo se llama?', 'Soy Marta.']
  ];
  for (const [message, expected] of nameQuestions) {
    const response = await post(handler, { message });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).reply, expected);
  }
  for (const message of ['És humana?', 'A Marta é uma assistente virtual?', 'Estou a falar com uma pessoa?']) {
    const response = await post(handler, { message });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).reply, 'Sou a Marta, assistente virtual da Luzion.');
  }
  const response = await post(handler, { message: 'Hello! Are you human?' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).reply, 'I’m Marta, Luzion’s virtual assistant.');
});

test('an unsolicited role introduction is omitted without losing the customer answer', async () => {
  const handler = makeHandler({ fetchImpl: async () => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({
      reply: 'Olá! Sou a Marta, assistente virtual da Luzion. A nossa loja está aberta das 08h às 19h.',
      paths: []
    }) }] } }]
  }) });
  const response = await post(handler, { message: 'Qual é o horário da loja?' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).reply, 'A nossa loja está aberta das 08h às 19h.');
});

test('website supplies the secure contact form only at an actionable step', async () => {
  const handler=makeHandler({fetchImpl:async()=>geminiResponse('Posso ajudar com as condições. Em que zona está?')});
  const finance=await (await post(handler,{message:'Como funciona o financiamento?'})).json();
  assert.deepEqual(finance.links,[]);
  const human=await (await post(handler,{message:'Quero falar com uma pessoa sobre financiamento.'})).json();
  assert.equal(human.links[0].path,supportEnquiryPath('informacao'));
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
  assert.deepEqual(result.context, { language: 'fr', product: 'xiangyuan-sx-sq4', dailyKm: 30, road: 'urban', budget: 6000 });
  assert.match(payloads[0].products[0].customerPrice, /^1230,00\s*€$/);
  assert.match(payloads[0].products[0].businessPrice, /^1000,00\s*€$/);
  amount = 2000;
  assert.equal((await post(handler, { message: 'Et le prix maintenant ?', context: result.context })).status, 200);
  assert.match(payloads[1].products[0].customerPrice, /^2460,00\s*€$/);
  assert.doesNotMatch(JSON.stringify(payloads[1].customerContext), /private|912345678|oculto/);
});

test('a catalogue outage keeps the general commercial facts available to Gemini', async () => {
  let facts;
  const handler=makeHandler({loadSite:async()=>{throw new Error('Database unavailable');},fetchImpl:async(_,options)=>{
    facts=JSON.parse(JSON.parse(options.body).systemInstruction.parts[1].text);
    return geminiResponse('O preço de referência começa nos 7.995 €.');
  }});
  assert.equal((await post(handler,{message:'Quanto custa o carro?'})).status,200);
  assert.equal(facts.commercialProduct.basePriceEur,7995);
  assert.deepEqual(facts.products,[]);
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
  assert.equal((await response.json()).reply, 'A loja abre às 08h.');
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[0].target).hostname, 'ai-gateway.vercel.sh');
  assert.equal(calls[0].headers['x-goog-api-key'], undefined);
  assert.equal(new URL(calls[1].target).hostname, 'generativelanguage.googleapis.com');
  assert.equal(calls[1].headers.Authorization, undefined);
  assert.equal(calls[1].headers['x-goog-api-key'], 'secret-for-test');
});

test('a Gateway timeout followed by a direct Gemini timeout keeps the sales conversation moving', async t => {
  const logger=t.mock.method(console,'warn',()=>{});
  const attempts=[];
  const handler=makeHandler({getGatewayToken:()=> 'isolated-gateway',fetchImpl:async url=>{
    attempts.push(new URL(url).hostname);
    throw new DOMException('private upstream details', 'TimeoutError');
  }});
  const response=await post(handler,{
    message:'Sou de Santarém mas já tenho carta',
    history:[{role:'user',text:'Marta quero o carro'},{role:'model',text:'De onde és?'}]
  });
  assert.equal(response.status,200);
  const answer=await response.json();
  assert.match(answer.reply,/7\.995 €.*Preferes pronto pagamento ou financiamento/);
  assert.equal(answer.context.licence,'held');
  assert.equal(answer.context.locality,'Santarém');
  assert.deepEqual(attempts,['ai-gateway.vercel.sh','generativelanguage.googleapis.com']);
  const logs=logger.mock.calls.map(call=>call.arguments);
  assert.equal(logs.filter(([event,details])=>event==='Marta provider attempt failed' && details.stage==='timeout').length,2);
  assert.doesNotMatch(JSON.stringify(logs),/private upstream details|isolated-gateway|Santarém/);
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

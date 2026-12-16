import { createHash } from 'node:crypto';
import { catalogueCard } from '../assets/site/product-card.mjs';
import { publicProductSlug, supportEnquiryPath, supportWhatsAppHref } from '../assets/site/support-chat-links.mjs';
import { xiangyuanSpecSheet } from '../data/xiangyuan-spec-sheets.mjs';
import { withVat, withoutVat } from './admin.ui.mjs';
import { contextSchema, conversationLanguage, identityReply,
  legalHandoff, normaliseQuestion, omitVirtualIntroduction, replyLanguageInstruction, supportInstructions, validatedContext } from './support-chat-policy.mjs';
import { createOfficialLookup } from './support-chat-sources.mjs';
import { commercialProduct, currentCampaignReference, serviceGuidance, supportProductAvailability } from './support-chat-knowledge.mjs';
import { acceptedCommercialClose, commercialAcknowledgement, commercialConversation, commercialFallback, commercialFollowUp, commercialReplyGuard, commercialTurn, explicitHumanRequest, preferredCallTime, wantsTestDrive, withoutParentReferences, withoutRepeatedReply } from './support-chat-commercial.mjs';

const DEFAULT_MODEL = 'gemini-3.1-flash-lite';
const DEFAULT_GATEWAY_MODEL = 'google/gemini-2.5-flash';
const SECONDARY_MODELS = new Map([
  [DEFAULT_MODEL, 'gemini-3.5-flash-lite'],
  ['gemini-3.6-flash', 'gemini-3.8-flash'],
  ['gemini-3.8-flash', 'gemini-3.6-flash']
]);
const THINKING_LEVELS = new Map([
  ['gemini-3.6-flash', 'MINIMAL'],
  ['gemini-3.8-flash', 'LOW']
]);
const TEMPORARY_GEMINI_STATUS = new Set([429, 500, 502, 503, 504]);
export const MAX_QUESTION = 700;
export const MAX_REPLY = 1400;
export const MAX_HISTORY_TURNS = 12;
const MAX_BODY_BYTES = 32 * 1024;
const LICENCE_QUESTION = 'Perdeu o documento ou ficou impedido de conduzir?';
const MOTORWAY_ACCESS = 'O artigo 72.º do Código da Estrada proíbe a circulação de quadriciclos em autoestrada.';
const euro = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });

const responseSchema = {
  type: 'object',
  properties: { reply: { type: 'string' }, paths: { type: 'array', items: { type: 'string' }, maxItems: 2 }, context: contextSchema },
  required: ['reply', 'paths'], additionalProperties: false
};

const boundedText = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

export function redact(text) {
  return text.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')
    .replace(/\bPT50(?:[ -]?\d){21}\b/gi, '[IBAN]')
    .replace(/(?<![\p{L}\p{N}])\+?\d(?:[ .()-]?\d){8,14}(?!\d)/gu, '[número]');
}

export function cleanConversationHistory(history) {
  const turns = [];
  if (!Array.isArray(history)) return turns;
  for (const turn of history.slice(-MAX_HISTORY_TURNS * 3)) {
    if (turn?.role !== 'user' && turn?.role !== 'model') continue;
    const limit = turn.role === 'user' ? MAX_QUESTION : MAX_REPLY;
    const text = redact(boundedText(turn.text, limit)).trim().slice(0, limit);
    if (!text) continue;
    const last = turns.at(-1);
    if (last?.role === turn.role) {
      if (last.text !== text) last.text = boundedText(last.text + '\n' + text, limit);
    } else if (last || turn.role === 'user') {
      turns.push({ role: turn.role, text });
    }
  }
  if (turns.at(-1)?.role === 'user') turns.pop();
  return turns.slice(-MAX_HISTORY_TURNS);
}

function parseConversation(body) {
  const { message, history } = body || {};
  if (typeof message !== 'string' || !message.trim() || message.length > MAX_QUESTION) return null;
  return [...cleanConversationHistory(history).map(({ role, text }) => ({ role, parts: [{ text }] })),
    { role: 'user', parts: [{ text: redact(message.trim()).slice(0, MAX_QUESTION) }] }];
}

function motorwayRequirement(text) {
  const cityOnly = /\b(?:so|apenas) (?:(?:faco|percorro|preciso de fazer|ando|circulo)\b[^.!?]{0,45} )?(?:na|em) cidade\b/.test(text);
  const excludesMotorway = /\b(?:(?:sem|evito|evitar|fora da|fora de) (?:a |as )?|nao (?:uso|ando|circulo|vou|faco|passo|preciso) (?:(?:em|na|pela|a|de|da) )?)auto[\s-]*estradas?\b/.test(text);
  if (cityOnly || excludesMotorway) return false;
  if (/\b(?:without (?:a |the )?(?:motorway|highway)|city only|sin autopista|sans autoroute)\b/.test(text)) return false;
  const road = /\bauto[\s-]*estradas?\b|\b(?:na|pela|para a) a\d{1,2}\b/.test(text);
  if (/\b(?:motorways?|highways?|autoroutes?|autopistas?)\b/.test(text)) return true;
  const use = /\b(?:percorr\w*|faco|fazer|conduz\w*|circul\w*|viaj\w*|uso|posso|trajeto|percurso|desloc\w*|velocidade|minim[ao]|diari\w*|por dia|ao dia|todos os dias|carros?|veiculos?|microcarros?|quadriciclos?|modelos?|andar|serve|da para)\b/.test(text);
  const shortAnswer = /^(?:(?:sobretudo |principalmente )?(?:em|na|pela) )?auto[\s-]*estradas?[?!.]*$/.test(text);
  return road && (use || shortAnswer) ? true : undefined;
}

async function motorwayReply(contents, context, language, verifyOfficial) {
  const text = normaliseQuestion(contents.at(-1).parts[0].text);
  const required = motorwayRequirement(text);
  if (required === false) return null;

  const asksMinimum = /\b(?:(?:velocidade|limite) minim[ao]|minim[ao] de (?:velocidade|circulacao)|minimum speed|vitesse minimale|velocidad minima)\b/.test(text);
  const checksNumber = /^(?:(?:e|entao e|nao (?:era|e)|wasn.t it|isn.t it|n.etait-ce pas|no era) (?:de )?)?\d{2,3}\s*(?:km\s*\/\s*h)?\s*[?!.]*$/.test(text);
  const asksAboutFit = /\b(?:autonomia|baterias?|carreg\w*|modelos?|outra (?:opcao|solucao)|outro (?:veiculo|carro)|alternativas?|recomend\w*|aconselh\w*|suger\w*|serv(?:e|iria)|da para|troco|another (?:model|car|option)|charging|battery|range|autonomie|autre modele|autre option|test[- ]drive|experimentar)\b|^(?:e (?:o|a|os|as) |what about (?:the )?|et (?:le|la|les) |y (?:el|la|los|las) )(?:[a-z-]+\s*\d+|scooters?|motas?|microcarros?|carros?|quadriciclos?|triciclos?|cars?|voitures?|coches?)\s*[?!.]*$/.test(text);
  if (!required && !asksMinimum && !checksNumber && !asksAboutFit) return null;

  let trip = required ? text : '';
  for (let index = contents.length - 3; !trip && index >= 0; index -= 2) {
    const previous = normaliseQuestion(contents[index].parts[0].text);
    const previousRequirement = motorwayRequirement(previous);
    if (previousRequirement === false) return null;
    if (previousRequirement) trip = previous;
    const reply = contents[index + 1].parts[0].text;
    if (!trip && reply.includes(MOTORWAY_ACCESS)) trip = normaliseQuestion(reply);
  }
  if (!trip && context.road !== 'motorway') return null;

  const dailyDistance = trip.match(/\b(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:km|quilometros?)\s+(?:diari[oa]s?|por dia|ao dia|a day|daily|per day|al dia|par jour)\b/)?.[1] || context.dailyKm;
  const replies = {
    pt: [`A Luzion não tem um veículo adequado para ${dailyDistance ? `${dailyDistance} km por dia em autoestrada` : 'esse percurso em autoestrada'}.`, MOTORWAY_ACCESS, 'Se se refere à velocidade mínima de circulação em autoestrada, a regra geral é de 50 km/h.'],
    en: [`Luzion does not have a suitable vehicle for ${dailyDistance ? `${dailyDistance} km a day on the motorway` : 'that motorway journey'}.`, 'Portuguese road law prohibits quadricycles on motorways (Article 72 of the Highway Code).', 'If you mean the general minimum speed while driving on a motorway, it is 50 km/h.'],
    es: [`Luzion no tiene un vehículo adecuado para ${dailyDistance ? `recorrer ${dailyDistance} km diarios por autopista` : 'ese trayecto por autopista'}.`, 'El artículo 72 del Código de Circulación portugués prohíbe el acceso de cuadriciclos a las autopistas.', 'Si se refiere a la velocidad mínima general de circulación en autopista, es de 50 km/h.'],
    fr: [`Luzion n’a pas de véhicule adapté à ${dailyDistance ? `${dailyDistance} km par jour sur autoroute` : 'ce trajet sur autoroute'}.`, 'L’article 72 du Code de la route portugais interdit la circulation des quadricycles sur autoroute.', 'Si vous parlez de la vitesse minimale générale sur autoroute, elle est de 50 km/h.']
  };
  const [noMatch, access, minimum] = replies[language] || replies.pt;
  const includeMinimum = asksMinimum || checksNumber;
  const [verifiedAccess, verifiedMinimum] = await Promise.all([
    verifyOfficial('motorway'), includeMinimum ? verifyOfficial('motorwayMinimum') : null
  ]);
  const memory = validatedContext({ ...context, language, road: 'motorway', ...(dailyDistance && { dailyKm: Number(String(dailyDistance).replace(',', '.')) }) });
  return { reply: [verifiedMinimum && minimum, verifiedAccess && access, noMatch].filter(Boolean).join(' '), links: [], context: memory };
}

async function licenceReply(contents, language, verifyOfficial) {
  const text = normaliseQuestion(contents.at(-1).parts[0].text);
  const clarifying = contents.at(-2)?.parts[0].text.endsWith(LICENCE_QUESTION);
  const restriction = /\b(?:inibi(?:cao|do|da)|proib(?:icao|ido|ida)|impedid[ao]) de conduzir\b|\bcarta(?: de conducao)?(?: foi| esta)? (?:suspensa|apreendida|cassada|retirada)\b|\b(?:suspensao|cassacao|apreensao|retirada) da carta\b/.test(text)
    || (clarifying && /\b(?:suspensa|cassada|retirada|apreendid[ao]|retid[ao]|inibid[ao]|impedid[ao])\b/.test(text));
  const lostLicence = /\b(?:perdi|fiquei sem|extraviei|roubaram(?:[ -]me)?) (?:(?:a|minha) ){0,2}carta\b|\bcarta(?: de conducao)?(?: foi)? (?:perdida|roubada|extraviada)\b/.test(text);
  const lostDocument = clarifying && /\b(?:so|apenas|perdi) (?:perdi )?(?:o |a )?(?:documento|carta fisica)\b/.test(text);
  if (!restriction && !lostLicence && !lostDocument) return null;

  if (language !== 'pt') return legalHandoff(language);
  const [am, officialDuplicate] = await Promise.all([verifyOfficial('licence'), restriction ? null : verifyOfficial('duplicate')]);
  const category = am ? 'A carta AM abrange os quadriciclos ligeiros em Portugal.' : '';
  if (restriction) return {
    reply: ['Percebo como isto pode complicar as suas deslocações.', category, 'Se ficou impedido de conduzir, confirme com o IMT ou com a entidade responsável quais as categorias abrangidas antes de conduzir.'].filter(Boolean).join(' '),
    links: []
  };

  const duplicate = officialDuplicate ? 'Se perdeu o documento físico e mantém a habilitação válida, pode pedir uma segunda via e confirmar com o IMT o comprovativo aceite antes de conduzir.'
    : 'Confirme com o IMT a sua habilitação e o comprovativo aceite antes de conduzir.';
  return {
    reply: ['Percebo como ficar sem carta pode complicar as suas deslocações.', duplicate, category, !lostDocument && LICENCE_QUESTION].filter(Boolean).join(' '),
    links: []
  };
}

function publicFacts({ business, categories, publishedProducts, specificationLabels }, topic, productSlug, wantsLinks, campaign) {
  const links = wantsLinks ? new Map([['/produtos/', 'Ver catálogo']]) : new Map();
  const products = [];
  for (const product of publishedProducts) {
    if (product.status !== 'published' || !publicProductSlug(product.slug)) continue;
    const isPrimary = ['luzion-microcarro-eletrico', 'xiangyuan-sx-sq4'].includes(product.slug);
    if (!isPrimary && product.slug !== productSlug && !topic?.test(normaliseQuestion(
      [product.slug, product.name, product.model, product.subcategory].join(' ')))) continue;
    const card = catalogueCard(product);
    if (wantsLinks) links.set(card.url, card.name);
    const confirmedAvailability = supportProductAvailability[product.slug];
    const labels = product.specLabels || specificationLabels?.[product.categoryId] || {};
    const sheet = xiangyuanSpecSheet(product);
    const specifications = Object.entries(product.specs || {}).filter(([key, value]) => labels[key] && typeof value === 'string'
      && !(confirmedAvailability && key === 'cuttingWidth'))
      .map(([key, value]) => [boundedText(labels[key], 80), boundedText(key === 'range' && sheet?.range === 'Até 100 km'
        ? 'Até 100 km, conforme a configuração Luzion' : value, 220)]);
    if (confirmedAvailability) specifications.push(['Largura de corte', confirmedAvailability.cuttingWidth]);
    const price = product.price || {};
    const amount = price.amount == null ? NaN : Number(price.amount);
    const confirmedPrice = ['fixed', 'from', 'promotion'].includes(price.mode) && Number.isFinite(amount) && amount >= 0
      && typeof price.vatIncluded === 'boolean';
    const formattedPrice = value => `${price.mode === 'from' ? 'Desde ' : ''}${euro.format(value)}`;
    products.push({
      name: boundedText(card.name, 140), model: boundedText(confirmedAvailability?.model || product.model, 80), path: card.url,
      category: boundedText(categories.find(category => category.id === product.categoryId)?.name, 100),
      description: boundedText(confirmedAvailability ? 'Corta-relvas telecomandado AMD-R120, disponível com largura de corte de 1,20 m.' : card.description, 320), announcedPrice: card.price, priceMode: price.mode || 'quote',
      vatIncluded: typeof price.vatIncluded === 'boolean' ? price.vatIncluded : null,
      customerPrice: confirmedPrice ? formattedPrice(price.vatIncluded ? amount : withVat(amount)) : null,
      businessPrice: confirmedPrice ? formattedPrice(price.vatIncluded ? withoutVat(amount) : amount) : null,
      availability: boundedText(confirmedAvailability?.availability || product.availability, 220) || null,
      ...(confirmedAvailability && { availableVariants: confirmedAvailability.availableVariants,
        unavailableVariants: confirmedAvailability.unavailableVariants }),
      applications: (Array.isArray(product.applications) ? product.applications : []).map(value => boundedText(value, 120)).filter(Boolean).slice(0, 6),
      specifications
    });
  }
  return { links, facts: { shop: { address: business.address, hours: business.hours, phone: business.phone,
    whatsapp: supportWhatsAppHref(business.chatbotWhatsapp), email: business.email },
    commercialProduct, usefulPages: Object.fromEntries(links), serviceGuidance,
    campaignReference: campaign, products } };
}

function readReply(output, links, context, products) {
  const text = typeof output === 'string' ? output.trim() : '';
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  let parsed;
  try {
    parsed = JSON.parse(fenced ? fenced[1] : text || '{}');
  } catch {
    throw new ChatProviderError('invalid_reply_json');
  }
  const copy = typeof parsed?.reply === 'string' ? omitVirtualIntroduction(parsed.reply.trim()) : '';
  const informal = context.language === 'pt' ? copy
    .replace(/^(?:compreendo o seu entusiasmo|fico feliz em saber do seu interesse|tive um problema ao preparar a resposta)[.!?]+\s*/iu, '')
    .replace(/qual [ée] a sua zona, por favor\?/giu, 'De onde és?') : copy;
  const reply = informal
    ? boundedText(informal.replace(/https?:\/\/[^\s)<>]+/gi, '')
      .split(/(?<=[.!?])\s+/u).filter((sentence, index, sentences) =>
        !sentence.endsWith('?') || !sentences.slice(0, index).some(previous => previous.endsWith('?'))).join(' ').trim(), MAX_REPLY) : '';
  if (!reply) throw new ChatProviderError('empty_reply');
  const paths = Array.isArray(parsed.paths) ? [...new Set(parsed.paths.map(path => path === '/contactos/' ? supportEnquiryPath('informacao') : path))]
    .filter(path => links.has(path)).slice(0, 2) : [];
  const productPaths = new Set(products.map(product => product.path));
  const memory = validatedContext({ ...context, ...validatedContext(parsed.context, productPaths) }, productPaths);
  return { reply, links: paths.map(path => ({ path, label: links.get(path) })), ...(Object.keys(memory).length && { context: memory }) };
}

function rememberedProduct(publishedProducts, contents, context) {
  for (let index = contents.length - 1; index >= 0; index -= 2) {
    const text = ` ${normaliseQuestion(contents[index].parts[0].text).replace(/[^a-z0-9]+/g, ' ')} `;
    const matches = publishedProducts.filter(product => product.status === 'published' && publicProductSlug(product.slug)
      && [product.slug, product.name, product.model].some(value => {
        const key = typeof value === 'string' ? normaliseQuestion(value).replace(/[^a-z0-9]+/g, ' ').trim() : '';
        return key.length >= 3 && text.includes(` ${key} `);
      }));
    if (matches.length) return matches.length === 1 ? matches[0].slug : undefined;
  }
  return publishedProducts.find(product => product.status === 'published' && product.slug === context.product)?.slug;
}

function asksForWhatsApp(text) {
  return /\b(?:whatsapp|watsap|whatsap)\b/.test(text)
    && /\b(?:falar|contactar|conversar|escrever|mensagem|continuar|passar|atraves|pelo|numero|telemovel|link)\b/.test(text);
}

class ChatProviderError extends Error {
  constructor(stage, { httpStatus, code, finishReason } = {}) {
    super(stage, { cause: httpStatus });
    this.stage = stage;
    this.code = code;
    this.finishReason = finishReason;
  }
}

export function chatErrorDetails(error) {
  const safeCode = value => typeof value === 'string' && /^[A-Z0-9_]{2,48}$/.test(value) ? value : undefined;
  const providerError = error instanceof ChatProviderError;
  return {
    stage: providerError ? error.stage : error?.name === 'TimeoutError' ? 'timeout' : 'transport_or_application',
    httpStatus: providerError ? error.cause : undefined,
    code: safeCode(error?.code),
    finishReason: providerError ? safeCode(error.finishReason) : undefined
  };
}

async function checkProviderResponse(response) {
  if (response.ok) return;
  const body = await response.json().catch(() => null);
  throw new ChatProviderError('provider_http', { httpStatus: response.status, code: body?.error?.status });
}

async function parseProviderResponse(response) {
  try {
    return await response.json();
  } catch {
    throw new ChatProviderError('invalid_response_body');
  }
}

async function askGateway(token, model, publicData, contents, fetchImpl, signal) {
  const { facts, links, context, instructions } = publicData;
  const response = await fetchImpl('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: `${instructions}\n\n${JSON.stringify({ ...facts, customerContext: context })}\n\n${replyLanguageInstruction(context)}` },
        ...contents.map(({ role, parts }) => ({ role: role === 'model' ? 'assistant' : role, content: parts[0].text }))
      ],
      max_tokens: 700, temperature: 0.6,
      ...(model === DEFAULT_GATEWAY_MODEL && { reasoning_effort: 'none' }),
      response_format: { type: 'json_schema', json_schema: { name: 'luzion_reply', schema: responseSchema } }
    }),
    signal
  });
  await checkProviderResponse(response);
  const choice = (await parseProviderResponse(response))?.choices?.[0];
  if (choice?.finish_reason !== 'stop') {
    throw new ChatProviderError('incomplete_reply', { finishReason: typeof choice?.finish_reason === 'string' ? choice.finish_reason.toUpperCase() : undefined });
  }
  return readReply(choice.message?.content, links, context, facts.products);
}

async function askGemini(apiKey, model, publicData, contents, fetchImpl, signal) {
  const { facts, links, context, instructions } = publicData;
  const thinkingLevel = THINKING_LEVELS.get(model);
  const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instructions }, { text: JSON.stringify({ ...facts, customerContext: context }) },
        { text: replyLanguageInstruction(context) }] },
      contents,
      generationConfig: {
        maxOutputTokens: 700, temperature: 0.6, responseMimeType: 'application/json', responseJsonSchema: responseSchema,
        ...(thinkingLevel && { thinkingConfig: { thinkingLevel } })
      }
    }),
    signal
  });
  await checkProviderResponse(response);
  const candidate = (await parseProviderResponse(response))?.candidates?.[0];
  if (candidate?.finishReason !== 'STOP') throw new ChatProviderError('incomplete_reply', { finishReason: candidate?.finishReason });
  const output = candidate.content?.parts?.filter(part => !part.thought && typeof part.text === 'string').map(part => part.text).join('');
  return readReply(output, links, context, facts.products);
}

async function replyWithGemini({ apiKey, model, gatewayToken, gatewayModel }, facts, contents, fetchImpl, channel) {
  const deadline = AbortSignal.timeout(17000);
  let turns = contents;
  let attemptNumber = 0;
  let reduced = false;

  async function attempt(provider, selectedModel, limit) {
    const signal = AbortSignal.any([deadline, AbortSignal.timeout(limit)]);
    const started = Date.now();
    attemptNumber++;
    try {
      return provider === 'gateway'
        ? await askGateway(gatewayToken, selectedModel, facts, turns, fetchImpl, signal)
        : await askGemini(apiKey, selectedModel, facts, turns, fetchImpl, signal);
    } catch (error) {
      console.warn('Marta provider attempt failed', { channel, provider, model: selectedModel,
        attempt: attemptNumber, historyTurns: turns.length - 1, elapsedMs: Date.now() - started,
        ...chatErrorDetails(error) });
      throw error;
    }
  }

  async function withHistoryRetry(provider, selectedModel, firstLimit, retryLimit) {
    try {
      return await attempt(provider, selectedModel, firstLimit);
    } catch (error) {
      const badContextOrOutput = [400, 413, 422].includes(error.cause)
        || ['invalid_reply_json', 'empty_reply', 'invalid_response_body'].includes(error.stage)
        || error.finishReason === 'MAX_TOKENS';
      if (reduced || turns.length <= 1 || deadline.aborted || !badContextOrOutput) throw error;
      reduced = true;
      // Preserve whole user/model pairs, or just the current turn if there's only one pair.
      turns = turns.slice(-Math.min(3, turns.length - 2));
      return attempt(provider, selectedModel, retryLimit);
    }
  }

  if (gatewayToken) {
    try {
      return await withHistoryRetry('gateway', gatewayModel, apiKey ? 7500 : 11000, apiKey ? 3500 : 6000);
    } catch (error) {
      if (!apiKey || deadline.aborted) throw error;
      return withHistoryRetry('gemini', model, 9000, 5000);
    }
  }
  if (!apiKey) throw new ChatProviderError('provider_unconfigured');

  try {
    return await withHistoryRetry('gemini', model, 11000, 6000);
  } catch (error) {
    const transient = TEMPORARY_GEMINI_STATUS.has(error.cause) || error?.name === 'TimeoutError' || error instanceof TypeError;
    if (deadline.aborted || !transient) throw error;
    const secondary = SECONDARY_MODELS.get(model) || DEFAULT_MODEL;
    return withHistoryRetry('gemini', secondary, 6000, 4000);
  }
}

export function createSupportAssistant({ apiKey, model = DEFAULT_MODEL, gatewayModel = DEFAULT_GATEWAY_MODEL,
  getGatewayToken = () => '', loadSite, fetchImpl = fetch, verifyOfficial = createOfficialLookup(), now = () => new Date() }) {
  const directKey = /^gemini-[a-z0-9][a-z0-9.-]{0,79}$/.test(model) ? apiKey?.trim() : '';
  const validGatewayModel = /^google\/gemini-[a-z0-9][a-z0-9.-]{0,79}$/.test(gatewayModel);
  const providers = req => ({ apiKey: directKey, model, gatewayToken: validGatewayModel ? getGatewayToken(req) : '', gatewayModel });
  return {
    isAvailable(req) {
      const { apiKey, gatewayToken } = providers(req);
      return Boolean(apiKey || gatewayToken);
    },
    async answer(req, payload, channel = 'web') {
      const contents = parseConversation(payload);
      if (!contents) return null;
      const context = validatedContext(payload.context);
      const currentMessage = channel === 'whatsapp' && typeof payload.currentMessage === 'string'
        ? redact(payload.currentMessage) : contents.at(-1).parts[0].text;
      const text = normaliseQuestion(currentMessage);
      const campaign = currentCampaignReference(now());
      const turn = commercialTurn(context, contents, currentMessage, campaign);
      const acceptedClose = acceptedCommercialClose(text, turn);
      const detectedLanguage = conversationLanguage(contents, context);
      const language = detectedLanguage || 'pt';
      const inWhatsApp = channel === 'whatsapp';
      if (motorwayRequirement(text) === false && context.road === 'motorway') context.road = 'other';
      const withContext = answer => ({ ...answer, reply: withoutRepeatedReply(answer.reply,currentMessage,turn.previousReply),
        context: answer.context ?? { ...context, language } });
      const acknowledgement = commercialAcknowledgement(currentMessage, turn.previousReply);
      if (acknowledgement) return withContext({ reply: acknowledgement, links: [] });
      const explicitContact = explicitHumanRequest(text);
      const availability = preferredCallTime(currentMessage);
      if(/\b(?:nao quero chamada|nao me liguem|prefiro nao falar|nao quero falar)\b/.test(text))delete context.callbackPending;
      if (inWhatsApp && (explicitContact || ((context.callbackPending || acceptedClose) && availability))) {
        return withContext({
          reply: availability ? 'Ficou registado que preferes falar '+availability+'. A equipa vai contactar-te.'
            : 'Registei o pedido de chamada. A equipa da Luzion entra em contacto contigo assim que estiver disponível.',
          links: [], context: { ...context, language, commercialIntent: 'call', callbackPending: false },
          handoff: { type: 'informacao' }, salesContact: { availability }
        });
      }
      const localReply = identityReply(text, language) ?? await motorwayReply(contents, context, language, verifyOfficial)
        ?? await licenceReply(contents, language, verifyOfficial);
      if (localReply) return withContext(localReply);

      const site = await loadSite().catch(() => null);
      const whatsappHref = site && supportWhatsAppHref(site.business?.chatbotWhatsapp);
      if (!inWhatsApp && asksForWhatsApp(text) && whatsappHref) {
        return withContext({ reply: 'Podes continuar comigo pelo WhatsApp da Luzion.', links: [{ path: whatsappHref, label: 'Abrir WhatsApp da Luzion' }] });
      }

      const topicPatterns = [
        /\b(?:sq3|tres rodas|3 rodas)\b/, /\b(?:pickup|cargo|carga|caixa)\b/,
        /\b(?:scooters?|raider|vespy|ms03)\b/, /\b(?:triciclos?|aera leisure)\b/,
        /\b(?:corta[- ](?:relvas|mato)|amd|jardinagem)\b/, /\b(?:escavadoras?|retroescavadoras?)\b/
      ];
      const userTurns = contents.filter(turn => turn.role === 'user').map(turn => normaliseQuestion(turn.parts[0].text));
      const topic = /\bcorta[- ]mato\b/.test(text) ? /\bcorta[- ]relvas\b/ : topicPatterns.find(pattern => pattern.test(text));
      const switchingToGeneralCar = /\b(?:microcarros?|carros?|viaturas?)\b/.test(text) && !topic;
      const productSlug = site && rememberedProduct(site.publishedProducts, switchingToGeneralCar ? contents.slice(-1) : contents,
        switchingToGeneralCar ? {} : context);
      const wantsLinks = /\b(?:catalogo|folheto|fotos|fotografias|link|hiperligacao|pagina|mostre os modelos|catalogue|brochure|photos)\b/.test(text);
      const catalogue = site || { business: {}, categories: [], publishedProducts: [] };
      const data = publicFacts(catalogue, topic, productSlug, wantsLinks, campaign);
      const publicContext = validatedContext({ ...context, language, ...(switchingToGeneralCar && !productSlug && { product: '' }) });
      const testDrive = wantsTestDrive(text) && !explicitHumanRequest(text) && !contents.some(turn => turn.role === 'user'
        && /\b(?:carta suspensa|inibid[ao] de conduzir|driving ban)\b/.test(normaliseQuestion(turn.parts[0].text)));
      if (testDrive && inWhatsApp) return withContext({ reply: 'Que dia te dá mais jeito para o test drive? A equipa confirma a disponibilidade.',
        links: [], context: { ...context, language, commercialIntent: 'test-drive' }, handoff: { type: 'test-drive', product: productSlug } });

      const instructions = [supportInstructions, commercialConversation,
        context.minor === false && 'A pessoa é adulta. Em caso algum refiras pais ou encarregados de educação na resposta.',
        turn.questions.length && 'Já fizeste estas perguntas recentemente. Não as repitas nem as reformules: ' + JSON.stringify(turn.questions),
        acceptedClose && 'A pessoa aceitou a proposta de chamada. Pergunta quando tem disponibilidade.',
        inWhatsApp ? 'Canal WhatsApp. Mantém a conversa aqui. Se contactNameMissing estiver ativo, podes perguntar como prefere que a trates quando for útil para avançar.' : 'Canal website.',
        !site && 'O catálogo atual está indisponível. Responde com os factos comerciais prioritários e não inventes características ou stock.',
        explicitHumanRequest(text) && 'O cliente pediu uma pessoa ou chamada. Responde naturalmente, perguntando por disponibilidade se fizer sentido. O sistema trata do pedido.',
        testDrive && 'O cliente pediu para marcar um test drive. Explica que pode deixar um pedido, com data e disponibilidade por confirmar.'
      ].filter(Boolean).join('\n\n');
      let answer;
      try {
        answer = await replyWithGemini(providers(req), { ...data, context: publicContext, instructions }, contents, fetchImpl, channel);
      } catch (error) {
        const reply = language === 'pt' && commercialFallback(text, publicContext, userTurns, data.facts.campaignReference);
        if (!reply) throw error;
        console.warn('Marta commercial recovery', { channel, historyTurns: contents.length - 1, ...chatErrorDetails(error) });
        answer = { reply, links: [] };
      }
      const memory = answer.context || publicContext;
      // The service, not the model, decides when to flag a commercial follow-up.
      delete memory.commercialIntent;
      if (inWhatsApp && (acceptedClose || context.callbackPending)) memory.callbackPending = true;
      else delete memory.callbackPending;
      if (context.contactNameMissing !== undefined) memory.contactNameMissing = context.contactNameMissing;
      for (const key of ['locality', 'payment', 'licence', 'ageYears', 'parentParticipating']) {
        if (context[key] === undefined) delete memory[key];
        else memory[key] = context[key];
      }
      if (context.minor !== undefined) memory.minor = context.minor;
      if (memory.minor === false) delete memory.parentParticipating;
      // Only a customer statement can change the stored campaign choice.
      for (const key of ['campaignBenefit', 'campaignBenefitConfirmed']) {
        if (context[key] === undefined) delete memory[key];
        else memory[key] = context[key];
      }
      const followUp = acceptedClose ? 'informacao' : commercialFollowUp(text, context, memory, userTurns);
      const type = followUp || (testDrive ? 'test-drive' : null);
      if (acceptedClose || explicitHumanRequest(text)) memory.commercialIntent = 'call';
      else if (testDrive) memory.commercialIntent = 'test-drive';
      if (language === 'pt') {
        answer.reply = acceptedClose ? (inWhatsApp ? 'A que horas te dá mais jeito falar?' : 'Deixa o teu contacto e a hora que te dá mais jeito.')
          : commercialReplyGuard(answer.reply, text, memory, { ...turn, followUpRequested: Boolean(type) }, campaign, userTurns);
      } else if (memory.minor === false) {
        answer.reply = withoutParentReferences(answer.reply) || { en: 'How can I help with the next step?',
          es: '¿Cómo te puedo ayudar a seguir?', fr: 'Comment puis-je t’aider pour la suite ?' }[language] || 'Posso ajudar-te com o próximo passo.';
      }
      answer.reply = withoutRepeatedReply(answer.reply, currentMessage, turn.previousReply);
      const result = { ...answer, context: memory };
      if (type && inWhatsApp) result.handoff = { type, product: productSlug };
      if (type && !inWhatsApp && (!context.followUpOffered || explicitHumanRequest(text) || testDrive)) {
        result.links = [{ path: supportEnquiryPath(type, productSlug || undefined), label: 'Pedir contacto à Luzion' }];
        memory.followUpOffered = true;
      } else if (context.followUpOffered) memory.followUpOffered = true;
      else delete memory.followUpOffered;
      return result;
    }
  };
}

const conversationId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export function webChatSessionKey(sessionId) {
  return typeof sessionId === 'string' && conversationId.test(sessionId) ? createHash('sha256').update(sessionId.toLowerCase()).digest('hex') : null;
}

export async function storedWebReply(service, support, req, payload) {
  const { sessionId, turnId, message } = payload || {};
  const key = webChatSessionKey(sessionId);
  if (!key || !conversationId.test(turnId || '') ||
      typeof message !== 'string' || !message.trim() || message.length > MAX_QUESTION) return { status: 400 };
  const { data: session, error } = await service.from('luzion_web_chat_sessions')
    .select('revision,last_turn,history,answer,expires_at,operator_taken_over_at').eq('session_key', key).maybeSingle();
  if (error) {
    console.error('Marta history read failed', { channel: 'web', ...chatErrorDetails(error) });
    throw error;
  }
  const current = session && new Date(session.expires_at).getTime() > Date.now() ? session : null;
  if (current?.operator_taken_over_at) {
    const recorded=await service.rpc('luzion_record_paused_web_chat_message',{
      p_key:key,p_turn:turnId,p_message:redact(message.trim()).slice(0,MAX_QUESTION)
    });
    if(recorded.error) {
      console.error('Paused web chat message save failed',{channel:'web',...chatErrorDetails(recorded.error)});
      throw recorded.error;
    }
    return { status: 200, answer: { paused: true } };
  }
  if (current?.last_turn === turnId) return { status: 200, answer: current.answer };
  const history = cleanConversationHistory(current?.history);
  const answer = await support.answer(req, { message, history, context: current?.answer?.context });
  if (!answer) return { status: 400 };
  const safeAnswer = { ...answer, reply: redact(answer.reply) };
  const turns = [...history,
    { role: 'user', text: redact(message.trim()).slice(0, MAX_QUESTION) },
    { role: 'model', text: safeAnswer.reply.slice(0, MAX_REPLY) }
  ].slice(-MAX_HISTORY_TURNS);
  const saved = await service.rpc('luzion_save_web_chat_turn', {
    p_key: key, p_revision: current?.revision || 0, p_turn: turnId, p_history: turns, p_answer: safeAnswer
  });
  if (saved.error) {
    console.error('Marta history save failed', { channel: 'web', ...chatErrorDetails(saved.error) });
    throw saved.error;
  }
  if(saved.data) {
    const marked=await service.rpc('luzion_mark_assigned_web_chat_reply',{
      p_key:key,p_turn:turnId,p_at:new Date().toISOString()
    });
    if(marked.error) {
      console.error('Assigned web chat reply tracking failed',{channel:'web',...chatErrorDetails(marked.error)});
      throw marked.error;
    }
  }
  return saved.data ? { status: 200, answer: safeAnswer } : { status: 409 };
}

export function supportChatHandler({ origins, allow, send, assistant, service, ...options }) {
  const support = assistant ?? createSupportAssistant(options);
  return async (req, res) => {
    const origin = req.headers.origin;
    const allowed = origins.has(origin);
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin', ...(allowed && { 'Access-Control-Allow-Origin': origin }) };
    const respond = (status, payload, moreHeaders = {}) => send(res, status, JSON.stringify(payload), 'application/json; charset=utf-8', { ...headers, ...moreHeaders });
    const available = support.isAvailable(req);
    if (req.method === 'GET' && (!origin || allowed)) return respond(200, { available });
    if (!allowed) return respond(403, { message: 'Origem inválida.' });
    if (req.method === 'OPTIONS') return send(res, 204, '', 'text/plain; charset=utf-8', {
      ...headers, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600'
    });
    if (req.method !== 'POST') return respond(405, { message: 'Método indisponível.' }, { Allow: 'GET, POST, OPTIONS' });
    if (!available) return respond(503, { message: 'O assistente está temporariamente indisponível.' });
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return respond(415, { message: 'Formato inválido.' });
    }
    if (!allow(req)) return respond(429, { message: 'Aguarde antes de enviar outra pergunta.' }, { 'Retry-After': '60' });
    if (Number(req.headers['content-length']) > MAX_BODY_BYTES) return respond(413, { message: 'Mensagem demasiado longa.' });
    let length = 0;
    const chunks = [];
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      length += chunk.length;
      if (length > MAX_BODY_BYTES) {
        req.resume();
        return respond(413, { message: 'Mensagem demasiado longa.' });
      }
      chunks.push(chunk);
    }
    let payload;
    try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {}
    try {
      if (service && payload?.sessionId !== undefined) {
        const result = await storedWebReply(service, support, req, payload);
        if (result.status === 200) return respond(200, result.answer);
        return respond(result.status, { message: result.status === 409
          ? 'Está a ser preparada outra resposta. Tente novamente.' : 'Pergunta ou conversa inválida.' });
      }
      if (payload?.history !== undefined && (!Array.isArray(payload.history) || payload.history.length > MAX_HISTORY_TURNS
        || payload.history.some(turn => turn?.role !== 'user' && turn?.role !== 'model'))) {
        return respond(400, { message: 'Pergunta ou conversa inválida.' });
      }
      const answer = await support.answer(req, payload);
      return answer ? respond(200, answer) : respond(400, { message: 'Pergunta ou conversa inválida.' });
    } catch (error) {
      console.error('Marta web reply failed', chatErrorDetails(error));
      return respond(error.cause === 429 ? 503 : 502, { message: 'Não foi possível responder agora. Tente novamente ou fale com a equipa.' });
    }
  };
}

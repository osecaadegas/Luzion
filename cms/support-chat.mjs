import { createHash } from 'node:crypto';
import { catalogueCard } from '../assets/site/product-card.mjs';
import { publicProductSlug, supportEnquiryPath, supportWhatsAppHref } from '../assets/site/support-chat-links.mjs';
import { xiangyuanSpecSheet } from '../data/xiangyuan-spec-sheets.mjs';
import { withVat, withoutVat } from './admin.ui.mjs';
import { contextSchema, conversationLanguage, identityReply,
  legalHandoff, normaliseQuestion, omitVirtualIntroduction, replyLanguageInstruction, supportInstructions, validatedContext } from './support-chat-policy.mjs';
import { createOfficialLookup } from './support-chat-sources.mjs';
import { commercialProduct, currentCampaignReference, serviceGuidance, supportProductAvailability } from './support-chat-knowledge.mjs';
import { commercialConversation, commercialFollowUp, explicitHumanRequest, statedLicence, wantsTestDrive } from './support-chat-commercial.mjs';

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

function parseConversation(body) {
  const { message, history = [] } = body || {};
  if (typeof message !== 'string' || !message.trim() || message.length > MAX_QUESTION ||
      !Array.isArray(history) || history.length > MAX_HISTORY_TURNS || history.length % 2 !== 0) return null;
  const contents = [];
  for (const [index, turn] of history.entries()) {
    const role = index % 2 === 0 ? 'user' : 'model';
    if (turn?.role !== role || typeof turn.text !== 'string' || !turn.text.trim() ||
        turn.text.length > (role === 'user' ? MAX_QUESTION : MAX_REPLY)) return null;
    contents.push({ role, parts: [{ text: redact(turn.text.trim()) }] });
  }
  contents.push({ role: 'user', parts: [{ text: redact(message.trim()) }] });
  return contents;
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

function publicFacts({ business, categories, publishedProducts, specificationLabels }, topic, productSlug, wantsLinks) {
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
    campaignReference: currentCampaignReference(), products } };
}

function readReply(output, links, context, products) {
  const text = typeof output === 'string' ? output.trim() : '';
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  const parsed = JSON.parse(fenced ? fenced[1] : text || '{}');
  const reply = typeof parsed?.reply === 'string'
    ? boundedText(omitVirtualIntroduction(parsed.reply.trim()).replace(/https?:\/\/[^\s)<>]+/gi, '')
      .split(/(?<=[.!?])\s+/u).filter((sentence, index, sentences) =>
        !sentence.endsWith('?') || !sentences.slice(0, index).some(previous => previous.endsWith('?'))).join(' ').trim(), MAX_REPLY) : '';
  if (!reply) throw new Error('Empty Gemini response');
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

const providerTurns = contents => contents.map(({ role, parts }) => ({ role,
  parts: role === 'model' ? [{ text: JSON.stringify({ reply: parts[0].text, paths: [] }) }] : parts }));

async function checkProviderResponse(response, provider) {
  if (response.ok) return;
  const body = await response.json().catch(() => null);
  const status = body?.error?.status;
  const message = /^[A-Z_]{1,48}$/.test(status || '') ? status : `${provider} HTTP failure`;
  throw new Error(message, { cause: response.status });
}

async function askGateway(token, model, publicData, contents, fetchImpl, signal) {
  const { facts, links, context, instructions } = publicData;
  const response = await fetchImpl('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: `${instructions}\n\n${JSON.stringify({ ...facts, customerContext: context })}\n\n${replyLanguageInstruction(context)}` },
        ...providerTurns(contents).map(({ role, parts }) => ({ role: role === 'model' ? 'assistant' : role, content: parts[0].text }))
      ],
      max_tokens: 700, temperature: 0.6,
      ...(model === DEFAULT_GATEWAY_MODEL && { reasoning_effort: 'none' }),
      response_format: { type: 'json_schema', json_schema: { name: 'luzion_reply', schema: responseSchema } }
    }),
    signal
  });
  await checkProviderResponse(response, 'AI Gateway');
  const choice = (await response.json()).choices?.[0];
  if (choice?.finish_reason !== 'stop') throw new Error('Incomplete Gemini response');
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
      contents: providerTurns(contents),
      generationConfig: {
        maxOutputTokens: 700, temperature: 0.6, responseMimeType: 'application/json', responseJsonSchema: responseSchema,
        ...(thinkingLevel && { thinkingConfig: { thinkingLevel } })
      }
    }),
    signal
  });
  await checkProviderResponse(response, 'Gemini');
  const candidate = (await response.json()).candidates?.[0];
  if (candidate?.finishReason !== 'STOP') throw new Error('Incomplete Gemini response');
  const output = candidate.content?.parts?.filter(part => !part.thought && typeof part.text === 'string').map(part => part.text).join('');
  return readReply(output, links, context, facts.products);
}

async function replyWithGemini({ apiKey, model, gatewayToken, gatewayModel }, facts, contents, fetchImpl) {
  const deadline = AbortSignal.timeout(17000);
  if (gatewayToken) {
    const firstAttempt = apiKey ? AbortSignal.any([deadline, AbortSignal.timeout(7500)]) : deadline;
    try {
      return await askGateway(gatewayToken, gatewayModel, facts, contents, fetchImpl, firstAttempt);
    } catch (error) {
      if (!apiKey || deadline.aborted) throw error;
      console.warn('Support chat Gateway fallback', gatewayModel, Number.isInteger(error.cause) ? error.cause : error.name);
      return await askGemini(apiKey, model, facts, contents, fetchImpl, deadline);
    }
  }

  const firstAttempt = AbortSignal.any([deadline, AbortSignal.timeout(11000)]);
  try {
    return await askGemini(apiKey, model, facts, contents, fetchImpl, firstAttempt);
  } catch (error) {
    if (deadline.aborted || (!firstAttempt.aborted && !TEMPORARY_GEMINI_STATUS.has(error.cause))) throw error;
    const secondary = SECONDARY_MODELS.get(model) || DEFAULT_MODEL;
    console.warn('Support chat Gemini fallback', model, secondary, Number.isInteger(error.cause) ? error.cause : 'timeout');
    return await askGemini(apiKey, secondary, facts, contents, fetchImpl, deadline);
  }
}

export function createSupportAssistant({ apiKey, model = DEFAULT_MODEL, gatewayModel = DEFAULT_GATEWAY_MODEL,
  getGatewayToken = () => '', loadSite, fetchImpl = fetch, verifyOfficial = createOfficialLookup() }) {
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
      const text = normaliseQuestion(channel === 'whatsapp' && typeof payload.currentMessage === 'string'
        ? payload.currentMessage : contents.at(-1).parts[0].text);
      const age = /\b(?:tenho|fiz|tem|fez)\s+(\d{2})\s+anos\b|^(?:tenho\s+)?(\d{2})[.!\s]*$/.exec(text);
      const statedAge = Number(age?.[1] || age?.[2]);
      const licence = statedLicence(text);
      if (licence) context.licence = licence;
      if (statedAge >= 18 && statedAge <= 99) {
        context.minor = false;
        context.parentParticipating = false;
      }
      const detectedLanguage = conversationLanguage(contents, context);
      const language = detectedLanguage || 'pt';
      const inWhatsApp = channel === 'whatsapp';
      if (motorwayRequirement(text) === false && context.road === 'motorway') context.road = 'other';
      const withContext = answer => ({ ...answer, context: answer.context ?? { ...context, language } });
      const localReply = identityReply(text, language) ?? await motorwayReply(contents, context, language, verifyOfficial)
        ?? await licenceReply(contents, language, verifyOfficial);
      if (localReply) return withContext(localReply);

      const site = await loadSite().catch(() => null);
      const whatsappHref = site && supportWhatsAppHref(site.business?.chatbotWhatsapp);
      if (!inWhatsApp && asksForWhatsApp(text) && whatsappHref) {
        return withContext({ reply: 'Pode continuar comigo pelo WhatsApp da Luzion.', links: [{ path: whatsappHref, label: 'Abrir WhatsApp da Luzion' }] });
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
      const data = publicFacts(catalogue, topic, productSlug, wantsLinks);
      const publicContext = validatedContext({ ...context, language, ...(switchingToGeneralCar && !productSlug && { product: '' }) });
      const testDrive = wantsTestDrive(text) && !explicitHumanRequest(text) && !contents.some(turn => turn.role === 'user'
        && /\b(?:carta suspensa|inibid[ao] de conduzir|driving ban)\b/.test(normaliseQuestion(turn.parts[0].text)));
      if (testDrive && inWhatsApp) return withContext({ reply: 'Pode indicar o dia e a hora que lhe dão mais jeito. A disponibilidade é confirmada pela equipa.',
        links: [], handoff: { type: 'test-drive', product: productSlug } });

      const instructions = [supportInstructions, commercialConversation,
        inWhatsApp ? 'Canal WhatsApp. Mantém a conversa aqui. Se contactNameMissing estiver ativo, podes perguntar como prefere ser tratado quando for útil para avançar.' : 'Canal website.',
        !site && 'O catálogo atual está indisponível. Responde com os factos comerciais prioritários e não inventes características ou stock.',
        explicitHumanRequest(text) && 'O cliente pediu uma pessoa ou chamada. Responde naturalmente, perguntando por disponibilidade se fizer sentido. O sistema trata do pedido.',
        testDrive && 'O cliente pediu para marcar um test drive. Explica que pode deixar um pedido, com data e disponibilidade por confirmar.'
      ].filter(Boolean).join('\n\n');
      let answer;
      try {
        answer = await replyWithGemini(providers(req), { ...data, context: publicContext, instructions }, contents, fetchImpl);
      } catch (error) {
        if (!explicitHumanRequest(text)) throw error;
        answer = { reply: 'Claro. Há algum horário que lhe dê mais jeito?', links: [] };
      }
      const memory = answer.context || publicContext;
      // The service, not the model, decides when to flag a commercial follow-up.
      delete memory.commercialIntent;
      if (context.contactNameMissing !== undefined) memory.contactNameMissing = context.contactNameMissing;
      if (licence) memory.licence = licence;
      else if (context.licence === 'none' && memory.licence === 'am' && /(?:\?|\b(?:tirar|preciso|posso|onde)\b)/.test(text)) memory.licence = 'none';
      if (statedAge >= 16 && statedAge <= 17) memory.minor = true;
      if (statedAge >= 18 && statedAge <= 99) memory.minor = false;
      const followUp = commercialFollowUp(text, context, memory, userTurns);
      const type = followUp || (testDrive ? 'test-drive' : null);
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

export async function storedWebReply(service, support, req, payload) {
  const { sessionId, turnId, message } = payload || {};
  if (!conversationId.test(sessionId || '') || !conversationId.test(turnId || '') ||
      typeof message !== 'string' || !message.trim() || message.length > MAX_QUESTION) return { status: 400 };
  const key = createHash('sha256').update(sessionId.toLowerCase()).digest('hex');
  const { data: session, error } = await service.from('luzion_web_chat_sessions')
    .select('revision,last_turn,history,answer,expires_at').eq('session_key', key).maybeSingle();
  if (error) throw error;
  const current = session && new Date(session.expires_at).getTime() > Date.now() ? session : null;
  if (current?.last_turn === turnId) return { status: 200, answer: current.answer };
  const history = current?.history || [];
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
  if (saved.error) throw saved.error;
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
      const answer = await support.answer(req, payload);
      return answer ? respond(200, answer) : respond(400, { message: 'Pergunta ou conversa inválida.' });
    } catch (error) {
      if (Number.isInteger(error.cause)) console.error('Support chat Gemini HTTP status', error.cause, error.message);
      return respond(error.cause === 429 ? 503 : 502, { message: 'Não foi possível responder agora. Tente novamente ou fale com a equipa.' });
    }
  };
}

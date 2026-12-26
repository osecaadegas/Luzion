import {sessionOpening, chargingFacts, sessionTelemetry, phoneLanguage, guardSessionLanguage, supportClarification} from './marta-session-policy.mjs';
import {redact,stripInternalNotes,modelContext,modelConversation} from './support-chat-privacy.mjs';
import {rememberParticipants} from './support-chat-participants.mjs';
import {guardPassengerPrices, passengerPrices} from './marta-catalogue.mjs';
import {guardFamilyInformation} from './marta-dialogue.mjs';
import {actualFault, customerCareReply, selectedProduct, rememberFinance, financeFollowup, guardProductLinks} from './marta-customer-care.mjs';
export {redact} from './support-chat-privacy.mjs';
import { amOfferInstructions, rememberAmOffer, progressiveAmOffer } from './support-chat-am-offer.mjs';
import { publicModelText } from '../assets/site/luzion-colours.mjs';
import { chargingObjectionReply, internalOnly, oneQuestion, courteous, vehicleMedia, reservationReply, protectDelivery, shortOpening, simpleGreeting, guardPrivateFollowUp } from './marta-dialogue.mjs';
import { salesInstructions } from './support-chat-prompt.mjs';
import { classify, loadProfile, saveSummary, documentState, webMemory } from './marta-triage.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { catalogueCard } from '../assets/site/product-card.mjs';
import { enquiryLabels, publicProductSlug, supportEnquiryPath } from '../assets/site/support-chat-links.mjs';
import { withLuzionVehicleSpecs, xiangyuanEquipment, xiangyuanSpecSheet } from '../data/xiangyuan-spec-sheets.mjs';
import { withVat, withoutVat } from './admin.ui.mjs';
import { cataloguePriceReply, contactAction, contextSchema, conversationLanguage, enquiryReply, identityReply, isLegalQuestion,
  legalHandoff, normaliseQuestion, omitVirtualIntroduction, replyLanguageInstruction, validatedContext } from './support-chat-policy.mjs';
import { currentCampaignReference } from './support-chat-knowledge.mjs';
import { directSalesReply } from './support-chat-sales.mjs';
import { commercialReplyGuard, withoutRepeatedReply } from './support-chat-commercial.mjs';
import { createOfficialLookup } from './support-chat-sources.mjs';
import { learningInstructions } from './support-chat-learning.mjs';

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
export const MAX_HISTORY_TURNS = 6;
const MAX_BODY_BYTES = 32 * 1024;
const LOCAL_LINKS = new Map([
  ['/produtos/', 'Ver catálogo'], ['/assistencia/', 'Assistência técnica'], ['/calculadora-poupanca/', 'Calcular uma estimativa'],
  ...Object.entries(enquiryLabels).map(([type, label]) => [supportEnquiryPath(type), label])
]);
const LICENCE_QUESTION = 'Perdeu o documento ou ficou impedido de conduzir?';
const MOTORWAY_ACCESS = 'O artigo 72.º do Código da Estrada proíbe a circulação de quadriciclos em autoestrada.';
const euro = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });

const responseSchema = {
  type: 'object',
  properties: { reply: { type: 'string' }, paths: { type: 'array', items: { type: 'string' }, maxItems: 2 }, context: {...contextSchema,properties:Object.fromEntries(Object.entries(contextSchema.properties).filter(([key])=>['language','product','dailyKm','road','client','purpose','budget','units','financing'].includes(key)))} },
  required: ['reply', 'paths'], additionalProperties: false
};

const boundedText = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

const webContactUpdate = text => /(?:\+351\s*)?9\d{2}[\s.-]?\d{3}[\s.-]?\d{3}|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/i.test(text);
const webConsentUpdate = text => /\b(?:sim[, ]*)?(?:eu\s+)?(?:autorizo|consinto|aceito)\b|consentimento/i.test(text);

function webReservationReply(context) {
  const missing = [!context.name && 'nome', !context.contact && 'telefone/WhatsApp ou email', !context.consent && 'consentimento para contacto'].filter(Boolean);
  const known = [context.product || 'modelo por confirmar', context.color || context.customColor || 'cor por confirmar', context.zone || 'zona por confirmar', context.payment || 'pagamento por confirmar', context.licence || 'carta AM por confirmar', context.name].filter(Boolean);
  if (missing.length) return { reply: `Já registei: ${known.join(' · ')}. Para fechar a ficha falta apenas ${missing.join(' e ')}. Não é necessário indicar o NIF no chat aberto; essa parte fica para o processo seguro.`, links: [{ path: '/contactos/', label: 'Abrir formulário seguro' }], handoff: { type: 'proposta' } };
  return { reply: `Ficha registada: ${known.join(' · ')} · contacto: ${context.contact} · consentimento para contacto: confirmado. A equipa Luzion irá validar a configuração e as condições. Não é necessário indicar o NIF neste chat.`, links: [{ path: '/contactos/', label: 'Ver contactos' }], handoff: { type: 'proposta' }, salesContact: { channel: 'web' } };
}

export async function upsertWebLead(service, lead = {}) {
  const contact = boundedText(lead.contact, 120);
  if (!service || !contact) return { crmSynced: false, skipped: true };
  const email = contact.includes('@') ? contact.toLowerCase() : null;
  const phone = email ? null : contact.replace(/[^\d+]/g, '');
  if(email ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) : !/^\+?\d{7,15}$/.test(phone))return {crmSynced:false,skipped:true};
  const details = { channel: 'web', sessionKey: lead.sessionKey || null, consent: Boolean(lead.consent), pending_consent: !lead.consent, marketingConsent:false, model: lead.model || null, color: lead.color || null, customColor: lead.customColor || null, zone: lead.zone || null, paymentMethod: lead.payment || null, amLicense: lead.licence || null, handoff: lead.handoff || null };
  try {
    let query = service.from('cms_enquiries').select('id,name,details,email,phone').limit(1);
    query = email ? query.ilike('email', email) : query.eq('phone', phone);
    const found = await query.maybeSingle();
    if (found.error) throw found.error;
    const values = {
      name: lead.name || found.data?.name || 'Contacto do chat web',
      email: email || found.data?.email || null,phone: phone || found.data?.phone || null,
      source:'web',message:'Lead capturada pela Marta no chat web.',
      details:{...found.data?.details,...Object.fromEntries(Object.entries(details).filter(([,v])=>v!==null))},
      qualification_source:'web',qualification_summary:Object.entries(details).filter(([,v])=>v).map(([k,v])=>`${k}: ${v}`).join(' · ')
    };
    if (found.data?.id) {
      const updated = await service.from('cms_enquiries').update(values).eq('id', found.data.id);
      if (updated.error) throw updated.error;
      return { crmSynced: true, id: found.data.id, deduplicated: true };
    }
    const inserted = await service.from('cms_enquiries').insert(values).select('id').maybeSingle();
    if (inserted.error) throw inserted.error;
    return { crmSynced: true, id: inserted.data?.id, deduplicated: false };
  } catch (error) {
    console.warn('Marta web CRM upsert failed', JSON.stringify({ code: error?.code || 'storage', channel: 'web' }));
    return { crmSynced: false };
  }
}

export function chatErrorDetails(error) {
  const safeCode = value => typeof value === 'string' && /^[A-Z0-9_]{2,48}$/.test(value) ? value : undefined;
  const status = Number(error?.status || error?.cause);
  return {
    stage: error?.name === 'TimeoutError' ? 'timeout' : 'transport_or_application',
    httpStatus: Number.isInteger(status) && status >= 100 && status <= 599 ? status : undefined,
    code: safeCode(error?.code)
  };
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
    contents.push({ role, parts: [{ text: stripInternalNotes(turn.text.trim()) }] });
  }
  contents.push({ role: 'user', parts: [{ text: stripInternalNotes(message.trim()) }] });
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
  const officialDuplicate = !restriction && await verifyOfficial('duplicate');
  const links = [];
  if (restriction) return {
    reply: ['Percebo como isto pode complicar as suas deslocações.', 'Se ficou impedido de conduzir, confirme com o IMT ou com a entidade responsável quais as categorias abrangidas antes de conduzir.'].filter(Boolean).join(' '),
    links
  };

  const duplicate = officialDuplicate ? 'Se perdeu o documento físico e mantém a habilitação válida, pode pedir uma segunda via e confirmar com o IMT o comprovativo aceite antes de conduzir.'
    : 'Confirme com o IMT a sua habilitação e o comprovativo aceite antes de conduzir.';
  return {
    reply: ['Percebo como ficar sem carta pode complicar as suas deslocações.', duplicate, !lostDocument && LICENCE_QUESTION].filter(Boolean).join(' '),
    links
  };
}

function publicFacts({ business, categories, publishedProducts, specificationLabels }) {
  publishedProducts = publishedProducts.map(withLuzionVehicleSpecs);
  const links = new Map(LOCAL_LINKS);
  const products = [];
  for (const product of publishedProducts) {
    if (product.status !== 'published' || !publicProductSlug(product.slug)) continue;
    const card = catalogueCard(product);
    links.set(card.url, card.name);
    const labels = product.specLabels || specificationLabels?.[product.categoryId] || {};
    const specifications = Object.entries(product.specs || {}).filter(([key, value]) => labels[key] && typeof value === 'string')
      .map(([key, value]) => [boundedText(labels[key], 80), boundedText(value, 220)]);
    const price = product.price || {};
    const amount = price.amount == null ? NaN : Number(price.amount);
    const confirmedPrice = ['fixed', 'from', 'promotion'].includes(price.mode) && Number.isFinite(amount) && amount >= 0
      && typeof price.vatIncluded === 'boolean';
    const formattedPrice = value => `${price.mode === 'from' ? 'Desde ' : ''}${euro.format(value)}`;
    const sheet = xiangyuanSpecSheet(product);
    products.push({
      name: boundedText(card.name, 140), model: boundedText(product.model, 80), path: card.url,
      category: boundedText(categories.find(category => category.id === product.categoryId)?.name, 100),
      description: boundedText(card.description, 320), announcedPrice: card.price, priceMode: price.mode || 'quote',
      vatIncluded: typeof price.vatIncluded === 'boolean' ? price.vatIncluded : null,
      customerPrice: confirmedPrice ? formattedPrice(price.vatIncluded ? amount : withVat(amount)) : null,
      businessPrice: confirmedPrice ? formattedPrice(price.vatIncluded ? withoutVat(amount) : amount) : null,
      availability: boundedText(product.availability, 140) || null,
      applications: (Array.isArray(product.applications) ? product.applications : []).map(value => boundedText(value, 120)).filter(Boolean).slice(0, 6),
      specifications,
      ...(sheet && { manufacturerSheet: {
        reference: sheet.reference, specifications: sheet.groups.flatMap(([, rows]) => rows.map(([, label, value]) => [label, value])),
        equipment: xiangyuanEquipment
      } })
    });
  }
  return { links, facts: { shop: { address: business.address, hours: business.hours, phone: business.phone, email: business.email },
    usefulPages: Object.fromEntries(LOCAL_LINKS), products } };
}

function readReply(output, links, context) {
  const text = typeof output === 'string' ? output.trim() : '';
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  const parsed = JSON.parse(fenced ? fenced[1] : text || '{}');
  const reply = typeof parsed?.reply === 'string' ? boundedText(omitVirtualIntroduction(parsed.reply.trim()), MAX_REPLY) : '';
  if (!reply) throw new Error('Empty Gemini response');
  const paths = Array.isArray(parsed.paths) ? [...new Set(parsed.paths.map(path => path === '/contactos/' ? supportEnquiryPath('informacao') : path))]
    .filter(path => links.has(path)).slice(0, 2) : [];
  const memory = validatedContext({ ...context, ...validatedContext(Object.fromEntries(Object.entries(parsed.context||{}).filter(([key])=>Object.hasOwn(responseSchema.properties.context.properties,key))), links) }, links);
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
  const { facts, links, context, instructions, style } = publicData;
  const response = await fetchImpl('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: `${instructions}\n\n${JSON.stringify({ ...facts, customerContext: context })}\n\n${replyLanguageInstruction(context)}${style}` },
        ...providerTurns(contents).map(({ role, parts }) => ({ role: role === 'model' ? 'assistant' : role, content: parts[0].text }))
      ],
      max_tokens: 700,
      ...(model === DEFAULT_GATEWAY_MODEL && { reasoning_effort: 'none' }),
      response_format: { type: 'json_schema', json_schema: { name: 'luzion_reply', schema: responseSchema } }
    }),
    signal
  });
  await checkProviderResponse(response, 'AI Gateway');
  const choice = (await response.json()).choices?.[0];
  if (choice?.finish_reason !== 'stop') throw new Error('Incomplete Gemini response');
  return readReply(choice.message?.content, links, context);
}

async function askGemini(apiKey, model, publicData, contents, fetchImpl, signal) {
  const { facts, links, context, instructions, style } = publicData;
  const thinkingLevel = THINKING_LEVELS.get(model);
  const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instructions }, { text: JSON.stringify({ ...facts, customerContext: context }) },
        { text: replyLanguageInstruction(context) }, ...(style ? [{text:style}] : [])] },
      contents: providerTurns(contents),
      generationConfig: {
        maxOutputTokens: 700, responseMimeType: 'application/json', responseJsonSchema: responseSchema,
        ...(thinkingLevel && { thinkingConfig: { thinkingLevel } })
      }
    }),
    signal
  });
  await checkProviderResponse(response, 'Gemini');
  const candidate = (await response.json()).candidates?.[0];
  if (candidate?.finishReason !== 'STOP') throw new Error('Incomplete Gemini response');
  const output = candidate.content?.parts?.filter(part => !part.thought && typeof part.text === 'string').map(part => part.text).join('');
  return readReply(output, links, context);
}

async function replyWithGemini({ apiKey, model, gatewayToken, gatewayModel }, facts, contents, fetchImpl) {
  const operationalContext=facts.context;
  facts={...facts,context:modelContext(operationalContext)};
  contents=modelConversation(contents,operationalContext);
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

// Record provenance in process memory only. Never expose it in the public response.
const generatedReplies = new WeakMap();
export const isGeminiReply = answer => Boolean(answer?.reply && generatedReplies.get(answer) === answer.reply);

export function createSupportAssistant({ apiKey, service, responseLanguage, model = DEFAULT_MODEL, gatewayModel = DEFAULT_GATEWAY_MODEL,
  getGatewayToken = () => '', now = () => new Date(), loadSite, fetchImpl = fetch, verifyOfficial = createOfficialLookup() }) {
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
      const text = normaliseQuestion(contents.at(-1).parts[0].text);
      const languageTurns=typeof payload.currentMessage==='string'?[...contents.slice(0,-1),{role:'user',parts:[{text:payload.currentMessage}]}]:contents;
      const detectedLanguage = conversationLanguage(languageTurns, context) || phoneLanguage(payload.phoneCountryCode) || responseLanguage || 'pt';
      const language = detectedLanguage || 'pt';
      const inWhatsApp = channel === 'whatsapp';
      if (motorwayRequirement(text) === false && context.road === 'motorway') context.road = 'other';
      const userTurns = contents.filter(turn=>turn.role==='user').map(turn=>normaliseQuestion(turn.parts[0].text));
      const memory = !inWhatsApp ? webMemory(contents.map(t=>({role:t.role,text:t.parts[0].text})), context) : context;
      if (!inWhatsApp) Object.assign(context, memory);
      rememberParticipants(contents,context);
      rememberAmOffer(contents, context, payload.currentMessage);
      const category = /\b(?:carros?|microcarros?|sq ?[34]|carta|am|homologacao|oferta|campanha|interior|scooters?|relvas|jardinagem|pick[ -]?up|carga)\b/;
      const topic = [...contents].reverse().find(turn => turn.role === 'user' && category.test(normaliseQuestion(turn.parts[0].text)));
      const subject = normaliseQuestion(topic?.parts[0].text || context.product || '');
      const neutral = language==='pt';
      const previousText = contents.at(-2)?.parts[0].text || '';
      const photos=/fotos?|fotografias?|imagens?/.test(text)||/^(?:sim|sim claro|claro|gostaria)[.!]*$/.test(text)&&/fotos?|fotografias?|imagens?/.test(normaliseQuestion(previousText));
      const finish = result => {
        const generated = isGeminiReply(result);
        guardPassengerPrices(result, data.facts.products, text+' '+subject, language, context.client==='business');
        guardFamilyInformation(result,context,language);
        if(result.context||Object.keys(context).length)result.context={...validatedContext(result.context),...context,language};
        if(internalOnly(result.reply)){result.reply='Podemos continuar por aqui. Que informação pretende esclarecer?';result.links=[];delete result.media;}
          const supportRoute=result.handoff?.type==='assistencia'||result.links?.some(l=>l.path==='/assistencia/'||l.path.includes('tipo=assistencia'));
          if(supportRoute&&!contents.some(t=>t.role==='user'&&actualFault(t.parts[0].text))){
            result.reply=supportClarification(language);
            result.links=[];delete result.handoff;
          }
        if (language === 'pt') {
          guardPrivateFollowUp(result, context, channel);
          if (/\bsabados?\b/.test(text) && !/avaria|reclamacao|nao funciona/.test(text)) {
            const saturday = directSalesReply(text, null, false, previousText);
            if (saturday) result.reply = saturday.reply;
          }
        }
        if (campaign && language==='pt' && !/pick[ -]?up|cargo|carga|scooter|jardinagem|relvas/.test(subject+' '+text)) {
          result.reply = protectDelivery(result.reply,text);
        }
        result.reply = publicModelText(result.reply);
        if (neutral) result.reply = courteous(result.reply);
        if (inWhatsApp && !result.handoff && !result.salesContact && !/personalizacao sob consulta/.test(normaliseQuestion(result.reply))) {
          if (language==='pt') {
            const photo=vehicleMedia(text,result.reply,subject,previousText,userTurns.at(-2),!neutral);
            const generated=isGeminiReply(result) && photo.reply?.startsWith(result.reply+' ');
            Object.assign(result,photo);
            if(generated) generatedReplies.set(result,result.reply);
          }
        }
        result.reply=oneQuestion(result.reply);
        guardProductLinks(result,data.facts.products,selected,language);
        shortOpening(result, {question: payload.currentMessage || contents.at(-1).parts[0].text, previous: contents.filter(turn=>turn.role==='model').map(turn=>turn.parts[0].text), language, casual: false, ongoing: Boolean(payload.context?.martaIntroduced || payload.context?.speakerRole), preserveLinks: photos});
        if(language==='pt')result.reply=courteous(result.reply);
        guardSessionLanguage(result,language);
        sessionOpening(result,language,!payload.context?.martaIntroduced && !contents.some(t=>t.role==='model'),/\b(?:bot|robo|robot|chatbot|ia|ai|inteligencia artificial|humana?|pessoa|person|assistente virtual)\b/.test(text));
        result.context={...result.context,martaIntroduced:true};
        // Internal metadata is available to channel adapters, outside public JSON.
        Object.defineProperty(result,'telemetry',{value:sessionTelemetry(contents,result.context,language)});
        if (generated && !simpleGreeting(text)) generatedReplies.set(result,result.reply);
        return result;
      };
      const withContext = answer => finish({ ...answer, context: answer.context ?? { ...context, language } });
      const campaign = currentCampaignReference(now());
      const site = await Promise.resolve().then(() => loadSite?.()).catch(() => null);
      const data = site ? publicFacts(site) : { facts: { products: [], catalogueUnavailable:true }, links:new Map() };
      const selected=selectedProduct(data.facts.products,contents,context);
      if(selected)context.product=selected.path.split('/')[2];
      rememberFinance(contents,context);
      const publicContext = validatedContext({ ...context, language: detectedLanguage }, data.links);
      if(language==='pt'){
        const charging=chargingFacts(text);
        if(charging)return withContext(charging);
        const care=customerCareReply(text,context);
        if(care)return withContext(care);
        if(actualFault(text)){
          const route=enquiryReply(['assistencia','support'],language,context.product,channel);
          route.reply='Lamento o transtorno. Vamos tratar do pedido de assistência. '+(selected?'Pode descrever o que aconteceu com '+selected.name+'?':'Qual é o produto ou modelo afetado?');
          return withContext(route);
        }
        if(photos&&!inWhatsApp){
          if(selected)return withContext(guardProductLinks({reply:'',links:[]},data.facts.products,selected,language,true));
          const models=data.facts.products.filter(p=>/\/produtos\/(?:sx-sq3|luzion-tres-rodas|xiangyuan-sx-sq4)\//.test(p.path));
          return withContext({reply:models.length?'As fotografias estão nas páginas dos modelos. Pode consultá-las nestes links.':'Não consigo confirmar as páginas publicadas dos modelos neste momento.',links:models.map(p=>({path:p.path,label:p.name}))});
        }
        const finance=financeFollowup(text,context,selected);
        if(finance)return withContext(finance);
      }
      if (language==='pt' && /^(?:a pronto|pronto pagamento|(?:prefiro|quero|vamos) (?:pagar )?a pronto)[.!]*$/.test(text)
          && !/pick[ -]?up|cargo|scooter|relvas|jardinagem/.test(subject)) {
        const prices=passengerPrices(data.facts.products,context.product || subject,language,context.client==='business');
        return withContext({reply:prices.map(p=>p.reply).join(' ')+' '+(prices.length===1?'Em que concelho pretende receber o veículo?':'Prefere o modelo de 3 ou de 4 rodas?'),links:prices.flatMap(p=>p.links)});
      }
      const reservation = /\b(?:quero|pretendo|vou|vamos|gostava de) (?:reservar|avancar com (?:a )?reserva)\b/.test(text) && !/\bnao (?:quero|pretendo|vou|vamos)\b/.test(text);
      const amResponse = language==='pt' ? progressiveAmOffer(text, context, campaign, channel, contents) : null;
      const chargingObjection=language==='pt' ? chargingObjectionReply(text,previousText,subject,userTurns.at(-2)) : null;
      if(chargingObjection)return withContext(chargingObjection);
      const captureUpdate = !inWhatsApp && (webContactUpdate(text) || webConsentUpdate(text));
      const humanContact = /(?:impaciente|numero|n[uú]mero|contacto|contactar|falar|pessoa|humano|equipa).{0,55}(?:equipa|pessoa|humano|telefone|whatsapp|numero|n[uú]mero)|\bhumano\b/.test(text);
      const identityQuestion = /\b(?:como se chama|com quem estou|es humana|assistente virtual|falar com uma pessoa)\b/.test(text);
      const publicContact = humanContact || /\bqual (?:e )?(?:o )?(?:vosso )?(?:contacto|telefone)\b|\b(?:contacto|numero|telefone) (?:oficial|da luzion|da equipa)\b/.test(text);
      const requestHuman = /\b(?:quero|pretendo|gostava de).{0,25}falar com|\b(?:humano|atendimento humano|fale comigo|contactem|liguem)\b/.test(text);
      if (publicContact && !requestHuman && !captureUpdate && !reservation && !identityQuestion && language === 'pt') {
        const phone = data.facts.shop?.phone || '+351 924 698 832';
        return withContext({ reply: `Pode falar diretamente com a equipa Luzion pelo ${phone}, por telefone ou WhatsApp, ou em /contactos/. Os números pessoais dos colaboradores são privados.`, links: [{ path: '/contactos/', label: 'Contactar a equipa' }] });
      }
      if (/\b(?:verde[ -]?agua|vermelho vivo|turquesa)\b/.test(text) && /\b(?:cor|pintura|pintar|carro|sq[34]|modelo)\b/.test(text+' '+subject)) {
        return withContext({ reply: 'Essa cor não está listada como standard de catálogo. O Rosa Morandi cristal + branco, Orquídea Glaciar + branco e Orquídea Névoa cristalina + branco são as cores standard. Turquesa, verde água ou vermelho vivo ficam como personalização sob consulta, sujeita à viabilidade e eventual custo confirmado pela equipa.', links: [] });
      }
      const priorReservation=contents.slice(0,-1).some(t=>t.role==='user'&&/\b(?:quero|pretendo|vou|vamos|gostava de) (?:reservar|avancar com (?:a )?reserva)\b/.test(normaliseQuestion(t.parts[0].text)));
      if (!amResponse && !inWhatsApp && (reservation || captureUpdate && priorReservation) && (context.name || context.contact || context.consent)) {
        return withContext(webReservationReply(context));
      }
      const style = await learningInstructions(service, text);
      let answer, generationError;
      try {
        answer = await replyWithGemini(providers(req), {
          ...data, facts: { ...data.facts, christmasCampaign: campaign }, context: publicContext,
          instructions: salesInstructions(channel, language) + '\n' + amOfferInstructions + (neutral && language==='pt' ? '\nNeste turno use apenas tratamento neutro. Exemplo: «Pode indicar a sua localidade?»' : language==='pt' ? '\nNeste turno acompanha o tom próximo do cliente e trata-o por tu.' : ''), style
        }, contents, fetchImpl);
        generatedReplies.set(answer,answer.reply);
      } catch (error) {
        generationError = error;
        if (error?.cause) console.warn('Marta generation', channel, chatErrorDetails(error));
      }

      // Safety and consent remain server decisions, independent of generated prose.
      const special = await motorwayReply(contents, context, language, verifyOfficial)
        ?? await licenceReply(contents, language, verifyOfficial);
      if (special) return withContext(special);
      const identity = identityReply(text, language);
      if (identity) return withContext(identity);
      if (amResponse) return withContext(amResponse);
      if(language==='pt' && /diferen[cç]|comparar/.test(text) && /sq ?[34]|rodas|modelos/.test(text+' '+subject) && !/pick[ -]?up|cargo|scooter/.test(text+' '+subject)){
        const models=data.facts.products.filter(p=>['/produtos/luzion-tres-rodas/','/produtos/xiangyuan-sx-sq4/'].includes(p.path));
        const prices=models.filter(p=>p.customerPrice).map(p=>p.name+': '+p.customerPrice+' com IVA incluído');
        const missing=models.length<2||models.some(p=>!p.customerPrice);
        const prefix=prices.length?prices.join('; ')+'. ':'Ainda não consigo confirmar os preços publicados. ';
        return withContext({reply:prefix+'O SQ3 é mais ágil para estacionar em espaços pequenos; o SQ4 oferece maior estabilidade e uma condução mais próxima de um automóvel.'+(missing?' Os valores em falta precisam de confirmação.':''),links:models.map(p=>({path:p.path,label:p.name}))});
      }
      if (!answer && simpleGreeting(text)) return withContext({reply:'',links:[]});
      if (!answer) {
        const identity = identityReply(text, language);
        if (identity) return withContext(identity);
      }
      const carTopic = (category.test(subject) || /\b(?:fotos?|imagens|caracteristicas)\b/.test(text))
        && !/\b(?:scooters?|relvas|jardinagem|pick[ -]?up|carga)\b/.test(subject);
      const blocked = documentState(text,normaliseQuestion(previousText))==='blocked' && !/pronto pagamento/.test(text);
      if (language==='pt' && blocked) {
        const close = directSalesReply(text,campaign,false,previousText);
        if (close) return withContext(close);
      }
      if (!inWhatsApp && reservation && (context.name || context.contact || context.consent || captureUpdate)) {
        const missing = [!context.name && 'nome', !context.contact && 'telefone/WhatsApp ou email', !context.consent && 'consentimento para contacto'].filter(Boolean);
        if (missing.length) {
          const known = [context.name, context.zone, context.payment, context.licence].filter(Boolean).join(' · ');
          return withContext({ reply: `${known ? `Já registei: ${known}. ` : ''}Para a equipa preparar o pedido de reserva falta apenas ${missing.join(' e ')}. Não é necessário indicar o NIF aqui; essa parte fica para o processo seguro.`, links: [{ path: '/contactos/', label: 'Abrir formulário seguro' }], handoff: { type: 'proposta' } });
        }
      }
      const comparison = /diferenc|comparar/.test(text) && /sq ?[34]|rodas|modelos/.test(text+' '+subject) && !/pick[ -]?up|cargo|carga|scooter|relvas|jardinagem/.test(text+' '+subject);
      const invalid = answer && (internalOnly(answer.reply)
        || (comparison && (!/estabilidade|estavel/.test(normaliseQuestion(answer.reply)) || !/agil|estacion|manobr/.test(normaliseQuestion(answer.reply))))
        || /(?:confirmar|validar) a homologacao|encaminhar esta conversa|classificacao\s*:|perfil e dor\s*:|minuta para validacao/.test(normaliseQuestion(answer.reply))
        || (carTopic && /\b(?:scooters?|jardinagem|relvas)\b/.test(normaliseQuestion(answer.reply)))
        || (/\b(?:preco|valor|quanto custa)\b/.test(text) && /\b(?:qual|que) (?:e o |o )?modelo\b/.test(normaliseQuestion(answer.reply)) && !/\d/.test(answer.reply)));
      if (!answer || invalid) {
        const campaignFollowUp = contents.slice(0,-1).some(turn => /\b(?:natal|campanha|inscricao antecipada)\b/.test(normaliseQuestion(turn.parts[0].text)));
        const priorProduct = contents.slice(0,-1).reverse().find(turn => turn.role === 'user'
          && /\b(?:sq ?[34]|[34] rodas|pick[ -]?up|carga|scooters?|motas?|jardinagem|relvas|retroescavadora)\b/.test(normaliseQuestion(turn.parts[0].text)));
        const direct = language === 'pt' && directSalesReply(text, campaign, campaignFollowUp,
          contents.at(-2)?.parts[0].text, normaliseQuestion(priorProduct?.parts[0].text || context.product || ''),
          normaliseQuestion(contents.slice(0,-1).filter(t => t.role === 'user').map(t => t.parts[0].text).join(' ')), data.facts.products);
        if (direct && !reservation) return withContext(direct);
        if (inWhatsApp && language==='pt' && !reservation && !blocked) {
          const photo=vehicleMedia(text,'',subject,previousText,userTurns.at(-2),!neutral);
          if(photo.reply && !/preco|valor|quanto|diferenca|comparar|detalhes|caracteristicas/.test(text))
            return {links:[],context:{...context,language},...photo};
        }
        if (invalid && !reservation) return withContext({reply:'Que utilização tem em mente para o veículo?',links:[]});
        if (invalid) answer=null;
      }
      const asksPowertrain = /\b(?:motor|potencia|bateria|chumbo|100 ah|3000 w)\b/.test(text);
      const namesPickup = /\b(?:pick[ -]?up|caixa de carga)\b/.test(text);
      const recentProduct = [...contents].reverse().find(turn => turn.role === 'user' && /\b(?:sq[34]|pick[ -]?up|caixa de carga)\b/.test(normaliseQuestion(turn.parts[0].text)));
      const modelText = normaliseQuestion(recentProduct?.parts[0].text || context.product || '');
      if (!answer && asksPowertrain && (namesPickup || /\b(?:pick[ -]?up|cargo|caixa de carga)\b/.test(modelText))) {
        return withContext({ reply: 'A potência do motor e a bateria desta versão de carga ainda não estão confirmadas para a configuração Luzion. Queres que a equipa confirme a ficha da versão que procuras?', links: [] });
      }
      if (!answer && asksPowertrain && /\bsq[34]\b/.test(modelText)) {
        const { specs } = withLuzionVehicleSpecs({ slug: /\bsq3\b/.test(modelText) ? 'luzion-tres-rodas' : 'xiangyuan-sx-sq4', categoryId: 'urban' });
        return withContext({ reply: 'Na configuração Luzion de 1.100 mm, o motor é de ' + specs.motorPower + ' e a bateria é de ' + specs.batteryCapacity.toLowerCase().replace(/60 v \/ 100 ah/, '60 V / 100 Ah') + '.', links: [] });
      }
      const legal = () => legalHandoff(language);
      if (!answer && !reservation && isLegalQuestion(text)) return withContext({reply:'Para essa situação específica, consulte o IMT antes de conduzir.',links:[]});
      const asksPrice = /\b(?:qual (?:e )?o valor|quanto custa|quanto custam|qual e o preco|preco (?:final|do|da|com iva|sem iva)|how much (?:is|does|do)|what is the price|quel est le prix|cuanto cuesta)\b/.test(text);
      const requestedAction = /\b(?:quero|pretendo|gostava de) (?:marcar |agendar )?(?:uma )?visita\b/.test(text)
        ? ['demonstracao','demo'] : documentState(text)==='ready' ? ['financiamento','finance']
        : /\b(?:quero|pretendo|gostava de) (?:pedir |uma )?simulacao\b/.test(text)
        ? ['financiamento','finance'] : reservation
          ? ['proposta','proposal'] : contactAction(text);
      const infoOnly = requestedAction?.[0] === 'financiamento' && language === 'pt'
        && !/\b(?:(?:quero|pretendo|gostava de|posso|vamos) (?:pedir |uma |avancar com (?:o |a )?)?(?:simulacao|financiamento|credito)|contactem|liguem)\b/.test(text)
        && documentState(text)!=='ready';
      const action = infoOnly ? null : requestedAction;
      if (action?.[0] === 'test-drive' && (!asksPrice || inWhatsApp) && contents.some(turn => turn.role === 'user'
        && /\b(?:sem carta|perdi a carta|carta suspensa|inibid[ao] de conduzir|driving ban|no driving licen[cs]e)\b/.test(normaliseQuestion(turn.parts[0].text)))) {
        return withContext(legal());
      }
      const productSlug = (action || asksPrice) && site ? rememberedProduct(site.publishedProducts, contents, context) : undefined;
      if (action && (reservation || !asksPrice || inWhatsApp)) {
        const route = enquiryReply(action, language, productSlug || undefined, channel);
        if (reservation && campaign && language==='pt' && !/pick[ -]?up|cargo|carga|scooter|jardinagem|relvas/.test(subject+' '+text)) {
          route.reply = reservationReply(inWhatsApp);
          return withContext(route);
        }
        return withContext(answer ? { ...answer, ...route, reply:answer.reply } : route);
      }
      if (!site && !answer && !asksPrice && generationError) throw generationError;
      if (!site && !answer) return withContext(enquiryReply(inWhatsApp && action ? action : ['informacao', 'catalogue'], language, undefined, channel));
      if (asksPrice && (!action || inWhatsApp) && !/\b(?:autonomia|stock|bateria|entrega|range|battery|disponibilidade)\b/.test(text)) {
        const product = data.facts.products.find(item => item.path === `/produtos/${productSlug}/`);
        const business = publicContext.client === 'business' || /\b(?:empresa|empresarial|business|company|societe|sem iva|excluding vat|sin iva|hors tva)\b/.test(text);
        if (product && ['pt', 'en', 'es', 'fr'].includes(language)) {
          const price = cataloguePriceReply(product, language, business);
          return finish({ ...price,
            context: { ...publicContext, language, product: productSlug } });
        }
      }
      if (!answer) throw generationError;
      if (!action && /\b(?:entrega|sabado|homologacao|prestacoes|credito|financiamento)\b/.test(text))
        answer.links = answer.links.filter(link=>!link.path.startsWith('/contactos/'));
      if (carTopic && !action) {
        answer.links = answer.links.filter(link => !link.path.startsWith('/contactos/') &&
          (!link.path.startsWith('/produtos/') || /^\/produtos\/(?:luzion-tres-rodas|xiangyuan-sx-sq4)\/$/.test(link.path)));
        if (/\b(?:fotos?|imagens|interior|caracteristicas)\b/.test(text) ||
            (asksPrice && !/\bsq ?[34]\b/.test(text))) {
          const paths = ['/produtos/luzion-tres-rodas/','/produtos/xiangyuan-sx-sq4/'];
          answer.links = paths.filter(path=>data.links.has(path)).map(path=>({path,label:data.links.get(path)}));
        }
      }
      if (campaign && answer?.reply && /\bseguro\b/.test(normaliseQuestion(answer.reply)) && /\b(?:natal|campanha)\b/.test(normaliseQuestion(answer.reply))) {
        answer.reply = commercialReplyGuard(answer.reply, text, {}, { campaignDiscussed: true }, campaign, []);
      }
      if (answer?.reply && language === 'pt' && !answer.handoff) {
        const previous = contents.at(-2)?.parts[0].text;
        if (previous && normaliseQuestion(previous) === normaliseQuestion(answer.reply)) {
          answer.reply = withoutRepeatedReply(answer.reply, text, previous);
          answer.links = [];
        }
      }
      return finish(answer);
    }
  };
}

export function supportChatHandler({ origins, allow, send, assistant, ...options }) {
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
      const answer = await support.answer(req, payload);
      let webLead;
      if (answer && options.service && answer.context?.contact) {
        const sessionKey = typeof payload?.sessionId === 'string' ? createHash('sha256').update(payload.sessionId.toLowerCase()).digest('hex') : undefined;
        webLead=await upsertWebLead(options.service, { ...answer.context, sessionKey, model: answer.context.product, handoff: answer.handoff || answer.salesContact });
      }
      if (answer && options.service && typeof payload?.sessionId === 'string' &&
          /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(payload.sessionId)) {
        try {
          const key = createHash('sha256').update(payload.sessionId.toLowerCase()).digest('hex');
          const { data: session, error } = await options.service.from('luzion_web_chat_sessions')
            .select('revision,history,crm_enquiry_id,operator_taken_over_at').eq('session_key',key)
            .gt('expires_at',new Date().toISOString()).maybeSingle();
          if (error) throw error;
          if (!session?.operator_taken_over_at) {
            const history = [...(session?.history || []), {role:'user',text:redact(payload.message)}, {role:'model',text:answer.reply}].slice(-12);
            const saved = await options.service.rpc('luzion_save_web_chat_turn',{
              p_key:key,p_revision:session?.revision || 0,p_turn:randomUUID(),p_history:history,p_answer:answer
            });
            if (saved.error || !saved.data) throw saved.error || new Error('conflict');
            const enquiryId=webLead?.id || session?.crm_enquiry_id;
            if(enquiryId){
              if(!session?.crm_enquiry_id && webLead?.id){
                const linked=await options.service.from('luzion_web_chat_sessions').update({crm_enquiry_id:enquiryId}).eq('session_key',key).is('crm_enquiry_id',null);
                if(linked.error)throw linked.error;
              }
              const stored=await loadProfile(options.service,enquiryId);
              await saveSummary(options.service,enquiryId,classify(history,false,stored));
            }
          }
        } catch(error) { console.warn('Marta session save failed',error.code || 'storage'); }
      }
      return answer ? respond(200, answer) : respond(400, { message: 'Pergunta ou conversa inválida.' });
    } catch (error) {
      if (Number.isInteger(error.cause)) console.error('Support chat Gemini HTTP status', error.cause, error.message);
      return respond(error.cause === 429 ? 503 : 502, { message: 'Não foi possível responder agora. Tente novamente ou fale com a equipa.' });
    }
  };
}

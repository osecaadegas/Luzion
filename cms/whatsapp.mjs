import {stripInternalNotes} from './support-chat-privacy.mjs';
import {martaLanguageCopy} from '../assets/site/languages.mjs';
import { sendVehicleMedia, internalOnly, shortOpening, simpleGreeting, courteous } from './marta-dialogue.mjs';
import { classify, loadProfile, saveSummary } from './marta-triage.mjs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { storeInboundChatMedia } from './chat-media.mjs';
import { extractCustomerText, isRecentCustomerMessage, isValidMetaPhone, verifyMetaSignature } from '../supabase/functions/luzion-whatsapp/logic.mjs';
import { publicProductSlug } from '../assets/site/support-chat-links.mjs';
import { isGeminiReply, chatErrorDetails, MAX_HISTORY_TURNS, MAX_QUESTION, MAX_REPLY, redact } from './support-chat.mjs';
import { validatedContext } from './support-chat-policy.mjs';
import { withoutRepeatedReply } from './support-chat-commercial.mjs';
import { createMetaTransport,createSalesDispatch,salesClaimFromMessage } from './sales-dispatch.mjs';
import { testDriveFlowMessage, testDriveSubmission, testDriveSummary, wantsTestDriveForm } from './whatsapp-test-drive.mjs';

const MAX_WEBHOOK_BYTES = 1_000_000;
const qualifiedRequests = new Set(['test-drive', 'demonstracao', 'financiamento', 'proposta']);
const list = value => Array.isArray(value) ? value : [];

function valueOf({ data, error }) {
  if (error) throw error;
  return data;
}

function safeConversationText(value) {
  return typeof value === 'string' ? stripInternalNotes(value) : '';
}

export function recentConversation(rows) {
  const history = [];
  for (const row of list(rows).slice().reverse()) {
    const { direction, body } = row || {};
    if ((direction !== 'inbound' && direction !== 'outbound') || typeof body !== 'string' || !body.trim()) continue;
    const role = direction === 'inbound' ? 'user' : 'model';
    const limit = role === 'user' ? MAX_QUESTION : MAX_REPLY;
    const last = history.at(-1);
    const text = safeConversationText(body.trim()).slice(0, limit);
    if (last?.role === role) {
      if (last.text !== text) last.text = last.text.concat('\n', text).slice(-limit);
    } else if (last || role === 'user') history.push({ role, text });
  }
  const pending = history.at(-1)?.role === 'user' ? history.pop().text : '';
  return { history: history.slice(-MAX_HISTORY_TURNS), pending };
}

export function pendingContactName(question) {
  if (typeof question !== 'string' || /[?\d@]/.test(question)) return null;
  const explicit = /^(?:o meu nome é|chamo-me|sou (?:o |a )?)\s*/iu;
  const candidate = question.trim().replace(explicit,'').replace(/[.!]$/,'').trim();
  if (!candidate || candidate.length > 80 || /^(?:sim|não|nao|obrigad[oa]|ok|pode|quero|tenho|preciso|prefiro|amanhã|amanha|hoje|bom|boa|olá|ola)\b/iu.test(candidate)) return null;
  const name = /^[\p{Lu}][\p{L}'’-]*(?:\s+(?:(?:da|de|do|dos|das)\s+)?[\p{Lu}][\p{L}'’-]*){0,4}$/u;
  return name.test(candidate) || explicit.test(question.trim()) && /^[\p{L}'’ -]{2,80}$/u.test(candidate) ? candidate : null;
}

function outgoingText(answer, publicOrigin) {
  // Contact requests in WhatsApp stay in the current conversation.
  if (answer.awaitingColour) return answer.reply;
  const links = list(answer.links).filter(({ path }) => /^\/(?:produtos\/(?:[a-z0-9-]+\/)?|assistencia\/|calculadora-poupanca\/)$/u.test(path));
  return [answer.reply, ...links.map(({ label, path }) => `${label} ${new URL(path, publicOrigin).href}`)].join('\n\n');
}

export function whatsappAIDisclosure(reply,first=false,language='pt'){
  if(!first||/atendimento automático|automated support|servicio automático|service automatique|servizio automatico|automatisc|assistente virtual|inteligência artificial|virtual assistant|asistente virtual|assistante virtuelle|KI-Assistentin|assistente virtuale/i.test(reply))return reply;
  const copy=martaLanguageCopy[language.split('-')[0]]||martaLanguageCopy.pt;
  return 'Marta · '+(language==='pt'?'atendimento automático da Luzion':copy.virtual)+'\n'+reply;
}

export async function sendConversationReply({answer,phone,publicOrigin,question,previousReply,sendPayload,reply,discloseAI=false}) {
  if (answer.media?.length) {
    const accepted = await sendVehicleMedia(answer.media,phone,publicOrigin,sendPayload);
    // Meta can accept both URLs before downloading either JPEG. Give the images
    // time to reach the device before submitting the much faster text payload.
    if (accepted) await new Promise(resolve => setTimeout(resolve,4000));
    // Keep links on partial failure and when the customer explicitly asks for the catalogue.
    if (accepted && !/links?|fichas?|site|interior|detalhes/i.test(question)) {
      const text = answer.reply.replace(/https?:\/\/[^\s]+\/produtos\/[^\s]*/gi,'').trim();
      if (text) reply = withoutRepeatedReply(text,question,previousReply);
    }
  }
  reply=whatsappAIDisclosure(reply,discloseAI,answer.context?.language || 'pt');
  const outboundId = await sendPayload(phone,{
    messaging_product:'whatsapp', type:'text', text:{body:reply,preview_url:false}
  });
  return {outboundId,reply};
}

export function whatsappReplyDelay(reply, elapsedMs) {
  const targetMs = Math.min(5000, 3000 + [...reply].length * 10);
  return Math.max(0, targetMs - elapsedMs);
}

export function classifyCommercialConsent(value) {
  const text = String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
    .replace(/[.!?]+$/g, '').replace(/\s+/g, ' ');
  if(/^(?:nao (?:autorizo|aceito|quero ser contactad[oa])|retiro (?:o )?consentimento)\b/.test(text))return 'no';
  if(/\?/.test(value||'') && !/^(?:sim|autorizo|aceito que)\b/.test(text))return 'topic';
  if (/^(?:nao|ainda nao|depois|mais tarde)[., ]+.+/.test(text)) return 'topic';
  if (/^(?:ainda nao|agora nao|depois|mais tarde|nao|nao[, ]+(?:obrigad[oa]|quero|autorizo|aceito|e necessario)|nao obrigado|nao obrigada|prefiro nao|nao autorizo|nao quero|nao e necessario|deixa estar|melhor nao|sem necessidade)$/.test(text)) return 'no';
  if (/^(?:sim|claro|autorizo|aceito|de acordo|estou de acordo|pode|pode pedir|pode enviar|pode contactar|pode passar|sim por favor|sim pode|sim pode pedir|sim pode enviar)$/.test(text)
    || /^sim(?:[, ]|$)/.test(text)
    || /^(?:sim|claro)[, ]+(?:por favor|pode|pode pedir|pode enviar|pode contactar|autorizo)\b/.test(text)
    || /\b(?:autorizo|aceito que|pode pedir|pode enviar|pode contactar|pode passar o meu contacto)\b/.test(text)) return 'yes';
  if (/\b(?:quanto|qual|quais|onde|como|autonomia|preco|cor|carta|modelo|entrega|estoque|stock|bateria|financiamento|carro|vendes|vende|perguntar|produto)\b/.test(text)
    || text.length > 55 || /\?/.test(value || '')) return 'topic';
  return 'ambiguous';
}

export function extractWhatsAppContactDetails(value) {
  const body = String(value || '').slice(0, MAX_QUESTION);
  const email = body.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/iu)?.[0]?.toLowerCase() || null;
  const patterns = [
    /\b(?:o meu nome (?:e|é)|chamo-me|chamo me|pode chamar-me|pode chamar me|o nome correto e|corrigindo,? o nome e)\s+([\p{L}][\p{L}'’ -]{1,78})/iu,
    /^\s*(?:sou o|sou a)\s+(?!de\b|da\b|do\b|dos\b|das\b)([\p{L}][\p{L}'’ -]{1,60})\s*[.!]?\s*$/iu
  ];
  let explicitName = null;
  for (const pattern of patterns) {
    const match = pattern.exec(body);
    if (match) {
      explicitName = match[1].trim().replace(/[.!?,;:]+$/u, '').replace(/\s+/gu, ' ').slice(0, 120);
      break;
    }
  }
  return { explicitName: explicitName && explicitName.length >= 2 ? explicitName : null, email };
}

export async function sendCommercialReferralNotification({ service, settings = {}, sendTemplate, inboundId, phone, name, referral }) {
  const safePhone = /^\d{7,15}$/.test(phone || '') ? phone : '';
  const recipient = String(settings.commercialPhone || '').replace(/\D/g, '');
  const templateName = String(settings.commercialTemplateName || '');
  const language = /^[a-z]{2}_[A-Z]{2}$/.test(settings.commercialTemplateLanguage || '')
    ? settings.commercialTemplateLanguage : 'pt_PT';
  const interest = typeof referral?.interest === 'string' ? referral.interest.slice(0, 140) : '';
  const model = typeof referral?.model === 'string' ? referral.model.slice(0, 100) : null;
  if (!safePhone || !interest || typeof inboundId !== 'string' || !inboundId) return { sent: false, state: 'invalid' };

  const summary = `Interesse confirmado pelo cliente: ${interest}. ${model ? `Modelo confirmado pelo cliente: ${model}.` : 'O cliente não confirmou um modelo específico.'} Autorização para contacto comercial por WhatsApp concedida.`;
  let state;
  try {
    state = valueOf(await service.rpc('luzion_whatsapp_claim_commercial_notification', {
      p_inbound: inboundId, p_phone: safePhone, p_recipient: recipient || null,
      p_interest: interest, p_model: model, p_summary: summary
    }));
  } catch {
    console.error('WhatsApp commercial notification could not be claimed');
    return { sent: false, state: 'failed' };
  }
  if (state === 'sent') return { sent: true, state };
  if (state !== 'claimed') return { sent: false, state: state === 'sending' ? 'sending' : 'failed' };

  const finish = async (status, messageId = null, errorCode = null) => {
    valueOf(await service.rpc('luzion_whatsapp_complete_commercial_notification', {
      p_inbound: inboundId, p_status: status, p_provider_message_id: messageId, p_error_code: errorCode
    }));
  };
  const fail = async code => {
    try { await finish('failed', null, code); }
    catch { console.error('WhatsApp commercial notification failure could not be recorded'); }
    console.warn('WhatsApp commercial notification failed', code);
    return { sent: false, state: 'failed' };
  };

  try {
    valueOf(await service.rpc('luzion_whatsapp_capture_handoff', {
      p_phone: safePhone, p_name: name, p_product: null,
      p_summary: summary, p_timing: null, p_type: 'proposta', p_qualified: true
    }));
  } catch {
    return fail('crm_capture_failed');
  }
  if (!/^\d{7,15}$/.test(recipient) || !/^[a-z0-9_]{1,512}$/.test(templateName)) {
    return fail('configuration_missing');
  }
  try {
    const messageId = await sendTemplate(recipient, {
      name: templateName, language,
      parameters: [name || 'Não indicado', `+${safePhone}`, interest, model || 'Não indicado pelo cliente', summary]
    });
    if (!messageId) return fail('provider_message_id_missing');
    await finish('sent', messageId, null);
    return { sent: true, state: 'sent' };
  } catch {
    return fail('provider_delivery_failed');
  }
}

export function isMartaTestMessage(message, agentId, configuredPhone) {
  const number = configuredPhone?.trim();
  return Boolean(agentId && message?.type === 'text' && /^\+[1-9]\d{6,14}$/.test(number)
    && number === '+' + message.from && !salesClaimFromMessage(message));
}

export function whatsappWebhook({ service, assistant, send, publicOrigin, settings = {}, fetchImpl = fetch,
  transport = createMetaTransport(settings,fetchImpl), sales = createSalesDispatch({ service,transport,publicOrigin,settings }) }) {
  const { verifyToken, appSecret, phoneNumberId, testDriveFlowId } = settings;
  const configured = Boolean(service && verifyToken && appSecret && transport.available);
  const digest = value => createHash('sha256').update(value).digest();
  const testRef = id => digest(id).toString('hex').slice(0,16);
  const headers = { 'Cache-Control': 'no-store' };
  const { graphRequest,sendPayload } = transport;
  const sendMessage = (phone, reply) => sendPayload(phone, {
    messaging_product: 'whatsapp', type: 'text', text: { body: reply, preview_url: false }
  });

  async function flushSales(input) {
    try { await sales.flush(input); }
    catch(error) { console.warn('Marta sales alert queue failed',chatErrorDetails(error)); }
  }

  async function handleMessage(req, message, contacts) {
    const arrivedAt = new Date().toISOString();
    const { from: phone, id, type } = message || {};
    if (!isValidMetaPhone(phone) || typeof id !== 'string' || !id || id.length > 512 || ['reaction', 'system'].includes(type)) return;
    if (!isRecentCustomerMessage(message.timestamp)) {
      console.warn('WhatsApp stale or invalid customer event ignored');
      return;
    }
    const name = contacts.find(contact => contact?.wa_id === phone)?.profile?.name;
    const profileName = typeof name === 'string' ? name.trim().slice(0, 120) : null;
    const submission = testDriveSubmission(message);
    const flowReply = message?.type === 'interactive' && message.interactive?.type === 'nfm_reply';
    const caption=['image','video'].includes(type)?message[type]?.caption:null;
    const question = (submission ? testDriveSummary(submission) : typeof caption==='string'?caption.trim():extractCustomerText(message)).slice(0, MAX_QUESTION);
    const timestamp = new Date(Number(message.timestamp) * 1000);
    const occurredAt = Number.isFinite(timestamp.getTime()) ? timestamp.toISOString() : new Date().toISOString();
    const salesClaim = salesClaimFromMessage(message);
    const agentId = await sales.registerAgentMessage(phone,occurredAt);
    const testMode = isMartaTestMessage(message,agentId,settings.martaTestPhone);
    if (salesClaim || agentId) {
      if (agentId && salesClaim?.leadId && salesClaim.agentId === agentId) {
        const result = await sales.claim(salesClaim.leadId,{agentId,phone,click:id});
        const reply = sales.claimReply(result);
        if (reply) await sendMessage(phone,reply);
      }
      if (agentId) await flushSales({agentId});
      if (!testMode) return;
    }
    valueOf(await service.from('luzion_whatsapp_leads').upsert({ phone_number: phone }, { onConflict: 'phone_number', ignoreDuplicates: true }));
    valueOf(await service.from('luzion_whatsapp_messages').upsert({
      message_id: id, phone_number: phone, direction: 'inbound', body: question, received_at: occurredAt
    }, { onConflict: 'message_id', ignoreDuplicates: true }));

    if(type==='image' || type==='video') {
      try {
        const media=await storeInboundChatMedia({service,settings,fetchImpl,message});
        if(media)valueOf(await service.from('luzion_whatsapp_messages').update(media).eq('message_id',id));
      } catch(error) {
        console.warn('WhatsApp media unavailable',chatErrorDetails(error));
        throw error;
      }
    }
    const submittedContact = extractWhatsAppContactDetails(question);
    const sync = valueOf(await service.rpc('luzion_whatsapp_sync_contact', {
      p_phone: phone, p_message_id: id, p_profile_name: profileName,
      p_explicit_name: submission?.name || submittedContact.explicitName,
      p_email: submittedContact.email, p_message: question
    }));
    valueOf(await service.rpc('luzion_mark_assumed_customer_reply', {
      p_phone: phone, p_message_id: id, p_at: occurredAt
    }));
    let customerName = typeof sync?.contact_name === 'string' ? sync.contact_name : null;
    let contactId = sync?.contact_id;
    // Persist the inbound qualification even when Marta is paused or sending fails.
    if(sync?.status!=='ambiguous' && contactId){
      const stored=await loadProfile(service,contactId);
      await saveSummary(service,contactId,classify([question || ''],false,stored));
    }

    const claim = valueOf(await service.rpc('luzion_whatsapp_claim_reply', { p_phone: phone, p_message: id }));
    if (claim === 'busy') throw new Error('Another WhatsApp reply is in progress');
    if (claim !== 'claimed') return;

    try {
      const startedAt = Date.now();
      const lead = valueOf(await service.from('luzion_whatsapp_leads').select('customer_name,chat_context,handoff_at,operator_taken_over_at,commercial_contact_pending').eq('phone_number', phone).single());
      if (lead.operator_taken_over_at) {
        await service.from('luzion_whatsapp_messages').update({ processing_started_at: null }).eq('message_id', id).is('replied_at', null);
        return;
      }
      const typing = graphRequest({
        messaging_product: 'whatsapp', status: 'read', message_id: id, typing_indicator: { type: 'text' }
      }, 1200).then(response => response.body?.cancel()).catch(() => {});
      const context = validatedContext(lead.chat_context);
      context.contactNameMissing = Boolean(sync?.needs_name);
      let pendingReferral = lead.commercial_contact_pending && typeof lead.commercial_contact_pending === 'object'
        && !Array.isArray(lead.commercial_contact_pending) ? lead.commercial_contact_pending : null;
      let answer = { reply: 'Pode escrever aqui o que pretende saber?' };
      let previousReply = '';
      let customerMessages = [question || ''];
      if (flowReply && !submission) {
        answer = { reply: 'Não consegui ler o formulário. Envie novamente o pedido ou escreva «test drive» para receber um novo formulário.' };
      } else if (submission) {
        const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
        answer = submission.date < today
          ? { reply: 'A data que escolheu já passou. Escreva «test drive» para receber um novo formulário.' }
          : { reply: 'Recebemos o seu pedido de test drive. A equipa Luzion vai confirmar consigo a data e o horário por WhatsApp.',
            handoff: { type: 'test-drive' }, salesContact: { availability: submission.date+' · '+submission.period } };
      } else if (question) {
        let rows;
        try {
          rows = valueOf(await service.from('luzion_whatsapp_messages').select('direction,body').eq('phone_number', phone)
            .neq('message_id', id).lte('created_at', arrivedAt)
            .order('created_at', { ascending: false }).order('received_at', { ascending: false }).order('message_id', { ascending: false })
            .limit(MAX_HISTORY_TURNS * 3));
        } catch (error) {
          console.warn('Marta history read failed', { channel: 'whatsapp', ...chatErrorDetails(error) });
        }
        const { history, pending: previousQuestions } = recentConversation(rows);
        customerMessages = [...(rows || [])].reverse().filter(row=>typeof row.body==='string')
          .map(row=>({role:row.direction==='inbound'?'user':'model',text:row.body}));
        customerMessages.push(question);
        previousReply = history.at(-1)?.role === 'model' ? history.at(-1).text : '';
        const pending = pendingReferral && typeof pendingReferral.requestMessageId === 'string'
          && typeof pendingReferral.interest === 'string' ? pendingReferral : null;
        const consent = pending ? classifyCommercialConsent(question) : null;
        const nameProvided = pending?.consentGranted ? pendingContactName(question) : null;
        if (nameProvided) customerName = nameProvided;
        if (testMode && pending && consent === 'yes') {
          pendingReferral = null;
          answer = { reply: 'Obrigado. Podemos continuar por aqui para esclarecer os detalhes da compra.' };
        } else if (pending && (consent === 'yes' || pending.consentGranted && nameProvided) && sync?.status === 'ambiguous') {
          answer = { reply: 'Obrigado pela autorização. Ainda estou a confirmar se o pedido chegou à equipa. Podemos continuar por aqui.' };
        } else if (pending && consent === 'yes' && !(customerName || lead.customer_name || profileName || context.name)) {
          pendingReferral = {...pending,consentGranted:true};
          answer = { reply: 'Obrigada pela autorização. Como se chama?' };
        } else if (pending && (consent === 'yes' || pending.consentGranted && nameProvided)) {
          answer = { reply: 'Registei a sua autorização. Um colega da Luzion poderá escrever-lhe por WhatsApp a partir de outro número.',
            context: {...context,name:customerName || lead.customer_name || profileName || context.name,consent:true}, salesContact: {} };
          pendingReferral = null;
        } else if (pending && consent === 'no' && !/[?]|\b(?:quanto|qual|onde|como|autonomia|preco|cor|carta|modelo|entrega|stock|bateria|carro|vendes|vende|perguntar)\b/i.test(question)) {
          pendingReferral = null;
          answer = { reply: 'Está bem, não vou partilhar o seu contacto. Se tiver alguma dúvida sobre os microcarros Luzion, continuo por aqui.', context:{...context,consent:false} };
        } else if (pending && consent === 'ambiguous' && !pending.consentGranted) {
          answer = { reply: 'Só para confirmar: autoriza que um colega da equipa comercial da Luzion lhe envie uma mensagem por WhatsApp sobre o interesse que indicou?' };
        } else {
          if (pending && (consent === 'no' || consent === 'topic')) pendingReferral = null;
          try {
            const message = safeConversationText([previousQuestions, question].filter(Boolean).join('\n')).slice(-MAX_QUESTION);
            const knownName = customerName || lead.customer_name || profileName || context.name;
            const customerContext = { ...context, ...(knownName ? {name:knownName} : {}), ...(consent === 'no' ? {consent:false} : pending?.consentGranted ? {consent:true} : {}) };
            const result = await assistant.answer(req, { message, currentMessage: question, history, context:customerContext, phoneCountryCode:phone }, 'whatsapp');
            if (!result?.reply) throw new Error('Empty assistant answer');
            answer = result;
          } catch (error) {
            console.warn('Marta WhatsApp reply failed', { channel: 'whatsapp', historyTurns: history.length, ...chatErrorDetails(error) });
            answer = { reply: 'Estou por aqui para ajudar. O que pretende esclarecer primeiro?' };
          }
        }
      }

      if (simpleGreeting(question) && !pendingReferral && !answer.handoff && !answer.salesContact && !submission) {
        shortOpening(answer,{question,previous:customerMessages.filter(turn=>turn?.role==='model').map(turn=>turn.text),language:answer.context?.language || context.language || 'pt',ongoing:Boolean(context.martaIntroduced)});
      }
      if (internalOnly(answer.reply)) answer = { reply: "Podemos continuar por aqui. Que informação pretende sobre a compra?" };
      const savedProfile=sync?.status==='ambiguous'?{}:await loadProfile(service,contactId);
      const triage = classify(customerMessages,Boolean(answer.salesContact || submission),savedProfile);
      if(sync?.status!=='ambiguous')await saveSummary(service,contactId,triage);
      const unrelatedProduct = /\b(?:bicicleta|bike|bicycle)\b/i.test(question);
      if (unrelatedProduct && answer.handoff && !/\b(?:humano|pessoa|colaborador|liguem|contactem)\b/i.test(question)) {
        answer = { reply: 'De momento não temos bicicletas no catálogo. Se procura mobilidade elétrica, posso mostrar os microcarros SQ3 e SQ4. Que utilização tem em mente?' };
      }
      const sendFlow = Boolean(testDriveFlowId && wantsTestDriveForm(answer) && !submission);
      const salesIntent = ['proposta','financiamento'].includes(answer.handoff?.type);
      const explicitlyRequested = /\b(?:humano|pessoa|colaborador|liguem|contactem|agendar chamada)\b/i.test(question);
      const qualified = Boolean(triage.profile?.zone && triage.profile?.licence && triage.profile?.payment && triage.profile?.model);
      if (answer.handoff && salesIntent && !qualified && !explicitlyRequested && !unrelatedProduct) {
        const missing = !triage.profile?.zone ? 'Em que zona se encontra?'
          : !triage.profile?.licence ? 'Quem vai conduzir já tem carta AM ou outra habilitação válida?'
          : !triage.profile?.payment ? 'Pretende pronto pagamento ou financiamento?'
          : 'Prefere o SQ3 ou o SQ4?';
        answer = { reply: answer.reply.replace(/[^.!?\n]*\?\s*$/u,'').trim() + ' ' + missing };
      }
      const flagFollowUp = Boolean(!testMode && answer.handoff && (explicitlyRequested || qualified || !salesIntent && triage.rating === 'QUENTE') && !sendFlow && (!lead.handoff_at || submission));
      if (!testMode && flagFollowUp && sync?.status !== 'ambiguous' && ['proposta', 'financiamento'].includes(answer.handoff.type)
        && !pendingReferral && !answer.salesContact) {
        const model = /\b(?:sq ?4|4 rodas|quatro rodas)\b/i.test(question) ? 'Luzion SQ4' : /\b(?:sq ?3|3 rodas|três rodas)\b/i.test(question) ? 'Luzion SQ3' : null;
        const interest = model ? `modelo ${model}` : answer.handoff.type === 'financiamento'
          ? 'financiamento de um microcarro Luzion' : 'reserva de um microcarro Luzion';
        const consentQuestion = answer.reply.includes('ficha de reserva')
          ? 'Autoriza que a equipa de Braga o contacte neste mesmo número para preparar a ficha de reserva?'
          : `Autoriza que um colega da Luzion o contacte neste mesmo número por WhatsApp sobre ${model ? 'o ' + interest : 'este pedido'}?`;
        // Keep the commercial explanation, replacing only the final qualification question.
        const explanation = answer.reply.replace(/[^.!?\n]*\?\s*$/u,'').trim();
        answer.reply = [explanation,consentQuestion].filter(Boolean).join(' ');
        pendingReferral = { requestMessageId: id, interest, model };
      }
      if (!testMode && flagFollowUp && sync?.status !== 'ambiguous') {
        const { type: enquiryType, product } = answer.handoff;
        const resolvedProduct = publicProductSlug(product) ? valueOf(await service.from('cms_products')
          .select('id').eq('slug', product).eq('status', 'published').maybeSingle()) : null;
        const saved = valueOf(await service.rpc('luzion_whatsapp_capture_handoff', {
          p_phone: phone, p_name: submission?.name || customerName || lead.customer_name || profileName, p_product: resolvedProduct?.id ?? null,
          p_summary: submission ? testDriveSummary(submission) : null, p_timing: submission?.date || null,
          p_type: enquiryType, p_qualified: qualifiedRequests.has(enquiryType)
        }));
        if (!saved) throw new Error('WhatsApp enquiry was not saved');
        contactId = saved;
      }
      if((answer.context?.language||context.language||'pt')==='pt')answer.reply=courteous(answer.reply);
      const memory = validatedContext({...answer.context ?? context,martaIntroduced:true});
      if (answer.handoff?.type === 'test-drive') memory.commercialIntent = 'test-drive';
      let salesRequested = false;
      if (!testMode && answer.salesContact) {
        try { salesRequested = Boolean(contactId && await sales.prepare(contactId,phone,answer.salesContact.availability)); }
        catch(error) { console.warn('Marta sales contact save failed',chatErrorDetails(error)); }
        if (!salesRequested && !submission) answer.reply = 'Ainda não consegui registar o pedido de contacto. Posso continuar a ajudar por aqui.';
      }
      let reply = sendFlow ? 'Formulário de pedido de test drive enviado.'
        : withoutRepeatedReply(outgoingText(answer,publicOrigin),question,previousReply);
      const delay = whatsappReplyDelay(reply, Date.now() - startedAt);
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      await typing;
      const current = valueOf(await service.from('luzion_whatsapp_leads').select('operator_taken_over_at').eq('phone_number', phone).single());
      if (current.operator_taken_over_at) {
        await service.from('luzion_whatsapp_messages').update({ processing_started_at: null }).eq('message_id', id).is('replied_at', null);
        return;
      }
      let outboundId;
      if (sendFlow) outboundId = await sendPayload(phone, testDriveFlowMessage(testDriveFlowId, id));
      else {
        const sendTracked = async (recipient,payload) => {
          const messageId = await sendPayload(recipient,payload);
          if (testMode && typeof messageId === 'string') console.info('Marta test accepted', {
            ref:testRef(messageId), type:payload.type, model:payload.image?.caption
          });
          return messageId;
        };
        ({outboundId,reply} = await sendConversationReply({answer,phone,publicOrigin,question,previousReply,sendPayload:sendTracked,reply,discloseAI:!previousReply}));
      }
      valueOf(await service.rpc('luzion_whatsapp_complete_reply', {
        p_phone: phone, p_inbound: id, p_outbound: outboundId, p_reply: reply, p_name: customerName,
        p_customer_time: occurredAt,
        p_result: { status: lead.handoff_at || flagFollowUp ? 'human' : memory.product || sendFlow ? 'considering' : 'information',
          handoff: flagFollowUp, chat_context: memory,
          commercial_contact_pending: pendingReferral }
      }));
      // Complete the chat first: its qualification trigger can rebuild the legacy summary.
      if (sync?.status !== 'ambiguous') await saveSummary(service,contactId,triage);
      if (testMode) console.info('Marta WhatsApp test completed', {
        generatedByGemini: isGeminiReply(answer) && reply.startsWith(answer.reply),
        handoff: flagFollowUp, salesRequested
      });
      if (salesRequested) await flushSales({leadId:contactId});
    } catch (error) {
      await service.from('luzion_whatsapp_messages').update({ processing_started_at: null }).eq('message_id', id).is('replied_at', null);
      throw error;
    }
  }

  return async (req, res) => {
    const respond = (code, body) => send(res, code, body, 'text/plain; charset=utf-8', headers);
    if (!configured) return respond(503, 'WhatsApp indisponível.');
    if (req.method === 'GET') {
      const params = new URL(req.url, publicOrigin).searchParams;
      const challenge = params.get('hub.challenge');
      const provided = params.get('hub.verify_token');
      return params.get('hub.mode') === 'subscribe' && challenge && provided && timingSafeEqual(digest(provided), digest(verifyToken))
        ? respond(200, challenge) : respond(403, 'Acesso recusado.');
    }
    if (req.method !== 'POST') return send(res, 405, 'Método indisponível.', 'text/plain; charset=utf-8', { ...headers, Allow: 'GET, POST' });
    if (Number(req.headers['content-length']) > MAX_WEBHOOK_BYTES) return respond(413, 'Pedido demasiado grande.');
    const chunks = [];
    let length = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      length += chunk.length;
      if (length > MAX_WEBHOOK_BYTES) {
        req.resume();
        return respond(413, 'Pedido demasiado grande.');
      }
      chunks.push(chunk);
    }
    const raw = Buffer.concat(chunks);
    if (!await verifyMetaSignature(raw, req.headers['x-hub-signature-256'], appSecret)) return respond(403, 'Acesso recusado.');
    let payload;
    try { payload = JSON.parse(raw.toString('utf8')); }
    catch { return respond(400, 'Formato inválido.'); }

    try {
      if (payload?.object === 'whatsapp_business_account') {
        for (const entry of list(payload.entry)) {
          for (const change of list(entry?.changes)) {
            const value = change?.value;
            if (value?.metadata?.phone_number_id !== phoneNumberId) continue;
            for (const status of list(value.statuses)) {
              if (typeof status?.id !== 'string' || typeof status.recipient_id !== 'string'
                || settings.martaTestPhone?.trim() !== '+' + status.recipient_id
                || !['sent','delivered','read','failed'].includes(status.status)) continue;
              console.info('Marta test receipt', {
                ref:testRef(status.id), status:status.status, at:Number(status.timestamp),
                code:Number(status.errors?.[0]?.code) || undefined
              });
            }
            for (const message of list(value.messages)) await handleMessage(req, message, list(value.contacts));
          }
        }
      }
      return send(res, 200, '{"received":true}', 'application/json; charset=utf-8', headers);
    } catch (error) {
      console.error('WhatsApp webhook processing failed', {
        providerStatus:Number.isInteger(error.cause)?error.cause:undefined,
        code:typeof error.code==='string'?error.code:undefined,
        stage:typeof error.message==='string'?error.message.slice(0,120):'processing'
      });
      return respond(500, 'Não foi possível processar a mensagem.');
    }
  };
}

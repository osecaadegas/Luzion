const MAX_REPLY_LENGTH = 900;
export const DEFAULT_GEMINI_MODEL = 'gemini-3.1-pro-preview';

export function geminiModel(value = DEFAULT_GEMINI_MODEL) {
  if (!/^gemini-[a-z0-9.-]+-pro(?:-[a-z0-9.-]+)?$/.test(value)) throw new Error('GEMINI_MODEL deve identificar um modelo Gemini Pro.');
  return value;
}

export function conversationForGemini(history) {
  return history.slice(-12).map(({ direction, body }) => ({
    direction,
    body: cleanText(body, 1800)
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')
      .replace(/\bPT50(?:[ -]?\d){21}\b/gi, '[IBAN]')
      .replace(/(?<!\p{L})\+?\d(?:[ .()-]?\d){8,14}(?!\d)/gu, '[número]'),
  }));
}

export function requestsHuman(message) {
  const text=message.normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase();
  return /^(humano|atendimento humano)[.!?\s]*$/.test(text)
    || /^(?:(?:ola|bom dia|boa tarde)[,.!]?\s+)?(?:quero|preciso de|gostaria de|posso) falar com (?:um humano|uma pessoa|a equipa|um vendedor|alguem)\b/.test(text);
}

export function extractCustomerText(message) {
  if (message?.type === 'text') return message.text?.body?.trim() || '';
  if (message?.type === 'interactive') {
    return message.interactive?.button_reply?.title?.trim()
      || message.interactive?.list_reply?.title?.trim()
      || '';
  }
  if (message?.type === 'button') return message.button?.text?.trim() || '';
  return '';
}

export function parseGeminiAnswer(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid Gemini response');
  }
  const reply = typeof parsed.reply === 'string' ? parsed.reply.trim().slice(0, MAX_REPLY_LENGTH) : '';
  if (!reply) throw new Error('Gemini reply is empty');

  return {
    reply,
    modelInterest: cleanText(parsed.modelInterest, 120),
    productId: cleanText(parsed.productId, 100),
    purchaseTiming: cleanText(parsed.purchaseTiming, 120),
    summary: cleanText(parsed.summary, 500),
    wantsQuote: parsed.wantsQuote === true,
    wantsTestDrive: parsed.wantsTestDrive === true,
    wantsDemo: parsed.wantsDemo === true,
    wantsFinance: parsed.wantsFinance === true,
    readyToBuy: parsed.readyToBuy === true,
    wantsHuman: parsed.wantsHuman === true,
  };
}

function cleanText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

export function classifyLead(previous, answer) {
  const wantsQuote = Boolean(previous?.wants_quote || answer.wantsQuote);
  const wantsTestDrive = Boolean(previous?.wants_test_drive || answer.wantsTestDrive);
  const wantsDemo = answer.wantsDemo === true;
  const wantsFinance = answer.wantsFinance === true;
  const readyToBuy = Boolean(previous?.ready_to_buy || answer.readyToBuy);
  const modelInterest = answer.modelInterest || previous?.model_interest || '';
  const purchaseTiming = answer.purchaseTiming || previous?.purchase_timing || '';
  const qualified = wantsQuote || wantsTestDrive || wantsDemo || wantsFinance || readyToBuy;
  const handoff = answer.wantsHuman || qualified;
  const enquiryType = wantsTestDrive ? 'test-drive' : wantsDemo ? 'demonstracao' : wantsFinance ? 'financiamento'
    : wantsQuote || readyToBuy ? 'proposta' : 'informacao';

  return {
    status: handoff ? 'human' : (modelInterest || purchaseTiming || readyToBuy ? 'considering' : 'information'),
    model_interest: modelInterest,
    purchase_timing: purchaseTiming,
    wants_quote: wantsQuote,
    wants_test_drive: wantsTestDrive,
    ready_to_buy: readyToBuy,
    summary: answer.summary || previous?.summary || '',
    qualified,
    enquiryType,
    handoff,
  };
}

export function isValidMetaPhone(value) {
  return typeof value === 'string' && /^\d{7,15}$/.test(value);
}

// Meta may redeliver a previously failed webhook long after a conversation was
// handled manually. Never turn that retry into a new outbound conversation.
export function isRecentCustomerMessage(timestamp, now = Date.now()) {
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds) || seconds <= 0) return false;
  const age = now - seconds * 1000;
  return age >= -120_000 && age <= 600_000;
}

export async function verifyMetaSignature(rawBody, signature, appSecret) {
  if (!appSecret || !signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
  const hex = signature.slice(7);
  const bytes = new Uint8Array(hex.match(/../g).map((part) => parseInt(part, 16)));
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(appSecret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'],
  );
  return crypto.subtle.verify('HMAC', key, bytes, rawBody);
}

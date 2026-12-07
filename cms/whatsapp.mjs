import { createHash, timingSafeEqual } from 'node:crypto';
import { extractCustomerText, isValidMetaPhone, verifyMetaSignature } from '../supabase/functions/luzion-whatsapp/logic.mjs';
import { publicProductSlug } from '../assets/site/support-chat-links.mjs';
import { MAX_HISTORY_TURNS, MAX_QUESTION, MAX_REPLY } from './support-chat.mjs';
import { enquiryReply, validatedContext } from './support-chat-policy.mjs';

const MAX_WEBHOOK_BYTES = 1_000_000;
const qualifiedRequests = new Set(['test-drive', 'demonstracao', 'financiamento', 'proposta']);
const list = value => Array.isArray(value) ? value : [];

function valueOf({ data, error }) {
  if (error) throw error;
  return data;
}

function recentConversation(rows) {
  const history = [];
  let question;
  for (const { direction, body } of rows.reverse()) {
    if (direction === 'inbound') question = body?.trim().slice(0, MAX_QUESTION);
    else if (question && body?.trim()) {
      history.push({ role: 'user', text: question }, { role: 'model', text: body.trim().slice(0, MAX_REPLY) });
      question = undefined;
    }
  }
  return history.slice(-MAX_HISTORY_TURNS);
}

function outgoingText(answer, publicOrigin) {
  // Contact requests in WhatsApp stay in the current conversation.
  const links = list(answer.links).filter(({ path }) => /^\/(?:produtos\/(?:[a-z0-9-]+\/)?|assistencia\/|calculadora-poupanca\/)$/u.test(path));
  return [answer.reply, ...links.map(({ label, path }) => `${label} ${new URL(path, publicOrigin).href}`)].join('\n\n');
}

export function whatsappWebhook({ service, assistant, send, publicOrigin, settings = {}, fetchImpl = fetch }) {
  const { verifyToken, appSecret, accessToken, phoneNumberId, graphVersion = 'v27.0' } = settings;
  const configured = Boolean(service && verifyToken && appSecret && accessToken && /^\d+$/.test(phoneNumberId || '') && /^v\d{1,3}\.0$/.test(graphVersion));
  const digest = value => createHash('sha256').update(value).digest();
  const headers = { 'Cache-Control': 'no-store' };

  async function sendMessage(phone, reply) {
    const response = await fetchImpl(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: reply, preview_url: false } }),
      signal: AbortSignal.timeout(6000)
    });
    if (!response.ok) throw new Error('WhatsApp delivery failed', { cause: response.status });
    const id = (await response.json()).messages?.[0]?.id;
    if (typeof id !== 'string' || !id) throw new Error('WhatsApp delivery missing ID');
    return id;
  }

  async function handleMessage(req, message, contacts) {
    const { from: phone, id, type } = message || {};
    if (!isValidMetaPhone(phone) || typeof id !== 'string' || !id || id.length > 512 || ['reaction', 'system'].includes(type)) return;
    const name = contacts.find(contact => contact?.wa_id === phone)?.profile?.name;
    const customerName = typeof name === 'string' ? name.trim().slice(0, 120) : null;
    const question = extractCustomerText(message).slice(0, MAX_QUESTION);
    const timestamp = new Date(Number(message.timestamp) * 1000);
    const occurredAt = Number.isFinite(timestamp.getTime()) ? timestamp.toISOString() : new Date().toISOString();
    valueOf(await service.from('luzion_whatsapp_leads').upsert({ phone_number: phone }, { onConflict: 'phone_number', ignoreDuplicates: true }));
    valueOf(await service.from('luzion_whatsapp_messages').upsert({
      message_id: id, phone_number: phone, direction: 'inbound', body: question, received_at: occurredAt
    }, { onConflict: 'message_id', ignoreDuplicates: true }));

    const claim = valueOf(await service.rpc('luzion_whatsapp_claim', { p_phone: phone, p_message: id }));
    if (claim === 'busy') throw new Error('Another WhatsApp reply is in progress');
    if (claim !== 'claimed') return;

    try {
      const lead = valueOf(await service.from('luzion_whatsapp_leads').select('customer_name,chat_context,automation_resumed_at').eq('phone_number', phone).single());
      const context = validatedContext(lead.chat_context);
      let answer = { reply: 'Posso ajudar por escrito. Envie a sua pergunta em texto ou escreva «humano» para falar com a equipa Luzion.' };
      if (question) {
        let previous = service.from('luzion_whatsapp_messages').select('direction,body').eq('phone_number', phone)
          .not('replied_at', 'is', null);
        if (lead.automation_resumed_at) previous = previous.gte('created_at', lead.automation_resumed_at);
        const rows = valueOf(await previous.order('replied_at', { ascending: false }).order('direction', { ascending: false }).limit(MAX_HISTORY_TURNS));
        const history = recentConversation(rows);
        try {
          answer = await assistant.answer(req, { message: question, history, context }, 'whatsapp');
        } catch {
          console.warn('WhatsApp support reply unavailable');
          answer = enquiryReply(['informacao', 'catalogue'], context.language || 'pt', undefined, 'whatsapp');
        }
      }

      if (answer.handoff) {
        const { type: enquiryType, product } = answer.handoff;
        const resolvedProduct = publicProductSlug(product) ? valueOf(await service.from('cms_products')
          .select('id').eq('slug', product).eq('status', 'published').maybeSingle()) : null;
        const saved = valueOf(await service.rpc('luzion_whatsapp_capture_handoff', {
          p_phone: phone, p_name: customerName || lead.customer_name, p_product: resolvedProduct?.id ?? null,
          p_summary: null, p_timing: null, p_type: enquiryType, p_qualified: qualifiedRequests.has(enquiryType)
        }));
        if (!saved) throw new Error('WhatsApp enquiry was not saved');
      }
      const memory = validatedContext({ ...context, ...answer.context });
      const reply = outgoingText(answer, publicOrigin);
      const outboundId = await sendMessage(phone, reply);
      valueOf(await service.rpc('luzion_whatsapp_complete_reply', {
        p_phone: phone, p_inbound: id, p_outbound: outboundId, p_reply: reply, p_name: customerName,
        p_customer_time: occurredAt,
        p_result: { status: answer.handoff ? 'human' : memory.product ? 'considering' : 'information',
          handoff: Boolean(answer.handoff), chat_context: memory }
      }));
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
            for (const message of list(value.messages)) await handleMessage(req, message, list(value.contacts));
          }
        }
      }
      return send(res, 200, '{"received":true}', 'application/json; charset=utf-8', headers);
    } catch (error) {
      console.error('WhatsApp webhook processing failed', Number.isInteger(error.cause) ? error.cause : 'processing');
      return respond(500, 'Não foi possível processar a mensagem.');
    }
  };
}

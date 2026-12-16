import { chatEnquirySessionStorage, supportEnquiryPath, supportLinkHref } from './support-chat-links.mjs';

export function remainingReplyDelay(reply, elapsedMs) {
  const characterCount = [...reply.trim()].length;
  const targetMs = Math.min(5_000, 700 + characterCount * 12);
  return Math.max(0, targetMs - elapsedMs);
}

const root = globalThis.document?.querySelector('[data-support-chat]');

if (root && typeof HTMLDialogElement !== 'undefined') {
  const launcher = root.querySelector('[data-chat-open]');
  const dialog = root.querySelector('dialog');
  const close = root.querySelector('[data-chat-close]');
  const body = root.querySelector('[data-chat-body]');
  const intro = root.querySelector('[data-chat-intro]');
  const messages = root.querySelector('[data-chat-messages]');
  const status = root.querySelector('[data-chat-status]');
  const form = root.querySelector('[data-chat-form]');
  const input = form.elements.message;
  const send = form.querySelector('button');
  const endpoint = root.dataset.supportChat;
  const assistantName = root.querySelector('#support-chat-title').textContent;
  const sessionId = globalThis.crypto?.randomUUID?.();
  const history = [];
  let pendingTurn;
  let context;
  let available = false;
  let checking = false;
  let sending = false;

  function scrollToLatest() {
    body.scrollTop = body.scrollHeight;
  }

  function isNearLatest() {
    return dialog.open && body.scrollHeight - body.scrollTop - body.clientHeight < 32;
  }

  function actionLink(path, label) {
    const href = supportLinkHref(path, endpoint, window.location.href, root.dataset.supportWhatsapp);
    if (!href || typeof label !== 'string') return null;
    const link = document.createElement('a');
    link.href = href;
    const localContact = sessionId && path.startsWith('/contactos/?') && new URL(href, window.location.href).origin === window.location.origin;
    if (localContact) {
      link.addEventListener('click', () => {
        try { sessionStorage.setItem(chatEnquirySessionStorage, sessionId); } catch {}
      });
    } else if (href.startsWith('https://') || href.startsWith('http://')) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    link.textContent = label;
    return link;
  }

  function showContactOption() {
    const link = actionLink(supportEnquiryPath('informacao'), 'Contactar a Luzion');
    if (link) status.append(' ', link);
  }

  function addMessage(role, text, links = []) {
    const item = document.createElement('li');
    item.className = `support-chat__message support-chat__message--${role}`;
    const speaker = document.createElement('strong');
    speaker.className = 'sr-only';
    speaker.textContent = role === 'user' ? 'A sua pergunta: ' : `${assistantName}: `;
    item.append(speaker, document.createTextNode(text));
    const actions = document.createElement('div');
    actions.className = 'support-chat__links';
    for (const { path, label } of links) {
      const link = actionLink(path, label);
      if (link) actions.append(link);
    }
    if (actions.childElementCount) item.append(actions);
    messages.append(item);
    return item;
  }

  async function checkAvailability() {
    if (available || checking) return;
    checking = true;
    status.textContent = 'A ligar ao assistente…';
    try {
      const response = await fetch(endpoint, { credentials: 'same-origin', signal: AbortSignal.timeout(6000) });
      available = response.ok && (await response.json()).available === true;
    } catch {
      available = false;
    } finally {
      checking = false;
      status.textContent = available ? '' : 'O chat está temporariamente indisponível. Tente novamente mais tarde.';
      if (!available) showContactOption();
      form.hidden = !available;
      intro.hidden = !available || history.length > 0;
    }
  }

  async function ask() {
    const text = input.value.trim();
    if (!text || !available || sending) return;
    const startedAt = performance.now();
    sending = true;
    send.disabled = true;
    input.readOnly = true;
    intro.hidden = true;
    const pending = addMessage('user', text);
    input.value = '';
    const turnId = sessionId && (pendingTurn?.message === text ? pendingTurn.id : crypto.randomUUID());
    if (turnId) pendingTurn = { id: turnId, message: text };
    status.textContent = 'A preparar a resposta…';
    scrollToLatest();
    try {
      const response = await fetch(endpoint, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sessionId ? { message: text, sessionId, turnId } : { message: text, history, context }),
        signal: AbortSignal.timeout(22000)
      });
      if (!response.ok) throw new Error(String(response.status));
      const answer = await response.json();
      if (answer.paused) {
        pending.remove();
        pendingTurn = null;
        status.textContent = 'A equipa Luzion está a acompanhar o teu pedido. A Marta responderá aqui quando a conversa for retomada.';
        return;
      }
      if (typeof answer.reply !== 'string' || !answer.reply.trim()) throw new Error('Empty reply');
      const delay = remainingReplyDelay(answer.reply, performance.now() - startedAt);
      pendingTurn = null;
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
      const followLatest = isNearLatest();
      status.textContent = '';
      addMessage('model', answer.reply, Array.isArray(answer.links) ? answer.links : []);
      if (answer.context && typeof answer.context === 'object' && !Array.isArray(answer.context)) context = answer.context;
      history.push({ role: 'user', text }, { role: 'model', text: answer.reply });
      if (history.length > 12) history.splice(0, history.length - 12);
      if (followLatest) scrollToLatest();
    } catch (error) {
      const followLatest = isNearLatest();
      pending.remove();
      input.value = text;
      status.textContent = error.message === '429'
        ? 'Foram enviadas várias perguntas. Aguarde um momento antes de tentar novamente.'
        : 'Não foi possível responder agora. Tente novamente.';
      if (error.message !== '429') showContactOption();
      if (followLatest) scrollToLatest();
    } finally {
      send.disabled = false;
      input.readOnly = false;
      sending = false;
    }
  }

  launcher.addEventListener('click', () => {
    dialog.show();
    void checkAvailability();
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') dialog.close();
  });
  dialog.addEventListener('close', () => launcher.focus({ preventScroll: true }));
  form.addEventListener('submit', event => {
    event.preventDefault();
    void ask();
  });
  root.hidden = false;
}

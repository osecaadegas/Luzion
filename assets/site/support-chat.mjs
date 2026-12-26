import {martaLanguageCopy,supportedLanguage} from './languages.mjs';
import { chatEnquirySessionStorage, supportEnquiryPath, supportLinkHref } from './support-chat-links.mjs';

export function remainingReplyDelay(reply, elapsedMs) {
  const characterCount = [...reply.trim()].length;
  const targetMs = Math.min(5_000, 700 + characterCount * 12);
  return Math.max(0, targetMs - elapsedMs);
}

const root = globalThis.document?.querySelector('[data-support-chat]');
const chatStateKey = 'luzion-support-chat-state-v1';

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
  const history = [];
  const visibleHistory = [];
  let sessionId;
  let context;
  let available = false;
  let checking = false;
  let sending = false;
  // The page can be translated by GEO; that is not a customer language signal.
  let initialLanguage=supportedLanguage(new URL(location.href).searchParams.get('lang'))||'pt';
  try { initialLanguage=supportedLanguage(sessionStorage.getItem('luzion-site-language'))||initialLanguage; } catch {}
  let copy=martaLanguageCopy[initialLanguage];
  function localizeChat(language){
    copy=martaLanguageCopy[supportedLanguage(language)||'pt'];
    launcher.querySelector('span').textContent=copy.launcher;
    root.querySelector('.support-chat__header p').textContent=copy.virtual;
    const notice=root.querySelector('.support-chat__privacy small');
    notice.firstChild.textContent=copy.privacy+' ';
    notice.querySelector('a').textContent=copy.privacyLink;
    close.setAttribute('aria-label',copy.close);
    form.querySelector('label').textContent=copy.question;input.placeholder=copy.placeholder;send.textContent=copy.send;
    intro.textContent=copy.greeting;
  }
  document.addEventListener('luzion:language',event=>{
    if(history.length || visibleHistory.some(entry=>entry.role==='user'))return;
    if(!event.detail?.explicit)return;
    initialLanguage=supportedLanguage(event.detail?.language)||'pt';context={...context,language:initialLanguage};localizeChat(initialLanguage);
  });

  function saveState() {
    try { sessionStorage.setItem(chatStateKey, JSON.stringify({ sessionId, context, history, visibleHistory: visibleHistory.slice(-30), open: dialog.open })); } catch {}
  }

  try {
    const saved = JSON.parse(sessionStorage.getItem(chatStateKey) || 'null');
    if (saved && typeof saved === 'object') {
      sessionId = typeof saved.sessionId === 'string' ? saved.sessionId : undefined;
      context = saved.context && typeof saved.context === 'object' && !Array.isArray(saved.context) ? saved.context : undefined;
      for (const entry of Array.isArray(saved.history) ? saved.history.slice(-6) : []) {
        if (['user', 'model'].includes(entry?.role) && typeof entry.text === 'string') history.push({ role: entry.role, text: entry.text.slice(0, 4000) });
      }
      for (const entry of Array.isArray(saved.visibleHistory) ? saved.visibleHistory.slice(-30) : []) {
        if (!['user', 'model'].includes(entry?.role) || typeof entry.text !== 'string') continue;
        const links = Array.isArray(entry.links) ? entry.links.filter(link => typeof link?.path === 'string' && typeof link?.label === 'string').slice(0, 4) : [];
        visibleHistory.push({ role: entry.role, text: entry.text.slice(0, 4000), links });
        addMessage(entry.role, entry.text.slice(0, 4000), links);
      }
      if (saved.open === true) queueMicrotask(() => { dialog.showModal(); void checkAvailability(); scrollToLatest(); });
    }
  } catch {}

  context={language:initialLanguage,...context};
  localizeChat(context.language);

  function scrollToLatest() {
    body.scrollTop = body.scrollHeight;
  }

  function isNearLatest() {
    return dialog.open && body.scrollHeight - body.scrollTop - body.clientHeight < 32;
  }

  function actionLink(path, label) {
    const href = supportLinkHref(path, endpoint, window.location.href);
    if (!href || typeof label !== 'string') return null;
    const link = document.createElement('a');
    link.href = href;
    if (href.startsWith('https://') || href.startsWith('http://')) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    link.textContent = label;
    return link;
  }

  function showContactOption() {
    const link = actionLink(supportEnquiryPath('informacao'), copy.contact);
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
    status.textContent = copy.connecting;
    try {
      const response = await fetch(endpoint, { credentials: 'same-origin', signal: AbortSignal.timeout(6000) });
      available = response.ok && (await response.json()).available === true;
    } catch {
      available = false;
    } finally {
      checking = false;
      status.textContent = available ? '' : copy.unavailable;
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
    status.textContent = copy.preparing;
    scrollToLatest();
    try {
      const response = await fetch(endpoint, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, history, context, sessionId: sessionId ??= globalThis.crypto?.randomUUID?.() }), signal: AbortSignal.timeout(22000)
      });
      if (!response.ok) throw new Error(String(response.status));
      const answer = await response.json();
      if (typeof answer.reply !== 'string' || !answer.reply.trim()) throw new Error('Empty reply');
      try { if (sessionId) sessionStorage.setItem(chatEnquirySessionStorage,sessionId); } catch {}
      const delay = remainingReplyDelay(answer.reply, performance.now() - startedAt);
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
      const followLatest = isNearLatest();
      status.textContent = '';
      addMessage('model', answer.reply, Array.isArray(answer.links) ? answer.links : []);
      if (answer.context?.language) localizeChat(answer.context.language);
      if (answer.context && typeof answer.context === 'object' && !Array.isArray(answer.context)) context = answer.context;
      if (history.length === 0) document.dispatchEvent(new Event('luzion:marta-conversation'));
      history.push({ role: 'user', text }, { role: 'model', text: answer.reply });
      if (history.length > 6) history.splice(0, history.length - 6);
      visibleHistory.push({ role: 'user', text }, { role: 'model', text: answer.reply, links: Array.isArray(answer.links) ? answer.links : [] });
      if (visibleHistory.length > 30) visibleHistory.splice(0, visibleHistory.length - 30);
      saveState();
      if (followLatest) scrollToLatest();
    } catch (error) {
      const followLatest = isNearLatest();
      pending.remove();
      input.value = text;
      status.textContent = error.message === '429'
        ? copy.limit
        : copy.error;
      if (error.message !== '429') showContactOption();
      if (followLatest) scrollToLatest();
    } finally {
      send.disabled = false;
      input.readOnly = false;
      sending = false;
    }
  }

  launcher.addEventListener('click', () => {
    dialog.showModal();
    saveState();
    void checkAvailability();
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { saveState(); launcher.focus({ preventScroll: true }); });
  form.addEventListener('submit', event => {
    event.preventDefault();
    void ask();
  });
  root.hidden = false;
}

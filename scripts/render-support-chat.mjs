import { supportAssistantName } from '../data/site.mjs';

const chatIcon = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2 1.1-4.3A7.5 7.5 0 1 1 20 11.5Z"/><path d="M8 11.5h8M8 14.5h5"/></svg>';

export function renderSupportChat(endpoint, escape) {
  return `<div class="support-chat" data-support-chat="${escape(endpoint)}" hidden>
    <button class="support-chat__launcher" type="button" data-chat-open aria-haspopup="dialog" aria-controls="support-chat-dialog">${chatIcon}<span>Apoio ao cliente</span></button>
    <dialog class="support-chat__dialog" id="support-chat-dialog" aria-labelledby="support-chat-title">
      <header class="support-chat__header">
        <img class="support-chat__avatar" src="/assets/site/support-assistant.jpg" width="44" height="44" alt="" decoding="async">
        <div><h2 id="support-chat-title">${escape(supportAssistantName)}</h2><p>Atendimento automático da Luzion</p></div>
        <button class="support-chat__close" type="button" data-chat-close aria-label="Fechar chat" autofocus>×</button>
      </header>
      <p class="support-chat__privacy"><small>Este é um canal de atendimento automático da Luzion. Não envie dados sensíveis. <a href="/privacidade/">Privacidade</a></small></p>
      <div class="support-chat__body" data-chat-body role="region" aria-label="Histórico da conversa" tabindex="0">
        <p class="support-chat__intro" data-chat-intro hidden>Olá! Em que posso ajudar?</p>
        <ol class="support-chat__messages" aria-label="Conversa" role="log" aria-live="polite" data-chat-messages></ol>
        <p class="support-chat__status" role="status" data-chat-status></p>
      </div>
      <form class="support-chat__form" data-chat-form hidden>
        <label class="sr-only" for="support-chat-message">A sua pergunta</label>
        <input id="support-chat-message" name="message" placeholder="Escreva a sua pergunta" maxlength="700" autocomplete="off" enterkeyhint="send" required>
        <button type="submit">Enviar</button>
      </form>
    </dialog>
  </div><script type="module" src="/assets/site/support-chat.mjs?v=7"></script>`;
}

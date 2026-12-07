const chatIcon = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2 1.1-4.3A7.5 7.5 0 1 1 20 11.5Z"/><path d="M8 11.5h8M8 14.5h5"/></svg>';

export function renderSupportChat(endpoint, escape) {
  return `<div class="support-chat" data-support-chat="${escape(endpoint)}" hidden>
    <button class="support-chat__launcher" type="button" data-chat-open aria-haspopup="dialog" aria-controls="support-chat-dialog">${chatIcon}<span>Apoio ao cliente</span></button>
    <dialog class="support-chat__dialog" id="support-chat-dialog" aria-labelledby="support-chat-title">
      <header class="support-chat__header">
        <span class="support-chat__icon">${chatIcon}</span>
        <div><h2 id="support-chat-title">Apoio ao cliente</h2><p>Assistente virtual Luzion</p></div>
        <button class="support-chat__close" type="button" data-chat-close aria-label="Fechar chat" autofocus>×</button>
      </header>
      <div class="support-chat__body" data-chat-body>
        <div class="support-chat__intro" data-chat-intro hidden>
          <p>Olá! Em que posso ajudar?</p>
          <div class="support-chat__topics" aria-label="Perguntas sugeridas">
            <button type="button" data-chat-topic>Que microcarros têm no catálogo?</button>
            <button type="button" data-chat-topic>Qual é o horário da loja?</button>
            <button type="button" data-chat-topic>Como posso pedir um test drive?</button>
          </div>
        </div>
        <ol class="support-chat__messages" aria-label="Conversa" role="log" aria-live="polite" data-chat-messages></ol>
        <p class="support-chat__status" role="status" data-chat-status></p>
      </div>
      <footer class="support-chat__footer">
        <form class="support-chat__form" data-chat-form hidden>
          <p class="support-chat__privacy" id="support-chat-privacy">As mensagens são processadas pela Google (Gemini). Evite partilhar dados pessoais. <a href="/politica-privacidade/">Privacidade</a></p>
          <div class="support-chat__compose">
            <label class="sr-only" for="support-chat-message">A sua pergunta</label>
            <input id="support-chat-message" name="message" placeholder="Escreva a sua pergunta" maxlength="700" autocomplete="off" enterkeyhint="send" aria-describedby="support-chat-privacy" required>
            <button type="submit">Enviar</button>
          </div>
        </form>
        <a class="support-chat__contact" href="/contactos/">Falar com a equipa <span aria-hidden="true">↗</span></a>
      </footer>
    </dialog>
  </div><script type="module" src="/assets/site/support-chat.mjs"></script>`;
}

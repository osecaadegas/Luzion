export function bragaSection(business) {
  const directions = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(business.mapCoordinates);
  const whatsapp = 'https://wa.me/' + business.phoneHref.replace(/\D/g,'');
  const pin = '<svg aria-hidden="true" width="15" height="17" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M12 23S3 14 3 9a9 9 0 1 1 18 0c0 5-9 14-9 14M9 9a3 3 0 1 0 6 0 3 3 0 1 0-6 0"/></svg>';
  return `<link rel="stylesheet" href="/assets/site/braga.css">
  <section id="equipa" aria-labelledby="braga-title">
    <div class="br-intro">
      <span class="br-tag">${pin} LUZION EM BRAGA</span>
      <h2 id="braga-title">Uma equipa perto de si.</h2>
      <p>Visite o nosso showroom em Braga ou receba o seu veículo elétrico em qualquer ponto de Portugal Continental, com assistência e acompanhamento dedicado.</p>
    </div>
    <div class="br-grid">
      <article class="br-shop">
        <div class="br-window">
          <img loading="lazy" decoding="async" src="/assets/site/braga.png" alt="Ilustração de um showroom Luzion com scooters elétricas em exposição">
          <a class="br-tag" href="${directions}" target="_blank" rel="noopener">${pin} Ferreiros, Braga · Como chegar ↗</a>
        </div>
        <h3>Showroom em Ferreiros, Braga</h3>
        <span class="br-tag"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 5v7l4 2"/></svg>Seg–Sex, 08h–19h · Sáb, 09h–13h por marcação</span>
        <div class="br-row"><p>Venha conhecer e testar a gama completa de mobilidade elétrica.</p>
        <a class="br-action" href="/contactos/?tipo=test-drive">Agendar Visita ao Showroom</a></div>
      </article>
      <article class="br-help">
        <div class="br-people" aria-hidden="true"></div>
        <h3>Assistência e acompanhamento real</h3>
        <span class="br-tag">✓ Apoio direto e oficina própria</span>
        <p>Fale diretamente com a nossa equipa especializada. Apoio personalizado, sem intermediários.</p>
        <a class="br-action" href="${whatsapp}" target="_blank" rel="noopener">Falar com a Equipa <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 18a9 9 0 1 1 4 2l-6 1z"/></svg></a>
      </article>
      <article class="br-route">
        <h3>Entrega em Portugal Continental</h3>
        <span class="br-tag">✓ Entrega à porta de casa</span>
        <svg class="br-map" aria-hidden="true" viewBox="0 0 120 225" fill="none" stroke="#62deff" stroke-linejoin="round">
          <path fill="#0c466a" d="M39 10l15-6 6 10-5 8 20-1 6-7 11 4 13-1 6 13-15 13-9 1-3 15 6 12-10 5 1 13-18 10 11 12-7 15 4 8-7 7 11 12-1 8-10 6-2 17 6 16-2 12-13-3-15 6-27-5-7 6 6-11 8-6 8-37-4-10 6-7-11-1 7-11-13-1 3-13 9-6-4-4 14-31 6-18-1-20-5-6 6-10-6-8z"/>
          <path opacity=".6" d="M38 31l33 4 22-16M39 49l28 9 17-8M35 72l24 7 30-7M29 90l29 3 4 7M22 117l24-4 17-14M26 137l25-5 16-7M26 162l29-6 18 4M20 194l45 2M70 23L53 79l-9 36 11 41-15 39"/>
          <path class="br-path" d="M46 30L42 49 36 84 21 132 48 155 43 207M42 49l44-21M36 84l28 18"/>
          <g fill="#c6faff" stroke-width="2">${[[46,30],[42,49],[36,84],[21,132],[48,155],[43,207],[86,28],[64,102]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3"/>`).join('')}</g>
        </svg>
        <svg class="br-van" aria-hidden="true" viewBox="0 0 142 62" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M26 49H16V10Q16 4 23 4H94L119 29 132 35V49H121M101 49H46M95 11v17h18zM64 12L51 29h11l-4 13 16-20H63zM2 19h27M6 27h17M0 35h25"/><circle cx="36" cy="49" r="10"/><circle cx="111" cy="49" r="10"/></svg>
        <p>Condições confirmadas na proposta.</p><small>Rapidez e segurança no transporte.</small>
      </article>
      <article class="br-tech">
        <h3>Especialização em mobilidade elétrica L6e</h3>
        <span class="br-seal">L6e<br>&amp; L7e</span>
        <div class="br-bike" aria-hidden="true"></div>
        <span class="br-tag">✓ Especialistas certificados</span>
        <div class="br-row"><p>Acompanhamento antes e depois da compra.</p><a class="br-action" href="/sobre-nos/">Saber Mais</a></div>
      </article>
    </div>
    <small class="br-note">Imagens ilustrativas do showroom, da equipa e do veículo.</small>
  </section>`;
}

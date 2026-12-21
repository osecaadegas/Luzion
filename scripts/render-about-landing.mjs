import {mediaFrameAttributes} from './render-media-frame.mjs';
import { urbanIcon } from './render-urban-landing.mjs';

const areaIcons = {
  garden:'<path d="M5 21v-7m7 7V9m7 12v-7M3 9c0-3 3-6 3-6s3 3 3 6a3 3 0 0 1-6 0Zm6-3c0-3 3-5 3-5s3 2 3 5a3 3 0 0 1-6 0Zm6 3c0-3 3-6 3-6s3 3 3 6a3 3 0 0 1-6 0Z"/>',
  machine:'<path d="M3 20h18M5 17h12v3H5zM7 17v-6h7v6M9 11V7h5l4-4 3 8-3 3-2-2 2-2-1-3-3 4"/>',
  assisted:'<circle cx="13" cy="4" r="2"/><path d="M12 8v7h7l3 5M12 11h6M9 11a6 6 0 1 0 7 9"/>'
};
const icon = name => areaIcons[name] ? `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${areaIcons[name]}</svg>` : urbanIcon(name);

// No verified showroom/facade photograph is bundled. Use the official logo
// and the existing Ferreiros map, rather than mislabelling a stock storefront.
export function renderAboutLanding({business,esc,image,productImage}) {
  const areas=[
    ['car','Mobilidade Urbana','Microcarros elétricos práticos, compactos e económicos, ideais para o dia a dia.','Ver Veículos','/mobilidade-urbana/','/assets/configurador-xiangyuan/cores-luzion/sq4/03-sky-blue-transparent.png'],
    ['garden','Jardinagem e Manutenção','Soluções elétricas e remotas para espaços verdes, jardins e grandes áreas.','Ver Equipamentos','/jardinagem/','/assets/site/catalogue-images/corta_relvas_e_comando_sem_fundo.png'],
    ['machine','Máquinas e Equipamentos','Equipamentos compactos e eficientes para obras, manutenção e atividades profissionais.','Ver Máquinas','/maquinaria/','/assets/products/yc20/yc20-sem-fundo.png'],
    ['assisted','Mobilidade Assistida','Cadeiras de mobilidade elétricas para maior autonomia, conforto e qualidade de vida.','Ver Mobilidade','/mobilidade-assistida/','/assets/site/catalogue-images/cadeira_mobilidade_sem_fundo.png']
  ];
  const directions='https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(business.address);
  return `<link rel="stylesheet" href="/assets/site/about-landing.css?v=1">
  <section class="about-hero" aria-labelledby="about-title"><div class="about-hero-photo" ${mediaFrameAttributes('/assets/Luzion-carros/luzion-red-city.jpeg',{variant:'hero'})}>${image('/assets/Luzion-carros/luzion-red-city.jpeg','Microcarro Luzion SQ4 vermelho em Braga','',true)}</div><div class="container about-hero-content"><span class="eyebrow">A LUZION</span><span class="about-accent" aria-hidden="true"></span><h1 id="about-title">Mobilidade.<br>Tecnologia.<br><em>Um futuro mais acessível.</em></h1><p>Soluções para o dia a dia e para o trabalho profissional, com acompanhamento próximo em Braga.</p><a class="button button-primary" href="#quem-somos">Conhecer a Luzion <span aria-hidden="true">→</span></a></div></section>
  <section class="about-introduction container" id="quem-somos" aria-labelledby="about-who-title"><div><span class="about-accent" aria-hidden="true"></span><h2 id="about-who-title">Quem somos</h2><p>A Luzion é uma empresa portuguesa dedicada à comercialização de soluções de mobilidade e equipamentos elétricos, com foco na inovação, eficiência e acessibilidade.</p><p>Trabalhamos para oferecer alternativas práticas, económicas e sustentáveis, tanto para utilização particular como profissional, com um serviço próximo, transparente e personalizado.</p></div><figure class="about-brand-panel">${image('/assets/logo.avif','Logótipo oficial Luzion, com o emblema Z','',true)}<figcaption>Mobilidade. Tecnologia. Soluções.</figcaption></figure></section>
  <section class="about-areas container" aria-labelledby="about-areas-title"><div class="about-section-heading"><span class="about-accent" aria-hidden="true"></span><h2 id="about-areas-title">Quatro áreas. <em>Uma visão.</em></h2><p>Uma gama diversificada de veículos e equipamentos elétricos, pensada para diferentes necessidades.</p></div><div class="about-area-grid">${areas.map(([symbol,title,copy,label,url,src])=>`<article class="about-area-card"><a class="about-area-photo" href="${url}" aria-label="${esc(title)}">${productImage(src,title,'',true)}</a><div class="about-area-copy">${icon(symbol)}<h3>${esc(title)}</h3><p>${esc(copy)}</p><a class="about-area-link" href="${url}">${esc(label)} <span aria-hidden="true">→</span></a></div></article>`).join('')}</div></section>
  <section class="about-showroom container" id="loja" aria-labelledby="about-showroom-title"><div class="about-showroom-card"><figure class="about-location-photo">${image('/assets/site/loja-ferreiros.svg','Mapa da localização da Luzion em Ferreiros, Braga')}<figcaption>Encontre-nos em Ferreiros, Braga</figcaption></figure><div class="about-showroom-copy"><h2 id="about-showroom-title">Visite o nosso <em>showroom</em></h2><p>Conheça de perto a nossa gama de veículos e equipamentos.</p><div class="about-visit-details"><div>${icon('pin')}<address>${esc(business.address)}</address></div><div>${icon('calendar')}<span>${esc(business.hours)}</span></div><a class="button button-primary" href="${esc(directions)}" target="_blank" rel="noopener">Obter direções <span aria-hidden="true">↗</span></a></div></div></div></section>`;
}

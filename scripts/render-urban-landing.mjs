import {mediaFrameAttributes} from './render-media-frame.mjs';
import { catalogueCard } from '../assets/site/product-card.mjs';
import { productIdentity } from '../assets/site/product-identity.mjs';

const shapes = {
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  car:'<path d="m4 10 2-5h12l2 5M3 10h18v8H3zM6 18v3m12-3v3M6 14h2m8 0h2"/>',
  scooter:'<circle cx="5" cy="18" r="3"/><circle cx="19" cy="18" r="3"/><path d="M5 18h8l4-13h-4M7 10h6m-2 0 2 8"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18m-14 4h3m4 0h3"/>',
  battery:'<rect x="2" y="6" width="18" height="12" rx="2"/><path d="M22 10v4m-10-6-3 5h5l-3 4"/>',
  plug:'<path d="M8 3v5m8-5v5M5 8h14v4a7 7 0 0 1-14 0zm7 11v3"/>',
  shield:'<path d="m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6zM8 12l3 3 5-6"/>',
  pin:'<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>'
};
export const urbanIcon = name => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name] || shapes.car}</svg>`;

// The existing red SQ4 city photograph and interior are the approved asset
// fallbacks for the reference's bespoke dusk scene and steering-wheel photo.
export function renderUrbanLanding({products,esc,image,productImage}) {
  const groups=[['all','Todos','grid'],['microcarros','Microcarros','car'],['scooters','Scooters','scooter'],['comerciais','Comerciais compactos','car']];
  const definitions=[
    ['xiangyuan-sx-sq4','SQ4','O microcarro ideal para a cidade.','microcarros',['Até 45 km/h','2 lugares']],
    ['raider-s4','E-Scooter','Mobilidade prática e confortável.','scooters',['50–90 km*','Com banco']],
    ['luzion-tres-rodas','SQ3','Compacto, eficiente e versátil.','microcarros',['Até 45 km/h','3 rodas']],
    ['xiangyuan-sq4-pickup','Carrinha Elétrica','Trabalho inteligente, 100% elétrico.','comerciais',['Até 100 km*','Carga útil elevada']]
  ];
  const cards=definitions.flatMap(([id,title,copy,group,facts])=>{
    const product=products.find(item=>productIdentity(item)===id);
    if(!product)return [];
    const card=catalogueCard(product);
    return [`<article class="urban-product-card" data-urban-category="${group}" data-slug="${esc(product.slug)}"><a class="urban-product-image" href="${esc(card.url)}" aria-label="Ver ${esc(product.name)}">${productImage(card.image,product.name,'',true)}</a><div class="urban-product-copy"><h2>${esc(title)}</h2><p>${esc(copy)}</p><ul class="urban-product-facts">${facts.map((fact,i)=>`<li>${urbanIcon(i?'car':'battery')}${esc(fact)}</li>`).join('')}</ul><a class="urban-product-link" href="${esc(card.url)}">Ver produto <span aria-hidden="true">→</span></a></div></article>`];
  }).join('');
  const testDrive='/contactos/?tipo=test-drive&categoria=urban#enquiry-form';
  const benefits=[['battery','Autonomia até 100 km*'],['plug','Carregamento em tomada doméstica'],['shield','3 anos de garantia*'],['pin','Acompanhamento em Braga']];
  return `<link rel="stylesheet" href="/assets/site/urban-landing.css?v=1"><section class="urban-hero" aria-labelledby="urban-title"><div class="urban-hero-photo" ${mediaFrameAttributes('/assets/Luzion-carros/luzion-red-city.jpeg',{variant:'hero'})}>${image('/assets/Luzion-carros/luzion-red-city.jpeg','Microcarro Luzion SQ4 vermelho em Braga','',true)}</div><div class="container urban-hero-content"><span class="urban-accent" aria-hidden="true"></span><h1 id="urban-title">Mobilidade urbana, <br><em>sem</em> complicações.</h1><p>Microcarros e scooters elétricas para as suas deslocações.</p><div class="actions"><a class="button button-primary" href="#catalogo">Ver produtos <span aria-hidden="true">→</span></a><a class="button button-outline" href="${esc(testDrive)}">Marcar test drive ${urbanIcon('calendar')}</a></div></div></section>
  <section class="urban-catalogue container" id="catalogo" aria-label="Veículos de mobilidade urbana"><div class="urban-filters" role="group" aria-label="Filtrar veículos">${groups.map(([id,label,icon])=>`<button type="button" data-urban-filter="${id}" aria-pressed="${id==='all'}" aria-controls="urban-products">${urbanIcon(icon)}<span>${label}</span></button>`).join('')}</div><p class="sr-only" data-urban-status role="status" aria-live="polite"></p><div class="urban-products" id="urban-products">${cards}</div><nav class="urban-range-links" aria-label="Explorar toda a gama"><span>Explore toda a gama:</span><a href="/mobilidade-urbana/microcarros/">Microcarros</a><a href="/mobilidade-urbana/scooters-eletricas/">Scooters</a><a href="/mobilidade-urbana/veiculos-comerciais/">Comerciais compactos</a></nav></section>
  <section class="urban-benefits container" aria-label="Vantagens Luzion"><ul>${benefits.map(([icon,label])=>`<li>${urbanIcon(icon)}<span>${label}</span></li>`).join('')}</ul><p class="urban-fine-print">*Autonomia conforme o modelo, bateria e condições de utilização. Scooter: intervalo indicado no catálogo. Garantia de 3 anos para bens novos vendidos a consumidores, nos termos aplicáveis; condições na proposta.</p></section>
  <section class="urban-test-drive" aria-labelledby="urban-drive-title"><div class="urban-drive-photo" ${mediaFrameAttributes('/assets/configurador-xiangyuan/interior-preto.jpg')}>${image('/assets/configurador-xiangyuan/interior-preto.jpg','Interior de um microcarro Luzion')}</div><div class="container urban-drive-content"><div><span class="urban-accent" aria-hidden="true"></span><h2 id="urban-drive-title">Faça já o seu <em>test drive!</em></h2><p>Sinta a liberdade da mobilidade elétrica.</p></div><a class="button button-primary" href="${esc(testDrive)}">Marcar test drive <span aria-hidden="true">→</span></a></div></section><script type="module" src="/assets/site/urban-landing.mjs?v=1"></script>`;
}

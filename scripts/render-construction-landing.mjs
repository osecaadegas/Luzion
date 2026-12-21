import {mediaFrameAttributes} from './render-media-frame.mjs';
import {urbanIcon} from './render-urban-landing.mjs';
const shapes={
 machine:'<path d="M2 21h19M4 17h12v4H4zM6 17v-6h7v6M8 11V7h5l5-4 3 8-3 3-2-2 2-2-1-3-4 4"/>',
 layers:'<path d="m12 2 10 6-10 6L2 8Zm-10 11 10 6 10-6M2 18l10 6 10-6"/>',
 support:'<path d="M4 13v-2a8 8 0 0 1 16 0v2M4 12H2v6h4v-6Zm16 0h2v6h-4v-6Zm0 6c0 3-3 4-6 4h-2"/>',
 wall:'<path d="M2 20h20M3 20v-5h18v5M6 15v-5h15v5M9 10V5h12v5M9 15v5m6-5v5m0-10v5m0-10v5"/>',
 ground:'<path d="m2 20 6-12 5 7 3-5 6 10H2Z"/>',
 boxes:'<path d="m12 2 5 3-5 3-5-3 5-3Zm-5 3v6l5 3 5-3V5M2 14l5-3 5 3-5 3-5-3Zm0 0v5l5 3 5-3m0-5 5-3 5 3-5 3-5-3Zm5 3v5l5-3v-5M7 17v5"/>'
};
const icon=name=>shapes[name]?`<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`:urbanIcon(name);
export const constructionPhotos={
 hero:'/assets/construcao/luzion-obra-urbana-hero.webp',
 editorial:'/assets/construcao/luzion-escavadora-em-obra.webp',
 compact:'/assets/construcao/luzion-escavadora-espacos-reduzidos.webp',
 applicationCompact:'/assets/construcao/aplicacao-espacos-reduzidos.jpg',
 applicationGround:'/assets/construcao/aplicacao-preparacao-terrenos.jpg',
 applicationMaterials:'/assets/construcao/aplicacao-movimentacao-materiais.jpg'
};
// Photographs supplied for this page, exported at 1920 × 1080 without changing their content.
export function renderConstructionLanding({business,esc,image,breadcrumbs,proposal,heroImage}){
 const pillars=[['machine','Equipamentos compactos','Ideais para espaços urbanos e de difícil acesso.'],['layers','Versatilidade em obra','Soluções práticas para diferentes tipos de projeto.'],['support','Acompanhamento comercial','Ajudamos a escolher a solução certa para as suas necessidades.']];
 const applications=[['wall','Obras em espaços reduzidos','Equipamentos compactos e manobráveis, ideais para zonas urbanas e áreas de difícil acesso.',constructionPhotos.applicationCompact],['ground','Preparação de terrenos','Escavação, nivelamento e movimentação de terras com eficiência e controlo.',constructionPhotos.applicationGround],['boxes','Movimentação de materiais','Apoio prático nas tarefas diárias da obra, com soluções robustas e fiáveis.',constructionPhotos.applicationMaterials]];
 const whatsapp='https://wa.me/'+business.phoneHref.replace(/\D/g,'')+'?text='+encodeURIComponent('Olá, gostaria de receber uma proposta para equipamentos de construção.');
 const propose=(label)=>`<button class="button button-primary" type="button" data-b2b-proposal>${esc(label)} <span aria-hidden="true">→</span></button>`;
 return `<link rel="stylesheet" href="/assets/site/construction-landing.css?v=1"><div data-b2b-sector="construcao">
 <section class="construction-hero" aria-labelledby="construction-title"><div class="construction-hero-photo" ${mediaFrameAttributes(heroImage||constructionPhotos.hero,{variant:'hero'})}>${image(heroImage||constructionPhotos.hero,'Mini-escavadora Luzion numa obra em rua urbana','',true)}</div><div class="container construction-hero-content">${breadcrumbs([{name:'Início',url:'/'},{name:'Empresas',url:'/empresas/'},{name:'Construção'}])}<div class="construction-hero-copy"><span class="eyebrow">SOLUÇÕES PARA A CONSTRUÇÃO</span><span class="construction-accent" aria-hidden="true"></span><h1 id="construction-title">Grandes projetos.<br><em>Soluções compactas.</em></h1><p>Maquinaria compacta para projetos e equipas de obra.</p><div class="actions">${propose('Pedir proposta comercial')}<a class="button button-outline" href="#equipamentos">${icon('machine')}Ver equipamentos</a></div></div></div></section>
 <section class="construction-pillars container" aria-label="Vantagens para a construção"><ul>${pillars.map(([symbol,title,copy])=>`<li>${icon(symbol)}<div><h2>${esc(title)}</h2><p>${esc(copy)}</p></div></li>`).join('')}</ul></section>
 <section class="construction-editorial container" id="equipamentos" aria-labelledby="construction-equipment-title"><div class="construction-editorial-photo" ${mediaFrameAttributes(constructionPhotos.editorial,{position:'50% 50%'})}>${image(constructionPhotos.editorial,'Mini-escavadora Luzion a abrir uma vala numa rua','',true)}</div><div><span class="construction-accent" aria-hidden="true"></span><h2 id="construction-equipment-title">Equipamentos para <em>a sua obra</em></h2><p>Encontre o equipamento adequado ao seu projeto, com soluções compactas, eficientes e preparadas para o trabalho diário.</p><a class="button button-primary" href="/maquinaria/">Explorar Máquinas e Equipamentos <span aria-hidden="true">→</span></a></div></section>
 <section class="construction-applications container" aria-labelledby="construction-applications-title"><div class="construction-section-heading"><h2 id="construction-applications-title">Aplicações profissionais</h2><span class="construction-accent" aria-hidden="true"></span><p>Soluções versáteis para diferentes necessidades no setor da construção.</p></div><div class="construction-application-grid">${applications.map(([symbol,title,copy,src])=>`<article class="construction-application-card"><div class="construction-application-photo" ${mediaFrameAttributes(src,{position:'50% 50%'})}>${image(src,`Maquinaria para ${title.toLowerCase()}`,'',true)}</div><div class="construction-application-copy">${icon(symbol)}<h3>${esc(title)}</h3><p>${esc(copy)}</p></div></article>`).join('')}</div></section>
 <section class="construction-final container" aria-labelledby="construction-project-title"><div class="construction-project-card"><div class="construction-project-photo" ${mediaFrameAttributes(constructionPhotos.compact,{variant:'hero'})}>${image(constructionPhotos.compact,'Mini-escavadora Luzion em trabalhos num pátio')}</div><div class="construction-project-copy"><h2 id="construction-project-title">Vamos falar sobre <em>o seu projeto?</em></h2><p>A nossa equipa comercial está disponível para apresentar as melhores soluções para a sua obra.</p><div class="actions">${propose('Solicitar orçamento')}<a class="button button-outline" data-b2b-whatsapp href="${esc(whatsapp)}" target="_blank" rel="noopener">Falar no WhatsApp</a></div></div></div></section></div>${proposal}`;
}

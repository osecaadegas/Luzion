# Enquadramento panorâmico Luzion

## Implementação

Heroes de início, mobilidade urbana, Sobre nós, Empresas e Construção usam um bloco visual de largura total e proporção 16:9 em desktop, com altura mínima para preservar o texto. Em ecrãs até 900 px, a imagem 16:9 fica acima do texto. A campanha de Natal passa a uma superfície panorâmica única, com texto e fotografia integrados por gradiente.

Os destaques editoriais, imagens de aplicações, categorias e setores empresariais usam moldura 16:9. Logótipos, mapa, miniaturas, configuradores e cartões de produto mantêm a geometria apropriada. Não foram alterados assets, emblemas, textos comerciais, consentimento ou transparência IA.

## Proporções de origem e exceções

| Asset | Resolução | Proporção | Tratamento |
|---|---:|---:|---|
| /assets/site/hero-1920.jpg | 1920 × 1405 | 1.367 | Fotografia inteira com contain e fundo esbatido em cover |
| /assets/Luzion-carros/luzion-red-city.jpeg | 2400 × 1792 | 1.339 | Fotografia inteira com contain e fundo esbatido em cover |
| /assets/campaigns/natal-2026/microcarro-creme.png | 1254 × 1254 | 1.000 | Fotografia inteira com contain e fundo esbatido em cover |
| /assets/site/empresas-hero-pickup.png | 1376 × 768 | 1.792 | cover; foco configurado |
| /assets/configurador-xiangyuan/interior-preto.jpg | 900 × 675 | 1.333 | Fotografia inteira com contain e fundo esbatido em cover |
| /assets/mini escavadora/Red Mini Excavator Digging Soil.png | 1254 × 1254 | 1.000 | Fotografia inteira com contain e fundo esbatido em cover |
| /assets/mini escavadora/Teal Excavator Digging Rural Field.png | 1254 × 1254 | 1.000 | Fotografia inteira com contain e fundo esbatido em cover |
| /assets/mini escavadora/Red Mini Digger Excavating Field Soil.png | 1254 × 1254 | 1.000 | Fotografia inteira com contain e fundo esbatido em cover |
| /assets/mini escavadora/Mini Excavator Clearing Rural Ground.png | 1672 × 941 | 1.777 | cover; foco configurado |

Os ficheiros quadrados, 4:3 e de proporção próxima não suportam um recorte direto 16:9 sem perder conteúdo. Nesses casos, o fundo é prolongado por uma camada decorativa esbatida da própria fotografia; a camada principal mantém o assunto inteiro, sem stretch. Assets desconhecidos do CMS usam a mesma regra conservadora. O logótipo oficial e o mapa não são tratados como fotografias de campanha. O ponto focal pode ser definido em mediaFrameAttributes.

## Validação

Chrome: início, mobilidade urbana, Sobre nós, Empresas e Construção, a 360, 768 e 1440 px; 15 combinações e 39 molduras verificadas, sem recursos quebrados, transbordo ou modo de ajuste incorreto. Capturas revistas, incluindo a campanha de Natal. Scripts check/check:cms/test executados pelos comandos Node equivalentes porque npm não está disponível no ambiente.

## Ficheiros alterados

- assets/site/media-framing.css
- assets/site/site.css
- docs/MEDIA_FRAMING_REPORT.md
- empresas/aluguer-de-equipamentos/index.html
- empresas/autarquias/index.html
- empresas/construcao/index.html
- empresas/index.html
- empresas/instituicoes/index.html
- empresas/jardinagem-e-agricultura/index.html
- empresas/transporte-interno/index.html
- index.html
- jardinagem/corta-relvas-telecomandados/index.html
- jardinagem/index.html
- jardinagem/maquinas-de-rastos/index.html
- maquinaria/escavadoras/index.html
- maquinaria/index.html
- maquinaria/retroescavadoras/index.html
- mobilidade-assistida/cadeiras-eletricas/index.html
- mobilidade-assistida/index.html
- mobilidade-assistida/veiculos-pessoais/index.html
- mobilidade-urbana/index.html
- mobilidade-urbana/microcarros/index.html
- mobilidade-urbana/scooters-eletricas/index.html
- mobilidade-urbana/veiculos-comerciais/index.html
- mobilidade-urbana/veiculos-tres-rodas/index.html
- scripts/render-about-landing.mjs
- scripts/render-construction-landing.mjs
- scripts/render-media-frame.mjs
- scripts/render-site.mjs
- scripts/render-urban-landing.mjs
- sobre-nos/index.html
- tests/site.test.mjs

# Apoio — Marta, calculadora e navegação

- O cartão da Marta usa a fotografia existente /assets/site/support-assistant.jpg, igual à do chat. Foi removido o ícone de robô; nenhuma imagem foi gerada. O botão continua a abrir a Marta e mantém a indicação de IA.
- /assistencia/#calculadora monta exatamente o componente React Savings, usado na landing page, através do mesmo bundle finance-dist/finance.js e do mesmo CSS. A calculadora anterior desta secção, com implementação própria, foi removida. A fórmula src/savings.mjs não foi duplicada nem alterada.
- O mesmo entry point funciona com o simulador de financiamento da home ou apenas com a calculadora de poupança. O telefone oficial é recebido por propriedade, evitando uma referência DOM antiga inválida que podia impedir a renderização. O custo com prestação só mostra o respetivo rótulo quando existe uma prestação calculada.
- Telefone e Financiamento foram removidos do cabeçalho partilhado de todas as páginas, incluindo a exceção que ainda existia em Apoio. O botão WhatsApp foi mantido. A barra fixa mobile da home também passa a ter apenas Test Drive e WhatsApp, em duas colunas. As funcionalidades de financiamento fora da navbar permanecem disponíveis.
- Os contactos oficiais no conteúdo da página, o formulário, consentimentos, privacidade e comportamento da Marta mantêm-se.

## Validação

- check, check:cms e test executados pelos equivalentes Node dos scripts npm, pois npm não está no PATH: 171 testes passaram.
- Bundle React recompilado com scripts/build-finance.mjs.
- Chrome headless, home e Apoio a 1440, 390 e 360 px: as seis combinações montam a calculadora sem erros JavaScript, com cinco sliders, alternância mensal/anual/cinco anos, reposição dos valores, link WhatsApp correto e ausência de overflow horizontal. Abrir Marta e o menu mobile também foi verificado.
- Os valores iniciais são iguais nas duas páginas: 88,52 €/mês; mover o primeiro slider de 30 para 31 km/dia altera para 91,47 €/mês; repor restaura o valor inicial.
- Auditoria pública: 1176 assets, 0 problemas.
- Sem mensagens WhatsApp, leads ou pedidos reais enviados. A alteração SQL preexistente permanece excluída deste trabalho.

## Ficheiros alterados (51)

- 404.html
- assets/site/site.css
- assets/site/support-landing.css
- assets/site/support-landing.mjs
- assistencia/index.html
- calculadora-poupanca/index.html
- contactos/index.html
- docs/SUPPORT_CALCULATOR_REUSE.md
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
- politica-privacidade/index.html
- produtos/corta-relvas-amd/index.html
- produtos/index.html
- produtos/luzion-microcarro-eletrico/index.html
- produtos/luzion-tres-rodas/index.html
- produtos/raider-s4/index.html
- produtos/retroescavadora/index.html
- produtos/scooter-mobilidade-ms03/index.html
- produtos/vespy/index.html
- produtos/xiangyuan-sq3-pickup/index.html
- produtos/xiangyuan-sq4-cargo-box/index.html
- produtos/xiangyuan-sq4-pickup/index.html
- produtos/xiangyuan-sx-sq4/index.html
- produtos/xiangyuan-triciclo-lazer/index.html
- scripts/render-site.mjs
- scripts/render-support-landing.mjs
- sobre-nos/index.html
- src/finance.jsx
- src/savings.jsx
- termos-utilizacao/index.html
- tests/site.test.mjs

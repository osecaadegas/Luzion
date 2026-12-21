# Heroes compactos e enquadramento de media — Luzion

## Resultado

Os heroes de `/`, `/mobilidade-urbana/`, `/sobre-nos/`, `/empresas/`, `/empresas/construcao/` e `/assistencia/` partilham agora altura mínima responsiva entre 480 e 580 px e alinhamento superior. Deixa de existir a proporção 16:9 obrigatória que fazia o hero crescer com a largura do desktop. O conteúdo pode aumentar a altura se necessário, em vez de ficar cortado.

O texto começa a 32 px do topo em desktop. A 1440 px, os seis heroes medem cerca de 547 px; a 1920 px, 580 px. Na home a 901 px, com todos os links visíveis, a altura é 581 px. Em mobile a fotografia continua separada, numa moldura 16:9, seguida de texto com 20 px de espaçamento inicial e sem alturas mínimas de ecrã inteiro.

A campanha de Natal passa a ter altura determinada pelo conteúdo, cerca de 500–505 px em desktop. O CTA final de Empresas mede cerca de 368–386 px. Foram removidas sobreposições dos atalhos/filtros sobre a base das imagens.

## Enquadramento e segurança dos veículos

As fotografias existentes não foram editadas nem substituídas. O helper `mediaFrameAttributes` admite a variante `hero`, com limites normalizados do assunto e geometria específica para cada asset conhecido:

| Asset | Dimensões | Ajuste do hero |
|---|---:|---|
| `/assets/site/hero-1920.jpg` | 1920 × 1405 | Retira céu e reflexo excedentes; limita a ampliação também pela largura disponível |
| `/assets/Luzion-carros/luzion-red-city.jpeg` | 2400 × 1792 | Sobe a área útil da fotografia, preservando tejadilho, frente e rodas |
| `/assets/site/empresas-hero-pickup.png` | 1376 × 768 | Foco validado também a 901 px para manter a pickup e a pessoa dentro da moldura |

A escala é uniforme e o fundo da própria fotografia continua prolongado/esbatido com gradiente suave. Nos heroes, assets desconhecidos ou sem limites medidos usam a fotografia inteira em `contain`; não recebem ampliação automática. As molduras editoriais 16:9 e os cartões de catálogo mantêm o comportamento anterior.

A auditoria de imagens verifica os limites protegidos do veículo para as variantes conhecidas, em vez de considerar como erro qualquer remoção de céu ou reflexo. Os restantes assets continuam sujeitos à verificação integral anterior.

O badge «Explorar mobilidade urbana» fica no canto superior direito apenas acima de 1250 px. Nas larguras inferiores passa para o fluxo por baixo do preço. A marcação do preço foi corrigida para manter este link dentro do bloco certo, sem tags de fecho excedentes.

## Validação

- Scripts `check`, `check:cms` e `test`: executados pelos equivalentes Node dos comandos npm, porque npm não está disponível no PATH. **151 testes passaram**.
- Chrome headless, renderer CMS com categorias visíveis: seis páginas × oito larguras (360, 390, 768, 901, 1024, 1250, 1440 e 1920 px), **48 combinações sem problemas**. Medidos altura, início do texto, limites do assunto, visibilidade e sobreposição do badge, texto fora do hero, imagens partidas e overflow horizontal.
- Teste de geometria dos limites por asset também inclui 2560 px e o fallback para imagens CMS desconhecidas.
- `node scripts/audit-public.mjs`: **1176 assets, 0 problemas**.
- Auditoria transversal `node scripts/audit-image-framing.mjs`: **42 páginas, três larguras (360, 768 e 1440 px), 679 imagens verificadas e 0 problemas inesperados**. As três ocorrências da janela decorativa de Braga mantêm a exceção anterior.
- Capturas de desktop e mobile revistas. Sem envio de formulários ou mensagens reais.

Não foram alterados o logótipo/emblema Z, morada, dados comerciais, formulários, marketing por defeito, política de privacidade ou transparência IA da Marta. A alteração SQL preexistente permanece excluída deste trabalho.

## Ficheiros alterados

1. `assets/site/media-framing.css`
2. `assets/site/site.css`
3. `scripts/render-media-frame.mjs`
4. `scripts/render-site.mjs`
5. `scripts/render-urban-landing.mjs`
6. `scripts/render-about-landing.mjs`
7. `scripts/render-construction-landing.mjs`
8. `scripts/render-support-landing.mjs`
9. `scripts/audit-image-framing.mjs`
10. `tests/site.test.mjs`
11. `index.html`
12. `mobilidade-urbana/index.html`
13. `sobre-nos/index.html`
14. `empresas/index.html`
15. `empresas/construcao/index.html`
16. `assistencia/index.html`
17. `docs/MEDIA_FRAMING_REPORT.md`

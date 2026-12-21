# Apoio ao cliente — /assistencia/

A rota existente passa a reunir hero panorâmico, atalhos, contactos, pedido de apoio, passos da assistência, Marta, calculadora e visita ao showroom. O dropdown Apoio fica ativo. Conforme esta tarefa, apenas esta página mostra novamente o telefone no cabeçalho em desktop largo; os restantes cabeçalhos mantêm o número removido. Em mobile o contacto telefónico continua acessível na barra de contactos da página.

## Assets e rotas

- Hero: fotografia oficial existente `/assets/Luzion-carros/luzion-red-city.jpeg`, 2400 × 1792. O enquadramento preserva o assunto, com fundo estendido e gradiente, sem distorcer a fotografia para 16:9.
- Não existe uma fotografia verificada da fachada/showroom no repositório. O bloco final usa o mapa existente `/assets/site/loja-ferreiros.svg`, identificado como mapa. Não foi inventada uma fachada nem um logótipo.
- Morada, telefone, email e horário vêm das constantes/configuração de negócio do renderer.
- A política usa a rota canónica já implementada `/politica-privacidade/`; não foi criado um link quebrado para `/privacidade/`.

## Dados e comportamento

- Reutiliza o envio existente: `/api/enquiries` no CMS e o endpoint configurado Web3Forms na versão estática.
- Nome, email, telefone, tipo e mensagem obrigatórios; produto opcional. Aviso de minimização e informação visível sobre a utilização dos dados e a política. Marketing continua opcional e desmarcado por defeito.
- Não envia os campos do pedido à IA nem os copia para o chat. A Marta usa o fluxo separado existente e a redação de dados já implementada no servidor. Etiqueta «Assistente virtual com IA» no cartão e no cabeçalho do diálogo.
- Atalhos preenchem o tipo de pedido; a calculadora reutiliza `estimateSavings` e calcula localmente. Valores ilustrativos, com aviso de estimativa e custos excluídos.

## Validação

- Scripts `check`, `check:cms` e `test`: executados através dos equivalentes Node exatos, porque npm não está disponível no PATH deste ambiente. 150 testes passaram.
- Chrome headless, renderização CMS local em 1440, 768, 390 e 360 px: sem overflow visível e sem imagens partidas; menu mobile, atalhos, obrigatoriedade de telefone, marketing desmarcado, abertura/fecho da Marta e submissão simulada verificados.
- Calculadora, valores iniciais: 54,12 €/mês, 649,44 €/ano, 10,20 €/100 km combustão e 2,00 €/100 km elétrico.
- `node scripts/audit-public.mjs`: 1176 assets, 0 problemas.
- Nenhum pedido ou mensagem real foi enviado durante os testes.

## Ficheiros alterados

1. `scripts/render-support-landing.mjs`
2. `scripts/render-site.mjs`
3. `assets/site/support-landing.css`
4. `assets/site/support-landing.mjs`
5. `assets/site/site.js`
6. `assistencia/index.html`
7. `tests/site.test.mjs`
8. `package.json`
9. `docs/SUPPORT_LANDING_REPORT.md`

A alteração preexistente na migração SQL de respostas WhatsApp foi preservada e excluída deste trabalho.

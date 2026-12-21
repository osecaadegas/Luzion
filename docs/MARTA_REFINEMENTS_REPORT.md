# Marta — comportamento, contexto, privacidade e Apoio

## Comportamento comercial

- Oferta AM em duas ou três frases no turno inicial: apresentação apenas se ainda não feita, apoio até 400 € com impostos incluídos pago à escola, uma pergunta sobre zona e escola. Mantém divulgação progressiva das inclusões/exclusões.
- Para familiares, a apresentação da oferta é condicionada à confirmação de elegibilidade do condutor indicado. Guarda separadamente papel, idade e carta de quem escreve e de quem conduz; a carta do progenitor não é atribuída ao filho. Antes do avanço, um condutor desconhecido ou com idade inferior à necessária mantém a validação pendente, sem recolha antecipada de contacto.
- Comparações apresentam primeiro os preços publicados com IVA; preços ausentes ficam por confirmar. A ausência de um valor publicado não é preenchida com um preço fixo presumido.
- Fotografias exteriores no WhatsApp: a primeira pergunta já sugere preto ou branco para visualizar, sem prometer disponibilidade. Preserva o modelo escolhido.
- Sábado funciona por marcação e depende da confirmação da equipa de Braga, mesmo que o modelo tente prometer uma hora.
- Reclamações/avarias têm prioridade sobre humor, venda e fotografias. Mantém no máximo uma pergunta principal por mensagem.
- No WhatsApp confirma contacto no mesmo número e respeita a recusa. No web, receber um email durante uma dúvida informativa já não força uma ficha de reserva ou consentimento.

## Contexto e minimização antes da API

A conversa operacional validada mantém os dados que o cliente forneceu para o atendimento. Só uma cópia minimizada é enviada ao modelo, no ponto comum a Gemini, AI Gateway e respetivas tentativas de recuperação.

- Filtra emails, telefones/números longos, IBAN, nomes identificados no contexto ou por apresentação explícita, identidades de filhos/cônjuges/terceiros, moradas completas, códigos postais, matrículas e identificadores UUID.
- Suporta nomes repetidos em turnos seguintes e apresentações com nomes em minúsculas. Mantém relação familiar e idade necessária à qualificação, sem os nomes dos familiares.
- O contexto do modelo é uma lista explícita de campos comerciais permitidos. Não inclui nome, contacto, morada/zona livre, nome da escola, consentimentos, leadId, notas, resumo ou classificação CRM. A existência de zona/escola é indicada apenas por flags.
- O esquema de resposta também exclui dados privados; o modelo não pode alterar nomes, contactos, consentimentos ou factos pessoais do condutor. A memória operacional prevalece sobre a proposta do modelo.
- Perguntar pela oferta AM não implica possuir carta. Perguntar pelo significado do consentimento não o concede. A recusa explícita de contacto permanece negativa mesmo com uma pergunta comercial adicional.
- Mantém marketingConsent false por defeito na captura web, separado da autorização de contacto.

A filtragem é baseada em padrões e no contexto disponível; não constitui anonimização integral de qualquer texto livre. Formatos não reconhecidos continuam a exigir evolução dos testes. Nenhum dado pessoal é enviado a uma API para executar a própria filtragem.

## Transparência e navegação

- Etiqueta de assistente virtual com IA em todos os cabeçalhos do chat web, mais aviso curto e link de privacidade visível.
- Identificação IA na primeira mensagem efetivamente enviada pela Marta no WhatsApp, integrada na apresentação quando possível, sem repetir em cada turno.
- /privacidade/ fica acessível como alias da política canónica /politica-privacidade/: redirecionamento HTTP no CMS e página de redirecionamento estática.
- Apoio tem apenas a ligação para /assistencia/, a página consolidada indicada pelo utilizador. Contactos e Calculadora deixam de ser entradas separadas desse dropdown; os endereços antigos mantêm-se para compatibilidade dos formulários e links existentes.
- As páginas HTML existentes foram atualizadas apenas no cabeçalho, widget e versão do CSS do chat, preservando o restante conteúdo.

## Validação

- check, check:cms e test executados pelos equivalentes Node dos scripts npm, pois npm não está disponível no PATH deste ambiente.
- 170 testes na suite completa, incluindo 19 novas regressões específicas: AM, familiar, fotos, sábado, comparação, reclamação, PII pré-modelo, fallback de ambos os fornecedores, contexto, consentimento e navegação.
- Testes capturam os corpos efetivamente enviados às APIs simuladas e verificam a ausência de PII/notas, mantendo nome, contacto, escola e qualificação na memória operacional.
- Chrome headless a 1440, 390 e 360 px: abertura do chat, identificação IA, link de privacidade, formulário visível sem corte, grelha de quatro linhas e apenas uma ligação no menu Apoio, sem overflow horizontal.
- Auditoria pública: 1176 assets, 0 problemas.
- Nenhuma mensagem WhatsApp, lead ou chamada real ao fornecedor IA foi criada durante os testes.
- A alteração SQL preexistente foi preservada e excluída deste trabalho. Esta tarefa não requer uma nova migração.

## Ficheiros alterados (62)

- 404.html
- assets/site/support-chat.css
- assistencia/index.html
- calculadora-poupanca/index.html
- cms/marta-dialogue.mjs
- cms/marta-triage.mjs
- cms/server.mjs
- cms/support-chat-am-offer.mjs
- cms/support-chat-participants.mjs
- cms/support-chat-policy.mjs
- cms/support-chat-privacy.mjs
- cms/support-chat-prompt.mjs
- cms/support-chat-sales.mjs
- cms/support-chat.mjs
- cms/whatsapp.mjs
- contactos/index.html
- docs/MARTA_REFINEMENTS_REPORT.md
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
- package.json
- politica-privacidade/index.html
- privacidade/index.html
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
- scripts/render-support-chat.mjs
- sobre-nos/index.html
- termos-utilizacao/index.html
- tests/cms.test.mjs
- tests/marta-refinements.test.mjs
- tests/support-chat.test.mjs

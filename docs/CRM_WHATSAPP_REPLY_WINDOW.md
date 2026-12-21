# Respostas WhatsApp pelo CRM

A correção tem duas partes: código do CRM e a migração
`supabase/migrations/20261221160000_luzion_operator_reply_window.sql`.
A migração deve ser aplicada à mesma base Supabase usada pelo CRM, depois das
migrações anteriores, incluindo `20261218120000_luzion_conversation_last_actor.sql`.
Pode ser executada no SQL Editor do projeto, usando o conteúdo completo do ficheiro.

## Comportamento

- Telefones portugueses com espaços, `+351`, `00351` ou nove dígitos são associados
  ao mesmo número na validação da resposta. O destinatário enviado à Meta usa dígitos internacionais.
- A janela conta exclusivamente desde a última mensagem recebida do cliente.
  Respostas da Marta, respostas comerciais e mensagens de outros números não a prolongam.
- Uma conversa não assumida e uma janela expirada têm códigos e avisos diferentes.
- O compositor mantém o rascunho e deixa de permitir o envio bloqueado. A consulta
  periódica atualiza a janela mesmo sem alterações no histórico.
- Os identificadores de envio continuam a impedir duplicações. As funções de envio
  continuam disponíveis apenas ao serviço; a consulta do estado mantém as permissões do contacto.
- Uma janela realmente expirada continua a exigir um template aprovado pela Meta
  ou uma nova mensagem do cliente. Esta alteração não configura nem envia templates.

## Validação local

Os testes em `tests/crm-day.test.mjs` aplicam a migração real em PostgreSQL local
(PGlite), incluindo reaplicação, formatos antigos, permissões, expiração e idempotência.
`tests/crm-conversation-media.test.mjs` verifica os códigos do endpoint e a atualização
do estado sem alterações no histórico. Não são enviadas mensagens reais nos testes.

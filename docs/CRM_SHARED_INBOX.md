# CRM: leitura partilhada das mensagens

## Resultado

Comerciais ativos e administradores podem consultar todos os contactos e conversas do CRM, incluindo os atribuídos a outros colegas. As listas mantêm a atualização de 8 segundos; a ficha da conversa e a pré-visualização procuram mensagens novas a cada 2,5 segundos enquanto visíveis. A pré-visualização usa agora o token da sessão e apresenta também fotografias e vídeos.

A leitura usa `cms_shared_conversation_status`. O envio, a edição e a assunção continuam sujeitos à autorização original. Quem só tem leitura não recebe o compositor de mensagens nem os controlos de assumir/retomar. A leitura de uma mensagem só altera o indicador do próprio utilizador.

## Base de dados online

- Aplicadas `20261221145849_luzion_shared_crm_read_access.sql` e `20261221150252_luzion_shared_crm_schema_compatibility.sql`. Os ficheiros foram criados com o CLI Supabase e os nomes alinhados com as versões efetivamente geradas no histórico online.
- A política de leitura dos contactos e as consultas de lista/notificações incluem comerciais ativos. Contas inativas, visitantes e perfis sem acesso ao CRM continuam excluídos.
- As marcações tinham uma política de escrita dependente da simples visibilidade do contacto. Essa regra foi tornada explícita por responsável; uma política separada permite a leitura partilhada, sem alargar criação ou edição de marcações.
- As seis funções de editar contacto, mover estado, criar proposta, enviar resposta, assumir e libertar conversa mantêm exatamente o mesmo código, confirmado por comparação antes/depois no servidor.
- A verificação online detetou ausência das colunas opcionais `last_actor`, `last_responder` e `conversation_state`. A consulta passou a ler esses campos através de JSON, devolvendo `null` quando não existem. A mesma compatibilidade foi aplicada ao RPC original de autorização, mantendo intacta a sua condição de acesso.
- Auditoria em transação só de leitura para as cinco contas ativas: totais da lista e RLS coincidem com o total de contactos; a conversa WhatsApp abre tanto pelo novo RPC como pelo RPC original. Os dois vendedores ativos já estão ligados a contas CRM administrativas ativas. O perfil `commercial` foi também testado com contas distintas em PostgreSQL local.
- Nenhuma mensagem real enviada, nenhum contacto de teste criado em produção e nenhuma atribuição comercial alterada.

## Validação

- `check`, `check:cms` e `test`, executando os scripts do `package.json` com Node porque `npm` não está no PATH: 181 testes aprovados.
- Compilação Vite aprovada e teste Chrome aprovado em desktop/tablet/telemóvel, incluindo mensagens novas na pré-visualização autenticada e ausência do botão de assumir para outro vendedor.
- Regressões de leitura entre vendedores, notificações por utilizador, conta desativada, visitante/editor, edição recusada, assunção recusada, manutenção da edição pelo responsável, compatibilidade com esquema antigo e publicação faseada sem recuar após uma recusa de acesso.
- A nova função não pode ser executada por `anon`. A verificação Supabase não acrescentou alertas: permanecem os avisos preexistentes sobre [funções privilegiadas autenticadas](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), [tabelas fechadas por RLS sem políticas](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) e [proteção de palavras-passe comprometidas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

## Ficheiros alterados

- `cms/admin.js`
- `cms/crm-conversation.mjs`
- `src/modules/clientes-vendas/index.js`
- `src/modules/clientes-vendas/index.css`
- `src/services/contacts.js`
- `supabase/migrations/20261221145849_luzion_shared_crm_read_access.sql`
- `supabase/migrations/20261221150252_luzion_shared_crm_schema_compatibility.sql`
- `tests/admin-browser.test.mjs`
- `tests/crm-conversation-media.test.mjs`
- `tests/crm-day.test.mjs`
- `docs/MARTA_CRM_SYNC.md`
- `docs/CRM_SHARED_INBOX.md`

A alteração preexistente em `supabase/migrations/20261221160000_luzion_operator_reply_window.sql` foi preservada e fica fora deste commit.

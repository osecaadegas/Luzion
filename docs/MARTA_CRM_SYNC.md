# Marta → CRM: gravação e atualização das sessões

## Correções

- A lista consultava o servidor, mas, quando os IDs dos contactos eram iguais, só atualizava os avisos de mensagens. Passa a atualizar também localização, qualificação, pagamento, estado e restantes dados devolvidos pela consulta, mantendo filtros e página.
- Cada sessão atualiza a cada 8 segundos e ao regressar ao separador, recuperar a ligação ou voltar à janela. Pedidos simultâneos não se sobrepõem; resultados de ecrãs já fechados são descartados. Uma vista rápida aberta ou um controlo em utilização adia a substituição da lista para preservar a interação.
- A qualificação de uma ficha aberta acompanha as alterações sem reconstruir o formulário de notas nem a caixa de resposta.
- No WhatsApp, a qualificação recebida é guardada antes da geração/envio da resposta, incluindo quando a Marta está pausada. O perfil anterior é mantido. Contactos ambíguos continuam sem ser associados automaticamente.
- A gravação da qualificação repete uma falha uma vez. Uma indisponibilidade persistente continua a ser registada no servidor; não há garantia de escrita durante uma falha total da base de dados.
- No site, um contacto válido pode originar ficha antes de o cliente indicar o nome, com a identificação explícita «Contacto do chat web». A sessão fica ligada à ficha criada no próprio turno e recebe a qualificação imediatamente. Atualizações preservam o outro meio de contacto e os detalhes anteriores que não foram substituídos.
- A tabela permite quebrar as ações em tablet, eliminando a largura excedente encontrada pelo teste a 768 px.

## Acessos: ponto pendente

A base de dados online confirmou que os comerciais só consultam contactos atribuídos a si. A alteração para leitura de todos os contactos/conversas por todos os comerciais ativos foi bloqueada pela revisão automática de segurança, por ampliar acesso a dados pessoais. Foi solicitada autorização explícita. **Nenhuma política RLS nem RPC de autorização foi alterada.** As correções de sincronização respeitam os acessos atuais; não resolvem essa limitação de visibilidade entre atribuições diferentes.

## Validação

- `check`, `check:cms` e `test`: scripts do `package.json` executados diretamente com Node, pois `npm` não está disponível no PATH. Suite: 176 testes aprovados.
- Compilação Vite do CRM aprovada.
- Teste Chrome aprovado, incluindo atualização de zona/pagamento do mesmo contacto sem recarregar e manutenção da pesquisa. O fluxo verifica larguras de 360, 768, 1024 e 1440 px.
- Regressões: duas sessões independentes, retorno de separador oculto, recuperação de ligação, pedidos sobrepostos, saída do ecrã, contacto web sem nome, ligação à sessão, repetição de erro transitório e WhatsApp pausado/modelo indisponível/envio falhado/contacto ambíguo.
- Sem envio de mensagens reais, criação de contactos de teste em produção ou alterações na base de dados online. A inspeção Supabase foi de metadados e contagens.

## Ficheiros alterados

- `cms/admin.js`
- `cms/marta-triage.mjs`
- `cms/support-chat.mjs`
- `cms/whatsapp.mjs`
- `src/core/liveRefresh.js`
- `src/modules/clientes-vendas/index.css`
- `tests/admin-browser.test.mjs`
- `tests/crm-conversation-media.test.mjs`
- `tests/crm-day.test.mjs`
- `tests/support-chat.test.mjs`
- `docs/MARTA_CRM_SYNC.md`

A alteração preexistente em `supabase/migrations/20261221160000_luzion_operator_reply_window.sql` fica fora deste trabalho e do commit.

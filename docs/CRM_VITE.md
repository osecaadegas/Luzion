# Luzion CRM Comercial

## Auditoria da integração

A aplicação continua em `/admin/` e em `/admin/login/`. O carregamento da sessão usa a chave pública servida por `/admin/config.json`, o SDK Supabase já instalado, PKCE, `auth.getUser()` e o colaborador ativo em `cms_users`. A navegação deriva desse colaborador. As consultas continuam sujeitas a RLS e as ações protegidas a validação pelo servidor ou pelas RPCs. O navegador nunca recebe a chave de serviço pela configuração do CRM.

A inspeção de metadados do projeto Supabase ligado foi de leitura. No momento da auditoria, o PostgreSQL 17 tinha no esquema público 69 tabelas com RLS, 71 políticas, 109 funções, 34 nomes de triggers de utilizador distintos e nenhuma vista pública. Os seis buckets de originais, derivados, compras, documentos comerciais, encomendas e multimédia de conversa eram privados. Não havia tabelas na publicação `supabase_realtime`. O CRM mantém a atualização periódica existente. Este inventário é anterior às quatro migrações desta entrega.

* A entrada HTTP continua em `api/cms.mjs` e `cms/server.mjs`. Os pedidos do site, registo de referências e webhooks conservam os seus contratos em `/api/enquiries`, `/api/referrals/*`, `/api/support-chat` e `/api/whatsapp`.
* A lista, a ficha e os indicadores usam `cms_enquiries`, `cms_search_referral_leads` e `cms_customer_reply_notifications`. O acesso de um comercial depende da atribuição da ficha. A agenda verifica essa mesma política após cada reatribuição. A ficha mantém a conversa, anexos, propostas, qualificação, seguimentos e tomada ou devolução do atendimento.
* Os dados da Marta são capturados no Supabase, junto dos acontecimentos já gravados pela integração. A resposta da equipa só é capturada quando a integração marca `cms_operator_replies.sent_at`. Os dados de treino de estilo passam por revisão. Os prompts comerciais e os documentos oficiais mantêm a autoridade sobre preços, condições e factos. A aprendizagem não altera o modelo Gemini.
* A receção continua no livro de movimentos de stock existente. A checklist associa o VIN a uma unidade aceite na mesma transação. As peças são contadas à parte. O registo de venda continua a usar as rotinas de venda, reserva, movimentos e comissões existentes.
* As leituras de relatórios continuam a partir de `cms_admin_overview` e `cms_affiliate_report`. As novas RPCs acrescentam repartições e respeitam os âmbitos de acesso. As metas são pessoais por mês. Os totais atuais de stock e encomendas distinguem-se das vendas do período.
* O site público mantém os renderizadores estático e CMS. O checkout tinha oito WebP com nomes diferentes e um ficheiro em falta em `assets/product-studio/`. Os caminhos antigos continuam resolúveis. Para o ficheiro ausente utiliza-se a fotografia existente `assets/Luzion-carros/luzion-red-city.jpeg`. Os nomes físicos novos têm de acompanhar os HTML regenerados, respeitando maiúsculas e minúsculas.

## Desenvolvimento e distribuição

1. Usar Node 24, executar `npm ci` com dependências de desenvolvimento e conservar a configuração existente de `.env`. Não há novas variáveis. A sessão usa `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` no servidor. Usar um projeto de testes para ensaios com escrita. Um servidor local pode apontar para uma base real.
2. Executar `npm run dev` e abrir o endereço indicado pelo terminal. O Vite recompila ao guardar. Recarregar a página após recompilar. O servidor Node local serve a aplicação e APIs na mesma origem. A origem local deve constar dos redirecionamentos OAuth se for usado esse método de acesso.
3. `npm run build:crm` produz os módulos, estilos e ficheiros partilhados em `.vercel-static/admin/`. `npm start` executa este build antes de iniciar o CMS. `npm run build` inclui também o catálogo público estático. O comando configurado na Vercel é `node scripts/build-preview.mjs`, que constrói o CRM e copia os recursos públicos autorizados. Os ficheiros estáticos têm precedência sobre a função HTTP. O HTML, a configuração, o manifesto e as rotas privadas continuam no servidor. Não versionar a pasta de saída.
4. `src/main.js` é o ponto de entrada. O registo em `src/core/registry.js` compõe as áreas autorizadas com ações, campos, filtros e eventos de entrada. Os controladores em `cms/admin*.mjs` e `cms/admin.js` reutilizam os módulos em `src/modules/`. Para adicionar um ecrã, registar a área com o respetivo cargo, ligar o estado do URL em `restoreRoute` e validar o acesso no backend. Os estilos específicos vêm depois de `cms/admin.css` e dos tokens comuns.
5. Correr `npm run check`, `npm run check:cms`, `npm run build`, `npm test` e `npm run test:admin-browser` em sequência. O último comando usa um perfil temporário de Chrome ou Edge, com autenticação e dados de teste isolados. Pode definir-se `LUZION_BROWSER` com o executável. Verificar que o teste não foi ignorado. Com `CRM_SCREENSHOTS=1` as capturas ficam em `.vercel/crm-tests/`. PGlite executa SQL real localmente, incluindo a reaplicação das migrações.

## Ordem das migrações

Confirmar primeiro o histórico da base de destino e testar numa cópia com a cadeia anterior de migrações. Aplicar cada ficheiro completo uma única vez, pela ordem abaixo, através do fluxo de migrações Supabase do projeto. Executar as quatro em testes antes de publicar o frontend. Nenhuma requer recriar dados, substituir a autenticação ou mudar permissões de buckets.

1. `supabase/migrations/20261216205929_luzion_receipt_guard.sql` acrescenta `cms_confirm_supplier_checklist` e dois triggers de proteção e associação dos chassis. Ajusta `cms_confirm_supplier_receipt` na assinatura existente e a contagem de peças em `cms_supplier_parts_on_order`. Se a definição anterior não for reconhecida, a transação pára. Comparar a versão instalada antes de prosseguir. A chave da receção deriva de encomenda, versão e conteúdo. Bloqueio e verificação da versão impedem uma gravação desatualizada.
2. `supabase/migrations/20261216205931_luzion_marta_learning.sql` cria `marta_learning_logs`, `marta_learned_patterns`, políticas e captura de intervenção, resposta enviada e deteção de falhas. `cms_flag_marta_case` sinaliza e `cms_review_marta_case` revê. Só o serviço consulta `luzion_marta_active_styles`. O backend aceita no máximo três códigos de uma lista fechada de orientações. Os excertos internos podem conter dados pessoais. Limitar a consulta a quem tem acesso, evitar dados pessoais nas notas e definir a retenção de acordo com a política da empresa.
3. `supabase/migrations/20261216205932_luzion_sales_breakdown.sql` cria `cms_sales_goals`, `cms_sales_breakdown` e `cms_partner_performance`. Antes da atualização, as metas usam o armazenamento local do utilizador e os relatórios podem recorrer às RPCs anteriores se as novas estiverem ausentes.
4. `supabase/migrations/20261216205934_luzion_crm_appointments.sql` cria `cms_crm_appointments` e `cms_contact_day`. Requer PostgreSQL 16 ou superior para a verificação de datas antigas. Sem a tabela, a ficha continua a permitir o seguimento anterior e informa que a agenda está indisponível.

Após aplicar em testes, confirmar as quatro versões no histórico do Supabase, a presença das RPCs no PostgREST e os acessos por cargo. Em caso de regressão na interface, pode voltar-se ao build anterior sem apagar tabelas ou movimentos. Uma falha de permissões deve ser investigada, sem elevar o cargo do utilizador nem expor a chave de serviço.

## Verificação funcional por módulo

Usar uma sessão de teste de cada cargo habilitado. Confirmar que um login sem aprovação não abre o painel e que a alteração do URL não dá acesso adicional. Verificar a 360, 768, 1024 e 1440 px, com teclado, menu recolhido e tema claro e escuro. Repetir em dispositivos reais antes da distribuição.

1. **Início**. Conferir os totais com as listas de origem. Abrir um cartão do Kanban e retroceder. Verificar tarefas vencidas e do dia, agenda e stock livre. Testar Ctrl+K e criação de contacto.
2. **Encomendas**. Numa encomenda de teste com três veículos e duas peças, aceitar um de cada e registar o VIN. Repetir o envio com a mesma chave e conteúdo. Devem faltar dois veículos e uma peça. Conferir `cms_supplier_receipt_lines`, `cms_received_vehicles` e `cms_stock_history`. Reutilizar o VIN ou enviar outra quantidade com a mesma chave tem de falhar sem efeitos parciais. Registar uma divergência sem aceitar material e confirmar que continua pendente. Concluir o lote, abrir documentos e custos, verificar o histórico. Quando se associarem cores ou VIN, confirmar uma variante por vez.
3. **Clientes e vendas**. Procurar nome e telefone, alternar Lista e Kanban e filtrar mensagens para a equipa e para a Marta. Abrir Vista rápida, conferir resumo e atividade, agendar visita e test drive, tentar repetir a mesma marcação, reagendar e concluir. Confirmar que um comercial deixa de ver o antigo contacto após reatribuição. Abrir a ficha completa, recarregar e retroceder. Validar proposta, financiamento e gravação do seguimento.
4. **Produtos**. Pesquisar modelo, usar filtros e alternar grelha e lista. Abrir a edição rápida, alterar o preço líquido, confirmar IVA e o total e gravar em rascunho. Abrir a ficha completa, categorias, especificações e pré-visualização. As imagens privadas continuam sujeitas ao Storage.
5. **Stock**. Comparar A receber com Encomendas. Conferir unidades, peças, cores e movimentos. Reservar uma unidade de teste, registar a venda e repetir a confirmação. Deve existir uma única saída e a reserva deve deixar de reduzir a disponibilidade. Descarregar e abrir o Excel.
6. **Parceiros**. Filtrar por período e parceiro. Seguir uma referência de teste até ao contacto e à venda. Conferir vendas, estornos, comissões, códigos e pagamentos. Verificar as restrições de cada cargo sem executar pagamentos reais.
7. **Relatórios**. Selecionar um mês sem outros filtros, guardar uma meta e voltar a abrir com a mesma conta. Confirmar que outra conta não herda essa meta. Aplicar filtros e conferir receita com e sem IVA, margem, produtos, canais e financiamento. Abrir o Excel e usar Imprimir ou guardar PDF no navegador. Conferir acessos a Indicadores, Tráfego e Analytics.
8. **Definições**. Pesquisar Horário, editar um campo e tentar sair sem guardar. Confirmar o aviso. Rever identidade, páginas, menus, integrações, utilizadores, equipa e notificações. O histórico de alterações é reservado ao super administrador. Os contadores escolhidos são uma preferência do dispositivo.

## Validação específica da Marta

1. Em conversa de teste associada ao CRM, confirmar que o operador pode assumir a conversa e sinalizar uma resposta na ficha. O registo de captura inicia-se pendente. Uma tentativa de resposta falhada não gera uma boa resposta enviada.
2. Num ambiente de teste com envio controlado, confirmar uma resposta da equipa, escolher o motivo e o tema e sinalizar o caso. Confirmar que detetar repetição ou encaminhamento confuso cria uma sugestão para revisão.
3. Em **Definições → Aprendizagem da Marta**, entrar como administrador ou super administrador. Escolher uma orientação, ler a pré-visualização e aprovar. O comercial não pode publicar uma regra. Verificar que a seleção para Gemini contém apenas orientações predefinidas e nunca notas, conversas de outros clientes ou novos preços. Desativar a orientação e voltar a consultar.
4. Confirmar que a indisponibilidade da leitura dos padrões não impede uma resposta. Os pedidos normais ao Gemini do site e WhatsApp podem receber as orientações. As respostas comerciais determinísticas continuam a seguir as regras oficiais. A captura exige uma conversa persistida e ligada ao contacto. Não foi acrescentado arquivo de sessões anónimas nem envio de operador pelo chat público.

## Evidência e limites da validação

* O build público gerou 42 páginas. O comando de build da Vercel produziu os módulos do CRM. Foram verificados os caminhos dos imports internos, as nove referências de imagem afetadas e o arranque local com a página de login e os recursos do CRM.
* Os 87 testes da bateria geral passaram, incluindo a execução local do SQL, as restrições de acesso, a associação de VIN, a repetição de uma receção após venda, a agenda, as metas e a aprovação e revogação das orientações da Marta.
* O teste de navegador adicional usou Chrome com as oito funções de utilização simuladas. Percorreu os oito módulos, quatro larguras e a navegação móvel a 320 px. Testou os filtros, a ficha rápida, a agenda, a abertura de uma venda e o histórico do navegador. Descarregou e leu três ficheiros Excel e gerou um PDF com a opção de impressão do Chrome.
* A validação não inclui autenticação com contas reais de cada cargo, publicação, alterações ao Supabase de produção, envios pela Meta, chamadas reais ao Gemini ou dispositivos físicos.

## Inventário da entrega

As quatro migrações estão identificadas na secção de instalação. Os ficheiros públicos gerados refletem a resolução das imagens.

### Ficheiros criados

- `cms/support-chat-learning.mjs`
- `scripts/dev-crm.mjs`
- `src/components/controls.js`
- `src/components/metrics.js`
- `src/components/productPhoto.js`
- `src/core/apiClient.js`
- `src/core/collections.js`
- `src/core/eventBus.js`
- `src/core/formatters.js`
- `src/core/permissions.js`
- `src/core/registry.js`
- `src/core/router.js`
- `src/core/store.js`
- `src/core/supabaseClient.js`
- `src/main.js`
- `src/modules/clientes-vendas/index.css`
- `src/modules/clientes-vendas/index.js`
- `src/modules/clientes-vendas/learning.css`
- `src/modules/clientes-vendas/learning.js`
- `src/modules/clientes-vendas/learning.styles.js`
- `src/modules/definicoes/index.css`
- `src/modules/definicoes/index.js`
- `src/modules/definicoes/learning.js`
- `src/modules/encomendas/checklist.js`
- `src/modules/encomendas/index.css`
- `src/modules/encomendas/receipts.js`
- `src/modules/inicio/index.css`
- `src/modules/inicio/index.js`
- `src/modules/parceiros/index.css`
- `src/modules/parceiros/index.js`
- `src/modules/produtos/index.css`
- `src/modules/produtos/index.js`
- `src/modules/relatorios/data.js`
- `src/modules/relatorios/index.css`
- `src/modules/relatorios/index.js`
- `src/modules/relatorios/summary.js`
- `src/modules/relatorios/workbook.js`
- `src/modules/stock/index.css`
- `src/modules/stock/index.js`
- `src/services/contacts.js`
- `src/services/martaLearning.js`
- `src/styles/base.css`
- `src/styles/components.css`
- `src/styles/layout.css`
- `src/styles/tokens.css`
- `tests/analytics-panels.test.mjs`
- `tests/crm-day.test.mjs`
- `tests/marta-learning.test.mjs`
- `vite.config.js`
- `docs/CRM_VITE.md`

### Ficheiros alterados

- `assets/site/product-studio.mjs`
- `cms/admin.commerce.mjs`
- `cms/admin.dashboard.mjs`
- `cms/admin.html`
- `cms/admin.js`
- `cms/admin.procurement-xlsx.mjs`
- `cms/admin.procurement.mjs`
- `cms/admin.referrals.mjs`
- `cms/admin.ui.mjs`
- `cms/admin.webmanifest`
- `cms/server.mjs`
- `cms/support-chat.mjs`
- `data/catalogue.mjs`
- `package-lock.json`
- `package.json`
- `scripts/build-preview.mjs`
- `tests/admin-browser.test.mjs`
- `tests/procurement.test.mjs`

### Páginas geradas pelo build público

- `empresas/aluguer-de-equipamentos/index.html`
- `empresas/autarquias/index.html`
- `empresas/index.html`
- `empresas/instituicoes/index.html`
- `empresas/jardinagem-e-agricultura/index.html`
- `empresas/transporte-interno/index.html`
- `jardinagem/corta-relvas-telecomandados/index.html`
- `jardinagem/index.html`
- `mobilidade-assistida/index.html`
- `mobilidade-assistida/veiculos-pessoais/index.html`
- `mobilidade-urbana/index.html`
- `mobilidade-urbana/microcarros/index.html`
- `mobilidade-urbana/scooters-eletricas/index.html`
- `mobilidade-urbana/veiculos-comerciais/index.html`
- `mobilidade-urbana/veiculos-tres-rodas/index.html`
- `produtos/corta-relvas-amd/index.html`
- `produtos/index.html`
- `produtos/luzion-microcarro-eletrico/index.html`
- `produtos/luzion-tres-rodas/index.html`
- `produtos/raider-s4/index.html`
- `produtos/scooter-mobilidade-ms03/index.html`
- `produtos/vespy/index.html`
- `produtos/xiangyuan-sq3-pickup/index.html`
- `produtos/xiangyuan-sq4-cargo-box/index.html`
- `produtos/xiangyuan-sq4-pickup/index.html`
- `produtos/xiangyuan-sx-sq4/index.html`
- `produtos/xiangyuan-triciclo-lazer/index.html`

### Imagens já renomeadas no checkout que o catálogo utiliza

- `assets/product-studio/Rossadora_teleguiada.webp`
- `assets/product-studio/SQ3-open-lateral.webp`
- `assets/product-studio/raider_s4.webp`
- `assets/product-studio/scooter-mobilidade_ms03.webp`
- `assets/product-studio/sq3-pickup.webp`
- `assets/product-studio/sq4-cargo-box.webp`
- `assets/product-studio/sq4-pickup.webp`
- `assets/product-studio/sq4.webp`

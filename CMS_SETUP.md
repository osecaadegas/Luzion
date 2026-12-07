# Operação do CMS Luzion

## Arquitetura e auditoria

A versão atual é um site em JavaScript sem framework, servido pelo GitHub Pages. O build lê os produtos e o conteúdo de data/ e escreve HTML no repositório. O website utiliza Web3Forms, Google Maps, vídeos YouTube e calculadoras locais. As migrações e a função Supabase do WhatsApp pertencem a uma integração independente. Foram examinados os templates, os recursos, o JavaScript de comparação e formulários, as configurações de publicação, os documentos e os testes. Não foi encontrada autenticação web anterior.

O servidor Node reutiliza os templates estáticos e renderiza a versão pública a partir da Data API com credenciais anónimas. O catálogo depende exclusivamente dos registos publicados quando o servidor dinâmico está em uso. O build estático continua disponível como versão de recuperação. Os originais ficam num bucket privado. O servidor público serve apenas derivados autorizados pela política de Storage. As tabelas públicas aplicam RLS e a autorização dos colaboradores vem de cms_users. A única utilização da chave de servidor no processo web é guardar pedidos comerciais.

## Assistente no website

Na Vercel, o assistente usa `google/gemini-2.5-flash` através do Vercel AI Gateway em produção. A autenticação usa [Vercel OIDC](https://vercel.com/docs/oidc/access-other-services) no servidor. A variável opcional `GEMINI_CHAT_GATEWAY_MODEL` permite escolher outro modelo Gemini disponível no projeto.

Se o Gateway falhar, o assistente pode chamar diretamente a API Gemini através de `GEMINI_API_KEY`. Guarde a chave criada no [Google AI Studio](https://aistudio.google.com/apikey) como variável sensível do ambiente do servidor. `GEMINI_CHAT_MODEL` seleciona o modelo dessa API. Nos ambientes que usam apenas a API direta, o assistente tenta um segundo modelo em caso de falha temporária.

A página estática utiliza o endereço público `supportChatEndpoint` de `data/site-config.json`. O CMS utiliza `/api/support-chat` na sua própria origem. O assistente usa o catálogo publicado e o contexto recente da conversa nas consultas ao Gemini. As respostas iniciais sobre carta perdida ou restrição de condução são tratadas pelo CMS. A conversa fica em memória enquanto a página está aberta.

## Instalar e validar num ambiente de testes

1. Utilize Node.js 24 e execute npm ci, npm run check, npm run check:cms, npm run build e npm test.
2. Escolha um projeto Supabase de testes, separado de produção, com PostgreSQL 15 ou superior. Aplique a migração cms através da CLI, revendo primeiro a lista de migrações do projeto. Evite aplicar as migrações WhatsApp a um projeto que não deva receber essa integração. Confirme no painel que as tabelas cms estão disponíveis pela Data API e que RLS está ativo.
3. Gere o SQL com node scripts/seed-cms.mjs e execute a saída através de psql com ON_ERROR_STOP=1 ou do SQL Editor. O script insere dados existentes dentro de uma transação e mantém as edições em caso de nova execução. A migração é registada uma única vez pela CLI. O seed inclui os 12 produtos, o estado dos rascunhos, as categorias, preços, fotos e os campos de especificação legados. Os ficheiros atuais continuam em assets e são servidos pelo runtime.
4. Copie .env.example para .env. Preencha SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e PUBLIC_ORIGIN. Para CRM, também configure SUPABASE_SERVICE_ROLE_KEY no servidor. Nunca insira a chave de servidor no frontend. Configure WEB3FORMS_NOTIFY=true após validar em testes o encaminhamento para o endereço da Luzion. Em caso de falha na notificação, o pedido permanece no CRM e o servidor regista a falha.
5. Execute npm start. O acesso administrativo é /admin/login/. Valide uma publicação, uma alteração de preço, um upload de fotografia, um pedido comercial e o bloqueio de um utilizador sem perfil. Verifique o estado de rascunhos, o sitemap e as rotas indexadas. As URLs atuais guardadas no seed são preservadas. O formulário estático continua a utilizar Web3Forms.

## Contas, Google e recuperação

- Para o primeiro super administrador, convide a pessoa em Authentication → Users. Após verificar a identidade e obter o UUID, insira a associação abaixo no SQL Editor de testes. Promova contas em produção apenas depois de confirmar a titularidade. O painel permite gerir as permissões de contas existentes.
- No Google Cloud crie um cliente OAuth web e copie o URL de callback indicado no painel Supabase para os redirecionamentos autorizados. No painel Supabase, ative o fornecedor Google e guarde Client ID e Client Secret exclusivamente na configuração do fornecedor. Defina o Site URL e permita o URL exato do login em cada ambiente. Um login Google sem associação ativa em cms_users mostra o ecrã de aprovação e não obtém permissões.
- Para registo por convite, utilize os convites do painel Auth. Confirme o comportamento de primeira entrada com Google no projeto antes de escolher uma política de inscrições Auth. Desativar a inscrição no Auth pode bloquear o primeiro login Google. As permissões administrativas exigem sempre aprovação separada.
- Configure SMTP e teste recuperação no mesmo navegador que iniciou o pedido PKCE. Defina a validade de sessão, o tempo de inatividade e os limites de autenticação no painel do projeto conforme o plano contratado. A administração não inclui configuração de MFA.

```sql
insert into public.cms_users (user_id, role, enabled)
values ('UUID-DA-CONTA-CONVIDADA', 'super', true);
```

## Publicar e reverter

1. Aponte um ambiente HTTPS de testes a um serviço Node persistente com npm ci e npm start. Configure PUBLIC_ORIGIN com a origem desse ambiente. Confirme que o proxy encaminha as rotas existentes, /media e /admin e que não serve a raiz do repositório diretamente.
2. Faça um backup PostgreSQL com uma ligação administrativa e exporte os objetos dos dois buckets preservando os seus nomes. Guarde ambos fora do repositório, com acesso restrito. Execute uma restauração num projeto separado para verificar permissões, relações e disponibilidade de imagens. Um backup PostgreSQL não contém os bytes de Storage.
3. Antes do corte, valide o SMTP, OAuth, as permissões e o acesso público. Mantenha DNS e hospedagem estática atuais prontos para recuperação. Configure limitação de tráfego no proxy por IP e caminho para /api/enquiries. O limite do servidor Node é por ligação e processo e, atrás de um proxy, não substitui esse controlo. Num proxy partilhado, desloque a limitação por IP para a plataforma antes de aumentar tráfego.
4. Depois da aprovação, configure as credenciais de produção, importe os dados e altere DNS para o serviço Node. Verifique os endereços, o certificado, o sitemap, a publicação e uma submissão de teste previamente combinada.
5. Para reverter, reponha o DNS para a publicação estática e preserve o banco CMS para posteriores reconciliações. Exporte novos pedidos antes do corte inverso. Não elimine as tabelas nem os buckets ao reverter a aplicação.

## Limites a resolver antes de ativar produção

- A página administrativa rende formulários e faz chamadas reais à Supabase. O teste automatizado da migração usa PostgreSQL embutido com as funções e tabelas de Auth/Storage necessárias às políticas. O login Google real, os emails, o processamento de uploads num fornecedor e o aspeto em navegador ainda precisam de um projeto de testes acessível.
- Galerias, variantes e valores técnicos vivem em documentos JSONB associados ao produto. As categorias, definições de campos, media, utilizadores, pedidos e histórico têm tabelas próprias. O editor de produtos permite editar variantes e preserva as variantes importadas. As fotografias existentes que têm fundo de contexto mantêm esse fundo e são enquadradas dentro da área de catálogo de 4:3.
- As secções históricas dos modelos públicos continuam nos templates. O painel permite acrescentar blocos, editar a apresentação inicial, guardar rascunhos e publicar alterações. Publicação programada, ficheiros internos de fornecedores e expiração automática de reservas ficam fora do fluxo atual.
- A página de pré-visualização apresenta os dados em edição dentro do painel. Não reproduz o layout público completo. Os endereços existentes são mantidos estáveis pela interface. A retenção dos pedidos e do histórico deve ser definida pela Luzion antes de receber dados de clientes. Verifique a política indicada na página de privacidade antes de ativar o CRM.

## Pré-visualização na Vercel

Importe o repositório GitHub e use o ramo `luzion-cms-staging` como Preview. Mantenha `luzion.pt` na publicação atual durante os testes. O ficheiro vercel.json envia as páginas dinâmicas para a função Node e publica os recursos do catálogo na CDN.

## Analytics de tráfego

1. Aplique `supabase/migrations/20261202231000_luzion_traffic.sql` ao projeto Supabase de testes com a execução normal de migrações da equipa. Em projetos onde as migrações iniciais foram aplicadas manualmente, confirme o histórico e aplique apenas o ficheiro de tráfego, num único bloco transacional. Não execute as migrações de WhatsApp para ativar este relatório.
2. Na Vercel, configure `LUZION_TRAFFIC_ENABLED=true` e a variável sensível `SUPABASE_SERVICE_ROLE_KEY` no ambiente **Preview**. Utilize a credencial de servidor do mesmo projeto Supabase que o Preview já consulta. Guarde-a apenas na Vercel. Neste código, a mesma credencial também ativa a gravação dos formulários no CRM nesse ambiente. Gere um novo Preview e inclua o seu `/admin/login/` nas URLs de redirecionamento do Supabase se for testar o login Google.
3. Abra o Preview e recuse as estatísticas. Confirme que não há pedidos ao endpoint `/api/traffic`. Reabra as preferências no rodapé, aceite e navegue para uma segunda página no mesmo separador. Em **Tráfego do site**, verifique uma visita com duas páginas vistas e confirme a hora, o dispositivo e a localização aproximada. Caso o navegador não envie um domínio de referência, a origem aparece como direta ou indisponível.
4. Repita a configuração no ambiente público aprovado. A versão estática do GitHub Pages não inclui a recolha. O relatório só mostra dados desde a ativação e depende das autorizações dos visitantes. Use um projeto Supabase separado quando for necessário manter visitas de teste fora do relatório público.
5. Para pausar a recolha, mude `LUZION_TRAFFIC_ENABLED` para `false` e volte a publicar. O relatório mantém os dados que ainda estão no período de 90 dias. A recolha ativa remove os registos expirados. Se o serviço ficar desativado, um administrador da base de dados pode eliminar ou agendar a eliminação dos registos expirados com `delete from public.cms_traffic_visits where started_at < now() - interval '90 days';`.

## Plataforma comercial e Analytics

### Migrações e publicação

- Confirme o histórico de migrações no projeto de destino. Se o CMS inicial foi criado via SQL Editor, confronte primeiro o esquema com `20261202193511_luzion_cms.sql` e reconcilie o histórico antes de executar a sequência. Evite uma nova importação destrutiva. Aplique `20261202231000_luzion_traffic.sql` se ainda estiver em falta e depois as três migrações de 3 de dezembro, por ordem.
- `20261203100000_luzion_commerce.sql` acrescenta papéis, campanhas, dados e atividade de contactos, custos internos, reservas, histórico de stock e vendas. As vendas novas guardam a fotografia financeira da transação. Não há migração de negócios antigos para o novo registo de vendas.
- `20261203101000_luzion_business_intelligence.sql` acrescenta eventos, atribuição por campanha e relatórios agregados de tráfego e vendas. As visitas recolhidas pela versão anterior permanecem no histórico de tráfego; o relatório de eventos começa quando o novo coletor é ativado.
- `20261203102000_luzion_catalogue_workflows.sql` acrescenta histórico de slugs, proteção na eliminação de rascunhos, pesquisas e métricas administrativas, operações de edição de produtos, ordenação de categorias e publicação de imagens da página inicial.
- Use uma base Supabase de testes com a mesma versão do esquema. Autorize o endereço exato de `/admin/login/` para o OAuth dessa base. Valide categorias, produtos, alterações de slug, imagens, contacto, reserva, venda, relatório e perfis no Preview antes de promover a versão para o domínio público.
- A aplicação dinâmica publica alterações sem novo deploy. Em produção, cada instância pode reutilizar os dados públicos até dez segundos após a leitura anterior. A versão estática continua a depender de uma compilação e publicação próprias.

### Configuração do alojamento

| Variável | Utilização |
|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Ligação pública do CMS e autenticação. |
| `SUPABASE_SERVICE_ROLE_KEY` | Credencial exclusiva do servidor para receber pedidos e guardar eventos. |
| `PUBLIC_ORIGIN` | Origem HTTPS exata do domínio público, sem barra final. |
| `LUZION_REQUEST_ORIGIN` | Origem HTTPS adicional para pedidos e visitas enquanto o endereço do Vercel estiver em uso. O domínio canónico continua a ser definido por `PUBLIC_ORIGIN`. |
| `WEB3FORMS_NOTIFY` | Notificação opcional de novos pedidos guardados. O CRM continua a ser a fonte de verdade. |
| `LUZION_TRAFFIC_ENABLED` | Recolha interna mediante consentimento. |
| `LUZION_TRAFFIC_PREVIEW_ENABLED` | Permite testar a recolha em Preview, com uma base isolada. Os fornecedores externos ficam desativados em Preview. |
| `LUZION_GA4_PROPERTY_ID`, `LUZION_SEARCH_CONSOLE_SITE`, `LUZION_GOOGLE_REPORTS_SERVICE_ACCOUNT` | Leitura opcional das APIs Google. O identificador GA4 é numérico; Search Console aceita a propriedade de domínio ou de prefixo. A credencial JSON é privada. |
| `LUZION_META_CONVERSIONS_TOKEN`, `LUZION_META_GRAPH_VERSION` | Envio opcional para a Meta de um evento Lead após gravação no CRM e consentimento publicitário. Use a versão em vigor na sua conta Meta. |

Em **Definições → Integrações públicas**, preencha os identificadores públicos dos fornecedores que pretende utilizar. Um ID GA4 ativa a tag quando são aceites as estatísticas. Google Ads, Meta Pixel e TikTok Pixel dependem da preferência publicitária separada. No Google Ads, a etiqueta da ação é necessária para medir a conversão do formulário. A Meta Conversions API usa o mesmo identificador de evento do Pixel na deduplicação. Confirme a receção nos diagnósticos oficiais antes de usar estes eventos para tomar decisões de orçamento. Os relatórios de Google Ads, Meta e TikTok continuam nos portais respetivos.

Para ler GA4 e Search Console no painel, ative as duas APIs no Google Cloud, dê acesso de leitura à conta de serviço nas propriedades correspondentes e configure as variáveis privadas apenas no servidor. Em **Integrações**, utilize **Verificar e consultar dados**. A leitura solicitada abrange 30 dias, terminando três dias antes da consulta para acomodar atrasos de atualização.

### Métricas e atribuição

- **Combinações de veículos:** registe o stock físico do modelo e distribua as unidades pelas combinações de cor exterior e interior no Inventário. As combinações fazem parte do total. Nas reservas e vendas, selecione a combinação para abater as unidades certas. O ranking usa as unidades efetivamente vendidas, a sua quota entre as unidades classificadas e a receita sem IVA. As vendas anteriores sem combinação são identificadas no relatório dos modelos com combinações.

- **Tráfego:** `session_start` é criado no primeiro evento aceite da sessão. `page_view`, `product_view`, `category_view`, pesquisa e filtros medem navegação. O identificador de navegador com consentimento permite contar visitantes distintos, com rotação aos 90 dias. Uma sessão é um grupo de interações no mesmo separador, com até 30 minutos de inatividade. Limpezas do navegador e dispositivos diferentes podem contar separadamente. A base deduplica os eventos pelo UUID. O tráfego de colaboradores é excluído no navegador onde tenham entrado no painel da mesma origem.
- **Interesse:** cliques em WhatsApp, telefone e email e o início do formulário medem intenção. `contact_form_submitted` indica resposta de sucesso do formulário. Financiamento e test drive têm eventos próprios. Os contactos verificados são linhas efetivamente guardadas no CRM, incluindo contactos manuais. O tipo comercial fica guardado em separado. O CRM regista atividade de criação, qualificação, proposta e mudança de estado.
- **Conversão:** contactos criados no período com pelo menos uma venda registada até ao seu fim, divididos pelos contactos criados no mesmo período. Os lembretes do painel leem as datas de seguimento. A marcação de um estado comercial por si só não cria uma venda nem receita.
- **Finanças:** receita líquida = quantidade × preço unitário sem IVA − desconto. O IVA é calculado sobre a receita líquida. Lucro bruto = receita líquida − custo unitário × quantidade − custos adicionais. Margem = lucro bruto ÷ receita líquida. Valor médio = receita ÷ vendas registadas. A data da venda é usada nos totais financeiros, independentemente do estado de pagamento. O tempo médio considera vendas com contacto associado e a diferença em dias de calendário de Lisboa.
- **Campanhas:** a origem de tráfego usa o domínio de referência; a atribuição usa o código UTM da entrada na sessão consentida, se corresponder a uma campanha ativa. Um contacto manual pode ser classificado pelo colaborador. A venda usa a campanha do contacto salvo indicação explícita. Os relatórios de custo por contacto, aquisição e ROAS aparecem quando o custo efetivo é conhecido e o filtro cobre a campanha inteira. ROAS usa receita líquida atribuída ÷ custo efetivo. A atribuição é indicativa, sem ligação entre dispositivos, janela multicanal ou importação de custos das plataformas.

### Permissões e operação

- **Superadministrador:** contas, permissões e histórico, além da gestão comercial. Para o primeiro acesso, um responsável já autorizado no Supabase associa a conta OAuth existente ao papel `super` em `cms_users`. A base impede desativar o último superadministrador ativo.
- **Administrador e gestor:** catálogo, conteúdo, campanhas, stock, vendas e CRM. **Comercial:** criação de contactos e consulta e edição dos próprios pedidos atribuídos. **Editor:** conteúdo, multimédia e rascunhos autorizados. **Analista:** relatórios agregados sem leitura de custos unitários, registos de venda ou contactos pessoais.
- Confirme as cópias da base e do Storage antes da publicação. Valide também limites distribuídos de tráfego no alojamento, retenção programada caso a recolha fique inativa e comportamento de recuperação quando o fornecedor de notificações falha. As credenciais de serviço devem ficar no alojamento. A configuração OAuth do painel não substitui as credenciais das APIs dos fornecedores.

Configure estas variáveis no ambiente Preview:

- SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY do projeto de testes.
- PUBLIC_ORIGIN com a origem HTTPS estável do ramo Preview, sem barra final. Pode omitir esta variável ao abrir diretamente o URL único do deploy.
- SUPABASE_SERVICE_ROLE_KEY do projeto de testes, no painel Vercel, para validar o CRM. O site de teste desativa a submissão se esta variável não estiver configurada.
- Configure a origem de teste e /admin/login/ nos URLs permitidos do Supabase Auth. Mantenha o projeto de testes separado dos dados dos clientes.

O ambiente Preview desativa notificações Web3Forms e pede aos motores de pesquisa que não indexem as páginas. Utilize a proteção de pré-visualização da Vercel para restringir o acesso antes de carregar dados internos.

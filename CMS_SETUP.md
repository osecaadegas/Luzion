# Operação do CMS Luzion

## Arquitetura e auditoria

A versão atual é um site em JavaScript sem framework, servido pelo GitHub Pages. O build lê os produtos e o conteúdo de data/ e escreve HTML no repositório. O website utiliza Web3Forms, Google Maps, vídeos YouTube e calculadoras locais. As migrações e a função Supabase do WhatsApp pertencem a uma integração independente. Foram examinados os templates, os recursos, o JavaScript de comparação e formulários, as configurações de publicação, os documentos e os testes. Não foi encontrada autenticação web anterior.

O servidor Node reutiliza os templates estáticos e renderiza a versão pública a partir da Data API com credenciais anónimas. O catálogo depende exclusivamente dos registos publicados quando o servidor dinâmico está em uso. O build estático continua disponível como versão de recuperação. Os originais ficam num bucket privado. O servidor público serve apenas derivados autorizados pela política de Storage. As tabelas públicas aplicam RLS e a autorização dos colaboradores vem de cms_users. A única utilização da chave de servidor no processo web é guardar pedidos comerciais.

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
- A gestão de conteúdo inclui um bloco estruturado por página, meta dados e definições de contactos e menu. Os blocos históricos continuam no template, incluindo as listas fixas de serviços e perguntas. O título e a imagem do hero podem ser configurados na página Início. A publicação programada, a gestão de arquivos de fornecedores, a edição de recorte e ponto focal, as ações em lote, a automação de retenção e as métricas de visitantes ainda não estão implementados.
- A página de pré-visualização apresenta os dados em edição dentro do painel. Não reproduz o layout público completo. Os endereços existentes são mantidos estáveis pela interface. A retenção dos pedidos e do histórico deve ser definida pela Luzion antes de receber dados de clientes. Verifique a política indicada na página de privacidade antes de ativar o CRM.

## Pré-visualização na Vercel

Importe o repositório GitHub e use o ramo `luzion-cms-staging` como Preview. Mantenha `luzion.pt` na publicação atual durante os testes. O ficheiro vercel.json envia as páginas dinâmicas para a função Node e publica os recursos do catálogo na CDN.

Configure estas variáveis no ambiente Preview:

- SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY do projeto de testes.
- PUBLIC_ORIGIN com a origem HTTPS estável do ramo Preview, sem barra final. Pode omitir esta variável ao abrir diretamente o URL único do deploy.
- SUPABASE_SERVICE_ROLE_KEY do projeto de testes, no painel Vercel, para validar o CRM. O site de teste desativa a submissão se esta variável não estiver configurada.
- Configure a origem de teste e /admin/login/ nos URLs permitidos do Supabase Auth. Mantenha o projeto de testes separado dos dados dos clientes.

O ambiente Preview desativa notificações Web3Forms e pede aos motores de pesquisa que não indexem as páginas. Utilize a proteção de pré-visualização da Vercel para restringir o acesso antes de carregar dados internos.

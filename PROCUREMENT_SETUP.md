# Compras e fornecedores Luzion

## Ativação

1. Aplique a migração de compras numa base de teste com o esquema comercial da Luzion. A migração reutiliza os fornecedores em cms_partners e cria o catálogo privado e a área de encomendas. Pode ser avaliada independentemente das migrações de WhatsApp e referências.
2. Publique o código do CMS nesse ambiente. O Vercel inclui as bibliotecas do importador e do exportador no ambiente de execução, através de vercel.json. São reutilizadas a autenticação e as variáveis Supabase existentes.
3. Entre com uma conta ativa de superadministração, administração ou gestão. Abra **Compras → Definições** e confirme os dados da Luzion destinados aos fornecedores.
4. Em **Compras → Fornecedores**, selecione um registo existente ou crie o fornecedor pretendido. Confirme a moeda do pedido e as condições acordadas com o fornecedor.
5. Em **Compras → Catálogo de cores → Importar catálogo inicial SX-SQ4**, escolha Luzion_Master_Vehicle_Catalogue.xlsx. Selecione a folha **Colour Catalogue** e confirme a correspondência entre as colunas A (referência), B (nome sugerido) e C (fotografia). Clique em **Gerar pré-visualização** e confirme as 30 referências.
6. A importação inicial cria o JIAJI SX-SQ4, as 30 referências, os cinco exemplos ilustrados e uma encomenda em rascunho com meta de 14 veículos. A ficha do fornecedor conserva uma cópia privada do Excel de origem. O rascunho começa com as referências 30, 29, 28, 27, 26, 2, 9, 5, 7 e 6 e quantidades a zero. Preencha as quantidades e os interiores antes de enviar.

## Operação

- **Fornecedores e catálogo.** Cada fornecedor tem o seu catálogo. Cada modelo define as opções disponíveis por componente. Para importar outro catálogo de cores, crie o modelo, escolha **Importar catálogo Excel** e associe as colunas. As referências duplicadas e linhas inválidas são identificadas no ecrã antes da confirmação. Os nomes sugeridos continuam identificados como sugestões até serem confirmados no painel.
- **Configurações.** **Duplicar linha** mantém a cor exterior e permite escolher outro interior. Os preços e o transporte podem ficar em branco para pedidos de cotação. Introduza zero quando um custo estiver confirmado como gratuito. As linhas de cotação sem preço são assinaladas no documento e deixam o total em aberto.
- **Histórico.** Alterações a fichas e preços de catálogo preservam as configurações e os preços guardados nas encomendas. O histórico retém versões anteriores dos rascunhos. Após aprovação, a edição passa por uma transição explícita para rascunho, quando aplicável. As encomendas antigas podem ser duplicadas.
- **Exportação.** O botão **Descarregar encomenda Excel (.xlsx)** usa os dados guardados e inclui as quatro folhas em inglês. O catálogo anexo reflete a oferta disponível do fornecedor no momento da exportação. Fotografias e logótipo ficam incorporados. Os campos livres, incluindo as instruções, conservam o texto introduzido pela equipa. As notas internas ficam no painel.
- **Indicadores.** O filtro usa a data da encomenda. A despesa apresentada é o valor registado das encomendas confirmadas, por moeda. Encomendas sem preço completo ou sem transporte confirmado são contadas separadamente. A pontualidade usa as datas prevista e real de receção.

## Acesso e conservação

- **Atribuir acesso.** Peça ao fornecedor que entre em `/parceiros/` com a sua conta Google. Depois use **Compras → Fornecedores → Acesso ao portal** para autorizar o email confirmado. Pode revogar uma conta sem alterar a ficha do fornecedor.
- **Partilhar encomendas.** Abra uma encomenda pronta a enviar e escolha **Disponibilizar Excel ao fornecedor**. O portal serve uma cópia privada do Excel publicado. Use **Atualizar Excel no portal** para substituir essa cópia ou **Retirar Excel do portal** para revogar o acesso ao ficheiro. Inclua o bucket privado `luzion-supplier-orders` no backup.

As tabelas usam segurança ao nível das linhas e o mesmo controlo de papéis do CMS. A exportação só é disponibilizada para uma sessão autorizada. Os originais ficam no bucket privado luzion-procurement. A visualização usa ligações temporárias. Inclua o bucket no backup juntamente com o Postgres. Para recuar na publicação, use o deploy anterior e conserve as tabelas e os objetos para recuperação. As encomendas e a numeração histórica devem ser preservadas.

## Validação

`npm test` valida a importação, o rascunho, as configurações repetidas, os preços em branco, as transições, a autorização e a estrutura do Excel. Para repetir o ensaio com o ficheiro original, defina `LUZION_TEST_MASTER_XLSX` para o caminho local do ficheiro antes de executar `node --test tests/procurement.test.mjs`. Esta variável é exclusiva dos testes. Antes de ativar em produção, confirme no Excel instalado que as fotografias e fórmulas estão disponíveis offline.

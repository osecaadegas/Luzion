# Marta no WhatsApp da Luzion

A Marta usa o mesmo serviço Gemini no site e no WhatsApp. Pedidos explícitos de contacto e intenções qualificadas são assinalados no CRM. A conversa fica ativa até alguém selecionar **Assumir conversa** na ficha do contacto.

## Ativar o número da Luzion

1. Aplique a migração `20261207175126_luzion_marta_whatsapp.sql` ao projeto Supabase da Luzion. Esta migração usa as tabelas e permissões WhatsApp existentes.
2. Na aplicação Meta da Luzion, confirme o número empresarial e o acesso da equipa à caixa de entrada. O envio usa as permissões e o número da aplicação WhatsApp Business. [Documentação da plataforma](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/)
3. Configure estas variáveis no ambiente **Production** do projeto Vercel `microcarroluzion` e faça um novo deploy.

| Variável | Valor |
| --- | --- |
| `WHATSAPP_VERIFY_TOKEN` | Valor criado para a verificação do webhook. Use o mesmo valor na Meta. |
| `WHATSAPP_APP_SECRET` | App Secret da aplicação Meta associada ao número. |
| `WHATSAPP_ACCESS_TOKEN` | Token da aplicação com a permissão `whatsapp_business_messaging`. |
| `WHATSAPP_PHONE_NUMBER_ID` | Identificador do número na Cloud API. |
| `WHATSAPP_GRAPH_VERSION` | Versão opcional da Graph API. O código usa `v27.0` por omissão. |
| `WHATSAPP_TEST_DRIVE_FLOW_ID` | ID do Flow de test drive publicado na Meta. O formulário está em `cms/whatsapp-test-drive-flow.json`; crie-o em WhatsApp Manager → Ferramentas da conta → Flows, importe o JSON, teste e publique-o antes de indicar o ID. |

4. Na configuração do webhook da Meta, use `https://microcarroluzion.vercel.app/api/whatsapp` e subscreva o campo `messages`. [Configuração do webhook na Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint/)
5. Envie uma mensagem a partir do contacto de teste autorizado. Confirme uma pergunta sobre o catálogo e um pedido de test drive. Em **Gestão comercial → Clientes e leads**, confirme que aparece um único pedido com origem WhatsApp, abra a conversa e verifique que a equipa pode responder. Use **Assumir conversa** antes de responder manualmente e **Retomar a Marta** no fim.

### Quando a Marta deixa de responder

Se os logs Vercel de `/api/whatsapp` indicarem `WhatsApp webhook processing failed 401`, a Graph API recusou o envio. Confirme na Meta se o token de acesso continua válido e tem acesso ao número configurado. Atualize `WHATSAPP_ACCESS_TOKEN` nas variáveis **Production** do projeto Vercel e faça redeploy; não envie o token por chat. Teste com uma mensagem **nova** depois do redeploy. Mensagens antigas não são reenviadas automaticamente para evitar contactar clientes cuja conversa já foi resolvida; responda-lhes manualmente a partir do CRM/WhatsApp.

Um pedido de acompanhamento é apresentado no contacto e mantém a Marta disponível para as próximas perguntas. **Assumir conversa** pausa as respostas automáticas. **Retomar a Marta** volta a ativá-las com o histórico recente.

### Formulário de test drive no WhatsApp

O ficheiro `cms/whatsapp-test-drive-flow.json` contém um Flow nativo de um ecrã para nome, modelo, data, horário e nota. Importe-o para a **conta WhatsApp Business ligada ao mesmo número** e publique-o. Configure o ID publicado em `WHATSAPP_TEST_DRIVE_FLOW_ID` no ambiente Production da Vercel e faça redeploy. A galeria de modelos de mensagem da Meta é para mensagens iniciadas pela empresa; este formulário é um **Flow** enviado em resposta ao cliente. A Marta só cria a lead qualificada depois de receber o formulário preenchido; a data pedida fica pendente de confirmação humana. Sem um Flow publicado e configurado, mantém-se o encaminhamento atual para a equipa. Confirme no telemóvel de teste que o botão abre o formulário e que o pedido aparece no CRM uma única vez.

## Histórico e acompanhamento no CRM

A migração `supabase/migrations/20261215200000_luzion_marta_conversations.sql` separa o sinal de acompanhamento da tomada manual da conversa. No site, o histórico da sessão contém até 12 mensagens anteriores e expira após 24 horas de inatividade. Novas sessões limpam progressivamente os registos expirados. No WhatsApp, as respostas são preparadas com o histórico recente guardado na conversa. O modelo recebe texto com email, números de telefone e IBAN ocultados.

1. No site, pergunte pela carta AM, diga que tem 16 anos e indique se um dos pais pode participar. A Marta deve responder à pergunta atual e fazer uma pergunta curta. O formulário surge quando houver um pedido concreto ou se pedir para falar com alguém.
2. Pelo número de teste no WhatsApp, pergunte pela reserva de Natal e depois pelo valor. Em período de campanha, confirme os 2.000 €, a previsão de março e uma vantagem à escolha. Confirme que não são enviados links sem pedido e que o indicador de escrita aparece quando aceite pela Meta.
3. Peça uma chamada, escreva nova pergunta e confirme que a Marta responde. Em **Clientes e vendas**, abra a ficha, selecione **Assumir conversa** e confirme que a Marta faz pausa. Depois de **Retomar a Marta**, envie uma mensagem nova e confirme que volta a responder.
4. Num pedido de test drive, confirme que o Flow abre e que a submissão mantém a mesma ficha CRM.

Para instalações antigas cujo callback ainda seja a Edge Function `luzion-whatsapp`, configure `LUZION_WHATSAPP_WEBHOOK_URL` com o endpoint HTTPS `/api/whatsapp` da Vercel antes de publicar a função. Mantenha `META_APP_SECRET` e `META_VERIFY_TOKEN` no Supabase. A função valida e reencaminha os eventos assinados para o mesmo serviço.

## Alertas da equipa comercial

Em **Definições → Equipa comercial**, ativa os números que devem receber alertas. Liga a conta CRM de cada comercial para permitir a atribuição pelo painel e o acesso à ficha. A atribuição pelo botão WhatsApp valida o número que recebeu o alerta. Para abrir a ficha no painel, o comercial precisa da conta ligada ou de acesso administrativo.

Depois de o comercial enviar uma mensagem ao número da Marta, o bot pode enviar-lhe um alerta interativo durante a janela de atendimento. Fora dessa janela, configura no Vercel a variável `WHATSAPP_SALES_LEAD_TEMPLATE_NAME` com o nome de um template aprovado na Meta e, se diferente de `pt_PT`, `WHATSAPP_SALES_LEAD_TEMPLATE_LANGUAGE`. Este template é separado dos modelos de referência usados pela integração anterior.

O template usa um único corpo com **oito parâmetros posicionais**, nesta ordem. Acrescenta um botão de **resposta rápida** com o texto «Assumir lead» no índice 0.

1. Nome do cliente
2. Telefone
3. Zona
4. Idade e carta
5. Modalidade de pagamento
6. Vantagem de campanha
7. Melhor hora para ligar
8. Resumo da qualificação

Sem template, o alerta fica pendente até o comercial abrir uma janela de atendimento por WhatsApp. O botão **Tentar alertas pendentes** na ficha volta a tentar os alertas elegíveis e as rejeições confirmadas pela Meta. Um envio cujo resultado ficou incerto não é repetido automaticamente.

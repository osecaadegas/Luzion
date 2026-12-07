# Marta no WhatsApp da Luzion

A Marta responde no mesmo serviço que atende o site. Usa o catálogo público do CRM, as regras de resposta e a ligação Gemini já configurados. Test drives, propostas, demonstrações, financiamento e pedidos de compra passam à equipa. O contacto fica no CRM e a Marta fica em pausa nessa conversa até a equipa selecionar **Retomar assistente**.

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

4. Na configuração do webhook da Meta, use `https://microcarroluzion.vercel.app/api/whatsapp` e subscreva o campo `messages`. [Configuração do webhook na Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint/)
5. Envie uma mensagem a partir do contacto de teste autorizado. Confirme uma pergunta sobre o catálogo e um pedido de test drive. Em **Gestão comercial → Clientes e leads**, confirme que aparece um único pedido com origem WhatsApp, abra a conversa e verifique que a equipa pode responder. Teste **Retomar assistente** depois do atendimento.

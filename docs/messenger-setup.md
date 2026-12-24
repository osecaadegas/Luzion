# Marta on Facebook Messenger

Status: implemented locally; not enabled, deployed, subscribed or granted Page access yet.

## Confirmed Meta assets

- Facebook Page: Luzion (`824775910714083`).
- Business portfolio: Luzion Import lda (`797616952672442`).
- Existing developer app: MartaChatBot (`3042462652813013`).
- The developer dashboard currently shows the app as unpublished / in development.
- The “Engage with customers on Messenger from Meta” use case is available to add.

## Activation sequence

1. Apply `supabase/migrations/20261223170000_luzion_messenger.sql` after the existing CRM migrations. It adds Page-scoped Messenger identities, private message storage, reservation/deduplication RPCs and staff takeover controls. No WhatsApp phone number is fabricated for a Messenger identity.
2. Publish the code. Keep `MESSENGER_ENABLED=false` during configuration.
3. In the existing Meta app, add the Messenger use case and connect only the Luzion Page. Grant the Page permissions requested for receiving/replying to Messenger messages (`pages_messaging`) and configuring Page webhooks (`pages_manage_metadata`). Complete any required Meta review before allowing ordinary customers to use the app.
4. Store the Page access token as a sensitive server-only Vercel environment variable. Never paste it into chat, commit it or put it in a frontend variable. The existing app secret may be reused through the server fallback if the Page token belongs to this same app.
5. Set the server environment:
   - `MESSENGER_PAGE_ID=824775910714083`
   - `MESSENGER_APP_ID=3042462652813013`
   - `MESSENGER_PAGE_ACCESS_TOKEN` (secret)
   - `MESSENGER_VERIFY_TOKEN` (new private random value)
   - `MESSENGER_APP_SECRET` (optional only when the existing WhatsApp secret is from this same app)
   - `MESSENGER_GRAPH_VERSION=v27.0`
6. Configure callback `https://www.luzion.pt/api/messenger`, verify the challenge, and subscribe the Page to `messages`, `messaging_postbacks` and `message_echoes`. Do not change the existing WhatsApp callback.
7. Test with an app administrator/developer/tester. Only after the Page subscription, permissions and required app publication/review are confirmed, set `MESSENGER_ENABLED=true` and deploy that configuration.
8. Confirm real inbound/outbound delivery, first-reply AI identification, language switching, transcript visibility and human takeover before declaring customer access live.

## Behavior

- Text replies reuse the existing Marta assistant, catalogue, commercial rules and language detection. Messenger never uses the webhook's IP geolocation as the customer's location.
- The first reply identifies Marta as an AI virtual assistant in the conversation language.
- New messages and qualification appear in the existing CRM. Staff with read access can view conversations; only administrators or the assigned commercial can assume, resume and reply.
- Human replies observed in Page message echoes pause Marta. Replies authored by this app are ignored as echoes to prevent loops. Customers can request a human too.
- A message is reserved before sending. Duplicate webhooks, superseded questions and paused conversations do not trigger duplicate sends. Uncertain delivery stays reserved/failed and is not automatically resent.
- Automatic processing ignores customer events older than ten minutes. All replies, including staff replies, require an open 24-hour customer messaging window.
- Initial support is text plus public product links. Image/video-only messages are recorded as attachments and passed to the team; media is viewed in Meta Business Suite. This integration does not download customer attachments or claim to interpret them.
- No advertising consent, credit approval, purchase, reservation or cross-channel contact is inferred from a Messenger message.

## Verification

`tests/messenger.test.mjs` verifies signature rejection, Page scoping, self-echo filtering, replay handling, safe transport and a real isolated PostgreSQL migration. The PostgreSQL tests cover exact-once reservations, superseded messages, ownership, pause/resume, reply windows, private data/RPC permissions and the absence of fake phone numbers.

Official references: [Meta Messenger collection](https://www.postman.com/meta/messenger-platform-api/documentation/iyp204x/messenger-platform-api), [Meta app development lifecycle](https://developers.facebook.com/docs/apps/managing-development-cycle).

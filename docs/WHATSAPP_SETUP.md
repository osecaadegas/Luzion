# Luzion WhatsApp assistant

The website stays on GitHub Pages. `supabase/functions/luzion-whatsapp` is the
private webhook that receives WhatsApp messages, asks Gemini for short answers,
and records lead status in Supabase. It never places API keys in the website.

## Accounts and credentials

1. Connect the Supabase account that owns project `qguujdzlzvdrfhgvvcjv`.
   Apply `supabase/migrations/20261202135153_luzion_whatsapp_leads.sql` to that
   project and deploy the `luzion-whatsapp` Edge Function with JWT verification
   disabled. The function verifies Meta's HMAC signature itself.
2. In [Google AI Studio](https://aistudio.google.com/apikey), create a Gemini
   API key and enable billing if Google requires it for the intended traffic.
   Store the key as `GEMINI_API_KEY` in Supabase Edge Function Secrets. Do not
   put it in this repository or a customer-facing form.
3. In Meta for Developers, connect the business number `+351 936 626 909` to
   the official WhatsApp Business Platform Cloud API. If it is currently used
   in the WhatsApp Business app, choose Meta's supported coexistence onboarding
   if that account is eligible, so the owner can continue answering in the app.
   Otherwise, arrange a supported human inbox before enabling the bot.
4. In Supabase Edge Function Secrets, set `META_APP_SECRET`,
   `META_VERIFY_TOKEN`, `META_ACCESS_TOKEN` (a production system-user token),
   `META_PHONE_NUMBER_ID`, and `GEMINI_API_KEY`. The example names are in
   `supabase/functions/.env.example`. The token needs WhatsApp messaging access.
5. In the Meta app webhook settings, use
   `https://qguujdzlzvdrfhgvvcjv.supabase.co/functions/v1/luzion-whatsapp`
   as the callback URL and the same `META_VERIFY_TOKEN`. Subscribe to the
   `messages` field for the business account. Meta's GET challenge should
   succeed before any messages are sent.

## Behavior

- Replies use only the approved facts in `public.luzion_whatsapp_settings`.
  Review and edit that row in Supabase before enabling the assistant. The new
  three-wheel model has no published price in those facts.
- An information-only question receives a short answer. A formal quote request,
  test-drive request, explicit request for a human, or imminent purchase with a
  stated timing moves the lead to `human` and pauses the bot. The customer is
  told that a person will answer in the same WhatsApp conversation.
- The owner must use the connected WhatsApp Business app or a supported API
  inbox to see and reply to those conversations. To resume automation after
  human handling, clear `handoff_at` and set `status` to `information` for that
  lead in the Supabase Table Editor.
- The webhook accepts only signed Meta events for the configured phone number.
  It stores conversation text and lead details in RLS-protected tables. It
  does not send proactive messages outside the customer-service window.

## Verification before launch

Run `node --test supabase/functions/luzion-whatsapp/logic.test.mjs`. Then send
messages from a separate test WhatsApp account: an ordinary price question, a
test-drive request, and a request for a person. Confirm exactly one answer per
message, correct lead status in Supabase, and that human replies can take over
the same conversation. Only then add the new WhatsApp number to the public site.

import 'jsr:@supabase/functions-js@2.120.0/edge-runtime.d.ts';
import { verifyMetaSignature } from './logic.mjs';

const MAX_WEBHOOK_BYTES = 1_000_000;

export default {
  async fetch(request: Request) {
    if (request.method === 'GET') {
      const params = new URL(request.url).searchParams;
      const token = Deno.env.get('META_VERIFY_TOKEN');
      if (token && params.get('hub.mode') === 'subscribe' && params.get('hub.verify_token') === token) {
        return new Response(params.get('hub.challenge') || '', { status: 200 });
      }
      return new Response('Acesso recusado.', { status: 403 });
    }
    if (request.method !== 'POST') return new Response('Método indisponível.', { status: 405 });
    const destination = Deno.env.get('LUZION_WHATSAPP_WEBHOOK_URL');
    const secret = Deno.env.get('META_APP_SECRET');
    if (!destination || !secret) return new Response('WhatsApp indisponível.', { status: 503 });
    const target = new URL(destination);
    if (target.protocol !== 'https:' || target.pathname !== '/api/whatsapp' || target.username || target.password
      || target.search || target.hash) return new Response('WhatsApp indisponível.', { status: 503 });

    if (Number(request.headers.get('content-length')) > MAX_WEBHOOK_BYTES) {
      return new Response('Pedido demasiado grande.', { status: 413 });
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = request.body?.getReader();
    if (!reader) return new Response('Formato inválido.', { status: 400 });
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_WEBHOOK_BYTES) {
        await reader.cancel();
        return new Response('Pedido demasiado grande.', { status: 413 });
      }
      chunks.push(chunk.value);
    }
    const raw = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      raw.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const signature = request.headers.get('x-hub-signature-256');
    if (!signature || !(await verifyMetaSignature(raw, signature, secret))) {
      return new Response('Acesso recusado.', { status: 403 });
    }
    try {
      // Preserve the original body so Vercel can independently verify Meta's signature.
      const response = await fetch(target, { method: 'POST', body: raw,
        headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signature },
        redirect: 'error', signal: AbortSignal.timeout(29000)
      });
      return new Response(response.body, { status: response.status, headers: { 'Cache-Control': 'no-store' } });
    } catch {
      return new Response('Não foi possível processar a mensagem.', { status: 502 });
    }
  }
};

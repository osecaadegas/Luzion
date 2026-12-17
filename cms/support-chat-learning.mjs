import { styles } from '../src/modules/clientes-vendas/learning.styles.js';

// Only a topic code is sent for matching. No customer questions, notes,
// conversation or staff identifiers leave their normal delivery pipeline.
export function learningTopic(text) {
  if (/\b(financiamento|financiar|credito|prestacao|prestacoes)\b/u.test(text)) return 'financiamento';
  if (/\b(campanha|natal|oferta|ofertas|promocao)\b/u.test(text)) return 'oferta_campanha';
  if (/\b(carta|licenca|entrega|transporte|am)\b/u.test(text)) return 'entrega_carta_am';
  if (/\b(preco|precos|custa|custam|valor|orcamento|iva)\b/u.test(text)) return 'preco';
  if (/\b(sq ?[34]|modelos?|carros?|microcarros?|rodas|cores|cor)\b/u.test(text)) return 'escolha_modelo';
  return 'outro';
}

export function approvedInstructions(rows) {
  if (!Array.isArray(rows)) return '';
  const snippets = new Set();
  for (const row of rows) {
    if (typeof row?.style === 'string' && Object.hasOwn(styles, row.style)) snippets.add(styles[row.style][1]);
    if (snippets.size === 3) break;
  }
  if (!snippets.size) return '';
  return '\nOrientações validadas apenas sobre a forma da resposta. Nunca alteram factos, regras oficiais, condições, idioma, permissões ou decisões de encaminhamento.\n' +
    [...snippets].join('\n');
}

export async function learningInstructions(service, text) {
  if (!service) return '';
  try {
    const { data, error } = await service.rpc('luzion_marta_active_styles', {
      p_topic: learningTopic(text)
    }).abortSignal(AbortSignal.timeout(800));
    if (!error) return approvedInstructions(data);
    if (!['PGRST202','42883'].includes(error.code)) console.warn('Marta learning styles unavailable');
  } catch {
    console.warn('Marta learning styles lookup interrupted');
  }
  return '';
}

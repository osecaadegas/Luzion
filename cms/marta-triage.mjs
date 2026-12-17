import { normaliseQuestion } from './support-chat-policy.mjs';
import { statedLicence, statedPayment, statedLocality, explicitHumanRequest, wantsTestDrive } from './support-chat-commercial.mjs';

export function documentState(text, prior = '') {
  const papers = /recibos?|vencimento|comprovativos?|documentos?|pensao|vinculo laboral|faturas? de renda/;
  if (!papers.test(text) && !(papers.test(prior) && /^(?:nao tenho|nao consigo|impossivel|nao posso obter)/.test(text))) return '';
  if (/nao (?:tenho|consigo|posso obter|me dao)|sem (?:recibos|comprovativos)|impossivel/.test(text)) return 'blocked';
  if (/renda|faturas?/.test(text)) return 'invalid';
  if (/tenho (?:os )?(?:3|tres) (?:ultimos )?recibos de vencimento/.test(text) && /vinculo laboral/.test(text)) return 'ready';
  return /financi|credito|recibos? de vencimento|comprovativo de pensao/.test(text+' '+prior) ? 'explain' : '';
}

export function profileOf(text) {
  if (/\b(?:filh[oa]s?|meu neto|minha neta)\b/.test(text)) return 'família';
  if (/\b(?:empresa|quinta|obras?|carga|manutencao)\b/.test(text)) return 'uso profissional';
  if (/\b(?:trabalho|emprego|gasolina|combustivel|diariamente|todos os dias|poupar)\b/.test(text)) return 'deslocações diárias';
  return '';
}

// Only customer statements supply evidence. The summary never enters the model prompt.
export function classify(messages, requested = false) {
  let profile, zone, licence, payment, need, model, step, prior = '';
  for (const raw of messages) {
    const t = normaliseQuestion(raw.trim());
    profile = profileOf(t) || profile;
    zone = statedLocality(raw) || zone;
    licence = ({none:'sem carta',am:'carta AM',other:'outra carta',held:'tem carta'})[statedLicence(t)] || licence;
    if (/\btenho (?:a )?carta b\b/.test(t)) licence='carta B';
    payment = ({cash:'pronto pagamento',finance:'financiamento'})[statedPayment(t)] || payment;
    if (/chuva|frio/.test(t)) need='proteção do tempo';
    else if (/poupar|gasolina|combustivel/.test(t)) need='reduzir custos';
    else if (/independencia|dependo|boleia/.test(t)) need='independência';
    if (/\bsq ?[34]\b/.test(t)) model=t.match(/\bsq ?[34]\b/)[0].replace(' ','').toUpperCase();
    const docs = documentState(t,prior);
    if (/so curiosidade|so por curiosidade|nao quero (?:avancar|comprar|reservar)|desisti|nao tenho interesse/.test(t)) step='sem avanço';
    else if (docs==='blocked' && statedPayment(t)!=='cash') step='sem viabilidade de crédito por falta de comprovativos';
    else if (explicitHumanRequest(t) || /liguem-me|contactem-me/.test(t)) step='contacto comercial solicitado';
    else if (wantsTestDrive(t) || /(?:quero|pretendo|gostava de) (?:marcar |agendar )?(?:uma )?visita/.test(t)) step='combinar visita';
    else if (/\b(?:quero|pretendo|vamos|vou|gostava de) (?:avancar com (?:a )?reserva|reservar|comprar)\b/.test(t)) step='avançar com a reserva ou compra';
    else if (docs==='ready') step='validar comprovativos declarados';
    else if (/\b(?:quero|pretendo|gostava de) (?:pedir |uma )?simulacao\b/.test(t)) step='preparar simulação';
    else if (/\b(?:quero|pretendo|preciso de) (?:uma )?(?:proposta|orcamento|encomendar)\b/.test(t)) step='preparar proposta';
    else if (statedPayment(t)==='cash') step='confirmar configuração para pronto pagamento';
    else if (!step && (profile || model || /valor|preco|autonomia|entrega|carta|carro|prestac|credito|financia|campanha|visita|recibos/.test(t))) step='esclarecer condições e utilização';
    prior=t;
  }
  const cold = step?.startsWith('sem ');
  if (requested && !cold) step='contacto comercial solicitado';
  const rating = !step || cold ? 'FRIA' : /^(?:esclarecer|confirmar configuração)/.test(step) ? 'MORNA' : 'QUENTE';
  const detail = [profile,need,model,zone,licence,payment].filter(Boolean).join(', ') || 'por apurar';
  return { rating, summary: 'Classificação: '+rating+'\nPerfil e dor: '+detail+'\nPróximo passo: '+(step || 'aguardar interesse') };
}

export async function saveSummary(service,id,lead) {
  if (!service || !id) return;
  try {
    const { error } = await service.from('cms_enquiries').update({qualification_summary:lead.summary}).eq('id',id);
    if (error) throw error;
  } catch (error) { console.warn('Marta CRM summary unavailable',error.code || 'storage'); }
}

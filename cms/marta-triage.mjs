import { normaliseQuestion } from './support-chat-policy.mjs';
import {chargingFit,sessionTelemetry} from './marta-session-policy.mjs';
import { recordProfile, profileFields, profileLocality, profilePayment } from './marta-profile.mjs';
import { statedPayment, explicitHumanRequest, wantsTestDrive } from './support-chat-commercial.mjs';

export function documentState(text, prior='') {
  text=normaliseQuestion(text);prior=normaliseQuestion(prior);
  const papers=/recibos?|vencimento|comprovativos?|documentos?|pensao|vinculo laboral|contrato de trabalho|faturas? de renda/;
  const short=/^(?:sim[, ]*)?(?:nao tenho|nao consigo|impossivel|nao posso obter|tenho|consigo(?: reunir)?|ja tenho|sim)(?:[.!]|$)/.test(text);
  if(!papers.test(text) && !(papers.test(prior)&&short))return '';
  if (/^(?:e )?se (?:eu )?|\bcaso (?:eu )?(?:tenha|nao tenha|consiga)\b/.test(text))return 'explain';
  // Availability is a customer declaration, never an approval or validation.
  const clauses=text.split(/[.!?;,]|\bmas\b/);
  const affirmative=clauses.some(c=>/\b(?:tenho|ja tenho|consigo reunir)\b/.test(c) && !/\bnao\b/.test(c) && /recibos?(?: de vencimento)?|(?:comprovativo de )?pensao/.test(c) && !/recibos verdes|recibos de renda/.test(c));
  const blocked=/\bnao (?:tenho|consigo(?: reunir| obter)?|posso obter|me dao)\s+(?:(?:os?|as?|esses?|estes?|todos?|tres|3|ultimos?)\s+)*(?:recibos?|comprovativos?|documentos?|pensao|vinculo|contrato)\b|\bsem (?:recibos|comprovativos|documentos)\b/.test(text) || (papers.test(prior)&&/^(?:nao tenho|nao consigo|impossivel|nao posso obter)[.!]?$/.test(text));
  if(blocked && !affirmative)return 'blocked';
  if(blocked && affirmative && /nao (?:tenho|consigo).{0,30}(?:vinculo|contrato|todos|documentos)/.test(text))return 'explain';
  if(/renda|faturas?|recibos verdes/.test(text) && !/recibos de vencimento|pensao/.test(text))return 'invalid';
  if(!text.includes('?') && !/\b(?:se eu|talvez)\b/.test(text) && (affirmative || (papers.test(prior) && /consegue|reunir|\btem\b|disponiveis/.test(prior) && /^(?:sim[, ]*)?(?:tenho|ja tenho|consigo(?: reunir)?|sim)[.!]?$/.test(text))))return 'ready';
  return /financi|credito|recibos?|pensao|document|comprovativ|vinculo|contrato/.test(text+' '+prior)?'explain':'';
}

export function profileOf(text) {
  if (/\b(?:filh[oa]s?|meu neto|minha neta)\b/.test(text)) return 'família';
  if (/\b(?:empresa|quinta|obras?|carga|manutencao)\b/.test(text)) return 'uso profissional';
  if (/\b(?:trabalho|emprego|gasolina|combustivel|diariamente|todos os dias|poupar)\b/.test(text)) return 'deslocações diárias';
  return '';
}

export function webMemory(messages, saved = {}) {
  const memory = { ...saved };
  let prompt = '';
  for (const entry of messages) {
    const raw = typeof entry === 'string' ? entry : entry?.text;
    if (typeof raw !== 'string') continue;
    if (typeof entry !== 'string' && entry.role && entry.role !== 'user') { prompt = normaliseQuestion(raw); continue; }
    const t = normaliseQuestion(raw.trim());
    const name = raw.match(/(?:[Oo] meu nome [ée]|[Mm]eu nome [ée]|[Cc]hamo-me|[Ss]ou(?!\s+de\b)(?:\s+[oa])?)\s+([A-ZÁÀÃÂÉÊÍÓÔÕÚÇ][\p{L}'-]+(?:\s+[A-ZÁÀÃÂÉÊÍÓÔÕÚÇ][\p{L}'-]+){0,3})/u)
      || (/(?:nome|chama|com quem)/.test(prompt) && /\b(?:nome|chama|name)\b/.test(prompt) ? raw.match(/^\s*([A-ZÁÀÃÂÉÊÍÓÔÕÚÇ][\p{L}'-]+\s+[A-ZÁÀÃÂÉÊÍÓÔÕÚÇ][\p{L}'-]+)\s*[.!]?$/u) : null);
    if (name && !/^de\s+/i.test(name[1])) memory.name = name[1].trim();
    const zone=profileLocality(raw,prompt);
    if(zone)memory.zone=zone;
    const payment=profilePayment(t,prompt);
    if(payment)memory.payment={cash:'Pronto pagamento',finance:'Financiamento',unsure:'Indeciso'}[payment];
    if (!/nao (?:tenho|tem)/.test(t) && /\b(?:ja )?tenho (?:a )?(?:carta )?am\b/.test(t)) memory.licence='Carta AM';
    const contact = raw.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?:\+351\s*)?9\d{2}[\s.-]?\d{3}[\s.-]?\d{3}/);
    if (contact) memory.contact = contact[0];
    if (/nao (?:autorizo|consinto|aceito)|retiro.*consentimento/.test(t)) memory.consent=false;
    else if (!/\?|nao sei|talvez|se eu/.test(t) && /\b(?:consinto|autorizo)\b|\baceito (?:o contacto|que .*contact)/.test(t)) memory.consent = true;
    const custom = raw.match(/\b(verde[ -]?á?gua|vermelho vivo|turquesa)\b/i);
    if (custom) memory.customColor = custom[1].replace(/-/g, ' ');
    const standard = raw.match(/\b(rosa morandi(?: cristal)?|orqu[ií]dea glaciar|orqu[ií]dea n[eé]voa cristalina)\b/i);
    if (standard) memory.color = standard[1];
  }
  return memory;
}

// Only customer statements supply evidence. The summary never enters the model prompt.
export function classify(messages, requested = false, saved = {}) {
  const profile={...saved};
  let step=profile.step, prior='', prompt='';
  for(const entry of messages) {
    const raw=typeof entry==='string'?entry:entry?.text;
    if(typeof raw!=='string'||!raw.trim()) continue;
    const t=normaliseQuestion(raw.trim());
    if(typeof entry!=='string' && entry.role!=='user'){
      prompt=t.split('?').slice(-2).join('?').split(/[.!\n]/).at(-1) || t;
      continue;
    }
    const previousTiming=profile.timing;
    recordProfile(profile,raw,prompt);
    const docs = documentState(t,prompt || prior);
    prompt='';
    if (/so curiosidade|so por curiosidade|apenas por curiosidade|estou so a (?:ver|sondar)|nao quero (?:avancar|comprar|reservar)|desisti|nao tenho interesse/.test(t)) step='sem avanço';
    else if (docs==='blocked' && statedPayment(t)!=='cash') step='sem viabilidade de crédito por falta de comprovativos';
    else if (explicitHumanRequest(t) || /liguem-me|contactem-me/.test(t)) step='contacto comercial solicitado';
    else if (wantsTestDrive(t) || /(?:quero|pretendo|gostava de) (?:marcar |agendar )?(?:uma )?visita/.test(t)) step='combinar visita';
    else if (/\b(?:quero|pretendo|vamos|vou|gostava de) (?:avancar com (?:a )?reserva|reservar|comprar)\b/.test(t)) step='avançar com a reserva ou compra';
    else if (/\b(?:quero|pretendo|vamos|vou|gostava de) avancar\b/.test(t) && !/\bnao\b/.test(t)) step='avançar com a reserva ou compra';
    else if (/\b(?:quero|pretendo|preciso de|gostava de) (?:pedir |fazer )?(?:um |uma |o |a )?(?:financiamento|credito|simulacao)\b/.test(t) && !/\bnao\b/.test(t)) step='preparar simulação';
    else if (profile.timing && (profile.timing!==previousTiming || /\b(?:quero|pretendo|preciso|comprar|reservar|marcar|agendar)\b/.test(t)) && !/\bnao\b/.test(t)) step='confirmar disponibilidade para o prazo pretendido';
    else if (docs==='ready') step='validar comprovativos declarados';
    else if (/\b(?:quero|pretendo|gostava de) (?:pedir |uma )?simulacao\b/.test(t)) step='preparar simulação';
    else if (/\b(?:quero|pretendo|preciso de) (?:uma )?(?:proposta|orcamento|encomendar)\b/.test(t)) step='preparar proposta';
    else if (statedPayment(t)==='cash') step='confirmar configuração para pronto pagamento';
    else if ((!step || step.startsWith('sem ') || step==='esclarecer condições e utilização') && (profileOf(t) || /valor|preco|autonomia|entrega|carta|carro|prestac|credito|financia|campanha|visita|recibos|oferta/.test(t))) step='esclarecer condições e utilização';
    prior=t;
  }
  const cold = step?.startsWith('sem ');
  if (requested && !cold) step='contacto comercial solicitado';
  const rating = !step || cold ? 'FRIA' : /^(?:esclarecer|confirmar configuração)/.test(step) ? 'MORNA' : 'QUENTE';
  profile.step=step;
  profile.rating=rating;
  const turns=messages.filter(entry=>typeof entry==='string'||entry?.role==='user').map(entry=>({role:'user',parts:[{text:typeof entry==='string'?entry:entry.text||''}]}));
  profile.chargingFit=turns.map(turn=>chargingFit(turn.parts[0].text)).filter(Boolean).at(-1)||profile.chargingFit;
  const metadata=sessionTelemetry(turns,{product:profile.model?.toLowerCase(),chargingFit:profile.chargingFit,step},'pt');
  profile.leadTier=metadata.lead_tier;
  const fields=profileFields(profile,rating,step);
  if(step==='esclarecer condições e utilização'){
    fields['Próximo passo']=profile.licence==='none'?'Explicar como obter a carta AM':
      profile.payment==='finance'?'Propor uma simulação de financiamento':
      profile.model?'Mostrar fotografias do '+profile.model:'Comparar opções para a utilização indicada';
  }
  profile.nextStep=fields['Próximo passo'];
  return {rating,profile,fields,summary:Object.entries(fields).map(([label,value])=>label+': '+value).join('\n')};
}

export async function loadProfile(service,id){
  if(!service || !id)return {};
  try {
    const {data,error}=await service.from('cms_enquiries').select('marta_profile').eq('id',id).maybeSingle();
    if(error)throw error;
    return data?.marta_profile || {};
  }catch(error){
    if(!['42703','PGRST204'].includes(error.code))console.warn('Marta CRM profile unavailable',error.code || 'storage');
    return {};
  }
}

export async function saveSummary(service,id,lead) {
  if (!service || !id) return false;
  for(let attempt=0;attempt<2;attempt++)try {
    const p=lead.profile;
    const fields={qualification_summary:lead.summary};
    if(p.zone)fields.location_zone=p.zone;
    if(p.speakerAge)fields.age_info=p.speakerAge;
    if(p.licence)fields.license_status=p.licence;
    if(['cash','finance'].includes(p.payment))fields.payment_preference=p.payment;
    if(p.payment==='unsure')fields.payment_preference=null;
    const update=values=>service.from('cms_enquiries').update(values).eq('id',id);
    let {error}=await update({...fields,marta_profile:p});
    if(['42703','PGRST204'].includes(error?.code))({error}=await update(fields));
    if (error) throw error;
    return true;
  } catch (error) {
    if(attempt===1)console.warn('Marta CRM summary unavailable',error.code || 'storage');
  }
  return false;
}

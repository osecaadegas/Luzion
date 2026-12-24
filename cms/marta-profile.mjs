import { normaliseQuestion } from './support-chat-policy.mjs';
import { statedLicence, statedLocality, statedPayment } from './support-chat-commercial.mjs';

const unknown='N/D';
const licenceLabels={am:'Tem (carta AM)',other:'Tem (carta B/B1)',none:'Precisa de tirar',held:'Tem carta, categoria por confirmar'};
const paymentLabels={cash:'Pronto pagamento',finance:'Financiamento',unsure:'Indeciso'};
const band=age=>age ? (age<18?'Menor':'Adulto')+' ('+age+' anos)' : '';
const ageOf=value=>Number(value)>0 && Number(value)<=125 ? Number(value) : undefined;

export function profileLocality(raw,prior='') {
  const clean=raw.trim().replace(/[.!]$/,'');
  const question=normaliseQuestion(prior);
  const geographic=/zona|localidade|onde (?:mora|vive|reside)|regiao|concelho|de onde/.test(question);
  const explicit=clean.replace(/\b(?:somos de|moramos em|vivemos em|resido em|preciso (?:do carro|da entrega) em|entrega em|na zona de|no concelho de)\s+/iu,'Moro em ');
  const value=statedLocality(explicit);
  const candidate=value || clean.replace(/^(?:de|em)\s+/iu,'');
  if(!value && !geographic && candidate===clean)return undefined;
  const norm=normaliseQuestion(candidate);
  if(/^[\p{L}][\p{L} .'-]{1,60}$/u.test(candidate) &&
      !/^(?:sim|nao|ok|obrigad[oa]|tenho|quero|preciso|prefiro|financiamento|credito|simulacao|duvidas?|casa|trabalho|espera|contacto|pronto|ainda|documentos?|recibos?|pensao|contrato)\b/.test(norm) &&
      !/\b(?:e|ou)\b/.test(norm))return candidate;
}

export function profilePayment(text,prior='') {
  const t=normaliseQuestion(text),context=t+' '+normaliseQuestion(prior);
  if(/indecis[oa]|ainda nao (?:sei|decidi)/.test(t) && /financ|pagamento|pronto|prestac/.test(context))return 'unsure';
  if(t.includes('?'))return undefined;
  const cash=/\b(?:pagar|pago|prefiro|quero) (?:a )?pronto\b|^a pronto$/.test(t) && !/\bnao (?:pago|quero|prefiro|pretendo) (?:pagar )?(?:a )?pronto/.test(t);
  if(cash)return 'cash';
  if(/\bnao (?:quero|preciso|pretendo|prefiro)|\bsem (?:credito|financiamento)/.test(t))return undefined;
  const finance=/\b(?:quero|prefiro|preciso de|pretendo|gostava de) (?:pedir |fazer |avancar com )?(?:um |uma |o |a )?(?:pagar em prestacoes|credito|financiar|financiamento|simulacao)\b/.test(t);
  if(finance || (/\b(?:tenho|consigo reunir)\b/.test(t) && /recibos|comprovativos|pensao/.test(t) && /financ|credito|simulacao/.test(context)))return 'finance';
  return statedPayment(t);
}

export function recordProfile(p,raw,prior='') {
  const t=normaliseQuestion(raw.trim());
  p.zone=profileLocality(raw,prior) || p.zone;
  const pay=profilePayment(t,prior);
  if(pay)p.payment=pay;
  const timing=t.match(/\b(?:hoje|amanha|esta semana|na proxima semana|este mes|nos proximos (?:[1-9]|[12]\d|30) dias)\b/);
  if(timing && (/\b(?:quero|pretendo|preciso|avancar|comprar|reservar|marcar|agendar|receber)\b/.test(t) || (/prazo|quando|em que altura/.test(prior) && timing[0]===t.replace(/[.!]$/,''))) && !/\bnao\b/.test(t))p.timing=timing[0];
  if(/\b(?:quero|pretendo|vou|vamos) (?:avancar com (?:a )?reserva|reservar)\b/.test(t) && !/nao quero/.test(t))p.reserve=true;
  if(/nao quero reservar|desisti da reserva/.test(t))p.reserve=false;
  const child=t.match(/\b(?:meu filho|minha filha|sou (?:o |a )?(?:pai|mae)|para (?:o |a )?filh[oa])\b/);
  const own=/\b(?:para mim|sou eu (?:que|quem)|eu (?:vou conduzir|serei o condutor))\b/.test(t);
  const helpingRelative=/\b(?:minha mae|meu pai|minha esposa|meu marido|meus pais|meu avo|minha avo|minha irma|meu irmao)\b/.test(t);
  const role=own?'Próprio':child?(/\bsou (?:a )?mae\b/.test(t)?'Mãe':/\bsou (?:o )?pai\b/.test(t)?'Pai':p.family?p.role:'Pai/Mãe'):
    helpingRelative?'Familiar':/minha empresa|nossa empresa|somos uma empresa|para a empresa|represento (?:uma|a) empresa/.test(t)?'Empresa':null;
  if(role && role!==p.role && !(p.family && ['Pai','Mãe','Pai/Mãe'].includes(role))){
    if(role!=='Próprio' && p.role==='Próprio')p.speakerLicence=p.licence;
    p.driverAge=undefined;
    p.licence=role==='Próprio'?p.speakerLicence:undefined;
  }
  if(role)p.role=role;
  if(role)p.family=['Pai','Mãe','Pai/Mãe'].includes(role);
  const ownAge=t.match(/\b(?:tenho|fiz|completei)\s+(\d{1,3}) anos\b/);
  const driverAge=t.match(/\b(?:filh[oa]|mae|pai|esposa|marido|ele|ela|condutor|condutora)(?: (?:que|ja|agora))* (?:de |com |tem |fez )?(\d{1,3}) anos\b/) ||
    (p.family && t.match(/\btem (\d{1,3}) anos\b/));
  const shortAge=/idade|quantos anos/.test(prior) && t.match(/^(\d{1,3})(?: anos)?[.!]?$/);
  if(ownAge)p.speakerAge=ageOf(ownAge[1]) || p.speakerAge;
  if(driverAge)p.driverAge=ageOf(driverAge[1]) || p.driverAge;
  if(shortAge){
    const who=p.family && /filh[oa]|condutor|quem vai conduzir/.test(prior)?'driverAge':'speakerAge';
    p[who]=ageOf(shortAge[1]) || p[who];
  }

  const self=statedLicence(t) || (/\bpreciso (?:de )?tirar (?:a )?(?:carta|licenca)/.test(t)?'none':null);
  if(self)p.speakerLicence=self;
  if(!p.role && (p.speakerAge||self) && !driverAge)p.role='Próprio';
  if(p.role==='Próprio'){
    p.driverAge=p.speakerAge;
    p.licence=p.speakerLicence;
  }
  if(p.role!=='Próprio' && (p.family || driverAge || /condutor|ele |ela /.test(t))){
    const aboutDriver=t.match(/\b(?:nao tem|precisa (?:de )?tirar|tem|tirou) (?:a |uma )?(?:carta|licenca|categoria)(?: (?:am|b1?))?\b/);
    if(aboutDriver)p.licence=statedLicence(aboutDriver[0].replace('precisa de tirar','nao tenho').replace('precisa tirar','nao tenho').replace(/\b(?:tem|tirou)\b/,'tenho')) || p.licence;
  }
  if(/carta|licenca/.test(prior) && !/oferta|campanha/.test(prior) && (!p.family || /filh[oa]|condutor|ele |ela /.test(prior))){
    if(/^(?:nao|ainda nao|nao tem|nao tenho)[.!]?$/.test(t))p.licence='none';
    if(/^(?:sim|ja tem|ja tenho)[.!]?$/.test(t))p.licence=/\bam\b/.test(prior)&&!/\bb\b/.test(prior)?'am':'held';
  }
  if(!p.role && p.licence && !driverAge)p.role='Próprio';
  if(p.role==='Próprio' && p.licence)p.speakerLicence=p.licence;
  if(p.licence!=='none' && p.need?.startsWith('Falta de carta'))delete p.need;
  if(/chuva|frio/.test(t))p.need='Chuva ou frio — proteção numa cabine fechada';
  else if(/gasolina|combustivel|poupar|orcamento apertado/.test(t))p.need='Reduzir custos — comparar poupança com carregamento em casa';
  else if(/carga|transportar mercadoria/.test(t))p.need='Transporte de carga — comparar configurações Pickup';
  else if(/boleia|independencia|dependo/.test(t))p.need='Independência — avaliar microcarro com carta AM';
  else if(/trabalho|diariamente|todos os dias/.test(t))p.need='Deslocações diárias — carregamento em tomada doméstica';
  else if(!p.need && p.licence==='none')p.need='Falta de carta — explicar como obter a AM';
  const models=[...new Set(t.match(/\bsq ?[34]\b/g)?.map(m=>m.replace(' ','').toUpperCase()))];
  if(models.length)p.model=models.join(' / ')+(/pick[ -]?up/.test(t)?' Pickup':'');
}

export function profileFields(p,rating,step){
  const adult=band(p.speakerAge) || (p.family?'Adulto':unknown);
  const licence=licenceLabels[p.licence] || unknown;
  const driver=p.role==='Próprio'?['Próprio',band(p.speakerAge)]:[p.family?'Filho/a':null,band(p.driverAge)||unknown];
  return {
    'Temperatura':rating,
    'Interlocutor':[adult,p.role||(adult===unknown?'':unknown),p.role!=='Próprio' && licenceLabels[p.speakerLicence]].filter(Boolean).join(' · '),
    'Condutor / Utilizador final':driver.filter(Boolean).join(' · '),
    'Região':p.zone || unknown,
    ...(p.timing?{'Prazo pretendido':p.timing}:{}),
    'Carta AM':licence,
    'Pagamento':[paymentLabels[p.payment],p.reserve && 'Interesse em reserva'].filter(Boolean).join(' · ') || unknown,
    'Dor e solução do catálogo':[p.need,p.model].filter(Boolean).join(' · ') || unknown,
    'Próximo passo':step || 'Aguardar indicação de interesse'
  };
}

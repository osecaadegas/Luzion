import {normaliseQuestion,conversationLanguage} from './support-chat-policy.mjs';
import {actualFault} from './marta-customer-care.mjs';

const openings={
 pt:'Olá! Sou a Marta, assistente virtual com IA da Luzion, em Braga.',
 en:'Hello! I’m Marta, Luzion’s AI virtual assistant in Braga.',
 es:'¡Hola! Soy Marta, asistente virtual con IA de Luzion, en Braga.',
 fr:'Bonjour ! Je suis Marta, assistante virtuelle avec IA de Luzion, à Braga.',
 de:'Hallo! Ich bin Marta, die virtuelle KI-Assistentin von Luzion in Braga.',
 it:'Buongiorno! Sono Marta, assistente virtuale con IA di Luzion, a Braga.'
};
const greeting=/^\s*(?:(?:Olá|Hello|Hi|¡?Hola|Bonjour|Hallo|Buongiorno)(?:,\s*[\p{L} '-]{1,60})?[!,.]?\s*)?(?:Sou|Aqui é|Chamo-me|O meu nome é|I[’']m|I am|Soy|Je suis|Ich bin|Sono) (?:a )?Marta\b[^.!?\n]*(?:[.!?]\s*|\n|$)/iu;
const languageFallback={pt:'Não consigo confirmar essa informação com segurança. A equipa pode esclarecer os detalhes.',en:'I cannot confirm that information reliably. Our team can clarify the details.',es:'No puedo confirmar esa información con seguridad. El equipo puede aclarar los detalles.',fr:'Je ne peux pas confirmer cette information avec certitude. Notre équipe peut préciser les détails.',de:'Ich kann diese Information nicht zuverlässig bestätigen. Unser Team kann die Einzelheiten klären.',it:'Non posso confermare questa informazione con certezza. Il nostro team può chiarire i dettagli.'};
export const supportClarification=language=>({pt:'Está a pedir informações antes da compra ou já tem um veículo Luzion com uma avaria?',en:'Are you asking before buying, or do you already own a Luzion vehicle with a fault?',es:'¿Está consultando antes de comprar o ya tiene un vehículo Luzion con una avería?',fr:'Vous renseignez-vous avant un achat ou possédez-vous déjà un véhicule Luzion en panne ?',de:'Informieren Sie sich vor dem Kauf oder haben Sie bereits ein defektes Luzion-Fahrzeug?',it:'Sta chiedendo informazioni prima di acquistare o possiede già un veicolo Luzion con un guasto?'}[language]||languageFallback.pt);
export function guardSessionLanguage(result,language){
 const body=result.reply.replace(greeting,'');
 const mixed=body.split(/\n|[.!?]\s+/).some(text=>{
  if(text.trim().split(/\s+/).length<3)return false;
  const found=conversationLanguage([{role:'user',parts:[{text}]}],{});
  return found&&found!==language;
 });
 if(mixed){result.reply=languageFallback[language]||languageFallback.pt;result.links=[];delete result.handoff;delete result.salesContact;delete result.media;}
 if(language!=='pt')for(const link of result.links||[])link.label=/SQ[34]/i.test(link.label)?link.label.match(/(?:Luzion )?SQ[34](?: Pickup| Cargo Box)?/i)[0]:({en:'Contact Luzion',es:'Contactar con Luzion',fr:'Contacter Luzion',de:'Luzion kontaktieren',it:'Contattare Luzion'}[language]||'Luzion');
 return result;
}
export function sessionOpening(result,language,first,identityQuestion=false){
 if(identityQuestion&&!first)return result;
 const opening=openings[language]||openings.pt;
 result.reply=result.reply.replace(greeting,'').trim();
 if(first)result.reply=(opening+'\n'+result.reply.replace(/^(?:Olá|Hello|Hi|¡?Hola|Bonjour|Hallo|Buongiorno)[!,.]?\s*/iu,'')).trim();
 if(!result.reply)result.reply=languageFallback[language]||languageFallback.pt;
 return result;
}
export function phoneLanguage(prefix=''){
 if(typeof prefix!=='string')return;
 return [['351','pt'],['34','es'],['44','en'],['1','en'],['33','fr'],['49','de'],['39','it']].find(([code])=>prefix.replace(/^\+/,'').startsWith(code))?.[1];
}
export function chargingFacts(question){
 const t=normaliseQuestion(question);
 const publicCost=/\b(?:so|apenas|unicamente)\b.{0,45}(?:public|posto)|(?:public|posto).{0,45}(?:caro|caros|custos elevados)/.test(t);
 if(publicCost&&/(?:sem|nao tenho).{0,35}(?:tomada|garagem)|caro|custos elevados/.test(t))return {reply:'Se depende apenas de postos públicos caros, a poupança e a conveniência podem ser limitadas.\nAntes de avançar, convém comparar os custos reais de carregamento.\nTem acesso a uma tomada adequada no trabalho ou numa garagem comum, com autorização?',links:[]};
 if(/adaptador/.test(t)&&/public|posto|carreg|tomada/.test(t))return {reply:'Temos em stock na loja de Braga um adaptador para ligar a ficha convencional a postos públicos, ainda sem anúncio no site.\nA equipa precisa de confirmar a compatibilidade técnica com o posto e o carregador, bem como o preço; não é universal nem reduz a tarifa do operador.\nQue posto pretende utilizar?',links:[]};
 if(/bateria/.test(t)&&/removivel|portatil|retir|tirar.{0,20}carregar/.test(t))return {reply:'O catálogo publicado não inclui baterias removíveis ou portáteis para estes microcarros.\nNão consigo confirmar disponibilidade ou prazos para outras soluções.\nTem acesso a uma tomada adequada junto de onde estaciona?',links:[]};
 return null;
}
export function chargingFit(text){
 const t=normaliseQuestion(text);
 if(/(?:so|apenas).{0,35}(?:postos? publicos?|carregamento publico).{0,30}(?:caro|custo)|(?:sem|nao tenho).{0,30}tomada/.test(t))return 'risk';
 if(/\b(?:tenho|posso usar|consigo carregar).{0,40}tomada|\bcarrego (?:em casa|no trabalho|na garagem)\b/.test(t)&&!/(?:nao|sem).{0,30}(?:tomada|carreg)/.test(t))return 'viable';
}
// Derived locally from customer statements; never accepts model-proposed routing.
export function sessionTelemetry(contents,context,language){
 const users=contents.filter(t=>t.role==='user').map(t=>normaliseQuestion(t.parts[0].text));
 const latest=users.at(-1)||'';
 const fault=actualFault(latest);
 const model=/sq3|tres-rodas/.test(context.product||'')?'SQ3':/sq4/.test(context.product||'')?'SQ4':context.product?'OTHER':null;
 const fit=users.map(chargingFit).filter(Boolean).at(-1)||context.chargingFit;
 const viable=fit==='viable',risk=fit==='risk';
 const action=(users.some(t=>/simulacao|test.?drive|liguem|contactem|marcar.{0,15}visita/.test(t))||/simula|visita|contacto comercial/.test(context.step||''))&&!/(?:nao quero|nao pretendo|desisti)/.test(latest);
 return {language_locked:language==='pt'?'pt-PT':language,intent:fault?'post_sale_support':/garantia/.test(latest)?'warranty_legal':/carreg|tomada|cozinha|escadas|apartamento/.test(latest)?'charging_objection':/financ|simulacao|credito/.test(latest)?'financing':'pre_sale',lead_tier:risk&&!viable||/so curiosidade|apenas por curiosidade/.test(latest)?'COLD_FIT_RISK':model&&viable&&action?'HOT':'WARM',model_referenced:model,support_handoff_allowed:fault};
}

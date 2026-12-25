// Local minimisation boundary shared by every model provider and retry. The CRM
// keeps its operational contact fields; only this reduced copy leaves the server.
const nameWord="[\\p{Lu}][\\p{Ll}\\p{M}'’\\-]+";
const person=`${nameWord}(?:\\s+(?:(?:da|de|do|dos|das)\\s+)?${nameWord}){0,3}`;
const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

export function stripInternalNotes(value='') {
 return String(value)
  .replace(/^\s*(?:temperatura|classifica[çc][aã]o|interlocutor|condutor\s*\/\s*utilizador final|perfil e dor|dor e solu[çc][aã]o do cat[aá]logo|pr[oó]ximo passo|resumo interno|notas? (?:internas?|crm)|qualification_summary|marta_profile)\s*:[^\n]*/gimu,'')
  .replace(/["']?\b(?:leadId|lead_id|crm_enquiry_id|qualification_summary|marta_profile|crm_notes|classification|rating)["']?\s*[:=]\s*(?:"[^"\n]*"|'[^'\n]*'|[^,;\n}]+)/giu,'[metadado removido]')
  .replace(/\b(?:QUENTE|MORNA|FRIA)\b/g,'[classificação removida]');
}

export function privateNames(contents=[],context={}) {
 const names=new Set();
 const add=value=>{if(typeof value!=='string')return;for(const word of value.match(/[\p{L}][\p{L}'’\-]+/gu)||[])if(word.length>1&&!/^(?:da|de|do|dos|das|e|Luzion)$/i.test(word))names.add(word);};
 for(const key of ['name','driverName','spouseName','childName','customerName'])add(context[key]);
 let prior='';
 for(const turn of contents){
  const text=typeof turn==='string'?turn:turn?.parts?.[0]?.text||turn?.text||'';
  const patterns=[
   new RegExp(`(?:[Cc]hamo-me|[Cc]hama-se|[Oo] meu nome [ée]|[Mm]eu nome [ée]|[Ss]ou (?:o |a )?|[Mm]y name is |[Ii] am )\\s*(${person})`,'gu'),
   new RegExp(`(?:\\b(?:filh[oa]|espos[oa]|marido|mulher|cônjuge|conjuge|net[oa]|mãe|mae|pai|irm[ãa]o?|companheir[oa]|daughter|son|wife|husband|partner|condutor(?:a)?))\\s+(?:chama-se\\s+)?(${person})`,'gu'),
   new RegExp(`(?:[Oo]lá|[Bb]om dia|[Bb]oa tarde|[Bb]oa noite),?\\s+(${person})(?=[!,.])`,'gu')
  ];
  // Explicit introductions also cover lower-case names, while role words and
  // following commercial verbs are not treated as parts of a person's name.
  for(const match of text.matchAll(/(?:chamo-me|chama-se|(?:o )?meu nome [ée]|my name is)\s+([\p{L}'’ -]{2,80})/giu)){
   const candidate=match[1].split(/\s+(?:e (?=quero|preciso|tenho|sou|vivo|moro|prefiro|pretendo)|tenho|tem|vivo|moro|quero|preciso|pretendo)\b/iu)[0].trim();
   if(!/^marta da luzion$/i.test(candidate))add(candidate);
  }
  for(const pattern of patterns)for(const match of text.matchAll(pattern))if(!/^Marta da Luzion$/i.test(match[1]))add(match[1]);
  if(/como (?:se chama|te chamas)|qual (?:é |e )?(?:o )?(?:seu |teu )?nome/i.test(prior)&&new RegExp(`^${person}[.!]?$`,'u').test(text.trim()))add(text);
  prior=text;
 }
 return [...names];
}

export function redact(value='',names=[]) {
 let text=stripInternalNotes(value)
  .replace(/\bn\.\s*[º°o]\s*/giu,'número ')
  .replace(/\bAv\.\s*/giu,'Avenida ')
  .replace(/\b(\d+)\.\s*([ºª])/gu,'$1$2')
  .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,'[email]')
  .replace(/\bPT50(?:[ -]?\d){21}\b/gi,'[IBAN]')
  .replace(/(?<![\p{L}\p{N}])\+?\d(?:[ .()-]?\d){8,14}(?!\d)/gu,'[número]')
  .replace(/\b(?:[A-Z]{2}[- ]?\d{2}[- ]?[A-Z]{2}|\d{2}[- ][A-Z]{2}[- ]\d{2}|\d{2}[- ]\d{2}[- ][A-Z]{2}|[A-Z]{2}[- ]\d{2}[- ]\d{2})\b/giu,'[matrícula]')
  .replace(/\b(?:Rua|Avenida|Av\.|Travessa|Praceta|Praça|Praca|Alameda|Estrada|Largo|Urbanização|Urbanizacao)\s+[^.!?\n;]{3,180}?(?=\s+e\s+(?:quero|preciso|pretendo|gostava|tenho)|[.!?\n;]|$)/giu,'[morada]')
  .replace(/\b\d{4}-\d{3}\b/g,'[código postal]')
  .replace(/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi,'[identificador]');
 const all=new Set([...names,...privateNames([text])]);
 for(const name of [...all].sort((a,b)=>b.length-a.length))text=text.replace(new RegExp(`(?<![\\p{L}])${escape(name)}(?![\\p{L}])`,'giu'),'[pessoa]');
 return text.trim();
}

export function modelContext(context={}) {
 const out={};
 // Deliberately excludes names, contacts, school names, free-form locations,
 // consents, CRM IDs, summaries and classifications, even if supplied by callers.
 for(const key of ['language','product','dailyKm','road','client','purpose','budget','units','financing','speakerRole','speakerAge','driverAge','speakerLicence','driverLicence']){
  const value=context[key];if(value!==undefined)out[key]=typeof value==='string'?redact(value):value;
 }
 if(context.zone)out.hasZone=true;
 if(context.school)out.hasSchool=true;
 if(context.martaIntroduced)out.conversationStarted=true;
 if(context.financeMonths)out.financeMonths=context.financeMonths;
 if(context.financeDeposit!==undefined)out.financeDeposit=context.financeDeposit;
 if(['cash','finance','unsure','Pronto pagamento','Financiamento','Indeciso'].includes(context.payment))out.payment=context.payment;
 if(context.amOffer)out.amOffer=true;
 return out;
}

export function modelConversation(contents,context={}) {
 const names=privateNames(contents,context);
 return contents.map(turn=>{
  let text=turn.parts[0].text;
  if(context.school)text=text.replace(new RegExp(escape(context.school),'giu'),'[escola indicada]');
  return {role:turn.role,parts:[{text:redact(text,names)||'[mensagem sem conteúdo comercial]'}]};
 });
}

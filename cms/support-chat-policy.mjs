import { supportAssistantName } from '../data/site.mjs';
import { enquiryLabels, publicProductSlug, supportEnquiryPath } from '../assets/site/support-chat-links.mjs';

const memorySchema = {
  martaIntroduced:{type:'boolean'},financeMonths:{type:'array',items:{type:'integer'}},financeDeposit:{type:'number'},
  speakerRole:{type:'string',enum:['Próprio','Pai','Mãe','Pai/Mãe','Familiar','Empresa']},speakerAge:{type:'number'},driverAge:{type:'number'},speakerLicence:{type:'string',enum:['am','other','none','held']},driverLicence:{type:'string',enum:['am','other','none','held']},
  language: { type: 'string' }, product: { type: 'string' }, dailyKm: { type: 'number' },
  road: { type: 'string', enum: ['motorway', 'urban', 'private', 'other'] },
  client: { type: 'string', enum: ['private', 'business'] },
  purpose: { type: 'string', enum: ['commuting', 'mobility', 'landscaping', 'construction', 'transport', 'other'] },
  budget: { type: 'number' }, units: { type: 'number' }, financing: { type: 'boolean' }
  ,school: { type: 'string' }, amOffer: { type: 'boolean' }, name: { type: 'string' }, zone: { type: 'string' }, payment: { type: 'string' }, licence: { type: 'string' }, contact: { type: 'string' }, consent: { type: 'boolean' }, color: { type: 'string' }, customColor: { type: 'string' }
};

export const contextSchema = { type: 'object', properties: memorySchema, additionalProperties: false };

export function validatedContext(raw, publishedLinks) {
  const context = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return context;
  if(raw.martaIntroduced===true)context.martaIntroduced=true;
  if(Array.isArray(raw.financeMonths))context.financeMonths=[...new Set(raw.financeMonths.filter(n=>Number.isInteger(n)&&n>=12&&n<=120))].slice(0,4);
  if(Number.isFinite(raw.financeDeposit)&&raw.financeDeposit>=0&&raw.financeDeposit<=1000000)context.financeDeposit=raw.financeDeposit;
  const { language, product, dailyKm, budget, units, financing, name, zone, payment, licence, contact, consent, color, customColor } = raw;
  if (typeof language === 'string' && /^[a-z]{2}(?:-[a-z]{2})?$/i.test(language)) context.language = language.toLowerCase();
  if (product === '' || (publicProductSlug(product) && (!publishedLinks || publishedLinks.has(`/produtos/${product}/`)))) context.product = product;
  for (const key of ['road', 'client', 'purpose']) if (memorySchema[key].enum.includes(raw[key])) context[key] = raw[key];
  if (Number.isFinite(dailyKm) && dailyKm > 0 && dailyKm <= 5_000) context.dailyKm = dailyKm;
  if (Number.isFinite(budget) && budget > 0 && budget <= 10_000_000) context.budget = budget;
  if (Number.isInteger(units) && units > 0 && units <= 10_000) context.units = units;
  if (typeof financing === 'boolean') context.financing = financing;
  for (const [key,value] of [['name',name],['zone',zone],['payment',payment],['licence',licence],['contact',contact]]) if (typeof value === 'string' && value.trim().length <= 120 && !(key === 'name' && /^private$/i.test(value.trim()))) context[key]=value.trim();
  if (typeof raw.school === 'string' && raw.school.trim().length <= 120) context.school=raw.school.trim();
  if (typeof raw.amOffer === 'boolean') context.amOffer=raw.amOffer;
  if (typeof consent === 'boolean') context.consent=consent;
  for (const [key,value] of [['color',color],['customColor',customColor]]) if (typeof value === 'string' && value.trim().length <= 80) context[key]=value.trim();
  if(memorySchema.speakerRole.enum.includes(raw.speakerRole))context.speakerRole=raw.speakerRole;
  for(const k of ['speakerAge','driverAge'])if(Number.isInteger(raw[k])&&raw[k]>0&&raw[k]<=125)context[k]=raw[k];
  for(const k of ['speakerLicence','driverLicence'])if(memorySchema[k].enum.includes(raw[k]))context[k]=raw[k];
  return context;
}

export const normaliseQuestion = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[\u2010-\u2015]/g, '-');

const cues = {
  pt: /\b(?:ola|bom dia|boa tarde|boa noite|sim|obrigad[oa]|qual|quanto|fazem|faco|percorro|preciso|posso|pode|pretende|gostaria|carta de conducao|autoestrada|nao|vosso|queria|quero|convosco|loja)\b/,
  en: /\b(?:hello|hi|good morning|price|interested|yes|please|thanks|can i|may i|documentation|circulation|what|how much|where|your|you|motorway|highway|driving licen[cs]e|financ(?:e|ing)|complaint)\b/,
  es: /\b(?:hola|buenos dias|buenas tardes|precio|gracias|cuanto|quiero|puedo|vuestro|como se llama|quien eres|eres|autopista|permiso de conducir|carnet de conducir|financiacion|reclamacion)\b/,
  fr: /\b(?:bonjour|bonsoir|salut|oui|quel|quelle|prix|je suis|merci|combien|puis-je|pourrais-je|je voudrais|votre|etes-vous|vous etes|comment vous appelez-vous|autoroute|permis de conduire|financement|reclamation)\b/,
  de: /\b(?:hallo|guten morgen|preis|ich bin|danke|bitte|ich mochte|ich brauche|guten tag|kann ich|was kostet|wie viel|offnungszeiten|ihr geschaft)\b/,
  it: /\b(?:ciao|salve|buonasera|prezzo|ho bisogno|grazie|buongiorno|vorrei|quanto costa|dove si trova|orari di apertura|il vostro negozio)\b/
};

export function conversationLanguage(contents, context) {
  const latest = normaliseQuestion(contents.at(-1).parts[0].text);
  const ambiguous=/^(?:ok|okay|sim|yes|si|oui|ja|sq ?[34]|preco|price|precio|prezzo|prix|obrigad[oa]|thanks)[.!?\s]*$/.test(latest);
  const requested = latest.match(/\b(?:em|in|en)\s+(portugues|portuguese|ingles|english|espanol|spanish|spaniol|frances|francais|french|alemao|german|italiano|italian)\b/)?.[1];
  if (requested) return { portugues: 'pt', portuguese: 'pt', ingles: 'en', english: 'en', espanol: 'es', spanish: 'es', spaniol: 'es', frances: 'fr', francais: 'fr', french: 'fr', alemao: 'de', german: 'de', italiano: 'it', italian: 'it' }[requested];
  for (let index = contents.length - 1; index >= 0; index -= 2) {
    const text = normaliseQuestion(contents[index].parts[0].text);
    if (!(index===contents.length-1 && ambiguous)) for (const [language, pattern] of Object.entries(cues)) if (pattern.test(text)) return language;
    if (index === contents.length - 1 && context.language) return context.language.split('-')[0];
  }
  return context.language?.split('-')[0];
}

export function replyLanguageInstruction(context) {
  const language = { pt: 'Portuguese as spoken in Portugal', en: 'English', es: 'Spanish', fr: 'French', de: 'German', it: 'Italian' }[context.language];
  return language ? `Write the entire reply in ${language}. Translate any Portuguese catalogue or shop information into ${language}, keeping product names and numbers intact.`
    : 'Match the language of the latest substantive customer message. The language of the catalogue and shop data is not a language preference.';
}

const languageCopy = {
  pt: {
    name: `Sou a ${supportAssistantName}.`,
    identity: `Sou a ${supportAssistantName}, o atendimento automático da Luzion.`,
    form: 'Pode indicar o seu contacto e o canal que prefere no formulário seguro. A equipa usará esses dados para responder ao seu pedido.',
    handoff: 'O pedido fica registado para a equipa. Pode continuar por aqui.',
    legal: 'Para esclarecer uma restrição individual de condução, consulta o IMT.',
    info: 'Pode falar com a equipa Luzion através do formulário de contacto.',
    catalogue: 'De momento não consigo confirmar o catálogo atualizado. A equipa pode confirmar o produto e as condições aplicáveis.',
    finance: 'A equipa pode confirmar as opções de financiamento disponíveis. A aprovação está sujeita à análise da entidade financeira.',
    test: 'Pode pedir um test drive. A equipa confirmará o modelo disponível e a data.',
    demo: 'Pode pedir uma demonstração. A equipa confirmará as condições e a disponibilidade.',
    proposal: 'A equipa comercial pode preparar uma proposta adaptada ao que procura.',
    delivery: 'A equipa pode confirmar a disponibilidade e a previsão de entrega para a configuração que procura.',
    support: 'Lamento o transtorno. A equipa de assistência pode analisar o que aconteceu e indicar os próximos passos.',
    contactLabel: enquiryLabels.informacao
  },
  en: {
    name: `I’m ${supportAssistantName}.`,
    identity: `I’m ${supportAssistantName}, Luzion’s automated support.`,
    form: 'You can share your contact details and preferred channel through our secure form. The team will use them to respond to your enquiry.',
    handoff: 'I’ll pass this conversation to the Luzion team. You can continue here.',
    legal: 'For individual driving restrictions, check with the IMT before driving.',
    info: 'You can speak to the Luzion team through our contact form.',
    catalogue: 'I can’t check the current catalogue at the moment. Our team can confirm the product and applicable terms.',
    finance: 'Our team can confirm the available financing options. Approval is subject to the lender’s assessment.',
    test: 'You can request a test drive. Our team will confirm the model and date.',
    demo: 'You can request a demonstration. Our team will confirm availability and arrangements.',
    proposal: 'Our sales team can prepare a quote for your needs.',
    delivery: 'Our team can confirm availability and estimated delivery for your chosen configuration.',
    support: 'I understand the inconvenience. Our support team can look into what happened and advise on next steps.',
    contactLabel: 'Open the secure contact form'
  },
  es: {
    name: `Soy ${supportAssistantName}.`,
    identity: `Soy ${supportAssistantName}, el servicio automático de Luzion.`,
    form: 'Puede indicar sus datos y el canal de contacto que prefiere en nuestro formulario seguro. El equipo los utilizará para responder a su solicitud.',
    handoff: 'Voy a pasar esta conversación al equipo de Luzion. Puede continuar por aquí.',
    legal: 'Si tienes restricciones individuales, consulta al IMT antes de conducir.',
    info: 'Puede hablar con el equipo de Luzion a través del formulario de contacto.',
    catalogue: 'En este momento no puedo consultar el catálogo actualizado. El equipo puede confirmar el producto y las condiciones aplicables.',
    finance: 'El equipo puede confirmar las opciones de financiación disponibles. La aprobación está sujeta a la evaluación de la entidad financiera.',
    test: 'Puede solicitar una prueba de conducción. El equipo confirmará el modelo y la fecha.',
    demo: 'Puede solicitar una demostración. El equipo confirmará las condiciones y la disponibilidad.',
    proposal: 'El equipo comercial puede preparar un presupuesto para sus necesidades.',
    delivery: 'El equipo puede confirmar la disponibilidad y el plazo estimado de entrega de la configuración que busca.',
    support: 'Entiendo las molestias. Nuestro equipo de asistencia puede revisar lo ocurrido e indicarle los siguientes pasos.',
    contactLabel: 'Abrir formulario de contacto'
  },
  fr: {
    name: `Je suis ${supportAssistantName}.`,
    identity: `Je suis ${supportAssistantName}, le service automatique Luzion.`,
    form: 'Vous pouvez indiquer vos coordonnées et votre préférence dans notre formulaire sécurisé. Notre équipe les utilisera pour vous répondre.',
    handoff: 'Je vais transmettre cette conversation à l’équipe Luzion. Vous pouvez continuer ici.',
    legal: 'En cas de restriction individuelle, consultez l’IMT avant de conduire.',
    info: 'Vous pouvez joindre l’équipe Luzion via notre formulaire de contact.',
    catalogue: 'Je ne peux pas consulter le catalogue à jour actuellement. Notre équipe peut confirmer le produit et les conditions applicables.',
    finance: 'Notre équipe peut vous confirmer les options de financement disponibles. L’accord dépend de l’étude de votre dossier par l’organisme de crédit.',
    test: 'Vous pouvez demander un essai. Notre équipe vous confirmera le modèle et la date.',
    demo: 'Vous pouvez demander une démonstration. Notre équipe confirmera les conditions et les disponibilités.',
    proposal: 'Notre équipe commerciale peut préparer un devis adapté à vos besoins.',
    delivery: 'Notre équipe peut confirmer la disponibilité et le délai estimé pour la configuration souhaitée.',
    support: 'Je comprends la gêne occasionnée. Notre service d’assistance peut examiner la situation et vous indiquer la suite.',
    contactLabel: 'Ouvrir le formulaire de contact sécurisé'
  }
};

const copyFor = language => languageCopy[language] || languageCopy.pt;

const nameQuestion = /\b(?:como te chamas|como se chama|qual (?:e )?o (?:teu|seu) nome|quem (?:es|e voce|fala|esta a responder)|com quem estou a falar|who are you|who am i speaking to|your name|como se llama|como te llamas|quien eres|qui etes-vous|comment vous appelez-vous|votre nom)\b/;
const virtualIdentityQuestions = [
  /(?:\bes|(?:^|[.!?,]\s*|\b(?:voce|isto) )e)\s+(?:(?:uma?|o|a)\s+)?(?:pessoa(?: real)?|human[ao]|robo|chatbot|bot|ia|inteligencia artificial|virtual|assistente virtual|atendimento automatizado|servico automatizado)\b/,
  /\b(?:estou a falar|falo) com (?:(?:um|uma) (?:robo|chatbot|bot|ia|assistente virtual)\b|uma pessoa(?: real)?\s*(?:\?|ou\b))/,
  /\b(?:are you|is this) (?:(?:an?|the) )?(?:human|real(?: person)?|person|robot|chatbot|bot|ai|virtual assistant)\b/,
  /\b(?:eres|es usted) (?:(?:una?|la) )?(?:human[ao]|persona|robot|chatbot|bot|ia|asistente virtual)\b/,
  /\b(?:etes-vous|vous etes|tu es) (?:(?:une? )|l['’])?(?:humaine?|personne|robot|chatbot|bot|ia|assistante? virtuelle?)\b/
];
const assistantPrefix = normaliseQuestion(supportAssistantName) + ' ';

export function identityReply(text, language) {
  const copy = copyFor(language);
  const addressed = text.replace(/^a /, '');
  const question = addressed.startsWith(assistantPrefix) ? addressed.slice(assistantPrefix.length) : text;
  if (virtualIdentityQuestions.some(pattern => pattern.test(question))) return { reply: copy.identity, links: [] };
  return nameQuestion.test(question) ? { reply: copy.name, links: [] } : null;
}

const virtualIntroductions = [
  /^(?:eu )?sou (?:(?:a )?[\p{L} ]{1,32},\s*)?(?:a |uma )?assistente virtual da luzion[.!](?:\s+|$)/iu,
  /^i(?:['’]m| am) (?:[\p{L} ]{1,32},\s*)?(?:luzion['’]s virtual assistant|(?:a|the) virtual assistant (?:for|at) luzion)[.!](?:\s+|$)/iu,
  /^soy (?:[\p{L} ]{1,32},\s*)?(?:la |una )?asistente virtual de luzion[.!](?:\s+|$)/iu,
  /^je suis (?:[\p{L} ]{1,32},\s*)?(?:l['’]|une )?assistante virtuelle de luzion[.!](?:\s+|$)/iu
];

export function omitVirtualIntroduction(reply) {
  const opening = reply.replace(/^(?:olá|hello|hi|hola|bonjour)[!,.]\s*/iu, '');
  const introduction = virtualIntroductions.find(pattern => pattern.test(opening));
  return introduction ? opening.replace(introduction, '').trimStart() : reply;
}

export const isLegalQuestion = text => /\b(?:carta de conducao|sem carta|nao tenho carta|suspensao da carta|precis[ao] de carta|que carta|licenca (?:am|b1|de conducao)|carta (?:am|b1|suspensa|apreendida)|categoria (?:am|b1|l6e|l7e)|homologa\w*|matricul\w*|seguro(?:s)? obrigatorio|obrigatori[oa] seguro|taxa de iva|iuc|isv|impostos?|via publica|estrada publica|propriedade privada|driving licen[cs]e|(?:without|need) a licen[cs]e|road legal|registration plates|road tax|insurance|private property|permis de conduire|sans permis|carnet de conducir|permiso de conducir|sin carnet|seguro obligatorio|assurance obligatoire)\b/.test(text);

export function contactAction(text) {
  if (/\b(?:reclam\w*|reembols\w*|avaria|assistencia|garantias?|problema tecnico|refund|warranty|complaint|after[- ]sales|reparacion|garantia|sav|garantie|panne)\b/.test(text)) return ['assistencia', 'support'];
  if (/\b(?:financiamento|credito|prestacoes|mensalidades|financ(?:e|ing)|install?ments|financiacion|cuotas|financement|mensualites)\b/.test(text)) return ['financiamento', 'finance'];
  if (/\b(?:test[- ]drive|experimentar|conducao de teste|try (?:the|this) (?:car|vehicle)|prueba de conduccion|essai routier|essayer le vehicule|essayer la voiture)\b/.test(text)) return ['test-drive', 'test'];
  if (/\b(?:demonstracao|demonstration|demostracion)\b/.test(text)) return ['demonstracao', 'demo'];
  if (/\b(?:proposta comercial|orcamento|frotas?|revenda|parceria|quotation|fleet|resell|presupuesto|flota|devis|flotte|quero (?:comprar|encomendar)|buy (?:it|this)|quiero comprar|je souhaite acheter|acheter plusieurs)\b/.test(text)) return ['proposta', 'proposal'];
  if (/^(?:humano|atendimento humano)[.!?]*$/.test(text) || /\b(?:falar com|fale comigo|contact(?:em|ar|o) (?:com a equipa|a equipa|com uma pessoa|humano)|speak to|talk to|human (?:agent|support)|hablar con|parler a)\b/.test(text)) return ['informacao', 'info'];
  return null;
}

export function legalHandoff(language) {
  const copy = copyFor(language);
  return { reply: copy.legal, links: [] };
}

export function enquiryReply(action, language, product, channel = 'web') {
  const [type, message] = action;
  const copy = copyFor(language);
  if (channel === 'whatsapp') {
    return {
      reply: message === 'info' ? copy.handoff : `${copy[message]} ${copy.handoff}`,
      links: [],
      handoff: { type, product }
    };
  }
  return {
    reply: `${copy[message]} ${copy.form}`,
    links: [{ path: supportEnquiryPath(type, product), label: language === 'pt' ? enquiryLabels[type] : copy.contactLabel }]
  };
}

export function cataloguePriceReply(product, language, business) {
  const { name, path, priceMode, customerPrice, businessPrice } = product;
  const from = priceMode === 'from';
  const gross = customerPrice?.replace(/^Desde /, '');
  const net = businessPrice?.replace(/^Desde /, '');
  const copy = {
    pt: [`${name} está anunciado ${from ? 'desde' : 'por'} ${gross} com IVA incluído.`, `O preço ${from ? 'parte de' : 'sem IVA é de'} ${net}${from ? ' sem IVA' : ''}.`, `O preço final com IVA de ${name} está sob consulta.`],
    en: [`${name} is advertised ${from ? 'from' : 'at'} ${gross} including VAT.`, `The price excluding VAT ${from ? 'starts at' : 'is'} ${net}.`, `Please contact our team to confirm the final price including VAT for ${name}.`],
    es: [`El precio de ${name} es ${from ? 'desde ' : 'de '}${gross} con IVA incluido.`, `El precio sin IVA ${from ? 'parte de' : 'es de'} ${net}.`, `Consulte con nuestro equipo el precio final con IVA de ${name}.`],
    fr: [`Le prix de ${name} est ${from ? 'à partir de ' : 'de '}${gross} TTC.`, `Le prix hors TVA ${from ? 'commence à' : 'est de'} ${net}.`, `Contactez notre équipe pour connaître le prix TTC de ${name}.`]
  }[language] || [`${name} tem um preço ${gross} com IVA incluído.`, `${net} sem IVA.`, `O preço final com IVA de ${name} está sob consulta.`];
  if (!gross) return { reply: copy[2], links: [{ path: supportEnquiryPath('informacao', path.split('/')[2]), label: copyFor(language).contactLabel }] };
  return { reply: [copy[0], business && net && copy[1]].filter(Boolean).join(' '), links: [{ path, label: name }] };
}

import { normaliseQuestion } from './support-chat-policy.mjs';
import { statedLocality } from './support-chat-commercial.mjs';

export const amOfferInstructions = `Oferta da carta AM: no primeiro pedido explica apenas que a Luzion cobre até 400 € com impostos incluídos, pagos diretamente à escola. No primeiro turno, inclui a identificação curta como assistente virtual e a resposta concreta na mesma mensagem, nunca uma saudação isolada nem «Pode escrever aqui o que pretende saber?». Apresenta-te brevemente e pergunta a zona e escola mais próxima ou preferida numa única pergunta natural. Máximo três frases curtas; sem exclusões, reserva, dados pessoais ou consentimento nesse turno. Só detalha inclusões/exclusões se perguntarem o que inclui, custos extra, ou ao avançar para a reserva. Guarda zone, school e amOffer no contexto, sem presumir que já tem AM. Não inventes acordos com escolas. Só pede contacto/consentimento depois de zona/escola e intenção explícita de avançar. No WhatsApp confirma se prefere contacto neste mesmo número; nunca peças novamente telefone/WhatsApp.`;

export const amOfferDetails = 'Inclui inscrição, formação obrigatória, primeira apresentação a cada prova obrigatória e emissão inicial do título quando prevista no pacote, até 400 € com impostos incluídos, pagos diretamente à escola. Exames médicos, documentos, deslocações, aulas facultativas e segundas tentativas ficam a seu cargo. A escola e o orçamento têm de ser confirmados pela equipa Luzion.';

export function rememberAmOffer(contents, context, currentMessage) {
  for (const [index,turn] of contents.entries()) {
    if(turn.role!=='user') continue;
    const raw=index===contents.length-1 ? currentMessage || turn.parts[0].text : turn.parts[0].text;
    const text=normaliseQuestion(raw);
    if(!/ja tenho (?:a )?carta|\bentrega\b/.test(text) && /\b(?:carta am|oferta da (?:carta|am))\b/.test(text) && /oferta|oferec|cobr|pagam|preciso|nao tenho/.test(text)) context.amOffer=true;
    if(!context.amOffer) continue;
    const zone=statedLocality(raw);
    if(zone) context.zone=zone;
    const school=raw.match(/\b(?:escola(?: de condução)?(?: mais próxima| preferida)?(?: é|:)?|prefiro a escola(?: de condução)?)\s+([^,.!?\n]+)/iu);
    if(school && !/^(?:perto|mais|de prefer|em mente|de conducao|proxima|e qual|como|paga)/.test(normaliseQuestion(school[1]))) context.school=school[1].trim().slice(0,120);
    if(/(?:ainda )?n[aã]o (?:tenho|escolhi|sei).{0,25}escola|sem escola/.test(text)) context.school='Por escolher';
    if(/preciso (?:da |de )?(?:carta )?am|nao tenho (?:a )?carta/.test(text)) {if(!context.speakerRole||context.speakerRole==='Próprio')context.licence='Ainda sem carta AM';}
  }
}

export function progressiveAmOffer(text, context, campaign, channel, history=[]) {
  if(!campaign || !context.amOffer || /dinheiro|numerario|segunda tentativa|2\.?[aª]? tentativa|recusad|reembolso|cancelar|inscricao antecipada/.test(text)) return null;
  const initial=!/ja tenho (?:a )?carta|\bentrega\b/.test(text) && (context.amOffer || /\b(?:carta|am)\b/.test(text)) && /oferta|oferec|como funciona|pagam/.test(text);
  const details=/o que inclui|que inclui|custos? extra|incluid|excluid|o que cobre/.test(text);
  const advance=/\b(?:quero|pretendo|gostava de|vamos|vou) (?:reservar|avancar|comprar)\b/.test(text) && !/nao (?:quero|pretendo)/.test(text);
  const qualification=!!statedLocality(history.at(-1)?.parts[0]?.text || '') || /\bescola\b/.test(text);
  if(!initial && !details && !advance && !qualification)return null;
  const question=!context.zone && !context.school ? 'De que zona é e qual a escola de condução mais próxima ou da sua preferência?'
    : !context.zone ? 'De que zona é?' : !context.school ? 'Qual é a escola de condução mais próxima ou da sua preferência?' : 'Quer que a equipa confirme as condições com essa escola?';
  if(advance && context.speakerRole && context.speakerRole!=='Próprio' && (!context.driverLicence || context.driverAge<16))return {reply:amOfferDetails+' Antes da reserva, a equipa terá de confirmar a elegibilidade do condutor indicado. '+(!context.driverLicence?'Quem vai conduzir já tem carta AM ou ainda precisa de a tirar?':'Podemos esclarecer primeiro as condições por aqui, sem recolher já os seus contactos.'),links:[]};
  if(advance && context.zone && context.school) return {reply:amOfferDetails+' '+(channel==='whatsapp' ? 'Prefere que a equipa o contacte neste mesmo número para preparar a reserva?' : 'Quer avançar pelo formulário seguro para deixar o contacto e autorizar a resposta da equipa?'),links:channel==='web'?[{path:'/contactos/',label:'Formulário seguro'}]:[]};
  if(details || advance)return {reply:amOfferDetails+' '+(!context.zone || !context.school ? question : ''),links:[]};
  if(qualification && !initial && context.speakerRole && context.speakerRole!=='Próprio' && !context.driverLicence)return {reply:'A oferta tem de ser validada para quem vai conduzir, sem presumir elegibilidade nem acordos com a escola. O condutor indicado já tem carta AM ou ainda precisa de a tirar?',links:[]};
  if(qualification && !initial)return {reply:'Obrigado, fica registado; a equipa terá de confirmar a escola e o orçamento. '+(!context.zone || !context.school ? question : 'Quando quiser avançar com a reserva, diga-me.'),links:[]};
  const introduced=history.some(t=>t.role==='model' && /sou (?:a )?marta/i.test(t.parts[0].text));
  const greeting=introduced?'':`Olá${context.name ? ', '+context.name.split(' ')[0] : ''}, sou a Marta da Luzion, em Braga (assistente virtual).\n`;
  const family=context.speakerRole&&context.speakerRole!=='Próprio';
  return {reply:greeting+(family?'Para o condutor indicado, sujeito à confirmação de elegibilidade, cobrimos até':'Cobrimos até')+' 400 € com impostos incluídos, pagos diretamente à escola de condução.\n'+question,links:[]};
}

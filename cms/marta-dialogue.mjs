import { luzionPhoto } from '../assets/site/luzion-colours.mjs';
import { normaliseQuestion } from './support-chat-policy.mjs';
import { defaultPaintFor } from '../assets/site/vehicle-configurations.mjs';

export const internalOnly = value => /teste concluido|modo de teste|simulacao de teste|sem (?:o )?enviar (?:a equipa|alertas)|classificacao\s*:|perfil e dor\s*:|proximo passo\s*:|minuta para validacao/.test(normaliseQuestion(value));
export const informal = turns => !turns.some(t=>/nao (?:me )?trates por tu|prefiro tratamento formal/.test(t)) && turns.some(t => /\b(?:tu|podes|consegues|tens|achas|ajuda-me|diz-me|mostra-me|explica-me|trata-me por tu)\b/.test(t));

const formal = new Map(Object.entries({
  podes:'pode', consegues:'consegue', tens:'tem', queres:'quer', preferes:'prefere', pensas:'pensa',
  teu:'seu', tua:'sua', teus:'seus', tuas:'suas', contigo:'consigo', precisas:'precisa',
  quiseres:'quiser', tiveres:'tiver', preferires:'preferir', falaste:'falou', pediste:'pediu',
  autorizaste:'autorizou', procuras:'procura', escolheste:'escolheu', indicaste:'indicou',
  autorizas:'autoriza', pretendes:'pretende', estás:'está', moras:'mora', vives:'vive', és:'é',
  'ajudar-te':'ajudar', 'enviar-te':'enviar-lhe', 'ligar-te':'ligar-lhe', 'escrever-te':'escrever-lhe',
  'mostrar-te':'mostrar-lhe', 'dar-te':'dar-lhe', 'explicar-te':'explicar-lhe'
}));
export function courteous(reply) {
  return reply.replace(/\b[Pp]ara te ajudar/g,word=>word[0]+'ara ajudar').replace(/\bte posso ajudar/g,'posso ajudar').replace(/\bte (dá|dão|envie|escreva|ligue)\b/gu,'lhe $1')
    .replace(/[\p{L}]+(?:-te)?/gu, word => {
      const replacement = formal.get(word.toLowerCase());
      if (!replacement) return word;
      return word[0]===word[0].toUpperCase() ? replacement[0].toUpperCase()+replacement.slice(1) : replacement;
    });
}

const other = /\b(?:pick[ -]?up|cargo|carga|scooters?|relvas|motas?|jardinagem|retroescavadora)\b/;
const modelIds = text => [/\b(?:sq ?3|3 rodas|tres rodas)\b/.test(text) && 'sq3',
  /\b(?:sq ?4|4 rodas|quatro rodas)\b/.test(text) && 'sx-sq4'].filter(Boolean);
const vehicles = {
  sq3:{slug:'luzion-tres-rodas', caption:'Luzion SQ3'},
  'sx-sq4':{slug:'xiangyuan-sx-sq4', caption:'Luzion SQ4'}
};
export function vehicleMedia(question,reply,subject='') {
  const text = normaliseQuestion(question);
  const response = normaliseQuestion(reply);
  const explicit = /fotos?|imagens?|fotografias?/.test(text);
  if (other.test(text+' '+response) || (!modelIds(text).length && other.test(subject))
    || /sem fotos|nao (?:quero|envie) (?:fotos|imagens)|interior|jantes/.test(text)) return [];
  const named = modelIds(text);
  const prior = modelIds(subject);
  const presented = modelIds(response);
  const request = explicit || /\b(?:precos?|valor|quanto custa[m]?|modelos|detalhes|caracteristicas|diferenca|comparar)\b/.test(text);
  if (!request && !(presented.length===2 && /rodas|agil|estabilidade|7[. ]?995|modelos/.test(response))) return [];
  if (!explicit && !named.length && !prior.length && !presented.length && !/carro|modelos|viaturas/.test(text)) return [];
  // Text history cannot establish that an image was sent or delivered.
  if (!named.length && /\b(?:microcarros?|carros?|modelos|ambos|viaturas?)\b/.test(text)) return Object.keys(vehicles);
  if (presented.length === 2 && !named.length) return presented;
  return named.length ? named : prior.length ? prior : presented.length ? presented : Object.keys(vehicles);
}

export function vehiclePayloads(ids,origin) {
  const payloads=[];
  for (const id of new Set(ids)) {
    if (!Object.hasOwn(vehicles,id)) continue;
    const {slug,caption}=vehicles[id];
    const link=new URL(luzionPhoto(slug,defaultPaintFor(slug)),origin);
    if (link.protocol!=='https:') continue;
    payloads.push({messaging_product:'whatsapp',type:'image',image:{link:link.href,caption}});
  }
  return payloads;
}

export async function sendVehicleMedia(ids,phone,origin,sendPayload) {
  const payloads=vehiclePayloads(ids,origin);
  let accepted=0;
  for (const payload of payloads) {
    try {
      await sendPayload(phone,payload);
      accepted++;
    } catch (error) {
      console.warn('WhatsApp vehicle photo unavailable',{
        model:payload.image.caption, status:Number.isInteger(error?.cause)?error.cause:null,
        metaCode:Number.isInteger(error?.metaCode)?error.metaCode:null
      });
    }
  }
  console.info('WhatsApp vehicle photos',{requested:payloads.length,accepted});
  return accepted>0 && accepted===payloads.length;
}

export const deliveryTerms = 'Para quem já tem carta AM ou outro título válido para o modelo, oferecemos uma única entrega apenas em Portugal Continental após a conclusão da compra.';
export function protectDelivery(reply,question) {
  const normalized=normaliseQuestion(reply);
  const remote=/\b(?:acores|madeira|ilhas|funchal|ponta delgada)\b/;
  const delivery=/entrega|transporte|portes/;
  if (remote.test(question) && !/reserva de 2\.000/.test(normalized) && /entrega|transporte|portes|oferta|campanha/.test(question+' '+normalized)) {
    return 'A entrega gratuita da campanha não abrange as ilhas. '+deliveryTerms;
  }
  if (delivery.test(normalized) && (/gratuit|oferec|inclui|gratis|sem custo|oferta de (?:entrega|transporte)|nacional|todo o pais|todo o territorio/.test(normalized) || remote.test(normalized)) &&
    (!normalized.includes('portugal continental') || remote.test(normalized) || /nacional|todo o pais|todo o territorio/.test(normalized))) {
    return deliveryTerms;
  }
  return reply;
}

export function reservationReply(inWhatsApp) {
  return 'Na campanha de Natal, a reserva de 2.000 € é descontada no preço. O lote inicial é de 12 SQ4 e 2 SQ3, sujeito a disponibilidade. '+deliveryTerms+(inWhatsApp ? ' Quer que a equipa prepare a sua ficha de reserva?' : ' Preencha o formulário para a equipa preparar a sua ficha de reserva.');
}

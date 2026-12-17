import { normaliseQuestion } from './support-chat-policy.mjs';
import { statedLicence } from './support-chat-commercial.mjs';
import { defaultPaintFor, paintPhotoFor } from '../assets/site/vehicle-configurations.mjs';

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
  'sx-sq4':{slug:'xiangyuan-sx-sq4', caption:'Luzion SX-SQ4'}
};
export function vehicleMedia(question,reply,previous='',subject='') {
  const text = normaliseQuestion(question);
  const response = normaliseQuestion(reply);
  const explicit = /fotos?|imagens?|fotografias?/.test(text);
  if (other.test(text+' '+response) || (!modelIds(text).length && other.test(subject))
    || /sem fotos|nao (?:quero|envie) (?:fotos|imagens)|interior|jantes/.test(text)) return [];
  const named = modelIds(text);
  const prior = modelIds(subject);
  const presented = modelIds(response);
  const request = explicit || /\b(?:precos?|valor|quanto custa[m]?|modelos|detalhes|caracteristicas|diferenca|comparar)\b/.test(text);
  if (!request && !(presented.length===2 && /rodas|agil|estabilidade|7\.995/.test(response))) return [];
  if (!explicit && !named.length && !prior.length && !presented.length && !/carro|microcarro/.test(text)) return [];
  const ids = named.length ? named : prior.length && !/modelos|ambos|dois carros/.test(text) ? prior : presented.length ? presented : Object.keys(vehicles);
  return ids.filter(id=>explicit || !modelIds(normaliseQuestion(previous)).includes(id));
}

export function vehiclePayloads(ids,origin) {
  const payloads=[];
  for (const id of new Set(ids)) {
    if (!Object.hasOwn(vehicles,id)) continue;
    const {slug,caption}=vehicles[id];
    const link=new URL(paintPhotoFor(slug,defaultPaintFor(slug)),origin);
    if (link.protocol!=='https:') continue;
    payloads.push({type:'image',image:{link:link.href,caption}});
  }
  return payloads;
}

export async function sendVehicleMedia(ids,phone,origin,sendPayload) {
  for (const payload of vehiclePayloads(ids,origin)) {
    try {
      await sendPayload(phone,payload);
    } catch {
      console.warn('WhatsApp vehicle photo unavailable',{model:payload.image.caption});
    }
  }
}

export function reservationReply(turns) {
  const licence = turns.map(statedLicence).filter(Boolean).at(-1);
  const benefit = ['am','other'].includes(licence)
    ? 'Com a sua carta válida, a entrega é gratuita em todo o território nacional, incluindo Açores e Madeira, numa única viagem depois da compra.'
    : 'A oferta é a carta AM até 400 € para quem precisa dela ou a entrega nacional para quem já tem título válido.';
  return 'Na campanha de Natal, a reserva de 2.000 € é descontada no preço. O lote inicial é de 12 SQ4 e 2 SQ3, sujeito a disponibilidade. '+benefit;
}

import { luzionColours, luzionPhoto } from '../assets/site/luzion-colours.mjs';
import { normaliseQuestion } from './support-chat-policy.mjs';
import { defaultPaintFor } from '../assets/site/vehicle-configurations.mjs';

export const openingInstructions = `Apenas na primeira mensagem da sessão, apresenta-te: «Olá! Sou a Marta, da Luzion, em Braga.» Se já te apresentaste no histórico, não repitas. Usa no máximo 2 a 4 linhas curtas e naturais, com zero ou um emoji. Responde primeiro à dúvida concreta e faz apenas uma pergunta de triagem por turno. Numa simples saudação pergunta apenas como podes ajudar; se houver uma pergunta concreta, responde-lhe logo antes de uma única pergunta útil. Não despejes listas nem links na abertura. Só inclui fichas ou links quando o cliente pedir modelos, preços, fotos, catálogo ou detalhes, ou o contacto oficial. Evita «Compreendo perfeitamente o seu entusiasmo» e «Entendido. Se surgir alguma dúvida». Não acrescentes «IA» ou «inteligência artificial» à saudação nem às respostas correntes. O aviso «Atendimento automático da Luzion» permanece no site e na primeira mensagem dos canais. Não uses a expressão «assistente virtual» nas respostas. Não a repitas nas respostas correntes. Se perguntarem se és bot ou IA, explica honestamente que a Marta é o atendimento automático da Luzion.`;

export const simpleGreeting = text => typeof text === 'string' && /^(?:ola|boas|bom dia|boa tarde|boa noite|oi|hello|hi)[!.,\s]*$/u.test(normaliseQuestion(text));

export function guardFamilyInformation(result, context, language='pt') {
  if(language!=='pt' || context.speakerRole!=='Familiar')return result;
  const blocked=/[^.!?\n]*(?:manifeste|manifestasse|(?:fale|escreva|contacte|participe) (?:pessoalmente|diretamente)|(?:propri[oa]|pessoalmente).{0,30}(?:interesse|contacto))[^.!?\n]*[.!?]?/giu;
  result.reply=result.reply.replace(blocked,'Pode esclarecer as informações em nome do seu familiar, sem ser necessário que entre nesta conversa.');
  return result;
}

export function shortOpening(result, {question, previous = [], language = 'pt', casual = false, ongoing = false, preserveLinks = false} = {}) {
  if (language !== 'pt') return result;
  const identity = /\b(?:bot|robo|chatbot|ia|inteligencia artificial|humana?|pessoa real|assistente virtual)\b/.test(normaliseQuestion(question || ''));
  const introduced = previous.some(text => /\b(?:sou|chamo-me|meu nome e) (?:a )?marta\b/.test(normaliseQuestion(text)));
  const early = !ongoing && previous.length === 0;
  if ((!early || introduced) && !identity) {
    result.reply = result.reply.replace(/^\s*(?:Olá[!,.]?\s*)?(?:Sou|Aqui é|Chamo-me|O meu nome é) (?:a )?Marta\b[^.!?\n]*(?:[.!?]\s*|\n|$)/iu, '').trim();
    if(!result.reply)result.reply='Podemos continuar por aqui. Qual é a informação que pretende esclarecer?';
  }
  if (simpleGreeting(question || '')) {
    result.reply = `${!introduced && early ? 'Olá! Sou a Marta, da Luzion, em Braga.\n' : 'Olá!\n'}${casual ? 'Como te posso ajudar?' : 'Como posso ajudar?'}`;
    result.links = [];
    delete result.media;
    delete result.awaitingColour;
  } else if (early && !introduced && !identity && !/\b(?:sou|chamo-me) (?:a )?marta\b/.test(normaliseQuestion(result.reply))) {
    result.reply = 'Olá! Sou a Marta, da Luzion, em Braga.\n' + result.reply.replace(/^olá[!,.]?\s*/iu,'');
  }
  if (!preserveLinks && previous.length<2 && !result.handoff && !result.salesContact && !/\b(?:modelos?|carros?|sq[ -]?[34]|precos?|valor|quanto|fotos?|image(?:m|ns)|interior|detalhes|caracteristicas|catalogo|ficha|site|links?|contacto|telefone|whatsapp|equipa|pessoa|humano|reclamacao|avaria|assistencia|garantia|devolucao|reserva|financiamento|simulacao|visita|test.drive)\b/.test(normaliseQuestion(question || ''))) {
    result.links = [];
    result.reply = result.reply.replace(/https?:\/\/\S+/gi,'').trim();
  }
  return result;
}

// Keep a literal charging joke on topic, without turning a real fault into humour.
export function chargingObjectionReply(question,previous='',subject='',customerPrevious='') {
  const text=normaliseQuestion(question);
  const kitchen=/\bcozinha\b/.test(text) && /\b(?:nao (?:me )?(?:cabe|entra)|(?:meter|por|levar).{0,30}cozinha|cozinha.{0,30}carregar)\b/.test(text);
  const upstairs=/\b(?:nao (?:consigo|posso|vou|da para).{0,35}(?:subir|levar|meter|por).{0,45}(?:escadas|andar|apartamento|casa)|(?:carro|microcarro).{0,40}(?:escadas|andar|dentro de casa))\b/.test(text);
  const apartment=/apartamento|\bandar\b|\bpredio\b/.test(text) && /(?:sem|nao tenho).{0,25}(?:garagem|tomada)/.test(text);
  if(!kitchen && !upstairs && !apartment)return null;
  if(/reclam|avaria|incendio|fumo|queim|choque|nao funciona|comprimento|largura|dimens|medidas|preco|valor|financi|carta|oferta/.test(text))return null;
  if(/scooter|relvas|jardinagem|pick[ -]?up|cargo|cadeira/.test(subject))return null;
  const context=normaliseQuestion(question+' '+previous+' '+subject);
  const vehicle=/microcarro|carro|sq ?[34]|carregar|carregamento|tomada/.test(context);
  if((subject || !kitchen) && !vehicle)return null;
  const stated=normaliseQuestion(customerPrevious);
  const knownPlace=!/nao (?:tenho|carrego)/.test(stated) && !/(?:sem|nao tenho).{0,20}(?:garagem|tomada)/.test(text) && stated.match(/\b(?:tenho (?:uma? )?|(?:carrego|carregar) n[oa] (?:minha |meu )?)(garagem|patio|exterior)\b/)?.[1];
  const light=kitchen?'A cozinha fica para os cozinhados.':upstairs?'Vamos poupar-lhe essas escadas.':'Nesse caso, vamos procurar uma alternativa.';
  if(knownPlace)return {reply:light+'\nPode carregar nesse local numa tomada adequada ao carregador e à instalação.\nTem uma tomada acessível '+({garagem:'na garagem',patio:'no pátio',exterior:'nesse local exterior'}[knownPlace])+'?',links:[]};
  return {reply:light+'\nSe não tem garagem ou tomada junto de onde estaciona, podemos avaliar uma garagem comum ou o trabalho, com autorização e tomada adequada, ou um posto público após confirmar a compatibilidade com o veículo e carregador.\nTem acesso a algum destes locais?',links:[]};
}

export const internalOnly = value => /lead[_ ]?id\s*[:=]|crm[_ ]?enquiry[_ ]?id|qualification_summary|marta_profile|notas? (?:internas?|crm)\s*:|teste concluido|modo de teste|simulacao de teste|sem (?:o )?enviar (?:a equipa|alertas)|classificacao\s*:|temperatura\s*:|interlocutor\s*:|condutor\s*\/\s*utilizador final\s*:|dor e solucao do catalogo\s*:|perfil e dor\s*:|proximo passo\s*:|minuta para validacao/.test(normaliseQuestion(value));
export function guardPrivateFollowUp(result, context, channel) {
  const text = normaliseQuestion(result.reply);
  if (/\b(?:envie|indique|diga|partilhe|preciso d[oe]|qual (?:e )?(?:o )?|pode(?:ria)? (?:enviar|indicar|partilhar|dizer)).{0,35}\bnif\b/.test(text)
      && !/nao (?:precis[ao]|precisamos|e necessario|deve|envie|indique)/.test(text)) {
    result.reply = 'Não é necessário indicar o NIF no chat aberto. Os dados fiscais ficam para o processo seguro.';
  }
  const promise = /\b(?:vou (?:encaminhar|transmitir)|encaminhei|ja pedi)\b|\b(?:a (?:nossa )?equipa (?:vai|ira)|vou pedir|vamos).{0,70}\b(?:contactar|ligar|escrever|contacto|conversa)\b/.test(text);
  const missing = [!context.name && 'o seu nome', channel !== 'whatsapp' && !context.contact && 'um telefone/WhatsApp ou email', !context.consent && 'a sua autorização para contacto'].filter(Boolean);
  if (promise && missing.length) {
    result.reply = `Para pedir o contacto da equipa, falta apenas ${missing.join(' e ')}. ${!context.name ? 'Como se chama?' : !context.consent ? channel==='whatsapp'?'Autoriza que a equipa o contacte neste mesmo número?':'Autoriza esse contacto?' : 'Qual é o contacto que prefere usar?'}`;
    delete result.salesContact;
  }
  return result;
}

export function oneQuestion(reply) {
  if(!/\?[^?]*\?/.test(reply))return reply;
  let asked=false;
  return reply.replace(/[^.!?\n]*\?/g,question=>{
    if(asked)return '';
    asked=true;
    return question;
  }).trim();
}
export function informal(turns) {
  let casual=false;
  for(const raw of turns){
    const t=normaliseQuestion(raw);
    if(/nao (?:me )?trates por tu|prefiro tratamento formal|\b(?:voce|senhor[a]?|poderia|agradecia|pode indicar|pode enviar)\b/.test(t)) casual=false;
    else if(/\b(?:tu|podes|consegues|tens|achas|ajuda-me|diz-me|mostra-me|explica-me|trata-me por tu|fixe|porreiro|bacano|curto bu[e]?|boas malta)\b/.test(t)) casual=true;
  }
  return casual;
}

const formal = new Map(Object.entries({
  podes:'pode', consegues:'consegue', tens:'tem', queres:'quer', preferes:'prefere', pensas:'pensa',
  teu:'seu', tua:'sua', teus:'seus', tuas:'suas', contigo:'consigo', precisas:'precisa',
  quiseres:'quiser', tiveres:'tiver', preferires:'preferir', falaste:'falou', pediste:'pediu',
  autorizaste:'autorizou', procuras:'procura', escolheste:'escolheu', indicaste:'indicou',
  autorizas:'autoriza', pretendes:'pretende', estás:'está', moras:'mora', vives:'vive', és:'é',
  costumas:'costuma', gostarias:'gostaria', sabes:'sabe', sentes:'sente', fazes:'faz', dizes:'diz',
  vais:'vai', deves:'deve', procuravas:'procurava', teres:'ter', estares:'estar', avança:'avance',
  tu:'você', te:'lhe', ti:'si', 'diz-me':'diga-me', 'mostra-me':'mostre-me', 'envia-me':'envie-me',
  'ajudar-te':'ajudar', 'enviar-te':'enviar-lhe', 'ligar-te':'ligar-lhe', 'escrever-te':'escrever-lhe',
  'mostrar-te':'mostrar-lhe', 'dar-te':'dar-lhe', 'explicar-te':'explicar-lhe'
}));
export function courteous(reply) {
  return reply.replace(/\b[Pp]ara te ajudar/g,word=>word[0]+'ara ajudar').replace(/\bpara te /gi,'para o ').replace(/\bte posso ajudar/g,'posso ajudar').replace(/\bte (dá|dão|envie|escreva|ligue)\b/gu,'lhe $1')
    .replace(/[\p{L}]+(?:-te)?/gu, word => {
      const replacement = formal.get(word.toLowerCase());
      if (!replacement) return word;
      return word[0]===word[0].toUpperCase() ? replacement[0].toUpperCase()+replacement.slice(1) : replacement;
    });
}

const other = /\b(?:cargo|carga|scooters?|relvas|motas?|jardinagem|retroescavadora)\b/;
const pickup = /\bpick[ -]?ups?\b/;
const vehicles = {
  sq3:{slug:'luzion-tres-rodas', caption:'Luzion SQ3'},
  'sx-sq4':{slug:'xiangyuan-sx-sq4', caption:'Luzion SQ4'},
  'sq3-pickup':{slug:'xiangyuan-sq3-pickup',caption:'Luzion SQ3 Pickup'},
  'sq4-pickup':{slug:'xiangyuan-sq4-pickup',caption:'Luzion SQ4 Pickup'}
};
function modelIds(text) {
  const truck=pickup.test(text);
  return [/\b(?:sq[ -]?3|3 rodas|tres rodas)\b/.test(text) && (truck?'sq3-pickup':'sq3'),
    /\b(?:sq[ -]?4|4 rodas|quatro rodas)\b/.test(text) && (truck?'sq4-pickup':'sx-sq4')].filter(Boolean);
}

const shades=[
  ['azul claro','sky-blue'],['azul escuro','navy-blue'],['azul','electric-blue'],
  ['preto fosco','matte-black'],['preto','gloss-black'],['branco','pure-white'],
  ['vermelho','fire-red'],['encarnado','fire-red'],['bordeaux','wine-red'],
  ['cinzento escuro','graphite-grey'],['cinzento','steel-grey'],['prata','silver-metallic'],
  ['verde','mint-green'],['amarelo','bright-yellow'],['laranja','tangerine-orange'],
  ['rosa','candy-pink'],['roxo','deep-purple'],['lilas','pale-lilac'],['bege','rose-beige'],
  ['dourado','champagne-gold'],['creme','cream-ivory']
];
function selectedColour(text) {
  text=text.replace(/\bvila verde\b/g,'');
  const words=' '+text.replace(/[^a-z0-9]+/g,' ').replace(/\b(pret|branc|vermelh|amarel|rox|dourad|cinzent|clar|escur|encarnad)a\b/g,'$1o').trim()+' ';
  const number=text.match(/\b(?:cor|numero|nº|opcao)\s*0?(\d{1,2})\b|^\s*0?(\d{1,2})\s*$/);
  if(number)return luzionColours.find(c=>c.id===(number[1]||number[2]));
  const exact=luzionColours.find(c=>words.includes(' '+normaliseQuestion(c.label)+' ')||words.includes(' '+c.file.replaceAll('-',' ')+' '));
  const file=shades.find(([name])=>words.includes(' '+name+' '))?.[1];
  return exact || luzionColours.find(c=>c.file===file);
}

export function vehicleMedia(question,reply,subject='',previous='',priorTurn='',casual=false) {
  const text=normaliseQuestion(question);
  const last=normaliseQuestion(previous);
  const pending=last.match(/em que cor (?:gostaria de ver|prefere ver|queres ver) (.+?)\?/) || last.match(/escolhi .+? para o (.+?)\. (?:gostaria de|queres) ver outra cor/);
  const named=modelIds(text);
  const prior=modelIds(pending?.[1] || (modelIds(priorTurn).length ? priorTurn : subject));
  const explicitColour=selectedColour(text);
  const recent=modelIds(priorTurn);
  const sameModel=!named.length || (recent.length===1 && named.length===1 && named[0]===recent[0]);
  const colour=explicitColour || (!pending && sameModel && /fotos?|imagens?|imagem|mostrar/.test(text)
    && recent.length && !/nao|outra cor/.test(priorTurn) ? selectedColour(priorTurn) : undefined);
  const any=/\b(?:qualquer cor|tanto faz|indiferente|sem preferencia)\b/.test(text);
  if (/sem (?:imagens|fotografias)|nao (?:preciso|gostaria) de fotos/.test(text)) return {};
  if (/\b(?:carta|licenca|seguro|financiamento|reserva|entrega|oferta|campanha|homologacao)\b/.test(text) && !/fotos?|imagem|imagens|fotografias?/.test(text)) return {};
  if (other.test(text)||(!named.length&&!pending&&other.test(subject))||
    /sem fotos|nao (?:me )?(?:quero|envie|mande)|interior|jantes|nao obrigado/.test(text)) return {};
  const request=/\b(?:fotos?|image(?:m|ns)|fotografias?|precos?|valor|quanto custa[m]?|modelos|detalhes|caracteristicas|diferenca|comparar|mostrar|mostr[ae]|quero ver|gostaria de ver)\b/.test(text);
  const response=normaliseQuestion(reply);
  const presented=modelIds(response);
  const followUp=pending && (colour||any||named.length||/^(?:turquesa|cor |azul|verde|sim$|nao sei)/.test(text));
  if(!request && !followUp && !(colour && named.length && !/reserva|comprar|entrega/.test(text))) return {};
  if(!named.length && !pickup.test(text) && !pending && !prior.length && !/carro|modelo|viatura|foto|imagem|imagens|rodas/.test(text)) return {};
  if (pending && pickup.test(pending[1]) && !/passageiros|normal|sem caixa/.test(text)) {
    for (const [i,id] of named.entries()) if (!id.endsWith('-pickup')) named[i]=id==='sq3'?'sq3-pickup':'sq4-pickup';
  }
  const both=/\b(?:ambos|dois modelos|carros|viaturas|modelos)\b/.test(text);
  let ids=named.length?named:pickup.test(text)?['sq3-pickup','sq4-pickup']:
    pending&&prior.length?prior:both?['sq3','sx-sq4']:prior.length?prior:presented;
  if(!ids.length && /\b(?:microcarro|carro|viatura|fotos?|imagens)\b/.test(text))ids=['sq3','sx-sq4'];
  if(!ids.length)return {};
  const names=ids.map(id=>vehicles[id].caption).join(' e o ');
  const ask=(casual?'Em que cor queres ver o ':'Em que cor gostaria de ver o ')+names+' — por exemplo, preto ou branco?';
  if(!colour&&!any){
    const info=/preco|valor|quanto|diferenca|comparar|detalhes|caracteristicas|modelos/.test(text)
      ? reply.replace(/[^.!?\n]*\?/g,'').trim() : '';
    return {reply:[info,ask].filter(Boolean).join(' '),awaitingColour:true};
  }
  const shade=colour || luzionColours.find(c=>c.id===defaultPaintFor(vehicles[ids[0]].slug));
  const media=ids.map(id=>({id,colour:shade.id}));
  const links=ids.map(id=>({label:vehicles[id].caption,path:'/produtos/'+vehicles[id].slug+'/'}));
  if(/preco|valor|quanto|diferenca|comparar|detalhes|caracteristicas/.test(text))return {media,links};
  return {media,links,reply:'Escolhi '+shade.label+' para o '+names+(casual?'. Queres ver outra cor?':'. Gostaria de ver outra cor?')};
}

export function vehiclePayloads(ids,origin) {
  const payloads=[];
  for (const {id,colour} of new Map(ids.map(item=>[item.id,item])).values()) {
    if (!Object.hasOwn(vehicles,id)) continue;
    const {slug,caption:name}=vehicles[id];
    const shade=luzionColours.find(c=>c.id===colour);
    if (!shade) continue;
    const caption=name+" · "+shade.label;
    const link=new URL(luzionPhoto(slug,colour),origin);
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

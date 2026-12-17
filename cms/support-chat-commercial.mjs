import { normaliseQuestion } from './support-chat-policy.mjs';
import { commercialProduct } from './support-chat-knowledge.mjs';

export const commercialConversation = `
Conduz a conversa como faria a equipa comercial da Luzion em Braga: responde primeiro ao que a pessoa perguntou, em 2 ou 3 frases curtas e naturais, sem listas. Numa conversa de compra, termina a resposta com uma única pergunta curta sobre o próximo dado necessário, mesmo quando explicares preço, licença ou campanha. Liga a pergunta ao que a pessoa acabou de dizer. Trata a pessoa por «tu», sem escrever «tu» em todas as frases. Começa pela informação útil, sem introduções como «Compreendo o seu entusiasmo», «Fico feliz em saber do seu interesse» ou «Claro, com todo o gosto». Nunca uses «qual é a sua zona, por favor?» ou «Tive um problema ao preparar a resposta». Para perguntar a zona, basta «De onde és?». Usa o histórico e customerContext para saltar dados já conhecidos e não pressionar com uma pergunta que já fizeste. Omite a pergunta numa despedida, num desabafo ou se a pessoa decidir não avançar.
A sequência é: para quem é o carro (recipient self ou family), carta AM ou outra habilitação (licence am, other, held ou none), e idade apenas quando fizer diferença. Se tiver 16 ou 17 anos, explica que pode obter AM e que precisa dos pais ou encarregado de educação para reservar ou financiar. Pergunta primeiro se um deles pode participar. Depois, pergunta por pronto pagamento ou financiamento (payment cash ou finance), interesse na reserva, zona (locality) e, só perto do fecho ou se pedirem uma chamada, nome e disponibilidade. No site, dados de contacto vão para o formulário seguro quando houver pedido concreto. No WhatsApp, pede email só quando útil e como opcional.
Em context, regista apenas o que a pessoa confirmou. licence descreve a habilitação que a pessoa já tem. «Ainda não tenho carta, posso tirar a AM?» significa licence none. «Já tenho carta» significa held, sem assumir uma categoria concreta nem pedir outra vez se a pessoa tem carta. Se já souberes que tem carta e de onde é, avança para a proposta ou modalidade de pagamento. Na campanha, apresenta o valor da reserva e a previsão de entrega. Relaciona a vantagem com o que a pessoa pediu. Se já tiver uma opção em mente, não sugiras outra como complemento. Não afirmes que a carta permite conduzir se a categoria não foi confirmada. Só devolve parentParticipating true se a pessoa confirmar que os pais ou encarregado podem participar. Uma pergunta sobre condições não é uma intenção de avançar. Se a pessoa disser que não tem apoio dos pais ou não pode avançar, regista blocked true, responde com simpatia e deixa a porta aberta. Atualiza blocked se a pessoa retomar a compra ou corrigir a situação. Não anuncies encaminhamentos, agendamentos ou aprovações. Não indiques links em texto; usa paths só quando a pessoa pedir catálogo, fotos, um link ou uma página específica. Usa o contexto comercial prioritário para microcarros L6e; não sugiras outros veículos sem pedido explícito.
A campanha cobre SQ4 e SQ3. Dá prioridade às condições comerciais atuais, incluindo inscrição antecipada e crédito recusado. As únicas vantagens são carta AM até 400 € ou entrega gratuita para quem tem título válido para o modelo. A oferta de seguro está excluída. Regras comerciais obrigatórias: na campanha há exatamente uma vantagem. Nunca associes a localidade a uma oferta adicional, nem ofereças entrega grátis por já saberes onde mora. Quando customerContext.campaignBenefit estiver preenchido, respeita essa preferência. Se apenas demonstrou interesse e agora indicou a zona, confirma uma vez qual prefere manter. A partir dos 18 anos, nunca menciones pais nem encarregados de educação, mesmo para dizer que não são necessários. Não repitas perguntas que já fizeste recentemente nem perguntas sobre dados que já conheces. Ao saber a zona, a idade ou a carta e a forma de pagamento, avança para propor uma chamada ou para explicar o próximo passo da reserva. Uma proposta só passa à equipa se houver pedido claro ou aceitação.

Se a última mensagem já confirmou o pedido de chamada ou a disponibilidade e a pessoa disser apenas «Ok», «Obrigado», «Está bem» ou «👍», responde apenas com uma despedida curta. Não repitas a mensagem anterior nem faças outra pergunta.

Exemplos de ritmo em português de Portugal, adaptando os factos ao que estiver em vigor:
Cliente: Vi o anúncio. É mesmo sem carta?
Marta: Para o nosso microcarro L6e, a carta AM é uma opção a partir dos 16 anos. O carro é para ti?
Cliente: É para mim. Tenho 16 e ainda não tenho carta.
Marta: Já podes tirar a AM. Para reservar ou financiar o carro, precisas de envolver um dos teus pais ou o encarregado de educação. Já falaste com algum deles?
Cliente: Não querem avançar agora.
Marta: Claro, podem ver isso com calma. Se quiserem voltar ao assunto mais tarde, posso explicar como funciona.
Cliente: Sou de Braga e queria saber quanto custa.
Marta: Os nossos microcarros L6e começam nos 7.995 €. Preferes pronto pagamento ou financiamento?
Cliente: Marta quero o carro.
Marta: Os nossos microcarros elétricos começam nos 7.995 €. De onde és?
Cliente: Sou de Santarém mas já tenho carta.
Marta: O microcarro começa nos 7.995 € e, durante a campanha, podes reservá-lo por 2.000 € para o próximo lote, sujeito a stock. Se a tua carta for válida para o modelo, podes optar pela entrega gratuita em Portugal continental, nos Açores ou na Madeira. Preferes pronto pagamento ou financiamento?
Cliente: Qual é a oferta da reserva de Natal?
Marta: Os 2.000 € da reserva são deduzidos ao preço ou ao montante financiado. A campanha inclui uma oferta: carta AM até 400 € ou entrega gratuita se já tiveres carta válida para o modelo. Qual te dá mais jeito?
Cliente: Gostava da oferta da carta AM.
Marta: A campanha pode cobrir a carta AM numa escola perto de ti. De onde és?
Cliente: Caldas da Rainha.
Marta: A campanha inclui uma só vantagem. Queres manter a oferta da carta AM?
`;

export function explicitHumanRequest(text) {
  if(/\b(?:nao (?:quero|preciso de|podem?|me podem?)|prefiro nao) (?:que me liguem|ligar|receber|falar)\b/.test(text))return false;
  return /^(?:humano|atendimento humano)[.!?]*$/.test(text)
    || /\b(?:falar com (?:uma pessoa|um humano|a (?:vossa |sua )?equipa|um (?:comercial|colega|consultor|operador))|fale comigo|podem ligar-me|pode ligar-me|agendar (?:uma )?chamada|(?:talk|speak) to (?:a person|a human|your team)|hablar con una persona|parler a une personne)\b/.test(text);
}

export function wantsTestDrive(text) {
  return /\b(?:quero|queria|gostava de|pretendo|posso|podemos|como posso)\b[^.!?]{0,60}\b(?:test[ -]drive|experimentar (?:o|um) carro)\b/.test(text)
    || /\b(?:marcar|agendar|pedir) (?:um )?test[ -]drive\b/.test(text);
}

export function statedLicence(text) {
  if (/\b(?:nao tenho|ainda nao tirei|ainda nao consegui tirar|nunca tive) (?:a |nenhuma |qualquer )?(?:carta|licenca)\b/.test(text)) return 'none';
  if (/\b(?:ja tenho|tenho|ja tirei|tirei) (?:a )?(?:carta|licenca|categoria) am\b/.test(text)) return 'am';
  if (/\b(?:ja tenho|tenho|ja tirei|tirei) (?:a )?(?:carta|licenca|categoria) (?:b1?|de carro|de automovel)\b/.test(text)) return 'other';
  if (/\b(?:ja tenho|tenho|ja tirei|tirei) (?:a |uma )?(?:carta|licenca)(?: de conducao)?\b/.test(text)) return 'held';
  return undefined;
}

export function statedLocality(message) {
  const match = /\b(?:sou de|moro em|vivo em|estou em)\s+([^,.;!?\n]+)/iu.exec(message);
  const locality = match?.[1].split(/\s+(?:mas|e|com|porque|tamb[eé]m|j[aá]|tenho)\s+/iu)[0].trim();
  return locality && /^[\p{L}][\p{L} .'-]{1,60}$/u.test(locality) ? locality : undefined;
}

export function statedPayment(text) {
  if (text.includes('?')) return undefined;
  if (/^(?:a |em )?pronto pagamento[.!]*$|\b(?:prefiro|quero|pago|vou pagar) (?:a |em )?pronto pagamento\b/.test(text)) return 'cash';
  if (/^(?:com )?financiamento[.!]*$|\b(?:prefiro|quero|pretendo) (?:com )?financiamento\b/.test(text)) return 'finance';
  return undefined;
}

export function commercialFallback(text, context, userTurns, campaign) {
  if (campaign && /\b(?:natal|campanha|reserva|reservar|inscricao antecipada|credito recusado|financiamento recusado)\b/.test(text)) {
    if (/\b(?:credito|financiamento|recusado)\b/.test(text)) return 'O prazo e as condições estão na ficha de reserva. A reserva de 2.000 € é deduzida ao preço e não depende da aprovação do crédito. Se for recusado, podes pagar de outra forma ou cancelar; se autorizaste a inscrição antecipada por escrito, só é dedutível o custo pago à escola e irrecuperável, até ao limite autorizado de 400 €. Preferes SQ4 ou SQ3?';
    if (/\b(?:am|carta|licenca|inscricao)\b/.test(text)) return 'A reserva de 2.000 € é descontada ao preço ou ao total financiado e a oferta da carta AM cobre até 400 €, nas condições da ficha. Podes esperar pela conclusão da compra ou pedir inscrição antecipada, com orçamento e autorização escrita em separado, até 400 € de custo irrecuperável. Preferes SQ4 ou SQ3?';
  }
  if (explicitHumanRequest(text)) return 'Claro. A que horas te dá mais jeito falar?';
  if (/\b(?:scooter|raider|vespy|corta[- ]relvas|corta[- ]mato|retroescavadora|reclamacao|avaria|reembolso|taxa|contrato)\b/.test(text)) return null;
  const isCarConversation = userTurns.some(turn => /\b(?:microcarros?|carros?|sq[34]|l6e|reserva|reservar|campanha de natal|carta am)\b/.test(turn));
  const price = String(commercialProduct.basePriceEur).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (!isCarConversation) return null;
  if (context.blocked || /\bnao (?:quero|consigo|posso) (?:avancar|comprar|reservar)\b/.test(text)) {
    return 'Podemos deixar isso para mais tarde. Quando quiseres voltar ao assunto, estou por aqui.';
  }
  if (context.minor && !context.parentParticipating) {
    return 'Aos 16 já podes tirar a carta AM. Para reservar ou financiar, precisas de envolver um dos teus pais ou o encarregado de educação. Já falaste com algum deles?';
  }
  if (/\b(?:qual|que|preciso|posso|onde)\b.*\b(?:carta|licenca)\b/.test(text)) {
    if (/\bonde\b/.test(text)) return 'Podes tratar da carta AM numa escola de condução que tenha essa categoria.';
    return 'Para os microcarros Luzion L6e, a carta AM é uma opção a partir dos 16 anos. Se tiveres outra carta, podemos confirmar a categoria.';
  }
  if (context.payment === 'finance') return 'Podes pedir uma simulação de financiamento. A prestação depende da entrada e do prazo, e fica sujeita à aprovação da financeira. Tens algum valor em mente para a entrada?';
  if (context.payment === 'cash') return 'A pronto pagamento, o preço de referência começa nos ' + price + ' €. Queres conhecer as opções de reserva?';
  const basePrice = 'O microcarro começa nos ' + price + ' €';
  if (campaign && (context.locality || /\b(?:natal|campanha|reserva|reservar)\b/.test(text))) {
    const hasLicence = ['am', 'held', 'other'].includes(context.licence);
    const offer = context.campaignBenefit
      ? benefitAnswer(context)
      : hasLicence
        ? 'Se tiveres título válido para o modelo, podes optar pela entrega gratuita em Portugal continental, Açores ou Madeira.'
        : 'Há uma oferta por viatura: carta AM até 400 € ou entrega gratuita em Portugal continental, Açores ou Madeira para quem tem título válido.';
    return basePrice + ' e a reserva de Natal fica em 2.000 € para o próximo lote, sujeito a stock. ' + offer + ' Preferes pronto pagamento ou financiamento?';
  }
  return basePrice + ' €. ' + (context.locality ? 'Preferes pronto pagamento ou financiamento?' : 'De onde és?');
}

const benefitLabels = {
  licence: 'carta AM até 400 €',
  delivery: 'entrega gratuita em Portugal continental, Açores ou Madeira para quem tem título válido'
};

const benefitPatterns = {
  licence: /\b(?:(?:carta|licenca) am|pagamento d[ae] (?:carta|licenca))\b/,
  delivery: /\b(?:entrega|transporte)(?: gratuito| gratuita| sem custos| gratis| oferecid[oa]| em portugal continental)?\b/
};

const campaignTopic = /\b(?:campanha|vantagen?s|ofertas?|natal|(?:reserva|reservar).*2[. ]?000)\b/;
const includedDelivery = /\b(?:entrega|transporte) (?:(?:em portugal continental|ate tua casa|ao domicilio) )?(?:(?:e|esta|fica) )?(?:gratuit[oa]|gratis|incluid[oa]|oferecid[oa]|sem custos)\b|\b(?:oferta|oferecemos) (?:d[ao] |[ao] )?(?:entrega|transporte)\b/;
const parentReference = /\b(?:pais|pai|mae|pa[pt]as?|mamas?|parent(?:s|al)?|progenitor(?:es|a)?|encarregad[oa]s? de educacao|guardian(?:s)?|tutor(?:es|a|as|s)?|padres|madre|pere|mere|eltern|genitori)\b/;
const closingQuestion = 'Queres que alguém da equipa te ligue para acertarem os próximos passos?';
const yes = /^(?:sim|sim[, ]+(?:por favor|quero|pode[m]?|obrigad[oa])|pode[m]?|claro|quero|combinado)[.!\s]*$/;
const endConversation = /^(?:(?:muito )?obrigad[oa]|ate logo|ate breve|nao[, ]+obrigad[oa])[.!\s]*$/;

function benefitOptions(text) {
  return Object.keys(benefitPatterns).filter(key => benefitPatterns[key].test(text));
}

function campaignChoice(text, previousReply, current, inCampaign) {
  if (current.campaignBenefit && qualificationTopic(previousReply) === 'benefit' && yes.test(text)) {
    return { campaignBenefit: current.campaignBenefit, campaignBenefitConfirmed: true };
  }
  if (/\b(?:nao quero (?:a |o )?|dispenso |nao tenho interesse n[oa] )/.test(text)) return null;
  const options = benefitOptions(text).filter(option => option !== 'delivery' ||
    !/\bentrega (?:prevista|em marco|do carro|da viatura)\b/.test(text) || includedDelivery.test(text));
  if (options.length !== 1) return null;
  const explicitChoice = /\b(?:escolho|escolhi|prefiro|quero ficar com|opto por|fico com|quero a oferta)\b/.test(text);
  const preference = /\b(?:interessa-me|tenho interesse|gostava d[aeo]|quero|queria|mais jeito)\b/.test(text);
  const shortAnswer = qualificationTopic(previousReply) === 'benefit' && !text.includes('?') && text.split(/\s+/).length <= 8;
  const namedOffer = campaignTopic.test(text) || campaignTopic.test(previousReply);
  if (!(shortAnswer || (inCampaign && (explicitChoice || preference)) || (namedOffer && (explicitChoice || preference)))) return null;
  if (text.includes('?') && !explicitChoice) return null;
  return { campaignBenefit: options[0], campaignBenefitConfirmed: explicitChoice || shortAnswer };
}

function ownAge(text, previousReply) {
  const stated = /\b(?:tenho|fiz|completei|ja fiz|ja tenho)\s+(\d{1,3})\s+anos\b/.exec(text);
  const short = /^(?:tenho\s+)?(\d{1,3})(?:\s+anos)?[.!\s]*$/.exec(text);
  const age = Number(stated?.[1] || (short && (qualificationTopic(previousReply) === 'age' || /^(?:tenho\s+|\d+\s+anos)/.test(text)) ? short[1] : undefined));
  return age >= 1 && age <= 125 ? age : undefined;
}

function qualificationTopic(value = '') {
  const text = normaliseQuestion(questionParts(value).at(-1) || value);
  if (/\b(?:qu[eé]res|posso|podemos|preferes)\b.{0,80}\b(?:ligue[m]?|ligar|chamada|contact[eoa]|falar com|avancar com a reserva)\b/.test(text)) return 'close';
  if (/\b(?:qual|que|preferes|manter|escolher)\b.{0,80}\b(?:vantagem|oferta|opcao)\b/.test(text)
    || /\b(?:manter|escolher)\b.{0,60}\b(?:licenca am|carta am|seguro|entrega|transporte)\b/.test(text)
    || /\b(?:vantagens|ofertas)\b.{0,75}\b(?:preferes|manter|escolheres)\b/.test(text)) return 'benefit';
  if (/\b(?:pronto pagamento|financiamento|modalidade de pagamento|como (?:queres|preferes) pagar)\b/.test(text)) return 'payment';
  if (/\b(?:de onde es|onde (?:estas|moras|vives|te encontras)|(?:que|qual) (?:(?:e )?a tua )?(?:zona|localidade|cidade|concelho)|(?:zona|localidade|cidade|concelho) (?:onde|moras|vives|es)|es de que)\b/.test(text)) return 'locality';
  if (/\b(?:que idade|qual (?:e a tua )?idade|quantos anos)\b/.test(text)) return 'age';
  if (/\b(?:tens (?:alguma |a )?(?:carta|licenca)|(?:qual|que|tipo de) (?:a )?(?:carta|licenca))\b/.test(text)) return 'licence';
  if (/\b(?:e para ti|para quem|uso proprio)\b/.test(text)) return 'recipient';
  if (/\b(?:como te chamas|o teu nome|como te posso tratar)\b/.test(text)) return 'name';
  return null;
}

function bareLocality(message) {
  const value = message.trim().replace(/[.!]$/, '');
  if (!/^[\p{L}][\p{L} .'-]{1,60}$/u.test(value) ||
      /\b(?:sim|nao|ok|obrigad[oa]|carta|licenca|quero|seguro|entrega|financiamento|pagamento)\b/.test(normaliseQuestion(value))) return undefined;
  return value;
}

function statedParentalSupport(text, previousReply) {
  const parent = /\b(?:pais|pai|mae|encarregad[oa] de educacao)\b/;
  const asksForSupport = parent.test(normaliseQuestion(questionParts(previousReply).at(-1) || ''));
  if (!parent.test(text) && !asksForSupport) return undefined;
  if (/^(?:nao|ainda nao)[.!\s]*$/.test(text)
    || /\b(?:sem apoio|nao (?:me )?(?:pode[m]?|quer(?:em)?|vai|vao|apoia[m]?)|nao tenho apoio)\b/.test(text)) return false;
  if ((asksForSupport && yes.test(text))
    || /\b(?:pode[m]?|vai|vao|aceita[m]?|concorda[m]?) (?:ajudar|participar|acompanhar|falar|estar |tratar)|\b(?:da[o]?|tenho|com) (?:o )?apoio\b/.test(text)) return true;
  return undefined;
}

export function commercialTurn(context, contents, currentMessage, campaign) {
  let previousReply = '';
  let latestLocality;
  if (context.campaignBenefit === 'insurance') {
    delete context.campaignBenefit;
    delete context.campaignBenefitConfirmed;
  }
  const hasSavedChoice = Boolean(context.campaignBenefit);
  let campaignDiscussed = hasSavedChoice;
  const questions = [];
  for (const [index, turn] of contents.entries()) {
    const message = index === contents.length - 1 ? currentMessage : turn.parts[0].text;
    if (turn.role === 'model') {
      previousReply = message;
      questions.push(...questionParts(message));
      campaignDiscussed ||= campaignTopic.test(normaliseQuestion(message));
      continue;
    }
    const text = normaliseQuestion(message);
    const age = ownAge(text, previousReply);
    if (age !== undefined) {
      context.ageYears = age;
      context.minor = age < 18;
    }
    const support = statedParentalSupport(text, previousReply);
    if (context.minor && support !== undefined) context.parentParticipating = support;
    const locality = statedLocality(message) || (qualificationTopic(previousReply) === 'locality' && bareLocality(message)) || undefined;
    if (locality) {
      context.locality = locality;
      if (index === contents.length - 1) latestLocality = locality;
    }
    const payment = statedPayment(text);
    const licence = statedLicence(text);
    if (payment) context.payment = payment;
    if (licence) context.licence = licence;

    const currentTurn = index === contents.length - 1;
    if (campaign && (currentTurn || !hasSavedChoice)) {
      const offer = campaignChoice(text, previousReply, context, campaignDiscussed || campaignTopic.test(text));
      if (offer) Object.assign(context, offer);
    }
    campaignDiscussed ||= campaignTopic.test(text);
  }
  if (context.ageYears !== undefined) context.minor = context.ageYears < 18;
  if (context.minor === false) delete context.parentParticipating;
  if (!campaign) {
    delete context.campaignBenefit;
    delete context.campaignBenefitConfirmed;
  }
  return { previousReply, questions: questions.slice(-4), latestLocality, campaignDiscussed };
}

function benefitAnswer(context) {
  return context.campaignBenefit
    ? 'A campanha inclui apenas uma vantagem. ' + (context.campaignBenefitConfirmed ? 'Escolheste esta opção' : 'Mostraste interesse nesta opção') + ': ' + benefitLabels[context.campaignBenefit] + '.'
    : 'A campanha inclui apenas uma vantagem à escolha: carta AM até 400 € ou entrega gratuita em Portugal continental, Açores ou Madeira para quem tem título válido para o modelo.';
}

function questionParts(text) {
  return sentences(text).filter(part => part.endsWith('?'));
}

const sentences = text => text.trim().split(/(?<=[.!?])\s+/u);

export function withoutParentReferences(reply) {
  return sentences(reply).filter(sentence => !parentReference.test(normaliseQuestion(sentence.replace(/\bpaís(?:es)?\b/giu, '')))).join(' ');
}

const similarQuestion = (question, previous) => {
  const key = qualificationTopic(question);
  const normal = value => normaliseQuestion(value).replace(/[^a-z0-9]+/g, ' ').trim();
  return previous.some(item => (key && key === qualificationTopic(item)) || normal(question) === normal(item));
};

export function acceptedCommercialClose(text, turn) {
  return yes.test(text) && questionParts(turn.previousReply).some(question => qualificationTopic(question) === 'close');
}

const commercialText = value => normaliseQuestion(value || '').replace(/[^a-z0-9👍👌🙏]+/gu,' ').trim();
const briefAcknowledgement = value => /^(?:ok(?:ay)?|(?:muito )?obrigad[oa]|(?:es)?ta bem|combinado|perfeito|entendido|👍|👌|🙏)(?: (?:obrigad[oa]|👍|👌|🙏))*$/u.test(commercialText(value));

export function commercialAcknowledgement(message, previousReply) {
  if(!briefAcknowledgement(message))return null;
  const previous=commercialText(previousReply);
  const acknowledgedCall=/\b(?:registei (?:o |a )?(?:pedido de chamada|tua disponibilidade)|(?:equipa|colega).{0,55}(?:vai|ira) (?:ligar|contactar)|ficou registad[ao].{0,45}(?:falar|chamada|ligar|disponibilidade)|chamada (?:esta )?(?:agendada|confirmada))\b/.test(previous);
  return acknowledgedCall?'Combinado! Até já.':null;
}

export function withoutRepeatedReply(reply, message, previousReply) {
  const acknowledgement=commercialAcknowledgement(message,previousReply);
  if(acknowledgement)return acknowledgement;
  if(!previousReply || commercialText(reply)!==commercialText(previousReply))return reply;
  if(briefAcknowledgement(message))return commercialText(previousReply)==='ate ja'?'Até logo.':'Até já.';
  const fallback='Pretende comparar os dois modelos ou simular o financiamento?';
  return commercialText(previousReply)===commercialText(fallback)?'Pretende ver os passos para reservar?':fallback;
}

export function preferredCallTime(message) {
  const text=normaliseQuestion(message).trim();
  if(/\b(?:nao posso|nao consigo|nao da|nao liguem|nao quero (?:chamada|falar)|nao me liguem)\b/.test(text))return null;
  if(/^(?:[01]?\d|2[0-3])(?:[:h][0-5]\d|h)[.!]?$/u.test(text))return 'às '+text.replace(/[.!]$/,'');
  const match=/\b(?:(?:hoje|amanha|segunda(?:-feira)?|terca(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|sabado|domingo)\s+)?(?:(?:a partir d[ae]s?|depois d[ae]s?|antes d[ae]s?|as|pelas|por volta d[ae]s?)\s+)(?:[01]?\d|2[0-3])(?:[:h][0-5]\d|h)?\b|\b(?:de manha|a tarde|ao fim do dia|a noite|a qualquer hora)\b/u.exec(text);
  return match?message.slice(match.index,match.index+match[0].length).trim():null;
}

export function commercialReplyGuard(reply, text, context, turn, campaign, userTurns) {
  const guard = context.minor === false ? withoutParentReferences(reply) : reply;
  let clauses = sentences(guard).filter(sentence => sentence && !sentence.endsWith('?'));
  let question = questionParts(guard)[0];
  const replyText = normaliseQuestion(guard);
  const campaignAnswer = campaign && (campaignTopic.test(text) || campaignTopic.test(replyText) ||
    turn.campaignDiscussed || includedDelivery.test(replyText));
  if (campaignAnswer) {
    if (/\bseguro\b/.test(replyText)) {
      clauses = clauses.filter(sentence => !/\bseguro\b/.test(normaliseQuestion(sentence)));
      clauses.push(benefitAnswer(context));
      if (/\bseguro\b/.test(normaliseQuestion(question || ""))) question = "Preferes SQ4 ou SQ3?";
    }
    clauses = clauses.map(sentence => sentence.replace(/\b(?:garante|assegura|confirma) (?:a )?entrega (?:prevista )?(?:em|para) março\b/giu, 'tem entrega prevista para março'));
    const offersIn = sentence => {
      const value = normaliseQuestion(sentence);
      return benefitOptions(value).filter(option => option !== 'delivery' || includedDelivery.test(value)
        || (/\b(?:vantagem|oferta|escolh\w+)\b/.test(value) && !/\bentrega prevista\b/.test(value)));
    };
    const offerClauses = clauses.filter(sentence => offersIn(sentence).length > 0);
    const multipleOffers = new Set(offerClauses.flatMap(offersIn)).size > 1;
    const overOffer = multipleOffers && !/\b(?:uma|ou|alternativ[ao])\b/.test(replyText);
    const wantsToCombine = /\b(?:acumular|juntar|combinar|as duas|as tres|as 2|as 3)\b/.test(text);
    const preserveChoice = context.campaignBenefit && (turn.latestLocality || wantsToCombine || overOffer);
    if (overOffer || preserveChoice) {
      clauses = clauses.filter(sentence => {
        const exclusivity = /\b(?:apenas |so )?uma (?:so )?(?:vantagem|oferta)\b/.test(normaliseQuestion(sentence));
        return !offerClauses.includes(sentence) && !exclusivity;
      });
      if (/\b(?:reserva|reservar|marco)\b/.test(text + ' ' + replyText) && !clauses.some(sentence => /2[. ]?000/.test(sentence))) {
        clauses.push('A reserva de 2.000 € é deduzida ao preço ou ao montante financiado.');
      }
      clauses.push(wantsToCombine && context.campaignBenefit
        ? 'Podes escolher apenas uma vantagem. A opção indicada foi '+benefitLabels[context.campaignBenefit]+'.'
        : benefitAnswer(context));
      if (context.campaignBenefit && !context.campaignBenefitConfirmed && (turn.latestLocality || wantsToCombine)) {
        question = 'Queres manter essa opção?';
      } else if (context.campaignBenefitConfirmed && qualificationTopic(question || '') === 'benefit') question = undefined;
    }
  }

  const known = {
    locality: context.locality, payment: context.payment, licence: context.licence, age: context.minor !== undefined,
    benefit: context.campaignBenefitConfirmed, recipient: context.recipient, name: context.contactNameMissing === false
  };
  if (question && (known[qualificationTopic(question)] || similarQuestion(question, turn.questions))) question = undefined;
  const isCarConversation = userTurns.some(item => /\b(?:microcarros?|carros?|reserva|reservar|campanha|carta am|sq[34]|l6e)\b/.test(item));
  const ready = isCarConversation && context.locality && context.payment && (known.age || known.licence) &&
    (!context.minor || context.parentParticipating) && !context.blocked && !context.followUpOffered &&
    !endConversation.test(text) && !/\bnao (?:quero|posso|consigo|vou) (?:comprar|reservar|avancar|continuar)\b/.test(text);
  if (ready && !turn.followUpRequested && !wantsTestDrive(text)
      && !similarQuestion(closingQuestion, turn.questions) && (!question || qualificationTopic(question) !== 'benefit')) {
    question = closingQuestion;
  }
  return [...clauses, question].filter(Boolean).join(' ') || sentences(commercialFallback(text, context, userTurns, campaign) || '')
    .filter(sentence => !sentence.endsWith('?')).join(' ') || 'Posso continuar a ajudar-te com o próximo passo.';
}

export function commercialFollowUp(text, previous, context, userTurns) {
  if (explicitHumanRequest(text)) return 'informacao';

  const cannotProceed = /\b(?:nao (?:quero|posso|consigo|vou) (?:avancar|reservar|comprar|pagar)|nao tenho (?:possibilidades|dinheiro|apoio)|os meus pais nao|nao querem avancar|sem apoio)\b/.test(text);
  const intent = /\b(?:quero|pretendo|gostava de|vamos|vou) (?:mesmo )?(?:reservar|avancar com a reserva|avancar com a compra)\b(?! saber)/.test(text) ? 'reserve'
    : /\b(?:quero|pretendo|gostava de|vamos|vou) (?:mesmo )?(?:pedir (?:(?:o|um) )?|avancar com (?:o )?)?(?:credito|financiamento)\b/.test(text) ? 'finance'
      : previous.commercialIntent;
  if (intent === 'reserve' || intent === 'finance') context.commercialIntent = intent;
  if (cannotProceed || context.blocked || (context.minor && !context.parentParticipating)) return null;

  const zone = normaliseQuestion(context.locality || '').trim();
  const knownZone = zone && (zone === normaliseQuestion(previous.locality || '').trim()
    || userTurns.some(turn => ` ${turn.replace(/[^\p{L}\p{N}\s]/gu, ' ')} `.includes(` ${zone} `)));
  if (!knownZone || !intent || context.followUpOffered) return null;
  return intent === 'finance' ? 'financiamento' : intent === 'reserve' ? 'proposta' : null;
}

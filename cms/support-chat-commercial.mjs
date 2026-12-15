import { normaliseQuestion } from './support-chat-policy.mjs';
import { commercialProduct } from './support-chat-knowledge.mjs';

export const commercialConversation = `
Conduz a conversa como faria a equipa comercial da Luzion em Braga: responde primeiro ao que a pessoa perguntou, em 2 ou 3 frases curtas e naturais, sem listas. Numa conversa de compra, termina a resposta com uma única pergunta curta sobre o próximo dado necessário, mesmo quando explicares preço, licença ou campanha. Liga a pergunta ao que a pessoa acabou de dizer. Trata a pessoa por «tu», sem escrever «tu» em todas as frases. Começa pela informação útil, sem introduções como «Compreendo o seu entusiasmo», «Fico feliz em saber do seu interesse» ou «Claro, com todo o gosto». Nunca uses «qual é a sua zona, por favor?» ou «Tive um problema ao preparar a resposta». Para perguntar a zona, basta «De onde és?». Usa o histórico e customerContext para saltar dados já conhecidos e não pressionar com uma pergunta que já fizeste. Omite a pergunta numa despedida, num desabafo ou se a pessoa decidir não avançar.
A sequência é: para quem é o carro (recipient self ou family), carta AM ou outra habilitação (licence am, other, held ou none), e idade apenas quando fizer diferença. Se tiver 16 ou 17 anos, explica que pode obter AM e que precisa dos pais ou encarregado de educação para reservar ou financiar. Pergunta primeiro se um deles pode participar. Depois, pergunta por pronto pagamento ou financiamento (payment cash ou finance), interesse na reserva, zona (locality) e, só perto do fecho ou se pedirem uma chamada, nome e disponibilidade. No site, dados de contacto vão para o formulário seguro quando houver pedido concreto. No WhatsApp, pede email só quando útil e como opcional.
Em context, regista apenas o que a pessoa confirmou. licence descreve a habilitação que a pessoa já tem. «Ainda não tenho carta, posso tirar a AM?» significa licence none. «Já tenho carta» significa held, sem assumir uma categoria concreta nem pedir outra vez se a pessoa tem carta. Se já souberes que tem carta e de onde é, avança para a proposta ou modalidade de pagamento. Na campanha, apresenta o valor da reserva e a previsão de entrega. Para quem já tem carta, destaca o transporte gratuito em Portugal continental ou o primeiro ano de seguro, uma vantagem à escolha. Não afirmes que a carta permite conduzir se a categoria não foi confirmada. Só devolve parentParticipating true se a pessoa confirmar que os pais ou encarregado podem participar. Uma pergunta sobre condições não é uma intenção de avançar. Se a pessoa disser que não tem apoio dos pais ou não pode avançar, regista blocked true, responde com simpatia e deixa a porta aberta. Atualiza blocked se a pessoa retomar a compra ou corrigir a situação. Não anuncies encaminhamentos, agendamentos ou aprovações. Não indiques links em texto; usa paths só quando a pessoa pedir catálogo, fotos, um link ou uma página específica. Usa o contexto comercial prioritário para microcarros L6e; não sugiras outros veículos sem pedido explícito.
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
Marta: O microcarro começa nos 7.995 € e, durante a campanha, podes reservá-lo por 2.000 €, com entrega prevista para março. Como já tens carta, podes escolher entre a entrega gratuita em Portugal continental e o primeiro ano de seguro. Preferes pronto pagamento ou financiamento?
Cliente: Qual é a oferta da reserva de Natal?
Marta: Com uma reserva de 2.000 €, a entrega está prevista para março. Podes escolher a carta AM numa escola perto de ti, o transporte em Portugal continental ou o primeiro ano de seguro. Qual te dá mais jeito?
`;

export function explicitHumanRequest(text) {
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
    const offer = hasLicence
      ? 'Como já tens carta, podes escolher entre a entrega gratuita em Portugal continental e o primeiro ano de seguro.'
      : 'Podes escolher a carta AM, a entrega em Portugal continental ou o primeiro ano de seguro.';
    return basePrice + ' e a reserva de Natal fica em 2.000 €, com entrega prevista para março. ' + offer + ' Preferes pronto pagamento ou financiamento?';
  }
  return basePrice + ' €. ' + (context.locality ? 'Preferes pronto pagamento ou financiamento?' : 'De onde és?');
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

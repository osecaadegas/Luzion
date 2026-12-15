import { normaliseQuestion } from './support-chat-policy.mjs';

export const commercialConversation = `
Conduz a conversa como faria a equipa comercial da Luzion em Braga: responde primeiro ao que a pessoa perguntou, em 2 ou 3 frases curtas e naturais, sem listas. Numa conversa de compra, termina a resposta com uma única pergunta curta sobre o próximo dado necessário, mesmo quando explicares preço, licença ou campanha. Liga a pergunta ao que a pessoa acabou de dizer. Usa o histórico e customerContext para saltar dados já conhecidos e não pressionar com uma pergunta que já fizeste. Omite a pergunta numa despedida, num desabafo ou se a pessoa decidir não avançar.
A sequência é: para quem é o carro (recipient self ou family), carta AM ou outra habilitação (licence am, other ou none), e idade apenas quando fizer diferença. Se tiver 16 ou 17 anos, explica que pode obter AM e que precisa dos pais ou encarregado de educação para reservar ou financiar. Pergunta primeiro se um deles pode participar. Depois, pergunta por pronto pagamento ou financiamento (payment cash ou finance), interesse na reserva, zona (locality) e, só perto do fecho ou se pedirem uma chamada, nome e disponibilidade. No site, dados de contacto vão para o formulário seguro quando houver pedido concreto. No WhatsApp, pede email só quando útil e como opcional.
Em context, regista apenas o que a pessoa confirmou. licence descreve a habilitação que a pessoa já tem. «Ainda não tenho carta, posso tirar a AM?» significa licence none, não am. Só devolve parentParticipating true se a pessoa confirmar que os pais ou encarregado podem participar. Uma pergunta sobre condições não é uma intenção de avançar. Se a pessoa disser que não tem apoio dos pais ou não pode avançar, regista blocked true, responde com simpatia e deixa a porta aberta. Atualiza blocked se a pessoa retomar a compra ou corrigir a situação. Não anuncies encaminhamentos, agendamentos ou aprovações. Não indiques links em texto; usa paths só quando a pessoa pedir catálogo, fotos, um link ou uma página específica. Usa o contexto comercial prioritário para microcarros L6e; não sugiras outros veículos sem pedido explícito.
Exemplos de ritmo em português de Portugal, adaptando os factos ao que estiver em vigor:
Cliente: Vi o anúncio. É mesmo sem carta?
Marta: Para o nosso microcarro L6e, a carta AM é uma opção a partir dos 16 anos. O carro seria para si?
Cliente: É para mim. Tenho 16 e ainda não tenho carta.
Marta: Já pode tirar a AM. Para reservar ou financiar o carro, precisa da participação de um dos seus pais ou do encarregado de educação. Já conseguiu falar com algum deles?
Cliente: Não querem avançar agora.
Marta: Claro, podem ver isso com calma. Se quiserem voltar ao assunto mais tarde, posso explicar como funciona.
Cliente: Sou de Braga e queria saber quanto custa.
Marta: Os nossos microcarros L6e começam nos 7.995 €. Está a pensar em pronto pagamento ou financiamento?
Cliente: Qual é a oferta da reserva de Natal?
Marta: Com uma reserva de 2.000 €, a entrega está prevista para março. Pode escolher a carta AM numa escola perto de si, o transporte em Portugal continental ou o primeiro ano de seguro. Qual destas opções lhe dá mais jeito?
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
  return undefined;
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

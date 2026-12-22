import { documentState, profileOf } from './marta-triage.mjs';
import { commercialProduct } from './support-chat-knowledge.mjs';

const models = [
  { label: 'Luzion SQ3 (3 rodas)', path: '/produtos/luzion-tres-rodas/' },
  { label: 'Luzion SQ4 (4 rodas)', path: '/produtos/xiangyuan-sx-sq4/' }
];
const price = commercialProduct.basePriceEur.toLocaleString('pt-PT', { useGrouping: 'always' }).replace(/\s/g, '.') + ' €';
const licence = 'Pode conduzir os microcarros homologados L6e Luzion SQ3 e Luzion SQ4 a partir dos 16 anos com carta AM.';
const choose = 'Preferes o Luzion SQ3 de 3 rodas ou o Luzion SQ4 de 4 rodas?';
const pay = 'Pensas pagar a pronto ou financiar?';

export function directSalesReply(text, campaign, followUp, previous = '', priorProduct = '', history = '') {
  if (/\b(?:quero falar|liguem|liga-me|contactem|contacta-me|marcar test[ -]?drive|agendar test[ -]?drive)\b/.test(text)) return null;
  const docs = documentState(text, history+' '+previous.toLowerCase());
  if (/nao (?:tenho interesse|quero avancar)/.test(text))
    return {reply:'Sem problema. Quando quiseres retomar, podemos comparar as opções com calma.',links:[]};
  if (!docs && /^(?:(?:estou )?(?:so |apenas )?(?:por )?curiosidade|estou so a (?:ver|sondar)|(?:tenho |estou com )?(?:o )?orcamento apertado)[.!]*$/.test(text)
      && !/pick[ -]?up|cargo|scooter|jardinagem|relvas/.test(priorProduct+' '+history)) {
    const reply=/orcamento/.test(text)
      ? 'Faz sentido perceber primeiro os custos. Com o microcarro elétrico podes carregar em casa. Queres comparar o custo do teu percurso habitual?'
      : 'Claro, podemos explorar com calma. O SQ3 é ágil em espaços pequenos e o SQ4 tem uma condução mais próxima de um carro tradicional. Queres ver as diferenças em fotografias?';
    return {reply,links:[]};
  }
  const proof = 'A financeira pede os 3 últimos recibos de vencimento ou um comprovativo de pensão, além do comprovativo de vínculo laboral.';
  if(docs==='invalid' && /recibos verdes/.test(text))return {reply:'Para rendimentos de trabalho independente, a equipa terá de confirmar os comprovativos aceites pela financeira. Não envie documentos nem NIF neste chat. Pretende que a equipa confirme quais os comprovativos necessários?',links:[]};
  if (docs && docs !== 'ready' && !/pronto pagamento/.test(text)) {
    const close = 'O crédito só pode avançar com essa documentação. Podemos retomar quando tiver os comprovativos ou se preferir pagar a pronto.';
    const reply = docs === 'blocked' ? 'Percebo que seja difícil reunir tudo. ' + (previous.includes(proof) ? '' : proof + ' ') + close
      : (docs === 'invalid' ? 'Percebo a dúvida. Uma fatura ou um recibo de renda não substitui um recibo de vencimento. ' : '') + proof + '\nA equipa acompanha o processo e trata do pedido de análise junto da financeira; o envio dos documentos será pelo processo seguro indicado pela equipa.\nConsegues reunir esses comprovativos?';
    return {reply: reply === previous ? 'Ficamos por aqui por agora. Quando for oportuno, retomamos a conversa.' : reply, links:[]};
  }
  const profile = profileOf(text) || profileOf(history);
  const intro = /chuva|frio|dificuldade|dependo|custa-me|estou farto|nao aguento|gasto muito/.test(text)
    ? 'Percebo que ' + (/chuva|frio/.test(text) ? 'andar à chuva ou ao frio seja difícil.' : /gasto muito/.test(text) ? 'esses custos pesem no orçamento.' : 'isso complique o teu dia a dia.') + ' ' : '';
  const answer = (reply, links = []) => previous.startsWith(reply) || previous === intro + reply
    ? { reply: 'Queres ver como funciona a reserva ou fazer uma simulação de financiamento?', links: [] }
    : { reply: (reply.startsWith('Não, o nosso horário') ? '' : intro) + reply, links };
  if (/\bsabados?\b/.test(text)) {
    if (/\b(?:so|apenas|unicamente|unico|exclusivamente|nao consigo durante a semana)\b/.test(text))
      return answer('Ao sábado não temos horário fixo aberto ao público, mas é possível agendar uma visita ou test drive por marcação em Ferreiros, Braga. A equipa de Braga terá de confirmar a disponibilidade. Que sábado e horário lhe dão jeito?');
    return answer('De segunda a sexta-feira estamos abertos das 08h às 19h. Ao sábado não temos horário fixo aberto ao público, mas é possível agendar uma visita ou test drive por marcação, sujeita à confirmação da equipa de Braga.');
  }
  if (/\b(?:pick[ -]?up|carga|scooters?|motas?|jardinagem|relvas|retroescavadora|triciclo de lazer|auto[ -]?estrada)\b/.test(text)) return null;
  const car = /\b(?:carros?|micro[ -]?carros?|viaturas?|sq ?[34])\b/.test(text);
  if (!car && /\b(?:pick[ -]?up|carga|scooters?|motas?|jardinagem|relvas|retroescavadora)\b/.test(priorProduct)) return null;
  if (/\b(?:quero|pretendo|gostava de) (?:reservar|comprar|avancar com (?:a )?reserva|marcar uma visita|uma simulacao|pedir uma simulacao)\b/.test(text)) return null;
  if (/\b(?:financiamento|financiar|prestacoes|mensalidades|credito)\b/.test(text) && !/recus|reserva|campanha|indisponivel|prazo acordado|quero (?:pedir |uma )?simulacao|cancelar|devol/.test(text) && !followUp && !/preco|valor/.test(text))
    return answer('Para os microcarros, a prestação indicativa é de 120 € a 150 €/mês, conforme a entrada e o prazo, sujeita a aprovação. Queres fazer uma simulação?');
  const finance = /\b(?:credito|indisponivel|financiamento|recusad[oa]|devolucao|reembolso|cancelar)\b/.test(text);
  const am = /\b(?:carta|am|licenca|escola|inscricao|exames?|provas?|aulas|reprov\w*)\b/.test(text);
  const delivery = /\b(?:entrega|transporte|portes|madeira|acores)\b/.test(text);
  const offer = /\b(?:campanha|natal|oferta|oferec\w*|gratis|gratuit[ao]|pagam|inscricao antecipada)\b/.test(text);
  const photos = /\b(?:fotos?|fotografias?|imagens?|interior|caracteristicas|especificacoes|fichas? tecnicas?|detalhes dos? (?:carros?|modelos?))\b/.test(text);
  const asksPrice = /\b(?:valor|preco|precos|quanto custa[m]?|quanto fica)\b/.test(text)
    && !/\b(?:cor|cores|jantes|sem iva|empresa|pecas|prestacao|mensalidade|seguro|reparacao)\b/.test(text);
  const known = /\b(?:sq ?[34]|[34] rodas)\b/.test(text) || (!car && /\b(?:sq ?[34]|[34] rodas)\b/.test(priorProduct));
  if (/diferenc|comparar|melhor para/.test(text) && /sq ?[34]|rodas|modelos/.test(text+' '+priorProduct)) {
    return answer('O Luzion SQ3 (3 rodas) é ágil na cidade e fácil de estacionar em espaços pequenos. O Luzion SQ4 (4 rodas) oferece mais estabilidade e uma condução mais próxima de um automóvel tradicional. Ambos são 100% elétricos, desde '+price+' com IVA incluído, e permitem conduzir com carta AM a partir dos 16 anos.',models);
  }
  if (campaign && /(?:400|oferta|carta|beneficio)/.test(text) && /dinheiro|numerario|converter/.test(text))
    return answer('Não. Os 400 € são o limite pago à escola pela formação e primeira tentativa da AM. A oferta não se converte em dinheiro nem se acumula com a entrega.');
  if (campaign && /segunda tentativa|2\.?[aª]? tentativa|reprovar|chumbar/.test(text))
    return answer('A oferta cobre a primeira apresentação a cada prova obrigatória. A segunda tentativa e as aulas extra ficam a seu cargo.');
  if (campaign && /acores|madeira|ilhas/.test(text) && (delivery || followUp)) return answer('A entrega gratuita da campanha aplica-se apenas em Portugal Continental, numa única entrega após conclusão da compra, para quem já tem título válido.');
  const closing = !known ? 'Prefere o Luzion SQ3 de 3 rodas ou o Luzion SQ4 de 4 rodas para comprar a pronto ou financiar?' : !/\b(?:a pronto|pronto pagamento|quero financiar)\b/.test(text) ? pay : 'Quer avançar com a reserva?';
  if (campaign && ((offer && (am || delivery || /\b(?:campanha|natal|oferta)\b/.test(text))) || (followUp && (am || delivery || finance || /\b(?:reserva|seguro|limite|unidades)\b/.test(text))) || (finance && /reserv|recus|devol|indisponivel/.test(text)))) {
    const parts = followUp && !offer && !/limite|unidades|reserva/.test(text) ? [] : ['A campanha de Natal vai de 15/12/2026 a 15/01/2027 ou até esgotar o lote inicial de 12 SQ4 e 2 SQ3. Para consumidores, uma unidade por pessoa e por modelo no próximo lote. Os 2.000 € são um adiantamento descontado no preço total, sem natureza de sinal.'];
    if (/seguro/.test(text)) parts.push('O seguro não está incluído.');
    if (finance || /campanha|natal/.test(text)) parts.push('Podes reservar sem aprovação prévia do crédito. Se for recusado ou ficar indisponível até ao prazo acordado, podes pagar de outra forma ou cancelar e receber os 2.000 € na íntegra. Só se pediste e autorizaste por escrito a inscrição antecipada se deduz o custo efetivamente pago e irrecuperável da escola, até ao valor autorizado, no máximo 400 €.');
    if (!finance || offer || delivery || /inscricao antecipada/.test(text)) {
      parts.push('Se ainda não tens carta AM e és elegível, pagamos até 400 € com IVA diretamente à escola indicada na ficha de reserva.');
      if (am || (!finance && !delivery)) parts.push('Inclui inscrição, formação obrigatória, primeira tentativa de cada prova e emissão inicial do título quando prevista no pacote. Exames médicos, documentos pessoais, deslocações, aulas extra e novas tentativas ficam a teu cargo. Podes esperar pela compra ou pedir inscrição antecipada com orçamento e autorização escrita separada.');
      parts.push('Se já tens título válido em Portugal para o modelo, oferecemos uma única entrega normal gratuita após a conclusão da compra, apenas em Portugal Continental. As ofertas não se acumulam nem se convertem em dinheiro.');
    }
    const next = finance && !offer ? 'Queres fazer uma simulação de financiamento?' : closing;
    return answer([...parts, next].join('\n\n'), photos ? models : []);
  }
  if (/\b(?:empresa|quinta|obras?|manutencao)\b/.test(text) && !car) return null;
  if (photos || (asksPrice && !known && (car || (!am && !delivery && !priorProduct)) && !/sem iva/.test(text)))
  {
    const use = profile === 'família' ? 'A cabine protege da chuva e do frio e dá mais independência nas deslocações.'
      : profile === 'deslocações diárias' ? 'Podes carregar em casa numa tomada adequada e comparar a poupança com o teu percurso habitual.' : '';
    const question = profile ? 'Quantos quilómetros fazem por dia?' : 'Que uso pensas dar ao carro?';
    return answer([use, asksPrice && 'O Luzion SQ3 (3 rodas) e o Luzion SQ4 (4 rodas) começam ambos nos ' + price + ' com IVA incluído.', photos && 'Aqui tens as fotos e as fichas dos dois modelos.', licence, asksPrice && 'Podes pagar a pronto ou financiar por cerca de 120 € a 150 €/mês, conforme a entrada e o prazo, sujeito a aprovação.', question].filter(Boolean).join(' '), models);
  }
  if ((am || /\bhomologacao\b/.test(text)) && !/\b(?:teste|test[ -]?drive|suspensa|apreendida|cassada|categoria b|carta b|renovar|perdi|roubada|inibido|taxa)\b/.test(text)) {
    if (/\b(?:tenho|fiz) (?:16|17) anos\b/.test(text))
      return answer(licence + ' Para reservar ou financiar, precisas de envolver um dos teus pais ou o encarregado de educação. Já falaste com eles?');
    const school = /\bonde\b/.test(text) ? 'Podes tirar a AM numa escola de condução que dê formação nessa categoria.' : licence;
    return answer(school + ' ' + (known ? pay : choose));
  }
  return null;
}

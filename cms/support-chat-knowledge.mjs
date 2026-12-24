// Seleção revista do manual operacional "Base de Conhecimento Viva" (11-12-2026).
// Estas notas não substituem o catálogo publicado, a informação legal oficial
// ou a confirmação individual de condições comerciais pela equipa.
export const serviceGuidance = Object.freeze([
  {
    topic: 'Visitas e test drives',
    guidance: 'A visita ao espaço de Braga e o test drive são combinados com a equipa. A data, o modelo e a disponibilidade são confirmados antes da visita.'
  },
  {
    topic: 'Entregas',
    guidance: 'Para entregas em Portugal continental, ilhas ou destinos europeus terrestres, a equipa verifica o destino, a viabilidade, o custo e o prazo. Não confirmar envio, preço ou data antes dessa verificação.'
  },
  {
    topic: 'Carregamento sem garagem',
    guidance: 'Perguntar onde o cliente pretende carregar. A equipa confirma a bateria, o carregador e as opções compatíveis com o modelo pretendido. Não prometer uma bateria removível ou uma configuração que não conste do catálogo publicado.'
  },
  {
    topic: 'Inscrição antecipada na carta AM',
    guidance: 'Existe um pedido de autorização separado da reserva para o cliente que queira consultar a possibilidade de iniciar a inscrição enquanto aguarda a viatura. A equipa confirma as condições e, se aplicável, fornece o formulário para preencher e assinar. Não garantir a habilitação nem o início da inscrição.'
  },
  {
    topic: 'Assistência e peças',
    guidance: 'A equipa confirma a assistência, as peças e as condições de garantia aplicáveis ao produto e à compra. Em caso de avaria, encaminhar para assistência sem diagnosticar no chat nem prometer cobertura.'
  }
]);

// Disponibilidade confirmada pela equipa Luzion. Mantida separada das fichas
// técnicas do fabricante, que podem continuar a documentar versões não vendidas.
export const supportProductAvailability = Object.freeze({
  'corta-relvas-amd': Object.freeze({
    model: 'AMD-R120',
    cuttingWidth: '1.200 mm (1,20 m)',
    availableVariants: ['AMD-R120 — largura de corte de 1,20 m'],
    unavailableVariants: ['AMD-R80 — 0,80 m (indisponível)', 'AMD-R100 — 1,00 m (indisponível)'],
    availability: 'Só está disponível a versão AMD-R120, com 1,20 m de largura de corte. AMD-R80 (0,80 m) e AMD-R100 (1,00 m) não estão disponíveis.'
  })
});

// Referência de atendimento revista a partir de Marta_Luzion_Base_Conhecimento.txt
// (15-12-2026). Os termos da campanha estão assinalados como minuta no admin:
// não são uma confirmação de disponibilidade, elegibilidade ou contrato.
export const campaignReference = Object.freeze({
  source: 'Condições comerciais comunicadas pela Luzion em 15-12-2026; confirmar os termos escritos antes da reserva',
  basePriceEur: 7995,
  indicativeMonthlyEur: [120, 150],
  period: '15/12/2026 a 15/01/2027',
  territory: 'Entrega normal numa única viagem apenas em Portugal Continental após conclusão da compra, para quem tem título válido para o modelo.',
  models: 'SQ4 e SQ3; 12 SQ4 e 2 SQ3 são limites iniciais da campanha, não stock atual. Até esgotar o lote, uma unidade por pessoa por modelo',
  benefits: 'Uma vantagem não cumulativa e não convertível em dinheiro: para quem ainda não tem AM, carta AM até 400 € com impostos incluídos pagos diretamente à escola, ou entrega gratuita apenas em Portugal Continental para quem já tem título válido para o modelo. A carta cobre inscrição, formação obrigatória prevista no pacote, primeira apresentação a cada prova obrigatória e emissão inicial do título quando prevista no pacote, na escola indicada e aceite na ficha. Exames médicos, documentos, deslocações, aulas facultativas e segunda tentativa ficam a cargo do cliente.',
  reservation: 'Reserva de consumidores de 2.000 € como adiantamento sem natureza de sinal para o próximo lote, sujeita a stock, deduzida ao preço da viatura ou ao montante financiado. Nunca pedir pagamento no chat. Para a AM, o cliente pode esperar pela conclusão da compra ou pedir inscrição antecipada com orçamento e autorização escrita em separado, com custo máximo irrecuperável até 400 €.',
  licence: 'Os microcarros Luzion L6e homologados na UE podem ser conduzidos em Portugal com carta AM a partir dos 16 anos. Para menores, a reserva e o financiamento exigem a participação dos pais ou encarregado de educação. Uma carta suspensa ou restrita exige avaliação individual; não dizer que se conduz sem carta.',
  financing: 'Usar o preço publicado de cada modelo no catálogo; pronto pagamento ou financiamento. Prestação indicativa de cerca de 120 € a 150 € por mês, dependente de prazo, entrada e aprovação da entidade financeira. Não garantir aprovação ou uma prestação exata.',
  cancellation: 'O prazo e as condições de financiamento constam da ficha de reserva. A reserva não depende da aprovação do crédito. Se o crédito for recusado ou indisponível até ao prazo acordado, o cliente pode escolher outra forma de pagamento ou cancelar com devolução integral dos 2.000 €, salvo a exceção seguinte. Se autorizou por escrito a inscrição antecipada, só se pode deduzir o custo efetivamente pago à escola e irrecuperável, até ao menor dos limites autorizado e de 400 €.',
  delivery: 'Próximo lote sujeito a disponibilidade. Confirma a configuração e a data na ficha de reserva. Não prometas data de entrega.',
});

export const commercialProduct = Object.freeze({
  vehicle: 'Microcarro Luzion 100% elétrico, 2 lugares, 45 km/h e autonomia anunciada até 100 km na configuração Luzion.',
  licence: 'A versão L6e homologada na UE circula na via pública em Portugal e pode ser conduzida com carta AM a partir dos 16 anos.',
  basePriceEur: campaignReference.basePriceEur,
  payment: 'Pronto pagamento ou financiamento sujeito a aprovação.',
  indicativeMonthlyEur: campaignReference.indicativeMonthlyEur,
  monthlyConditions: 'Prestação indicativa dependente da entrada, prazo e aprovação. Nunca é uma proposta contratual.'
});

export function currentCampaignReference(now = new Date()) {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return day >= '2026-12-15' && day <= '2027-01-15' ? campaignReference : null;
}

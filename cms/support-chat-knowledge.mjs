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
  territory: 'Portugal continental; a venda normal pode ser analisada para outros destinos',
  models: 'SQ4 e SQ3; 12 SQ4 e 2 SQ3 são limites iniciais da campanha, não stock atual',
  benefits: 'Uma vantagem à escolha por viatura: pagamento da licença AM numa escola de condução próxima, transporte gratuito em Portugal continental ou primeiro ano de seguro automóvel incluído. A equipa confirma elegibilidade, limites e condições por escrito antes da reserva; as vantagens não se acumulam.',
  reservation: 'Reserva de referência de 2.000 € para entrega prevista em março de 2027, sujeita à confirmação escrita da configuração, disponibilidade, condições e data. Nunca pedir pagamento no chat.',
  licence: 'Os microcarros Luzion L6e homologados na UE podem ser conduzidos em Portugal com carta AM a partir dos 16 anos. Para menores, a reserva e o financiamento exigem a participação dos pais ou encarregado de educação. Uma carta suspensa ou restrita exige avaliação individual; não dizer que se conduz sem carta.',
  financing: 'Preço base de referência de 7.995 €; pronto pagamento ou financiamento. Prestação indicativa de cerca de 120 € a 150 € por mês, dependente de prazo, entrada e aprovação da entidade financeira. Não garantir aprovação ou uma prestação exata.',
  cancellation: 'Desistências, crédito recusado, reprovação, devoluções e direitos legais dependem do caso e dos documentos. Não calcular deduções ou decidir no chat; encaminhar para a equipa.',
  delivery: 'A entrega em março é uma previsão da campanha, não uma data garantida. Configuração, transporte e data são confirmados pela equipa na ficha de reserva.'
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

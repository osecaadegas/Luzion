// The only text that can reach the assistant from this feature. CRM reviewers
// choose one of these behaviours, never the prompt or a raw customer message.
export const styles = Object.freeze({
  direct: ['Boa resposta · esclarecer primeiro', 'Responde diretamente à dúvida e termina com uma pergunta curta só se for útil.'],
  empathy: ['Boa resposta · mostrar empatia', 'Reconhece a preocupação concreta do cliente com palavras tuas. Explica de seguida o que pode ser feito, sem promessas.'],
  context: ['Regra · usar o contexto', 'Considera as correções mais recentes do cliente e adapta a resposta ao que já ficou claro.'],
  close: ['Regra · propor o próximo passo', 'Se houver interesse, propõe um único próximo passo. Se a conversa terminou, despede-te sem insistir.'],
  avoid_loop: ['Evitar · repetir perguntas', 'Evita repetir perguntas já respondidas. Se o cliente não percebeu, explica a mesma ideia por palavras mais simples.'],
  avoid_handoff: ['Evitar · repetir encaminhamentos', 'Evita repetir que a equipa vai contactar o cliente. Responde à dúvida atual com os dados disponíveis.'],
  avoid_external: ['Evitar · remeter para outra aplicação', 'Evita instruções para copiar a conversa para outra aplicação ou IA. Ajuda diretamente, passo a passo.']
});

export const topics = Object.freeze({
  entrega_carta_am: 'Entrega e carta AM',
  oferta_campanha: 'Oferta de campanha',
  preco: 'Preço',
  financiamento: 'Financiamento',
  escolha_modelo: 'Escolha do modelo',
  outro: 'Geral'
});

export const failures = Object.freeze({
  nao_respondeu_pergunta: 'Não respondeu à pergunta',
  repetiu_encaminhamento: 'Repetiu o encaminhamento',
  ignorou_contexto_cliente: 'Ignorou o contexto do cliente',
  matou_conversa_no_fecho: 'Perdeu a oportunidade de avançar',
  pediu_ajuda_externa_confusa: 'Pediu ajuda noutra aplicação',
  atencao_humana: 'Precisou de atenção humana',
  outro: 'Outro motivo'
});

export const events = Object.freeze({
  takeover:'Conversa assumida',
  detected:'Possível falha detetada',
  reply:'Resposta da equipa',
  flag:'Sinalização manual'
});

export function learningMessage(error) {
  if (['PGRST202','PGRST205','42P01','42883'].includes(error?.code))
    return 'A aprendizagem da Marta ainda não está configurada. O atendimento continua disponível.';
  if (error?.code === '42501') return 'A tua conta não tem acesso a esta intervenção.';
  if (error?.code === 'P0001') return 'Este registo foi alterado ou já não está disponível. Atualiza a lista.';
  return 'Não foi possível consultar ou guardar este registo. Tenta novamente.';
}

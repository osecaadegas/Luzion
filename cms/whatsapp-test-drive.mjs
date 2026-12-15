const clean = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

export function wantsTestDriveForm(answer) {
  return answer?.handoff?.type === 'test-drive';
}

export function testDriveFlowMessage(flowId, inboundId) {
  if (!/^\d{5,30}$/.test(flowId || '')) throw new Error('Identificador do formulário WhatsApp inválido.');
  return {
    messaging_product: 'whatsapp', type: 'interactive',
    interactive: {
      type: 'flow', body: { text: 'Vamos preparar o seu test drive. Indique o modelo, a data e o horário pretendidos; a equipa Luzion confirmará a disponibilidade.' },
      action: { name: 'flow', parameters: {
        flow_message_version: '3', flow_id: flowId, flow_cta: 'Agendar test drive',
        flow_token: 'luzion_test_drive:' + inboundId,
        flow_action: 'navigate', flow_action_payload: { screen: 'TEST_DRIVE' }
      } }
    }
  };
}

export function testDriveSubmission(message) {
  const reply = message?.type === 'interactive' && message.interactive?.type === 'nfm_reply'
    ? message.interactive.nfm_reply : null;
  if (!reply) return null;
  let data;
  try { data = typeof reply.response_json === 'string' ? JSON.parse(reply.response_json) : reply.response_json; }
  catch { return null; }
  if (!data || typeof data !== 'object' || Array.isArray(data)
    || !/^luzion_test_drive:[\w.-]{1,512}$/.test(data.flow_token || '')) return null;
  const name = clean(data.name, 120);
  const product = clean(data.product, 120);
  const date = clean(data.date, 10);
  const period = clean(data.period, 20);
  const note = clean(data.note, 500);
  if (!name || !product || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || !['manha', 'tarde', 'sem_preferencia'].includes(period)) return null;
  const timestamp = Date.parse(date + 'T12:00:00Z');
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) return null;
  return { name, product, date, period, note };
}

export function testDriveSummary({ product, date, period, note }) {
  const timing = { manha: 'manhã', tarde: 'tarde', sem_preferencia: 'sem preferência' }[period];
  return ('Pedido de test drive: ' + product + '. Data preferida: ' + date + '; horário: ' + timing + '.' + (note ? ' Nota: ' + note : '')).slice(0, 500);
}

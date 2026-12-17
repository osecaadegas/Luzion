import {metrics,count,money,section} from '../relatorios/summary.js';

// Um parceiro pode ter uma campanha ou um produto que já não consta da lista
// visível para este cargo. Editar o código não deve desfazer essa associação.
export function referenceOptions(records,empty,currentId,currentLabel='Manter associação atual') {
  const choices={'':empty,...Object.fromEntries(records.map(item=>[item.id,item.name]))};
  if(currentId && !Object.hasOwn(choices,currentId))choices[currentId]=currentLabel;
  return choices;
}

export async function partnerPerformance(db,filters) {
  let response=await db.rpc('cms_partner_performance',filters);
  // Durante a atualização mantém os dados originais. Uma recusa de acesso nunca dispara outro pedido.
  if(['PGRST202','42883'].includes(response.error?.code))response=await db.rpc('cms_affiliate_report',filters);
  if(response.error || !Array.isArray(response.data?.affiliates))throw Error('Não foi possível carregar os parceiros. Verifique o acesso e tente novamente.');
  return response.data;
}

export function partnerSummary(ui,parent,data,{show,selectPartner}) {
  const {element,makeTable,row,button,done}=ui;
  metrics(parent,[
    ['link','Parceiros ativos',count(data.affiliates.filter(item=>item.enabled).length)],
    ['users','Contactos confirmados',count(data.leads)],
    ['box','Vendas concluídas',count(data.sales)],
    ['receipt','Comissões do período',money(data.periodCommissions)]
  ]);
  const layout=element('div',null,parent);
  layout.className='partner-overview';
  const conversion=section(layout,'Conversão de referências');
  const funnel=element('dl',null,conversion);
  funnel.className='partner-funnel';
  const steps=[['Visitas',data.clicks],['Contactos confirmados',data.leads],['Qualificados',data.qualified],
    ['Pedidos de financiamento',data.finance],['Vendas',data.sales]];
  for(const [label,value] of steps) {
    const line=element('div',null,funnel);
    element('dt',label,line);
    element('dd',count(value),line);
  }
  element('small','Cada etapa conta os eventos do período. Uma venda pode resultar de um contacto anterior.',conversion);
  const commissions=section(layout,'Comissões','partner-balances');
  element('small','Saldos acumulados, independentemente do período.',commissions);
  const amounts=element('dl',null,commissions);
  const balances=[['pending','Pendentes de aprovação'],['approved','Aprovadas por pagar'],['scheduled','Agendadas'],
    ['paid','Pagas'],['recoveries','Estornos por compensar']];
  for(const [key,label] of balances) {
    element('dt',label,amounts).dataset.stage=key;
    element('dd',money(data[key]),amounts);
  }
  button('Ver comissões',commissions,()=>show('commissions'));
  button('Ver pagamentos',commissions,()=>show('payments'),true);
  if(!data.partnerRanking)return;
  const details=section(parent,'Desempenho por parceiro','partner-ranking');
  if(!data.partnerRanking.length) {
    element('p','Sem parceiros para apresentar.',details);
    return;
  }
  const table=makeTable(['Parceiro','Códigos','Contactos','Vendas','Comissões','Ações'],details);
  for(const item of data.partnerRanking) {
    const tr=row(table,[item.label,'',count(item.leads),count(item.sales),money(item.commissions)]);
    const codes=tr.cells[1];
    if(!item.codes.length)codes.textContent='Sem códigos';
    for(const code of item.codes) {
      const copy=button(code,codes,async()=>{
        await navigator.clipboard.writeText(code);
        done('Código copiado.');
      });
      copy.className='quiet';
      copy.title='Copiar código '+code;
      copy.setAttribute('aria-label',copy.title);
    }
    const action=element('td',null,tr);
    button(data.affiliates.length===1?'Ver vendas':'Ver detalhes',action,()=>{
      if(data.affiliates.length===1)show('commissions');
      else return selectPartner(item.id);
    });
  }
}

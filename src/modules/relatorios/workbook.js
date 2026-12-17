import {channelLabel,fundingStages,share} from './data.js';

export function buildReportWorkbook(Excel,{data,applied,goal}) {
  const book=new Excel.Workbook();
  function sheet(name,headers,rows,formats=[]) {
    const ws=book.addWorksheet(name,{views:[{state:'frozen',ySplit:1}]});
    ws.addRows([headers,...rows]);
    ws.getRow(1).font={bold:true};
    headers.forEach((title,i)=>{
      const col=ws.getColumn(i+1);
      col.width=Math.max(title.length+3,i===0?32:21);
      if(formats[i])col.numFmt=formats[i];
    });
    ws.autoFilter={from:{row:1,column:1},to:{row:1,column:headers.length}};
    return ws;
  }
  const eur='#,##0.00 "€"',ratio='0.0%';
  const metrics=[
    ...applied,['Receita sem IVA',data.net,eur],['Receita com IVA',data.gross,eur],['Lucro bruto',data.profit,eur],
    ['Margem bruta',share(data.profit,data.net),ratio],['Unidades vendidas',data.units],['Meta mensal',goal],
    ['Vendas por liquidar',data.pendingSales],['Novos contactos',data.newLeads],['Convertidos',data.converted],
    ['Conversão',share(data.converted,data.newLeads),ratio],['Contactos ativos',data.activeLeads],
    ['Stock disponível',data.stock],['Encomendas pendentes',data.pendingOrders],['Vendas de parceiros',data.affiliateSales],
    ['Comissões em aberto',data.commissions,eur]
  ].filter(([,value])=>value!=null);
  const summary=sheet('Resumo',['Indicador','Valor'],metrics.map(([label,value])=>[label,value]));
  metrics.forEach(([, ,format],index)=>{if(format)summary.getCell(index+2,2).numFmt=format;});
  sheet('Evolução',['Dia','Unidades','Receita sem IVA'],data.daily.map(x=>[x.day,x.units,x.revenue]),[null,null,eur]);
  function performance(name,label,items) {
    sheet(name,[label,'Unidades','Receita sem IVA','Lucro bruto','Margem'],
      items.map(x=>[x.label,x.units,x.revenue,x.profit,share(x.profit,x.revenue)]),[null,null,eur,eur,ratio]);
  }
  if(data.byProduct)performance('Modelos','Modelo',data.byProduct);
  else sheet('Modelos',['Modelo','Unidades'],data.models.map(x=>[x.label,x.units]));
  if(data.byEmployee)performance('Comerciais','Comercial',data.byEmployee);
  if(data.byChannel)sheet('Canais',['Canal','Unidades','Receita sem IVA'],data.byChannel.map(x=>[channelLabel(x.label),x.units,x.revenue]),[null,null,eur]);
  if(data.financing)sheet('Financiamento',['Estado','Vendas'],Object.entries(fundingStages).map(([id,label])=>[label,data.financing[id] ?? 0]));
  sheet('Origens',['Origem','Contactos'],data.sources.map(x=>[channelLabel(x.label),x.value]));
  return book;
}

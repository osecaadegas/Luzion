import { incomingOrders,receivableStates } from '../encomendas/receipts.js';
import { formatDay,lisbonDateTime } from '../../../cms/admin.ui.mjs';

export function incomingStock(ui,panel,kpi,render) {
  const {db,element,field,row,button,makeTable,openOrder}=ui;
  const transit=field(panel,'Estado','','text',{'':'Todos',ordered:'Encomendado',transit:'Em trânsito',processing:'Em processamento'});
  const body=element('div',null,panel);
  let orders=[],version=0;
  function showOrders() {
    body.replaceChildren();
    const active=orders.filter(order=>{
      const state=order.status==='processing'?'processing':['shipped','customs'].includes(order.status)?'transit':'ordered';
      return (order.pendingVehicles||order.pendingParts) && (!transit.value || state===transit.value);
    });
    if(!active.length){element('p','Sem material a receber neste estado.',body);return;}
    const table=makeTable(['Encomenda','Fornecedor','Material por receber','Veículos','Peças','Estado','Chegada prevista','Ações'],body);
    for(const order of active){
      const material=[...order.vehicleLines,...order.partLines].filter(line=>line.pending)
        .map(line=>line.pending+' × '+(line.snapshot.model || line.snapshot.name));
      const canReceive=receivableStates.includes(order.status);
      const state=order.status==='processing'?'Em processamento':order.status==='customs'?'Na alfândega':canReceive?'Em trânsito':'Encomendado';
      const entry=row(table,[order.number,order.supplier_snapshot.name,material.join(', '),order.pendingVehicles,
        order.pendingParts,state,formatDay(order.expected_date)]);
      button(canReceive?'Dar entrada':'Abrir encomenda',element('td',null,entry),()=>openOrder(order.id,canReceive));
    }
  }
  async function load() {
    const current=++version;
    body.textContent='A calcular as quantidades por receber…';transit.disabled=true;
    try {
      const items=await incomingOrders(db);
      if(!panel.isConnected||current!==version)return;
      orders=items;
      kpi.textContent=String(orders.reduce((sum,o)=>sum+o.pendingVehicles,0));
      const pending=new Map();
      for(const order of orders)for(const line of order.vehicleLines){
        const id=line.snapshot.product_id;
        if(id)pending.set(id,(pending.get(id)||0)+line.pending);
      }
      render(pending);
      transit.disabled=false;transit.onchange=showOrders;
      showOrders();
    }catch{
      if(!panel.isConnected||current!==version)return;
      kpi.textContent='—';
      body.textContent='Não foi possível calcular o material por receber.';
      button('Tentar novamente',body,load);
    }
  }
  void load();
}

export function stockTabs(ui,nav,views,initial,parts) {
  const tabs=new Map();
  function show(key,track=true,load=true) {
    for(const [name,{button,node}] of tabs){
      node.hidden=key!==name;
      if(name===key)button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    }
    if(track)ui.onStockRoute?.({separador:key==='produtos'?'':key});
    if(load)views[key]?.[2]?.();
  }
  nav.className='workspace-tabs lz-stock-tabs';
  nav.setAttribute('aria-label','Gestão de stock');
  for(const [key,[title,node]] of Object.entries(views)){
    tabs.set(key,{button:ui.button(title,nav,()=>show(key)),node});
  }
  if(parts)ui.button('Peças',nav,parts);
  show(tabs.has(initial)?initial:'produtos',false);
  return show;
}

export function stockMovements(ui,parent,products,canProcure) {
  const {element,button,field,db,row,makeTable}=ui;
  const selector=field(parent,'Produto','','text',{'':'Todos os produtos',...Object.fromEntries(products.map(p=>[p.id,p.name]))});
  const names=new Map(products.map(p=>[p.id,p.name]));
  const body=element('div',null,parent);
  let version=0;
  async function load(page=0){
    const current=++version;
    body.textContent='A carregar movimentos…';
    try {
      let operation=db.from('cms_stock_history').select('product_id,before_quantity,after_quantity,sale_id,reason,order_id,occurred_at',{count:'exact'})
        .order('occurred_at',{ascending:false}).order('id',{ascending:false}).range(page*25,page*25+24);
      if(selector.value)operation=operation.eq('product_id',selector.value);
      const {data,error,count}=await operation;
      if(error)throw error;
      if(current!==version||!parent.isConnected)return;
      body.replaceChildren();
      if(!data.length){element('p','Ainda não existem movimentos neste filtro.',body);return;}
      const table=makeTable(['Data','Produto','Operação','Motivo','Antes','Depois','Ações'],body);
      for(const entry of data) {
        const tr=row(table,[lisbonDateTime.format(new Date(entry.occurred_at)),names.get(entry.product_id) || entry.product_id,
          entry.sale_id?'Venda':entry.order_id?'Receção':'Acerto',entry.reason || '—',entry.before_quantity??'—',entry.after_quantity??'—',null]);
        if(entry.order_id && canProcure)button('Ver encomenda',tr.cells[6],()=>ui.openOrder(entry.order_id));
      }
      if(page>0)button('Anterior',body,()=>load(page-1));
      if(count>(page+1)*25)button('Seguinte',body,()=>load(page+1));
    } catch {
      if(current!==version||!parent.isConnected)return;
      body.textContent='Não foi possível carregar os movimentos.';
      button('Tentar novamente',body,()=>load(page));
    }
  }
  selector.onchange=()=>load();
  return id=>{selector.value=id || '';return load();};
}

export function stockPreview(ui,node,{product,held,available,variants,byCombination,incoming,price,cost,image,edit,movements,returnToProduct}){
  const {element,button}=ui;
  node.hidden=false;
  node.replaceChildren();
  element('h2',product.name,node);
  const identity=element('div',null,node);
  identity.className='lz-stock-identity';
  const picture=image.cloneNode();
  picture.loading='eager';
  picture.addEventListener('error',()=>{picture.src='/assets/site/product-fallback.svg';},{once:true});
  if(!image.complete)image.addEventListener('load',()=>{if(picture.isConnected)picture.src=image.src;},{once:true});
  identity.append(picture);
  const summary=element('div',null,identity);
  if(product.sku)element('small','Ref. '+product.sku,summary);
  element('strong',available==null?'Stock por confirmar':available+' disponíveis',summary);
  element('span',held+' reservadas',summary);
  if(incoming!=null)element('span',incoming+' a receber',summary);
  if(variants.length)element('h3','Disponível por configuração',node);
  const details=element('dl',null,node);
  for(const item of variants){
    element('dt',[item.exterior,item.interior].filter(Boolean).join(' / ') || 'Sem combinação',details);
    element('dd',item.stock_quantity-(byCombination.get(item.id)||0),details);
  }
  for(const [label,value] of [['Preço de venda com IVA',price],['Custo unitário sem IVA',cost]]){
    element('dt',label,details);element('dd',value,details);
  }
  button('Gerir unidades',node,edit,true);
  button('Ver movimentos',node,movements);
  button('Voltar à lista',node,returnToProduct).className='lz-stock-cta';
}

import { analyticsPeriod } from './admin.analytics.mjs';
import { downloadFile,formatDay,lisbonDateTime,loadLibrary,readPreference,writePreference,VAT_RATE,vatAmount,withVat,productNetPrice,productGrossPrice } from './admin.ui.mjs';
import { inventoryWorkbook } from './admin.procurement-xlsx.mjs';
import { studioCover } from '/assets/site/product-studio.mjs';

const money=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
const count=new Intl.NumberFormat('pt-PT',{maximumFractionDigits:1});
const percent=new Intl.NumberFormat('pt-PT',{style:'percent',maximumFractionDigits:1});
const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'});
const shortDay=new Intl.DateTimeFormat('pt-PT',{timeZone:'UTC',day:'numeric',month:'short'});
const shortLisbonDay=new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',day:'numeric',month:'short'});
const channels={paid:'Publicidade paga',social:'Redes sociais',partner:'Parceiro ou influenciador',email:'Email',organic:'Pesquisa orgânica',other:'Outro'};
const devices={mobile:'Telemóvel',desktop:'Computador',tablet:'Tablet',unknown:'Desconhecido'};
const countries=new Intl.DisplayNames('pt-PT',{type:'region'});
const payments={pending:'Pendente',partial:'Parcial',paid:'Pago'};
const stockStates={active:'Ativa',released:'Libertada',consumed:'Usada em venda'};
const amount=value=>value==null?'—':money.format(value);
const numeric=value=>value==null?'—':count.format(value);
const today=()=>day.format(new Date());
const dateText=value=>value?(value.length===10?shortDay:shortLisbonDay).format(new Date(value)):'—';
const configurationLabel=item=>item?.exterior && item.interior ? `${item.exterior} / ${item.interior}` : 'Sem combinação registada';

export function createCommerce(ui) {
  const {db,main,heading,element,button,field,panel,submitButton,query,makeTable,row,done,text,number,
    slugify,validatedSlug,downloadCsv,memberId,openOrder}=ui;
  const select=(table,columns)=>db.from(table).select(columns);
  const options=(records,key='id',label='name',empty='Selecionar')=>({'':empty,...Object.fromEntries(records.map(x=>[x[key],x[label]]))});
  const productOptions=()=>query(select('cms_products','id,name,stock_quantity,status,price_mode,price,promotional_price,vat_included').order('name').limit(1000));
  const configurations=()=>query(select('cms_vehicle_configurations','id,product_id,exterior,interior,stock_quantity').order('exterior').order('interior'));
  const campaignOptions=(includeArchived=true)=>query((includeArchived?select('cms_campaigns','id,name'):
    select('cms_campaigns','id,name').eq('archived',false)).order('name').limit(500));

  function labelledValues(parent, items) {
    const list=element('dl',null,parent);
    list.className='analytics-breakdown';
    for (const [label,value] of items) {element('dt',label,list);element('dd',value,list);}
    return list;
  }

  function toolbar(parent=main) {
    const bar=element('div',null,parent);
    bar.className='actions';
    return bar;
  }

  function section(title,parent=main) {
    const node=element('section',null,parent);
    node.className='panel';
    element('h2',title,node);
    return node;
  }

  function pricedField(parent,label,value,step='.01') {
    const input=field(parent,label,value,'number');
    input.step=step; input.min='0';
    return input;
  }

  function renderPages(parent,total,page,change) {
    if(total<=25) return;
    const controls=toolbar(parent);
    if(page>0) button('Anterior',controls,()=>change(page-1));
    element('span','Página '+(page+1)+' de '+Math.ceil(total/25),controls);
    if((page+1)*25<total) button('Seguinte',controls,()=>change(page+1));
  }

  async function inventory(initialLow=false,initialProduct=null) {
    heading('Stock','Consulta as unidades disponíveis, as reservas e os movimentos.');
    const [products,settings,reservations,combinations]=await Promise.all([
      query(select('cms_products','id,slug,name,sku,stock_quantity,status,data,price,price_mode,promotional_price,vat_included').order('name').limit(1000)),
      query(select('cms_product_operations','*')),
      query(select('cms_reservations','id,product_id,configuration_id,quantity,status,created_at').eq('status','active').order('created_at',{ascending:false})),
      configurations()
    ]);
    const stockDate=new Date();
    const productsById=new Map(products.map(product=>[product.id,product]));
    const metadata=new Map(settings.map(x=>[x.product_id,x]));
    const reserved=new Map();
    const byCombination=new Map();
    for(const entry of reservations) {
      reserved.set(entry.product_id,(reserved.get(entry.product_id) || 0)+entry.quantity);
      if(entry.configuration_id) byCombination.set(entry.configuration_id,(byCombination.get(entry.configuration_id) || 0)+entry.quantity);
    }
    if(initialProduct && productsById.has(initialProduct))return editStock(productsById.get(initialProduct));
    const metrics=element('div',null,main);metrics.className='dashboard-metrics crm-stock-metrics';
    const availableUnits=products.reduce((sum,product)=>sum+Math.max(0,(product.stock_quantity ?? 0)-(reserved.get(product.id) ?? 0)),0);
    const heldUnits=[...reserved.values()].reduce((sum,value)=>sum+value,0);
    const lowProducts=products.filter(product=>product.stock_quantity!=null &&
      product.stock_quantity-(reserved.get(product.id) ?? 0)<=(metadata.get(product.id)?.low_stock ?? 0) &&
      (product.status==='published'||product.stock_quantity>0||reserved.has(product.id))).length;
    for(const [label,value] of [['Unidades disponíveis',availableUnits],['Unidades reservadas',heldUnits],['Produtos com stock baixo',lowProducts]]) {
      const card=element('article',null,metrics);
      element('span',label,card);element('strong',numeric(value),card);
    }
    const filters=toolbar();
    const search=field(filters,'Pesquisar modelo','','search');
    const onlyLow=field(filters,'Apenas stock baixo',initialLow,'checkbox');
    const showInactive=field(filters,'Incluir produtos sem publicação e sem stock',false,'checkbox');
    const stockFilter=field(filters,'Disponibilidade',readPreference('stock-view') || '','text',
      {'':'Todas',available:'Disponível',reserved:'Com reservas',unavailable:'Indisponível',unknown:'Por confirmar'});
    button('Descarregar folha Excel para impressão',filters,async()=>{
      const visible=filteredStock();
      if(!visible.length)throw Error('Sem produtos para exportar. Altere os filtros e tente novamente.');
      const excel=await loadLibrary('procurement-excel.js','ExcelJS');
      const book=inventoryWorkbook(excel,visible.map(({product})=>product),lisbonDateTime.format(stockDate));
      const file=new Blob([await book.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
      downloadFile(file,'Luzion_Inventario_'+day.format(stockDate)+'.xlsx');
      done('Folha de inventário pronta. Abra o ficheiro no Excel para imprimir.');
    });
    const summary=section('Stock por produto');
    const table=makeTable(['Produto','Stock','Venda com IVA','Custo unitário sem IVA','Configurações','Ações'],summary,'inventory');
    function filteredStock() {
      const visible=[];
      const term=search.value.trim().toLocaleLowerCase('pt-PT');
      for(const product of products) {
        const held=reserved.get(product.id) ?? 0;
        const available=product.stock_quantity==null?null:product.stock_quantity-held;
        const limit=metadata.get(product.id)?.low_stock ?? 0;
        const low=available!=null && available<=limit;
        const matches=stockFilter.value==='' || ({
          available:available>0,reserved:held>0,unavailable:available===0,unknown:available==null
        })[stockFilter.value];
        if(!matches)continue;
        if(!showInactive.checked && product.status!=='published' && !held && !product.stock_quantity) continue;
        if((onlyLow.checked && !low) || !product.name.toLocaleLowerCase('pt-PT').includes(term)) continue;
        visible.push({product,held,available,low});
      }
      return visible;
    }
    function render() {
      table.replaceChildren();
      for(const {product,held,available,low} of filteredStock()) {
        const variants=combinations.filter(item=>item.product_id===product.id);
        const tr=row(table,[null,null,amount(productGrossPrice(product)),
          amount(metadata.get(product.id)?.unit_cost),null,null]);
        const identity=element('div',null,tr.cells[0]);identity.className='product-identity';
        const cover=studioCover(product,product.data.images?.[0]) || product.data.images?.[0];
        const local=cover?.src?.startsWith('/assets/')?cover.src:null;
        const storage=cover?.thumbnailPath || cover?.storagePath;
        const image=element('img',null,identity);image.alt='';image.loading='lazy';
        image.src=local || (product.status==='published' && storage?'/media/'+storage:'/assets/site/product-fallback.svg');
        if(!local && product.status!=='published' && storage) void db.storage.from('luzion-derivatives').createSignedUrl(storage,300).then(result=>{
          if(result.data && image.isConnected)image.src=result.data.signedUrl;
        });
        image.addEventListener('error',()=>{image.src='/assets/site/product-fallback.svg';},{once:true});
        element('strong',product.name,identity);
        const label=available==null?'Por confirmar':held && !available?'Reservado':available>0?'Disponível':'Indisponível';
        element('span',label,tr.cells[1]).className='status-tag '+(available>0?'status-published':'');
        if(available!=null)element('small',numeric(available)+' livres · '+numeric(held)+' reservadas',tr.cells[1]).className='stock-quantity';
        if(low)element('small','Stock baixo',tr.cells[1]).className='stock-quantity';
        const variantsCell=tr.cells[4];
        if(variants.length) {
          const list=element('ul',null,variantsCell);
          for(const variant of variants) element('li',`${configurationLabel(variant)} · ${numeric(variant.stock_quantity-(byCombination.get(variant.id) || 0))} disponíveis`,list);
          const unassigned=available==null?0:available-variants.reduce((total,item)=>total+item.stock_quantity-(byCombination.get(item.id) || 0),0);
          if(unassigned>0) element('li',`${numeric(unassigned)} ainda sem combinação`,list);
        } else element('span','—',variantsCell);
        button('Gerir',tr.cells[5],()=>editStock(product));
      }
      if(!table.rows.length) element('td','Sem produtos neste filtro.',element('tr',null,table)).colSpan=6;
    }
    search.oninput=render;onlyLow.onchange=render;showInactive.onchange=render;
    stockFilter.onchange=()=>{writePreference('stock-view',stockFilter.value);render();};
    render();
    const tracked=section('Unidades por VIN ou chassis');
    const unitFilters=toolbar(tracked);
    const serial=field(unitFilters,'Pesquisar VIN, modelo ou localização','','search');serial.maxLength=100;
    const unitRows=element('div',null,tracked);
    const selected=new Set();
    let page=0,request=0,timer;
    async function loadUnits() {
      const version=++request;
      unitRows.textContent='A carregar unidades…';
      try {
        const {items,total}=await query(db.rpc('cms_admin_inventory_units',{p_search:text(serial),p_page:page}));
        if(version!==request || !unitRows.isConnected)return;
        unitRows.replaceChildren();
        if(!items.length){element('p','Sem unidades com VIN ou chassis neste filtro.',unitRows);return;}
        const bulk=toolbar(unitRows);
        const location=field(bulk,'Localização para unidades selecionadas');location.maxLength=100;
        const selection=element('span',null,bulk);selection.setAttribute('role','status');
        const save=button('Atualizar localização',bulk,async()=>{
          const updated=await query(db.rpc('cms_set_vehicle_locations',{p_serials:[...selected],p_location:text(location)}));
          selected.clear();done(updated+' localização(ões) atualizada(s).');await loadUnits();
        });
        const updateSelection=()=>{selection.textContent=selected.size+' selecionadas';save.disabled=!selected.size;};
        const body=makeTable(['VIN / chassis','Modelo e configuração','Estado','Localização','Chegada','Fornecedor','Compra','Venda com IVA','Encomenda'],unitRows);
        for(const item of items) {
          const tr=row(body,[null,[item.model || item.name,item.colour,item.interior,item.configuration].filter(Boolean).join(' · '),item.sold?'Vendido':'Recebido',
            item.storage_location || '—',formatDay(item.received_at),item.supplier || '—',
            item.unit_price==null?'—':new Intl.NumberFormat('pt-PT',{style:'currency',currency:item.currency}).format(item.unit_price),
            amount(productGrossPrice(productsById.get(item.product_id) || item))]);
          const check=field(tr.cells[0],item.serial,selected.has(item.serial),'checkbox');
          check.onchange=()=>{
            if(check.checked)selected.add(item.serial);else selected.delete(item.serial);
            if(selected.size>100){selected.delete(item.serial);check.checked=false;}
            updateSelection();
          };
          button(item.number,element('td',null,tr),()=>openOrder(item.order_id));
        }
        updateSelection();
        renderPages(unitRows,total,page,index=>{page=index;return loadUnits();});
      } catch {
        if(version!==request || !unitRows.isConnected)return;
        unitRows.textContent='Não foi possível carregar as unidades.';
        button('Tentar novamente',unitRows,loadUnits);
      }
    }
    serial.oninput=()=>{request++;clearTimeout(timer);page=0;selected.clear();timer=setTimeout(loadUnits,200);};
    void loadUnits();
    const incoming=section('Material a receber');
    const incomingBody=element('div',null,incoming);
    const transit=field(toolbar(incoming),'Estado','','text',{'':'Todos',ordered:'Encomendado',transit:'Em trânsito'});
    let deliveryVersion=0;
    async function loadIncoming() {
      const request=++deliveryVersion;
      const ordered=['sent','quotation','confirmed','deposit','production','ready_shipping'];
      const travelling=['shipped','customs'];
      const statuses=transit.value==='ordered'?ordered:transit.value==='transit'?travelling:[...ordered,...travelling];
      incomingBody.textContent='A carregar expedições…';
      try {
        const records=await query(select('cms_purchase_orders','id,number,status,expected_date,supplier_snapshot,cms_purchase_order_items(quantity,snapshot),cms_purchase_order_parts(quantity,snapshot)')
          .in('status',statuses).order('expected_date',{nullsFirst:false}).order('number').limit(50));
        if(request!==deliveryVersion || !incomingBody.isConnected)return;
        incomingBody.replaceChildren();
        const active=records.filter(order=>order.cms_purchase_order_items.some(line=>line.quantity>0) || order.cms_purchase_order_parts?.length);
        if(!active.length){element('p','Sem material a receber neste estado.',incomingBody);return;}
        const body=makeTable(['Encomenda','Fornecedor','Material','Unidades encomendadas','Estado','Chegada prevista','Ações'],incomingBody);
        for(const order of active) {
          const lines=order.cms_purchase_order_items.filter(line=>line.quantity>0);
          const parts=order.cms_purchase_order_parts || [];
          const material=[...new Set([...lines.map(line=>line.snapshot.model),...parts.map(part=>part.snapshot.name)])];
          const canReceive=travelling.includes(order.status);
          const entry=row(body,[order.number,order.supplier_snapshot.name,material.join(', '),
            [...lines,...parts].reduce((sum,line)=>sum+line.quantity,0),canReceive?'Em trânsito':'Encomendado',formatDay(order.expected_date)]);
          button(canReceive?'Dar entrada':'Abrir encomenda',element('td',null,entry),()=>openOrder(order.id,canReceive));
        }
        if(records.length===50)element('p','A mostrar até 50 encomendas. Consulte Encomendas para ver todos os registos.',incomingBody);
      } catch {
        if(request!==deliveryVersion || !incomingBody.isConnected)return;
        incomingBody.textContent='Não foi possível carregar as expedições.';
        button('Tentar novamente',incomingBody,loadIncoming);
      }
    }
    transit.onchange=loadIncoming;
    void loadIncoming();
    const active=section('Reservas ativas');
    if(!reservations.length) element('p','Sem reservas ativas.',active);
    else {
      const list=makeTable(['Produto','Combinação','Unidades','Data','Estado','Ação'],active);
      for(const entry of reservations) {
        const tr=row(list,[products.find(product=>product.id===entry.product_id)?.name || entry.product_id,
          configurationLabel(combinations.find(item=>item.id===entry.configuration_id)),entry.quantity,dateText(entry.created_at),stockStates[entry.status]]);
        button('Libertar',element('td',null,tr),async()=>{
          if(!confirm('Libertar as unidades desta reserva?')) return;
          await query(db.rpc('cms_release_stock',{p_id:entry.id}));
          done('Reserva libertada.');
          await inventory();
        });
      }
    }
    async function editStock(product) {
      ui.onStockRoute?.({produto:product.id});
      heading(product.name,'Stock físico, custo de compra e reservas.');
      button('Voltar ao inventário',toolbar(),()=>ui.backToArea?.('Stock'));
      const saved=metadata.get(product.id);
      const configuration=panel('Stock e custo interno');
      const physical=pricedField(configuration,'Stock físico (unidades)',product.stock_quantity,'1');
      const threshold=pricedField(configuration,'Alerta a partir deste stock disponível',saved?.low_stock ?? 0,'1');
      const cost=pricedField(configuration,'Custo unitário sem IVA (€)',saved?.unit_cost);
      const costPreview=element('output',null,configuration);costPreview.className='stock-quantity';
      const updateCostPreview=()=>{
        const net=number(cost);
        costPreview.textContent=net==null || !Number.isFinite(net)?'IVA ('+VAT_RATE+'%): — · Custo com IVA: —':
          'IVA ('+VAT_RATE+'%): '+amount(vatAmount(net))+' · Custo com IVA: '+amount(withVat(net));
      };
      cost.addEventListener('input',updateCostPreview);updateCostPreview();
      const reason=field(configuration,'Motivo do ajuste de stock','','textarea');reason.maxLength=500;
      const updateReason=()=>{reason.required=number(physical)!==product.stock_quantity;reason.parentElement.hidden=!reason.required;};
      physical.addEventListener('input',updateReason);updateReason();
      element('p','O custo de compra está reservado à equipa de gestão e serve de referência para novos registos de venda.',configuration);
      submitButton(configuration,'Guardar configuração',async()=>{
        await query(db.rpc('cms_adjust_inventory_with_reason',{p_product:product.id,p_expected:product.stock_quantity,
          p_stock:number(physical),p_low:number(threshold) ?? 0,p_cost:number(cost),p_reason:text(reason)}));
        done('Configuração de stock guardada.');
        await inventory();
      });
      const variants=combinations.filter(item=>item.product_id===product.id);
      const details=section('Cor exterior e interior');
      element('p','Distribua pelas combinações as unidades já incluídas no stock físico do produto.',details);
      const variantTable=makeTable(['Cor exterior','Interior','Stock físico','Reservado','Disponível','Ações'],details);
      if(!variants.length) details.append(element('p','Ainda não existem combinações.'));
      for(const variant of variants) {
        const held=byCombination.get(variant.id) || 0;
        const tr=row(variantTable,[variant.exterior,variant.interior,variant.stock_quantity,held,variant.stock_quantity-held]);
        button('Editar unidades',element('td',null,tr),()=>editCombination(variant));
      }
      const {data:supplierVariantRows,error:supplierVariantError}=await select('cms_supplier_stock_variants',
        'model_id,colour_id,configuration,stock_quantity').eq('product_id',product.id).order('model_id');
      const supplierVariants=supplierVariantError?[]:supplierVariantRows;
      if(supplierVariants.length) {
        const received=section('Variantes recebidas de fornecedores');
        element('p','Unidades registadas nas receções de encomendas, por variante exata.',received);
        const [models,colours,options]=await Promise.all([
          query(select('cms_supplier_models','id,name').in('id',[...new Set(supplierVariants.map(item=>item.model_id))])),
          query(select('cms_supplier_colours','id,name').in('id',[...new Set(supplierVariants.map(item=>item.colour_id).filter(Boolean))])),
          query(select('cms_supplier_options','id,name').in('id',[...new Set(supplierVariants.flatMap(item=>item.configuration?.supplier_options || []))]))
        ]);
        const modelNames=new Map(models.map(item=>[item.id,item.name]));
        const colourNames=new Map(colours.map(item=>[item.id,item.name]));
        const optionNames=new Map(options.map(item=>[item.id,item.name]));
        const variantRows=makeTable(['Modelo','Cor / opções','Unidades recebidas em stock'],received);
        for(const item of supplierVariants)row(variantRows,[modelNames.get(item.model_id) || 'Modelo indisponível',
          [colourNames.get(item.colour_id),...Object.entries(item.configuration || {}).flatMap(([key,value])=>
            key==='supplier_options'?value.map(id=>optionNames.get(id) || 'Opção indisponível'):
              [Array.isArray(value)?value.join(', '):value])].filter(Boolean).join(' · ') || 'Sem opções',
          item.stock_quantity]);
      }
      const editor=element('div',null,details);
      button('Adicionar combinação',toolbar(details),()=>editCombination(null));
      function editCombination(variant) {
        editor.replaceChildren();
        const form=panel(variant ? configurationLabel(variant) : 'Nova combinação',editor);
        form.oninput=null;
        const exterior=variant ? null : field(form,'Cor exterior');
        const interior=variant ? null : field(form,'Interior');
        if(exterior) for(const input of [exterior,interior]) {input.required=true;input.maxLength=80;}
        const units=pricedField(form,'Unidades físicas',variant?.stock_quantity ?? 0,'1');units.required=true;
        submitButton(form,'Guardar combinação',async()=>{
          await query(db.rpc('cms_save_vehicle_configuration',{p_product:product.id,p_id:variant?.id ?? null,
            p_exterior:exterior?.value ?? null,p_interior:interior?.value ?? null,p_quantity:number(units),p_expected:variant?.stock_quantity ?? null}));
          done('Combinação guardada.');await inventory();
        });
        (exterior || units).focus();
      }
      const reserve=panel('Criar reserva');
      const quantity=pricedField(reserve,'Quantidade a reservar',1,'1');quantity.min='1';quantity.required=true;
      const leads=await query(select('cms_enquiries','id,name').eq('product_id',product.id).order('created_at',{ascending:false}).limit(150));
      const lead=field(reserve,'Pedido associado','','text',options(leads,'id','name','Sem pedido associado'));
      const variant=field(reserve,'Cor exterior / interior','','text',{'':'Unidades sem combinação',
        ...Object.fromEntries(variants.map(item=>[item.id,configurationLabel(item)]))});
      variant.parentElement.hidden=!variants.length;
      submitButton(reserve,'Reservar unidades',async()=>{
        await query(db.rpc('cms_reserve_configured_stock',{p_product:product.id,p_quantity:number(quantity),
          p_lead:lead.value || null,p_configuration:variant.value || null}));
        done('Reserva criada.');
        await inventory();
      });
      const history=section('Movimentos recentes');
      const entries=await query(select('cms_stock_history','before_quantity,after_quantity,sale_id,reason,order_id,receipt_id,occurred_at')
        .eq('product_id',product.id).order('occurred_at',{ascending:false}).limit(50));
      if(!entries.length) element('p','Ainda não existem movimentos registados.',history);
      else {
        const timeline=makeTable(['Data','Operação','Motivo','Stock anterior','Stock após movimento','Ações'],history);
        for(const entry of entries) {
          const item=row(timeline,[dateText(entry.occurred_at),entry.sale_id?'Venda':entry.order_id?'Receção de encomenda':'Acerto de inventário',
            entry.reason || '—',numeric(entry.before_quantity),numeric(entry.after_quantity)]);
          const actions=element('td',null,item);
          if(entry.order_id)button('Abrir encomenda',actions,()=>openOrder(entry.order_id));
        }
      }
    }
  }

  async function sales(initialLead=null,create=false) {
    heading('Vendas','Regista vendas, acompanha pagamentos e consulta margens.');
    const [products,employees]=await Promise.all([productOptions(),query(select('cms_users','user_id,display_name,role,enabled'))]);
    const names=options(products);
    const salespersonNames=Object.fromEntries(employees.map(item=>[item.user_id,item.display_name || 'Colaborador '+item.user_id.slice(0,8)]));
    const commands=toolbar();
    button('Registar venda',commands,()=>edit(),true);
    const filter=toolbar();
    const date=analyticsPeriod(30);
    const from=field(filter,'Data inicial',date.start,'date');
    const until=field(filter,'Data final',date.end,'date');
    const output=element('div',null,main);
    let version=0;
    const columns='id,sold_on,product_id,exterior,interior,quantity,net_revenue,vat_amount,gross_profit,payment_status,salesperson,completed_at';
    const statement=()=>select('cms_sales',columns).gte('sold_on',from.value).lte('sold_on',until.value)
      .order('sold_on',{ascending:false}).order('id');
    async function load(page=0) {
      const request=++version;
      output.replaceChildren();
      if(!from.value || !until.value || from.value>until.value) {
        element('p','Selecione um intervalo válido.',output);return;
      }
      element('p','A carregar vendas…',output).setAttribute('role','status');
      try {
        const {data:entries,error,count:total}=await db.from('cms_sales').select(columns,{count:'exact'})
          .gte('sold_on',from.value).lte('sold_on',until.value).order('sold_on',{ascending:false}).order('id').range(page*25,page*25+24);
        if(request!==version || !output.isConnected) return;
        if(error) throw error;
        output.replaceChildren();
        if(!entries.length) {element('p','Sem vendas neste período.',output);return;}
        const list=makeTable(['Data','Produto','Combinação','Colaborador','Unidades','Receita sem IVA','IVA','Lucro bruto','Pagamento','Detalhes'],output);
        for(const entry of entries) {
          const tr=row(list,[dateText(entry.sold_on),names[entry.product_id] || entry.product_id,configurationLabel(entry),salespersonNames[entry.salesperson] || '—',entry.quantity,amount(entry.net_revenue),amount(entry.vat_amount),amount(entry.gross_profit)]);
          const cell=element('td',null,tr);
          if(entry.completed_at) element('span','Paga · Concluída',cell);
          else {
            const payment=field(cell,'Estado',entry.payment_status,'text',payments);
            button('Guardar',cell,async()=>{
              await query(db.from('cms_sales').update({payment_status:payment.value}).eq('id',entry.id).select('id').single());
              done('Estado do pagamento atualizado.');
            });
          }
          button('Ver venda',element('td',null,tr),async()=>{
            const sale=await query(select('cms_sales','*').eq('id',entry.id).single());
            const [lead,campaign,referral]=await Promise.all([
              sale.lead_id?query(select('cms_enquiries','name').eq('id',sale.lead_id).maybeSingle()):null,
              sale.campaign_id?query(select('cms_campaigns','name').eq('id',sale.campaign_id).maybeSingle()):null,
              sale.lead_id?db.rpc('cms_lead_referral',{p_id:sale.lead_id}):null
            ]);
            heading('Venda — '+(names[sale.product_id] || sale.product_id));
            const detail=section('Condições da venda');
            labelledValues(detail,[['Data',dateText(sale.sold_on)],['Combinação',configurationLabel(sale)],['Quantidade',sale.quantity],['Colaborador',salespersonNames[sale.salesperson] || '—'],
              ['Cliente associado',lead?.name || '—'],['Campanha',campaign?.name || '—'],['Preço unitário sem IVA',amount(sale.unit_price_net)],
              ['Desconto',amount(sale.discount_net)],['Receita sem IVA',amount(sale.net_revenue)],['IVA',amount(sale.vat_amount)],
              ['Custo unitário',amount(sale.unit_cost)],['Custos adicionais',amount(sale.additional_cost)],['Lucro bruto',amount(sale.gross_profit)],
              ['Margem bruta',sale.net_revenue>0?percent.format(sale.gross_profit/sale.net_revenue):'—'],['Pagamento',payments[sale.payment_status]],
              ['Venda concluída',sale.completed_at?dateText(sale.completed_at):'Por confirmar'],
              ['Código de referência',referral?.data?.code || '—'],['Parceiro',referral?.data?.affiliate || '—']]);
            {
              const finish=panel(sale.completed_at?'Atualizar entrega':'Confirmar conclusão');
              const vehicle=field(finish,'Referência do veículo (quando aplicável)',sale.vehicle_ref);vehicle.maxLength=80;
              const financing=field(finish,'Financiamento',sale.financing_status,'text',{not_applicable:'Sem financiamento',approved:'Aprovado',pending:'Em análise',declined:'Recusado'});
              financing.disabled=Boolean(sale.completed_at);
              const delivery=field(finish,'Entrega',sale.delivery_status,'text',{pending:'Pendente',scheduled:'Agendada',delivered:'Entregue'});
              submitButton(finish,sale.completed_at?'Guardar entrega':'Concluir venda',async()=>{
                if(!sale.completed_at && !confirm('Confirma que a venda está paga e pode concluir a venda e calcular a comissão?'))return;
                await query(db.rpc('cms_finish_affiliate_sale',{p_sale:sale.id,p_vehicle:text(vehicle),p_financing:financing.value,p_delivery:delivery.value}));
                done(sale.completed_at?'Entrega atualizada.':'Venda concluída.');await sales();
              });
            }
          });
        }
        renderPages(output,total,page,load);
      } catch {
        if(request===version && output.isConnected) {
          output.replaceChildren();
          element('p','Não foi possível carregar as vendas.',output).setAttribute('role','alert');
          button('Tentar novamente',output,()=>load(page));
        }
      }
    }
    for(const input of [from,until]) input.onchange=()=>load();
    button('Exportar CSV',commands,async()=>{
      if(!from.value || !until.value || from.value>until.value) throw new Error('Selecione um intervalo válido.');
      const entries=[];
      for(let offset=0;;offset+=500) {
        const batch=await query(statement().range(offset,offset+499));
        entries.push(...batch);
        if(batch.length<500) break;
      }
      downloadCsv('vendas-luzion.csv',['Data','Produto','Cor exterior','Interior','Colaborador','Quantidade','Receita sem IVA','IVA','Lucro bruto','Pagamento'],
        entries.map(entry=>[entry.sold_on,names[entry.product_id],entry.exterior,entry.interior,salespersonNames[entry.salesperson],entry.quantity,entry.net_revenue,entry.vat_amount,entry.gross_profit,payments[entry.payment_status]]));
    });

    async function showSale(id) {
      const sale=await query(select('cms_sales','*').eq('id',id).single());
      ui.onSaleRoute?.({venda:id});
      const [lead,campaign,referral]=await Promise.all([
        sale.lead_id?query(select('cms_enquiries','name').eq('id',sale.lead_id).maybeSingle()):null,
        sale.campaign_id?query(select('cms_campaigns','name').eq('id',sale.campaign_id).maybeSingle()):null,
        sale.lead_id?db.rpc('cms_lead_referral',{p_id:sale.lead_id}):null
      ]);
      heading('Venda — '+(names[sale.product_id] || sale.product_id));
      const detail=section('Condições da venda');
      labelledValues(detail,[['Data',dateText(sale.sold_on)],['Combinação',configurationLabel(sale)],['Quantidade',sale.quantity],['Colaborador',salespersonNames[sale.salesperson] || '—'],
        ['Cliente associado',lead?.name || '—'],['Campanha',campaign?.name || '—'],['Preço unitário sem IVA',amount(sale.unit_price_net)],
        ['Desconto',amount(sale.discount_net)],['Receita sem IVA',amount(sale.net_revenue)],['IVA',amount(sale.vat_amount)],
        ['Custo unitário',amount(sale.unit_cost)],['Custos adicionais',amount(sale.additional_cost)],['Lucro bruto',amount(sale.gross_profit)],
        ['Margem bruta',sale.net_revenue>0?percent.format(sale.gross_profit/sale.net_revenue):'—'],['Pagamento',payments[sale.payment_status]],
        ['Venda concluída',sale.completed_at?dateText(sale.completed_at):'Por confirmar'],
        ['Código de referência',referral?.data?.code || '—'],['Parceiro',referral?.data?.affiliate || '—']]);
      {
        const finish=panel(sale.completed_at?'Atualizar entrega':'Confirmar conclusão');
        const vehicle=field(finish,'Referência do veículo (quando aplicável)',sale.vehicle_ref);vehicle.maxLength=80;
        const financing=field(finish,'Financiamento',sale.financing_status,'text',{not_applicable:'Sem financiamento',approved:'Aprovado',pending:'Em análise',declined:'Recusado'});
        financing.disabled=Boolean(sale.completed_at);
        const delivery=field(finish,'Entrega',sale.delivery_status,'text',{pending:'Pendente',scheduled:'Agendada',delivered:'Entregue'});
        submitButton(finish,sale.completed_at?'Guardar entrega':'Concluir venda',async()=>{
          if(!sale.completed_at && !confirm('Confirma que a venda está paga e pode concluir a venda e calcular a comissão?'))return;
          await query(db.rpc('cms_finish_affiliate_sale',{p_sale:sale.id,p_vehicle:text(vehicle),p_financing:financing.value,p_delivery:delivery.value}));
          done(sale.completed_at?'Entrega atualizada.':'Venda concluída.');await showSale(sale.id);
        });
      }
    }
    if(initialSale)return showSale(initialSale);

    async function edit(leadRecord) {
      ui.onSaleRoute?.({venda:'nova',contacto:leadRecord?.id});
      heading('Registar venda','O stock e o pedido associado são atualizados quando a venda é guardada.');
      const [campaigns,leads,reservations,combinations]=await Promise.all([
        campaignOptions(false),
        query(select('cms_enquiries','id,name,product_id').order('created_at',{ascending:false}).limit(150)),
        query(select('cms_reservations','id,product_id,configuration_id,quantity,lead_id').eq('status','active').limit(500)),configurations()
      ]);
      const form=panel('Dados da venda');
      const product=field(form,'Produto',leadRecord?.product_id || '','text',names);product.required=true;
      const lead=field(form,'Pedido ou cliente associado',leadRecord?.id || '','text',options(leads,'id','name','Sem pedido associado'));
      const campaign=field(form,'Campanha','','text',options(campaigns,'id','name','Usar campanha do pedido, se disponível'));
      const reservation=field(form,'Reserva a utilizar','','text',{'':'Sem reserva'});
      const combination=field(form,'Cor exterior / interior','','text',{'':'Unidades sem combinação'});
      const seller=field(form,'Colaborador responsável','','text',{'':'A minha conta',...Object.fromEntries(
        employees.filter(item=>item.enabled && ['super','admin','manager','commercial'].includes(item.role))
          .map(item=>[item.user_id,salespersonNames[item.user_id]]))});
      const sold=field(form,'Data da venda',today(),'date');sold.required=true;sold.max=today();
      const quantity=pricedField(form,'Quantidade',1,'1');quantity.required=true;quantity.min='1';
      const price=pricedField(form,'Preço unitário sem IVA (€)');price.required=true;
      const discount=pricedField(form,'Desconto total sem IVA (€)',0);
      const vat=pricedField(form,'Taxa de IVA (%)',VAT_RATE);vat.readOnly=true;
      const cost=pricedField(form,'Custo de compra unitário sem IVA (€)');
      element('small','Deixe vazio para usar o custo interno guardado no Inventário.',form);
      const additional=pricedField(form,'Custos adicionais da venda (€)',0);
      const payment=field(form,'Estado do pagamento','pending','text',payments);
      const total=element('p',null,form);total.setAttribute('role','status');
      function updateTotal() {
        const unit=number(price),units=number(quantity);
        const revenue=unit==null || units==null?null:unit*units-(number(discount) ?? 0);
        total.textContent=revenue==null?'Indique o preço unitário sem IVA.':revenue<0?'O desconto ultrapassa o subtotal da venda.':
          'Receita sem IVA '+amount(revenue)+' · IVA '+amount(vatAmount(revenue))+' · Total com IVA '+amount(withVat(revenue));
      }
      function updateReservations() {
        reservation.replaceChildren();
        element('option','Sem reserva',reservation).value='';
        const active=reservations.filter(item=>item.product_id===product.value);
        for(const entry of active) {
          element('option',entry.quantity+' unidades · '+configurationLabel(combinations.find(item=>item.id===entry.configuration_id))+
            ' · '+(leads.find(item=>item.id===entry.lead_id)?.name || 'Sem pedido'),reservation).value=entry.id;
        }
        combination.replaceChildren();
        element('option','Unidades sem combinação',combination).value='';
        const variants=combinations.filter(item=>item.product_id===product.value);
        for(const item of variants) {
          const held=active.filter(entry=>entry.configuration_id===item.id).reduce((total,entry)=>total+entry.quantity,0);
          element('option',configurationLabel(item)+' · '+numeric(item.stock_quantity-held)+' disponíveis',combination).value=item.id;
        }
        combination.parentElement.hidden=!variants.length;
        combination.disabled=false;
      }
      const updateProduct=()=>{
        price.value=productNetPrice(products.find(item=>item.id===product.value)) ?? '';
        updateReservations();updateTotal();
      };
      product.onchange=updateProduct;
      reservation.onchange=()=>{
        const chosen=reservations.find(item=>item.id===reservation.value);
        combination.disabled=Boolean(chosen);
        if(chosen) {
          combination.value=chosen.configuration_id || '';
          quantity.value=chosen.quantity;if(chosen.lead_id) lead.value=chosen.lead_id;updateTotal();
        }
      };
      for(const field of [quantity,price,discount]) field.addEventListener('input',updateTotal);
      updateProduct();
      const id=crypto.randomUUID();
      submitButton(form,'Confirmar venda',async()=>{
        if(!confirm('Registar a venda e abater as unidades ao stock?')) return;
        await query(db.rpc('cms_register_configured_sale',{p_id:id,p_product:product.value,p_lead:lead.value || null,p_campaign:campaign.value || null,
          p_reservation:reservation.value || null,p_sold_on:sold.value,p_quantity:number(quantity),p_unit_price:number(price),
          p_discount:number(discount) ?? 0,p_vat:VAT_RATE,p_cost:number(cost),p_additional:number(additional) ?? 0,p_payment:payment.value,
          p_salesperson:seller.value || null,p_configuration:combination.value || null}));
        done('Venda registada.');
        await showSale(id);
      });
    }

    if(initialLead || create) return edit(initialLead);
    await load();
  }

  async function campaigns(archived=false) {
    heading('Campanhas','Gere canais, parceiros, custos e ligações de atribuição.');
    const entries=await query(select('cms_campaigns','*').eq('archived',archived).order('starts_on',{ascending:false}).limit(500));
    const controls=toolbar();
    button('Adicionar campanha',controls,()=>edit(),true);
    button(archived?'Ver campanhas em uso':'Ver campanhas arquivadas',controls,()=>campaigns(!archived));
    if(!entries.length) {element('p',archived?'Ainda não existem campanhas arquivadas.':'Ainda não existem campanhas em uso.',main);return;}
    const list=makeTable(['Campanha','Canal','Parceiro','Orçamento','Custo efetivo','Datas','Ações'],main);
    for(const entry of entries) {
      const tr=row(list,[entry.name,channels[entry.channel],entry.partner || '—',amount(entry.budget),amount(entry.actual_cost),
        dateText(entry.starts_on)+' – '+dateText(entry.ends_on)]);
      const actions=element('td',null,tr);
      if(!archived) {
        button('Editar',actions,()=>edit(entry));
        button('Gerar ligação UTM',actions,()=>utm(entry));
      }
      button(archived?'Restaurar':'Arquivar',actions,async()=>{
        const message=archived?'Restaurar a campanha «'+entry.name+'»?':
          'Arquivar a campanha «'+entry.name+'»? O histórico será conservado e as ligações deixam de atribuir novas visitas.';
        if(!confirm(message)) return;
        await query(db.from('cms_campaigns').update({archived:!archived}).eq('id',entry.id).eq('archived',archived).select('id').single());
        done(archived?'Campanha restaurada.':'Campanha arquivada.');await campaigns(archived);
      });
    }
    function edit(entry) {
      heading(entry?.name || 'Nova campanha');
      const form=panel('Dados da campanha');
      const name=field(form,'Nome',entry?.name);name.required=true;
      const code=field(form,'Código UTM',entry?.code);code.required=true;code.maxLength=80;code.readOnly=Boolean(entry);
      name.onchange=()=>{if(!code.value) code.value=slugify(name.value).slice(0,80).replace(/-$/,'');};
      const channel=field(form,'Canal',entry?.channel || 'social','text',channels);
      const partner=field(form,'Parceiro ou influenciador',entry?.partner);
      const budget=pricedField(form,'Orçamento (€)',entry?.budget);
      const cost=pricedField(form,'Custo efetivo total (€)',entry?.actual_cost);
      const start=field(form,'Data inicial',entry?.starts_on || today(),'date');start.required=true;
      const end=field(form,'Data final',entry?.ends_on,'date');
      submitButton(form,'Guardar campanha',async()=>{
        const data={name:text(name),code:validatedSlug(text(code)),channel:channel.value,partner:text(partner)||null,
          budget:number(budget),actual_cost:number(cost),starts_on:start.value,ends_on:end.value||null};
        const operation=entry?db.from('cms_campaigns').update(data).eq('id',entry.id):db.from('cms_campaigns').insert(data);
        await query(operation.select('id').single());done();await campaigns();
      });
    }
    function utm(entry) {
      heading('Ligação UTM — '+entry.name);
      const form=panel('Gerador de ligação');
      const path=field(form,'Página de destino','/produtos/');
      const source=field(form,'Origem UTM',entry.partner?slugify(entry.partner):entry.channel);
      const medium=field(form,'Meio UTM',entry.channel);
      const content=field(form,'Conteúdo ou variante do anúncio');
      const output=field(form,'Ligação para partilhar');output.readOnly=true;
      function build() {
        if(!/^\/([a-z0-9-]+\/){0,12}$/.test(text(path))) {output.value='';return;}
        const url=new URL(text(path),location.origin);
        const values={utm_source:slugify(text(source)),utm_medium:slugify(text(medium)),utm_campaign:entry.code,utm_content:slugify(text(content))};
        for(const [key,value] of Object.entries(values)) if(value) url.searchParams.set(key,value.slice(0,80));
        output.value=url.href;
      }
      for(const control of [path,source,medium,content]) control.oninput=build;
      build();
      button('Copiar ligação',form,async()=>{
        if(!output.value) throw new Error('Indique um endereço válido, por exemplo /produtos/.');
        await navigator.clipboard.writeText(output.value);
        done('Ligação copiada.');
      });
    }
  }

  async function intelligence(initialProduct='') {
    heading('Analytics','Acompanha tráfego consentido, pedidos comerciais e vendas registadas.');
    const [products,categories]=await Promise.all([productOptions(),query(select('cms_categories','id,name').order('name').limit(500))]);
    const filters=element('div',null,main);filters.className='list-controls';
    const dates=analyticsPeriod(30);
    const from=field(filters,'De',dates.start,'date');from.max=today();
    const to=field(filters,'Até',dates.end,'date');to.max=today();
    const product=field(filters,'Produto',initialProduct,'text',options(products,'id','name','Todos os produtos'));
    const category=field(filters,'Categoria','','text',options(categories,'id','name','Todas as categorias'));
    const comparisons={'':'Sem comparação',
      ...Object.fromEntries(products.map(item=>['p:'+item.id,'Produto · '+item.name])),
      ...Object.fromEntries(categories.map(item=>['c:'+item.id,'Categoria · '+item.name]))};
    const compare=field(filters,'Comparar com','','text',comparisons);
    const presets=field(filters,'Período','30','text',{'':'Personalizado',7:'Últimos 7 dias',30:'Últimos 30 dias',90:'Últimos 90 dias'});
    const status=element('p',null,main);status.className='section-note';status.setAttribute('role','status');
    const body=element('div',null,main);
    let version=0;
    const legends={views:'Visualizações',leads:'Novos contactos',revenue:'Receita sem IVA'};
    const breakdown=(parent,title,items,format=entry=>entry.label)=>{
      const card=section(title,parent);
      if(items.length) labelledValues(card,items.map(entry=>[format(entry),numeric(entry.value)]));
      else element('p','Sem dados neste período.',card);
    };
    async function run() {
      const request=++version;
      body.replaceChildren();
      if(!from.value || !to.value || from.value>to.value || (Date.parse(to.value)-Date.parse(from.value))/86400000>365) {
        status.textContent='Escolha um intervalo válido de até 366 dias.';return;
      }
      status.textContent='A carregar o relatório…';body.setAttribute('aria-busy','true');
      try {
        const range={p_start:from.value,p_end:to.value};
        const [type,id]=compare.value.split(':');
        const scope={...range,p_product:product.value || null,p_category:category.value || null};
        const [data,other,configurationSales]=await Promise.all([
          query(db.rpc('cms_business_report',scope)),
          id?query(db.rpc('cms_business_report',{...range,p_product:type==='p'?id:null,p_category:type==='c'?id:null})):null,
          query(db.rpc('cms_configuration_sales_report',scope))
        ]);
        if(request!==version || !body.isConnected) return;
        status.textContent='Datas em Portugal continental. O histórico de tráfego dos últimos 90 dias inclui apenas navegação com autorização para estatísticas.';
        const ratio=(numerator,denominator)=>denominator?percent.format(numerator/denominator):'—';
        const tiles=element('div',null,body);tiles.className='metrics analytics-metrics';
        const entries=[['Visitantes únicos',numeric(data.visitors)],['Sessões',numeric(data.sessions),'sessions'],['Páginas vistas',numeric(data.pageViews)],
          ['Visualizações de produtos',numeric(data.productViews)],['Novos contactos',numeric(data.leads),'leads'],['Contactos qualificados',numeric(data.qualified)],
          ['Conversão de contacto em venda',ratio(data.linkedLeadsSold,data.leads)],['Vendas',numeric(data.sales),'sales'],['Receita sem IVA',amount(data.revenue),'revenue'],
          ['Lucro bruto',amount(data.profit)],['Margem bruta',ratio(data.profit,data.revenue)],['Valor médio da venda',amount(data.averageOrder)],
          ['Tempo médio do contacto à venda',data.leadDays==null?'—':count.format(data.leadDays)+' dias']];
        for(const [label,value,comparison] of entries) {
          const tile=element('article',label,tiles);element('strong',value,tile);
          if(comparison) element('small',(comparison==='revenue'?amount(data.previous[comparison]):numeric(data.previous[comparison]))+' no período anterior',tile);
        }
        if(other) {
          const box=section('Comparação',body);
          const table=makeTable(['Métrica','Seleção atual',comparisons[compare.value]],box);
          for(const [key,label,format] of [['productViews','Vistas de produto',numeric],['leads','Contactos',numeric],
            ['sales','Vendas',numeric],['revenue','Receita sem IVA',amount],['profit','Lucro bruto',amount]]) {
            row(table,[label,format(data[key]),format(other[key])]);
          }
        }
        const chart=section('Evolução',body);
        const metric=field(chart,'Métrica','views','text',legends);
        const chartValues=element('div',null,chart);
        function paintChart() {
          chartValues.replaceChildren();
          const key=metric.value;
          const format=key==='revenue'?amount:numeric;
          const values=data.daily;
          const step=Math.ceil(values.length/12);
          const groups=[];
          for(let offset=0;offset<values.length;offset+=step) {
            const slice=values.slice(offset,offset+step);
            const label=slice.length===1?dateText(slice[0].day):dateText(slice[0].day)+' – '+dateText(slice.at(-1).day);
            groups.push([label,slice.reduce((total,x)=>total+Number(x[key]),0)]);
          }
          const max=Math.max(1,...groups.map(([,value])=>value));
          const list=element('ul',null,chartValues);list.className='analytics-list';
          for(const [label,value] of groups) {
            const item=element('li',null,list);
            element('span',label,item);
            const track=element('span',null,item);track.className='analytics-track';track.setAttribute('aria-hidden','true');
            element('span',null,track).style.width=100*value/max+'%';
            const point=element('span',format(value),item);point.tabIndex=0;
            point.title=legends[key]+' · '+label;
            point.setAttribute('aria-label',legends[key]+' '+format(value)+' entre '+label);
          }
        }
        metric.onchange=paintChart;paintChart();
        const distribution=element('div',null,body);distribution.className='traffic-distribution';
        breakdown(distribution,'Origens de tráfego',data.acquisition);
        breakdown(distribution,'Dispositivos',data.devices,x=>devices[x.label] || x.label);
        breakdown(distribution,'Países',data.countries,x=>x.label?countries.of(x.label):'Indisponível');
        breakdown(distribution,'Vendas por categoria',data.categories);
        const colours=section('Vendas por cor exterior e interior',body);
        const {items,configuredUnits,unassignedUnits}=configurationSales;
        if(items.length) {
          const ranking=makeTable(['Modelo','Cor exterior','Interior','Unidades vendidas','Quota das unidades classificadas','Receita sem IVA'],colours);
          for(const item of items) row(ranking,[item.name,item.exterior,item.interior,numeric(item.units),ratio(item.units,configuredUnits),amount(item.revenue)]);
        } else element('p','Sem vendas com combinação registada neste período.',colours);
        if(unassignedUnits) element('p',`${numeric(unassignedUnits)} unidades vendidas sem combinação registada nos modelos com combinações.`,colours);
        breakdown(distribution,'Etapas de contacto',[
          {label:'Cliques de contacto',value:data.contactClicks},{label:'Formulários iniciados',value:data.formStarts},
          {label:'Envios aceites',value:data.formSubmissions},{label:'Contactos registados',value:data.leads},
          {label:'Qualificados',value:data.qualified},{label:'Pedidos de financiamento',value:data.finance},
          {label:'Pedidos de test drive',value:data.testDrives},{label:'Vendas associadas a contactos do período',value:data.linkedLeadsSold}
        ]);
        if(!product.value) {
          const ranks=section('Desempenho dos produtos',body);
          const rank=field(ranks,'Ordenar por','views','text',{views:'Visualizações',leads:'Pedidos',sales:'Vendas',margin:'Margem'});
          const ranking=element('div',null,ranks);
          function paintRanking() {
            ranking.replaceChildren();
            const rows=data.products[rank.value];
            if(!rows.length) {element('p','Sem produtos neste ranking.',ranking);return;}
            const table=makeTable(['Produto','Vistas','Pedidos','Vendas','Receita','Margem','Ação'],ranking);
            for(const item of rows) {
              const tr=row(table,[item.name,item.views,item.leads,item.sales,amount(item.revenue),ratio(item.profit,item.revenue)]);
              if(item.views>=30 && item.leads===0) element('small',' 30 ou mais vistas sem pedidos',tr.cells[0]);
              button('Analisar',element('td',null,tr),()=>{product.value=item.id;return run();});
            }
          }
          rank.onchange=paintRanking;paintRanking();
        }
        const campaignSection=section('Desempenho das campanhas',body);
        if(!data.campaigns.length) element('p','Sem campanhas para este intervalo.',campaignSection);
        else {
          element('p','Atribuição à campanha UTM da sessão com consentimento ou à campanha selecionada no pedido ou venda. Os custos só são comparados quando o período inclui a campanha inteira e não há filtro de produto.',campaignSection);
          const table=makeTable(['Campanha','Sessões','Pedidos','Qualificados','Vendas','Receita','Custo por pedido','Custo por aquisição','ROAS'],campaignSection);
          for(const item of data.campaigns) {
            const cost=!product.value && !category.value && item.starts_on>=from.value && item.ends_on && item.ends_on<=to.value ? item.actual_cost:null;
            row(table,[item.name,item.sessions,item.leads,item.qualified,item.sales,amount(item.revenue),
              cost!=null && item.leads?amount(cost/item.leads):'—',cost!=null && item.sales?amount(cost/item.sales):'—',
              cost>0 && item.sales?count.format(item.revenue/cost)+'×':'—']);
          }
        }
      } catch {
        if(request===version && body.isConnected) {
          status.textContent='Não foi possível carregar o relatório. Confirme se as migrações comerciais estão instaladas.';
          button('Tentar novamente',body,run);
        }
      } finally {if(request===version) body.removeAttribute('aria-busy');}
    }
    presets.onchange=()=>{if(presets.value) {const range=analyticsPeriod(Number(presets.value));from.value=range.start;to.value=range.end;}return run();};
    for(const input of [from,to]) input.onchange=()=>{presets.value='';return run();};
    product.onchange=run;
    category.onchange=run;
    compare.onchange=run;
    void run();
  }

  async function manualLead() {
    heading('Novo contacto','Regista um pedido recebido fora do formulário do site.');
    const [products,campaigns]=await Promise.all([productOptions(),campaignOptions()]);
    const form=panel('Dados do cliente');
    const name=field(form,'Nome');name.required=true;
    const email=field(form,'Email','','email');
    const phone=field(form,'Telefone','','tel');
    const company=field(form,'Empresa');
    const product=field(form,'Produto de interesse','','text',options(products,'id','name','Sem produto'));
    const source=field(form,'Origem','telefone','text',{telefone:'Telefone',whatsapp:'WhatsApp',loja:'Loja',email:'Email',outro:'Outro'});
    const campaign=field(form,'Campanha','','text',options(campaigns,'id','name','Sem campanha'));
    const value=pricedField(form,'Valor estimado (€)');
    const date=field(form,'Próximo contacto','','date');
    const message=field(form,'Resumo do pedido','','textarea');message.required=true;message.minLength=2;
    submitButton(form,'Registar contacto',async()=>{
      if(!text(email) && text(phone).length<5) throw new Error('Indique um email ou um telefone válido.');
      const checks=[];
      if(text(email)) checks.push(query(select('cms_enquiries','id').ilike('email',text(email).replace(/[\\%_]/g,'\\$&')).limit(1)));
      if(text(phone)) checks.push(query(select('cms_enquiries','id').eq('phone',text(phone)).limit(1)));
      if((await Promise.all(checks)).some(matches=>matches.length) && !confirm('Já existe um pedido com este contacto. Registar um novo pedido?')) return;
      await query(db.from('cms_enquiries').insert({name:text(name),email:text(email).toLowerCase() || null,phone:text(phone) || null,company:text(company)||null,
        product_id:product.value||null,source:source.value,message:text(message),assigned_to:memberId(),campaign_id:campaign.value||null,
        estimated_value:number(value),follow_up:date.value||null}).select('id').single());
      done('Contacto registado.');
      await ui.enquiriesPage();
    });
  }

  return {inventory,sales,campaigns,intelligence,manualLead};
}

import { vatAmount,withVat } from './admin.ui.mjs';

export const initialReferences = ['30','29','28','27','26','2','9','5','7','6'];
export const optionLabels = {
  interior:'Interior',wheels:'Wheels',roof:'Roof',hood:'Front hood',mirrors:'Mirrors',equipment:'Optional equipment'
};
export const initialOptions = {
  interior:['Black','Beige','White'], wheels:['Black','Silver'],
  roof:['Body colour','Black','White','Custom'], hood:['Body colour','Black','White','Custom'],
  mirrors:['Body colour','Black','White','Custom'], equipment:[]
};
export const statusLabels = {
  draft:'Draft',pending_approval:'Pending Approval',ready:'Ready to Send',sent:'Sent to Supplier',quotation:'Awaiting Quotation',
  confirmed:'Supplier Confirmed',deposit:'Deposit Paid',production:'In Production',ready_shipping:'Ready for Shipping',
  shipped:'Shipped',customs:'In Customs',received:'Received',completed:'Completed',cancelled:'Cancelled'
};

const children = (node,name) => Array.from(node?.children || []).filter(child=>child.localName===name);
const descendants = (node,name) => Array.from(node?.getElementsByTagNameNS('*',name) || []);
const attributes = (node,name) => Array.from(node?.attributes || []).find(attribute=>attribute.localName===name)?.value;
const textOf = (node,name) => children(node,name)[0]?.textContent || '';
const normalize = name=>String(name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const cellColumn = ref=>ref?.match(/^[A-Z]{1,3}/)?.[0] || '';

function packagePath(part,target) {
  if(!target || /[\\%?#:]/.test(target)) return null;
  const resolved=new URL(target,new URL('/'+part,'https://xlsx.invalid'));
  return resolved.origin==='https://xlsx.invalid' ? resolved.pathname.slice(1) : null;
}

export async function inspectCatalogue(data,{unzipSync,DOMParser:Parser}) {
  const input=new Uint8Array(data);
  if(input.byteLength>12_000_000) throw Error('Escolha um ficheiro XLSX até 12 MB.');
  let expanded=0;
  const entries=unzipSync(input,{filter:entry=>{
    if(!/^xl\/(?:workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|(?:worksheets|drawings)\/(?:_rels\/)?[^/]+\.xml(?:\.rels)?|media\/[^/]+\.(?:png|jpe?g))$/i.test(entry.name))return false;
    expanded+=entry.originalSize;
    if(expanded>50_000_000 || entry.originalSize>8_000_000) throw Error('O conteúdo do ficheiro é demasiado grande.');
    return true;
  }});
  const parser=new Parser();
  const xml=(path,optional=false)=>{
    if(!entries[path] && optional)return null;
    if(!entries[path])throw Error('O ficheiro XLSX tem uma estrutura incompleta.');
    const source=new TextDecoder().decode(entries[path]);
    if(/<!DOCTYPE|<!ENTITY/i.test(source))throw Error('O ficheiro contém XML não suportado.');
    const result=parser.parseFromString(source,'application/xml');
    if(!result.documentElement || descendants(result,'parsererror').length)throw Error('O ficheiro contém XML inválido.');
    return result;
  };
  const links=part=>{
    const index=part.lastIndexOf('/');
    const file=part.slice(0,index+1)+'_rels/'+part.slice(index+1)+'.rels';
    return new Map(descendants(xml(file,true),'Relationship').filter(item=>attributes(item,'TargetMode')!=='External')
      .map(item=>[attributes(item,'Id'),packagePath(part,attributes(item,'Target'))]));
  };
  const shared=descendants(xml('xl/sharedStrings.xml',true),'si').map(item=>descendants(item,'t').map(node=>node.textContent).join(''));
  const workbook='xl/workbook.xml';
  const paths=links(workbook);
  const sheets=descendants(xml(workbook),'sheet').map(sheet=>{
    const path=paths.get(attributes(sheet,'id'));
    if(!path || !entries[path])return null;
    const document=xml(path);
    const rows=descendants(document,'row').slice(0,2000).map(row=>{
      const values={};
      for(const cell of children(row,'c')) {
        const key=cellColumn(attributes(cell,'r'));
        const raw=textOf(cell,'v');
        const kind=attributes(cell,'t');
        if(key)values[key]=kind==='s' ? shared[Number(raw)] || '' : kind==='inlineStr' ?
          descendants(cell,'t').map(value=>value.textContent).join('') : raw;
      }
      return {number:Number(attributes(row,'r')),values};
    });
    const pictures=new Map();
    const drawingPath=links(path).get(attributes(descendants(document,'drawing')[0],'id'));
    if(drawingPath && entries[drawingPath]) {
      const media=links(drawingPath);
      for(const anchor of Array.from(xml(drawingPath).documentElement.children)) {
        const origin=children(anchor,'from')[0];
        const key=Number(textOf(origin,'row'))+1;
        const imagePath=media.get(attributes(descendants(anchor,'blip')[0],'embed'));
        if(!origin || !entries[imagePath])continue;
        const image=entries[imagePath];
        const extension=image[0]===137 && image[1]===80 && image[2]===78 && image[3]===71 ? 'png' :
          image[0]===255 && image[1]===216 && image[2]===255 ? 'jpeg' : null;
        if(extension) {
          if(!pictures.has(key)) pictures.set(key,[]);
          pictures.get(key).push({column:Number(textOf(origin,'col'))+1,bytes:image,extension});
        }
      }
    }
    return {name:attributes(sheet,'name'),rows,pictures};
  }).filter(Boolean);
  if(!sheets.length)throw Error('O ficheiro não contém folhas legíveis.');
  return sheets;
}

export function suggestedMapping(sheet) {
  const aliases=['colour no.','colour reference','color reference','referência','referencia','colour no','ref','reference'];
  const header=sheet.rows.find(item=>Object.values(item.values).some(value=>aliases.includes(normalize(value)))) || sheet.rows[0];
  const find=re=>Object.keys(header?.values || {}).find(key=>re.test(normalize(header.values[key]))) || '';
  return {header:header?.number || 1,reference:find(/refer|colour no|color no|^ref$/),name:find(/name|nome/),
    image:find(/photo|imagem|fotografia/),hex:find(/hex/),description:find(/descri|notas|notes/)};
}

export function mappedColours(sheet,map,existing=[]) {
  if(!map.reference)throw Error('Associe a coluna da referência.');
  const references=new Set(existing.map(item=>normalize(item.reference)));
  return sheet.rows.filter(row=>row.number>Number(map.header)).flatMap(row=>{
    const value=key=>String(row.values[map[key]] || '').trim();
    const reference=value('reference'),name=value('name'),description=value('description'),hex=value('hex');
    if(!reference && !name && !description && !hex)return [];
    const image=(sheet.pictures.get(row.number) || []).find(item=>!map.image || item.column===columnNumber(map.image));
    const original=normalize(reference);
    const issue=!reference?'Referência em falta.':reference.length>80?'Referência demasiado longa.':
      references.has(original)?'Referência duplicada.':hex&&!/^#[0-9a-f]{6}$/i.test(hex)?'Cor hexadecimal inválida.':
      name.length>150||description.length>5000?'Texto demasiado longo.':'';
    if(original) references.add(original);
    return [{row:row.number,reference,name,hex,description,image,issue}];
  });
}

const columnNumber=label=>Array.from(label).reduce((total,letter)=>total*26+letter.charCodeAt(0)-64,0);
const decimal=value=>value==null || value==='' ? null : Number(value);
const euroRate=order=>order.currency==='EUR'?1:Number(order.eur_rate);

export function containerAllocation(order,vehicles) {
  const shipping=decimal(order.shipping);
  const rate=euroRate(order);
  const total=shipping==null || !(rate>0)?null:shipping*rate+Number(order.container_cost_eur || 0);
  return {total,perVehicle:total!=null && vehicles>0?total/vehicles:null};
}

export function orderTotals(lines,order,parts=[]) {
  const ordered=lines.filter(line=>Number(line.quantity)>0);
  const units=ordered.reduce((total,line)=>total+Number(line.quantity),0);
  const billable=[...ordered,...parts];
  const absent=billable.filter(line=>decimal(line.unit_price)==null).length;
  const subtotalCents=billable.reduce((total,line)=>total+Number(line.quantity)*Math.round((decimal(line.unit_price) || 0)*100),0);
  const cents=key=>Math.round(Number(order[key] || 0)*100);
  const supplierTotal=absent?null:(subtotalCents-cents('discount')+cents('expenses'))/100;
  return {units,remaining:Number(order.target)-units,models:new Set(ordered.map(line=>line.model_id)).size,configurations:ordered.length,
    absent,subtotal:subtotalCents/100,supplierTotal,total:supplierTotal==null || decimal(order.shipping)==null ? null :
      supplierTotal+cents('shipping')/100};
}
export function landedCosts(lines,order,parts=[]) {
  const {units,total,subtotal}=orderTotals(lines,order,parts);
  const rate=euroRate(order);
  const container=containerAllocation(order,units);
  const profile=order.cost_profile || order.cms_purchase_order_cost_profiles || {};
  const otherCosts=Array.isArray(profile.other_costs)?profile.other_costs:[];
  const legalisation=Number(profile.legalisation_per_vehicle_eur || 0)*units;
  const otherTotal=otherCosts.reduce((sum,cost)=>sum+Number(cost.amount_eur || 0)*(cost.unit==='vehicle'?units:1),0);
  const vehicleCharges=(Number(order.per_vehicle_cost_eur || 0)+Number(profile.legalisation_per_vehicle_eur || 0)+
    otherCosts.filter(cost=>cost.unit==='vehicle').reduce((sum,cost)=>sum+Number(cost.amount_eur || 0),0))*units;
  const extra=['insurance','duties','taxes','homologation_cost'].reduce((sum,key)=>sum+Number(order[key] || 0),0);
  const landed=total==null || !(rate>0)?null:total*rate+extra+Number(order.container_cost_eur || 0)+
    Number(order.per_vehicle_cost_eur || 0)*units+legalisation+otherTotal;
  const standalone=parts.reduce((sum,line)=>sum+Number(line.quantity)*Number(line.unit_price || 0),0);
  const ordered=[...lines.filter(line=>Number(line.quantity)>0),...parts];
  const sales=ordered.length && ordered.every(line=>line.snapshot?.retail_price!=null)?
    ordered.reduce((sum,line)=>sum+Number(line.quantity)*Number(line.snapshot.retail_price),0):null;
  // Only costs shared with spare parts are split by merchandise value. Freight and per-vehicle charges go to vehicles.
  const directVehicleCosts=(container.total ?? 0)+vehicleCharges;
  const vehicleCosts=landed==null?null:subtotal?(landed-directVehicleCosts)*(subtotal-standalone)/subtotal+directVehicleCosts:landed;
  const profit=sales==null || landed==null?null:sales-landed;
  const perVehicle=units && vehicleCosts!=null?vehicleCosts/units:null;
  return {landed,container,perVehicle,legalisation,otherTotal,sales,profit,vat:vatAmount(landed),landedWithVat:withVat(landed),
    perVehicleWithVat:withVat(perVehicle),salesWithVat:withVat(sales),
    margin:profit!=null && sales>0?profit/sales:null,
    outstanding:total==null?null:Math.max(0,total-Number(order.paid || 0))};
}

const colours = {blue:'082746',accent:'2B77B8',light:'EDF4FC',white:'FFFFFF',ink:'12314C'};
const fill=argb=>({type:'pattern',pattern:'solid',fgColor:{argb:'FF'+argb}});

export function receivingLines(order,lines,parts,vehicles,receivedParts) {
  const legacyDelivery=['received','completed'].includes(order.status) && !receivedParts.length;
  const vehicleCounts=Map.groupBy(vehicles,item=>item.position);
  const partCounts=Map.groupBy(receivedParts,item=>item.ordered_part_id);
  return {
    vehicleLines:lines.filter(line=>line.quantity>0).map(line=>({...line,
      pending:line.quantity-(vehicleCounts.get(line.position)?.length || 0)})),
    partLines:parts.map(part=>({...part,pending:legacyDelivery?0:part.quantity-(partCounts.get(part.part_id) || [])
      .reduce((sum,item)=>sum+item.quantity,0)}))
  };
}

export function receiptChecklistWorkbook(Excel,{order,generatedAt,rows}) {
  const book=new Excel.Workbook();
  book.creator='Luzion';
  const sheet=book.addWorksheet('Conferência',{
    views:[{state:'frozen',ySplit:6,showGridLines:false}],
    pageSetup:{orientation:'landscape',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'6:6'},
    headerFooter:{oddFooter:'&LConferência Luzion | '+order.number+'&RPágina &P de &N'}
  });
  sheet.columns=[17,31,43,12,12,12,12,32].map(width=>({width}));
  sheet.mergeCells('A1:H1');
  sheet.getCell('A1').value='Luzion | Conferência da encomenda '+order.number;
  sheet.getCell('A1').font={name:'Calibri',size:16,bold:true,color:{argb:'FF'+colours.blue}};
  sheet.getRow(1).height=27;
  sheet.mergeCells('A2:H2');
  sheet.getCell('A2').value='Fornecedor: '+order.supplier_snapshot.name;
  sheet.mergeCells('A3:D3');
  sheet.getCell('A3').value='Responsável: _________________________________________';
  sheet.mergeCells('E3:H3');
  sheet.getCell('E3').value='Data da conferência: ______________________';
  sheet.getRow(3).height=23;
  sheet.mergeCells('A4:H4');
  sheet.getCell('A4').value='Registo do sistema em '+generatedAt+' (Lisboa). Conte apenas o que chegou nesta entrega.';
  sheet.getRow(6).values=['Linha / referência','Material','Configuração encomendada','Encomendado','Já registado','Por receber','Contado agora','VIN / chassis ou diferenças'];
  sheet.getRow(6).height=25;
  for(const item of rows) {
    const row=sheet.addRow([item.reference,item.material,item.configuration,item.quantity,item.quantity-item.pending,item.pending,null,null]);
    row.height=Math.min(380,Math.max(30,Math.ceil(item.configuration.length/41)*13+6));
  }
  const edge={style:'thin',color:{argb:'FFBDC7D2'}};
  for(let index=6;index<=sheet.rowCount;index++) {
    const header=index===6;
    for(let column=1;column<=8;column++) {
      const cell=sheet.getCell(index,column);
      cell.font={name:'Calibri',size:11,bold:header,color:{argb:'FF'+colours.ink}};
      cell.alignment={vertical:'middle',horizontal:column>=4 && column<=7?'center':'left',wrapText:true};
      cell.border={top:edge,left:edge,bottom:edge,right:edge};
      if(header)cell.fill=fill(colours.light);
    }
  }
  sheet.pageSetup.printArea='A1:H'+sheet.rowCount;
  return book;
}

export function inventoryWorkbook(Excel,products,stockDate) {
  const book=new Excel.Workbook();
  book.creator='Luzion';
  const sheet=book.addWorksheet('Inventário',{
    views:[{state:'frozen',ySplit:5,showGridLines:false}],
    pageSetup:{orientation:'landscape',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'5:5'},
    headerFooter:{oddFooter:'&LInventário Luzion&RPágina &P de &N'}
  });
  sheet.columns=[42,20,17,18,40].map(width=>({width}));
  sheet.mergeCells('A1:E1');
  sheet.getCell('A1').value='Luzion | Folha de contagem de inventário';
  sheet.getCell('A1').font={name:'Calibri',size:16,bold:true,color:{argb:'FF'+colours.blue}};
  sheet.getRow(1).height=27;
  sheet.mergeCells('A2:E2');
  sheet.getCell('A2').value='Stock registado em '+stockDate+' (hora de Lisboa). Inclui unidades reservadas.';
  sheet.mergeCells('A3:B3');
  sheet.getCell('A3').value='Responsável: ___________________________________';
  sheet.mergeCells('C3:E3');
  sheet.getCell('C3').value='Data e local da contagem: ________________________________________';
  sheet.getRow(3).height=23;
  sheet.getRow(5).values=['Produto','Referência','Stock registado','Quantidade contada','Observações'];
  sheet.getRow(5).height=24;
  const edge={style:'thin',color:{argb:'FFBDC7D2'}};
  for(const product of products) {
    sheet.addRow([product.name,product.sku || null,product.stock_quantity ?? 'Por confirmar',null,null]).height=30;
  }
  for(let index=5;index<=sheet.rowCount;index++) {
    const header=index===5;
    for(let column=1;column<=5;column++) {
      const cell=sheet.getCell(index,column);
      cell.font={name:'Calibri',size:11,bold:header,color:{argb:'FF'+colours.ink}};
      cell.alignment={vertical:'middle',horizontal:column===3 || column===4?'center':'left',wrapText:true};
      cell.border={top:edge,left:edge,bottom:edge,right:edge};
      if(header)cell.fill=fill(colours.light);
    }
  }
  sheet.pageSetup.printArea='A1:E'+sheet.rowCount;
  return book;
}

const terms=['interior','wheels','roof','hood','mirrors'];
const labelColour=item=>item.colour_name_status==='suggested' && item.colour_name ? item.colour_name+' (suggested)' : item.colour_name || '';

export async function purchaseWorkbook(Excel,{order,lines,catalogue,loadImage,logo,parts=[]}) {
  const book=new Excel.Workbook();
  book.creator='Luzion';
  book.calcProperties.fullCalcOnLoad=true;
  const sections={
    'Purchase Order':[['Line','Vehicle model / reference','Supplier photo','Exterior ref.','Catalogue colour','Custom colour','Quantity','Interior','Wheels',
      'Roof','Front hood','Mirrors','Optional equipment','Unit price','Line total','Supplier instructions'],[7,25,26,13,26,22,10,16,15,19,19,19,27,15,16,48]],
    'Vehicle Catalogue':[['Manufacturer','Vehicle model','Model ref.','Supplier photo','Exterior ref.','Colour name','Options','Availability'],[25,27,16,26,14,29,60,17]],
    'Supplier Options':[['Vehicle model','Option','Supplier information','Reference photo'],[26,21,80,28]],
    'Order Summary':[['Group','Reference','Quantity / Value'],[31,38,26]]
  };
  if(order.costing_enabled) {
    delete sections['Vehicle Catalogue'];
    delete sections['Supplier Options'];
  }
  if(parts.length || order.costing_enabled)sections['Spare Parts']=[['OEM reference','Part','Quantity','Unit price','Line total','Photo'],[21,32,12,16,16,26]];
  if(order.costing_enabled || lines.some(line=>line.snapshot.supplier_options?.length))sections['Configuration Details']=[
    ['Vehicle line','Model reference','Group','Option reference','Option name','Supplier name'],[14,21,24,21,28,28]];
  for(const [name,[columns,widths]] of Object.entries(sections)) {
    const sheet=book.addWorksheet(name,{views:[{state:'frozen',ySplit:8}],pageSetup:{
      orientation:'landscape',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'8:8'
    }});
    sheet.columns=widths.map(width=>({width}));
    sheet.mergeCells(1,1,1,columns.length);
    sheet.getCell('A1').value='LUZION  |  '+name.toUpperCase();
    sheet.getRow(1).height=33;
    sheet.getCell('A1').font={bold:true,size:19,color:{argb:'FFFFFFFF'}};
    sheet.getRow(1).fill=fill(colours.blue);
    sheet.getRow(8).values=columns;
    sheet.getRow(8).height=31;
    sheet.getRow(8).eachCell(cell=>{
      cell.fill=fill(colours.accent);cell.font={bold:true,color:{argb:'FFFFFFFF'}};
      cell.alignment={vertical:'middle',wrapText:true};
    });
    if(logo) {
      const id=book.addImage({buffer:logo,extension:'png'});
      sheet.addImage(id,{tl:{col:columns.length-1.85,row:0.1},ext:{width:118,height:28}});
    }
  }
  const placed=new Map();
  async function photo(sheet,row,col,path) {
    if(!path)return;
    if(!placed.has(path)) {
      const media=await loadImage(path);
      if(!media)throw Error('Não foi possível incluir uma fotografia do fornecedor no Excel.');
      placed.set(path,{id:book.addImage({buffer:media.bytes,extension:media.extension}),width:media.width,height:media.height});
    }
    const image=placed.get(path);
    if(image.width && image.height) {
      const maxWidth=sheet.getColumn(col).width*7-14;
      const factor=Math.min(maxWidth/image.width,96/image.height);
      sheet.addImage(image.id,{tl:{col:col-0.95,row:row.number-0.95},
        ext:{width:Math.round(image.width*factor),height:Math.round(image.height*factor)},editAs:'oneCell'});
    }else {
      sheet.addImage(image.id,{tl:{col:col-0.94,row:row.number-0.94},br:{col:col-0.06,row:row.number-0.06},editAs:'oneCell'});
    }
    row.height=82;
  }
  function append(sheet,values) {
    const row=sheet.addRow(values);row.height=27;
    for(let i=1;i<=sheet.columnCount;i++) {
      const cell=row.getCell(i);cell.fill=fill(row.number%2?colours.light:colours.white);
      cell.font={name:'Calibri',size:11,color:{argb:'FF'+colours.ink}};
      cell.alignment={vertical:'middle',wrapText:true};
    }
    return row;
  }
  function filter(sheet,width) {
    sheet.autoFilter={from:{row:8,column:1},to:{row:sheet.rowCount,column:width}};
  }
  function formula(cell,expression,result) {cell.value={formula:expression,result};}
  const currencyFormat='"'+order.currency+'" #,##0.00;[Red]"-'+order.currency+'" #,##0.00';
  const sheet=book.getWorksheet('Purchase Order');
  const supplier=order.supplier_snapshot;
  const totals=orderTotals(lines,order,parts);
  sheet.getRow(2).values=['Purchase order',order.number,'Order date',order.order_date,'Status',statusLabels[order.status]];
  sheet.getRow(3).values=['Supplier',supplier.name,'Contact',supplier.contact || '', 'Email',supplier.email || ''];
  sheet.getRow(4).values=['Country',supplier.country || '','Telephone',supplier.phone || '', 'WhatsApp / WeChat',supplier.messenger || ''];
  sheet.getRow(5).values=['Currency',order.currency,'Target quantity',order.target,'Total quantity','', 'Expected delivery',order.expected_date || ''];
  sheet.getRow(6).values=['Company',order.company_snapshot.company_name,'Details',order.company_snapshot.company_details];
  sheet.getRow(7).values=['Payment terms',supplier.payment_terms || '','Shipping conditions',supplier.shipping_terms || ''];
  for(const line of lines) {
    const item=line.snapshot,config=line.configuration;
    const shared=item.supplier_options || [];
    const sharedExterior=shared.find(option=>option.slot==='exterior');
    const sharedValue=slot=>shared.filter(option=>option.slot===slot).map(option=>option.reference+' '+(option.supplier_name || option.name)).join(', ');
    for(const option of shared)append(book.getWorksheet('Configuration Details'),[
      line.position,item.reference,option.group,option.reference,option.name,option.supplier_name]);
    const instructions=[line.instructions,...shared.map(option=>option.group+': '+option.reference+' '+(option.supplier_name || option.name)),
      ...terms.filter(key=>config[key]==='Custom').map(key=>optionLabels[key]+': '+(config[key+'_custom'] || 'Confirm with supplier'))].filter(Boolean).join('\n');
    const row=append(sheet,[line.position,[item.model,item.reference].filter(Boolean).join(' · '),'',sharedExterior?.reference || item.colour_reference,
      sharedExterior?.supplier_name || sharedExterior?.name || labelColour(item),config.custom_colour,line.quantity,
      ...terms.map(key=>sharedValue(key) || config[key]),
      (config.equipment || []).join(', '),decimal(line.unit_price),'',instructions]);
    const r=row.number;
    formula(row.getCell(15),`IF(OR(G${r}=0,NOT(ISNUMBER(N${r}))),"",ROUND(G${r}*N${r},2))`,
      !line.quantity || line.unit_price==null?'':Number(line.unit_price)*line.quantity);
    for(const n of [14,15])row.getCell(n).numFmt=currencyFormat;
    row.getCell(7).dataValidation={type:'whole',operator:'between',formulae:[0,100000],showErrorMessage:true};
    for(const [index,key] of terms.entries()) {
      const list=item.options?.[key] || [];
      const values=list.join(',');
      if(!sharedValue(key) && list.length && values.length<250 && list.every(choice=>!/[,"]/.test(choice))) {
        row.getCell(8+index).dataValidation={type:'list',allowBlank:true,formulae:['"'+values+'"'],showErrorMessage:true};
      }
    }
    await photo(sheet,row,3,item.image || sharedExterior?.image);
  }
  const end=Math.max(9,sheet.rowCount);
  formula(sheet.getCell('F5'),`SUM(G9:G${end})`,totals.units);
  filter(sheet,16);
  const catalog=book.getWorksheet('Vehicle Catalogue');
  const options=book.getWorksheet('Supplier Options');
  for(const model of order.costing_enabled?[]:catalogue) {
    const choices=Object.entries(optionLabels).flatMap(([key,label])=>model.options?.[key]?.length?[label+': '+model.options[key].join(', ')]:[]);
    const colourPhotos=new Set((model.colours || []).map(colour=>colour.image));
    for(const path of new Set([model.image,...(model.images || [])])) {
      if(!path || colourPhotos.has(path) || (!model.colours?.length && path===model.image))continue;
      const row=append(catalog,[model.manufacturer,model.name,model.reference,'','','',choices.join('\n'),'Available']);
      await photo(catalog,row,4,path);
    }
    for(const colour of model.colours?.length ? model.colours : [{}]) {
      const row=append(catalog,[model.manufacturer,model.name,model.reference,'',colour.reference,labelColour({
        colour_name:colour.name,colour_name_status:colour.name_status}),choices.join('\n'),'Available']);
      await photo(catalog,row,4,colour.image || model.image);
    }
    for(const [key,label] of Object.entries(optionLabels)) {
      if(model.options?.[key]?.length)append(options,[model.name,label,model.options[key].join(', ')]);
    }
    for(const example of model.options?.examples || []) {
      if(example.kind==='visualisation')continue;
      const row=append(options,[model.name,example.label,example.description]);
      await photo(options,row,4,example.image);
    }
    for(const note of model.options?.source_notes || [])append(options,[model.name,'Supplier note',note]);
  }
  if(options && order.company_snapshot.supplier_instructions)append(options,['','Luzion instructions',order.company_snapshot.supplier_instructions]);
  if(catalog)filter(catalog,8);
  if(options)filter(options,4);
  const summary=book.getWorksheet('Order Summary');
  const partsSheet=book.getWorksheet('Spare Parts');
  if(partsSheet)for(const part of parts) {
    const row=append(partsSheet,[part.snapshot.reference,part.snapshot.name,part.quantity,decimal(part.unit_price)]);
    if(part.unit_price!=null)formula(row.getCell(5),`ROUND(C${row.number}*D${row.number},2)`,part.quantity*part.unit_price);
    for(const column of [4,5])row.getCell(column).numFmt=currencyFormat;
    await photo(partsSheet,row,6,part.snapshot.image);
  }
  const valueAt=key=>line=>sheet.getRow(line.position+8).getCell(key).value;
  for(const [group,column] of [['Vehicle model','B'],['Exterior colour','E'],['Exterior reference','D'],['Interior','H']]) {
    const get=valueAt(column);
    const byValue=new Map();
    for(const line of lines) {
      const value=get(line) || '';byValue.set(value,(byValue.get(value) || 0)+line.quantity);
    }
    for(const [value,quantity] of byValue) {
      const row=append(summary,[group,value]);
      const source="'Purchase Order'!";
      formula(row.getCell(3),`SUMIF(${source}${column}9:${column}${end},IF(B${row.number}="","",SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(B${row.number},"~","~~"),"*","~*"),"?","~?")),${source}G9:G${end})`,quantity);
    }
  }
  function summaryValue(label,value,expression,financial=false) {
    const row=append(summary,['Summary',label,value]);
    if(expression)formula(row.getCell(3),expression,value);
    if(financial)row.getCell(3).numFmt=currencyFormat;
    return 'C'+row.number;
  }
  summaryValue('Total quantity',totals.units,"'Purchase Order'!F5");
  const partsEnd=parts.length?partsSheet.rowCount:null;
  const unknown=summaryValue('Lines with missing prices',totals.absent,
    `COUNTIF('Purchase Order'!G9:G${end},">0")-COUNT('Purchase Order'!O9:O${end})`+
    (partsEnd?`+COUNTA('Spare Parts'!A9:A${partsEnd})-COUNT('Spare Parts'!D9:D${partsEnd})`:''));
  const subtotal=summaryValue('Known-price subtotal',totals.subtotal,`SUM('Purchase Order'!O9:O${end})`+
    (partsEnd?`+SUM('Spare Parts'!E9:E${partsEnd})`:''),true);
  const discount=summaryValue('Discount',Number(order.discount),null,true);
  const shipping=summaryValue('Estimated shipping',decimal(order.shipping),null,true);
  const expenses=summaryValue('Additional expenses',Number(order.expenses),null,true);
  summaryValue('Order total',totals.total??'',`IF(OR(${unknown}>0,NOT(ISNUMBER(${shipping}))),"",ROUND(${subtotal}-${discount}+${shipping}+${expenses},2))`,true);
  if(order.instructions)append(summary,['Supplier instructions',order.instructions]);
  if(order.costing_enabled && order.company_snapshot.supplier_instructions)append(summary,['Luzion instructions',order.company_snapshot.supplier_instructions]);
  if(!lines.some(line=>line.quantity>0) && !parts.length)append(summary,['Order note','Set the intended quantities before placing an order.']);
  append(summary,['Pricing note','Blank prices or shipping estimates require a quotation.']);
  return book;
}

import { checklistRows, parseSerials, receiptKey, receiptProgress } from './receipts.js';

const receiptSpecifications=(line,labels,finishLabel)=>[
  ['Modelo',line.snapshot.model],
  ['Cor exterior',line.snapshot.colour_name || line.snapshot.colour_reference || line.configuration.custom_colour],
  ...Object.entries(labels).filter(([key])=>key!=='equipment').map(([key,label])=>[
    label, line.configuration[key]==='Custom' && line.configuration[key+'_custom']?
      line.configuration[key+'_custom']:finishLabel(line.configuration[key])
  ]),
  ...(line.configuration.equipment || []).map(value=>{
    const separator=value.indexOf(': ');
    return separator===-1?['Equipamento',value]:[value.slice(0,separator),value.slice(separator+2)];
  }),
  ...(line.snapshot.supplier_options || []).map(option=>[option.group,option.name])
].filter(([,value])=>value);

const issues={missing:'Em falta',damaged:'Danificado',wrong_variant:'Variante errada'};

function variantEditor({element,field},controls,item,{supplierColours,exteriorOptions,optionLinks,supplierOptions,optionGroups}) {
  const orderedOptions=item.source.configuration?.supplier_options || [];
  const orderedExterior=orderedOptions.find(id=>exteriorOptions.some(option=>option.id===id));
  const originalColour=item.source.colour_id?'colour:'+item.source.colour_id:
    orderedExterior?'option:'+orderedExterior:'';
  const colour=field(controls,'Cor exterior recebida','','text',{'':'Selecione a cor'});
  const availableColours=supplierColours.filter(value=>value.model_id===item.source.model_id &&
    (value.active!==false || value.id===item.source.colour_id));
  const shared=exteriorOptions.filter(value=>value.id===orderedExterior || (value.active!==false &&
    (optionLinks.find(link=>link.model_id===item.source.model_id && link.option_id===value.id)?.enabled ?? value.all_models)));
  for(const value of availableColours)element('option',`${value.reference} · ${value.name || 'Cor do modelo'}`,colour).value='colour:'+value.id;
  for(const value of shared)element('option',`${value.reference} · ${value.name}`,colour).value='option:'+value.id;
  colour.value=originalColour;
  const orderedSlot=slot=>item.source.snapshot.supplier_options?.find(option=>option.slot===slot)?.name;
  element('small',`Encomendado: ${item.specifications.find(([label])=>label==='Cor exterior')?.[1] || orderedSlot('exterior') || 'Não indicado'}`,colour.parentElement);
  const originalInterior=item.source.configuration?.interior || orderedSlot('interior') || '';
  const originalWheels=item.source.configuration?.wheels || orderedSlot('wheels') || '';
  const interior=field(controls,'Cor do interior recebida',originalInterior);
  const wheels=field(controls,'Jantes recebidas',originalWheels);
  for(const [input,original] of [[interior,originalInterior],[wheels,originalWheels]])
    element('small',`Encomendado: ${original || 'Não indicado'}`,input.parentElement);
  return ()=>{
    const actualInterior=interior.value.trim(),actualWheels=wheels.value.trim();
    const changedColour=colour.value!==originalColour;
    const changedInterior=actualInterior!==originalInterior;
    const changedWheels=actualWheels!==originalWheels;
    if(!changedColour&&!changedInterior&&!changedWheels)return;
    if(changedColour&&!colour.value)throw Error("Seleciona a cor exterior recebida.");
    const configuration=structuredClone(item.source.configuration || {});
    const removeSlot=slot=>{
      configuration.supplier_options=(configuration.supplier_options || []).filter(id=>
        !supplierOptions.some(option=>option.id===id && optionGroups.some(group=>
          group.id===option.group_id && group.slot===slot)));
    };
    if(changedColour) {
      removeSlot('exterior');
      if(colour.value.startsWith('option:'))configuration.supplier_options.push(colour.value.slice(7));
    }
    if(changedInterior){removeSlot('interior');configuration.interior=actualInterior;}
    if(changedWheels){removeSlot('wheels');configuration.wheels=actualWheels;}
    return {model_id:item.source.model_id,colour_id:colour.value.startsWith('colour:')?colour.value.slice(7):null,
      ...(item.source.colour_id && colour.value.startsWith('option:')?{replace_colour:true}:{}),configuration};
  };
}

export function receiptEntries(rows) {
  const serialsSeen=new Set();
  const result=rows.map(({source,kind,values})=>{
    const {accepted=0,issue=0,reason='',note='',checks=[],variant,vin='',location='',combination}=values?.() || {};
    const entry={kind,...(kind==='vehicle'?{position:source.position}:{part_id:source.part_id}),
      accepted,discrepancy_quantity:issue};
    if(![accepted,issue].every(n=>Number.isSafeInteger(n)&&n>=0) || accepted+issue>source.pending)
      throw Error('A soma das unidades aceites e das divergências não pode exceder o que falta receber.');
    if((!reason)!==(!issue) || issue && !Object.hasOwn(issues,reason))
      throw Error('Indica o motivo e a quantidade da divergência.');
    if(reason && reason!=='missing' && !note)throw Error('Descreve a divergência nas observações.');
    if(reason)entry.discrepancy=reason;
    if(note)entry.note=note;
    if(accepted && checks.length)entry.checks=checks;
    if(kind==='vehicle'){
      const serials=parseSerials(vin,accepted);
      if(location && !serials.length)throw Error('Indica os VIN para guardar a localização das unidades.');
      if(serials.some(serial=>serialsSeen.has(serial)))throw Error('Há um VIN repetido em mais de uma linha.');
      serials.forEach(serial=>serialsSeen.add(serial));
      if(serials.length)entry.serials=serials;
      if(location)entry.location=location;
      if(accepted && variant)entry.allocations=[{quantity:accepted,...variant}];
      if(combination){
        if(!accepted || !combination.exterior || !combination.interior)
          throw Error('Indica quantas unidades chegaram e confirma as cores exterior e interior para as vendas.');
        entry.combination=combination;
      }
    }
    return entry;
  });
  if(!result.some(item=>item.accepted || item.discrepancy_quantity))throw Error('Indica o material recebido ou uma divergência.');
  return result;
}

export async function saveChecklist(rpc,order,entries) {
  const args={p_order:order.id,p_version:order.version,p_receipt:await receiptKey(order,entries),p_entries:entries};
  try {await rpc('cms_confirm_supplier_checklist',args);}
  catch(error) {
    // Pre-migration API ignores serials. Only retry if the new RPC is absent.
    if(error.code!=='PGRST202')throw error;
    if(entries.some(item=>item.serials || item.combination || item.allocations?.some(row=>row.replace_colour)))
      throw Error('A associação de VIN e cores à checklist requer a atualização da base de dados.');
    await rpc('cms_confirm_supplier_receipt',args);
  }
}

function editableLine(ui,card,item,options) {
  const {element,field}=ui;
  const quantity=(parent,label)=>{
    const input=field(parent,label,0,'number');
    input.min=0;input.max=item.source.pending;input.step=1;
    return input;
  };
  const accepted=quantity(card,'Recebido agora');
  const specifications=element('fieldset',null,card);
  element('legend','Confirma as características recebidas',specifications);
  const checks=item.specifications.map(pair=>field(specifications,pair.join(' · '),false,'checkbox'));
  accepted.oninput=()=>checks.forEach(check=>{check.required=accepted.valueAsNumber>0;});
  let serials,location,variant,combination;
  if(item.kind==='vehicle'){
    const details=element('details',null,card);
    element('summary','VIN, localização e ajustes à configuração',details);
    serials=field(details,'VIN ou chassis, um por linha','','textarea');
    location=field(details,'Localização');location.maxLength=100;
    const change=field(details,'A configuração recebida é diferente',false,'checkbox');
    const controls=element('div',null,details);controls.className='proc-form-grid';controls.hidden=true;
    change.onchange=()=>{controls.hidden=!change.checked;};
    const read=variantEditor(ui,controls,item,options);
    variant=()=>{
      if(!change.checked)return;
      const updated=read();
      if(!updated)throw Error('Indica a alteração à configuração ou desmarca esta opção.');
      if(!accepted.valueAsNumber)throw Error('Indica quantas unidades chegaram com a nova configuração.');
      return updated;
    };
    const allocate=field(details,'Associar estas unidades a uma combinação para reservas e vendas',false,'checkbox');
    const pair=element('div',null,details);pair.className='proc-form-grid';pair.hidden=true;
    const exterior=field(pair,'Exterior confirmado');
    const interior=field(pair,'Interior confirmado');
    for(const input of [exterior,interior])input.maxLength=80;
    allocate.onchange=()=>{
      pair.hidden=!allocate.checked;
      exterior.required=interior.required=allocate.checked;
    };
    combination=()=>allocate.checked?{exterior:exterior.value.trim(),interior:interior.value.trim()}:null;
  }
  const problem=element('details',null,card);
  element('summary','Divergências e observações',problem);
  const reason=field(problem,'Motivo','','text',{'':'Sem divergência',...issues});
  const issue=quantity(problem,'Unidades que ficaram pendentes');
  const note=field(problem,'Observações','','textarea');note.maxLength=1000;
  item.values=()=>({
    accepted:Number(accepted.value),issue:Number(issue.value),reason:reason.value,note:note.value.trim(),
    checks:item.specifications.filter((_,index)=>checks[index].checked).map(pair=>pair.join(' · ')),
    vin:serials?.value,location:location?.value.trim(),variant:variant?.(),combination:combination?.()
  });
}

export async function renderChecklist(ui,{order,lines,parts,container,loading,orderReceipts,list,orderDetails,rpc,
  colours,rowsFrom,optionModels,labels,finishLabel,lisbonDateTime}) {
  const {db,element,done,submitButton}=ui;
  const editable=order.status==='processing'&&!order.deleted_at;
  const [accepted,[vehicles,receivedParts],receipts,supplierColours,supplierOptions,optionGroups,optionLinks]=await Promise.all([
    checklistRows(db,[order.id]),orderReceipts(order.id),
    list(()=>db.from('cms_purchase_order_receipts').select('id,received_at,entry').eq('order_id',order.id).order('received_at',{ascending:false}).order('id')),
    editable?colours():[],editable?rowsFrom('cms_supplier_options','supplier_id',order.supplier_id):[],
    editable?rowsFrom('cms_supplier_option_groups','supplier_id',order.supplier_id):[],editable?optionModels(order.supplier_id):[]
  ]);
  if(!container.isConnected)return;
  if(!accepted)throw Error('Checklist indisponível. Confirma a atualização da base de dados.');
  loading.remove();
  const progress=receiptProgress(order,lines,parts,vehicles,receivedParts,accepted);
  const groups=new Set(optionGroups.filter(group=>group.slot==='exterior').map(group=>group.id));
  const options={supplierColours,supplierOptions,optionGroups,optionLinks,
    exteriorOptions:supplierOptions.filter(item=>groups.has(item.group_id))};
  const rows=[
    ...progress.vehicleLines.map(source=>({kind:'vehicle',source,label:'Linha '+source.position+' · '+source.snapshot.model,
      specifications:receiptSpecifications(source,labels,finishLabel)})),
    ...progress.partLines.map(source=>({kind:'part',source,label:source.snapshot.name,
      specifications:[['Peça',source.snapshot.name],['Referência',source.snapshot.reference]].filter(([,v])=>v)}))
  ];
  const pending=progress.pendingVehicles+progress.pendingParts;
  element('p',order.status==='draft'?'Finaliza a encomenda antes de registar uma receção.':
    progress.received+' de '+(progress.received+pending)+' unidades recebidas · '+pending+' por receber',container);
  const form=editable?ui.panel(null,container):element('div',null,container);
  const grid=element('div',null,form);grid.className='lz-receipt-grid';
  for(const item of rows){
    const card=element('section',null,grid);
    element('h3',item.label,card);
    element('small','Encomendado · '+item.source.quantity+'   /   Recebido · '+item.source.received+'   /   Pendente · '+item.source.pending,card);
    if(editable && item.source.pending)editableLine(ui,card,item,options);
    else for(const pair of item.specifications)element('span',pair.join(' · '),card);
  }
  if(editable && pending){
    let saving=false;
    submitButton(form,'Confirmar receção',async()=>{
      if(saving)return;
      const entries=receiptEntries(rows);
      const total=entries.reduce((sum,entry)=>sum+entry.accepted,0);
      if(!confirm(total?'Dar entrada em stock de '+total+' unidade(s)? Os veículos aceites ficam publicados no catálogo.':
        'Registar divergências sem movimentar stock?'))return;
      saving=true;
      try{
        await saveChecklist(rpc,order,entries);
        done(total?'Receção registada e stock atualizado.':'Divergência registada. O material continua pendente.');
        await orderDetails(order.id,true);
      }finally{saving=false;}
    });
  }
  if(receipts.length){
    const history=element('details',null,container);
    element('summary','Histórico de receções',history);
    for(const receipt of receipts){
      element('h3',lisbonDateTime.format(new Date(receipt.received_at)),history);
      for(const entry of receipt.entry.lines || []){
        if(!entry.accepted&&!entry.discrepancy_quantity&&!entry.note)continue;
        const item=rows.find(row=>row.kind===entry.kind && (entry.kind==='vehicle'?
          row.source.position===entry.position:row.source.part_id===entry.part_id));
        element('p',[item?.label,entry.accepted+' aceites',entry.serials?.join(', '),entry.location,
          entry.combination?.exterior,entry.combination?.interior,
          entry.checks?.join(' · '),entry.discrepancy && issues[entry.discrepancy]+' · '+entry.discrepancy_quantity,
          entry.note].filter(Boolean).join(' · '),history);
      }
    }
  }
}

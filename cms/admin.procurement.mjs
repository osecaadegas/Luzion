import { inspectCatalogue,mappedColours,suggestedMapping,purchaseWorkbook,receiptChecklistWorkbook,receivingLines,containerAllocation,orderTotals,landedCosts,optionLabels } from './admin.procurement-xlsx.mjs';
import { downloadFile as download,lisbonDateTime,loadLibrary,VAT_RATE,withVat } from './admin.ui.mjs';
import { checklistRows, closedStates, incomingOrders, openStates, receiptKey, receiptProgress, receivableStates } from '../src/modules/encomendas/receipts.js';
import { renderChecklist } from '../src/modules/encomendas/checklist.js';
import { metricRow,badge } from '../src/components/metrics.js';
import {groupRows} from '../src/core/collections.js';

const bucket='luzion-procurement';
const imageTypes=['image/jpeg','image/png'];
const fileTypes=[...imageTypes,'application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
const states={draft:'Rascunho',processing:'Em processamento',pending_approval:'A aguardar aprovação',ready:'Pronta a enviar',sent:'Enviada ao fornecedor',
  quotation:'A aguardar cotação',confirmed:'Confirmada pelo fornecedor',deposit:'Sinal pago',production:'Em produção',
  ready_shipping:'Pronta para expedição',shipped:'Em trânsito',customs:'Na alfândega',received:'Recebida',completed:'Concluída',cancelled:'Cancelada'};
const transitions={draft:['pending_approval','cancelled'],pending_approval:['draft','ready','cancelled'],ready:['draft','sent','cancelled'],
  sent:['quotation','confirmed','cancelled'],quotation:['draft','confirmed','cancelled'],confirmed:['deposit','production','cancelled'],
  deposit:['production','cancelled'],production:['ready_shipping','cancelled'],ready_shipping:['shipped','cancelled'],shipped:['customs'],received:['completed']};
const receivingStatuses=['shipped','customs','received','completed'];
const removableStatuses=['draft','cancelled'];
const labels={interior:'Interior',wheels:'Cor da jante',roof:'Tejadilho',hood:'Capô',mirrors:'Espelhos',equipment:'Equipamento opcional'};
const roofChoices=['Body colour','Black','White'];
const finishLabels={'Body colour':'Mesma cor do carro',Black:'Preto',White:'Branco',Beige:'Bege',Silver:'Prateado',Custom:'Personalizado'};
const finishLabel=value=>Object.hasOwn(finishLabels,value)?finishLabels[value]:value;
const configurationDescription=(line,includeReferences=false)=>[
  ...Object.entries(labels).flatMap(([key,label])=>line.configuration[key]?.length?
    [label+': '+[line.configuration[key]].flat().map(finishLabel).join(', ')]:[]),
  ...(line.snapshot.supplier_options || []).map(option=>option.group+': '+option.name+
    (includeReferences && option.reference?' ('+option.reference+')':''))
];
const nameStatuses={unconfirmed:'Por confirmar',suggested:'Nome sugerido',confirmed:'Nome confirmado'};
const optionCompatibility=(option,override)=>override?.enabled ?? option.all_models;
const optionModelKey=(option,model)=>option+'/'+model;
const normalize=value=>String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const localeDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'});
const day=()=>localeDate.format(new Date());
const money=(value,currency)=>value==null?'Por confirmar':new Intl.NumberFormat('pt-PT',{style:'currency',currency}).format(value);
const trim=input=>input.value.trim();
const number=input=>input.value===''?null:Number(input.value);
const choices=(items,label,empty)=>Object.fromEntries([...(empty!=null?[['',empty]]:[]),...items.map(item=>[item.id,label(item)])]);
const optionList=(options,empty,label=value=>value)=>({'':empty,...Object.fromEntries(options.map(value=>[value,label(value)]))});
const currencyInput=input=>{input.required=true;input.maxLength=3;input.pattern='[A-Za-z]{3}';return input;};
const presets=[
  ['overview','Visão geral'],['suppliers','Fornecedores'],['models','Catálogo'],['options','Configurações'],['parts','Peças'],
  ['orders','Encomendas'],['new','Criar encomenda'],['shipments','Expedições'],['cost','Custos'],['imports','Importar / exportar'],['settings','Definições']
];
const costLabels={insurance:'Seguro',duties:'Direitos aduaneiros',taxes:'Impostos não recuperáveis',
  homologation_cost:'Homologação',recoverable_vat:'IVA recuperável apurado'};
const attachmentKinds={invoice:'Fatura',packing:'Lista de embalagem',shipping:'Documento de transporte',
  payment:'Comprovativo de pagamento',quotation:'Cotação',other:'Outro'};

export function createProcurement(ui) {
  const {db,query,main,heading,field,element,button,panel,submitButton,toolbar,makeTable,row,done,requireClean,onSection}=ui;
  const storage=db.storage.from(bucket);
  const supplierFiles=db.storage.from('luzion-supplier-orders');
  const browse={term:'',supplier:'',category:'',manufacturer:'',model:'',colour:'',available:'active',sort:'name',layout:'cards',page:0};
  const list=async operation=>{
    const result=[];
    for(let start=0;;start+=500) {
      const page=await query(operation().range(start,start+499));
      result.push(...page);
      if(page.length<500)return result;
    }
  };
  const suppliers=()=>list(()=>db.from('cms_partners').select().eq('kind','supplier').order('name').order('id'));
  const models=supplier=>list(()=>{
    const operation=db.from('cms_supplier_models').select().order('name').order('id');
    return supplier?operation.eq('supplier_id',supplier):operation;
  });
  const colours=model=>list(()=>{
    const operation=db.from('cms_supplier_colours').select().order('reference').order('id');
    return model?operation.eq('model_id',model):operation;
  });
  const supplierLabel=item=>item.name+(item.private_data.active===false?' (inativo)':'');
  const one=(table,id)=>query(db.from(table).select().eq('id',id).single());
  const rpc=(name,input)=>query(db.rpc(name,input));
  const rowsFrom=(table,column='id',value)=>list(()=>value==null?db.from(table).select().order('id'):
    db.from(table).select().eq(column,value).order('id'));
  const partsFor=id=>list(()=>db.from('cms_supplier_parts').select().eq('supplier_id',id).order('name').order('id'));
  const orderParts=id=>list(()=>db.from('cms_purchase_order_parts').select().eq('order_id',id).order('part_id'));
  const optionModels=id=>list(()=>db.from('cms_supplier_option_models').select().eq('supplier_id',id).order('option_id').order('model_id'));
  const exclusions=id=>list(()=>db.from('cms_supplier_option_exclusions').select().eq('supplier_id',id).order('option_id').order('incompatible_id'));
  const partModels=id=>list(()=>db.from('cms_supplier_part_models').select().eq('supplier_id',id).order('part_id').order('model_id'));
  const actions=new Map();
  const signedPhotos=new Map();
  let activeSection='overview';

  async function navigate(id,action) {
    if(!requireClean())return;
    done('');
    activeSection=id;
    if(!action)ui.onRoute?.(id);
    await (action || actions.get(id))();
  }
  function layout(title,description) {
    onSection?.(activeSection);
    heading(title,description);
    const nav=element('nav',null,main);nav.className='proc-tabs';nav.setAttribute('aria-label','Compras');
    for(const [id,label] of presets) {
      const link=button(label,nav,()=>navigate(id));
      if(id===activeSection) link.setAttribute('aria-current','page');
    }
  }
  function section(title,parent=main) {
    const node=element('section',null,parent);node.className='panel';
    element('h2',title,node);return node;
  }
  function empty(text,parent) {element('p',text,parent);}
  function sign(path) {
    const saved=signedPhotos.get(path);
    if(saved && saved.expires>Date.now())return saved.url;
    const entry={expires:Date.now()+240000,url:query(storage.createSignedUrl(path,300))};
    signedPhotos.set(path,entry);
    void entry.url.catch(()=>{if(signedPhotos.get(path)===entry)signedPhotos.delete(path);});
    return entry.url;
  }
  function photo(path,label,parent) {
    const figure=element('div',null,parent);figure.className='proc-photo';
    if(!path) {element('span','Sem fotografia',figure);return;}
    const image=element('img',null,figure);image.alt=label;image.loading='lazy';
    const failed=()=>{figure.replaceChildren();element('span','Fotografia indisponível',figure);};
    image.onerror=failed;
    void sign(path).then(data=>{if(figure.isConnected)image.src=data.signedUrl;},failed);
  }
  async function upload(file,folder,kind='document') {
    const allowed=kind==='image'?imageTypes:fileTypes;
    if(!allowed.includes(file.type) || !file.size || file.size>12000000)throw Error('Formato inválido ou tamanho superior a 12 MB.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    const valid={
      'image/jpeg':()=>bytes[0]===255&&bytes[1]===216&&bytes[2]===255,
      'image/png':()=>[137,80,78,71,13,10,26,10].every((value,i)=>bytes[i]===value),
      'application/pdf':()=>new TextDecoder().decode(bytes.slice(0,5))==='%PDF-',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':()=>bytes[0]===80&&bytes[1]===75
    };
    if(!valid[file.type]())throw Error('O conteúdo do ficheiro não corresponde ao formato escolhido.');
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),value=>value.toString(16).padStart(2,'0')).join('');
    const extension=({'image/png':'png','image/jpeg':'jpeg','application/pdf':'pdf'})[file.type] || 'xlsx';
    const path=folder+'/'+hash+'.'+extension;
    const {error}=await storage.upload(path,file,{contentType:file.type,upsert:false});
    if(error && !['409','Duplicate'].includes(String(error.statusCode || error.code))) {
      const saved=await storage.createSignedUrl(path,60);
      if(saved.error)throw error;
    }
    return path;
  }
  const imageField=(parent,label)=>{const input=field(parent,label,'','file');input.accept=imageTypes.join(',');return input;};
  const fileField=(parent,label)=>{const input=field(parent,label,'','file');input.accept=fileTypes.join(',')+',.xlsx';return input;};
  const imageFile=picture=>new File([picture.bytes],'supplier.'+picture.extension,{type:'image/'+picture.extension});
  const previewPicture=(picture,alt,parent)=>{
    const image=element('img',null,parent);image.alt=alt;image.loading='lazy';image.className='proc-thumb';
    const link=URL.createObjectURL(imageFile(picture));
    image.onload=image.onerror=()=>URL.revokeObjectURL(link);
    image.src=link;
  };
  function attachments(items,parent) {
    for(const file of items) button(file.label || file.name,parent,async()=>{
      const {data,error}=await storage.download(file.path);
      if(error)throw error;
      download(data,file.name);
    });
  }
  function numeric(parent,label,value,min=0,step='.01') {
    const input=field(parent,label,value,'number');input.min=min;input.step=step;return input;
  }
  function showRetailVat(input) {
    const preview=element('small',null,input.parentElement);preview.setAttribute('role','status');
    const update=()=>{preview.textContent='Com IVA ('+VAT_RATE+'%): '+money(withVat(number(input)),'EUR');};
    input.addEventListener('input',update);update();
  }
  function table(parent,headers,rows,emptyMessage='Sem registos para apresentar.') {
    if(!rows.length){empty(emptyMessage,parent);return null;}
    const body=makeTable(headers,parent);
    for(const values of rows)row(body,values);
    return body;
  }

  async function overview() {
    layout('Compras','Acompanhe as encomendas a fornecedores, os prazos e os custos registados.');
    const people=await suppliers();
    const controls=toolbar();
    const from=field(controls,'De',day().slice(0,4)+'-01-01','date'),to=field(controls,'Até',day(),'date');
    const supplier=field(controls,'Fornecedor','','text',choices(people,supplierLabel,'Todos'));
    const metrics=element('div',null,main);
    const refresh=async()=>{
      if(!from.value || !to.value || from.value>to.value)throw Error('Escolha um período válido.');
      metrics.textContent='A carregar…';
      try {
        const [data,inventory,flow]=await Promise.all([
          rpc('cms_procurement_report',{p_from:from.value,p_to:to.value,p_supplier:supplier.value || null}),
          rpc('cms_procurement_inventory',{p_supplier:supplier.value || null}),
          orderCostRows({from:from.value,to:to.value,supplier:supplier.value})
        ]);
        metrics.replaceChildren();const tiles=element('div',null,metrics);tiles.className='metrics';
        for(const [label,value] of [['Encomendas',data.total],['Rascunhos',data.drafts],['Por confirmar',data.pending],
          ['Em processo',flow.filter(({order})=>openStates.includes(order.status)).length],
          ['Unidades encomendadas',flow.filter(({order})=>['processing','confirmed','deposit','production','ready_shipping','shipped','customs'].includes(order.status))
            .reduce((sum,{totals})=>sum+totals.units,0)],['Em produção',data.production],['Expedições a caminho',flow.filter(({order})=>['shipped','customs'].includes(order.status)).length],
          ['Veículos em stock',inventory.vehicles],['Peças em stock',inventory.parts],['Referências abaixo do mínimo',inventory.low_stock],
          ['Valor de stock de veículos com custo registado',money(inventory.vehicle_value,'EUR')]]) {
          element('strong',value,element('article',label,tiles));
        }
        const confirmed=flow.filter(({order})=>['processing','confirmed','deposit','production','ready_shipping','shipped','customs','received','completed'].includes(order.status));
        table(section('Valor das encomendas confirmadas',metrics),['Moeda','Total com custos completos','Saldo conhecido em dívida','Custos por confirmar'],
          [...groupRows(confirmed,item=>item.order.currency)].map(([currency,entries])=>{
            const known=entries.filter(item=>item.totals.total!=null);
            return [currency,money(known.length?known.reduce((sum,item)=>sum+item.totals.total,0):null,currency),
              money(known.length?known.reduce((sum,item)=>sum+item.analysis.outstanding,0):null,currency),entries.length-known.length];
          }));
        table(section('Modelos e custo médio por unidade',metrics),['Modelo','Referência','Unidades','Custo médio conhecido'],
          data.models.map(item=>[item.model,item.reference,item.units,money(item.average,item.currency)]));
        table(section('Cores mais encomendadas',metrics),['Modelo','Referência da cor','Unidades'],data.colours.map(item=>[item.model,item.reference,item.units]));
        table(section('Fornecedores e entregas',metrics),['Fornecedor','Encomendas','Entregas avaliadas','Entregas a tempo'],
          data.suppliers.map(item=>[item.name,item.orders,item.measured,item.measured?item.on_time:'Sem dados']));
        table(section('Evolução mensal',metrics),['Mês','Encomendas'],data.months.map(item=>[item.month,item.orders]));
        table(section('Evolução anual',metrics),['Ano','Encomendas'],data.years.map(item=>[item.year,item.orders]));
      }catch(error){metrics.textContent='Não foi possível carregar os indicadores.';throw error;}
    };
    button('Aplicar filtros',controls,refresh);
    await refresh();
  }

  async function supplierList() {
    layout('Fornecedores');
    const people=await suppliers();
    button('+ Adicionar fornecedor',toolbar(),()=>supplierEditor(),true);
    const body=table(main,['Fornecedor','País','Moeda','Estado','Ações'],people.map(item=>[
      item.name,item.private_data.country || '—',item.private_data.currency || '—',item.private_data.active===false?'Inativo':'Ativo'
    ]));
    Array.from(body?.rows || []).forEach((line,index)=>{
      const cell=element('td',null,line);
      const item=people[index];
      button('Ver catálogo',cell,()=>{
        Object.assign(browse,{supplier:item.id,category:'',manufacturer:'',model:'',colour:'',term:'',available:'active',page:0});
        return navigate('models');
      },true);
      button('Editar',cell,()=>supplierEditor(item));
      button('Acesso ao portal',cell,()=>supplierAccess(item));
      if(item.private_data.active!==false)button('Arquivar',cell,async()=>{
        if(!confirm('Arquivar '+item.name+'? O histórico das encomendas fica disponível.'))return;
        await query(db.from('cms_partners').update({private_data:{...item.private_data,active:false}}).eq('id',item.id).eq('kind','supplier'));
        done('Fornecedor arquivado.');await supplierList();
      });
    });
  }
  async function supplierAccess(item) {
    layout('Acesso de fornecedor',item.name);
    const accounts=await query(db.from('cms_supplier_accounts').select('email').eq('supplier_id',item.id).order('email'));
    const form=panel('Autorizar conta do fornecedor');
    element('p','O fornecedor deve iniciar sessão primeiro em /parceiros/ com a conta Google que pretende utilizar.',form);
    const email=field(form,'Email da conta Google','','email');email.required=true;email.maxLength=254;
    submitButton(form,'Autorizar acesso',async()=>{
      await rpc('cms_set_supplier_access',{p_supplier:item.id,p_email:trim(email),p_enabled:true});
      done('Acesso autorizado.');await supplierAccess(item);
    });
    const list=section('Contas autorizadas');
    if(!accounts.length) element('p','Este fornecedor ainda não tem contas autorizadas.',list);
    for(const account of accounts) {
      const actions=toolbar(list);
      element('span',account.email,actions);
      button('Revogar acesso',actions,async()=>{
        if(!confirm('Revogar o acesso de '+account.email+'?'))return;
        await rpc('cms_set_supplier_access',{p_supplier:item.id,p_email:account.email,p_enabled:false});
        done('Acesso revogado.');await supplierAccess(item);
      });
    }
  }
  function supplierEditor(item) {
    layout(item?'Editar fornecedor':'Adicionar fornecedor');
    const form=panel('Ficha privada do fornecedor');
    const current=item?.private_data || {};
    const name=field(form,'Empresa',item?.name);name.required=true;name.maxLength=150;
    const fields={
      country:field(form,'País',current.country),address:field(form,'Morada',current.address),contact:field(form,'Pessoa de contacto',current.contact),
      minimum_order:field(form,'Quantidade mínima acordada',current.minimum_order),
      email:field(form,'Email',current.email,'email'),phone:field(form,'Telefone',current.phone,'tel'),
      messenger:field(form,'WhatsApp ou WeChat',current.messenger),website:field(form,'Website',current.website,'url'),
      currency:currencyInput(field(form,'Moeda (código ISO)',current.currency || 'EUR')),
      lastContact:field(form,'Último contacto',current.lastContact,'date'),
      payment_terms:field(form,'Condições de pagamento',current.payment_terms,'textarea'),
      production_time:field(form,'Prazo estimado de produção',current.production_time),
      shipping_terms:field(form,'Condições de expedição',current.shipping_terms,'textarea'),
      notes:field(form,'Notas internas',current.notes,'textarea')
    };
    for(const input of Object.values(fields))if(!input.maxLength || input.maxLength<0)input.maxLength=4000;
    const active=field(form,'Fornecedor ativo',current.active!==false,'checkbox');
    const input=fileField(form,'Anexar catálogos ou documentos');input.multiple=true;
    const logo=imageField(form,'Logótipo');
    if(current.logo)photo(current.logo,item.name,form);
    attachments(current.attachments || [],toolbar(form));
    const id=item?.id || crypto.randomUUID();
    submitButton(form,'Guardar fornecedor',async()=>{
      const files=[...(current.attachments || [])];
      for(const file of input.files)files.push({name:file.name,path:await upload(file,'suppliers/'+id)});
      const private_data={...current,...Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,trim(value)])),
        currency:trim(fields.currency).toUpperCase(),active:active.checked,attachments:files,
        logo:logo.files[0]?await upload(logo.files[0],'suppliers/'+id,'image'):current.logo};
      await query(db.from('cms_partners').upsert({id,kind:'supplier',name:trim(name),private_data}));
      done('Fornecedor guardado.');await supplierList();
    });
  }

  async function modelEditor(item,duplicate=false) {
    layout(item?'Editar modelo':'Adicionar modelo');
    const people=await suppliers();
    if(!people.length){button('Adicionar fornecedor',main,()=>navigate('suppliers',()=>supplierEditor()));return;}
    const form=panel('Dados e opções do modelo');
    const supplier=field(form,'Fornecedor',item?.supplier_id || browse.supplier || people[0].id,'text',choices(people,supplierLabel));
    supplier.disabled=Boolean(item);
    const manufacturer=field(form,'Fabricante',item?.manufacturer);manufacturer.required=true;manufacturer.maxLength=150;
    const name=field(form,'Nome do modelo',item?.name);name.required=true;name.maxLength=150;
    const reference=field(form,'Referência do modelo',duplicate?'':item?.reference);reference.required=true;reference.maxLength=100;
    const category=field(form,'Categoria',item?.category);category.required=true;category.maxLength=100;
    const price=numeric(form,'Preço de compra',item?.price);
    const retail=numeric(form,'Preço recomendado (EUR, sem IVA)',item?.retail_price);
    showRetailVat(retail);
    const products=await list(()=>db.from('cms_products').select('id,name').order('name').order('id'));
    const product=field(form,'Produto ligado ao inventário',item?.product_id,'text',choices(products,value=>value.name,'Sem ligação'));
    const stage=field(form,'Estado de produção',item?.production_status||'available','text',{available:'Disponível',planned:'Planeado',discontinued:'Descontinuado'});
    const homologation=fileField(form,'Documento de homologação');
    if(item?.homologation)attachments([{path:item.homologation,name:'Homologação.pdf'}],toolbar(form));
    const currency=currencyInput(field(form,'Moeda (código ISO)',item?.currency || people.find(value=>value.id===supplier.value)?.private_data.currency || 'EUR'));
    supplier.onchange=()=>{if(!item)currency.value=people.find(person=>person.id===supplier.value).private_data.currency || '';};
    const minimum=numeric(form,'Quantidade mínima',item?.minimum_quantity,1,'1');
    const days=numeric(form,'Prazo de produção (dias)',item?.lead_days,0,'1');
    const specs=field(form,'Especificações técnicas',item?.specifications,'textarea');specs.maxLength=12000;
    const notes=field(form,'Notas internas',item?.notes,'textarea');notes.maxLength=8000;
    const files=imageField(form,'Fotografia principal (JPEG ou PNG)');
    const gallery=imageField(form,'Adicionar fotografias (JPEG ou PNG)');gallery.multiple=true;
    if(item?.image)photo(item.image,item.name,form);
    const images=new Set(item?.images || []);
    for(const [index,path] of Array.from(images).entries()) {
      const control=field(form,'Conservar fotografia adicional '+(index+1),true,'checkbox');
      control.onchange=()=>control.checked?images.add(path):images.delete(path);
      photo(path,item.name,form);
    }
    const active=field(form,'Modelo ativo',item?.active ?? true,'checkbox');
    element('p','Escreva uma opção por linha, em inglês para o fornecedor.',form);
    const inputs=Object.fromEntries(Object.entries(labels).map(([key,label])=>[key,field(form,label,item?.options[key]?.join('\n'),'textarea')]));
    const id=duplicate?crypto.randomUUID():item?.id || crypto.randomUUID();
    submitButton(form,'Guardar modelo',async()=>{
      const image=files.files[0]?await upload(files.files[0],'models/'+id,'image'):item?.image || null;
      for(const file of gallery.files)images.add(await upload(file,'models/'+id,'image'));
      const options={...(item?.options || {}),...Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,
        [...new Set(trim(input).split(/\r?\n/).map(value=>value.trim()).filter(Boolean))]]))};
      await query(db.from('cms_supplier_models').upsert({id,supplier_id:supplier.value,manufacturer:trim(manufacturer),name:trim(name),
        reference:trim(reference),category:trim(category),price:number(price),currency:trim(currency).toUpperCase(),
        minimum_quantity:number(minimum),lead_days:number(days),specifications:trim(specs),notes:trim(notes),image,images:[...images],active:active.checked,options,
        product_id:product.value || null,retail_price:number(retail),production_status:stage.value,
        homologation:homologation.files[0]?await upload(homologation.files[0],'models/'+id):item?.homologation || null}));
      if(duplicate)await rpc('cms_duplicate_supplier_model_links',{p_source:item.id,p_target:id});
      done('Modelo guardado.');await catalogue(false);
    });
  }

  async function colourEditor(item,modelId) {
    layout(item?'Editar cor':'Adicionar cor');
    const records=await models();
    if(!records.length){button('Adicionar modelo',main,()=>navigate('models',()=>modelEditor()));return;}
    const form=panel('Referência e fotografia');
    const model=field(form,'Modelo',item?.model_id || modelId || records[0].id,'text',choices(records,record=>record.name));
    model.disabled=Boolean(item);
    const reference=field(form,'Referência do fornecedor',item?.reference);reference.required=true;reference.maxLength=80;
    const name=field(form,'Nome da cor',item?.name);name.maxLength=150;
    const state=field(form,'Origem do nome',item?.name_status || 'unconfirmed','text',nameStatuses);
    const hex=field(form,'Hexadecimal (opcional)',item?.hex);hex.pattern='#[0-9A-Fa-f]{6}';
    const description=field(form,'Descrição',item?.description,'textarea');description.maxLength=5000;
    const picture=imageField(form,'Fotografia do fornecedor');
    if(item?.image)photo(item.image,item.name || item.reference,form);
    const active=field(form,'Disponível',item?.active ?? true,'checkbox');
    const id=item?.id || crypto.randomUUID();
    submitButton(form,'Guardar cor',async()=>{
      const image=picture.files[0]?await upload(picture.files[0],'colours/'+model.value,'image'):item?.image || null;
      await query(db.from('cms_supplier_colours').upsert({id,model_id:model.value,reference:trim(reference),
        name:trim(name)||null,name_status:trim(name)?state.value:'unconfirmed',hex:trim(hex)||null,
        description:trim(description),image,active:active.checked}));
      done('Cor guardada.');await catalogue(true);
    });
  }

  let basket={};
  let librarySupplier='';
  async function supplierContext(title,render) {
    layout(title);
    const records=await suppliers();
    if(!records.length){empty('Adicione um fornecedor para continuar.',main);return;}
    const control=field(toolbar(),'Fornecedor',librarySupplier || records[0].id,'text',choices(records,supplierLabel));
    const content=element('div',null,main);
    const load=async()=>{
      librarySupplier=control.value;
      const current=element('div','A carregar…');
      content.replaceChildren(current);
      try {await render(records.find(item=>item.id===control.value),current);}
      catch(error){current.textContent=error.message;}
    };
    control.onchange=load;
    await load();
  }
  async function configurationLibrary(editId) {
    await supplierContext('Biblioteca de configurações',async(supplier,content)=>{
      const id=supplier.id;
      const [groups,options,vehicleModels,overrides,rules]=await Promise.all([
        rowsFrom('cms_supplier_option_groups','supplier_id',id),rowsFrom('cms_supplier_options','supplier_id',id),
        models(id),optionModels(id),exclusions(id)
      ]);
      content.replaceChildren();
      const controls=toolbar(content);
      const groupForm=panel('Criar grupo',content);
      const groupName=field(groupForm,'Nome');groupName.required=true;
      const slot=field(groupForm,'Campo no pedido de compra','','text',{'':'Configuração adicional',exterior:'Cor exterior',
        interior:'Interior',wheels:'Jantes',roof:'Tejadilho',battery:'Bateria'});
      const multiple=field(groupForm,'Permitir várias opções',false,'checkbox');
      submitButton(groupForm,'Criar grupo',async()=>{
        await query(db.from('cms_supplier_option_groups').insert({supplier_id:id,name:trim(groupName),multiple:multiple.checked,slot:slot.value || null}));
        done('Grupo criado.');await configurationLibrary();
      });
      if(!groups.length)return;
      const editor=element('div',null,content);
      const showEditor=item=>{
        editor.replaceChildren();
        const form=panel(item?'Editar opção':'Adicionar opção',editor);
        const group=field(form,'Grupo',item?.group_id || groups[0].id,'text',choices(groups,value=>value.name));
        group.disabled=Boolean(item);
        const ref=field(form,'Referência',item?.reference);ref.required=true;
        const name=field(form,'Nome',item?.name);name.required=true;
        const translated=field(form,'Nome no idioma do fornecedor',item?.supplier_name);
        const hex=field(form,'HEX',item?.hex);hex.pattern='#[0-9A-Fa-f]{6}';
        const surcharge=numeric(form,'Custo adicional na moeda do modelo',item?.surcharge ?? 0);
        const minimum=numeric(form,'Quantidade mínima',item?.minimum_quantity ?? 1,1,'1');
        const days=numeric(form,'Dias adicionais de produção',item?.lead_days ?? 0,0,'1');
        const all=field(form,'Disponível para todos os modelos por padrão',item?.all_models ?? true,'checkbox');
        const active=field(form,'Opção ativa',item?.active ?? true,'checkbox');
        const selected=field(form,'Seleção padrão',item?.is_default ?? false,'checkbox');
        const picture=imageField(form,'Fotografia');
        if(item?.image)photo(item.image,item.name,form);
        submitButton(form,'Guardar opção',async()=>{
          const optionId=item?.id || crypto.randomUUID();
          await query(db.from('cms_supplier_options').upsert({id:optionId,supplier_id:id,group_id:group.value,reference:trim(ref),
            name:trim(name),supplier_name:trim(translated),hex:trim(hex)||null,surcharge:number(surcharge) ?? 0,
            minimum_quantity:number(minimum) ?? 1,lead_days:number(days) ?? 0,all_models:all.checked,
            active:active.checked,is_default:selected.checked,
            image:picture.files[0]?await upload(picture.files[0],'options/'+optionId,'image'):item?.image || null}));
          done('Opção guardada.');await configurationLibrary();
        });
        form.scrollIntoView({block:'nearest'});
      };
      button('Adicionar opção',controls,()=>showEditor(null),true);
      const groupsById=new Map(groups.map(item=>[item.id,item.name]));
      const output=table(section('Opções',content),['Grupo','Referência','Opção','Custo adicional','Estado','Ações'],
        options.map(item=>[groupsById.get(item.group_id),item.reference,item.name,item.surcharge,item.active?'Ativa':'Inativa']));
      Array.from(output?.rows || []).forEach((row,index)=>button('Editar',element('td',null,row),()=>showEditor(options[index])));
      const current=options.find(option=>option.id===editId);
      if(current)showEditor(current);
      if(!options.length)return;
      const optionLabel=item=>groupsById.get(item.group_id)+' · '+item.reference+' · '+item.name;
      if(vehicleModels.length) {
        const form=panel('Compatibilidade e preços por modelo',content);
        const option=field(form,'Opção',options[0].id,'text',choices(options,optionLabel));
        const model=field(form,'Modelo',vehicleModels[0].id,'text',choices(vehicleModels,item=>item.name));
        const enabled=field(form,'Compatível',true,'checkbox');
        const price=numeric(form,'Sobretaxa específica (vazio usa o preço da opção)');
        const standard=field(form,'Seleção padrão','','text',{'':'Herdar',yes:'Sim',no:'Não'});
        const fill=()=>{
          const item=overrides.find(value=>value.option_id===option.value && value.model_id===model.value);
          enabled.checked=item?.enabled ?? options.find(value=>value.id===option.value).all_models;
          price.value=item?.surcharge ?? '';
          standard.value=item?.is_default==null?'':item.is_default?'yes':'no';
        };
        model.onchange=option.onchange=fill;fill();
        submitButton(form,'Guardar regra do modelo',async()=>{
          await query(db.from('cms_supplier_option_models').upsert({supplier_id:id,option_id:option.value,model_id:model.value,
            enabled:enabled.checked,surcharge:number(price),is_default:standard.value?standard.value==='yes':null}));
          done('Regra guardada.');await configurationLibrary();
        });
      }
      if(options.length<2)return;
      const form=panel('Opções mutuamente exclusivas',content);
      const first=field(form,'Primeira opção',options[0].id,'text',choices(options,optionLabel));
      const second=field(form,'Segunda opção',options[1].id,'text',choices(options,optionLabel));
      submitButton(form,'Bloquear combinação',async()=>{
        if(first.value===second.value)throw Error('Escolha duas opções diferentes.');
        const [option_id,incompatible_id]=[first.value,second.value].sort();
        await query(db.from('cms_supplier_option_exclusions').upsert({supplier_id:id,option_id,incompatible_id}));
        done('Combinação bloqueada.');await configurationLibrary();
      });
      for(const rule of rules) {
        const line=toolbar(form);
        const name=key=>optionLabel(options.find(value=>value.id===key));
        element('span',name(rule.option_id)+' / '+name(rule.incompatible_id),line);
        button('Remover bloqueio',line,async()=>{
          await query(db.from('cms_supplier_option_exclusions').delete().eq('option_id',rule.option_id).eq('incompatible_id',rule.incompatible_id));
          done('Bloqueio removido.');await configurationLibrary();
        });
      }
    });
  }
  async function spareParts() {
    await supplierContext('Catálogo de peças',async(supplier,content)=>{
      const id=supplier.id;
      const [parts,vehicleModels,links,ordered]=await Promise.all([
        partsFor(id),models(id),partModels(id),rpc('cms_supplier_parts_on_order',{p_supplier:id})
      ]);
      content.replaceChildren();
      const filters=toolbar(content);
      const search=field(filters,'Pesquisar por OEM, nome ou categoria','','search');
      const modelFilter=field(filters,'Modelo compatível','','text',choices(vehicleModels,item=>`${item.name} · ${item.reference}`,'Todos'));
      const modelsByPart=groupRows(links,item=>item.part_id);
      const editor=element('div',null,content);
      const results=element('div',null,content);
      const edit=item=>{
        editor.replaceChildren();
        const form=panel(item?'Editar peça':'Adicionar peça',editor);
        const ref=field(form,'Referência OEM',item?.reference);ref.required=true;
        const name=field(form,'Nome',item?.name);name.required=true;
        const category=field(form,'Categoria',item?.category);category.required=true;
        const categories=element('datalist',null,form);categories.id='proc-part-categories';category.setAttribute('list',categories.id);
        for(const label of ['Componentes elétricos','Baterias','Motores','Controladores','Carroçaria','Iluminação','Jantes',
          'Pneus','Suspensão','Travões','Interior','Carregadores','Acessórios'])element('option',null,categories).value=label;
        const cost=numeric(form,'Preço de compra',item?.price);
        const retail=numeric(form,'Preço de venda (EUR, sem IVA)',item?.retail_price);
        showRetailVat(retail);
        const stock=numeric(form,'Stock',item?.stock ?? 0,0,'1');
        const minimum=numeric(form,'Stock mínimo',item?.minimum_stock ?? 0,0,'1');
        const days=numeric(form,'Prazo estimado em dias',item?.lead_days,0,'1');
        const warranty=field(form,'Garantia',item?.warranty,'textarea');
        const picture=imageField(form,'Fotografia');
        if(item?.image)photo(item.image,item.name,form);
        const active=field(form,'Peça ativa',item?.active ?? true,'checkbox');
        const compatible=vehicleModels.map(model=>[model.id,field(form,model.name,
          links.some(link=>link.part_id===item?.id && link.model_id===model.id),'checkbox')]);
        const partId=item?.id || crypto.randomUUID();
        submitButton(form,'Guardar peça',async()=>{
          await rpc('cms_save_supplier_part',{p_supplier:id,p_part:{id:partId,reference:trim(ref),name:trim(name),category:trim(category),
            price:number(cost),retail_price:number(retail),stock:number(stock) ?? 0,minimum_stock:number(minimum) ?? 0,lead_days:number(days),
            warranty:trim(warranty),active:active.checked,image:picture.files[0]?await upload(picture.files[0],'parts/'+partId,'image'):item?.image || null},
            p_models:compatible.filter(([,control])=>control.checked).map(([key])=>key)});
          done('Peça guardada.');await spareParts();
        });
        form.scrollIntoView({block:'nearest'});
      };
      button('Adicionar peça',toolbar(content),()=>edit(null),true);
      const render=()=>{
        results.replaceChildren();
        const term=normalize(search.value);
        const found=parts.filter(item=>normalize([item.reference,item.name,item.category].join(' ')).includes(term) &&
          (!modelFilter.value || modelsByPart.get(item.id)?.some(link=>link.model_id===modelFilter.value)));
        const body=table(results,['OEM','Peça','Categoria','Stock','Encomendadas','Compra','Venda sem IVA','Venda com IVA ('+VAT_RATE+'%)','Ações'],
          found.map(item=>[item.reference,item.name,item.category,item.stock,ordered[item.id] || 0,
            money(item.price,supplier.private_data.currency || 'EUR'),money(item.retail_price,'EUR'),money(withVat(item.retail_price),'EUR')]));
        Array.from(body?.rows || []).forEach((row,index)=>{
          const item=found[index],cell=element('td',null,row);
          button('Editar',cell,()=>edit(item));
          if(item.active && supplier.private_data.active!==false)button('Adicionar à encomenda',cell,()=>{
            if(basket.supplier && basket.supplier!==id)throw Error('Guarde a encomenda do outro fornecedor primeiro.');
            basket={...basket,supplier:id,currency:basket.currency || supplier.private_data.currency || 'EUR',parts:basket.parts || []};
            const previous=basket.parts.find(part=>part.part_id===item.id);
            if(previous)previous.quantity++;else basket.parts.push({part_id:item.id,quantity:1,unit_price:item.price,snapshot:item});
            return navigate('new',()=>orderEditor());
          });
        });
      };
      search.oninput=render;modelFilter.onchange=render;render();
    });
  }
  async function sharedCatalogueColours(records,legacy) {
    const groups=await list(()=>db.from('cms_supplier_option_groups').select('id,supplier_id').eq('slot','exterior').order('id'));
    if(!groups.length)return legacy;
    const [options,compatibility]=await Promise.all([
      list(()=>db.from('cms_supplier_options').select().in('group_id',groups.map(group=>group.id)).order('id')),
      list(()=>db.from('cms_supplier_option_models').select().in('supplier_id',[...new Set(groups.map(group=>group.supplier_id))])
        .order('option_id').order('model_id'))
    ]);
    const bySupplier=groupRows(options,item=>item.supplier_id);
    const rules=new Map(compatibility.map(item=>[optionModelKey(item.option_id,item.model_id),item]));
    const existing=new Set(legacy.map(item=>optionModelKey(normalize(item.reference),item.model_id)));
    const shared=records.flatMap(model=>(bySupplier.get(model.supplier_id) || []).flatMap(option=>{
      const isAvailable=optionCompatibility(option,rules.get(optionModelKey(option.id,model.id)));
      if(!isAvailable || existing.has(optionModelKey(normalize(option.reference),model.id)))return [];
      return [{...option,model_id:model.id,shared:true}];
    }));
    return [...legacy,...shared];
  }

  async function catalogue(showColours) {
    layout(showColours?'Catálogo de cores':'Modelos de fornecedores','Pesquise fotografias, preços e configurações por fornecedor.');
    const [people,records,legacy]=await Promise.all([suppliers(),models(),colours()]);
    const variants=await sharedCatalogueColours(records,legacy);
    const peopleById=new Map(people.map(item=>[item.id,item]));
    const variantsByModel=groupRows(variants,item=>item.model_id);
    const controls=toolbar();
    button(showColours?'Ver modelos':'Ver catálogo de cores',controls,()=>{
      browse.page=0;
      if(showColours)browse.colour='';
      return navigate(showColours?'models':'colours');
    });
    button('+ Adicionar modelo',controls,()=>modelEditor(),true);
    button('+ Adicionar cor',controls,()=>colourEditor());
    button('Importar catálogo Excel',controls,()=>importer());
    button('Importar catálogo inicial Luzion SQ4',controls,()=>importer(true));
    const filters=toolbar();
    const term=field(filters,'Pesquisar modelo, cor ou referência',browse.term,'search');
    const select=(key,label,options)=>field(filters,label,browse[key],'text',options);
    const distinct=(values,empty)=>optionList([...new Set(values)].sort((a,b)=>a.localeCompare(b,'pt-PT')),empty);
    const fields={term,supplier:select('supplier','Fornecedor',choices(people,supplierLabel,'Todos')),
      manufacturer:select('manufacturer','Fabricante',distinct(records.map(item=>item.manufacturer),'Todos')),
      model:select('model','Modelo',choices(records,item=>item.name,'Todos')),
      category:select('category','Categoria',distinct(records.map(item=>item.category),'Todas')),
      colour:select('colour','Cor exterior',distinct(variants.map(item=>item.name).filter(Boolean),'Todas')),
      available:select('available','Disponibilidade',{all:'Todas',active:'Disponíveis',inactive:'Inativas'}),
      sort:select('sort','Ordenar por',{name:'Nome',reference:'Referência',price:'Preço por moeda'}),
      layout:select('layout','Apresentação',{cards:'Cartões',table:'Tabela'})};
    if(!fields.available.value)fields.available.value='active';
    const results=element('div',null,main);
    const add=(model,colour)=>()=>{
      if(basket.supplier && basket.supplier!==model.supplier_id)throw Error('O rascunho em preparação pertence a outro fornecedor. Guarde-o antes de continuar.');
      if(basket.currency && basket.currency!==model.currency)throw Error('Crie uma encomenda separada para esta moeda.');
      basket={...basket,supplier:model.supplier_id,currency:model.currency,lines:[...(basket.lines || []),newLine(model,colour)]};
      done('Configuração adicionada à encomenda.');
    };
    const open=button('Abrir encomenda em preparação',controls,()=>navigate('new',()=>orderEditor()));
    function render() {
      results.replaceChildren();
      const usingColour=showColours || browse.colour || browse.term;
      const filtered=records.flatMap(model=>{
        const person=peopleById.get(model.supplier_id);
        if(!person || (browse.supplier && browse.supplier!==person.id)
          || (browse.manufacturer && browse.manufacturer!==model.manufacturer) || (browse.model && browse.model!==model.id)
          || (browse.category && browse.category!==model.category))return [];
        return (usingColour ? variantsByModel.get(model.id) || [null] : [null]).flatMap(colour=>{
          const active=person.private_data.active!==false && model.active && (!colour || colour.active);
          if((browse.available!=='all' && active!==(browse.available==='active')) || (browse.colour && colour?.name!==browse.colour)
            || (showColours && !colour) || !normalize([model.name,model.manufacturer,model.reference,model.category,colour?.name,colour?.reference]
              .join(' ')).includes(normalize(browse.term)))return [];
          return [{model,person,colour,active}];
        });
      });
      filtered.sort((a,b)=>{
        if(browse.sort==='price')return a.model.currency.localeCompare(b.model.currency) ||
          (a.model.price??Infinity)-(b.model.price??Infinity) || a.model.name.localeCompare(b.model.name,'pt-PT');
        if(browse.sort==='reference')return (a.colour?.reference || a.model.reference).localeCompare(b.colour?.reference || b.model.reference,'pt-PT',{numeric:true});
        return a.model.name.localeCompare(b.model.name,'pt-PT') || (a.colour?.reference || '').localeCompare(b.colour?.reference || '','pt-PT',{numeric:true});
      });
      element('p',filtered.length+' resultados',results);
      const pageSize=24;
      const page=filtered.slice(browse.page*pageSize,(browse.page+1)*pageSize);
      if(!page.length){empty('Sem modelos ou cores nestes filtros.',results);return;}
      const action=(parent,entry)=>{
        const {model,colour,active}=entry;
        if(active)button('Adicionar à encomenda',parent,colour || !variantsByModel.get(model.id)?.some(item=>item.active)?
          add(model,colour):()=>colourPicker(model,variantsByModel.get(model.id).filter(item=>item.active),add),true);
        button('Editar',parent,()=>{
          if(!colour?.shared)return colour?colourEditor(colour):modelEditor(model);
          librarySupplier=model.supplier_id;
          return navigate('options',()=>configurationLibrary(colour.id));
        });
        if(!colour) {
          if(model.images?.length || model.options.examples?.length)button('Ver fotografias',parent,()=>modelGallery(model));
          button('Duplicar',parent,()=>modelEditor(model,true));
          button(model.active?'Arquivar':'Reativar',parent,async()=>{
            await query(db.from('cms_supplier_models').update({active:!model.active}).eq('id',model.id));
            await catalogue(showColours);
          });
        }
      };
      if(browse.layout==='table') {
        const body=makeTable(['Modelo','Fornecedor','Referência','Cor','Preço','Estado','Ações'],results);
        for(const entry of page) {
          const {model,person,colour,active}=entry;
          action(element('td',null,row(body,[model.name,person.name,colour?.reference || model.reference,colour?.name || '—',
            money(model.price,model.currency),active?'Disponível':'Inativo'])),entry);
        }
      } else {
        const grid=element('div',null,results);grid.className='stock-grid';
        for(const entry of page) {
          const {model,person,colour,active}=entry;
          const card=element('article',null,grid);card.className='stock-card proc-card';
          photo((!colour?.shared && colour?.image) || model.image,model.name,card);
          const content=element('div',null,card);content.className='stock-card-body';
          element('h2',model.name,content);
          element('p',[model.manufacturer,person.name,model.category].join(' · '),content);
          if(colour) {
            element('p','Cor '+colour.reference+' · '+(colour.name || 'Sem nome')+(colour.shared?'':' · '+nameStatuses[colour.name_status]),content);
            if(colour.shared)colourSample(colour,content);
          }
          element('p',Object.keys(labels).filter(key=>model.options[key]?.length).map(key=>labels[key]).join(' · '),content);
          element('p',money(model.price,model.currency)+' · '+(active?'Disponível':'Inativo'),content);
          action(toolbar(content),entry);
        }
      }
      const pages=toolbar(results);
      if(browse.page>0)button('« Anterior',pages,()=>{browse.page--;render();});
      if(filtered.length>(browse.page+1)*pageSize)button('Seguinte »',pages,()=>{browse.page++;render();});
    }
    for(const [key,input] of Object.entries(fields))input.oninput=()=>{browse[key]=input.value;browse.page=0;render();};
    open.title='Abra a seleção e guarde-a como rascunho';
    render();
  }
  function colourSample(colour,parent) {
    if(!colour.image && !colour.hex)return;
    const sample=element('div',null,parent);sample.className='proc-colour-sample';
    if(colour.image)photo(colour.image,'Amostra de cor '+colour.reference,sample);
    else {
      const swatch=element('span',null,sample);swatch.className='proc-colour-swatch';swatch.style.backgroundColor=colour.hex;
    }
    element('small','Amostra de cor do fornecedor',sample);
  }
  function modelGallery(model) {
    layout('Fotografias e acabamentos',model.name);
    button('Voltar aos modelos',toolbar(),()=>catalogue(false));
    const grid=element('div',null,main);grid.className='stock-grid';
    const pictures=[...new Set([model.image,...(model.images || [])].filter(Boolean))].map((image,index)=>
      ({image,label:'Fotografia do modelo '+(index+1)}));
    for(const entry of [...pictures,...(model.options.examples || [])]) {
      const card=element('article',null,grid);card.className='stock-card stock-card-body';
      photo(entry.image,entry.label,card);
      element('h2',entry.label,card);
      if(entry.description)element('p',entry.description,card);
    }
  }
  function colourPicker(model,variants,add) {
    layout('Escolher cor',model.name);
    const grid=element('div',null,main);grid.className='stock-grid';
    for(const colour of variants) {
      const card=element('article',null,grid);card.className='stock-card stock-card-body';
      photo((!colour.shared && colour.image) || model.image,model.name,card);
      element('h2',colour.reference+' · '+(colour.name || 'Sem nome'),card);
      if(colour.shared)colourSample(colour,card);
      button('Adicionar à encomenda',card,add(model,colour),true);
    }
  }

  async function importer(initial=false) {
    layout(initial?'Importar catálogo inicial Luzion SQ4':'Importar catálogo Excel',
      initial?'Carregue o ficheiro mestre original para importar as 30 referências, os exemplos e o rascunho de 14 veículos.':
        'Escolha o modelo de destino. Reveja as colunas, referências e imagens antes de confirmar.');
    const [people,records]=await Promise.all([suppliers(),models()]);
    if(initial && !people.length){button('Adicionar fornecedor',main,()=>navigate('suppliers',()=>supplierEditor()),true);return;}
    if(!initial && !records.length){button('Adicionar modelo',main,()=>navigate('models',()=>modelEditor()),true);return;}
    const form=panel('1. Ficheiro e destino');
    const file=field(form,'Catálogo original (.xlsx)','','file');file.accept='.xlsx';file.required=true;
    const target=initial?field(form,'Fornecedor',people[0].id,'text',choices(people,supplierLabel)):
      field(form,'Modelo',records[0].id,'text',choices(records,item=>item.name+' · '+item.reference));
    const currency=initial?currencyInput(field(form,'Moeda da encomenda',people[0].private_data.currency || '')):null;
    if(initial)target.onchange=()=>{currency.value=people.find(item=>item.id===target.value).private_data.currency || '';};
    const preview=element('div',null,main);
    button('Ler ficheiro',toolbar(form),async()=>{
      if(!form.reportValidity())return;
      preview.textContent='A ler o ficheiro…';
      try {
        const current=file.files[0];
        const zip=await loadLibrary('procurement-zip.js','fflate');
        const sheets=await inspectCatalogue(await current.arrayBuffer(),{unzipSync:zip.unzipSync,DOMParser});
        preview.replaceChildren();
        const config=panel('2. Folha e correspondência das colunas',preview);
        const sheet=field(config,'Folha',sheets.find(item=>item.name==='Colour Catalogue')?.name || sheets[0].name,'text',
          optionList(sheets.map(item=>item.name),'Escolha a folha'));
        const mapping=element('div',null,config);
        const listing=element('div',null,preview);
        function columns() {
          listing.replaceChildren();mapping.replaceChildren();
          const selected=sheets.find(item=>item.name===sheet.value);
          if(!selected)return;
          const defaults=suggestedMapping(selected);
          const head=numeric(mapping,'Linha dos cabeçalhos',defaults.header,1,'1');head.required=true;
          const columnControls=element('div',null,mapping);
          let fields;
          function setup() {
            columnControls.replaceChildren();
            const header=selected.rows.find(item=>item.number===Number(head.value));
            const options=Object.fromEntries([['','Não importar'],...Object.entries(header?.values || {}).map(([key,value])=>[key,key+' · '+(value || '(vazia)')])]);
            fields=Object.fromEntries(Object.entries({reference:'Referência',name:'Nome da cor',image:'Fotografia',hex:'Hexadecimal',description:'Descrição'})
              .map(([key,label])=>[key,field(columnControls,label,defaults[key],'text',options)]));
          }
          head.onchange=setup;setup();
          button('Gerar pré-visualização',mapping,async()=>{
            listing.textContent='A validar referências…';
            try {
              const vendor=target.value;const denomination=currency?trim(currency).toUpperCase():null;
              const id=crypto.randomUUID();
              const existing=initial?[]:await colours(vendor);
              const rows=mappedColours(selected,{header:Number(head.value),...Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,value.value]))},existing);
              const good=rows.filter(item=>!item.issue);
              const exampleSheet=sheets.find(item=>item.name==='Supplier Options');
              const examples=initial?(exampleSheet?.rows || []).filter(item=>item.number>4 && exampleSheet.pictures.has(item.number))
                .map(item=>({label:item.values.A,description:item.values.B,image:exampleSheet.pictures.get(item.number)?.[0]})):[];
              const sourceNotes=initial?(exampleSheet?.rows || []).filter(item=>item.number>4 && !exampleSheet.pictures.has(item.number) && item.values.A)
                .map(item=>[item.values.A,item.values.B].filter(Boolean).join(' · ')):[];
              listing.replaceChildren();const result=section('3. Confirmar importação',listing);
              element('p',good.length+' referências válidas · '+(rows.length-good.length)+' com problemas',result);
              const body=makeTable(['Linha','Referência','Nome sugerido','Fotografia','Validação'],result);
              for(const item of rows) {
                const line=row(body,[item.row,item.reference,item.name]);
                const cell=element('td',null,line);
                if(item.image)previewPicture(item.image,item.reference,cell);else cell.textContent='—';
                element('td',item.issue || 'Válida',line);
              }
              const invalidInitial=initial && (good.length!==30 || good.some(item=>!item.image) || examples.length!==5 || examples.some(item=>!item.image));
              if(invalidInitial)empty('O ficheiro mestre tem de incluir 30 referências com fotografia e cinco exemplos ilustrados.',result);
              if(!good.length || invalidInitial)return;
              const progress=element('p',null,result);progress.setAttribute('role','status');
              button('Confirmar importação de '+good.length+' referências',result,async()=>{
                if(!confirm('Importar as referências válidas e ignorar as linhas assinaladas?'))return;
                if(target.value!==vendor || (currency && trim(currency).toUpperCase()!==denomination) || file.files[0]!==current) {
                  throw Error('O ficheiro ou o destino mudou. Gere uma nova pré-visualização.');
                }
                const destination=(initial?'initial/':'import/')+vendor;
                const payload=[];
                try {
                  for(let offset=0;offset<good.length;offset+=4) {
                    progress.textContent='A carregar referências: '+offset+' / '+good.length;
                    const batch=await Promise.all(good.slice(offset,offset+4).map(async item=>({
                      reference:item.reference,name:item.name,hex:item.hex,description:item.description,
                      image:item.image?await upload(imageFile(item.image),destination,'image'):null
                    })));
                    payload.push(...batch);
                  }
                }catch(error){progress.textContent='Carregamento interrompido. Pode voltar a tentar.';throw error;}
                progress.textContent='A guardar o catálogo…';
                if(initial) {
                  const samples=[];
                  for(const item of examples)samples.push({label:item.label,description:item.description,
                    image:await upload(imageFile(item.image),destination,'image')});
                  const original=await upload(new File([current],current.name,{type:fileTypes[3]}),destination);
                  const draft=await rpc('cms_import_initial_supplier_catalogue',{p_id:id,p_supplier:vendor,p_currency:denomination,
                    p_source:current.name,p_rows:payload,p_examples:samples,p_file:original,p_source_notes:sourceNotes});
                  done('Catálogo e rascunho importados.');activeSection='orders';await orderDetails(draft);
                }else {
                  await rpc('cms_import_supplier_colours',{p_id:id,p_model:vendor,p_source:current.name,p_rows:payload});
                  done('Referências importadas.');await catalogue(true);
                }
              },true);
            }catch(error){listing.textContent='Não foi possível preparar a importação.';throw error;}
          },true);
        }
        sheet.onchange=columns;columns();
      }catch(error){preview.textContent='Não foi possível ler o catálogo.';throw error;}
    },true);
  }

  function newLine(model,colour) {
    const roof=model?.options.roof?.includes('Body colour')?'Body colour':'';
    return {model_id:model?.id || null,colour_id:colour?.shared?null:colour?.id || null,quantity:1,unit_price:model?.price ?? null,
      configuration:{equipment:[],roof,...(colour?.shared?{supplier_options:[colour.id]}:{})},
      ...(colour?.shared?{catalogueColour:true}:{}),instructions:'',notes:''};
  }
  const itemRows=id=>list(()=>db.from('cms_purchase_order_items').select().eq('order_id',id).order('position'));
  function orderRemovalAction(order,parent,refresh) {
    if(!removableStatuses.includes(order.status))return;
    const deleted=Boolean(order.deleted_at);
    button(deleted?'Restaurar':'Eliminar',parent,async()=>{
      const message=deleted?`Restaurar a encomenda ${order.number}?`:
        `Eliminar a encomenda ${order.number}? Pode recuperá-la em Eliminadas.`;
      if(!confirm(message))return;
      await rpc('cms_set_purchase_order_deleted',{p_id:order.id,p_version:order.version,p_deleted:!deleted});
      done(deleted?'Encomenda restaurada.':'Encomenda movida para Eliminadas.');
      await refresh();
    });
  }
  async function orderSummary(order,parent) {
    const content=element('section',null,parent);
    content.textContent='A carregar artigos e documentos…';
    let lines,parts,files;
    try {
      [lines,parts,files]=await Promise.all([
        itemRows(order.id),orderParts(order.id),
        list(()=>db.from('cms_purchase_order_attachments').select().eq('order_id',order.id).order('added_at').order('id'))
      ]);
    } catch {
      if(!content.isConnected)return;
      content.textContent='Não foi possível carregar o resumo da encomenda.';
      button('Tentar novamente',content,()=>{content.remove();return orderSummary(order,parent);});
      return;
    }
    if(!content.isConnected)return;
    const analysis=landedCosts(lines,order,parts);
    content.replaceChildren();
    element('h3','Artigos',content);
    for(const entry of [...lines,...parts].filter(item=>item.quantity>0))element('p',
      entry.quantity+' × '+[entry.snapshot.model || entry.snapshot.name,entry.snapshot.colour_name].filter(Boolean).join(' · '),content);
    element('h3','Custos',content);
    element('p','Total sem IVA · '+money(analysis.landed,'EUR'),content);
    element('p','Em dívida ao fornecedor · '+money(analysis.outstanding,order.currency),content);
    element('h3','Documentos',content);
    if(files.length)attachments(files.map(item=>({...item,label:attachmentKinds[item.kind]+' · '+item.name})),toolbar(content));
    else element('p','Ainda sem documentos anexados.',content);
  }

  async function orders(historyOnly=false,pending=null,route={}) {
    layout(historyOnly?'Histórico de encomendas':'Encomendas a fornecedores');
    const navigation=main.querySelector('.proc-tabs');
    const management=element('details',null,main);management.className='lz-order-tools';
    element('summary','Gestão de compras',management);
    management.append(navigation);
    button('+ Nova encomenda',main.querySelector('.page-header'),()=>navigate('new'),true).classList.add('lz-module-action');
    const counters=[
      ['receipt','Em processo',openStates],
      ['truck','Em trânsito ou alfândega',['shipped','customs']],
      ['layers','Concluídas',closedStates]
    ];
    const groups={processo:openStates,rececao:receivableStates,concluidas:closedStates,transito:['shipped','customs']};
    const switchGroup=next=>{
      phase=next;pending=null;state.value='';showDeleted=false;page=0;return refresh();
    };
    const metrics=metricRow(main,[...counters.map(([glyph,label],index)=>[glyph,label,'…',()=>{
      term.value='';supplier.value='';
      return switchGroup(['processo','transito','concluidas'][index]);
    }]),['box','Unidades por receber','…',ui.openStock]],button);
    const filters=metrics.querySelectorAll('button');
    for(const filter of filters)filter.disabled=true;
    metrics.classList.add('crm-order-metrics');
    for(const [index,[,,statuses]] of counters.entries()) {
      const value=metrics.children[index].querySelector('strong');
      void Promise.resolve().then(()=>db.from('cms_purchase_orders').select('id',{count:'exact',head:true})
        .is('deleted_at',null).in('status',statuses)).then(({count,error})=>{
          if(value.isConnected)value.textContent=error||count==null?'—':String(count);
        }).catch(()=>{if(value.isConnected)value.textContent='—';});
    }
    const pendingTile=metrics.lastElementChild;
    const pendingValue=pendingTile.querySelector('strong');
    const pendingDetail=element('small','Veículos por receber',pendingTile);
    const counts=incomingOrders(db).then(items=>{
      pendingValue.textContent=String(items.reduce((sum,item)=>sum+item.pendingVehicles,0));
      const pendingParts=items.reduce((sum,item)=>sum+item.pendingParts,0);
      if(pendingParts)pendingDetail.textContent='Veículos · mais '+pendingParts+' peças';
      else pendingDetail.remove();
      return new Map(items.map(item=>[item.id,item]));
    }).catch(()=>{
      pendingValue.textContent='Indisponível';
      pendingDetail.textContent='Volta a abrir Encomendas para atualizar.';
      return new Map();
    });
    const people=await suppliers();
    if(!metrics.isConnected)return;
    let phase=pending?'processo':Object.hasOwn(groups,route.fluxo)?route.fluxo:'';
    const steps=toolbar();steps.classList.add('crm-segmented','lz-order-stages');
    steps.setAttribute('role','group');
    steps.setAttribute('aria-label','Estados rápidos de encomendas');
    const controls=toolbar();
    controls.classList.add('lz-order-filters');
    const supplier=field(controls,'Fornecedor','','text',choices(people,supplierLabel,'Todos'));
    const state=field(controls,'Estado','','text',{'':'Todos os estados',...states});
    const term=field(controls,'Número da encomenda','','search');
    const results=element('div',null,main);
    results.className='lz-order-results';
    for(const [input,value] of [[term,route.q],[state,route.estado],[supplier,route.fornecedor]])if(value)input.value=value;
    let page=/^\d{1,5}$/.test(route.pagina || '')?Number(route.pagina):0,request=0,showDeleted=route.eliminadas==='1';
    const shortcuts=new Map();
    for(const [value,label] of [['','Todas'],['processo','Em processo'],['rececao','Receção e checklist'],['transito','Em trânsito ou alfândega'],['concluidas','Concluídas']]){
      shortcuts.set(value,button(label,steps,()=>switchGroup(value)));
    }
    if(ui.openStock)button('Entrada em stock',steps,ui.openStock);
    const removed=button('Eliminadas',controls,()=>{
      showDeleted=!showDeleted;phase='';pending=null;page=0;return refresh();
    });
    async function refresh() {
      if(!results.isConnected)return;
      const current=++request;
      ui.onOrderFilters?.({q:term.value,estado:state.value,fornecedor:supplier.value,fluxo:phase,
        eliminadas:showDeleted?'1':'',pagina:page || ''});
      removed.setAttribute('aria-pressed',String(showDeleted));
      removed.classList.toggle('primary',showDeleted);
      for(const [value,control] of shortcuts)control.setAttribute('aria-pressed',String(value===phase&&!showDeleted&&!state.value));
      results.textContent='A carregar…';
      let operation=db.from('cms_purchase_orders').select('*,cms_purchase_order_items(quantity)',{count:'exact'})
        .order('created_at',{ascending:false}).order('id').range(page*30,page*30+29);
      operation=showDeleted?operation.not('deleted_at','is',null):operation.is('deleted_at',null);
      if(supplier.value)operation=operation.eq('supplier_id',supplier.value);
      if(state.value)operation=operation.eq('status',state.value);
      else if(phase)operation=operation.in('status',groups[phase]);
      else if(historyOnly && !showDeleted)operation=operation.neq('status','draft');
      if(term.value.trim())operation=operation.ilike('number','%'+term.value.trim().replace(/[%_]/g,'')+'%');
      let pendingCount;
      if(pending){
        const matches=pending.filter(item=>(!supplier.value || supplier.value===item.supplier_id) &&
          (!state.value || item.status===state.value) && normalize(item.number).includes(normalize(term.value)));
        pendingCount=matches.length;
        const ids=matches.slice(page*30,page*30+30).map(item=>item.id);
        if(!ids.length){results.textContent='Sem encomendas pendentes nestes filtros.';return;}
        operation=operation.in('id',ids).range(0,29);
      }
      const {data,error,count:total}=await operation;
      const count=pendingCount ?? total;
      if(current!==request || !results.isConnected)return;
      if(error){results.textContent='Não foi possível carregar as encomendas.';throw error;}
      if(!data.length && page>0){page=Math.max(0,Math.ceil(count/30)-1);return refresh();}
      results.replaceChildren();
      const body=table(results,['Encomenda','Fornecedor','Data','Estado','Unidades','Ações'],data.map(item=>[
        item.number,item.supplier_snapshot.name,item.order_date,states[item.status] || item.status,
        item.cms_purchase_order_items.reduce((sum,line)=>sum+line.quantity,0)+' / '+item.target
      ]),showDeleted?'Não existem encomendas eliminadas nestes filtros.':'Não existem encomendas nestes filtros.');
      Array.from(body?.rows || []).forEach((line,index)=>{
        const cell=element('td',null,line);
        const order=data[index];
        const canReceive=!order.deleted_at&&receivableStates.includes(order.status);
        line.cells[3].replaceChildren();
        badge(line.cells[3],states[order.status] || order.status,closedStates.includes(order.status)?'won':
          receivableStates.includes(order.status)?'negotiation':'');
        void counts.then(items=>{
          const progress=items.get(order.id);
          if(progress && line.isConnected)element('small',progress.pendingVehicles+' veículos · '+progress.pendingParts+' peças por receber',line.cells[4]);
        });
        button('Abrir',cell,()=>orderDetails(order.id));
        if(ui.orderPreview)button('Vista rápida',cell,()=>ui.orderPreview(order,states[order.status],
          ()=>orderDetails(order.id),canReceive?()=>orderDetails(order.id,true):null,parent=>orderSummary(order,parent)));
        if(canReceive)button('Dar entrada',cell,()=>orderDetails(order.id,true),true);
        orderRemovalAction(order,cell,refresh);
      });
      const pages=toolbar(results);
      if(page>0)button('« Anterior',pages,()=>{page--;return refresh();});
      if(count>(page+1)*30)button('Seguinte »',pages,()=>{page++;return refresh();});
    }
    const apply=button('Aplicar filtros',controls,()=>{page=0;return refresh();});
    state.onchange=()=>{phase='';pending=null;apply.click();};
    supplier.onchange=()=>apply.click();
    term.onkeydown=event=>{if(event.key==='Enter')apply.click();};
    for(const filter of filters)filter.disabled=false;
    await refresh();
  }

  async function orderEditor(saved=null,savedLines=[],duplicate=false,savedParts=[]) {
    layout(saved&&!duplicate?'Editar '+saved.number:'Criar encomenda','Selecione o fornecedor e configure cada linha. Pode guardar o rascunho com preços por confirmar.');
    const [people,records,variants]=await Promise.all([suppliers(),models(),colours()]);
    const available=people.filter(item=>item.private_data.active!==false || item.id===saved?.supplier_id);
    if(!available.length){button('Adicionar fornecedor',main,()=>navigate('suppliers',()=>supplierEditor()),true);return;}
    const source=saved?{supplier:saved.supplier_id,currency:saved.currency,lines:savedLines,parts:savedParts}:basket;
    const id=saved&&!duplicate?saved.id:crypto.randomUUID();
    const form=panel(null);
    const steps=element('nav',null,form);steps.className='order-steps';steps.setAttribute('aria-label','Etapas da encomenda');
    const setup=element('section',null,form);
    element('h2','Fornecedor e planeamento',setup);
    const details=element('div',null,setup);details.className='proc-form-grid';
    const supplier=field(details,'Fornecedor',source.supplier || available[0].id,'text',choices(available,supplierLabel));
    const supplierCurrency=()=>available.find(item=>item.id===supplier.value)?.private_data.currency || 'EUR';
    const currency=currencyInput(field(details,'Moeda (código ISO)',source.currency || supplierCurrency()));
    const target=numeric(details,'Meta de veículos',saved?.target ?? 0,0,'1');target.required=true;target.max=100000;
    const due=field(details,'Entrega prevista',duplicate?'':saved?.expected_date,'date');
    function costGroup(title) {
      const group=element('section',null,setup);group.className='proc-cost-group';
      element('h3',title,group);
      const fields=element('div',null,group);fields.className='proc-form-grid';
      return fields;
    }
    const billed=costGroup('Valores faturados pelo fornecedor');
    const discount=numeric(billed,'Desconto total',saved?.discount ?? 0);
    const shipping=numeric(billed,'Transporte faturado — total',saved?.shipping);
    const expenses=numeric(billed,'Outras despesas faturadas — total',saved?.expenses ?? 0);
    const rate=numeric(billed,'Taxa de câmbio',saved?.currency==='EUR'?null:saved?.eur_rate,0.00000001,'0.00000001');
    const shippingHelp=element('small','Se o transporte for pago à parte, indique 0 aqui e registe o valor nos custos do contentor em euros.',billed.parentElement);
    shippingHelp.className='section-note';shippingHelp.id='proc-shipping-help';shipping.setAttribute('aria-describedby',shippingHelp.id);
    const logistics=costGroup('Contentor e encargos por veículo');
    const containerCost=numeric(logistics,'Contentor e descarga pagos à parte — total (EUR)',saved?.container_cost_eur ?? 0);
    const vehicleCost=numeric(logistics,'Encargos por veículo (EUR)',saved?.per_vehicle_cost_eur ?? 0);
    const vehicleHelp=element('small','Inclua aqui valores unitários como matrícula, registo ou garantia.',vehicleCost.parentElement);
    vehicleHelp.id='proc-vehicle-cost-help';vehicleCost.setAttribute('aria-describedby',vehicleHelp.id);
    const allocation=element('output',null,logistics.parentElement);allocation.className='proc-container-allocation';
    allocation.dataset.containerAllocation='';
    const otherCosts=costGroup('Outros valores da encomenda em euros');
    const costFields=Object.fromEntries(Object.entries(costLabels).map(([key,label])=>[key,numeric(otherCosts,label+' — total (EUR)',saved?.[key] ?? 0)]));
    const taxPreview=element('output',null,otherCosts.parentElement);taxPreview.className='proc-container-allocation';
    const currencyCode=()=>trim(currency).toUpperCase();
    let rateCurrency=currencyCode();
    function updateCurrencyLabels() {
      const code=currencyCode();
      const valid=/^[A-Z]{3}$/.test(code);
      const denomination=valid?' ('+code+')':'';
      discount.parentElement.firstChild.textContent='Desconto total'+denomination;
      shipping.parentElement.firstChild.textContent='Transporte faturado — total'+denomination;
      expenses.parentElement.firstChild.textContent='Outras despesas faturadas — total'+denomination;
      rate.parentElement.firstChild.textContent='Taxa de câmbio (EUR por 1 '+code+')';
      if(valid && rateCurrency!==code){rate.value='';rateCurrency=code;}
      rate.disabled=!valid || code==='EUR';
      rate.parentElement.hidden=rate.disabled;
    }
    updateCurrencyLabels();
    const internalNotes=field(setup,'Notas internas',saved?.internal_notes,'textarea');internalNotes.maxLength=6000;
    const instructions=field(setup,'Instruções para o fornecedor',saved?.instructions,'textarea');instructions.maxLength=6000;
    const work=element('div',null,form);work.className='proc-order-layout';
    const workspace=element('section',null,work);
    const lineControls=toolbar(workspace);
    element('h2','Configurações e quantidades',workspace);
    const lineGrid=element('div',null,workspace);
    const partGrid=element('div',null,workspace);
    const review=element('section',null,form);
    const summary=section('Resumo da encomenda',work);summary.classList.add('proc-summary');summary.setAttribute('aria-live','polite');
    const summaryData=element('dl',null,summary);
    const lines=(source.lines || []).map(line=>({...line,configuration:{equipment:[],...line.configuration}}));
    const parts=(source.parts || []).map(part=>({...part}));
    let groups=[],options=[],overrides=[],rules=[],catalogueParts=[],configurationPresets=[];
    let loadVersion=0;
    async function loadLibraryForSupplier() {
      const request=++loadVersion;
      const id=supplier.value;
      const data=await Promise.all([rowsFrom('cms_supplier_option_groups','supplier_id',id),
        rowsFrom('cms_supplier_options','supplier_id',id),optionModels(id),exclusions(id),partsFor(id),
        list(()=>db.from('cms_procurement_presets').select('*,cms_supplier_models!inner(supplier_id)')
          .eq('cms_supplier_models.supplier_id',id).order('id'))
      ]);
      if(request!==loadVersion)return false;
      [groups,options,overrides,rules,catalogueParts,configurationPresets]=data;
      return true;
    }
    await loadLibraryForSupplier();
    const activeModels=()=>records.filter(model=>model.supplier_id===supplier.value && model.active);
    const allowedOptions=modelId=>options.flatMap(option=>{
      const override=overrides.find(item=>item.option_id===option.id && item.model_id===modelId);
      return option.active && optionCompatibility(option,override)?
        [{...option,surcharge:override?.surcharge ?? option.surcharge,is_default:override?.is_default ?? option.is_default}]:[];
    });
    const conflicts=(selected,id)=>rules.some(rule=>
      (rule.option_id===id && selected.includes(rule.incompatible_id)) ||
      (rule.incompatible_id===id && selected.includes(rule.option_id)));
    function defaultSelection(modelId) {
      const selected=[];
      const defaults=allowedOptions(modelId).filter(option=>option.is_default);
      for(const group of groups)for(const option of defaults.filter(item=>item.group_id===group.id)) {
        if(!conflicts(selected,option.id)) {
          selected.push(option.id);
          if(!group.multiple)break;
        }
      }
      return selected;
    }
    const usesSharedColour=line=>allowedOptions(line.model_id).some(option=>
      groups.some(group=>group.id===option.group_id && group.slot==='exterior') && line.configuration.supplier_options?.includes(option.id));
    if(!saved)for(const line of lines)if(line.model_id && (line.catalogueColour || !line.configuration.supplier_options)) {
      const selected=line.configuration.supplier_options || [];
      const presetGroups=new Set(options.filter(option=>selected.includes(option.id)).map(option=>option.group_id));
      const defaults=defaultSelection(line.model_id).filter(id=>{
        const group=groups.find(item=>item.id===options.find(option=>option.id===id)?.group_id);
        return !presetGroups.has(group?.id) && !conflicts(selected,id) &&
          (group?.slot!=='exterior' || (!line.colour_id && !usesSharedColour(line)));
      });
      line.configuration.supplier_options=[...selected,...defaults];
    }
    function previewLine(line) {
      const model=records.find(item=>item.id===line.model_id);
      const picked=line.configuration.supplier_options || [];
      const surcharge=allowedOptions(model?.id).filter(option=>picked.includes(option.id)).reduce((sum,option)=>sum+Number(option.surcharge),0);
      return {...line,snapshot:{retail_price:model?.retail_price},
        unit_price:picked.length && model?.price!=null?Number(model.price)+surcharge:line.unit_price};
    }
    const activeColours=id=>variants.filter(colour=>colour.model_id===id && colour.active)
      .sort((a,b)=>a.reference.localeCompare(b.reference,'pt-PT',{numeric:true}));
    const getOrder=()=>({supplier_id:supplier.value,currency:currencyCode(),target:number(target),
      expected_date:due.value || null,discount:number(discount),shipping:number(shipping),expenses:number(expenses),instructions:trim(instructions),
      internal_notes:trim(internalNotes),eur_rate:currencyCode()==='EUR'?1:number(rate),
      container_cost_eur:number(containerCost) ?? 0,per_vehicle_cost_eur:number(vehicleCost) ?? 0,
      parts:parts.map(({part_id,quantity})=>({part_id,quantity})),
      ...Object.fromEntries(Object.entries(costFields).map(([key,input])=>[key,number(input) ?? 0]))});
    function updateSummary() {
      const formValues=getOrder();
      const priced=lines.filter(line=>line.model_id &&
        (line.colour_id || usesSharedColour(line) || activeColours(line.model_id).length===0)).map(previewLine);
      const totals=orderTotals(priced,formValues,parts);
      const analysis=landedCosts(priced,formValues,parts);
      const denom=/^[A-Z]{3}$/.test(formValues.currency)?formValues.currency:'EUR';
      const planned=totals.units || Number(formValues.target || 0);
      const transport=containerAllocation(formValues,planned);
      allocation.textContent=transport.total==null?'Indique o transporte faturado e, se aplicável, a taxa de câmbio para calcular o custo do contentor.':
        transport.perVehicle==null?'Indique a meta de veículos ou configure as quantidades para calcular a divisão do contentor.':
          (totals.units?'Contentor por veículo':'Estimativa pela meta')+' · '+money(transport.total,'EUR')+' ÷ '+planned+
          (planned===1?' veículo':' veículos')+' = '+money(transport.perVehicle,'EUR')+' por veículo';
      taxPreview.textContent=totals.units || parts.length?
        'Custo sem IVA: '+money(analysis.landed,'EUR')+' · IVA estimado ('+VAT_RATE+'%): '+money(analysis.vat,'EUR')+
          ' · Custo com IVA: '+money(analysis.landedWithVat,'EUR'):
        'Adicione material para calcular o custo e o IVA estimado ('+VAT_RATE+'%).';
      summaryData.replaceChildren();
      for(const [label,value] of [['Meta',target.value || '0'],['Selecionadas',totals.units],['Em falta',Math.max(0,totals.remaining)],
        ['Modelos',totals.models],['Linhas com unidades',totals.configurations],['Subtotal com preço',money(totals.subtotal,denom)],
        ['Desconto',money(formValues.discount || 0,denom)],['Transporte faturado',money(formValues.shipping,denom)],['Despesas faturadas',money(formValues.expenses || 0,denom)],
        ['Total fornecedor',money(totals.total,denom)],['Custo em armazém sem IVA',money(analysis.landed,'EUR')],
        ['IVA estimado ('+VAT_RATE+'%)',money(analysis.vat,'EUR')],['Custo com IVA estimado',money(analysis.landedWithVat,'EUR')],
        ['Contentor por veículo',money(analysis.container.perVehicle,'EUR')],
        ['Custo médio por veículo sem IVA',money(analysis.perVehicle,'EUR')],['Custo médio por veículo com IVA',money(analysis.perVehicleWithVat,'EUR')],
        ['Venda recomendada com IVA',money(analysis.salesWithVat,'EUR')],
        ['Lucro bruto estimado',money(analysis.profit,'EUR')],['Margem bruta',analysis.margin==null?'Por confirmar':
          new Intl.NumberFormat('pt-PT',{style:'percent',maximumFractionDigits:1}).format(analysis.margin)]]) {
        element('dt',label,summaryData);element('dd',value,summaryData);
      }
      if(totals.remaining!==0)element('p',totals.remaining>0?'Faltam '+totals.remaining+' unidades para a meta.':
        'A encomenda excede a meta em '+Math.abs(totals.remaining)+' unidades.',summaryData);
      if(totals.absent)element('p',totals.absent+' linhas com unidades têm preço por confirmar.',summaryData);
      const quantities=new Map();
      for(const line of lines)quantities.set(line.model_id,(quantities.get(line.model_id)||0)+Number(line.quantity));
      for(const item of activeModels()) {
        const units=quantities.get(item.id);
        if(units && item.minimum_quantity && units<item.minimum_quantity)element('p',item.name+' · mínimo indicado: '+item.minimum_quantity,summaryData);
      }
    }
    function listen(input,callback) {
      input.oninput=()=>{
        callback();updateSummary();
      };
    }
    const add=button('+ Adicionar veículo',lineControls,()=>{
      const eligible=activeModels();
      const model=eligible.length===1?eligible[0]:null;
      const line=newLine(model);
      if(model)line.configuration.supplier_options=defaultSelection(model.id);
      lines.push(line);
      form.oninput?.();renderLines();
      lineGrid.lastElementChild?.querySelector(model?'[data-colour-pick]:enabled, [data-unit-pick]:enabled':'[data-model-pick]')?.focus();
    },true);
    const bulk=numeric(lineControls,'Quantidade por configuração',null,1,'1');bulk.max=100000;
    button('Aplicar a todos os veículos',lineControls,()=>{
      if(!bulk.value || !bulk.checkValidity())throw Error('Indique uma quantidade válida.');
      for(const line of lines)line.quantity=Number(bulk.value);
      form.oninput?.();renderLines();
    });
    function renderParts() {
      partGrid.replaceChildren();
      const sectionNode=section('Peças',partGrid);
      const selectable=catalogueParts.filter(item=>item.active);
      const select=field(sectionNode,'Peça OEM','','text',choices(selectable,item=>item.reference+' · '+item.name,'Selecione uma peça'));
      button('Adicionar peça',sectionNode,()=>{
        const item=selectable.find(part=>part.id===select.value);
        if(!item)throw Error('Selecione uma peça.');
        const current=parts.find(part=>part.part_id===item.id);
        if(current)current.quantity++;
        else parts.push({part_id:item.id,quantity:1,unit_price:item.price,snapshot:item});
        form.oninput?.();renderParts();updateSummary();
      }).disabled=!selectable.length;
      for(const part of parts) {
        const controls=toolbar(sectionNode);
        const current=selectable.find(item=>item.id===part.part_id);
        part.unit_price=current?.price ?? null;
        if(current)part.snapshot={...part.snapshot,retail_price:current.retail_price};
        element('strong',(part.snapshot?.reference || '')+' · '+(part.snapshot?.name || 'Peça'),controls);
        if(!current)empty('Peça indisponível neste fornecedor.',controls);
        const quantity=numeric(controls,'Quantidade',part.quantity,1,'1');quantity.required=true;quantity.max=100000;
        listen(quantity,()=>{part.quantity=number(quantity);});
        button('Remover',controls,()=>{
          parts.splice(parts.indexOf(part),1);form.oninput?.();renderParts();updateSummary();
        });
      }
    }
    function renderLines() {
      lineGrid.replaceChildren();
      if(!lines.length)empty('Adicione uma linha ou comece pelo catálogo de cores.',lineGrid);
      const eligible=activeModels();
      add.disabled=!eligible.length;
      for(const [index,line] of lines.entries()) {
        const card=section('Veículo '+(index+1),lineGrid);card.classList.add('proc-line');
        const model=eligible.find(item=>item.id===line.model_id);
        const variants=activeColours(line.model_id);
        const colour=variants.find(item=>item.id===line.colour_id);
        const body=element('div',null,card);body.className='proc-line-body';
        const preview=element('div',null,body);preview.className='proc-line-preview';
        photo(colour?.image || model?.image || line.snapshot?.image,model?.name || line.snapshot?.model || 'Veículo',preview);
        if(colour?.name)element('small',nameStatuses[colour.name_status]+': '+colour.name,preview);
        const fields=element('div',null,body);fields.className='proc-form-grid proc-vehicle-picks';
        const categories=[...new Set(eligible.map(item=>item.category))].sort((a,b)=>a.localeCompare(b,'pt-PT'));
        const category=field(fields,'Categoria',line.category || '','text',optionList(categories,'Todas as categorias'));
        category.onchange=()=>{
          line.category=category.value;
          if(model && line.category && model.category!==line.category)Object.assign(line,newLine(null),{quantity:line.quantity});
          renderLines();
        };
        const eligibleInCategory=eligible.filter(item=>!category.value || item.category===category.value);
        const modelSearch=field(fields,'Pesquisar modelo','','search');
        const modelField=field(fields,'Modelo',line.model_id,'text',choices(eligibleInCategory,item=>item.name+' · '+item.reference,'Selecione um modelo'));
        modelSearch.oninput=event=>{
          event.stopPropagation();
          modelField.replaceChildren();
          const term=normalize(modelSearch.value);
          for(const [id,label] of Object.entries(choices(eligibleInCategory.filter(item=>item.id===line.model_id ||
            normalize(item.name+' '+item.reference+' '+item.manufacturer).includes(term)),item=>item.name+' · '+item.reference,'Selecione um modelo'))) {
            const option=element('option',label,modelField);option.value=id;
          }
          modelField.value=line.model_id || '';
        };
        modelField.required=true;
        modelField.dataset.modelPick='';
        if(line.model_id && !model)empty('O modelo anterior está indisponível nesta moeda ou fornecedor. Selecione outro modelo.',card);
        modelField.onchange=()=>{
          const item=eligible.find(value=>value.id===modelField.value);
          lines[index]={...newLine(item),quantity:line.quantity,category:category.value};
          if(item)lines[index].configuration.supplier_options=defaultSelection(item.id);
          renderLines();
          const next=item?'[data-colour-pick]:enabled, [data-unit-pick]:enabled':'[data-model-pick]';
          lineGrid.children[index]?.querySelector(next)?.focus();
        };
        const hasSharedColour=allowedOptions(model?.id).some(option=>groups.some(group=>group.id===option.group_id && group.slot==='exterior'));
        const colourField=field(fields,'N.º da cor',line.colour_id,'text',choices(variants,
          item=>item.reference+(item.name?' · '+item.name:''),!model?'Escolha o modelo':variants.length?'Selecione o número':
            hasSharedColour?'Selecione em Cor exterior':'Sem cores numeradas'));
        colourField.dataset.colourPick='';
        colourField.disabled=!variants.length || usesSharedColour(line);
        colourField.required=variants.length>0 && !hasSharedColour;
        colourField.onchange=()=>{
          line.colour_id=colourField.value || null;renderLines();
          lineGrid.children[index]?.querySelector(line.colour_id?'[data-unit-pick]':'[data-colour-pick]')?.focus();
        };
        const quantity=numeric(fields,'Unidades',line.quantity,0,'1');quantity.required=true;quantity.max=100000;
        quantity.dataset.unitPick='';quantity.disabled=!model;
        const finishes={};
        for(const key of ['interior','wheels']) {
          const values=model?.options[key] || [];
          const control=field(fields,labels[key],line.configuration[key],'text',optionList(values,values.length?'Por definir':'Sem opções',finishLabel));
          control.disabled=!values.length;
          finishes[key]=control;
        }
        const roofs=model?.options.roof || [];
        const basicRoofs=roofChoices.filter(value=>roofs.includes(value));
        const selectedRoof=line.configuration.roof;
        const extraRoofs=roofs.filter(value=>!basicRoofs.includes(value));
        const alternateRoofSelected=extraRoofs.includes(selectedRoof);
        const roof=field(fields,labels.roof,basicRoofs.includes(selectedRoof)?selectedRoof:'','text',
          optionList(basicRoofs,basicRoofs.length?'Por definir':extraRoofs.length?'Ver mais opções':'Sem opções',finishLabel));
        roof.disabled=!basicRoofs.length;
        const more=element('details',null,card);more.className='proc-line-options';
        element('summary','Mais opções da linha',more);
        const extras=element('div',null,more);extras.className='proc-form-grid';
        const custom=field(extras,'Nome personalizado da cor',line.configuration.custom_colour);custom.maxLength=150;
        listen(custom,()=>{line.configuration.custom_colour=trim(custom);});
        const priced=previewLine(line);
        const price=numeric(extras,'Preço por unidade',priced.unit_price);
        price.readOnly=model?.price!=null && Boolean(line.configuration.supplier_options?.length);
        const lineTotal=element('p',null,extras);
        function priceLabel() {
          const denomination=/^[A-Z]{3}$/.test(trim(currency).toUpperCase())?trim(currency).toUpperCase():'EUR';
          const unit=previewLine(line).unit_price;
          lineTotal.textContent='Total da linha: '+money(unit==null?null:unit*line.quantity,denomination);
        }
        listen(quantity,()=>{line.quantity=number(quantity) ?? 0;priceLabel();});
        listen(price,()=>{line.unit_price=number(price);priceLabel();});priceLabel();
        function customFinish(key,parent) {
          const input=field(parent,labels[key]+' personalizado (a confirmar)',line.configuration[key+'_custom']);input.maxLength=150;
          const show=()=>{input.parentElement.hidden=line.configuration[key]!=='Custom';};
          listen(input,()=>{line.configuration[key+'_custom']=trim(input);});
          show();return show;
        }
        const otherRoof=extraRoofs.length?field(extras,'Outras opções de tejadilho',alternateRoofSelected?selectedRoof:'',
          'text',optionList(extraRoofs,'Usar a opção principal',finishLabel)):null;
        more.open=alternateRoofSelected || Object.keys(finishes).some(key=>line.configuration[key]==='Custom');
        const showCustomRoof=customFinish('roof',extras);
        for(const [key,control] of Object.entries(finishes)) {
          const show=customFinish(key,extras);
          listen(control,()=>{
            line.configuration[key]=control.value;
            if(control.value==='Custom')more.open=true;
            show();
          });
        }
        listen(roof,()=>{
          line.configuration.roof=roof.value;
          if(otherRoof)otherRoof.value='';
          showCustomRoof();
        });
        if(otherRoof)listen(otherRoof,()=>{
          if(otherRoof.value)roof.value='';
          line.configuration.roof=otherRoof.value || roof.value;
          showCustomRoof();
        });
        for(const key of ['hood','mirrors','equipment']) {
          const label=labels[key];
          const values=model?.options[key] || [];
          if(!values.length)continue;
          if(key==='equipment') {
            const group=element('fieldset',null,extras);element('legend',label,group);
            for(const choice of values) {
              const control=field(group,choice,line.configuration.equipment?.includes(choice),'checkbox');
              listen(control,()=>{const set=new Set(line.configuration.equipment || []);
                if(control.checked)set.add(choice);else set.delete(choice);line.configuration.equipment=[...set];});
            }
          } else {
            const control=field(extras,label,line.configuration[key],'text',optionList(values,'Por definir',finishLabel));
            const show=customFinish(key,extras);
            listen(control,()=>{line.configuration[key]=control.value;show();});
          }
        }
        const notes=field(extras,'Instruções para o fornecedor',line.instructions,'textarea');notes.maxLength=3000;
        const internal=field(extras,'Notas internas',line.notes,'textarea');internal.maxLength=3000;
        listen(notes,()=>{line.instructions=trim(notes);});listen(internal,()=>{line.notes=trim(internal);});
        if(model) {
          if(model.currency!==trim(currency).toUpperCase())empty('Moeda deste modelo: '+model.currency+'. Ajuste a moeda da encomenda.',card);
          const eligibleOptions=allowedOptions(model.id);
          const selected=line.configuration.supplier_options || [];
          const config=element('div',null,card);config.className='proc-form-grid';
          for(const group of groups) {
            const items=eligibleOptions.filter(item=>item.group_id===group.id);
            if(group.slot==='exterior')items.sort((a,b)=>a.reference.localeCompare(b.reference,'pt-PT',{numeric:true}));
            if(!items.length)continue;
            const label=item=>item.reference+' · '+item.name+(item.surcharge?' · +'+money(item.surcharge,model.currency):'');
            const groupSelection=selected.filter(id=>!items.some(item=>item.id===id));
            const change=(ids,key)=>{
              if(group.slot==='exterior' && ids.some(id=>items.some(item=>item.id===id))) {
                line.colour_id=null;
                ids=ids.filter(id=>!eligibleOptions.some(option=>option.id===id && option.group_id!==group.id &&
                  groups.some(other=>other.id===option.group_id && other.slot==='exterior')));
              }
              line.configuration.supplier_options=ids;
              form.oninput?.();renderLines();
              lineGrid.children[index]?.querySelector('[data-option-control="'+key+'"]')?.focus();
            };
            if(group.multiple) {
              const set=element('fieldset',null,config);
              element('legend',group.name,set);
              for(const item of items) {
                const control=field(set,label(item),selected.includes(item.id),'checkbox');
                control.dataset.optionControl=item.id;
                control.disabled=!control.checked && conflicts(selected,item.id);
                control.onchange=()=>change(control.checked?[...selected,item.id]:selected.filter(id=>id!==item.id),item.id);
              }
            } else {
              const control=field(config,group.name,items.find(item=>selected.includes(item.id))?.id,'text',choices(items,label,'Por definir'));
              control.dataset.optionControl=group.id;
              for(const entry of control.options)entry.disabled=Boolean(entry.value && conflicts(groupSelection,entry.value));
              control.onchange=()=>change(control.value?[...groupSelection,control.value]:groupSelection,group.id);
            }
            const picked=items.filter(item=>selected.includes(item.id));
            if(picked.some(item=>item.hex || item.image)){
              const visual=element('div',null,config);visual.className='proc-option-visual';
              for(const item of picked) {
                if(item.hex)element('span',item.name,visual).style.borderInlineStart='1.25rem solid '+item.hex;
                if(item.image)photo(item.image,item.name,visual);
              }
            }
          }
          if(selected.some(id=>!eligibleOptions.some(option=>option.id===id))) {
            empty('Esta configuração tem opções descontinuadas.',card);
            button('Remover opções indisponíveis',card,()=>{
              line.configuration.supplier_options=selected.filter(id=>eligibleOptions.some(option=>option.id===id));
              form.oninput?.();renderLines();
            });
          }
          const modelPresets=configurationPresets.filter(value=>value.model_id===model.id);
          const presetTools=toolbar(card);
          const preset=field(presetTools,'Configuração guardada','','text',choices(modelPresets,item=>item.name,'Selecione'));
          button('Aplicar configuração',presetTools,()=>{
            const value=modelPresets.find(item=>item.id===preset.value);
            if(!value)throw Error('Selecione uma configuração guardada.');
            line.configuration=structuredClone(value.configuration);line.colour_id=value.colour_id;
            form.oninput?.();renderLines();
          }).disabled=!modelPresets.length;
          button('Guardar como configuração',presetTools,async()=>{
            const name=prompt('Nome da configuração')?.trim();
            if(!name)return;
            const value={id:crypto.randomUUID(),model_id:model.id,name,configuration:line.configuration,colour_id:line.colour_id};
            await query(db.from('cms_procurement_presets').insert(value));
            configurationPresets.push(value);renderLines();
          });
        }
        if(model?.options.examples?.length) {
          const previews=element('details',null,card);
          element('summary','Ver exemplos de configuração e acabamentos',previews);
          previews.addEventListener('toggle',()=>{
            if(!previews.open || previews.querySelector('.stock-grid'))return;
            const grid=element('div',null,previews);grid.className='stock-grid';
            for(const example of model.options.examples) {
              const sample=element('article',null,grid);sample.className='stock-card stock-card-body';
              photo(example.image,example.label || model.name,sample);element('p',example.description || example.label,sample);
            }
          });
        }
        const commands=toolbar(card);
        button('Duplicar linha',commands,()=>{lines.splice(index+1,0,structuredClone(line));form.oninput?.();renderLines();});
        button('Remover linha',commands,()=>{lines.splice(index,1);form.oninput?.();renderLines();});
      }
      updateSummary();
    }
    supplier.onchange=async()=>{
      currency.value=supplierCurrency();
      updateCurrencyLabels();updateSummary();
      try {if(await loadLibraryForSupplier()){renderLines();renderParts();updateSummary();}}
      catch(error){done(error.message,'error');}
    };
    currency.oninput=()=>{updateCurrencyLabels();updateSummary();};
    currency.onchange=renderLines;
    for(const input of [target,discount,shipping,expenses,rate,containerCost,vehicleCost,...Object.values(costFields)])input.oninput=updateSummary;
    let activeStep=0;
    function renderReview() {
      review.replaceChildren();
      element('h2','Rever configurações e quantidades',review);
      if(!lines.length)empty('Sem veículos nesta encomenda.',review);
      else {
        const table=makeTable(['Modelo','Ref. exterior','Cor exterior','Interior','Jantes','Tejadilho','Extras','Quantidade','Custo unitário','Subtotal','Notas'],review);
        for(const [index,line] of lines.entries()) {
          const item=activeModels().find(model=>model.id===line.model_id);
          const colour=activeColours(line.model_id).find(value=>value.id===line.colour_id);
          const chosen=allowedOptions(line.model_id).filter(option=>line.configuration.supplier_options?.includes(option.id));
          const shared=slot=>chosen.filter(option=>groups.some(group=>group.id===option.group_id && group.slot===slot));
          const label=slot=>shared(slot).map(item=>item.name).join(' · ');
          const price=previewLine(line).unit_price;
          const denomination=getOrder().currency || 'EUR';
          const tr=row(table,[item?.name || 'Selecione um modelo',shared('exterior')[0]?.reference || colour?.reference || '—',
            label('exterior') || colour?.name || line.configuration.custom_colour || '—',label('interior') || line.configuration.interior || '—',
            label('wheels') || line.configuration.wheels || '—',label('roof') || line.configuration.roof || '—',
            [...(line.configuration.equipment || []),...chosen.filter(option=>!groups.some(group=>group.id===option.group_id &&
              ['exterior','interior','wheels','roof'].includes(group.slot))).map(option=>option.name)].join(' · ') || '—',
            null,money(price,denomination),money(price==null?null:price*Number(line.quantity),denomination),null]);
          const qty=numeric(tr.cells[7],'Unidades da linha '+(index+1),line.quantity,0,'1');
          qty.required=true;qty.max=100000;
          qty.oninput=()=>{
            line.quantity=number(qty) ?? 0;
            const original=lineGrid.children[index]?.querySelector('[data-unit-pick]');
            if(original)original.value=qty.value;
            tr.cells[9].textContent=money(price==null?null:price*Number(line.quantity),denomination);
            updateSummary();
          };
          const notes=field(tr.cells[10],'Instruções para o fornecedor',line.instructions,'textarea');notes.maxLength=3000;
          notes.oninput=()=>{line.instructions=trim(notes);};
        }
      }
      if(parts.length)table(review,['Peça','Unidades','Preço unitário'],parts.map(part=>[
        part.snapshot?.name || part.part_id,part.quantity,money(part.unit_price,getOrder().currency || 'EUR')
      ]));
    }
    const pages=[setup,workspace,review];
    const controls=['Fornecedor','Veículos e peças','Rever'].map((label,index)=>button((index+1)+'. '+label,steps,()=>showStep(index)));
    function showStep(index,focus=true) {
      activeStep=index;
      if(index===1) {renderLines();renderParts();}
      if(index===2) renderReview();
      for(const [position,page] of pages.entries()) {
        page.hidden=position!==index;
        if(position===index)controls[position].setAttribute('aria-current','step');
        else controls[position].removeAttribute('aria-current');
      }
      summary.hidden=index===0;
      if(index===2) review.after(summary);
      else work.append(summary);
      next.hidden=index===2;
      previous.hidden=index===0;
      if(focus)controls[index].focus();
    }
    const footer=toolbar(form);
    const previous=button('Anterior',footer,()=>showStep(activeStep-1));
    const next=button('Continuar',footer,()=>showStep(activeStep+1),true);
    form.addEventListener('invalid',event=>{
      const step=pages.findIndex(page=>page.contains(event.target));
      if(step>=0 && step!==activeStep) {
        // Keep the invalid input mounted so the browser can focus it and explain the error.
        activeStep=step;
        for(const [index,page] of pages.entries()) {
          page.hidden=index!==step;
          if(index===step)controls[index].setAttribute('aria-current','step');
          else controls[index].removeAttribute('aria-current');
        }
        summary.hidden=step===0;
        next.hidden=step===2;previous.hidden=step===0;
      }
    },true);
    renderParts();renderLines();showStep(0,false);
    submitButton(form,'Guardar rascunho',async()=>{
      const order=getOrder();
      const modelIds=new Set(activeModels().filter(item=>item.currency===order.currency).map(item=>item.id));
      if(lines.some(line=>!modelIds.has(line.model_id)))throw Error('Existem linhas de outro fornecedor, moeda ou com um modelo inativo. Reveja essas linhas.');
      const grouped=new Map();
      for(const {model_id,colour_id,quantity,unit_price,configuration,instructions,notes} of lines) {
        const canonical=Object.fromEntries(Object.entries(configuration).sort(([a],[b])=>a.localeCompare(b))
          .map(([key,value])=>[key,Array.isArray(value)?[...value].sort():value]));
        const key=JSON.stringify([model_id,colour_id,unit_price,canonical,instructions || '',notes || '']);
        const found=grouped.get(key);
        if(found)found.quantity+=Number(quantity);
        else grouped.set(key,{model_id,colour_id,quantity:Number(quantity),unit_price,configuration:canonical,instructions,notes});
      }
      await rpc('cms_save_purchase_order',{p_id:id,p_version:duplicate?null:saved?.version ?? null,p_order:order,
        p_lines:[...grouped.values()]});
      basket={};done('Rascunho guardado.');activeSection='orders';await orderDetails(id);
    },footer);
  }

  const orderReceipts=id=>Promise.all([
    list(()=>db.from('cms_received_vehicles').select('receipt_id,serial,position,storage_location,received_configuration').eq('order_id',id).order('position').order('serial')),
    list(()=>db.from('cms_received_parts').select('receipt_id,ordered_part_id,quantity,snapshot').eq('order_id',id).order('receipt_id'))
  ]);

  async function orderReceiving(order,lines,parts,container,loading) {
    const [vehicles,receivedParts]=await orderReceipts(order.id);
    if(!container.isConnected)return;
    loading.remove();
    const {vehicleLines,partLines}=receivingLines(order,lines,parts,vehicles,receivedParts);
    const remainingVehicles=vehicleLines.filter(line=>line.pending>0);
    const remainingParts=partLines.filter(part=>part.pending>0);
    const byPosition=new Map(vehicleLines.map(line=>[line.position,line]));
    const byPart=new Map(partLines.map(part=>[part.part_id,part]));
    const optionName=(line,slot)=>line.snapshot.supplier_options?.find(option=>option.slot===slot)?.name;
    const orderedColour=line=>line.snapshot.colour_name || line.snapshot.colour_reference || optionName(line,'exterior') || '';
    const orderedInterior=line=>optionName(line,'interior') || finishLabel(line.configuration.interior);
    const vehicleLabel=line=>[line.snapshot.model,orderedColour(line)].filter(Boolean).join(' · ');
    const partLabel=part=>`${part.reference} · ${part.name}`;
    const saveReceipt=()=>async entry=>{
      const receiptId=await receiptKey(order,entry);
      await rpc('cms_receive_purchase_order',{p_order:order.id,p_version:order.version,p_receipt:receiptId,p_entry:entry});
      done('Entrada registada no inventário.');
      await orderDetails(order.id,true);
    };

    if(remainingVehicles.length || remainingParts.length)
      empty('Registe só o material que chegou. O restante fica pendente. Se houver diferenças, indique o que recebeu e o motivo.',container);
    else empty('Todo o material desta encomenda já deu entrada.',container);
    if(vehicleLines.length || partLines.length) table(container,['Encomendado','Quantidade','Por receber'],[
      ...vehicleLines.map(line=>[vehicleLabel(line),line.quantity,line.pending]),
      ...partLines.map(part=>[partLabel(part.snapshot),part.quantity,part.pending])
    ]);

    if(remainingVehicles.length) {
      const [supplierModels,categories]=await Promise.all([models(order.supplier_id),
        list(()=>db.from('cms_categories').select('id,name').order('name').order('id'))]);
      if(!container.isConnected)return;
      const form=panel('Dar entrada de veículos',container);
      const controls=element('div',null,form);controls.className='proc-form-grid';
      const line=field(controls,'Linha da encomenda',String(remainingVehicles[0].position),'text',
        Object.fromEntries(remainingVehicles.map(item=>[item.position,`${item.position} · ${vehicleLabel(item)} (${item.pending} por receber)`])));
      const location=field(controls,'Localização no armazém');location.maxLength=100;
      const expected=element('p',null,form);
      const serials=field(form,'VIN ou chassis, um por linha','','textarea');serials.required=true;serials.rows=3;serials.maxLength=10100;
      const difference=element('details',null,form);element('summary','Corrigir detalhes do que chegou',difference);
      const edits=element('div',null,difference);edits.className='proc-form-grid';
      const actual=field(edits,'Modelo recebido','','text',choices(supplierModels,item=>`${item.name} · ${item.reference}`,'Como encomendado'));
      const colour=field(edits,'Cor exterior recebida');colour.maxLength=180;
      const interior=field(edits,'Interior recebido');interior.maxLength=180;
      const configuration=field(difference,'Outras diferenças de configuração','','textarea');configuration.maxLength=1000;
      const reason=field(difference,'Motivo da diferença','','textarea');reason.maxLength=1000;
      const category=field(form,'Categoria do produto a criar em rascunho','','text',choices(categories,item=>item.name,'Selecione'));
      const update=()=>{
        const ordered=byPosition.get(Number(line.value));
        const actualModel=supplierModels.find(item=>item.id===(actual.value || ordered.model_id));
        const same=!actual.value || actual.value===ordered.model_id;
        const needsProduct=!(same && ordered.snapshot.product_id) && !actualModel?.product_id;
        category.required=needsProduct;category.parentElement.hidden=!needsProduct;
        colour.placeholder=same?(orderedColour(ordered) || 'Por confirmar'):'';
        interior.placeholder=same?(orderedInterior(ordered) || 'Por confirmar'):'';
        const options=[...Object.entries(labels).flatMap(([key,label])=>ordered.configuration[key]?.length?
          [label+' '+[ordered.configuration[key]].flat().map(finishLabel).join(', ')]:[]),
          ...(ordered.snapshot.supplier_options || []).map(option=>option.group+' '+option.name)];
        expected.textContent='Encomendado · '+[vehicleLabel(ordered),...options].join(' · ');
      };
      line.onchange=()=>{
        for(const input of [actual,colour,interior,configuration,reason,category])input.value='';
        update();
      };
      actual.onchange=update;update();
      const save=saveReceipt();
      submitButton(form,'Dar entrada dos veículos',async()=>{
        const ordered=byPosition.get(Number(line.value));
        const values=serials.value.split(/\r?\n/).map(value=>value.trim().toUpperCase()).filter(Boolean);
        if(!values.length || values.length>Math.min(100,ordered.pending) || new Set(values).size!==values.length || values.some(value=>value.length<3 || value.length>100))
          throw Error('Verifique os VIN ou chassis. São aceites até '+Math.min(100,ordered.pending)+' unidades nesta linha, sem duplicados.');
        await save({kind:'vehicles',position:ordered.position,serials:values,location:trim(location),model_id:actual.value,
          colour:trim(colour),interior:trim(interior),configuration:trim(configuration),reason:trim(reason),category:category.required?category.value:''});
      });
    }

    if(remainingParts.length) {
      const catalogue=await partsFor(order.supplier_id);
      if(!container.isConnected)return;
      const form=panel('Dar entrada de peças',container);
      const controls=element('div',null,form);controls.className='proc-form-grid';
      const line=field(controls,'Peça encomendada',remainingParts[0].part_id,'text',Object.fromEntries(remainingParts.map(part=>[
        part.part_id,`${partLabel(part.snapshot)} (${part.pending} por receber)`
      ])));
      const quantity=numeric(controls,'Quantidade recebida',1,1,'1');quantity.required=true;quantity.max=remainingParts[0].pending;
      const difference=element('details',null,form);element('summary','Corrigir a peça recebida',difference);
      const actual=field(difference,'Peça recebida','','text',choices(catalogue,partLabel,'Como encomendada'));
      const reason=field(difference,'Motivo da troca','','textarea');reason.maxLength=1000;
      line.onchange=()=>{quantity.max=byPart.get(line.value).pending;quantity.value=1;actual.value='';reason.value='';};
      const save=saveReceipt();
      submitButton(form,'Dar entrada das peças',()=>save({kind:'parts',ordered_part_id:line.value,part_id:actual.value,
        quantity:number(quantity),reason:trim(reason)}));
    }

    if(vehicles.length || receivedParts.length) {
      const history=element('details',null,container);element('summary','Material que já deu entrada',history);
      if(vehicles.length)table(history,['VIN / chassis','Modelo recebido','Configuração recebida','Localização','Motivo'],vehicles.map(item=>{
        const actual=item.received_configuration || {};
        const ordered=byPosition.get(item.position);
        return [item.serial,actual.model || ordered?.snapshot.model,
          [actual.colour || (!actual.substituted && ordered && orderedColour(ordered)),
            actual.interior || (!actual.substituted && ordered && orderedInterior(ordered)),actual.configuration].filter(Boolean).join(' · '),
          item.storage_location,actual.reason];
      }));
      if(receivedParts.length)table(history,['Peça encomendada','Peça recebida','Quantidade','Motivo'],receivedParts.map(item=>[
        byPart.get(item.ordered_part_id)?.snapshot.reference,partLabel(item.snapshot),item.quantity,item.snapshot.reason
      ]));
    }
  }

  async function orderDetails(id,focusReceiving=false) {
    layout('Encomenda a fornecedor');
    const header=main.querySelector('.page-header');
    const [order,lines,parts,history,files,shared]=await Promise.all([
      one('cms_purchase_orders',id),itemRows(id),orderParts(id),
      list(()=>db.from('cms_purchase_order_history').select('id,actor,action,old_status,new_status,occurred_at,reason:details->>reason').eq('order_id',id).order('id',{ascending:false})),
      list(()=>db.from('cms_purchase_order_attachments').select().eq('order_id',id).order('added_at').order('id')),
      query(db.from('cms_supplier_order_files').select('published_at').eq('order_id',id).maybeSingle())
    ]);
    if(!header?.isConnected)return;
    ui.onRoute?.('orders',{encomenda:id,rececao:focusReceiving?'1':''});
    const deleted=Boolean(order.deleted_at);
    layout(order.number,[order.supplier_snapshot.name,states[order.status],deleted?'Eliminada':null,order.order_date].filter(Boolean).join(' · '));
    const commands=toolbar();
    const hasItems=[...lines,...parts].some(line=>line.quantity>0);
    if(order.status==='draft' && !deleted){
      button('Editar rascunho',commands,()=>orderEditor(order,lines,false,parts),true);
      if(hasItems)button('Finalizar encomenda',commands,async()=>{
        if(!confirm('Finalizar esta encomenda? O stock só será atualizado quando registares a receção.'))return;
        await rpc('cms_finalize_purchase_order',{p_id:id,p_version:order.version});
        done('Encomenda finalizada. O stock não foi alterado.');await orderDetails(id,true);
      });
    }
    if(!deleted)button('Duplicar encomenda',commands,()=>orderEditor(order,lines,true,parts));
    button('Descarregar encomenda Excel (.xlsx)',commands,()=>exportOrder(id),true);
    if(!deleted && order.status!=='cancelled') {
      const checklist=button('Descarregar folha de conferência (.xlsx)',commands,()=>exportReceiptChecklist(id));
      if(!parts.length && !lines.some(line=>line.quantity>0)) {
        checklist.disabled=true;
        const note=element('p','Adicione material à encomenda para descarregar a folha de conferência.',main);
        note.className='section-note';note.id='order-checklist-help';
        checklist.setAttribute('aria-describedby',note.id);
      }
    }
    orderRemovalAction(order,commands,()=>orders());
    const checklistFlow=order.status==='processing' || (order.status==='draft' && hasItems) ||
      (closedStates.includes(order.status) && history.some(event=>event.action==='finalize'));
    if(!deleted && (checklistFlow || receivingStatuses.includes(order.status))) {
      const receiving=section('Receção e entrada em inventário');
      receiving.tabIndex=-1;receiving.setAttribute('aria-busy','true');
      const loading=element('p','A carregar a receção…',receiving);
      const focus=()=>{receiving.focus();receiving.scrollIntoView({block:'start'});};
      button('Receção e entrada em inventário',commands,focus,true);
      if(focusReceiving)focus();
      try {
        if(checklistFlow)await renderChecklist(ui,{order,lines,parts,container:receiving,loading,orderReceipts,list,
          orderDetails,rpc,colours,rowsFrom,optionModels,labels,finishLabel,lisbonDateTime});
        else await orderReceiving(order,lines,parts,receiving,loading);
      }
      catch(error) {
        receiving.replaceChildren();
        element('h2','Receção e entrada em inventário',receiving);
        element('p',error.message || 'Não foi possível carregar a receção.',receiving).setAttribute('role','alert');
        button('Tentar novamente',receiving,()=>orderDetails(id,true));
      } finally {receiving.removeAttribute('aria-busy');}
      if(!receiving.isConnected)return;
    }
    const shareable=!deleted && !['draft','pending_approval','cancelled'].includes(order.status);
    if(shareable)button(shared?'Atualizar Excel no portal':'Disponibilizar Excel ao fornecedor',commands,async()=>{
      if(!confirm('Disponibilizar este Excel às contas autorizadas do fornecedor?'))return;
      const {blob,filename,version}=await buildOrderFile(id);
      if(version!==order.version)throw Error('Reabra a encomenda antes de publicar o Excel.');
      const path=id+'/'+version+'/'+crypto.randomUUID()+'.xlsx';
      await query(supplierFiles.upload(path,blob,{contentType:fileTypes[3]}));
      let previous;
      try {
        previous=await rpc('cms_publish_supplier_order',{p_order:id,p_version:version,p_path:path,p_filename:filename});
      }catch(error) {
        await supplierFiles.remove([path]).catch(()=>{});
        throw error;
      }
      if(previous)await supplierFiles.remove([previous]).catch(()=>{});
      done('Excel disponível no portal do fornecedor.');await orderDetails(id);
    });
    if(shared && !deleted)button('Retirar Excel do portal',commands,async()=>{
      if(!confirm('Retirar o acesso a este ficheiro de encomenda?'))return;
      const previous=await rpc('cms_publish_supplier_order',{p_order:id,p_version:order.version,p_path:null,p_filename:null});
      if(previous)await supplierFiles.remove([previous]).catch(()=>{});
      done('Excel retirado do portal.');await orderDetails(id);
    });
    const totals=orderTotals(lines,order,parts);
    const analysis=landedCosts(lines,order,parts);
    const summary=section('Resumo');
    element('p',totals.units+' unidades de '+order.target+' previstas · '+totals.models+' modelos',summary);
    if(totals.remaining!==0)element('p',totals.remaining>0?'Faltam '+totals.remaining+' unidades à meta.':
      'Excede a meta em '+Math.abs(totals.remaining)+' unidades.',summary);
    element('p','Subtotal com preço: '+money(totals.subtotal,order.currency)+' · Total: '+money(totals.total,order.currency),summary);
    if(totals.absent || order.shipping==null)element('p','Preços ou transporte por confirmar. Pode exportar a encomenda para pedir cotação.',summary);
    if(order.instructions)element('p',order.instructions,summary);
    if(order.internal_notes)element('p','Notas internas: '+order.internal_notes,summary);
    element('p','Custo sem IVA: '+money(analysis.landed,'EUR')+' · IVA estimado ('+VAT_RATE+'%): '+money(analysis.vat,'EUR')+
      ' · Custo com IVA: '+money(analysis.landedWithVat,'EUR'),summary);
    element('p','Em dívida ao fornecedor: '+money(analysis.outstanding,order.currency),summary);
    if(Number(order.recoverable_vat)>0)element('p','IVA recuperável registado: '+money(order.recoverable_vat,'EUR'),summary);
    if(analysis.container.perVehicle!=null)element('p','Contentor: '+money(analysis.container.total,'EUR')+' ÷ '+totals.units+
      (totals.units===1?' veículo':' veículos')+' = '+money(analysis.container.perVehicle,'EUR')+' por veículo',summary);
    if(Number(order.per_vehicle_cost_eur)>0)element('p','Encargos unitários: '+money(order.per_vehicle_cost_eur,'EUR')+' por veículo',summary);
    if(parts.length)table(section('Peças'),['OEM','Peça','Unidades','Preço unitário'],parts.map(part=>[
      part.snapshot.reference,part.snapshot.name,part.quantity,money(part.unit_price,order.currency)
    ]));
    table(section('Linhas guardadas'),['Modelo','Cor','Quantidade','Configuração','Preço por unidade','Notas internas'],
      lines.map(line=>[line.snapshot.model,[line.snapshot.colour_reference,line.snapshot.colour_name].filter(Boolean).join(' · '),
        line.quantity,configurationDescription(line).join(' · '),money(line.unit_price,order.currency),line.notes]));
    if(!deleted && !['draft','cancelled'].includes(order.status)) {
      const tracking=panel('Pagamentos e expedição');
      const amount=numeric(tracking,'Total pago ('+order.currency+')',order.paid);amount.required=true;
      const container=field(tracking,'Referência do contentor',order.container_reference);
      const expected=field(tracking,'Chegada prevista',order.expected_date,'date');
      if(order.status==='completed')for(const input of [amount,container,expected])input.readOnly=true;
      else submitButton(tracking,'Guardar seguimento',async()=>{
        await rpc('cms_track_purchase_order',{p_id:id,p_version:order.version,p_paid:number(amount),p_container:trim(container),p_expected:expected.value || null});
        done('Seguimento guardado.');await orderDetails(id);
      });
    }
    if(!deleted && transitions[order.status]?.length) {
      const form=panel('Alterar estado');
      const status=field(form,'Novo estado','','text',optionList([], 'Escolha o estado'));
      for(const item of transitions[order.status])element('option',states[item],status).value=item;
      status.required=true;
      const why=field(form,'Motivo (obrigatório para cancelar)','','textarea');why.maxLength=1000;
      submitButton(form,'Confirmar estado',async()=>{
        if(!confirm('Alterar a encomenda para «'+states[status.value]+'»?'))return;
        await rpc('cms_transition_purchase_order',{p_id:id,p_version:order.version,p_status:status.value,p_reason:trim(why)});
        done('Estado atualizado.');await orderDetails(id);
      });
    }
    const filesForm=deleted?section('Documentos da encomenda'):panel('Documentos da encomenda');
    attachments(files.map(item=>({...item,label:attachmentKinds[item.kind]+' · '+item.name})),toolbar(filesForm));
    if(!deleted) {
      const fileKind=field(filesForm,'Tipo de documento','other','text',attachmentKinds);
      const file=fileField(filesForm,'Anexar cotação, comprovativo ou documento');file.required=true;
      submitButton(filesForm,'Guardar anexo',async()=>{
        const original=file.files[0];const path=await upload(original,'orders/'+id);
        await query(db.from('cms_purchase_order_attachments').upsert({order_id:id,name:original.name,path,kind:fileKind.value},{onConflict:'order_id,path',ignoreDuplicates:true}));
        done('Documento guardado.');await orderDetails(id);
      });
    }
    const people=await query(db.from('cms_users').select('user_id,display_name'));
    const users=new Map(people.map(person=>[person.user_id,person.display_name]));
    const historyLabels={receipt:'Entrada em inventário',created:'Encomenda criada',tracking:'Seguimento atualizado',
      deleted:'Encomenda eliminada',restored:'Encomenda restaurada'};
    table(section('Histórico'),['Data e hora','Responsável','Alteração','Motivo'],
      history.map(item=>[new Date(item.occurred_at).toLocaleString('pt-PT',{timeZone:'Europe/Lisbon'}),
        users.get(item.actor) || item.actor,item.action==='status'?states[item.old_status]+' → '+states[item.new_status]:
          (historyLabels[item.action] || 'Rascunho guardado'),item.reason || '—']));
  }

  async function buildOrderFile(id) {
    const [data,Excel,logoResponse]=await Promise.all([rpc('cms_procurement_export',{p_order:id}),
      loadLibrary('procurement-excel.js','ExcelJS'),fetch('/assets/logo.avif')]);
    if(!data)throw Error('Encomenda indisponível.');
    const {order,lines,catalogue,parts}=data;
    if(!logoResponse.ok)throw Error('Não foi possível carregar o logótipo da Luzion.');
    const bitmap=await createImageBitmap(await logoResponse.blob());
    const canvas=element('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
    const logo=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!logo)throw Error('Não foi possível preparar o logótipo para Excel.');
    const workbook=await purchaseWorkbook(Excel,{order,lines,catalogue,parts,logo:new Uint8Array(await logo.arrayBuffer()),loadImage:async path=>{
      const {data,error}=await storage.download(path);
      if(error)throw Error('Não foi possível descarregar uma fotografia ('+path.split('/')[0]+').');
      const image=await createImageBitmap(data);
      const size={width:image.width,height:image.height};image.close();
      return {bytes:new Uint8Array(await data.arrayBuffer()),extension:path.endsWith('.png')?'png':'jpeg',...size};
    }});
    const filename='Luzion_'+order.number.replace(/^LUZ-/,'').replace(/-/g,'_')+'_'+
      normalize(order.supplier_snapshot.name).replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'')+'.xlsx';
    return {blob:new Blob([await workbook.xlsx.writeBuffer()],{type:fileTypes[3]}),filename,version:order.version};
  }
  async function exportOrder(id) {
    const {blob,filename}=await buildOrderFile(id);
    download(blob,filename);
    done('Ficheiro Excel preparado.');
  }

  async function exportReceiptChecklist(id) {
    const [order,lines,parts,[vehicles,receivedParts],Excel,checked]=await Promise.all([
      one('cms_purchase_orders',id),itemRows(id),orderParts(id),orderReceipts(id),loadLibrary('procurement-excel.js','ExcelJS'),
      checklistRows(db,[id])
    ]);
    if(order.deleted_at || order.status==='cancelled')throw Error('Esta encomenda já não está disponível para conferência.');
    if(!checked && order.status==='processing')throw Error('Checklist indisponível.');
    const {vehicleLines,partLines}=receiptProgress(order,lines,parts,vehicles,receivedParts,checked || []);
    const rows=[...vehicleLines.map(line=>{
      const colour=[line.snapshot.colour_reference,line.snapshot.colour_name].filter(Boolean).join(' · ');
      return {reference:[line.position,line.snapshot.reference].filter(Boolean).join(' · '),material:line.snapshot.model,
        configuration:[colour && 'Cor exterior: '+colour,...configurationDescription(line,true)].filter(Boolean).join(' · '),
        quantity:line.quantity,pending:line.pending};
    }),...partLines.map(part=>({reference:'OEM '+part.snapshot.reference,material:part.snapshot.name,
      configuration:'',quantity:part.quantity,pending:part.pending}))];
    if(!rows.length)throw Error('A encomenda ainda não tem material para conferir.');
    const workbook=receiptChecklistWorkbook(Excel,{order,generatedAt:lisbonDateTime.format(new Date()),rows});
    download(new Blob([await workbook.xlsx.writeBuffer()],{type:fileTypes[3]}),'Luzion_Conferencia_'+order.number+'.xlsx');
  }

  async function settings() {
    layout('Definições de compras','Estes dados entram nos novos documentos enviados ao fornecedor.');
    const item=await one('cms_procurement_settings',true);
    const form=panel('Dados em inglês para o fornecedor');
    const name=field(form,'Empresa',item.company_name);name.required=true;name.maxLength=150;
    const details=field(form,'Morada, contactos e dados fiscais',item.company_details,'textarea');details.maxLength=4000;
    const instructions=field(form,'Instruções gerais',item.supplier_instructions,'textarea');instructions.maxLength=4000;
    submitButton(form,'Guardar definições',async()=>{
      await query(db.from('cms_procurement_settings').update({company_name:trim(name),company_details:trim(details),
        supplier_instructions:trim(instructions)}).eq('id',true));done();
    });
  }
  async function orderCostRows(filters={}) {
    const orders=await list(()=>{
      let request=db.from('cms_purchase_orders').select('*,vehicles:cms_purchase_order_items(quantity,unit_price,model_id,snapshot),parts:cms_purchase_order_parts(quantity,unit_price)')
        .is('deleted_at',null).order('order_date',{ascending:false}).order('id');
      if(filters.from)request=request.gte('order_date',filters.from);
      if(filters.to)request=request.lte('order_date',filters.to);
      if(filters.supplier)request=request.eq('supplier_id',filters.supplier);
      return request;
    });
    return orders.map(order=>({order,totals:orderTotals(order.vehicles,order,order.parts),analysis:landedCosts(order.vehicles,order,order.parts)}));
  }
  async function shipmentList() {
    layout('Expedições');
    const rows=await list(()=>db.from('cms_purchase_orders').select('id,number,supplier_snapshot,status,expected_date,container_reference')
      .is('deleted_at',null).in('status',['processing','production','ready_shipping','shipped','customs','received']).order('expected_date').order('id'));
    const body=table(main,['Encomenda','Fornecedor','Estado','Contentor','Chegada prevista','Ações'],
      rows.map(order=>[order.number,order.supplier_snapshot.name,states[order.status],order.container_reference || '—',order.expected_date || '—']));
    Array.from(body?.rows || []).forEach((row,index)=>{
      const order=rows[index],cell=element('td',null,row);
      button('Abrir',cell,()=>orderDetails(order.id));
      if(receivableStates.includes(order.status))button('Dar entrada',cell,()=>orderDetails(order.id,true),true);
    });
  }
  async function costAnalysis() {
    layout('Análise de custos');
    const suppliersList=await suppliers();
    const controls=toolbar();
    const supplier=field(controls,'Fornecedor','','text',choices(suppliersList,supplierLabel,'Todos'));
    const from=field(controls,'De',day().slice(0,4)+'-01-01','date');
    const to=field(controls,'Até',day(),'date');
    const output=element('div',null,main);
    const refresh=async()=>{
      if(!from.value || !to.value || from.value>to.value)throw Error('Indique um período válido.');
      output.textContent='A carregar…';
      try {
        const rows=(await orderCostRows({from:from.value,to:to.value,supplier:supplier.value})).filter(({order})=>order.status!=='cancelled');
        output.replaceChildren();
        const body=table(output,['Encomenda','Estado','Fornecedor','Total fornecedor','Saldo','Custo sem IVA','IVA estimado','Custo com IVA','Custo líquido por veículo','Venda c/ IVA','Lucro estimado','Margem','Ações'],
          rows.map(({order,totals,analysis})=>[order.number,states[order.status],order.supplier_snapshot.name,money(totals.total,order.currency),money(analysis.outstanding,order.currency),
            money(analysis.landed,'EUR'),money(analysis.vat,'EUR'),money(analysis.landedWithVat,'EUR'),money(analysis.perVehicle,'EUR'),
            money(analysis.salesWithVat,'EUR'),money(analysis.profit,'EUR'),
            analysis.margin==null?'—':new Intl.NumberFormat('pt-PT',{style:'percent',maximumFractionDigits:1}).format(analysis.margin)]));
        Array.from(body?.rows || []).forEach((row,index)=>button('Abrir',element('td',null,row),()=>orderDetails(rows[index].order.id)));
      }catch(error){output.textContent='Não foi possível carregar os custos.';throw error;}
    };
    button('Aplicar filtros',controls,refresh);
    await refresh();
  }
  async function importExport() {
    layout('Importar e exportar catálogos');
    const tools=toolbar();
    button('Importar cores de um modelo',tools,()=>importer());
    button('Importar catálogo inicial Luzion SQ4',tools,()=>importer(true));
    const people=await suppliers();
    if(!people.length){empty('Adicione um fornecedor para importar.',main);return;}
    const supplier=field(tools,'Fornecedor',librarySupplier || people[0].id,'text',choices(people,supplierLabel));
    const kinds={models:'Modelos',options:'Opções, cores e acessórios',parts:'Peças'};
    const common={reference:'Referência',name:'Nome',category:'Categoria ou grupo',price:'Preço de compra',image:'Fotografia'};
    const columns={
      models:{...common,manufacturer:'Fabricante',currency:'Moeda',retail_price:'Preço de venda (EUR)',specifications:'Especificações'},
      options:{...common,supplier_name:'Nome do fornecedor',hex:'HEX',slot:'Campo (exterior, interior, wheels, roof, battery)',
        compatibility:'Referências dos modelos',multiple:'Seleção múltipla (sim/não)',
        is_default:'Seleção padrão (sim/não)',minimum_quantity:'Quantidade mínima',lead_days:'Dias adicionais'},
      parts:{...common,retail_price:'Preço de venda (EUR)',compatibility:'Referências dos modelos',lead_days:'Dias de entrega',warranty:'Garantia'}
    };
    async function catalogueWorkbook(template) {
      const Excel=await loadLibrary('procurement-excel.js','ExcelJS');
      const book=new Excel.Workbook();
      const id=supplier.value;
      const [supplierModels,groups,options,optionLinks,parts,links]=template?[[],[],[],[],[],[]]:await Promise.all([
        models(id),rowsFrom('cms_supplier_option_groups','supplier_id',id),rowsFrom('cms_supplier_options','supplier_id',id),
        optionModels(id),partsFor(id),partModels(id)
      ]);
      const modelReferences=new Map(supplierModels.map(model=>[model.id,model.reference]));
      const values={models:supplierModels,options:options.map(option=>({...option,price:option.surcharge,
        category:groups.find(group=>group.id===option.group_id)?.name,slot:groups.find(group=>group.id===option.group_id)?.slot,
        multiple:groups.find(group=>group.id===option.group_id)?.multiple?'sim':'não',
        is_default:option.is_default?'sim':'não',compatibility:option.all_models?'':optionLinks.filter(link=>link.option_id===option.id && link.enabled)
          .map(link=>modelReferences.get(link.model_id)).join('; ')})),
        parts:parts.map(part=>({...part,compatibility:links.filter(link=>link.part_id===part.id).map(link=>modelReferences.get(link.model_id)).join('; ')}))
      };
      for(const [key,label] of Object.entries(kinds)) {
        const sheet=book.addWorksheet(label,{views:[{state:'frozen',ySplit:1}]});
        const fields=Object.entries(columns[key]);
        sheet.columns=fields.map(([,title])=>({header:title,width:Math.max(19,title.length+3)}));
        sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
        sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF082746'}};
        for(const entry of values[key])sheet.addRow(fields.map(([field])=>field==='image'?'':entry[field] ?? ''));
      }
      download(new Blob([await book.xlsx.writeBuffer()],{type:fileTypes[3]}),template?'Luzion_modelo_catalogo.xlsx':'Luzion_catalogo_interno.xlsx');
    }
    button('Descarregar modelo Excel',tools,()=>catalogueWorkbook(true));
    button('Exportar catálogo interno',tools,()=>catalogueWorkbook(false));
    const load=panel('Abrir ficheiro Excel');
    const file=fileField(load,'Ficheiro XLSX');file.accept='.xlsx';file.required=true;
    const editor=element('div',null,main);
    submitButton(load,'Ler folhas',async()=>{
      editor.replaceChildren();
      const unzip=await loadLibrary('procurement-zip.js','fflate');
      const sheets=await inspectCatalogue(await file.files[0].arrayBuffer(),{unzipSync:unzip.unzipSync,DOMParser});
      const form=panel('Mapear colunas',editor);
      const kind=field(form,'Tipo de registo','models','text',kinds);
      const sheet=field(form,'Folha','0','text',Object.fromEntries(sheets.map((item,index)=>[index,item.name])));
      const header=numeric(form,'Linha do cabeçalho',sheets[0].rows[0]?.number || 1,1,'1');header.required=true;
      const mapping=element('div',null,form);mapping.className='proc-form-grid';
      const output=element('div',null,editor);
      let map;
      function populate() {
        output.replaceChildren();mapping.replaceChildren();
        const values=sheets[Number(sheet.value)].rows.find(row=>row.number===Number(header.value))?.values || {};
        const available=Object.entries(values);
        const controls=Object.fromEntries([['','Não importar'],...available.map(([key,value])=>[key,key+' · '+value])]);
        map=Object.fromEntries(Object.entries(columns[kind.value]).map(([key,label])=>[key,
          field(mapping,label,available.find(([,value])=>normalize(value)===normalize(label))?.[0] || '','text',controls)]));
        mapping.onchange=()=>output.replaceChildren();
      }
      kind.onchange=header.onchange=populate;
      sheet.onchange=()=>{header.value=sheets[Number(sheet.value)].rows[0]?.number || 1;populate();};
      supplier.onchange=()=>output.replaceChildren();
      populate();
      submitButton(form,'Validar e pré-visualizar',async()=>{
        for(const key of ['reference','name','category',...(kind.value==='models'?['manufacturer']:[])])
          if(!map[key].value)throw Error('Mapeie a coluna '+columns[kind.value][key]+'.');
        const type=kind.value,id=supplier.value,current=sheets[Number(sheet.value)];
        const cols=Object.fromEntries(Object.entries(map).map(([key,control])=>[key,control.value]));
        const [vehicleModels,parts,groups,options]=await Promise.all([models(id),partsFor(id),
          rowsFrom('cms_supplier_option_groups','supplier_id',id),rowsFrom('cms_supplier_options','supplier_id',id)]);
        const knownModels=new Set(vehicleModels.map(model=>String(model.reference).trim().toLowerCase()));
        const duplicateKey=item=>[type==='options'?String(item.category).trim():'',String(item.reference).trim().toLowerCase()].join('\u0000');
        const existing=type==='models'?vehicleModels:type==='parts'?parts:options.map(option=>({...option,
          category:groups.find(group=>group.id===option.group_id)?.name}));
        const refs=new Set(existing.map(duplicateKey));
        const parsed=[];
        for(const row of current.rows.filter(row=>row.number>Number(header.value))) {
          const item=Object.fromEntries(Object.entries(cols).filter(([key,col])=>key!=='image' && col && row.values[col]!=null)
            .map(([key,col])=>[key,String(row.values[col]).trim()]).filter(([,value])=>value));
          if(!Object.keys(item).length)continue;
          item.row_number=row.number;
          const errors=[];
          if(!item.reference || !item.name || !item.category || (type==='models' && !item.manufacturer))errors.push('Faltam campos obrigatórios');
          if(refs.has(duplicateKey(item)))errors.push('Referência duplicada');
          refs.add(duplicateKey(item));
          for(const key of ['price','retail_price','minimum_quantity','lead_days'])if(item[key]!=null) {
            const raw=item[key].replace(',','.');
            if(!/^\d+(?:\.\d+)?$/.test(raw))errors.push('Número inválido: '+columns[type][key]);
            else {
              item[key]=Number(raw);
              const invalid=key==='minimum_quantity'?(!Number.isInteger(item[key]) || item[key]<1 || item[key]>100000):
                key==='lead_days'?(!Number.isInteger(item[key]) || item[key]>3650):item[key]>9999999999;
              if(invalid)errors.push('Fora do intervalo: '+columns[type][key]);
            }
          }
          if(item.hex && !/^#[0-9a-f]{6}$/i.test(item.hex))errors.push('Cor HEX inválida');
          if(item.slot && !['exterior','interior','wheels','roof','battery'].includes(item.slot))errors.push('Campo da configuração inválido');
          if(item.currency) {
            item.currency=item.currency.toUpperCase();
            if(!/^[A-Z]{3}$/.test(item.currency))errors.push('Moeda inválida');
          }
          if(item.compatibility){
            item.compatibility=item.compatibility.split(/[,;，；\n]/).map(value=>value.trim()).filter(Boolean);
            for(const reference of item.compatibility)if(!knownModels.has(reference.toLowerCase()))errors.push('Modelo desconhecido: '+reference);
          }
          for(const key of ['multiple','is_default'])if(item[key]) {
            const value=normalize(item[key]);
            if(!['0','1','sim','nao','yes','no','true','false','是','否'].includes(value))errors.push('Valor sim/não inválido');
            item[key]=['1','sim','yes','true','是'].includes(value);
          }
          const column=[...cols.image].reduce((number,char)=>number*26+char.charCodeAt(0)-64,0);
          parsed.push({item,errors,picture:column?current.pictures.get(row.number)?.find(value=>value.column===column):null});
        }
        output.replaceChildren();
        const invalid=parsed.filter(record=>record.errors.length);
        element('p',parsed.length+' linhas · '+invalid.length+' com erros',output);
        table(output,['Linha','Referência','Nome','Categoria','Modelos','Validação'],parsed.map(({item,errors})=>[
          item.row_number,item.reference || '—',item.name || '—',item.category || '—',(item.compatibility || []).join(' · '),errors.join(' · ') || 'Válida'
        ]));
        if(!parsed.length || invalid.length || parsed.length>1000)return;
        const confirmImport=button('Confirmar importação',output,async()=>{
          if(!confirm('Importar '+parsed.length+' registos para '+people.find(item=>item.id===id).name+'?'))return;
          const entries=[];
          for(const {item,picture} of parsed)entries.push({...item,image:picture?
            await upload(imageFile(picture),'catalogue/'+id,'image'):null});
          const count=await rpc('cms_import_supplier_records',{p_supplier:id,p_kind:type,p_rows:entries});
          done(count+' registos importados.');editor.replaceChildren();
        },true);
        form.addEventListener('input',()=>{confirmImport.disabled=true;},{once:true});
      });
    });
  }
  actions.set('overview',overview);actions.set('suppliers',supplierList);actions.set('models',()=>catalogue(false));
  actions.set('colours',()=>catalogue(true));actions.set('orders',orders);actions.set('new',()=>orderEditor());
  actions.set('options',configurationLibrary);actions.set('parts',spareParts);actions.set('cost',costAnalysis);
  actions.set('shipments',shipmentList);actions.set('imports',importExport);actions.set('settings',settings);
  return {
    overview:()=>navigate('overview'),suppliers:()=>navigate('suppliers'),orders:(route={})=>navigate('orders',()=>orders(false,null,route)),
    pendingOrders:items=>navigate('orders',()=>orders(false,items || null,{fluxo:'processo'})),
    openView:key=>actions.has(key)?navigate(key):navigate('overview'),
    options:()=>navigate('options'),parts:()=>navigate('parts'),
    newOrder:()=>navigate('new'),newSupplier:()=>navigate('suppliers',()=>supplierEditor()),
    openSupplier:async id=>navigate('suppliers',async()=>supplierEditor(await one('cms_partners',id))),
    openOrder:(id,focusReceiving=false)=>navigate('orders',()=>orderDetails(id,focusReceiving))
  };
}

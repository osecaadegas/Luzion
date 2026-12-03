import { inspectCatalogue,mappedColours,suggestedMapping,purchaseWorkbook,orderTotals,optionLabels } from './admin.procurement-xlsx.mjs';

const bucket='luzion-procurement';
const imageTypes=['image/jpeg','image/png'];
const fileTypes=[...imageTypes,'application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
const states={draft:'Rascunho',pending_approval:'A aguardar aprovação',ready:'Pronta a enviar',sent:'Enviada ao fornecedor',
  quotation:'A aguardar cotação',confirmed:'Confirmada pelo fornecedor',deposit:'Sinal pago',production:'Em produção',
  ready_shipping:'Pronta para expedição',shipped:'Em trânsito',received:'Recebida',completed:'Concluída',cancelled:'Cancelada'};
const transitions={draft:['pending_approval','cancelled'],pending_approval:['draft','ready','cancelled'],ready:['draft','sent','cancelled'],
  sent:['quotation','confirmed','cancelled'],quotation:['draft','confirmed','cancelled'],confirmed:['deposit','production','cancelled'],
  deposit:['production','cancelled'],production:['ready_shipping','cancelled'],ready_shipping:['shipped','cancelled'],shipped:['received'],received:['completed']};
const labels={interior:'Interior',wheels:'Jantes',roof:'Teto',hood:'Capô',mirrors:'Espelhos',equipment:'Equipamento opcional'};
const nameStatuses={unconfirmed:'Por confirmar',suggested:'Nome sugerido',confirmed:'Nome confirmado'};
const normalize=value=>String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const localeDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'});
const day=()=>localeDate.format(new Date());
const money=(value,currency)=>value==null?'Por confirmar':new Intl.NumberFormat('pt-PT',{style:'currency',currency}).format(value);
const trim=input=>input.value.trim();
const number=input=>input.value===''?null:Number(input.value);
const choices=(items,label,empty)=>Object.fromEntries([...(empty!=null?[['',empty]]:[]),...items.map(item=>[item.id,label(item)])]);
const optionList=(options,empty)=>({'':empty,...Object.fromEntries(options.map(value=>[value,value]))});
const currencyInput=input=>{input.required=true;input.maxLength=3;input.pattern='[A-Za-z]{3}';return input;};
const presets=[
  ['overview','Visão geral'],['suppliers','Fornecedores'],['models','Modelos'],['colours','Catálogo de cores'],
  ['orders','Encomendas'],['new','Criar encomenda'],['history','Histórico'],['settings','Definições']
];

const libraries=new Map();
function loadLibrary(name,global) {
  if(window[global])return Promise.resolve(window[global]);
  if(!libraries.has(name)) libraries.set(name,new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='/admin/'+name;
    script.onload=()=>window[global]?resolve(window[global]):reject(Error('Biblioteca Excel indisponível.'));
    script.onerror=()=>reject(Error('Não foi possível carregar a biblioteca Excel.'));
    document.head.append(script);
  }).catch(error=>{libraries.delete(name);throw error;}));
  return libraries.get(name);
}

export function createProcurement(ui) {
  const {db,query,main,heading,field,element,button,panel,submitButton,toolbar,makeTable,row,done,requireClean}=ui;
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
  const actions=new Map();
  let activeSection='overview';

  async function navigate(id,action) {
    if(!requireClean())return;
    done('');
    activeSection=id;
    await (action || actions.get(id))();
  }
  function layout(title,description) {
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
  function sign(path) {return query(storage.createSignedUrl(path,300));}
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
    for(const file of items) button(file.name,parent,async()=>{
      const {data,error}=await storage.download(file.path);
      if(error)throw error;
      download(data,file.name);
    });
  }
  function download(blob,name) {
    const url=URL.createObjectURL(blob);
    const link=element('a',null,document.body);link.href=url;link.download=name;
    link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  function numeric(parent,label,value,min=0,step='.01') {
    const input=field(parent,label,value,'number');input.min=min;input.step=step;return input;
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
        const data=await rpc('cms_procurement_report',{p_from:from.value,p_to:to.value,p_supplier:supplier.value || null});
        metrics.replaceChildren();const tiles=element('div',null,metrics);tiles.className='metrics';
        for(const [label,value] of [['Encomendas',data.total],['Rascunhos',data.drafts],['Pendentes',data.pending],
          ['Unidades encomendadas',data.ordered],['Em produção',data.production],['Em trânsito',data.transit]]) {
          element('strong',value,element('article',label,tiles));
        }
        table(section('Valor das encomendas confirmadas',metrics),['Moeda','Total com custos completos','Custos por confirmar'],
          data.cost.map(item=>[item.currency,money(item.known_total,item.currency),item.incomplete]));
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
      country:field(form,'País',current.country),contact:field(form,'Pessoa de contacto',current.contact),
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
    attachments(current.attachments || [],toolbar(form));
    const id=item?.id || crypto.randomUUID();
    submitButton(form,'Guardar fornecedor',async()=>{
      const files=[...(current.attachments || [])];
      for(const file of input.files)files.push({name:file.name,path:await upload(file,'suppliers/'+id)});
      const private_data={...current,...Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,trim(value)])),
        currency:trim(fields.currency).toUpperCase(),active:active.checked,attachments:files};
      await query(db.from('cms_partners').upsert({id,kind:'supplier',name:trim(name),private_data}));
      done('Fornecedor guardado.');await supplierList();
    });
  }

  async function modelEditor(item) {
    layout(item?'Editar modelo':'Adicionar modelo');
    const people=await suppliers();
    if(!people.length){button('Adicionar fornecedor',main,()=>navigate('suppliers',()=>supplierEditor()));return;}
    const form=panel('Dados e opções do modelo');
    const supplier=field(form,'Fornecedor',item?.supplier_id || people[0].id,'text',choices(people,supplierLabel));
    supplier.disabled=Boolean(item);
    const manufacturer=field(form,'Fabricante',item?.manufacturer);manufacturer.required=true;manufacturer.maxLength=150;
    const name=field(form,'Nome do modelo',item?.name);name.required=true;name.maxLength=150;
    const reference=field(form,'Referência do modelo',item?.reference);reference.required=true;reference.maxLength=100;
    const category=field(form,'Categoria',item?.category);category.required=true;category.maxLength=100;
    const price=numeric(form,'Preço de compra',item?.price);
    const currency=currencyInput(field(form,'Moeda (código ISO)',item?.currency || people[0].private_data.currency || 'EUR'));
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
    const id=item?.id || crypto.randomUUID();
    submitButton(form,'Guardar modelo',async()=>{
      const image=files.files[0]?await upload(files.files[0],'models/'+id,'image'):item?.image || null;
      for(const file of gallery.files)images.add(await upload(file,'models/'+id,'image'));
      const options={...(item?.options || {}),...Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,
        [...new Set(trim(input).split(/\r?\n/).map(value=>value.trim()).filter(Boolean))]]))};
      await query(db.from('cms_supplier_models').upsert({id,supplier_id:supplier.value,manufacturer:trim(manufacturer),name:trim(name),
        reference:trim(reference),category:trim(category),price:number(price),currency:trim(currency).toUpperCase(),
        minimum_quantity:number(minimum),lead_days:number(days),specifications:trim(specs),notes:trim(notes),image,images:[...images],active:active.checked,options}));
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
  async function catalogue(showColours) {
    layout(showColours?'Catálogo de cores':'Modelos de fornecedores','Pesquise fotografias, preços e configurações por fornecedor.');
    const [people,records,variants]=await Promise.all([suppliers(),models(),colours()]);
    const peopleById=new Map(people.map(item=>[item.id,item]));
    const variantsByModel=Map.groupBy(variants,item=>item.model_id);
    const controls=toolbar();
    button('+ Adicionar modelo',controls,()=>modelEditor(),true);
    button('+ Adicionar cor',controls,()=>colourEditor());
    button('Importar catálogo Excel',controls,()=>importer());
    button('Importar catálogo inicial SX-SQ4',controls,()=>importer(true));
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
      basket={supplier:model.supplier_id,currency:model.currency,lines:[...(basket.lines || []),newLine(model,colour)]};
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
        button('Editar',parent,()=>colour?colourEditor(colour):modelEditor(model));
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
          photo(colour?.image || model.image,model.name+(colour?' · '+colour.reference:''),card);
          const content=element('div',null,card);content.className='stock-card-body';
          element('h2',model.name,content);
          element('p',[model.manufacturer,person.name,model.category].join(' · '),content);
          if(colour)element('p','Cor '+colour.reference+' · '+(colour.name || 'Sem nome')+' · '+nameStatuses[colour.name_status],content);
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
  function colourPicker(model,variants,add) {
    layout('Escolher cor',model.name);
    const grid=element('div',null,main);grid.className='stock-grid';
    for(const colour of variants) {
      const card=element('article',null,grid);card.className='stock-card stock-card-body';
      photo(colour.image || model.image,model.name,card);
      element('h2',colour.reference+' · '+(colour.name || 'Sem nome'),card);
      button('Adicionar à encomenda',card,add(model,colour),true);
    }
  }

  async function importer(initial=false) {
    layout(initial?'Importar catálogo inicial SX-SQ4':'Importar catálogo Excel',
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
    return {model_id:model.id,colour_id:colour?.id || null,quantity:1,unit_price:model.price,configuration:{equipment:[]},instructions:'',notes:''};
  }
  const itemRows=id=>list(()=>db.from('cms_purchase_order_items').select().eq('order_id',id).order('position'));
  async function orders(historyOnly=false) {
    layout(historyOnly?'Histórico de encomendas':'Encomendas a fornecedores');
    const people=await suppliers();
    const controls=toolbar();
    button('Criar encomenda',controls,()=>navigate('new'),true);
    const supplier=field(controls,'Fornecedor','','text',choices(people,supplierLabel,'Todos'));
    const state=field(controls,'Estado','','text',{'':'Todos os estados',...states});
    const term=field(controls,'Número da encomenda','','search');
    const results=element('div',null,main);
    let page=0,request=0;
    async function refresh() {
      const current=++request;
      results.textContent='A carregar…';
      let operation=db.from('cms_purchase_orders').select('*,cms_purchase_order_items(quantity)',{count:'exact'})
        .order('created_at',{ascending:false}).order('id').range(page*30,page*30+29);
      if(supplier.value)operation=operation.eq('supplier_id',supplier.value);
      if(state.value)operation=operation.eq('status',state.value);
      else if(historyOnly)operation=operation.neq('status','draft');
      if(term.value.trim())operation=operation.ilike('number','%'+term.value.trim().replace(/[%_]/g,'')+'%');
      const {data,error,count}=await operation;
      if(current!==request || !results.isConnected)return;
      if(error){results.textContent='Não foi possível carregar as encomendas.';throw error;}
      results.replaceChildren();
      const body=table(results,['Encomenda','Fornecedor','Data','Estado','Unidades','Ações'],data.map(item=>[
        item.number,item.supplier_snapshot.name,item.order_date,states[item.status],
        item.cms_purchase_order_items.reduce((sum,line)=>sum+line.quantity,0)+' / '+item.target
      ]),'Não existem encomendas nestes filtros.');
      Array.from(body?.rows || []).forEach((line,index)=>{
        const cell=element('td',null,line);
        button('Abrir',cell,()=>orderDetails(data[index].id));
      });
      const pages=toolbar(results);
      if(page>0)button('« Anterior',pages,()=>{page--;return refresh();});
      if(count>(page+1)*30)button('Seguinte »',pages,()=>{page++;return refresh();});
    }
    button('Aplicar filtros',controls,()=>{page=0;return refresh();});
    await refresh();
  }

  async function orderEditor(saved=null,savedLines=[],duplicate=false) {
    layout(saved&&!duplicate?'Editar '+saved.number:'Criar encomenda','Selecione o fornecedor e configure cada linha. Pode guardar o rascunho com preços por confirmar.');
    const [people,records,variants]=await Promise.all([suppliers(),models(),colours()]);
    const available=people.filter(item=>item.private_data.active!==false || item.id===saved?.supplier_id);
    if(!available.length){button('Adicionar fornecedor',main,()=>navigate('suppliers',()=>supplierEditor()),true);return;}
    const source=saved?{supplier:saved.supplier_id,currency:saved.currency,lines:savedLines}:basket;
    const id=saved&&!duplicate?saved.id:crypto.randomUUID();
    const form=panel('Dados da encomenda');
    const details=element('div',null,form);details.className='proc-form-grid';
    const supplier=field(details,'Fornecedor',source.supplier || available[0].id,'text',choices(available,supplierLabel));
    const supplierCurrency=()=>available.find(item=>item.id===supplier.value)?.private_data.currency || '';
    const currency=currencyInput(field(details,'Moeda (código ISO)',source.currency || supplierCurrency()));
    const target=numeric(details,'Meta de unidades',saved?.target ?? 0,0,'1');target.required=true;target.max=100000;
    const due=field(details,'Entrega prevista',duplicate?'':saved?.expected_date,'date');
    const discount=numeric(details,'Desconto',saved?.discount ?? 0);
    const shipping=numeric(details,'Transporte estimado',saved?.shipping);
    const expenses=numeric(details,'Despesas adicionais',saved?.expenses ?? 0);
    const instructions=field(form,'Instruções para o fornecedor',saved?.instructions,'textarea');instructions.maxLength=6000;
    const work=element('div',null,form);work.className='proc-order-layout';
    const workspace=element('section',null,work);
    const lineControls=toolbar(workspace);
    element('h2','Configurações e quantidades',workspace);
    const lineGrid=element('div',null,workspace);
    const summary=section('Resumo da encomenda',work);summary.classList.add('proc-summary');summary.setAttribute('aria-live','polite');
    const summaryData=element('dl',null,summary);
    const lines=(source.lines || []).map(line=>({...line,configuration:{equipment:[],...line.configuration}}));
    const activeModels=()=>records.filter(model=>model.supplier_id===supplier.value && model.active && model.currency===trim(currency).toUpperCase());
    const activeColours=id=>variants.filter(colour=>colour.model_id===id && colour.active);
    const getOrder=()=>({supplier_id:supplier.value,currency:trim(currency).toUpperCase(),target:number(target),
      expected_date:due.value || null,discount:number(discount),shipping:number(shipping),expenses:number(expenses),instructions:trim(instructions)});
    function updateSummary() {
      const formValues=getOrder();
      const totals=orderTotals(lines,formValues);
      const denom=/^[A-Z]{3}$/.test(formValues.currency)?formValues.currency:'EUR';
      summaryData.replaceChildren();
      for(const [label,value] of [['Meta',target.value || '0'],['Selecionadas',totals.units],['Em falta',Math.max(0,totals.remaining)],
        ['Modelos',totals.models],['Linhas com unidades',totals.configurations],['Subtotal com preço',money(totals.subtotal,denom)],
        ['Desconto',money(formValues.discount || 0,denom)],['Transporte',money(formValues.shipping,denom)],['Despesas',money(formValues.expenses || 0,denom)],
        ['Total',money(totals.total,denom)]]) {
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
    function selectedModel() {
      return activeModels()[0] || null;
    }
    function listen(input,callback) {
      input.oninput=()=>{
        callback();updateSummary();
      };
    }
    const add=button('+ Adicionar linha',lineControls,()=>{
      const model=selectedModel();
      if(!model)throw Error('Adicione um modelo ativo com esta moeda ao catálogo do fornecedor.');
      lines.push(newLine(model,activeColours(model.id)[0]));
      form.oninput?.();renderLines();
    },true);
    function renderLines() {
      lineGrid.replaceChildren();
      if(!lines.length)empty('Adicione uma linha ou comece pelo catálogo de cores.',lineGrid);
      const eligible=activeModels();
      add.disabled=!eligible.length;
      for(const [index,line] of lines.entries()) {
        const card=section('Linha '+(index+1),lineGrid);card.classList.add('proc-line');
        const model=eligible.find(item=>item.id===line.model_id);
        const variants=activeColours(line.model_id);
        const colour=variants.find(item=>item.id===line.colour_id);
        const body=element('div',null,card);body.className='proc-line-body';
        photo(colour?.image || model?.image || line.snapshot?.image,model?.name || line.snapshot?.model || 'Veículo',body);
        const fields=element('div',null,body);fields.className='proc-form-grid';
        const modelField=field(fields,'Modelo',line.model_id,'text',choices(eligible,item=>item.name,'Selecione um modelo'));
        modelField.required=true;
        if(!model)empty('O modelo anterior está indisponível nesta moeda ou fornecedor. Selecione outro modelo.',fields);
        modelField.onchange=()=>{
          const item=eligible.find(value=>value.id===modelField.value);
          if(!item)return;
          lines[index]={...newLine(item,activeColours(item.id)[0]),quantity:line.quantity};renderLines();
        };
        if(model && variants.length) {
          const control=field(fields,'Cor exterior',line.colour_id,'text',choices(variants,item=>item.reference+' · '+(item.name || 'Sem nome'),'Selecione uma cor'));
          control.required=true;control.onchange=()=>{line.colour_id=control.value || null;renderLines();};
        }
        if(colour?.name)element('p','Nome do catálogo: '+colour.name+' · '+nameStatuses[colour.name_status],fields);
        const custom=field(fields,'Nome personalizado da cor',line.configuration.custom_colour);custom.maxLength=150;
        listen(custom,()=>{line.configuration.custom_colour=trim(custom);});
        const quantity=numeric(fields,'Quantidade',line.quantity,0,'1');quantity.required=true;quantity.max=100000;
        const price=numeric(fields,'Preço por unidade',line.unit_price);
        const lineTotal=element('p',null,fields);
        function priceLabel() {
          const denomination=/^[A-Z]{3}$/.test(trim(currency).toUpperCase())?trim(currency).toUpperCase():'EUR';
          lineTotal.textContent='Total da linha: '+money(line.unit_price==null?null:line.unit_price*line.quantity,denomination);
        }
        listen(quantity,()=>{line.quantity=number(quantity) ?? 0;priceLabel();});
        listen(price,()=>{line.unit_price=number(price);priceLabel();});priceLabel();
        for(const [key,label] of Object.entries(labels)) {
          const values=model?.options[key] || [];
          if(!values.length)continue;
          if(key==='equipment') {
            const group=element('fieldset',null,fields);element('legend',label,group);
            for(const choice of values) {
              const control=field(group,choice,line.configuration.equipment?.includes(choice),'checkbox');
              listen(control,()=>{const set=new Set(line.configuration.equipment || []);
                if(control.checked)set.add(choice);else set.delete(choice);line.configuration.equipment=[...set];});
            }
          } else {
            const control=field(fields,label,line.configuration[key],'text',optionList(values,'Por definir'));
            control.onchange=()=>{line.configuration[key]=control.value;renderLines();};
            if(control.value==='Custom') {
              const customOption=field(fields,label+' personalizado (a confirmar)',line.configuration[key+'_custom']);
              customOption.maxLength=150;
              listen(customOption,()=>{line.configuration[key+'_custom']=trim(customOption);});
            }
          }
        }
        const notes=field(fields,'Instruções para o fornecedor',line.instructions,'textarea');notes.maxLength=3000;
        const internal=field(fields,'Notas internas',line.notes,'textarea');internal.maxLength=3000;
        listen(notes,()=>{line.instructions=trim(notes);});listen(internal,()=>{line.notes=trim(internal);});
        if(model?.options.examples?.length) {
          const previews=element('details',null,card);
          element('summary','Ver exemplos de configuração do fornecedor',previews);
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
    supplier.onchange=()=>{currency.value=supplierCurrency();renderLines();};
    currency.onchange=renderLines;
    for(const input of [target,discount,shipping,expenses])input.oninput=updateSummary;
    renderLines();
    submitButton(form,'Guardar rascunho',async()=>{
      const order=getOrder();
      const modelIds=new Set(activeModels().map(item=>item.id));
      if(lines.some(line=>!modelIds.has(line.model_id)))throw Error('Existem linhas de outro fornecedor, moeda ou com um modelo inativo. Reveja essas linhas.');
      await rpc('cms_save_purchase_order',{p_id:id,p_version:duplicate?null:saved?.version ?? null,p_order:order,
        p_lines:lines.map(({model_id,colour_id,quantity,unit_price,configuration,instructions,notes})=>({
          model_id,colour_id,quantity,unit_price,configuration,instructions,notes
        }))});
      basket={};done('Rascunho guardado.');activeSection='orders';await orderDetails(id);
    });
  }

  async function orderDetails(id) {
    layout('Encomenda a fornecedor');
    const [order,lines,history,files,shared]=await Promise.all([
      one('cms_purchase_orders',id),itemRows(id),
      list(()=>db.from('cms_purchase_order_history').select('id,actor,action,old_status,new_status,occurred_at,reason:details->>reason').eq('order_id',id).order('id',{ascending:false})),
      list(()=>db.from('cms_purchase_order_attachments').select().eq('order_id',id).order('added_at').order('id')),
      query(db.from('cms_supplier_order_files').select('published_at').eq('order_id',id).maybeSingle())
    ]);
    layout(order.number,[order.supplier_snapshot.name,states[order.status],order.order_date].join(' · '));
    const commands=toolbar();
    if(order.status==='draft')button('Editar rascunho',commands,()=>orderEditor(order,lines),true);
    button('Duplicar encomenda',commands,()=>orderEditor(order,lines,true));
    button('Descarregar encomenda Excel (.xlsx)',commands,()=>exportOrder(id),true);
    const shareable=!['draft','pending_approval','cancelled'].includes(order.status);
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
    if(shared)button('Retirar Excel do portal',commands,async()=>{
      if(!confirm('Retirar o acesso a este ficheiro de encomenda?'))return;
      const previous=await rpc('cms_publish_supplier_order',{p_order:id,p_version:order.version,p_path:null,p_filename:null});
      if(previous)await supplierFiles.remove([previous]).catch(()=>{});
      done('Excel retirado do portal.');await orderDetails(id);
    });
    const totals=orderTotals(lines,order);
    const summary=section('Resumo');
    element('p',totals.units+' unidades de '+order.target+' previstas · '+totals.models+' modelos',summary);
    if(totals.remaining!==0)element('p',totals.remaining>0?'Faltam '+totals.remaining+' unidades à meta.':
      'Excede a meta em '+Math.abs(totals.remaining)+' unidades.',summary);
    element('p','Subtotal com preço: '+money(totals.subtotal,order.currency)+' · Total: '+money(totals.total,order.currency),summary);
    if(totals.absent || order.shipping==null)element('p','Preços ou transporte por confirmar. Pode exportar a encomenda para pedir cotação.',summary);
    if(order.instructions)element('p',order.instructions,summary);
    table(section('Linhas guardadas'),['Modelo','Cor','Quantidade','Configuração','Preço por unidade','Notas internas'],
      lines.map(line=>[line.snapshot.model,[line.snapshot.colour_reference,line.snapshot.colour_name].filter(Boolean).join(' · '),
        line.quantity,Object.entries(labels).flatMap(([key,label])=>line.configuration[key]?.length?
          [label+': '+[line.configuration[key]].flat().map(finishLabel).join(', ')]:[]).join(' · '),money(line.unit_price,order.currency),line.notes]));
    if(transitions[order.status]?.length) {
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
    const filesForm=panel('Documentos da encomenda');
    attachments(files,toolbar(filesForm));
    const file=fileField(filesForm,'Anexar cotação, comprovativo ou documento');file.required=true;
    submitButton(filesForm,'Guardar anexo',async()=>{
      const original=file.files[0];const path=await upload(original,'orders/'+id);
      await query(db.from('cms_purchase_order_attachments').upsert({order_id:id,name:original.name,path},{onConflict:'order_id,path',ignoreDuplicates:true}));
      done('Documento guardado.');await orderDetails(id);
    });
    const people=await query(db.from('cms_users').select('user_id,display_name'));
    const users=new Map(people.map(person=>[person.user_id,person.display_name]));
    table(section('Histórico'),['Data e hora','Responsável','Alteração','Motivo'],
      history.map(item=>[new Date(item.occurred_at).toLocaleString('pt-PT',{timeZone:'Europe/Lisbon'}),
        users.get(item.actor) || item.actor,item.action==='status'?states[item.old_status]+' → '+states[item.new_status]:
          item.action==='created'?'Encomenda criada':'Rascunho guardado',item.reason || '—']));
  }

  async function buildOrderFile(id) {
    const [data,Excel,logoResponse]=await Promise.all([rpc('cms_procurement_export',{p_order:id}),
      loadLibrary('procurement-excel.js','ExcelJS'),fetch('/assets/logo.avif')]);
    if(!data)throw Error('Encomenda indisponível.');
    const {order,lines,catalogue}=data;
    if(!logoResponse.ok)throw Error('Não foi possível carregar o logótipo da Luzion.');
    const bitmap=await createImageBitmap(await logoResponse.blob());
    const canvas=element('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
    const logo=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!logo)throw Error('Não foi possível preparar o logótipo para Excel.');
    const workbook=await purchaseWorkbook(Excel,{order,lines,catalogue,logo:new Uint8Array(await logo.arrayBuffer()),loadImage:async path=>{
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
  actions.set('overview',overview);actions.set('suppliers',supplierList);actions.set('models',()=>catalogue(false));
  actions.set('colours',()=>catalogue(true));actions.set('orders',orders);actions.set('new',()=>orderEditor());
  actions.set('history',()=>orders(true));actions.set('settings',settings);
  return {overview:()=>navigate('overview'),suppliers:()=>navigate('suppliers')};
}

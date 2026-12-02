const main = document.querySelector('#main');
const nav = document.querySelector('#navigation');
const logout = document.querySelector('#logout');
const feedback = document.querySelector('#feedback');
const response = await fetch('/admin/config.json');
const { url, key } = await response.json();
const db = window.supabase.createClient(url,key,{auth:{flowType:'pkce'}});
const loginUrl = location.origin + '/admin/login/';
let member, dirty = false, recovering = false;
const stage = {new:'Novo contacto',contacted:'Contactado',qualified:'Qualificado',proposal:'Proposta enviada',finance:'Financiamento',negotiation:'Negociação',won:'Venda concluída',lost:'Perdido'};
const status = {draft:'Rascunho',published:'Publicado',archived:'Arquivado'};
const priceModes = {request:'Sob consulta',fixed:'Preço fixo',from:'Desde',promotion:'Promoção',unavailable:'Indisponível'};
const roles = {super:'Super administrador',admin:'Administrador',commercial:'Colaborador comercial',editor:'Editor de conteúdo'};
const canManage = () => ['super','admin'].includes(member?.role);

function element(tag,text,parent) {
  const node=document.createElement(tag);
  if (text != null) node.textContent=text;
  parent?.append(node);
  return node;
}
function button(text,parent,action,primary=false) {
  const node=element('button',text,parent);
  node.type='button';
  if(primary) node.className='primary';
  node.onclick=async () => {
    node.disabled=true;
    try { await action(); }
    catch(error) { feedback.textContent=error.message || 'Não foi possível concluir a operação.'; }
    finally { node.disabled=false; }
  };
  return node;
}
function field(parent,label,value='',type='text',options) {
  const wrapper=element('label',label,parent);
  const input=element(options?'select':type==='textarea'?'textarea':'input',null,wrapper);
  if(options) for(const [key,name] of Object.entries(options)) {
    const option=element('option',name,input);
    option.value=key;
  }
  else if(type!=='textarea') input.type=type;
  if(type==='checkbox') input.checked=Boolean(value);
  else input.value=value ?? '';
  return input;
}
function panel(title,parent=main) {
  const form=element('form',null,parent);
  form.onsubmit=event=>event.preventDefault();
  form.oninput=()=>{dirty=true;};
  element('h2',title,form);
  return form;
}
function requireClean() { return !dirty || confirm('Descartar as alterações por guardar?'); }
window.addEventListener('beforeunload',event=>{if(dirty) event.preventDefault();});
async function query(operation) {
  const {data,error}=await operation;
  if(error) throw new Error(error.message);
  return data;
}
const list = (table,sort='id') => query(db.from(table).select().order(sort).limit(500));
const save = (table,data,conflict) => query(db.from(table).upsert(data,conflict?{onConflict:conflict}:{}).select().single());
const heading = title => { main.replaceChildren(); element('h1',title,main); };
const text = input => input.value.trim();
const number = input => input.value === '' ? null : Number(input.value);
const slugify = input => input.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100);
function validatedSlug(value) {
  if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) || value.length>100) throw new Error('Introduza um endereço válido com letras minúsculas, números e hífenes.');
  return value;
}
function submitButton(form,label,action) {
  const control=button(label,form,async()=>{if(form.reportValidity()) await action();},true);
  control.type='submit';
  form.onsubmit=event=>{event.preventDefault(); if(event.submitter!==control) control.click();};
  return control;
}
function done(message='Alterações guardadas.') { dirty=false; feedback.textContent=message; }
function makeTable(headers,body) {
  const scroll=element('div',null,body);
  scroll.className='table-scroll';
  const table=element('table',null,scroll);
  const header=element('tr',null,element('thead',null,table));
  for (const label of headers) element('th',label,header).scope='col';
  return element('tbody',null,table);
}
function row(parent,values) {
  const tr=element('tr',null,parent);
  for (const value of values) element('td',value,tr);
  return tr;
}

function login() {
  heading(recovering?'Nova palavra-passe':'Entrar na Luzion');
  const form=panel(recovering?'Recuperação da conta':'Acesso de colaboradores');
  if(recovering) {
    const password=field(form,'Nova palavra-passe','','password');
    password.minLength=12;
    password.required=true;
    submitButton(form,'Guardar palavra-passe',async()=>{
      await query(db.auth.updateUser({password:password.value}));
      recovering=false;
      done();
      await initialize();
    });
    return;
  }
  const email=field(form,'Email','','email');
  email.required=true;
  const password=field(form,'Palavra-passe','','password');
  password.required=true;
  submitButton(form,'Entrar',async()=>{
    await query(db.auth.signInWithPassword({email:text(email),password:password.value}));
    done();
    await initialize();
  });
  const actions=element('div',null,form);
  actions.className='actions';
  button('Entrar com Google',actions,()=>query(db.auth.signInWithOAuth({provider:'google',options:{redirectTo:loginUrl}})));
  button('Recuperar palavra-passe',actions,async()=>{
    if(!email.reportValidity()) return;
    await query(db.auth.resetPasswordForEmail(text(email),{redirectTo:loginUrl}));
    done('Se a conta aceitar recuperação, receberá um email.');
  });
}

async function dashboard() {
  heading('Dashboard');
  const products=await list('cms_products');
  const categories=await list('cms_categories');
  const requestCount=await db.from('cms_enquiries').select('id',{count:'exact',head:true}).eq('status','new');
  const metrics=element('div',null,main); metrics.className='metrics';
  const totals=[['Produtos',products.length],['Publicados',products.filter(item=>item.status==='published').length],
    ['Rascunhos',products.filter(item=>item.status==='draft').length],['Categorias',categories.length],
    ['Sem fotografia',products.filter(item=>!item.data.images?.length).length],
    ['Sem especificações',products.filter(item=>!Object.keys(item.data.specs || {}).length).length]];
  if(!requestCount.error && member.role!=='editor') totals.push(['Novos contactos',requestCount.count]);
  for(const [label,value] of totals) {const item=element('article',label,metrics); element('strong',value,item);}
}

async function productsPage() {
  heading('Produtos');
  const [products,categories,definitions]=await Promise.all([list('cms_products','name'),list('cms_categories','name'),list('cms_specifications','label')]);
  const edit=(product,duplicate=false)=>productEditor(product,categories,definitions,duplicate);
  if(canManage()) button('Novo produto',main,()=>edit(null),true);
  const search=field(main,'Pesquisar por nome ou modelo','','search');
  const filter=field(main,'Estado','','text',{'':'Todos',...status});
  const sorting=field(main,'Ordenar por','name','text',{name:'Nome',price:'Preço',updated_at:'Última alteração'});
  const table=makeTable(['Produto','Modelo','Categoria','Preço','Estado','Alterado','Ações'],main);
  const pager=element('div',null,main); pager.className='actions';
  let page=0;
  function paint() {
    table.replaceChildren();
    pager.replaceChildren();
    const term=text(search).toLocaleLowerCase('pt-PT');
    const filtered=products.filter(p=>[p.name,p.model,p.sku].join(' ').toLocaleLowerCase('pt-PT').includes(term) && (!filter.value || filter.value===p.status));
    filtered.sort((a,b)=> sorting.value==='price' ? (a.price??Infinity)-(b.price??Infinity) :
      sorting.value==='updated_at' ? b.updated_at.localeCompare(a.updated_at) : a.name.localeCompare(b.name,'pt'));
    for(const product of filtered.slice(page*20,page*20+20)) {
      const current=row(table,[product.name,product.model,categories.find(c=>c.id===product.category_id)?.name,
        ['fixed','from','promotion'].includes(product.price_mode)? new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(product.price_mode==='promotion'?product.promotional_price:product.price):priceModes[product.price_mode],
        status[product.status],new Date(product.updated_at).toLocaleDateString('pt-PT')]);
      const actions=element('td',null,current);
      if(canManage()) {
        button('Editar',actions,()=>edit(product));
        button('Duplicar',actions,()=>edit(product,true));
      }
      if(member.role==='editor' && product.status==='draft') button('Editar rascunho',actions,()=>editorDraft(product));
      if(product.status==='published') {const link=element('a',' Ver página',actions); link.href='/produtos/'+product.slug+'/';}
    }
    element('span',filtered.length+' produtos',pager);
    if(page>0) button('Anterior',pager,()=>{page--;paint();});
    if((page+1)*20<filtered.length) button('Seguinte',pager,()=>{page++;paint();});
  }
  for(const input of [search,filter,sorting]) input.oninput=()=>{page=0;paint();};
  paint();
}

async function editorDraft(product) {
  heading('Editar rascunho');
  const form=panel(product.name);
  const summary=field(form,'Descrição breve',product.data.shortDescription,'textarea');
  const description=field(form,'Descrição completa',product.data.description,'textarea');
  const images=await imageEditor(group(form,'Fotografias'),product.data.images || []);
  submitButton(form,'Guardar rascunho',async()=>{
    await query(db.rpc('cms_save_editor_draft',{product_key:product.id,expected_update:product.updated_at,
      short_description:text(summary),full_description:text(description),gallery:images()}));
    done();await productsPage();
  });
}

function group(form,title) {
  const fs=element('fieldset',null,form);
  element('legend',title,fs);
  return fs;
}
function specEditor(parent,definitions,values) {
  parent.replaceChildren();
  const inputs=[];
  for(const def of definitions) {
    const value=values[def.key];
    const label=def.label+(def.unit?' ('+def.unit+')':'');
    const options=def.value_type==='choice'?{'':'',...Object.fromEntries(def.choices.map(value=>[value,value]))}:
      def.value_type==='boolean'?{'':'',true:'Sim',false:'Não'}:undefined;
    const type=['integer','decimal'].includes(def.value_type)?'number':'text';
    const input=field(parent,label,Array.isArray(value)?value.join(def.value_type==='range'?' – ':', '):value,type,options);
    if(type==='number') input.step=def.value_type==='integer'?'1':'any';
    inputs.push([def,input]);
  }
  return () => Object.fromEntries(inputs.flatMap(([def,input])=>{
    const value=text(input);
    if(!value) return [];
    if(['integer','decimal'].includes(def.value_type)) return [[def.key,Number(value)]];
    if(def.value_type==='boolean') return [[def.key,value==='true']];
    if(def.value_type==='multiple') return [[def.key,value.split(',').map(part=>part.trim()).filter(Boolean)]];
    if(def.value_type==='range') {
      const range=value.split(/\s+[–-]\s+/).map(item=>Number(item.replace(',','.')));
      if(range.length!==2 || range.some(item=>!Number.isFinite(item)) || range[0]>range[1]) throw new Error('Introduza o intervalo de '+def.label+' no formato 10 – 20.');
      return [[def.key,range]];
    }
    return [[def.key,value]];
  }));
}
function variantEditor(parent,initial) {
  const editors=[];
  const grid=element('div',null,parent);
  function add(value={}) {
    const section=group(grid,'Configuração');
    const name=field(section,'Nome',value.name);
    name.required=true;
    const values=element('div',null,section);
    const facts=[];
    function addFact(key='',value='') {
      const area=element('div',null,values);
      const identifier=field(area,'Identificador do campo técnico',key);
      identifier.pattern='[a-zA-Z][a-zA-Z0-9_]*';
      const detail=field(area,'Valor',value);
      const fact={area,identifier,detail};
      facts.push(fact);
      button('Retirar valor',area,()=>{facts.splice(facts.indexOf(fact),1);area.remove();dirty=true;});
    }
    for(const [key,value] of Object.entries(value.specs || {})) addFact(key,value);
    button('Adicionar valor técnico',section,()=>{addFact();dirty=true;});
    const editor={name,facts};
    editors.push(editor);
    button('Retirar configuração',section,()=>{editors.splice(editors.indexOf(editor),1);section.remove();dirty=true;});
  }
  for(const item of initial) add(item);
  button('Adicionar configuração',parent,()=>{add();dirty=true;});
  return ()=>editors.map(({name,facts})=>({name:text(name),specs:Object.fromEntries(facts
    .filter(({identifier,detail})=>text(identifier)&&text(detail))
    .map(({identifier,detail})=>[text(identifier),text(detail)]))}));
}

async function productEditor(source,categories,definitions,duplicate) {
  heading(source&&!duplicate?'Editar '+source.name:'Novo produto');
  const initial=source || {};
  const data=structuredClone(initial.data || {});
  const form=panel('Ficha de produto');
  const general=group(form,'Informação geral');
  const name=field(general,'Nome',duplicate?'':initial.name);name.required=true;
  const slug=field(general,'Endereço',duplicate?'':initial.slug);slug.readOnly=Boolean(source&&!duplicate);
  name.onchange=()=>{if(!slug.value) slug.value=slugify(name.value);};
  const category=field(general,'Categoria',initial.category_id || categories[0]?.id,'text',Object.fromEntries(categories.map(c=>[c.id,c.name+(c.parent_id?' · '+(categories.find(p=>p.id===c.parent_id)?.name || ''):'')])));
  const model=field(general,'Modelo',initial.model);
  const sku=field(general,'Referência interna',duplicate?'':initial.sku);
  const brand=field(general,'Marca',data.brand);
  const manufacturer=field(general,'Fabricante',data.manufacturer);
  const summary=field(general,'Descrição breve',data.shortDescription,'textarea');
  const description=field(general,'Descrição completa',data.description,'textarea');
  const pricing=group(form,'Preços e disponibilidade');
  const mode=field(pricing,'Apresentação do preço',initial.price_mode || 'request','text',priceModes);
  const price=field(pricing,'Preço (€)',initial.price,'number'); price.step='.01';price.min='0';
  const promotion=field(pricing,'Preço promocional (€)',initial.promotional_price,'number');promotion.step='.01';promotion.min='0';
  const vat=field(pricing,'IVA',String(initial.vat_included ?? ''),'text',{'':'Por confirmar',true:'Incluído',false:'Não incluído'});
  const stock=field(pricing,'Quantidade em stock',initial.stock_quantity,'number');stock.min='0';
  const availability=field(pricing,'Disponibilidade',initial.availability);
  const media=group(form,'Fotografias e vídeo');
  const images=await imageEditor(media,data.images || []);
  const video=field(media,'Vídeo incorporado do YouTube',data.videoUrl,'url');
  const tech=group(form,'Especificações técnicas');
  const specFields=element('div',null,tech);
  let collectSpecs, activeDefinitions;
  function updateSpecs(values) {
    let c=categories.find(item=>item.id===category.value);
    const leaf=c;
    while(c?.parent_id) c=categories.find(item=>item.id===c.parent_id);
    activeDefinitions=definitions.filter(def=>def.category_id===(leaf?.template_id || c?.template_id || c?.id));
    collectSpecs=specEditor(specFields,activeDefinitions,values);
  }
  updateSpecs(data.specs || {});
  category.onchange=()=>updateSpecs(collectSpecs());
  const variants=variantEditor(group(form,'Variantes e configurações'),data.variants || []);
  const colours=field(general,'Cores disponíveis (separadas por vírgula)',(data.colours || []).join(', '));
  const extras=group(form,'Garantia, financiamento e documentação');
  const warranty=field(extras,'Garantia',data.warranty,'textarea');
  const finance=field(extras,'Financiamento',data.financing,'textarea');
  const doc=field(extras,'Documentação (uma ligação por linha)',(data.documentation || []).map(item=>item.url).join('\n'),'textarea');
  const seo=group(form,'SEO e publicação');
  const seoTitle=field(seo,'Título SEO',data.seoTitle);
  const seoDescription=field(seo,'Descrição SEO',data.seoDescription,'textarea');
  const publication=field(seo,'Estado',duplicate?'draft':initial.status || 'draft','text',status);
  const featured=field(seo,'Produto em destaque',initial.featured,'checkbox');
  const order=field(seo,'Ordem',initial.display_order || 0,'number');
  function collect() {
    const currentSlug=validatedSlug(text(slug) || slugify(text(name)));
    const specs=collectSpecs();
    if(publication.value==='published' && (!text(summary) || activeDefinitions.some(def=>def.required && !Object.hasOwn(specs,def.key)))) throw new Error('Preencha a descrição breve e as especificações obrigatórias.');
    return {id:source&&!duplicate?source.id:currentSlug,slug:currentSlug,name:text(name),category_id:category.value,model:text(model)||null,
      sku:text(sku)||null,status:publication.value,price_mode:mode.value,price:number(price),promotional_price:number(promotion),
      vat_included:vat.value===''?null:vat.value==='true',stock_quantity:number(stock),availability:text(availability)||null,
      featured:featured.checked,display_order:number(order)||0,data:{...data,brand:text(brand),manufacturer:text(manufacturer),
        shortDescription:text(summary),description:text(description),specs,variants:variants(),colours:text(colours).split(',').map(colour=>colour.trim()).filter(Boolean),images:images(),videoUrl:text(video),warranty:text(warranty),
        financing:text(finance),documentation:text(doc).split('\n').map(line=>line.trim()).filter(Boolean).map(url=>data.documentation?.find(item=>item.url===url)||{url,label:'Consultar documento'}),
        seoTitle:text(seoTitle),seoDescription:text(seoDescription)}};
  }
  button('Pré-visualizar ficha',form,async()=>{
    const draft=collect();
    const preview=element('section',null,form);preview.className='panel';
    element('h2',draft.name,preview);
    element('p',draft.data.shortDescription,preview);
    element('p',priceModes[draft.price_mode]+(draft.price==null?'':' · '+draft.price+' €'),preview);
    for(const def of activeDefinitions) if(Object.hasOwn(draft.data.specs,def.key)) element('p',def.label+' · '+draft.data.specs[def.key],preview);
    button('Fechar pré-visualização',preview,()=>preview.remove());
  });
  submitButton(form,'Guardar produto',async()=>{
    const product=collect();
    if(product.status==='published' && !confirm('Publicar esta ficha no catálogo?')) return;
    if(source&&!duplicate) await query(db.from('cms_products').update(product).eq('id',source.id).eq('updated_at',source.updated_at).select().single());
    else await query(db.from('cms_products').insert(product).select().single());
    done();await productsPage();
  });
}

async function derivative(bitmap,max) {
  const scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));
  canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.84));
  if(blob?.type!=='image/webp' || blob.size>3000000) throw new Error('Não foi possível otimizar esta fotografia.');
  return blob;
}
async function uploadImage(file) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>12000000) throw new Error('Selecione uma fotografia JPEG, PNG ou WebP até 12 MB.');
  const bitmap=await createImageBitmap(file);
  let display,thumb;
  try {
    if(bitmap.width*bitmap.height>40000000) throw new Error('A fotografia excede 40 megapíxeis.');
    [display,thumb]=await Promise.all([derivative(bitmap,1600),derivative(bitmap,360)]);
  } finally {bitmap.close();}
  const id=crypto.randomUUID();
  const original=id+'/original.'+{'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type];
  const storagePath=id+'/display.webp';
  const thumbnailPath=id+'/thumb.webp';
  await query(db.storage.from('luzion-originals').upload(original,file,{contentType:file.type}));
  await query(db.storage.from('luzion-derivatives').upload(storagePath,display,{contentType:'image/webp'}));
  await query(db.storage.from('luzion-derivatives').upload(thumbnailPath,thumb,{contentType:'image/webp'}));
  const alt=file.name.replace(/\.[^.]+$/,'').replace(/[-_]/g,' ').slice(0,250);
  await query(db.from('cms_media').insert({id,original_path:original,display_path:storagePath,thumbnail_path:thumbnailPath,alt}));
  return {storagePath,thumbnailPath,alt,kind:'studio',preview:URL.createObjectURL(display)};
}
async function imageEditor(parent,initial) {
  const images=structuredClone(initial);
  const area=element('div',null,parent);
  area.className='drop';
  const input=field(area,'Adicionar fotografias (ou arraste os ficheiros)','','file');
  input.multiple=true;
  input.accept='image/jpeg,image/png,image/webp';
  const grid=element('div',null,parent);
  const kinds={studio:'Estúdio',front:'Frente',rear:'Traseira',side:'Lateral',angle:'Três quartos',interior:'Interior',detail:'Pormenor',lifestyle:'Em utilização'};
  async function paint() {
    grid.replaceChildren();
    for(const [index,image] of images.entries()) {
      const figure=element('figure',null,grid);
      const img=element('img',null,figure);
      img.alt=image.alt;
      if(image.preview || image.src) img.src=image.preview || image.src;
      else if(image.storagePath) {
        const {data}=await db.storage.from('luzion-derivatives').createSignedUrl(image.thumbnailPath || image.storagePath,300);
        if(data) img.src=data.signedUrl;
      }
      const alt=field(figure,'Texto alternativo',image.alt);
      alt.required=true; alt.maxLength=250;
      alt.oninput=()=>{image.alt=text(alt);};
      const kind=field(figure,'Vista',image.kind || 'studio','text',kinds);
      kind.onchange=()=>{image.kind=kind.value;};
      const scale=field(figure,'Escala de apresentação (%)',image.scale || 100,'number');
      scale.min='60';scale.max='100';
      scale.onchange=()=>{image.scale=number(scale);};
      if(index) button('Definir como principal',figure,async()=>{images.unshift(images.splice(index,1)[0]);dirty=true;await paint();});
      else element('p','Imagem principal',figure);
      if(index) button('Mover para cima',figure,async()=>{[images[index-1],images[index]]=[image,images[index-1]];dirty=true;await paint();});
      button('Retirar da ficha',figure,async()=>{if(image.preview) URL.revokeObjectURL(image.preview);images.splice(index,1);dirty=true;await paint();});
    }
  }
  async function add(files) {
    input.disabled=true;
    try {
      for(const file of files) {images.push(await uploadImage(file)); dirty=true;}
    } catch(error) {feedback.textContent=error.message;}
    finally {input.disabled=false;input.value='';await paint();}
  }
  input.onchange=()=>add([...input.files]);
  area.ondragover=event=>event.preventDefault();
  area.ondrop=event=>{event.preventDefault();if(!input.disabled) void add([...event.dataTransfer.files]);};
  await paint();
  return ()=>images.map(({preview,...image})=>image);
}
async function categoriesPage() {
  heading('Categorias');
  const categories=await list('cms_categories','display_order');
  const names=Object.fromEntries(categories.map(item=>[item.id,item.name]));
  const table=makeTable(['Categoria','Categoria superior','Estado','Ordem','Ações'],main);
  button('Nova categoria',main,()=>edit(null),true);
  for(const item of categories) {
    const tr=row(table,[item.name,names[item.parent_id],status[item.status],item.display_order]);
    button('Editar',element('td',null,tr),()=>edit(item));
  }
  async function edit(item) {
    heading(item?'Editar '+item.name:'Nova categoria');
    const form=panel('Dados da categoria');
    const name=field(form,'Nome',item?.name);name.required=true;
    const slug=field(form,'Endereço',item?.slug);slug.readOnly=Boolean(item);
    const parent=field(form,'Categoria superior',item?.parent_id || '','text',{'':'Nenhuma',...names});
    parent.disabled=Boolean(item);
    const description=field(form,'Descrição',item?.data.description,'textarea');
    const template=field(form,'Modelo de especificações',item?.template_id || '','text',{'':'Utilizar modelo da categoria principal',...names});
    const image=field(form,'Caminho da fotografia',item?.data.image);
    const alt=field(form,'Texto alternativo da fotografia',item?.data.imageAlt);
    const categoryImage=await imageEditor(group(form,'Fotografia de categoria'),item?.data.imageStoragePath ? [{storagePath:item.data.imageStoragePath,alt:item.data.imageAlt}] : []);

    const seoTitle=field(form,'Título SEO',item?.data.seoTitle);
    const seoDescription=field(form,'Descrição SEO',item?.data.seoDescription);
    const publication=field(form,'Estado',item?.status || 'draft','text',status);
    const navigation=field(form,'Mostrar na navegação',item?.navigation ?? true,'checkbox');
    const homepage=field(form,'Mostrar na página inicial',item?.homepage,'checkbox');
    const order=field(form,'Ordem',item?.display_order || 0,'number');
    submitButton(form,'Guardar categoria',async()=>{
      const address=validatedSlug(text(slug)||slugify(text(name)));
      if(publication.value==='published'&&!confirm('Publicar esta categoria no site?')) return;
      if(item?.status==='published'&&publication.value!=='published'&&!confirm('Ocultar esta categoria, as subcategorias e os produtos associados?')) return;
      await save('cms_categories',{id:item?.id || (parent.value?parent.value+'-':'')+address,slug:address,name:text(name),parent_id:parent.value || null,
        template_id:template.value || null,status:publication.value,navigation:navigation.checked,homepage:homepage.checked,display_order:number(order)||0,
        data:{...item?.data,description:text(description),image:text(image),imageStoragePath:categoryImage()[0]?.storagePath || null,imageAlt:categoryImage()[0]?.alt || text(alt),seoTitle:text(seoTitle),seoDescription:text(seoDescription)}});
      done();await categoriesPage();
    });
  }
}
async function specificationsPage() {
  heading('Especificações');
  const [categories,definitions]=await Promise.all([list('cms_categories','name'),list('cms_specifications','label')]);
  const names=Object.fromEntries(categories.map(item=>[item.id,item.name]));
  const table=makeTable(['Campo','Modelo de categoria','Tipo','Unidade','Ações'],main);
  button('Nova especificação',main,()=>edit(null),true);
  for(const item of definitions) {
    const tr=row(table,[item.label,names[item.category_id],item.value_type,item.unit]);
    button('Editar',element('td',null,tr),()=>edit(item));
  }
  function edit(item) {
    heading('Editar especificação');
    const form=panel('Campo técnico');
    const category=field(form,'Modelo de categoria',item?.category_id || categories[0]?.id,'text',names);category.disabled=Boolean(item);
    const label=field(form,'Designação',item?.label);label.required=true;
    const id=field(form,'Identificador',item?.key);id.readOnly=Boolean(item);
    const group=field(form,'Grupo',item?.group_name || 'Características');
    const type=field(form,'Tipo de valor',item?.value_type || 'text','text',
      {text:'Texto',integer:'Número inteiro',decimal:'Número decimal',boolean:'Sim/Não',choice:'Lista de opções',range:'Intervalo',multiple:'Vários valores'});
    type.disabled=Boolean(item);
    const unit=field(form,'Unidade',item?.unit);
    const choices=field(form,'Opções separadas por vírgula',item?.choices.join(', '));
    const order=field(form,'Ordem',item?.display_order || 0,'number');
    const required=field(form,'Obrigatória para publicação',item?.required,'checkbox');
    const filterable=field(form,'Disponível como filtro',item?.filterable,'checkbox');
    const comparable=field(form,'Disponível para comparação',item?.comparable ?? true,'checkbox');
    const card=field(form,'Mostrar no cartão',item?.card,'checkbox');
    submitButton(form,'Guardar especificação',async()=>{
      const key=text(id)||slugify(text(label)).replaceAll('-','_');
      if(!/^[a-zA-Z][a-zA-Z0-9_]{0,79}$/.test(key)) throw new Error('Identificador de campo inválido.');
      await save('cms_specifications',{category_id:category.value,key,label:text(label),group_name:text(group),value_type:type.value,unit:text(unit),
        choices:text(choices).split(',').map(part=>part.trim()).filter(Boolean),display_order:number(order)||0,required:required.checked,
        filterable:filterable.checked,comparable:comparable.checked,card:card.checked},'category_id,key');
      done();await specificationsPage();
    });
  }
}
async function pagesPage() {
  heading('Páginas');
  const pages=await query(db.from('cms_pages').select('id,title,published').order('title'));
  const drafts=await list('cms_page_drafts');
  for(const page of pages) button(page.title,main,()=>edit(page));
  function edit(page) {
    heading(page.title);
    const data=drafts.find(item=>item.id===page.id)?.data || page.published || {};
    const form=panel('Conteúdo da página');
    const title=field(form,'Título do bloco',data.heading);
    const body=field(form,'Texto do bloco',data.body,'textarea');
    const seoTitle=field(form,'Título SEO',data.seoTitle);
    const seoDescription=field(form,'Descrição SEO',data.seoDescription);
    const heroHeading=page.id==='home'?field(form,'Título do hero',data.heroHeading):null;
    const heroImage=page.id==='home'?field(form,'Caminho da imagem do hero',data.heroImage):null;
    const visible=field(form,'Mostrar bloco na página',data.visible ?? true,'checkbox');
    const collect=()=>({heading:text(title),body:text(body),seoTitle:text(seoTitle),seoDescription:text(seoDescription),visible:visible.checked,...(heroHeading?{heroHeading:text(heroHeading),heroImage:text(heroImage)}:{})});
    button('Guardar rascunho',form,async()=>{await save('cms_page_drafts',{id:page.id,data:collect()});done();});
    if(canManage()) submitButton(form,'Publicar página',async()=>{
      if(!confirm('Publicar este conteúdo?')) return;
      await query(db.from('cms_pages').update({published:collect()}).eq('id',page.id).select('id').single());
      done();
    });
  }
}
function csvCell(value) {
  const safe=String(value??'').replace(/^[\s\u0000-\u001f]*[=+@-]/u, match=>"'"+match);
  return '"'+safe.replaceAll('"','""')+'"';
}
async function enquiriesPage() {
  heading('Contactos comerciais');
  const enquiries=await list('cms_enquiries','created_at');
  const users=canManage()?await list('cms_users'): [];
  const search=field(main,'Pesquisar contactos','','search');
  const filter=field(main,'Estado','','text',{'':'Todos',...stage});
  const table=makeTable(['Nome','Email','Telefone','Estado','Data','Ações'],main);
  const filtered=()=>enquiries.filter(item=>(!filter.value||filter.value===item.status)&&[item.name,item.email,item.company].join(' ').toLowerCase().includes(text(search).toLowerCase())).reverse();
  function paint() {
    table.replaceChildren();
    for(const item of filtered()) {
      const tr=row(table,[item.name,item.email,item.phone,stage[item.status],new Date(item.created_at).toLocaleDateString('pt-PT')]);
      button('Abrir',element('td',null,tr),()=>edit(item));
    }
  }
  function edit(item) {
    heading(item.name);
    const form=panel('Pedido comercial');
    element('p',item.message,form);
    for(const [key,value] of Object.entries(item.details || {})) if(value) element('p',key+': '+value,form);
    const state=field(form,'Estado',item.status,'text',stage);
    const notes=field(form,'Notas internas',item.notes,'textarea');
    const follow=field(form,'Próximo contacto',item.follow_up,'date');
    const assigned=canManage()?field(form,'Colaborador (ID)',item.assigned_to || '','text',{'':'Sem atribuição',...Object.fromEntries(users.map(user=>[user.user_id,user.user_id]))}):null;
    submitButton(form,'Guardar contacto',async()=>{
      const updates={status:state.value,notes:text(notes),follow_up:follow.value || null};
      if(assigned) await query(db.from('cms_enquiries').update({...updates,assigned_to:assigned.value || null}).eq('id',item.id).select().single());
      else await query(db.rpc('cms_update_assigned_enquiry',{enquiry_id:item.id,new_status:updates.status,new_notes:updates.notes,new_follow_up:updates.follow_up}));
      done();await enquiriesPage();
    });
  }
  if(canManage()) button('Exportar resultados CSV',main,()=>{
    const columns=['name','email','phone','company','message','status','created_at'];
    const content=[columns.join(','),...filtered().map(item=>columns.map(key=>csvCell(item[key])).join(','))].join('\r\n');
    const blob=URL.createObjectURL(new Blob(['\ufeff',content],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=blob;link.download='contactos-luzion.csv';link.click();setTimeout(()=>URL.revokeObjectURL(blob),1000);
  });
  search.oninput=paint;filter.onchange=paint;paint();
}
async function mediaPage() {
  heading('Multimédia');
  const form=panel('Biblioteca de fotografias');
  await imageEditor(form,[]);
  const media=await list('cms_media','created_at');
  const table=makeTable(['Fotografia','Original','Data'],main);
  for(const item of media.reverse()) {
    const tr=row(table,[item.alt,null,new Date(item.created_at).toLocaleDateString('pt-PT')]);
    button('Descarregar',tr.cells[1],async()=>{
      const result=await query(db.storage.from('luzion-originals').createSignedUrl(item.original_path,60,{download:true}));
      location.assign(result.signedUrl);
    });
  }
}
async function partnersPage(kind) {
  heading(kind==='supplier'?'Fornecedores':'Financiamento');
  const items=await query(db.from('cms_partners').select().eq('kind',kind).order('name'));
  button('Novo registo',main,()=>edit(null),true);
  for(const item of items) button(item.name,main,()=>edit(item));
  function edit(item) {
    heading(item?.name || 'Novo parceiro');
    const form=panel('Dados comerciais privados');
    const name=field(form,'Nome',item?.name);name.required=true;
    const fields=Object.fromEntries(Object.entries({contact:'Pessoa de contacto',email:'Email',phone:'Telefone',website:'Website',lastContact:'Último contacto',notes:'Notas internas'}).map(([key,label])=>[key,field(form,label,item?.private_data[key],key==='notes'?'textarea':key==='lastContact'?'date':'text')]));
    submitButton(form,'Guardar',async()=>{
      await save('cms_partners',{id:item?.id || crypto.randomUUID(),kind,name:text(name),private_data:Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,text(input)]))});
      done();await partnersPage(kind);
    });
  }
}
async function usersPage() {
  heading('Utilizadores');
  const users=await list('cms_users','user_id');
  const form=panel('Aprovar conta existente na Supabase');
  const id=field(form,'Identificador da conta (UUID)');id.required=true;
  const role=field(form,'Papel','editor','text',roles);
  const active=field(form,'Acesso ativo',true,'checkbox');
  submitButton(form,'Guardar permissões',async()=>{
    if(!confirm('Alterar permissões desta conta?')) return;
    await save('cms_users',{user_id:text(id),role:role.value,enabled:active.checked});
    done();await usersPage();
  });
  const table=makeTable(['Conta','Papel','Ativa','Ações'],main);
  for(const user of users) {
    const tr=row(table,[user.user_id,roles[user.role],user.enabled?'Sim':'Não']);
    button('Editar',element('td',null,tr),()=>{id.value=user.user_id;role.value=user.role;active.checked=user.enabled;});
  }
}
async function settingsPage() {
  heading('Definições');
  const setting=await query(db.from('cms_settings').select().eq('id','business').single());
  const form=panel('Identidade e contactos');
  const labels={name:'Empresa',brand:'Marca',strapline:'Assinatura da marca',streetAddress:'Morada',postalArea:'Código postal e localidade',hours:'Horário',phone:'Telefone',phoneHref:'Telefone para ligações',email:'Email',mapCoordinates:'Coordenadas'};
  const inputs=Object.fromEntries(Object.entries(labels).map(([key,label])=>[key,field(form,label,setting.data[key])]));
  const menus=group(form,'Menu principal');
  const menu=(setting.data.mainRoutes || []).map(([path,label])=>[field(menus,'Endereço',path),field(menus,'Etiqueta',label)]);
  button('Adicionar ligação',menus,()=>{menu.push([field(menus,'Endereço','/'),field(menus,'Etiqueta')]);dirty=true;});
  submitButton(form,'Guardar definições',async()=>{
    await save('cms_settings',{id:'business',data:{...setting.data,...Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,text(input)])),
      mainRoutes:menu.map(([path,label])=>[text(path),text(label)]).filter(([path,label])=>/^\/(?!\/)[a-z0-9/\-]*$/.test(path)&&label)}});
    done();
  });
}
async function auditPage() {
  heading('Histórico de alterações');
  const events=await query(db.from('cms_audit').select().order('id',{ascending:false}).limit(100));
  const table=makeTable(['Data','Conta','Área','Operação','Alterações'],main);
  for(const event of events) {
    const tr=row(table,[new Date(event.created_at).toLocaleString('pt-PT'),event.actor || 'Sistema',event.entity,event.operation]);
    const details=element('details',null,element('td',null,tr));element('summary','Ver valores',details);
    element('pre',JSON.stringify({anterior:event.previous,atual:event.current},null,2),details);
  }
}
async function initialize() {
  nav.hidden=true; nav.replaceChildren(); logout.hidden=true;
  if(recovering) return login();
  const {data:{user}}=await db.auth.getUser();
  if(!user) {member=null;history.replaceState(null,'','/admin/login/');return login();}
  logout.hidden=false;
  member=await query(db.from('cms_users').select().eq('user_id',user.id).eq('enabled',true).maybeSingle());
  if(!member) {heading('Acesso por aprovar');element('p','A sua conta precisa de aprovação da Luzion antes de poder abrir a administração.',main);return;}
  history.replaceState(null,'','/admin/');
  const sections=[['Dashboard',dashboard],['Produtos',productsPage]];
  if(canManage()) sections.push(['Categorias',categoriesPage],['Especificações',specificationsPage]);
  if(member.role!=='commercial') sections.push(['Multimédia',mediaPage],['Páginas',pagesPage]);
  if(member.role!=='editor') sections.push(['Contactos comerciais',enquiriesPage]);
  if(canManage()) sections.push(['Financiamento',()=>partnersPage('finance')],['Fornecedores',()=>partnersPage('supplier')]);
  if(member.role==='super') sections.push(['Utilizadores',usersPage],['Histórico de alterações',auditPage],['Definições',settingsPage]);
  nav.hidden=false;
  for(const [label,action] of sections) {
    const control=button(label,nav,async()=>{
      if(!requireClean()) return;
      dirty=false; feedback.textContent='';
      await action();
      for(const item of nav.children) item.removeAttribute('aria-current');
      control.setAttribute('aria-current','page');
    });
  }
  nav.firstChild.setAttribute('aria-current','page');
  await dashboard();
}
logout.onclick=async()=>{if(requireClean()){await db.auth.signOut();dirty=false;await initialize();}};
db.auth.onAuthStateChange(event=>{
  if(event==='PASSWORD_RECOVERY') {recovering=true;setTimeout(login,0);}
});
try {await initialize();} catch(error) {heading('Administração indisponível');feedback.textContent=error.message;}

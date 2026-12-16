import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp,readFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,resolve,sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import Excel from 'exceljs';

const root=fileURLToPath(new URL('../',import.meta.url));
const chrome=process.env.LUZION_BROWSER || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'
].find(path=>existsSync(path));

function authFixture() {
  let user=null, listener;
  const product={id:'demo',slug:'demo',name:'Veículo Alfa',category_id:'vehicles',data:{},status:'draft',price_mode:'fixed',price:1000,stock_quantity:3};
  const order={id:'00000000-0000-4000-8000-000000000001',number:'LUZ-PO-001',supplier_id:'factory',supplier_snapshot:{name:'Fornecedor Alfa'},status:'shipped',
    order_date:'2026-12-04',version:1,target:2,paid:0,currency:'EUR',cms_purchase_order_items:[{quantity:2}]};
  const draft={...order,id:'00000000-0000-4000-8000-000000000002',number:'LUZ-PO-002',status:'draft',cms_purchase_order_items:[]};
  const items={cms_users:[{role:'admin',user_id:'staff',enabled:true,display_name:'Conta Teste'},
    {role:'editor',user_id:'editor-account',enabled:true,display_name:'Editora'}],
    cms_settings:[{id:'business',data:{}}],
    cms_products:[product],cms_categories:[{id:'vehicles',name:'Veículos'}],
    cms_affiliates:[{id:'partner-a',name:'Parceiro Alfa',email:'partner@example.invalid',enabled:true}],cms_referral_codes:[],
    cms_partners:[{id:'factory',name:'Fornecedor Alfa',private_data:{currency:'EUR'}}],
    cms_supplier_models:[
      {id:'model',supplier_id:'factory',product_id:'demo',currency:'EUR',category:'Microcarros',reference:'X1',name:'Modelo A',active:true,options:{},price:500},
      {id:'pickup',supplier_id:'factory',currency:'EUR',category:'Veículos comerciais',reference:'X2',name:'Modelo B',active:true,
        image:'pickup.jpg',images:['pickup-side.jpg'],options:{interior:['Beige'],roof:['Body colour'],wheels:['Black'],
          examples:[{image:'pickup-sim.png',label:'Simulação de cor',kind:'visualisation'}]},price:null}
    ],
    cms_supplier_colours:[],
    cms_supplier_option_groups:[{id:'exterior',supplier_id:'factory',name:'Cor exterior',slot:'exterior',multiple:false}],
    cms_supplier_options:[{id:'paint-23',supplier_id:'factory',group_id:'exterior',reference:'23',name:'Vermelho metalizado',
      surcharge:0,active:true,all_models:false,image:'reference-23.jpg'}],
    cms_supplier_option_models:[{supplier_id:'factory',option_id:'paint-23',model_id:'pickup',enabled:true}],
    cms_supplier_parts:[{id:'door-panel',supplier_id:'factory',reference:'SQ4-2',name:'Painel da porta',category:'Carroçaria',price:39.38,
      retail_price:118.14,stock:0,active:true},{id:'other-part',supplier_id:'factory',reference:'PICKUP-1',name:'Peça do pickup',category:'Carroçaria',stock:0,active:true}],
    cms_supplier_part_models:[{supplier_id:'factory',part_id:'door-panel',model_id:'model'},{supplier_id:'factory',part_id:'other-part',model_id:'pickup'}],
    cms_purchase_order_receipts:[],cms_purchase_order_history:[],cms_supplier_receipt_lines:[],cms_supplier_receipt_allocations:[],
    cms_purchase_orders:[order,draft],cms_purchase_order_items:[{order_id:order.id,position:1,model_id:'model',quantity:2,unit_price:500,configuration:{},
      snapshot:{model:'Modelo A',product_id:'demo',colour_name:'Branco'}}],cms_received_vehicles:[]};
  window.fixtureItems=items;
  const snapshot={gross:1230,net:1000,profit:400,units:1,pendingSales:0,activeLeads:0,newLeads:0,converted:0,
    stock:3,pendingOrders:0,affiliateSales:0,commissions:0,daily:[],pipeline:{},models:[],sources:[],affiliates:[],deliveries:[],tasks:[],activity:[]};
  window.deniedReferralReads=0;
  const ok=data=>Promise.resolve({data,error:null});
  const auth={
    getUser:()=>ok({user}),
    getSession:()=>ok({session:user?{access_token:'test-session'}:null}),
    signInWithPassword:async ({email,password})=>{
      if(password!=='correct-demo-password')return {data:null,error:{message:'Credenciais inválidas'}};
      user={id:email.startsWith('pending')?'pending':'staff',email};
      items.cms_users[0].role=email.startsWith('restricted')?'commercial':email.startsWith('manager')?'manager':'admin';
      return ok({user});
    },
    resetPasswordForEmail:()=>ok({}),
    signOut:async()=>{user=null;listener?.('SIGNED_OUT');return ok({});},
    onAuthStateChange:fn=>{listener=fn;}
  };
  window.supabase={createClient:()=>({
    storage:{from:()=>({createSignedUrl:path=>ok({signedUrl:'/assets/site/product-fallback.svg?'+path})})},
    auth,
    from(table){
      let records=items[table] || [], single=false, error=null;
      if(['cms_affiliates','cms_referral_codes'].includes(table)){
        window.deniedReferralReads++;
        error={message:'permission denied for table '+table};
      }
      const builder={
        select(_columns,options){if(options?.head)records={head:true};return this;},
        eq(key,value){
          if(Array.isArray(records) && records.some(record=>key in record))records=records.filter(record=>record[key]===value);
          return this;
        },
        order(column){if(table==='cms_users' && column==='id')error={message:'column cms_users.id does not exist'};return this;},lte(){return this;},
        gte(){return this;},
        or(filter){
          const match=filter.match(/^number\.ilike\.%(.*?)%(?:,supplier_id\.in\.\((.*?)\))?$/);
          if(match && Array.isArray(records))records=records.filter(record=>String(record.number || '').toLowerCase().includes(match[1].toLowerCase()) ||
            (match[2] || '').split(',').includes(record.supplier_id));
          return this;
        },
        update(values){if(table==='cms_products'){window.updatedPrice=values;Object.assign(product,values);}return this;},
        insert(values){if(table==='cms_categories'){
          const created={...values,data:{},navigation:true,homepage:false,display_order:0};
          items.cms_categories.push(created);records=[created];
        }return this;},
        is(key,value){if(table==='cms_purchase_orders' && value===null)records=records.filter(record=>record[key]==null);return this;},
        not(key,operation,value){if(table==='cms_purchase_orders' && operation==='is' && value===null)records=records.filter(record=>record[key]!=null);return this;},
        limit(){return this;},range(){return this;},in(){return this;},
        ilike(key,value){if(Array.isArray(records))records=records.filter(record=>String(record[key]).toLowerCase().includes(value.slice(1,-1).toLowerCase()));return this;},
        maybeSingle(){single=true;return this;},
        single(){single=true;return this;},
        then(resolve){resolve({data:single && Array.isArray(records)?records[0] || null:records,error,count:0});}
      };
      return builder;
    },
    rpc(name,args){
      if(['cms_staff_directory','cms_account_directory'].includes(name))return ok(items.cms_users.map(item=>({...item,email_confirmed:true,
        email:item.user_id==='staff'?'staff@example.invalid':'editora@example.invalid'})));
      if(name==='cms_set_staff_access') {
        const selected=items.cms_users.find(item=>item.user_id===args.p_account);
        if(selected)Object.assign(selected,{role:args.p_role,enabled:args.p_enabled,display_name:args.p_name});
        window.lastStaffChange=args;return ok(null);
      }
      if(name==='cms_finalize_purchase_order') {
        const selected=items.cms_purchase_orders.find(item=>item.id===args.p_id);
        selected.version++;selected.status='processing';return ok(null);
      }
      if(name==='cms_confirm_supplier_receipt') {
        window.lastChecklistReceipt=args;
        const selected=items.cms_purchase_orders.find(item=>item.id===args.p_order);
        selected.version++;
        product.stock_quantity+=args.p_entries.reduce((total,entry)=>total+entry.accepted,0);
        if(product.stock_quantity>0)product.status='published';
        items.cms_purchase_order_receipts.push({id:args.p_receipt,order_id:args.p_order,received_by:'staff',
          received_at:'2026-12-08T11:00:00Z',entry:{kind:'checklist',lines:args.p_entries}});
        for(const entry of args.p_entries) {
          items.cms_supplier_receipt_lines.push({...entry,order_id:args.p_order,receipt_id:args.p_receipt});
          for(const [index,allocation] of (entry.allocations || []).entries())items.cms_supplier_receipt_allocations.push(
            {...allocation,order_id:args.p_order,receipt_id:args.p_receipt,position:entry.position,allocation_index:index+1,
              original_model_id:'model',original_colour_id:null,original_configuration:{}});
        }
        return ok(null);
      }
      if(name==='cms_receive_purchase_order_batch'){
        window.lastBatchReceipt=args;
        const selected=items.cms_purchase_orders.find(item=>item.id===args.p_order);
        for(const entry of args.p_entries)if(entry.kind==='vehicles')items.cms_received_vehicles.push(...entry.serials.map(serial=>({
          order_id:args.p_order,serial,position:entry.position,storage_location:'',received_configuration:{}})));
        selected.version++;selected.status='received';return ok(null);
      }
      if(name==='cms_save_referral_code'){window.savedReferral=args.p_values;return ok('link-id');}
      if(name==='cms_save_affiliate')return ok('new-partner-id');
      if(name==='cms_affiliate_report')return ok({affiliates:items.cms_affiliates,codes:items.cms_referral_codes,
        clicks:0,visitors:0,registrations:0,leads:0,qualified:0,finance:0,sales:0,units:0,
        periodCommissions:0,pending:0,approved:0,scheduled:0,paid:0,recoveries:0,revenue:null,marketingCost:null,
        previous:{clicks:0,leads:0,units:0},daily:[],affiliatePerformance:[],performance:[],sources:[],
        campaignPerformance:[],productPerformance:[],conversions:[],payouts:[]});
      if(name==='cms_set_purchase_order_deleted'){
        const target=items.cms_purchase_orders.find(item=>item.id===args.p_id);
        target.deleted_at=args.p_deleted?'2026-12-04T12:00:00Z':null;
        target.version++;
        return ok(null);
      }
      if(name==='cms_receive_purchase_order'){
        window.lastReceipt=args;
        const entry=args.p_entry;
        items.cms_received_vehicles.push(...entry.serials.map(serial=>({order_id:args.p_order,serial,position:entry.position,storage_location:entry.location,
          received_configuration:{model:'Modelo A',colour:entry.colour,reason:entry.reason}})));
        order.version++;
        return ok(null);
      }
      return ok(({cms_admin_overview:snapshot,cms_admin_channels:['website'],cms_search_referral_leads:{items:[],total:0},
        cms_low_stock_count:0,cms_find_products:{items:[product],total:1},cms_catalogue_metrics:{products:[]}})[name] ?? []);
    }
  })};
}

test('admin shell and supplier orders work on desktop and a narrow mobile viewport', {skip:!chrome,timeout:35000}, async()=>{
  const mime={'.mjs':'text/javascript','.js':'text/javascript','.html':'text/html','.css':'text/css','.avif':'image/avif','.svg':'image/svg+xml'};
  const documentFiles={
    '/admin/documents/termos-natal-2026.pdf':'cms/campaign-documents/Luzion_Termos_Campanha_Natal_2026.pdf',
    '/admin/documents/inscricao-antecipada-am.pdf':'cms/campaign-documents/Luzion_Autorizacao_Inscricao_Antecipada_AM.pdf'
  };
  const documentRequests=[];
  const server=createServer(async(req,res)=>{
    const pathname=new URL(req.url,'http://localhost').pathname;
    if(pathname==='/admin/config.json'){res.setHeader('content-type','application/json');return res.end('{}');}
    if(pathname==='/admin/supabase.js'){res.setHeader('content-type','text/javascript');return res.end('('+authFixture.toString()+')();');}
    if(documentFiles[pathname]) {
      if(req.headers.authorization!=='Bearer test-session'){res.statusCode=401;return res.end();}
      documentRequests.push(pathname);
      res.setHeader('content-type','application/pdf');
      return res.end(await readFile(resolve(root,documentFiles[pathname])));
    }
    const relative=pathname.startsWith('/assets/')?pathname.slice(1):
      pathname==='/admin/procurement-excel.js'?'node_modules/exceljs/dist/exceljs.min.js':
      pathname.startsWith('/admin/admin.')?'cms/'+pathname.split('/').at(-1):'cms/admin.html';
    const file=resolve(root,relative);
    if(!file.startsWith(resolve(root)+sep)){res.statusCode=404;return res.end();}
    try {
      res.setHeader('content-type',mime[file.slice(file.lastIndexOf('.'))] || 'application/octet-stream');
      res.end(await readFile(file));
    } catch {res.statusCode=404;res.end();}
  });
  const temp=resolve(tmpdir());
  const profile=await mkdtemp(join(temp,'luzion-admin-test-'));
  let browser, socket;
  try {
    server.listen(0,'127.0.0.1');await once(server,'listening');
    browser=spawn(chrome,['--headless=new','--disable-gpu','--no-first-run','--disable-dev-shm-usage','--remote-debugging-port=0',
      '--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
    const origin=await new Promise((resolve,reject)=>{
      let diagnostics='';
      const timer=setTimeout(()=>reject(new Error('O Chromium não iniciou.')),7000);
      browser.stderr.setEncoding('utf8').on('data',data=>{
        diagnostics=(diagnostics+data).slice(-2000);
        const match=data.match(/DevTools listening on ws:\/\/([^/]+)/);
        if(match){clearTimeout(timer);resolve('http://'+match[1]);}
      });
      browser.on('error',error=>{clearTimeout(timer);reject(error);});
      browser.once('exit',code=>{clearTimeout(timer);reject(new Error('O Chromium terminou: '+code+' '+diagnostics));});
    });
    const targets=await (await fetch(origin+'/json/list')).json();
    const page=targets.find(target=>target.type==='page' && target.url==='about:blank') ||
      targets.find(target=>target.type==='page');
    assert.ok(page,'Chromium did not expose a page target');
    socket=new WebSocket(page.webSocketDebuggerUrl);
    await once(socket,'open');
    let sequence=0;
    const pending=new Map(), errors=[];
    socket.addEventListener('message',event=>{
      const packet=JSON.parse(event.data);
      if(packet.method==='Runtime.exceptionThrown') errors.push(packet.params.exceptionDetails.exception?.description || packet.params.exceptionDetails.text);
      if(packet.id && pending.has(packet.id)) {
        const {resolve,reject}=pending.get(packet.id);pending.delete(packet.id);
        if(packet.error)reject(new Error(packet.error.message));else resolve(packet.result);
      }
    });
    const send=(method,params={})=>new Promise((resolve,reject)=>{
      const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));
    });
    const run=async expression=>{
      const result=await send('Runtime.evaluate',{expression,returnByValue:true});
      if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    };
    const waitFor=async expression=>{
      for(let attempt=0;attempt<55;attempt++){
        if(await run(expression))return;
        await new Promise(resolve=>setTimeout(resolve,80));
      }
      assert.fail('Condição não cumprida: '+expression+'\n'+errors.join('\n')+'\n'+await run(
        'location.href+" "+document.readyState+"\\n"+document.body?.innerText.slice(0,800)'));
    };
    const click=selector=>run(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const value=(selector,value)=>run(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    const viewport=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await send('Runtime.enable');
    await viewport(1440,900);
    const url='http://127.0.0.1:'+server.address().port+'/admin/login/';
    assert.match(await (await fetch(url)).text(),/id="auth-content"/);
    assert.equal((await fetch(new URL('/admin/documents/termos-natal-2026.pdf',url))).status,401);
    const navigation=await send('Page.navigate',{url});
    // Edge can report an aborted first navigation while its about:blank target is closing.
    assert.ok(!navigation.errorText || navigation.errorText==='net::ERR_ABORTED',navigation.errorText);
    await waitFor('Boolean(document.querySelector("#auth-content input[type=password]"))');
    assert.equal(await run('document.querySelector("#admin-shell").hidden'),true);
    await click('#auth-content button.quiet');
    await waitFor('document.querySelector("#auth-content h1").textContent==="Recuperar palavra-passe"');
    await value('#auth-content input[type=email]','staff@example.invalid');
    await click('#auth-content button[type=submit]');
    await waitFor('Boolean(document.querySelector(".auth-message[role=status]"))');
    await click('.auth-secondary button');
    await click('.password-input button');
    assert.equal(await run('document.querySelector(".password-input input").type'),'text');
    await click('.password-input button');
    await value('#auth-content input[type=email]','staff@example.invalid');
    await value('#auth-content input[type=password]','incorrect');
    await click('#auth-content button[type=submit]');
    await waitFor('document.querySelector("[role=alert]")?.textContent.includes("Credenciais inválidas")');
    await value('#auth-content input[type=email]','pending@example.invalid');
    await value('#auth-content input[type=password]','correct-demo-password');
    await click('#auth-content button[type=submit]');
    await waitFor('document.querySelector("#auth-content h1").textContent==="Acesso por aprovar"');
    assert.equal(await run('document.querySelector("#admin-shell").hidden'),true);
    await click('#auth-content button');
    await waitFor('Boolean(document.querySelector("#auth-content input[type=password]"))');
    await value('#auth-content input[type=email]','staff@example.invalid');
    await value('#auth-content input[type=password]','correct-demo-password');
    await click('#auth-content button[type=submit]');
    await waitFor('Boolean(document.querySelector(".dashboard-metrics"))');
    assert.equal(await run('document.querySelectorAll(".campaign-documents article").length'),2);
    assert.ok(await run('document.querySelector(".campaign-documents")?.textContent.includes("Minuta para validação")'));
    await click('.campaign-documents article:first-child button');
    await waitFor('document.querySelector("#feedback").textContent.includes("Luzion_Termos_Campanha_Natal_2026.pdf")');
    await click('.campaign-documents article:last-child button');
    await waitFor('document.querySelector("#feedback").textContent.includes("Luzion_Autorizacao_Inscricao_Antecipada_AM.pdf")');
    assert.deepEqual(documentRequests,Object.keys(documentFiles));
    assert.equal(await run('document.querySelector("#auth-screen").hidden'),true);
    assert.equal(await run('document.querySelector("#navigation button[aria-current=page]").dataset.area'),'Início');
    assert.deepEqual(await run('[...document.querySelectorAll("#navigation button")].map(button=>button.dataset.area)'),
      ['Início','Encomendas','Clientes e vendas','Produtos','Stock','Parceiros','Relatórios','Definições']);
    assert.ok(await run('Boolean(document.querySelector(".dashboard-hero h1"))'));
    assert.ok(await run('document.querySelectorAll(".dashboard-home-grid > .panel").length >= 4'));
    assert.equal(await run('Boolean(document.querySelector("#sidebar-action"))'),false);
    await run('window.confirm=()=>true');
    await click('[data-area="Definições"]');
    await waitFor('[...document.querySelectorAll(".workspace-tabs button")].some(button=>button.textContent==="Utilizadores")');
    await run('[...document.querySelectorAll(".workspace-tabs button")].find(button=>button.textContent==="Utilizadores").click()');
    await waitFor('document.querySelector("#main table")?.textContent.includes("editora@example.invalid")');
    assert.ok(await run('document.querySelector("#main table").textContent.includes("staff@example.invalid")'));
    await run('[...document.querySelectorAll("#main tbody tr")].find(row=>row.textContent.includes("editora@example.invalid")).querySelector("td:last-child > button").click()');
    await waitFor('document.querySelector("#admin-dialog").open');
    await run("document.querySelector('#admin-dialog select').value='commercial';document.querySelector('#admin-dialog button.primary').click()");
    await waitFor('window.lastStaffChange?.p_role==="commercial"');
    assert.equal(await run('window.lastStaffChange.p_account'),'editor-account');
    await waitFor('document.querySelector("#main table")?.textContent.includes("Colaborador comercial")');
    await click('[data-area="Clientes e vendas"]');
    await waitFor('document.querySelector("#main").textContent.includes("Sem contactos para os filtros atuais.")');
    await click('[data-area=Produtos]');
    await waitFor('Boolean(document.querySelector("#main .card-menu"))');
    assert.ok(await run('document.querySelector("#main").classList.contains("catalog-workspace")'));
    assert.equal(await run('getComputedStyle(document.querySelector("#main .stock-grid")).display'),'grid');
    await click('#main .card-menu summary');
    assert.ok(await run('[...document.querySelectorAll("#main .card-menu button")].some(button=>button.textContent==="Gerir stock")'));
    await value('#main .catalog-price-form input[type=number]','1100');
    assert.ok(await run('document.querySelector(".catalog-price-form .vat-preview").textContent.includes("253,00")'));
    assert.ok(await run('document.querySelector(".catalog-price-form .vat-preview").textContent.includes("1353,00")'));
    await click('#main .catalog-price-form button[type=submit]');
    await waitFor('window.updatedPrice.price===1353');
    assert.equal(await run('window.updatedPrice.vat_included'),true);
    assert.ok(await run('document.querySelector("#feedback").textContent.includes("Preço atualizado")'));
    await run(`(()=>{const state=document.querySelector('#main .catalog-quick-edits select');state.value='published';
      state.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await waitFor('window.updatedPrice.status==="published"');
    await click('#main .stock-card .table-actions button.primary');
    await waitFor('Boolean(document.querySelector(".add-category-inline"))');
    await value('#main .product-form input','Produto em edição');
    await click('.add-category-inline');
    await waitFor('document.querySelector("#admin-dialog").open');
    await value('#admin-dialog input','Nova família');
    await click('#admin-dialog button[type=submit]');
    await waitFor('!document.querySelector("#admin-dialog").open');
    assert.equal(await run('document.querySelector("#main .product-form input").value'),'Produto em edição');
    assert.equal(await run('document.querySelector("#main .product-form select").value'),'nova-familia');
    await run('window.confirm=()=>true');
    await run('window.fixtureItems.cms_product_operations=[{product_id:"demo",unit_cost:1301,low_stock:1}]');
    await click('[data-area="Stock"]');
    await waitFor('Boolean(document.querySelector(".workspace-tabs"))');
    await waitFor('document.querySelector("#main .panel .table-scroll tbody tr")?.textContent.includes("1600,23")');
    assert.deepEqual(await run('[...document.querySelectorAll("#main .panel .table-scroll thead th")].map(cell=>cell.textContent)'),
      ['Produto','Stock','Venda sem IVA','Venda com IVA','Custo unitário sem IVA','Custo unitário com IVA','Configurações','Ações']);
    assert.deepEqual(await run('[...document.querySelector("#main .panel .table-scroll tbody tr").cells].slice(2,6).map(cell=>cell.textContent.replace(/\\s/g,""))'),
      ['1100,00€','1353,00€','1301,00€','1600,23€']);
    await click('#main .panel .table-scroll tbody tr td:last-child button');
    await waitFor('document.querySelector("#main output.stock-quantity")?.textContent.includes("1600,23")');
    await run(`(()=>{const input=[...document.querySelectorAll('#main label')].find(label=>label.firstChild?.textContent==='Custo unitário sem IVA (€)')?.querySelector('input');
      input.value='100';input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    assert.ok(await run('document.querySelector("#main output.stock-quantity").textContent.includes("23,00")'));
    assert.ok(await run('document.querySelector("#main output.stock-quantity").textContent.includes("123,00")'));
    await run('[...document.querySelectorAll("#main button")].find(button=>button.textContent==="Voltar ao inventário").click()');
    await waitFor('document.querySelector("#main .panel .table-scroll tbody tr")?.textContent.includes("1600,23")');
    await click('[data-area="Stock"]');
    await waitFor('Boolean(document.querySelector(".workspace-tabs"))');
    await run('[...document.querySelectorAll(".workspace-tabs button")].find(button=>button.textContent==="Peças").click()');
    await waitFor('document.querySelector("#main").textContent.includes("SQ4-2")');
    await waitFor('document.querySelector("#main").textContent.includes("145,31")');
    await run(`(()=>{const label=[...document.querySelectorAll('#main label')].find(item=>item.firstChild?.textContent==='Modelo compatível');
      const select=label.querySelector('select');select.value='model';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    assert.equal(await run('document.querySelector("#main").textContent.includes("PICKUP-1")'),false);
    assert.ok(await run('document.querySelector("#main").textContent.includes("SQ4-2")'));
    await click('[data-area="Início"]');
    await waitFor('Boolean(document.querySelector(".dashboard-metrics"))');
    await click('#sidebar-toggle');
    assert.equal(await run('document.documentElement.dataset.sidebar'),'collapsed');
    await click('#theme-toggle');
    assert.equal(await run('document.documentElement.dataset.theme'),'dark');
    await run('document.dispatchEvent(new KeyboardEvent("keydown",{key:"k",ctrlKey:true,bubbles:true}))');
    await waitFor('document.querySelector("#admin-dialog").open');
    await value('#admin-dialog input','Fornecedor');
    await waitFor('document.querySelector("#admin-dialog").innerText.includes("Fornecedor Alfa")');
    await run('document.querySelector("#admin-dialog").close()');
    await viewport(768,900);
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
    await viewport(320,780);
    await waitFor('getComputedStyle(document.querySelector("#mobile-navigation button:last-child")).display!=="none"');
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
    assert.equal(await run('getComputedStyle(document.querySelector(".dashboard-hero")).gridTemplateColumns.split(" ").length'),1);
    await click('#mobile-navigation button:last-child');
    await waitFor('document.querySelector("#navigation-drawer").open');
    await click('[data-area=Produtos]');
    await waitFor('Boolean(document.querySelector(".catalog-price-form"))');
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
    assert.ok(await run('document.querySelector("#main").classList.contains("catalog-workspace")'));
    assert.ok(await run('Boolean(document.querySelector("#main .stock-card .table-actions button.primary"))'));
    await click('#mobile-navigation button:last-child');
    await waitFor('document.querySelector("#navigation-drawer").open');
    await click('[data-area=Encomendas]');
    await waitFor('!document.querySelector("#navigation-drawer").open');
    await waitFor('Boolean(document.querySelector(".proc-orders-header"))');
    assert.ok(await run('[...document.querySelectorAll(".proc-order-row-actions > button")].some(button=>button.textContent==="Checklist de receção")'));
    assert.equal(await run('Boolean(document.querySelector("#main .proc-tabs, #main .workspace-tabs, #main .back-button"))'),false);
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
    await run('[...document.querySelectorAll(".proc-order-filters button")].find(button=>button.textContent==="Mais filtros").click()');
    assert.equal(await run('document.querySelector(".proc-extra-filters").hidden'),false);
    await value('.proc-order-filters input[type=search]','Fornecedor Alfa');
    await waitFor('document.querySelector("#main").textContent.includes("LUZ-PO-001")');
    await value('.proc-order-filters input[type=search]','');
    await run(`(()=>{const state=document.querySelector('.proc-order-filters select');state.value='shipped';state.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await waitFor('!document.querySelector("#main").textContent.includes("LUZ-PO-002")');
    await run(`(()=>{const state=document.querySelector('.proc-order-filters select');state.value='';state.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await waitFor('document.querySelector("#main").textContent.includes("LUZ-PO-002")');
    await click('#quick-create');
    await run('[...document.querySelectorAll(".command-results button")].find(button=>button.textContent==="Nova encomenda").click()');
    await waitFor('document.querySelector(".proc-single-page-order")');
    assert.equal(await run('Boolean(document.querySelector(".order-steps"))'),false);
    const changeOrderField=(label,value)=>run(`(()=>{const label=[...document.querySelectorAll('#main label')].find(item=>item.firstChild?.textContent===${JSON.stringify(label)});
      const input=label.querySelector('input,textarea,select');input.value=${JSON.stringify(value)};
      input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await waitFor('document.querySelectorAll(".proc-order-costs > .proc-cost-group").length===3');
    assert.ok(await run('[...document.querySelectorAll("#main label")].find(label=>label.textContent.startsWith("Taxa de câmbio")).hidden'));
    await changeOrderField('Meta de veículos','14');
    await changeOrderField('O transporte está incluído no preço do fornecedor?','separate');
    await changeOrderField('Transporte total (EUR)','1400');
    await changeOrderField('Legalização por viatura (€)','100');
    assert.ok(await run('document.querySelector(".proc-order-footer .proc-summary").textContent.includes("Transporte")'));
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
    await changeOrderField('Moeda','USD');
    assert.ok(await run('document.querySelector(".proc-order-footer .proc-summary").textContent.includes("Conversão por preencher")'));
    await changeOrderField('Taxa de câmbio · 1 USD = ___ EUR','0.5');
    await changeOrderField('Moeda','EUR');
    await run('[...document.querySelectorAll("#main button")].find(button=>button.textContent==="Adicionar artigo").click()');
    await waitFor('Boolean(document.querySelector("[data-model-pick]"))');
    await run('(()=>{const pick=document.querySelector("[data-model-pick]");pick.value="model";pick.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.ok(await run('[...document.querySelector("[data-model-pick]").options].some(option=>option.value==="pickup")'));
    await value('[data-unit-pick]','1');
    await waitFor('document.querySelector(".proc-order-footer .proc-summary").textContent.includes("100,00")');
    await run('[...document.querySelectorAll(".proc-line button")].find(button=>button.textContent==="Duplicar linha").click()');
    await waitFor('document.querySelectorAll(".proc-line").length===2');
    await run(`(()=>{const quantity=document.querySelectorAll('.proc-line [data-unit-pick]')[1];quantity.value='13';
      quantity.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    assert.equal(await run('document.querySelectorAll(".proc-line-table input[type=number]")[1].value'),'13');
    assert.ok(await run('document.querySelector(".proc-order-footer .proc-summary").textContent.replace(/\\s/g,"").includes("1400,00")'));
    await changeOrderField('O transporte está incluído no preço do fornecedor?','included');
    assert.ok(await run('document.querySelector(".proc-order-footer .proc-summary").textContent.includes("Incluído")'));
    await run('[...document.querySelectorAll("#main button")].find(button=>button.textContent==="Adicionar desconto").click()');
    await changeOrderField('Desconto na proforma (EUR)','700');
    await changeOrderField('Como está refletido o desconto','already_in_prices');
    assert.equal(await run('[...document.querySelectorAll("#main label")].find(label=>label.firstChild?.textContent==="Como está refletido o desconto").querySelector("select").value'),'already_in_prices');
    await run('[...document.querySelectorAll("#main button")].find(button=>button.textContent==="Adicionar outro custo").click()');
    assert.equal(await run('document.querySelector(".proc-extra-cost-row select").value'),'order');
    assert.equal(await run('[...document.querySelectorAll("#main details")].find(item=>item.querySelector("summary")?.textContent==="Detalhes de custos").open'),false);
    await waitFor('document.querySelector("#main").innerText.includes("Artigos da encomenda")');
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
    await run('window.confirm=()=>true');
    await click('#mobile-navigation button:last-child');
    await waitFor('document.querySelector("#navigation-drawer").open');
    await click('[data-area=Encomendas]');
    await waitFor('[...document.querySelectorAll(".proc-order-row-actions > button")].some(button=>button.textContent==="Checklist de receção")');
    await run('[...document.querySelectorAll("#main tr")].find(row=>row.textContent.includes("LUZ-PO-001")).querySelector(".proc-order-row-actions > button").click()');
    await waitFor('document.querySelector("#main textarea[required]")');
    await changeOrderField('Quantidade recebida','1');
    await value('#main textarea[required]','test-vin-01');
    await run('[...document.querySelectorAll("#main summary")].find(item=>item.textContent==="Corrigir detalhes do que chegou").click()');
    await changeOrderField('Cor exterior recebida','Azul');
    await changeOrderField('Motivo da diferença','Cor trocada');
    await run('[...document.querySelectorAll("#main button[type=submit]")].find(button=>button.textContent==="Registar receção dos veículos").click()');
    await waitFor('document.querySelector("#main").textContent.includes("TEST-VIN-01")');
    assert.equal(await run('window.lastReceipt.p_entry.colour'),'Azul');
    assert.equal(await run('window.lastReceipt.p_entry.reason'),'Cor trocada');
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
    await run('[...document.querySelectorAll("#main button")].find(button=>button.textContent==="Editar custos").click()');
    await waitFor('[...document.querySelectorAll("#main button[type=submit]")].some(button=>button.textContent==="Guardar custos")');
    assert.equal(await run('document.querySelector(".proc-order-layout").hidden'),true);
    await click('[data-area=Encomendas]');
    await waitFor('Boolean(document.querySelector(".proc-orders-header"))');
    await run('[...document.querySelectorAll("#main tr")].find(row=>row.textContent.includes("LUZ-PO-001")).querySelector(".proc-order-row-actions > button").click()');
    await waitFor('[...document.querySelectorAll("#main button")].some(button=>button.textContent==="Descarregar folha de conferência (.xlsx)")');
    await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:profile});
    await run('[...document.querySelectorAll("#main button")].find(button=>button.textContent==="Descarregar folha de conferência (.xlsx)").click()');
    const checklistFile=join(profile,'Luzion_Conferencia_LUZ-PO-001.xlsx');
    for(let attempt=0;attempt<55 && !existsSync(checklistFile);attempt++) await new Promise(resolve=>setTimeout(resolve,80));
    const workbook=new Excel.Workbook();
    await workbook.xlsx.readFile(checklistFile);
    const checklist=workbook.getWorksheet('Conferência');
    assert.match(checklist.getCell('A1').value,/LUZ-PO-001/);
    assert.match(checklist.getCell('A2').value,/Fornecedor Alfa/);
    assert.equal(checklist.getCell('C7').value,'Cor exterior: Branco');
    assert.deepEqual(checklist.getRow(7).values.slice(4,7),[2,1,1]);
    assert.equal(checklist.getCell('G7').value,null);
    assert.equal(checklist.getCell('H7').value,null);
    assert.equal(checklist.pageSetup.orientation,'landscape');
    assert.equal(checklist.pageSetup.paperSize,9);
    assert.equal(checklist.pageSetup.printTitlesRow,'6:6');
    assert.equal(checklist.pageSetup.printArea,'A1:H7');
    await click('#mobile-navigation button:last-child');
    await waitFor('document.querySelector("#navigation-drawer").open');
    await click('[data-area=Encomendas]');
    await waitFor('document.querySelector("#main").textContent.includes("LUZ-PO-002")');
    assert.equal(await run('Boolean(document.querySelector("#main .proc-tabs, #main .workspace-tabs, #main .back-button"))'),false);
    assert.ok(await run('Boolean(document.querySelector(".proc-orders-header .primary"))'));
    assert.ok(await run('[...document.querySelectorAll(".proc-order-row-actions > button")].some(button=>button.textContent==="Checklist de receção")'));
    await run('[...document.querySelectorAll("#main tr")].find(row=>row.textContent.includes("LUZ-PO-002")).querySelector(".proc-order-row-actions > button").click()');
    await waitFor('document.querySelector("#main").textContent.includes("ainda não tem artigos para conferir")');
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
    await click('[data-area=Encomendas]');
    await waitFor('Boolean(document.querySelector(".proc-orders-header"))');
    const orderAction=label=>run(`([...document.querySelectorAll('#main button')].find(button=>button.textContent===${JSON.stringify(label)})).click()`);
    assert.equal(await run('[...document.querySelectorAll("#main button")].filter(button=>button.textContent==="Eliminar").length'),1);
    await orderAction('Eliminar');
    await waitFor('!document.querySelector("#main").textContent.includes("LUZ-PO-002")');
    await orderAction('Mostrar eliminadas');
    await waitFor('document.querySelector("#main").textContent.includes("Restaurar")');
    assert.equal(await run('document.querySelector("#main").textContent.includes("LUZ-PO-001")'),false);
    await orderAction('Restaurar');
    await waitFor('document.querySelector("#main").textContent.includes("Não existem encomendas eliminadas")');
    await orderAction('Mostrar eliminadas');
    await waitFor('document.querySelector("#main").textContent.includes("LUZ-PO-002")');
    await run('[...document.querySelectorAll("#main tr")].find(row=>row.textContent.includes("LUZ-PO-002")).querySelector("a").click()');
    await waitFor('document.querySelector("#order-checklist-help")');
    assert.ok(await run('[...document.querySelectorAll("#main button")].find(button=>button.textContent==="Descarregar folha de conferência (.xlsx)").disabled'));
    await viewport(1440,900);
    await click('[data-area="Stock"]');
    await waitFor('Boolean(document.querySelector(".workspace-tabs"))');
    await run('[...document.querySelectorAll(".workspace-tabs button")].find(button=>button.textContent==="Peças").click()');
    await waitFor('Boolean(document.querySelector(".proc-tabs"))');
    await orderAction('Catálogo');
    await waitFor('Boolean(document.querySelector(".proc-card"))');
    await orderAction('Ver fotografias');
    await waitFor('document.querySelector("#main").textContent.includes("Simulação de cor")');
    assert.ok(await run('[...document.querySelectorAll("#main img")].some(img=>img.alt==="Fotografia do modelo 2")'));
    await orderAction('Voltar aos modelos');
    await waitFor('Boolean(document.querySelector(".proc-card"))');
    await orderAction('Ver catálogo de cores');
    await waitFor('document.querySelector(".proc-card")?.textContent.includes("Cor 23 · Vermelho metalizado")');
    assert.equal(await run('document.querySelectorAll(".proc-card").length'),1);
    assert.ok(await run('document.querySelector(".proc-card img").alt==="Modelo B"'));
    assert.ok(await run('document.querySelector(".proc-colour-sample img").alt==="Amostra de cor 23"'));
    await orderAction('Adicionar à encomenda');
    await orderAction('Abrir encomenda em preparação');
    await waitFor('Boolean(document.querySelector(".proc-single-page-order"))');
    assert.equal(await run('document.querySelector("[data-model-pick]").value'),'pickup');
    assert.equal(await run('document.querySelector("[data-option-control=exterior]").value'),'paint-23');
    await changeOrderField('Preço por unidade','1234');
    await waitFor('[...document.querySelectorAll("#main td")].some(item=>item.textContent==="Vermelho metalizado")');
    assert.ok(await run('document.querySelector("#main").textContent.includes("1234,00")'));
    await run('window.deniedReferralReads=0');
    await click('[data-area="Parceiros"]');
    await waitFor('[...document.querySelectorAll("#main button")].some(button=>button.textContent==="Criar link de parceiro")');
    await run('[...document.querySelectorAll("#main button")].find(button=>button.textContent==="Criar link de parceiro").click()');
    await waitFor('Boolean(document.querySelector(".referral-quick-form"))');
    await run(`(()=>{const partner=[...document.querySelectorAll('.referral-quick-form label')].find(label=>label.textContent.startsWith('Parceiro')).querySelector('select');
      partner.value='partner-a';partner.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await run(`(()=>{const rate=[...document.querySelectorAll('.referral-quick-form label')].find(label=>label.textContent.startsWith('Comissão por unidade')).querySelector('input');rate.value='25';})()`);
    await click('.referral-quick-form button[type=submit]');
    await waitFor('Boolean(document.querySelector(".referral-link-result output"))');
    assert.equal(await run('window.savedReferral.affiliate_id'),'partner-a');
    assert.equal(await run('window.savedReferral.destination'),'/produtos/');
    assert.equal(await run('window.savedReferral.platform'),'');
    assert.equal(await run('window.savedReferral.notes'),'');
    assert.match(await run('document.querySelector(".referral-link-result output").textContent'),/\/r\/LZ-PARCEIRO-ALFA-/);
    assert.equal(await run('window.deniedReferralReads'),0);
    await run(`(()=>{
      const items=window.fixtureItems;
      items.cms_purchase_orders.push({id:'batch-order',number:'LUZ-PO-014',supplier_id:'factory',
        supplier_snapshot:{name:'Fornecedor Alfa'},status:'shipped',order_date:'2026-12-08',version:1,target:14,
        paid:0,currency:'EUR',cms_purchase_order_items:Array.from({length:14},()=>({quantity:1}))});
      for(let position=1;position<=14;position++)items.cms_purchase_order_items.push({order_id:'batch-order',position,
        model_id:'model',quantity:1,unit_price:500,configuration:{},snapshot:{model:'Modelo A',product_id:'demo',colour_name:'Cor '+position}});
    })()`);
    await click('[data-area="Encomendas"]');
    await waitFor('document.querySelector("#main").textContent.includes("LUZ-PO-014")');
    await run('[...document.querySelectorAll("#main tr")].find(row=>row.textContent.includes("LUZ-PO-014")).querySelector("a").click()');
    await waitFor('[...document.querySelectorAll("#main button")].some(button=>button.textContent==="Registar receção")');
    await orderAction('Registar receção');
    await waitFor('Boolean(document.querySelector(".proc-receipt-forms form"))');
    assert.equal(await run('document.querySelectorAll(".proc-receipt-forms form:first-child textarea").length'),14);
    await run(`(()=>{[...document.querySelectorAll('.proc-receipt-forms form:first-child textarea')].forEach((input,index)=>{
      input.value='TEST-BATCH-'+String(index+1).padStart(2,'0');input.dispatchEvent(new Event('input',{bubbles:true}));});})()`);
    await click('.proc-receipt-forms form:first-child button[type=submit]');
    await waitFor('document.querySelector("#main").textContent.includes("TEST-BATCH-14")');
    assert.equal(await run('window.lastBatchReceipt.p_entries.length'),14);
    assert.ok(await run('document.querySelector("#main").textContent.includes("Recebida")'));
    await run(`(()=>{
      const items=window.fixtureItems;
      const id='00000000-0000-4000-8000-000000000003';
      items.cms_purchase_orders.push({id,number:'LUZ-PO-015',supplier_id:'factory',
        supplier_snapshot:{name:'Fornecedor Alfa'},status:'draft',order_date:'2026-12-08',version:1,
        target:2,paid:0,currency:'EUR',cms_purchase_order_items:[{quantity:2}]});
      items.cms_purchase_order_items.push({order_id:id,position:1,model_id:'model',quantity:2,unit_price:500,
        configuration:{interior:'Beige',wheels:'Silver',roof:'Black',equipment:['Motor: 3000 W']},
        snapshot:{model:'Modelo A',product_id:'demo',colour_name:'Verde'}});
    })()`);
    await click('[data-area="Encomendas"]');
    await waitFor('document.querySelector("#main").textContent.includes("LUZ-PO-015")');
    await run('[...document.querySelectorAll("#main tr")].find(row=>row.textContent.includes("LUZ-PO-015")).querySelector(".proc-order-row-actions > button").click()');
    await waitFor('Boolean(document.querySelector(".proc-receipt-specs"))');
    assert.match(await run('document.querySelector(".proc-receipt-specs").textContent'),/Cor exterior: Verde.*Interior: Bege.*Cor da jante: Prateado.*Motor: 3000 W/);
    await orderAction('Finalizar encomenda');
    await waitFor('Boolean(document.querySelector(".proc-receipt-checklist"))');
    assert.match(await run('document.querySelector(".proc-receipt-checklist-line").textContent'),/2 por conferir/);
    assert.deepEqual(await run('[...document.querySelectorAll(".proc-receipt-actions button")].map(button=>button.textContent)'),['Correto','Errado']);
    await click('.proc-receipt-actions button');
    await waitFor('document.querySelector(".proc-receipt-checklist-line")?.textContent.includes("1 por conferir")');
    assert.equal(await run('window.lastChecklistReceipt.p_entries[0].accepted'),1);
    assert.equal(await run('window.lastChecklistReceipt.p_entries[0].allocations[0].quantity'),1);
    await run(`window.fixtureItems.cms_supplier_colours.push({id:'blue',model_id:'model',reference:'BLUE',name:'Azul',active:true})`);
    await click('[data-area=Encomendas]');
    await waitFor('Boolean(document.querySelector(".proc-orders-header"))');
    await run('[...document.querySelectorAll("#main tr")].find(row=>row.textContent.includes("LUZ-PO-015")).querySelector(".proc-order-row-actions > button").click()');
    await waitFor('Boolean(document.querySelector(".proc-receipt-editor"))');
    await click('.proc-receipt-actions button:nth-child(2)');
    assert.equal(await run('document.querySelector(".proc-receipt-editor").hidden'),false);
    await value('.proc-receipt-editor select','colour:blue');
    await value('.proc-receipt-editor input','Preto');
    await click('.proc-receipt-editor > button');
    assert.equal(await run('window.lastChecklistReceipt.p_entries[0].allocations[0].colour_id'),'blue');
    assert.equal(await run('window.lastChecklistReceipt.p_entries[0].allocations[0].configuration.interior'),'Preto');
    assert.equal(await run('window.fixtureItems.cms_products[0].stock_quantity'),5);
    await click('#account-role');
    await run('window.confirm=()=>true');
    await click('#logout');
    await waitFor('document.querySelector("#admin-shell").hidden');
    await value('#auth-content input[type=email]','restricted@example.invalid');
    await value('#auth-content input[type=password]','correct-demo-password');
    await click('#auth-content button[type=submit]');
    await waitFor('[...document.querySelectorAll("#navigation button")].some(button=>button.dataset.area==="Clientes e vendas")');
    assert.equal(await run('document.querySelectorAll(".campaign-documents article").length'),2);
    assert.deepEqual(await run('[...document.querySelectorAll("#navigation button")].map(button=>button.dataset.area)'),
      ['Início','Produtos','Clientes e vendas']);
    await click('#account-role');await click('#logout');
    await waitFor('document.querySelector("#admin-shell").hidden');
    await value('#auth-content input[type=email]','manager@example.invalid');
    await value('#auth-content input[type=password]','correct-demo-password');
    await click('#auth-content button[type=submit]');
    await waitFor('Boolean(document.querySelector("#navigation button[data-area=Produtos]"))');
    assert.equal(await run('[...document.querySelectorAll("#navigation button")].some(button=>button.dataset.area==="Encomendas")'),false);
    assert.equal(await run('[...document.querySelectorAll("#navigation button")].some(button=>button.dataset.area==="Parceiros")'),false);
    assert.equal(await run('[...document.querySelectorAll(".dashboard-hero-actions button")].some(button=>button.textContent==="Nova encomenda")'),false);
    assert.equal(await run('[...document.querySelectorAll("#main button")].some(button=>button.textContent==="Ver encomendas")'),false);
    assert.deepEqual(errors,[]);
  } finally {
    socket?.close();
    if(browser && browser.exitCode===null){browser.kill();await once(browser,'close').catch(()=>{});}
    server.close();
    if(profile.startsWith(temp+sep+'luzion-admin-test-'))await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100}).catch(()=>{});
  }
});

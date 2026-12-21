import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp,readFile,rm,writeFile,mkdir,readdir } from 'node:fs/promises';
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
  const order={id:'order',number:'LUZ-PO-001',supplier_id:'factory',supplier_snapshot:{name:'Fornecedor Alfa'},status:'shipped',
    order_date:'2026-12-04',version:1,target:2,paid:0,currency:'EUR',cms_purchase_order_items:[{quantity:2}]};
  const draft={...order,id:'draft',number:'LUZ-PO-002',status:'draft',cms_purchase_order_items:[]};
  const items={cms_users:[{role:'admin',user_id:'staff',enabled:true,display_name:'Conta Teste'}],
    cms_sales:[{id:'00000000-0000-4000-8000-000000000001',sold_on:new Date().toISOString().slice(0,10),
      product_id:'demo',quantity:1,net_revenue:1000,vat_amount:230,gross_profit:400,payment_status:'paid'}],
    cms_products:[product],cms_categories:[{id:'vehicles',name:'Veículos'}],
    cms_settings:[{id:'business',data:{name:'Luzion',brand:'Luzion'}}],
    cms_partners:[{id:'factory',name:'Fornecedor Alfa',private_data:{currency:'EUR'}}],
    cms_supplier_models:[
      {id:'model',supplier_id:'factory',product_id:'demo',currency:'EUR',category:'Microcarros',reference:'X1',name:'Modelo A',active:true,options:{},price:500},
      {id:'pickup',supplier_id:'factory',currency:'EUR',category:'Veículos comerciais',reference:'X2',name:'Modelo B',active:true,
        image:'pickup.jpg',images:['pickup-side.jpg'],options:{interior:['Beige'],roof:['Body colour'],wheels:['Black'],
          examples:[{image:'pickup-sim.png',label:'Simulação de cor',kind:'visualisation'}]},price:null}
    ],
    cms_supplier_option_groups:[{id:'exterior',supplier_id:'factory',name:'Cor exterior',slot:'exterior',multiple:false}],
    cms_supplier_options:[{id:'paint-23',supplier_id:'factory',group_id:'exterior',reference:'23',name:'Vermelho metalizado',
      surcharge:0,active:true,all_models:false,image:'reference-23.jpg'}],
    cms_supplier_option_models:[{supplier_id:'factory',option_id:'paint-23',model_id:'pickup',enabled:true}],
    cms_supplier_parts:[{id:'door-panel',supplier_id:'factory',reference:'SQ4-2',name:'Painel da porta',category:'Carroçaria',price:39.38,
      retail_price:118.14,stock:0,active:true},{id:'other-part',supplier_id:'factory',reference:'PICKUP-1',name:'Peça do pickup',category:'Carroçaria',stock:0,active:true}],
    cms_supplier_part_models:[{supplier_id:'factory',part_id:'door-panel',model_id:'model'},{supplier_id:'factory',part_id:'other-part',model_id:'pickup'}],
    cms_purchase_orders:[order,draft],cms_purchase_order_items:[{order_id:'order',position:1,model_id:'model',quantity:2,unit_price:500,configuration:{},
      snapshot:{model:'Modelo A',product_id:'demo',colour_name:'Branco'}}],cms_received_vehicles:[]};
  const snapshot={gross:1230,net:1000,profit:400,units:1,pendingSales:0,activeLeads:0,newLeads:0,converted:0,
    stock:3,pendingOrders:0,affiliateSales:0,commissions:0,daily:[],pipeline:{},models:[],sources:[],affiliates:[],deliveries:[],tasks:[],activity:[]};
  const ok=data=>Promise.resolve({data,error:null});
  const auth={
    getUser:()=>ok({user}),
    getSession:()=>ok({session:user?{access_token:'isolated-browser-token'}:null}),
    signInWithPassword:async ({email,password})=>{
      if(password!=='correct-demo-password')return {data:null,error:{message:'Credenciais inválidas'}};
      const role=email.match(/^role-([a-z_]+)@/)?.[1];
      if(role)items.cms_users=[{role,user_id:'staff',enabled:true,display_name:'Sessão '+role}];
      user={id:email.startsWith('pending')?'pending':'staff',email};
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
      let records=items[table] || [], single=false, error=null, head=false;
      const builder={
        select(_columns,options){head=!!options?.head;return this;},
        eq(key,value){
          if(Array.isArray(records) && records.some(record=>key in record))records=records.filter(record=>record[key]===value);
          return this;
        },
        order(column){if(table==='cms_users' && column==='id')error={message:'column cms_users.id does not exist'};return this;},lte(){return this;},gte(){return this;},
        update(values){if(table==='cms_products'){window.updatedPrice=values;Object.assign(product,values);}return this;},
        upsert(values){
          if(table!=='cms_sales_goals')throw Error('Tabela inesperada');
          items.cms_sales_goals=[values];return this;
        },
        is(key,value){if(table==='cms_purchase_orders' && value===null)records=records.filter(record=>record[key]==null);return this;},
        not(key,operation,value){if(table==='cms_purchase_orders' && operation==='is' && value===null)records=records.filter(record=>record[key]!=null);return this;},
        limit(){return this;},range(){return this;},
        in(key,values){records=records.filter(record=>values.includes(record[key]));return this;},
        ilike(key,value){if(Array.isArray(records))records=records.filter(record=>String(record[key]).toLowerCase().includes(value.slice(1,-1).toLowerCase()));return this;},
        maybeSingle(){single=true;return this;},
        single(){single=true;return this;},
        then(resolve){resolve({data:head?null:single?records[0] || null:records,error,count:records.length});}
      };
      return builder;
    },
    rpc(name,args){
      if(name==='cms_search_referral_leads' && args?.p_search==='Ana')return ok({total:1,items:[{
        id:'lead',name:'Ana Exemplo',phone:'+351910000000',source:'whatsapp',status:'new',location_zone:'Braga',
        has_unread_team_reply:true,qualification_summary:'Quer conhecer o SQ4.',...window.martaLeadUpdates
      }]});
      if(['cms_whatsapp_conversation_status','cms_shared_conversation_status'].includes(name))return ok({paused:true,followUp:false,canOperate:true});
      if(name==='cms_customer_reply_notifications')return ok({martaTotal:0,teamTotal:0,items:[]});
      if(name==='cms_set_purchase_order_deleted'){
        const target=items.cms_purchase_orders.find(item=>item.id===args.p_id);
        target.deleted_at=args.p_deleted?'2026-12-04T12:00:00Z':null;
        target.version++;
        return ok(null);
      }
      if(name==='cms_receive_purchase_order'){
        window.lastReceipt=args;
        const entry=args.p_entry;
        items.cms_received_vehicles.push(...entry.serials.map(serial=>({serial,position:entry.position,storage_location:entry.location,
          received_configuration:{model:'Modelo A',colour:entry.colour,reason:entry.reason}})));
        order.version++;
        return ok(null);
      }
      return ok(({cms_admin_overview:snapshot,cms_admin_channels:['website'],cms_search_referral_leads:{items:[],total:0},
        cms_contact_day:{active:0,total:0,due:0,today:0,testDrives:0,pipeline:{},tasks:[],agenda:[],cards:[]},
        cms_sales_breakdown:{...snapshot,partnerOptions:[],byProduct:[],byChannel:[],byEmployee:[],financing:{}},
        cms_partner_performance:{affiliates:[],codes:[],daily:[],performance:[],affiliatePerformance:[],campaignPerformance:[],productPerformance:[],conversions:[],payouts:[],sources:[],previous:{},partnerRanking:[]},
        cms_low_stock_count:0,cms_find_products:{items:[product],total:1},cms_catalogue_metrics:{products:[]}})[name] ?? []);
    }
  })};
}

test('admin shell, login, search and order steps work on desktop and a narrow mobile viewport', {skip:!chrome,timeout:60000}, async()=>{
  const mime={'.mjs':'text/javascript','.js':'text/javascript','.html':'text/html','.css':'text/css','.avif':'image/avif','.svg':'image/svg+xml'};
  let sharedConversationReads=0;
  const server=createServer(async(req,res)=>{
    const pathname=new URL(req.url,'http://localhost').pathname;
    if(pathname==='/admin/sales-leads/lead/conversation'){
      assert.equal(req.headers.authorization,'Bearer isolated-browser-token');
      sharedConversationReads++;res.setHeader('content-type','application/json');
      return res.end(JSON.stringify({revision:String(sharedConversationReads),canOperate:false,messages:[
        {author:'customer',body:'Mensagem partilhada '+sharedConversationReads,at:'2026-12-21T12:00:00Z'}
      ]}));
    }
    if(pathname==='/admin/config.json'){res.setHeader('content-type','application/json');return res.end('{}');}
    if(pathname==='/admin/supabase.js'){res.setHeader('content-type','text/javascript');return res.end('('+authFixture.toString()+')();');}
    const relative=pathname.startsWith('/assets/')?pathname.slice(1):
      pathname==='/admin/procurement-excel.js'?'node_modules/exceljs/dist/exceljs.min.js':
      pathname.startsWith('/admin/admin.') || pathname.startsWith('/admin/chunks/')?'.vercel-static'+pathname:'cms/admin.html';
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
    const [page]=await (await fetch(origin+'/json/list')).json();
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
    const checkLayout=async name=>{
      for(const width of [360,768,1024,1440]){
        await viewport(width,900);
        const overflow=await run('document.documentElement.scrollWidth>innerWidth ? [...document.querySelectorAll("body *")].filter(el=>el.getBoundingClientRect().right>innerWidth).slice(0,6).map(el=>el.tagName+"."+el.className+" "+el.getBoundingClientRect().right) : null');
        assert.equal(overflow,null,name+' · '+width+' '+overflow);
        if(name==='contactos' && width>=768){
          const extra=await run('document.querySelector(".lead-table").scrollWidth-document.querySelector(".lead-table").clientWidth');
          assert.ok(extra<=1,'Colunas predefinidas em '+width+'px excedem a tabela em '+extra+'px');
        }
        if(process.env.CRM_SCREENSHOTS){
          const dir=resolve(root,'.vercel/crm-tests');
          await mkdir(dir,{recursive:true});
          const shot=await send('Page.captureScreenshot',{format:'png'});
          await writeFile(join(dir,name+'-'+width+'.png'),Buffer.from(shot.data,'base64'));
        }
      }
    };
    await send('Runtime.enable');
    await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:profile});
    async function readDownload(prefix){
      for(let attempt=0;attempt<55;attempt++){
        const name=(await readdir(profile)).find(f=>f.startsWith(prefix)&&f.endsWith('.xlsx'));
        if(name){
          const workbook=new Excel.Workbook();
          await workbook.xlsx.readFile(join(profile,name));
          return workbook;
        }
        await new Promise(resolve=>setTimeout(resolve,80));
      }
      assert.fail('Falta o Excel '+prefix+' '+await run('document.querySelector("#feedback")?.textContent'));
    }
    await viewport(1440,900);
    const url='http://127.0.0.1:'+server.address().port+'/admin/login/';
    assert.match(await (await fetch(url)).text(),/id="auth-content"/);
    const navigation=await send('Page.navigate',{url});
    assert.equal(navigation.errorText,undefined);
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
    assert.equal(await run('document.querySelector("#auth-screen").hidden'),true);
    assert.equal(await run('document.querySelector("#navigation button[aria-current=page]").dataset.area'),'Início');
    await checkLayout('inicio');
    await click('[data-area="Definições"]');
    await waitFor('Boolean(document.querySelector(".settings-layout"))');
    await checkLayout('definicoes');
    await value('#main input[type=search]','Horário');
    assert.ok(await run('document.querySelector(".settings-layout h2").textContent.includes("Horário")'));
    await value('#main input[type=search]','Marta');
    await run('[...document.querySelectorAll("#settings-sections button")].find(el=>!el.hidden&&el.textContent.includes("Aprendizagem")).click()');
    await waitFor('document.querySelector(".learning-review")?.textContent.includes("Não há intervenções")');
    await run('history.back()');
    await waitFor('Boolean(document.querySelector(".settings-layout"))');
    await click('[data-area="Clientes e vendas"]');
    await waitFor('document.querySelector("#main").textContent.includes("Sem contactos para os filtros atuais.")');
    await value('#main input[type=search]','Ana');
    await waitFor('Boolean(document.querySelector(".lead-table .needs-attention .contact-links"))');
    await checkLayout('contactos');
    await run(`window.martaLeadUpdates={location_zone:'Vila Verde',payment_preference:'finance'};window.dispatchEvent(new Event('focus'))`);
    await waitFor('document.querySelector(".lead-table")?.textContent.includes("Vila Verde")&&document.querySelector(".lead-table")?.textContent.includes("Financiamento")');
    assert.equal(await run('document.querySelector("#main input[type=search]").value'),'Ana');
    assert.equal(await run('document.querySelectorAll(".lead-table [data-lead-id]").length'),1);
    await click('.lead-table .lead-preview');
    await waitFor('document.querySelector("#admin-dialog[open]")?.textContent.includes("Retomar a Marta")');
    assert.ok(await run('document.querySelector("#admin-dialog").textContent.includes("Quer conhecer o SQ4.")'));
    await click('#admin-dialog .appointment-editor summary');
    await waitFor('Boolean(document.querySelector("#admin-dialog .appointment-editor input[type=date]"))');
    await checkLayout('agenda');
    await click('#admin-dialog [aria-label="Fechar painel"]');
    await click('.lead-inline-trigger');
    await waitFor('document.querySelector(".lead-inline-preview__messages")?.textContent.includes("Mensagem partilhada 1")');
    await waitFor('document.querySelector(".lead-inline-preview__messages")?.textContent.includes("Mensagem partilhada 2")');
    assert.equal(await run('[...document.querySelectorAll(".lead-inline-preview button")].find(b=>b.textContent==="Assumir conversa").hidden'),true);
    await viewport(360,900);
    assert.equal(await run('document.documentElement.scrollWidth>innerWidth'),false);
    await run('[...document.querySelectorAll(".lead-inline-preview button")].find(b=>b.textContent==="Fechar preview").click()');
    await viewport(1440,900);
    await click('.lead-quick-filters button:first-child');
    await waitFor('document.querySelector("#main").textContent.includes("Sem contactos para os filtros atuais.")');
    await run('[...document.querySelectorAll(".contact-controls .crm-segmented button")].find(b=>b.textContent==="Kanban").click()');
    await value('#main input[type=search]','Ana');
    await waitFor('document.querySelector(".lead-board")?.textContent.includes("Ana Exemplo")');
    await run('[...document.querySelectorAll(".contact-controls .crm-segmented button")].find(b=>b.textContent==="Lista").click()');
    await waitFor('Boolean(document.querySelector(".lead-table .contact-links"))');
    await click('.page-header button.primary');
    await waitFor('location.search.includes("contacto=novo")&&document.querySelector("#main textarea")!==null');
    await click('#main .back-button');
    await waitFor('Boolean(document.querySelector(".lead-table .contact-links"))');
    assert.equal(await run('document.querySelector("#main input[type=search]").value'),'Ana');
    await run('[...document.querySelectorAll("#main .workspace-tabs button")].find(b=>b.textContent==="Vendas").click()');
    await waitFor('document.querySelector("#main").textContent.includes("Ver venda")');
    await run('[...document.querySelectorAll("#main tbody button")].find(b=>b.textContent==="Ver venda").click()');
    await waitFor('location.search.includes("venda=00000000")&&document.querySelector("#main").textContent.includes("Condições da venda")');
    await run('history.back()');
    await waitFor('document.querySelector("#main").textContent.includes("Ver venda")');
    await run('history.forward()');
    await waitFor('document.querySelector("#main").textContent.includes("Condições da venda")');
    await click('[data-area=Produtos]');
    await waitFor('Boolean(document.querySelector("#main .card-menu"))');
    await click('[aria-controls=catalog-filters]');
    assert.equal(await run('document.querySelector("#catalog-filters").hidden'),false);
    await click('[aria-controls=catalog-filters]');
    await checkLayout('produtos');
    await click('.stock-card .table-actions button.primary');
    await waitFor('Boolean(document.querySelector("#admin-dialog[open] .price-editor"))');
    await checkLayout('editor');
    await run(`(()=>{const label=[...document.querySelectorAll('#admin-dialog label')].find(item=>item.firstChild?.textContent==='Preço sem IVA (€)');
      const input=label.querySelector('input');input.value='1000';input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await waitFor('document.querySelector("#admin-dialog output").textContent.includes("1230,00")');
    await click('#admin-dialog .price-editor button[type=submit]');
    await waitFor('!document.querySelector("#admin-dialog").open');
    assert.equal(await run('window.updatedPrice.price'),1230);
    await click('[data-area=Stock]');
    await waitFor('Boolean(document.querySelector("#main .workspace-tabs"))');
    await checkLayout('stock');
    await click('.page-header .lz-module-action');
    const inventory=await readDownload('Luzion_Inventario_');
    assert.ok(inventory.worksheets.some(sheet=>JSON.stringify(sheet.getSheetValues()).includes('Veículo Alfa')));
    await run('[...document.querySelectorAll("#main .workspace-tabs button")].find(button=>button.textContent==="Peças").click()');
    await waitFor('document.querySelector("#main").textContent.includes("SQ4-2")');
    await waitFor('document.querySelector("#main").textContent.includes("145,31")');
    await run(`(()=>{const label=[...document.querySelectorAll('#main label')].find(item=>item.firstChild?.textContent==='Modelo compatível');
      const select=label.querySelector('select');select.value='model';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    assert.equal(await run('document.querySelector("#main").textContent.includes("PICKUP-1")'),false);
    assert.ok(await run('document.querySelector("#main").textContent.includes("SQ4-2")'));
    for(const [name,target,file] of [
      ['Parceiros','.partner-overview','parceiros'],['Relatórios','.report-goal','relatorios'],
      ['Encomendas','.lz-order-stages','encomendas']
    ]){
      await click('#navigation [data-area="'+name+'"]');
      await waitFor('Boolean(document.querySelector("#main '+target+'"))');
      await checkLayout(file);
      if(file==='relatorios'){
        await click('.report-goal summary');
        await value('.report-goal input','12');
        await click('.report-goal button[type=submit]');
        await waitFor('document.querySelector(".report-goal").textContent.includes("Meta guardada.")');
        await click('.report-export summary');
        await click('.report-export button');
        const report=await readDownload('Luzion_Relatorio_');
        const indicators=new Map(report.getWorksheet('Resumo').getSheetValues().filter(Boolean).map(row=>row.slice(1)));
        assert.equal(indicators.get('Meta mensal'),12);
        assert.equal(indicators.get('Receita com IVA'),1230);
        const pdf=await send('Page.printToPDF',{printBackground:true});
        assert.equal(Buffer.from(pdf.data,'base64').subarray(0,5).toString(),'%PDF-');
      }
    }
    assert.deepEqual(await run('[...document.querySelectorAll(".crm-order-metrics strong")].map(el=>el.textContent)'),['1','1','0','2']);
    await click('[data-area="Início"]');
    await waitFor('Boolean(document.querySelector(".dashboard-metrics"))');
    await click('#sidebar-toggle');
    assert.equal(await run('document.documentElement.dataset.sidebar'),'collapsed');
    assert.equal(await run('document.documentElement.dataset.theme'),'dark');
    await click('#theme-toggle');
    assert.equal(await run('document.documentElement.dataset.theme'),'light');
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
    await waitFor('getComputedStyle(document.querySelector("#mobile-navigation")).display!=="none"');
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
    await click('#mobile-navigation [aria-controls="navigation-drawer"]');
    await waitFor('document.querySelector("#navigation-drawer").open');
    await click('[data-area=Encomendas]');
    await waitFor('!document.querySelector("#navigation-drawer").open');
    await click('#quick-create');
    await run('[...document.querySelectorAll(".command-results button")].find(button=>button.textContent==="Nova encomenda").click()');
    await waitFor('document.querySelector(".order-steps")');
    const changeOrderField=(label,value)=>run(`(()=>{const label=[...document.querySelectorAll('#main label')].find(item=>item.firstChild?.textContent===${JSON.stringify(label)});
      const input=label.querySelector('input,textarea');input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await waitFor('document.querySelector("[data-container-allocation]")?.textContent.includes("transporte faturado")');
    assert.ok(await run('[...document.querySelectorAll("#main label")].find(label=>label.textContent.startsWith("Taxa de câmbio")).hidden'));
    await changeOrderField('Meta de veículos','14');
    await changeOrderField('Transporte faturado — total (EUR)','1400');
    await changeOrderField('Contentor e descarga pagos à parte — total (EUR)','140');
    await waitFor('document.querySelector("[data-container-allocation]").textContent.includes("14 veículos = 110,00")');
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
    await changeOrderField('Moeda (código ISO)','USD');
    await changeOrderField('Taxa de câmbio (EUR por 1 USD)','0.5');
    await waitFor('document.querySelector("[data-container-allocation]").textContent.includes("14 veículos = 60,00")');
    await changeOrderField('Moeda (código ISO)','EUR');
    await click('.order-steps button:nth-child(2)');
    await run('[...document.querySelectorAll("#main button")].find(button=>button.textContent==="+ Adicionar veículo").click()');
    await waitFor('Boolean(document.querySelector("[data-model-pick]"))');
    await run('(()=>{const pick=document.querySelector("[data-model-pick]");pick.value="model";pick.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.ok(await run('[...document.querySelector("[data-model-pick]").options].some(option=>option.value==="pickup")'));
    await waitFor('document.querySelector("[data-container-allocation]").textContent.includes("1 veículo =")');
    await click('.order-steps button:nth-child(3)');
    await waitFor('document.querySelector("#main").innerText.includes("Rever configurações e quantidades")');
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
    await run('window.confirm=()=>true');
    await click('#mobile-navigation [aria-controls="navigation-drawer"]');
    await waitFor('document.querySelector("#navigation-drawer").open');
    await click('[data-area=Encomendas]');
    await waitFor('[...document.querySelectorAll("#main button")].some(button=>button.textContent==="Dar entrada")');
    await run('[...document.querySelectorAll("#main button")].find(button=>button.textContent==="Dar entrada").click()');
    await waitFor('document.querySelector("#main textarea[required]")');
    await value('#main textarea[required]','test-vin-01');
    await run('[...document.querySelectorAll("#main summary")].find(item=>item.textContent==="Corrigir detalhes do que chegou").click()');
    await changeOrderField('Cor exterior recebida','Azul');
    await changeOrderField('Motivo da diferença','Cor trocada');
    await run('[...document.querySelectorAll("#main button[type=submit]")].find(button=>button.textContent==="Dar entrada dos veículos").click()');
    await waitFor('document.querySelector("#main").textContent.includes("TEST-VIN-01")');
    assert.equal(await run('window.lastReceipt.p_entry.colour'),'Azul');
    assert.equal(await run('window.lastReceipt.p_entry.reason'),'Cor trocada');
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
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
    await click('#navigation-toggle');
    await waitFor('document.querySelector("#navigation-drawer").open');
    await click('[data-area=Encomendas]');
    await waitFor('document.querySelector("#main").textContent.includes("LUZ-PO-002")');
    const orderAction=label=>run(`([...document.querySelectorAll('#main button')].find(button=>button.textContent===${JSON.stringify(label)})).click()`);
    assert.equal(await run('[...document.querySelectorAll("#main button")].filter(button=>button.textContent==="Eliminar").length'),1);
    await orderAction('Eliminar');
    await waitFor('!document.querySelector("#main").textContent.includes("LUZ-PO-002")');
    await orderAction('Eliminadas');
    await waitFor('document.querySelector("#main").textContent.includes("Restaurar")');
    assert.equal(await run('document.querySelector("#main").textContent.includes("LUZ-PO-001")'),false);
    await orderAction('Restaurar');
    await waitFor('document.querySelector("#main").textContent.includes("Não existem encomendas eliminadas")');
    await orderAction('Eliminadas');
    await waitFor('document.querySelector("#main").textContent.includes("LUZ-PO-002")');
    await run('[...document.querySelectorAll("#main tr")].find(row=>row.textContent.includes("LUZ-PO-002")).querySelector("button").click()');
    await waitFor('document.querySelector("#order-checklist-help")');
    assert.ok(await run('[...document.querySelectorAll("#main button")].find(button=>button.textContent==="Descarregar folha de conferência (.xlsx)").disabled'));
    await viewport(1440,900);
    await click('[data-area="Stock"]');
    await waitFor('Boolean(document.querySelector("#main .workspace-tabs"))');
    await run('[...document.querySelectorAll("#main .workspace-tabs button")].find(button=>button.textContent==="Peças").click()');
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
    await waitFor('Boolean(document.querySelector(".order-steps"))');
    await click('.order-steps button:nth-child(2)');
    assert.equal(await run('document.querySelector("[data-model-pick]").value'),'pickup');
    assert.equal(await run('document.querySelector("[data-option-control=exterior]").value'),'paint-23');
    await changeOrderField('Preço por unidade','1234');
    await click('.order-steps button:nth-child(3)');
    await waitFor('[...document.querySelectorAll("#main td")].some(item=>item.textContent==="Vermelho metalizado")');
    assert.ok(await run('document.querySelector("#main").textContent.includes("1234,00")'));
    await click('#account-role');
    await run('window.confirm=()=>true');
    await click('#logout');
    await waitFor('document.querySelector("#admin-shell").hidden');
    for(const role of ['super','manager','commercial','editor','analyst','affiliate_manager','finance_manager']) {
      await waitFor('Boolean(document.querySelector("#auth-content input[type=password]"))');
      await value('#auth-content input[type=email]','role-'+role+'@example.invalid');
      await value('#auth-content input[type=password]','correct-demo-password');
      await click('#auth-content button[type=submit]');
      await waitFor('!document.querySelector("#admin-shell").hidden');
      assert.ok((await run('document.querySelector("#account-role").getAttribute("aria-label")')).endsWith('Sessão '+role));
      const byRole={
        super:['Início','Clientes e vendas','Encomendas','Produtos','Stock','Parceiros','Relatórios','Definições'],
        manager:['Início','Clientes e vendas','Produtos','Stock','Parceiros','Relatórios','Definições'],
        commercial:['Início','Clientes e vendas','Produtos'],editor:['Início','Produtos','Definições'],
        analyst:['Início','Relatórios'],affiliate_manager:['Início','Parceiros'],finance_manager:['Início','Parceiros']
      };
      assert.deepEqual(await run('[...document.querySelectorAll("#navigation [data-area]")].map(b=>b.dataset.area)'),byRole[role],role);
      await waitFor('!document.querySelector("#main").hasAttribute("aria-busy")');
      assert.equal(await run('document.querySelector("#main").textContent.includes("Não foi possível abrir esta área.")'),false,role);
      if(role==='manager'){
        await click('#global-search');
        await value('#admin-dialog input','Fornecedor Alfa');
        await waitFor('document.querySelector("#admin-dialog").textContent.includes("Sem resultados.")');
        await value('#admin-dialog input','Produtos');
        await run('document.querySelector("#admin-dialog input").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}))');
        await waitFor('Boolean(document.querySelector("#main .card-menu"))');
      }
      await click('#account-role');
      await click('#logout');
      await waitFor('document.querySelector("#admin-shell").hidden');
    }
    assert.deepEqual(errors,[]);
  } finally {
    socket?.close();
    if(browser && browser.exitCode===null){browser.kill();await once(browser,'close').catch(()=>{});}
    server.close();
    if(profile.startsWith(temp+sep+'luzion-admin-test-'))await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100}).catch(()=>{});
  }
});

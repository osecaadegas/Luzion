const euro=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
const days=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'});
const date=offset=>days.format(new Date(Date.now()+offset*86400000));
const amount=value=>value==null?'—':euro.format(value);
const statuses={active:'Ativo',inactive:'Inativo',archived:'Arquivado',pending:'Pendente',review:'Em validação',approved:'Aprovada',
  scheduled:'Agendada',paid:'Paga',rejected:'Rejeitada',reversed:'Revertida'};

export async function uploadCommercialPdf(db,group,id,file,label) {
  if(!file || file.type!=='application/pdf' || file.size>10*1024*1024) throw Error('Escolha um PDF até 10 MB.');
  const path=group+'/'+id+'/'+crypto.randomUUID()+'.pdf';
  const uploaded=await db.storage.from('luzion-commercial-documents').upload(path,file,{contentType:'application/pdf'});
  if(uploaded.error) throw uploaded.error;
  const saved=await db.rpc('cms_save_commercial_document',{p_id:id,p_path:path,p_label:label});
  if(saved.error) throw saved.error;
}

export function createReferralAdmin(ui) {
  const {db,query,main,heading,field,element,button,panel,submitButton,toolbar,makeTable,row,done,downloadCsv,role,publicOrigin,showLeads}=ui;
  const rpc=(name,input)=>query(db.rpc(name,input));
  const canEdit=()=>['admin','super','affiliate_manager'].includes(role());
  const canPay=()=>['admin','super','finance_manager'].includes(role());
  const option=(records,empty)=>({'':empty,...Object.fromEntries(records.map(item=>[item.id,item.name]))});
  const num=input=>input.value===''?null:Number(input.value);

  async function createLink() {
    if(!canEdit())throw new Error('A sua conta não pode criar ligações de parceiro.');
    heading('Criar link de parceiro','Escolha o parceiro, o destino e a comissão. A ligação fica pronta após guardar.');
    const report=await rpc('cms_affiliate_report',{p_start:date(0),p_end:date(0),p_affiliate:null});
    const partners=report.affiliates || [];
    const codes=[...(report.codes || [])].sort((a,b)=>String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
    const form=panel('Nova ligação de referência');form.classList.add('referral-quick-form');
    const affiliate=field(form,'Parceiro','','text',{'':'Selecione um parceiro',
      ...Object.fromEntries(partners.filter(item=>item.enabled).map(item=>[item.id,item.name])),__new__:'Criar novo parceiro'});
    affiliate.required=true;
    const newPartner=element('div',null,form);newPartner.className='referral-new-partner';
    const name=field(newPartner,'Nome do novo parceiro');name.maxLength=150;
    const email=field(newPartner,'Email para entrar no portal','','email');email.maxLength=254;
    const destination=field(form,'Destino','/produtos/','text',{'/produtos/':'Catálogo de produtos','/':'Página inicial',custom:'Outra página do site'});
    const custom=field(form,'Endereço da página','/','text');custom.placeholder='/produtos/';
    const code=field(form,'Código sugerido');code.required=true;code.maxLength=40;
    const codeError=element('small',null,code.parentElement);codeError.className='form-error';codeError.setAttribute('role','alert');codeError.hidden=true;
    const rate=field(form,'Comissão por unidade (€)','','number');rate.required=true;rate.min='0';rate.step='.01';
    const rateHelp=element('small','Pode usar a comissão de uma ligação anterior deste parceiro ou indicar outro valor.',rate.parentElement);
    rateHelp.className='section-note';
    const suggest=value=>'LZ-'+String(value || 'PARCEIRO').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
      .toUpperCase().replace(/[^A-Z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,20)+'-'+crypto.randomUUID().slice(0,4).toUpperCase();
    let editedCode=false;
    code.oninput=()=>{editedCode=true;codeError.hidden=true;};
    const update=()=>{
      const creating=affiliate.value==='__new__';
      newPartner.hidden=!creating;name.required=creating;email.required=creating;
      custom.parentElement.hidden=destination.value!=='custom';custom.required=destination.value==='custom';
      if(!editedCode)code.value=suggest(creating?name.value:partners.find(item=>item.id===affiliate.value)?.name);
      const previous=codes.find(item=>item.affiliate_id===affiliate.value);
      if(previous && !rate.value)rate.value=previous.rate;
    };
    affiliate.onchange=update;name.oninput=()=>{if(!editedCode)code.value=suggest(name.value);};
    destination.onchange=update;update();
    const advanced=element('details',null,form);advanced.className='referral-advanced';
    element('summary','Mais condições e regras de comissão',advanced);
    element('p','Depois de criar a ligação, abra o código na lista de parceiros para configurar campanhas, produtos elegíveis, escalões ou datas.',advanced);
    submitButton(form,'Criar link de parceiro',async()=>{
      codeError.hidden=true;
      const finalCode=code.value.trim().toUpperCase();
      const path=destination.value==='custom'?custom.value.trim():destination.value;
      if(!/^[A-Z0-9][A-Z0-9-]{2,39}$/.test(finalCode)) {
        codeError.textContent='Use 3 a 40 letras, números ou hífenes.';codeError.hidden=false;code.focus();return;
      }
      if(!/^\/([a-z0-9][a-z0-9-]*\/){0,12}$/.test(path) || /^\/(admin|api|assets|account|parceiros|r|media)(\/|$)/.test(path)) {
        custom.parentElement.hidden=false;custom.setCustomValidity('Escolha um endereço público do site, terminado em /.');
        custom.reportValidity();custom.setCustomValidity('');return;
      }
      let partnerId=affiliate.value;
      if(partnerId==='__new__') {
        partnerId=await rpc('cms_save_affiliate',{p_id:null,p_name:name.value.trim(),p_email:email.value.trim(),p_enabled:true});
        const created={id:partnerId,name:name.value.trim(),email:email.value.trim(),enabled:true};
        partners.push(created);element('option',created.name,affiliate).value=partnerId;
        affiliate.value=partnerId;newPartner.hidden=true;
      }
      try {
        await rpc('cms_save_referral_code',{p_id:null,p_values:{affiliate_id:partnerId,code:finalCode,destination:path,
          platform:'',rate:num(rate),window_days:90,starts_on:date(0),status:'active',notes:''}});
      } catch(error) {
        codeError.textContent=/unique|duplicate|cms_referral_codes_code_key/i.test(error.message)?
          'Este código já existe. Escolha outro e volte a guardar.':error.message;
        codeError.hidden=false;code.focus();return;
      }
      done('Link de parceiro criado.');
      heading('Link de parceiro criado');
      const result=panel('Pronto a partilhar');result.classList.add('referral-link-result');
      const url=new URL('/r/'+encodeURIComponent(finalCode),publicOrigin).href;
      element('p',partners.find(item=>item.id===partnerId)?.name || 'Parceiro',result);
      const address=element('output',url,result);address.setAttribute('aria-label','Ligação de parceiro');
      const actions=toolbar(result);
      button('Copiar link',actions,async()=>{await navigator.clipboard.writeText(url);done('Link copiado.');},true);
      button('Copiar código',actions,async()=>{await navigator.clipboard.writeText(finalCode);done('Código copiado.');});
      button('Voltar a parceiros',actions,dashboard);
    });
  }

  async function dashboard() {
    heading('Referências e parceiros','Acompanhe os contactos confirmados, vendas e comissões por parceiro.');
    const commands=toolbar();
    const filters=toolbar();
    const preset=field(filters,'Período','30','text',{today:'Hoje',yesterday:'Ontem',7:'Últimos 7 dias',30:'Últimos 30 dias',
      month:'Este mês',previous:'Mês anterior',year:'Este ano',custom:'Personalizado'});
    const from=field(filters,'De',date(-29),'date'),to=field(filters,'Até',date(0),'date');
    const filter=field(filters,'Parceiro','','text',{'':'Todos os parceiros'});
    const status=element('p',null,main);status.setAttribute('role','status');
    const body=element('div',null,main);let request=0,busy=false,previousData='',latest,selectedCode='',selectedMetric='clicks',view='performance';
    const selections=new Set();
    if(canEdit()) {
      button('Criar link de parceiro',commands,createLink,true);
      button('Adicionar parceiro',commands,()=>affiliateForm());
    }
    const selectPreset=()=>{
      const current=date(0);
      if(preset.value==='custom')return;
      if(preset.value==='previous') {
        const [year,month]=current.split('-').map(Number);
        from.value=new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,10);
        to.value=new Date(Date.UTC(year,month-1,0)).toISOString().slice(0,10);
      } else {
        to.value=preset.value==='yesterday'?date(-1):current;
        from.value=({today:current,yesterday:date(-1),month:current.slice(0,7)+'-01',year:current.slice(0,4)+'-01-01'})[preset.value]
          || date(1-Number(preset.value));
      }
    };
    preset.onchange=()=>{selectPreset();return refresh();};
    from.onchange=to.onchange=()=>{preset.value='custom';return refresh();};
    filter.onchange=()=>{selections.clear();selectedCode='';return refresh();};
    button('Atualizar',commands,()=>refresh());

    async function refresh(poll=false) {
      if(poll && (busy || document.hidden || !navigator.onLine || !body.isConnected || selections.size || body.contains(document.activeElement))) return;
      if(!from.value || !to.value || from.value>to.value) {status.textContent='Escolha datas válidas.';return;}
      const id=++request;busy=true;
      if(!poll) status.textContent='A carregar…';
      try {
        const data=await rpc('cms_affiliate_report',{p_start:from.value,p_end:to.value,p_affiliate:filter.value || null});
        if(id!==request || !body.isConnected) return;
        if(!filter.value) {
          filter.replaceChildren();
          for(const [key,name] of Object.entries(option(data.affiliates,'Todos os parceiros')))element('option',name,filter).value=key;
        }
        const stamp=JSON.stringify(data);
        if(!poll || previousData!==stamp) {latest=data;render(data);previousData=stamp;}
        status.textContent='Atualizado às '+new Date().toLocaleTimeString('pt-PT',{timeZone:'Europe/Lisbon'});
      }catch(error){if(id===request) status.textContent=error.message;}
      finally{if(id===request)busy=false;}
    }
    function render(data) {
      body.replaceChildren();
      const nav=element('nav',null,body);nav.className='proc-tabs';nav.setAttribute('aria-label','Áreas de afiliados');
      const panels={};
      const tabs={};
      for(const [key,label] of Object.entries({performance:'Desempenho',partners:'Parceiros e códigos',commissions:'Vendas e comissões',payments:'Pagamentos'})) {
        tabs[key]=button(label,nav,()=>show(key));
        panels[key]=element('div',null,body);
      }
      function show(key) {
        view=key;
        for(const [id,panel] of Object.entries(panels)) {
          panel.hidden=id!==view;
          if(id===view)tabs[id].setAttribute('aria-current','page');
          else tabs[id].removeAttribute('aria-current');
        }
      }
      show(view);
      const metrics=element('section',null,panels.performance);metrics.className='dashboard-metrics';
      const values=[['Parceiros ativos',data.affiliates.filter(item=>item.enabled).length],['Códigos ativos',data.codes.filter(item=>item.status==='active').length],
        ['Visitas por código',data.clicks],['Visitantes únicos',data.visitors],['Contas associadas',data.registrations],
        ['Contactos confirmados',data.leads],['Qualificados',data.qualified],['Pedidos de financiamento',data.finance],
        ['Vendas concluídas',data.sales],['Unidades vendidas',data.units],['Comissões no período',amount(data.periodCommissions)],
        ['Tempo médio até à venda',data.referralToSaleDays==null?'—':data.referralToSaleDays+' dias'],['Comissões pendentes',amount(data.pending)],
        ['Saldo aprovado',amount(data.approved)],['Agendado',amount(data.scheduled)],['Pago acumulado',amount(data.paid)],
        ['Estornos por compensar',amount(data.recoveries)]];
      if(data.revenue!=null)values.push(['Receita com IVA',amount(data.revenueVat)],['Receita sem IVA',amount(data.revenue)],['Lucro bruto',amount(data.gross)],['Contribuição após comissão',amount(data.contribution)]);
      if(data.marketingCost!=null)values.push(['Investimento publicitário',amount(data.marketingCost)],
        ['Contribuição após publicidade',amount(data.contribution-data.marketingCost)],
        ['Custo de aquisição por venda',data.sales?amount(data.marketingCost/data.sales):'—']);
      for(const [label,value] of values) {const tile=element('article',label,metrics);element('strong',value,tile);}
      const history=element('section',null,panels.performance);history.className='panel';element('h2','Evolução e comparação',history);
      element('p',`Período anterior: ${data.previous.clicks} cliques, ${data.previous.leads} contactos e ${data.previous.units} unidades vendidas.`,history);
      const chartLabels={clicks:'Cliques',leads:'Contactos',units:'Unidades vendidas',commissions:'Comissões',
        ...(data.revenue!=null?{revenue:'Receita sem IVA',contribution:'Contribuição'}:{})};
      const metric=field(history,'Métrica',selectedMetric,'text',chartLabels);
      const chart=element('div',null,history);
      function draw() {
        chart.replaceChildren();
        const key=metric.value;
        selectedMetric=key;
        const step=Math.max(1,Math.ceil(data.daily.length/12));
        const groups=[];
        for(let i=0;i<data.daily.length;i+=step) {
          const subset=data.daily.slice(i,i+step);
          groups.push({label:subset[0].day+(subset.length>1?' – '+subset.at(-1).day:''),
            value:subset.reduce((sum,item)=>sum+Number(item[key] || 0),0)});
        }
        const maximum=Math.max(1,...groups.map(item=>Math.abs(item.value)));
        const list=element('ul',null,chart);list.className='analytics-list';
        for(const group of groups) {
          const line=element('li',null,list);element('span',group.label,line);
          const track=element('span',null,line);track.className='analytics-track';track.setAttribute('aria-hidden','true');
          element('span',null,track).style.width=Math.abs(group.value)/maximum*100+'%';
          element('strong',['clicks','leads','units'].includes(key)?group.value:amount(group.value),line);
        }
      }
      metric.onchange=draw;draw();
      const rankings=element('section',null,panels.performance);rankings.className='panel';element('h2','Códigos, campanhas e origens',rankings);
      if(data.affiliatePerformance.length) {
        const ranking=makeTable(['Parceiro','Cliques','Contactos','Unidades vendidas'],rankings);
        for(const item of data.affiliatePerformance)row(ranking,[item.affiliate,item.visits,item.leads,item.units]);
      }
      if(data.performance.length) {
        const performance=makeTable(['Código','Parceiro','Campanha','Visitas','Contactos','Unidades vendidas'],rankings);
        for(const item of data.performance)row(performance,[item.code,item.affiliate,item.campaign,item.visits,item.leads,item.units]);
      }
      if(data.sources.length) {
        const sources=makeTable(['Origem','Cliques'],rankings);
        for(const item of data.sources)row(sources,[item.source,item.visits]);
      }
      if(data.campaignPerformance.length) {
        element('h3','Desempenho por campanha',rankings);
        const campaigns=makeTable(['Campanha','Cliques','Contactos','Unidades vendidas'],rankings);
        for(const item of data.campaignPerformance)row(campaigns,[item.campaign,item.visits,item.leads,item.units]);
      }
      if(data.productPerformance.length) {
        element('h3','Produtos vendidos por parceiro',rankings);
        const products=makeTable(['Produto','Parceiro','Unidades vendidas'],rankings);
        for(const item of data.productPerformance)row(products,[item.product,item.affiliate,item.units]);
      }
      element('h3','Etapas no período',rankings);
      const funnel=makeTable(['Indicador','Total'],rankings);
      for(const [label,value] of [['Visitantes únicos',data.visitors],['Contas associadas',data.registrations],
        ['Contactos confirmados',data.leads],['Contactos qualificados',data.qualified],['Vendas concluídas',data.sales]])row(funnel,[label,value]);
      element('p','Cada indicador usa a data do respetivo evento. A venda pode ocorrer num período posterior ao primeiro acesso.',rankings);

      const people=element('section',null,panels.partners);people.className='panel';element('h2','Parceiros',people);
      if(!data.affiliates.length) element('p','Ainda não existem parceiros.',people);
      for(const item of data.affiliates) {
        const actions=toolbar(people);element('strong',item.name,actions);element('span',item.email,actions);
        if(!item.enabled) element('span','Acesso revogado',actions).className='status-tag';
        button('Ver desempenho',actions,()=>{show('performance');filter.value=item.id;return filter.onchange();});
        if(canEdit())button('Editar',actions,()=>affiliateForm(item));
        if(canEdit() && item.enabled)button('Revogar acesso',actions,async()=>{
          if(!confirm('Revogar o acesso de '+item.name+'? Os códigos deixam de aceitar novas referências.'))return;
          await rpc('cms_revoke_affiliate_access',{p_affiliate:item.id});
          done('Acesso do parceiro revogado.');await refresh();
        });
      }
      const links=element('section',null,panels.partners);links.className='panel';element('h2','Códigos de referência',links);
      const grid=element('div',null,links);grid.className='stock-grid';
      if(canEdit())button('Criar link de parceiro',grid,createLink).className='stock-create';
      if(!data.codes.length)element('p','Ainda não existem códigos nesta seleção.',grid);
      for(const code of data.codes) {
        const card=element('article',null,grid);card.className='stock-card stock-card-body';
        element('h3',code.code,card);element('p',[code.affiliate,code.platform,statuses[code.status]].filter(Boolean).join(' · '),card);
        element('p',amount(code.rate)+' por unidade',card);
        const url=new URL('/r/'+encodeURIComponent(code.code),publicOrigin).href;
        button('Copiar ligação',card,()=>navigator.clipboard.writeText(url).then(()=>done('Ligação copiada.')));
        if(code.status==='active') {
          const qr=element('a','Código QR ↗',card);qr.href='/r/'+encodeURIComponent(code.code)+'/qr.svg';qr.target='_blank';qr.rel='noopener';
        }
        const preview=element('a','Pré-visualizar destino ↗',card);preview.href=code.destination;preview.target='_blank';preview.rel='noopener';
        if(canEdit())button('Editar código',card,()=>codeForm(code));
        if(['admin','super','manager'].includes(role()))button('Ver contactos',card,()=>showLeads(code.code));
        button('Ver vendas',card,()=>{
          selectedCode=code.code;
          selections.clear();
          view='commissions';
          render(data);
          const section=body.querySelector('#referral-sales');
          section.focus();
          section.scrollIntoView({block:'start'});
        });
      }
      const financial=element('section',null,panels.commissions);financial.className='panel';element('h2','Vendas e comissões',financial);
      financial.id='referral-sales';financial.tabIndex=-1;
      const codeFilter=field(financial,'Código',selectedCode,'text',{'':'Todos os códigos',
        ...Object.fromEntries(data.codes.map(item=>[item.code,item.code]))});
      codeFilter.onchange=()=>{selectedCode=codeFilter.value;selections.clear();render(data);body.querySelector('#referral-sales select')?.focus();};
      const conversions=data.conversions.filter(sale=>!selectedCode || sale.code===selectedCode);
      const detailColumns=data.revenue==null?[]:['Receita sem IVA','Custos diretos','Lucro bruto','Contribuição'];
      const headings=['Data','Parceiro','Código','Produto','Unidades',...detailColumns,'Comissão','Estado',...(canPay()?['Ações']:[])];
      if(!conversions.length)element('p','Sem vendas atribuídas nesta seleção.',financial);
      else {
        const list=makeTable(headings,financial);
        for(const sale of conversions) {
          const details=detailColumns.length?[sale.revenue,sale.cost,sale.gross,sale.contribution].map(amount):[];
          const tr=row(list,[sale.date,sale.affiliate,sale.code,sale.product,sale.units,...details,amount(sale.commission),statuses[sale.stage]]);
          if(!canPay())continue;
          const cell=element('td',null,tr);cell.className='table-actions';
          if(['pending','review'].includes(sale.stage)) {
            if(sale.stage==='pending')button('Em validação',cell,()=>review(sale,'review'));
            button('Aprovar',cell,()=>review(sale,'approved'));
            button('Rejeitar',cell,()=>review(sale,'rejected'));
          }
          if(sale.stage==='approved') {
            const check=field(cell,'Selecionar pagamento',selections.has(sale.reference),'checkbox');
            check.onchange=()=>check.checked?selections.add(sale.reference):selections.delete(sale.reference);
          }
          if(sale.units>0 && sale.stage!=='scheduled')button('Registar estorno',cell,()=>adjust(sale));
        }
        if(canPay())button('Agendar pagamento das comissões selecionadas',toolbar(financial),payoutForm);
        button('Exportar CSV',toolbar(financial),()=>downloadCsv('referencias-luzion.csv',
          ['Referência','Parceiro','Código','Produto','Unidades',...detailColumns,'Comissão','Estado','Data'],
          conversions.map(s=>[s.reference,s.affiliate,s.code,s.product,s.units,
            ...(detailColumns.length?[s.revenue,s.cost,s.gross,s.contribution]:[]),s.commission,statuses[s.stage],s.date])));
      }
      const payouts=element('section',null,panels.payments);payouts.className='panel';element('h2','Transferências registadas',payouts);
      if(!data.payouts.length)element('p','Ainda não existem pagamentos.',payouts);
      else {
        const list=makeTable(['Referência','Valor','Estado','Ações'],payouts);
        for(const payment of data.payouts) {
          const tr=row(list,[payment.reference,amount(payment.amount),payment.cancelled_at?'Cancelado':payment.paid_at?'Pago':'Agendado']);
          const cell=element('td',null,tr);
          if(canPay()&&!payment.paid_at&&!payment.cancelled_at)button('Confirmar transferência',cell,async()=>{
            const receipt=prompt('Referência do comprovativo da transferência efetuada');
            if(!receipt?.trim() || !confirm('Confirma que a transferência já foi efetuada?'))return;
            await rpc('cms_confirm_affiliate_payout',{p_id:payment.id,p_receipt:receipt});done('Transferência confirmada.');await refresh();
          });
          if(canPay()&&!payment.cancelled_at)button('Anexar comprovativo em PDF',cell,()=>{
            heading('Anexar comprovativo');
            const form=panel(payment.reference);
            const file=field(form,'Comprovativo da transferência','','file');file.accept='application/pdf';file.required=true;
            submitButton(form,'Guardar comprovativo',async()=>{
              await uploadCommercialPdf(db,'payments',payment.id,file.files[0],payment.reference);done();await dashboard();
            });
          });
          if(canPay()&&!payment.paid_at&&!payment.cancelled_at)button('Cancelar agendamento',cell,async()=>{
            if(!confirm('Cancelar este agendamento e devolver as comissões à lista de pagamentos?'))return;
            await rpc('cms_cancel_affiliate_payout',{p_id:payment.id});done('Agendamento cancelado.');await refresh();
          });
        }
      }
    }
    async function review(sale,state) {
      if(!confirm('Alterar o estado da comissão para «'+statuses[state]+'»?'))return;
      await rpc('cms_review_commission',{p_sale:sale.reference,p_status:state});done();await refresh();
    }
    async function affiliateForm(item) {
      heading(item?'Editar parceiro':'Adicionar parceiro');
      const form=panel('Conta de parceiro');
      const name=field(form,'Nome',item?.name);name.required=true;
      const email=field(form,'Email da conta Google',item?.email,'email');email.required=true;
      const enabled=field(form,'Acesso ativo',item?.enabled ?? true,'checkbox');
      element('p','O parceiro usa este email para entrar no portal. Pode partilhar a ligação do portal após guardar.',form);
      submitButton(form,'Guardar parceiro',async()=>{
        await rpc('cms_save_affiliate',{p_id:item?.id || null,p_name:name.value,p_email:email.value,p_enabled:enabled.checked});
        done('Parceiro guardado.');await dashboard();
      });
    }
    async function codeForm(item) {
      heading(item?'Editar código':'Adicionar código');
      const [products,categories,campaigns]=await Promise.all([
        query(db.from('cms_products').select('id,name').order('name').limit(1000)),
        query(db.from('cms_categories').select('id,name').order('name').limit(500)),
        query(db.from('cms_campaigns').select('id,name,archived').order('name').limit(500))]);
      const form=panel('Ligação e condições');
      const affiliates=latest?.affiliates || [];
      const affiliate=field(form,'Parceiro',item?.affiliate_id || (filter.value || ''),'text',option(affiliates,'Selecione'));affiliate.required=true;
      affiliate.disabled=Boolean(item);
      const code=field(form,'Código',item?.code);code.required=true;code.maxLength=40;
      button('Gerar código',form,()=>{code.value='LZ-'+crypto.randomUUID().slice(0,8).toUpperCase();});
      const campaign=field(form,'Campanha',item?.campaign_id,'text',option(
        campaigns.filter(entry=>!entry.archived || entry.id===item?.campaign_id),'Sem campanha'));
      const platform=field(form,'Plataforma',item?.platform);platform.maxLength=60;
      const route=field(form,'Destino no site',item?.destination || '/produtos/');route.required=true;
      const product=field(form,'Produto elegível',item?.product_id,'text',option(products,'Todos'));
      const category=field(form,'Categoria elegível',item?.category_id,'text',option(categories,'Todas'));
      const rate=field(form,'Comissão por unidade (€)',item?.rate,'number');rate.min='0';rate.step='.01';rate.required=true;
      const discount=field(form,'Desconto ao cliente (€), sujeito a confirmação',item?.discount,'number');discount.min='.01';discount.step='.01';
      const existing=field(form,'Permitir atribuição a clientes existentes',item?.existing_customers ?? false,'checkbox');
      const window=field(form,'Janela de atribuição (dias)',item?.window_days ?? 90,'number');window.min='1';window.max='180';window.required=true;
      const start=field(form,'Ativo desde',item?.starts_on || date(0),'date');start.required=true;
      const end=field(form,'Expira a',item?.ends_on,'date');
      const state=field(form,'Estado',item?.status || 'active','text',{active:'Ativo',inactive:'Inativo',archived:'Arquivado'});
      const notes=field(form,'Notas internas',item?.notes,'textarea');notes.maxLength=1000;
      const overrides=element('div',null,form);element('h3','Comissões por produto',overrides);
      const fields=[];
      const add=(id='',price=null)=>{
        const group=element('div',null,overrides);
        const one=field(group,'Produto',id,'text',option(products,'Selecione'));one.required=true;
        const two=field(group,'Comissão (€)',price,'number');two.min='0';two.step='.01';two.required=true;
        fields.push({one,two,group});button('Remover regra',group,()=>group.remove());
      };
      for(const [id,value] of Object.entries(item?.overrides || {}))add(id,value);
      button('Adicionar regra',form,()=>add());
      const tiers=element('div',null,form);element('h3','Escalões por unidades na mesma venda',tiers);
      const tierFields=[];
      const addTier=(units='',value=null)=>{
        const group=element('div',null,tiers);
        const one=field(group,'A partir de unidades',units,'number');one.min='1';one.max='99999';one.required=true;
        const two=field(group,'Comissão por unidade (€)',value,'number');two.min='0';two.step='.01';two.required=true;
        tierFields.push({one,two,group});button('Remover escalão',group,()=>group.remove());
      };
      for(const [units,value] of Object.entries(item?.tiers || {}))addTier(units,value);
      button('Adicionar escalão',form,()=>addTier());
      submitButton(form,'Guardar código',async()=>{
        const values=fields.filter(rule=>rule.group.isConnected);
        const levels=tierFields.filter(rule=>rule.group.isConnected);
        if(new Set(values.map(rule=>rule.one.value)).size!==values.length)throw Error('Use apenas uma regra por produto.');
        if(new Set(levels.map(rule=>rule.one.value)).size!==levels.length)throw Error('Use apenas um escalão por quantidade mínima.');
        await rpc('cms_save_referral_code',{p_id:item?.id || null,p_values:{
          affiliate_id:item?.affiliate_id || affiliate.value,campaign_id:campaign.value || null,code:code.value,destination:route.value,
          platform:platform.value,product_id:product.value || null,category_id:category.value || null,rate:num(rate),window_days:num(window),
          starts_on:start.value,ends_on:end.value || null,status:state.value,notes:notes.value,revision:item?.revision,
          discount:num(discount),existing_customers:existing.checked,
          overrides:Object.fromEntries(values.map(rule=>[rule.one.value,num(rule.two)])),
          tiers:Object.fromEntries(levels.map(rule=>[rule.one.value,num(rule.two)]))
        }});
        done('Código guardado.');await dashboard();
      });
    }
    function adjust(sale) {
      heading('Registar estorno');
      const form=panel(sale.product);
      const units=field(form,'Unidades revertidas',1,'number');units.required=true;units.min='1';units.max=sale.units;
      const refund=field(form,'Receita devolvida sem IVA (€)','','number');refund.required=true;refund.min='0';refund.step='.01';
      const recovered=field(form,'Custo recuperado (€)',0,'number');recovered.required=true;recovered.min='0';recovered.step='.01';
      const why=field(form,'Motivo','','textarea');why.required=true;why.minLength=3;why.maxLength=500;
      const id=crypto.randomUUID();
      submitButton(form,'Guardar estorno',async()=>{
        if(!confirm('Confirma a reversão das unidades e o ajuste da comissão?'))return;
        await rpc('cms_reverse_affiliate_sale',{p_id:id,p_sale:sale.reference,p_units:num(units),p_refund:num(refund),
          p_cost_recovered:num(recovered),p_reason:why.value});done();await dashboard();
      });
    }
    function payoutForm() {
      const sales=latest.conversions.filter(item=>selections.has(item.reference));
      if(!sales.length || new Set(sales.map(item=>item.affiliate_id)).size!==1)throw Error('Selecione comissões aprovadas de um único parceiro.');
      heading('Agendar transferência');
      const form=panel(sales[0].affiliate);
      element('p',sales.length+' comissões · '+amount(sales.reduce((sum,item)=>sum+Number(item.commission),0))+' antes de eventuais estornos por compensar.',form);
      const reference=field(form,'Referência do pagamento');reference.required=true;reference.maxLength=150;
      submitButton(form,'Agendar pagamento',async()=>{
        await rpc('cms_schedule_affiliate_payout',{p_affiliate:sales[0].affiliate_id,p_sales:sales.map(item=>item.reference),p_reference:reference.value});
        done('Pagamento agendado.');await dashboard();
      });
    }
    const timer=setInterval(()=>{if(!body.isConnected){clearInterval(timer);return;}void refresh(true);},20000);
    await refresh();
  }
  return {dashboard,createLink};
}

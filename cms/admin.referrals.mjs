import {partnerPerformance,partnerSummary,referenceOptions as option} from '../src/modules/parceiros/index.js';
import {todayInLisbon,formatDay} from '../src/core/formatters.js';

const euro=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
const date=offset=>new Date(Date.parse(todayInLisbon())+offset*86400000).toISOString().slice(0,10);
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
  const canEdit=()=>['admin','super','manager','affiliate_manager'].includes(role());
  const canPay=()=>['admin','super','manager','finance_manager'].includes(role());
  const num=input=>input.value===''?null:Number(input.value);

  async function dashboard(createLink=false) {
    heading('Parceiros','Acompanhe os contactos confirmados, vendas e comissões por parceiro.');
    const commands=toolbar(main.querySelector('.page-header'));
    commands.classList.add('partner-commands');
    const nav=element('nav',null,main);nav.className='workspace-tabs';nav.setAttribute('aria-label','Áreas de parceiros');
    const filters=toolbar();
    filters.classList.add('partner-filters');
    const preset=field(filters,'Período','30','text',{today:'Hoje',yesterday:'Ontem',7:'Últimos 7 dias',30:'Últimos 30 dias',
      month:'Este mês',previous:'Mês anterior',year:'Este ano',custom:'Personalizado'});
    const from=field(filters,'De',date(-29),'date'),to=field(filters,'Até',date(0),'date');
    const filter=field(filters,'Parceiro','','text',{'':'Todos os parceiros'});
    const status=element('span',null,filters);status.setAttribute('role','status');
    const body=element('div',null,main);let request=0,busy=false,previousData='',latest,selectedCode='',selectedMetric='clicks',view='performance';
    const selections=new Set();
    let addCode;
    if(canEdit()) {
      button('Adicionar parceiro',commands,()=>affiliateForm(),true);
      addCode=button('Adicionar código',commands,()=>codeForm());
      addCode.disabled=true;
    }
    if(!commands.childElementCount)commands.remove();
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
    function showDates() {
      for(const field of [from,to])field.parentElement.hidden=preset.value!=='custom';
    }
    showDates();
    preset.onchange=()=>{selectPreset();showDates();selections.clear();return refresh();};
    from.onchange=to.onchange=()=>{preset.value='custom';selections.clear();return refresh();};
    filter.onchange=()=>{selections.clear();selectedCode='';return refresh();};
    button('Atualizar',filters,()=>refresh());

    async function refresh(poll=false) {
      if(poll && (busy || document.hidden || !navigator.onLine || !body.isConnected || selections.size || body.contains(document.activeElement))) return;
      const id=++request;
      if(!poll) {
        status.textContent='A carregar…';
        body.setAttribute('aria-busy','true');
        body.hidden=true;
        if(addCode)addCode.disabled=true;
      }
      if(!from.value || !to.value || from.value>to.value || Date.parse(to.value)-Date.parse(from.value)>366*86400000) {
        body.removeAttribute('aria-busy');
        status.textContent='Escolha um período válido, até um ano.';busy=false;return;
      }
      busy=true;
      try {
        const data=await partnerPerformance(db,{p_start:from.value,p_end:to.value,p_affiliate:filter.value || null});
        if(id!==request || !body.isConnected) return;
        if(!filter.value) {
          filter.replaceChildren();
          for(const [key,name] of Object.entries(option(data.affiliates,'Todos os parceiros')))element('option',name,filter).value=key;
        }
        const stamp=JSON.stringify(data);
        if(!poll || previousData!==stamp || body.hidden) {latest=data;render(data);previousData=stamp;}
        body.hidden=false;
        if(addCode)addCode.disabled=false;
        status.textContent='Atualizado às '+new Date().toLocaleTimeString('pt-PT',{timeZone:'Europe/Lisbon'});
      }catch(error){if(id===request) status.textContent=error.message;}
      finally{if(id===request){busy=false;body.removeAttribute('aria-busy');}}
    }
    function render(data) {
      body.replaceChildren();
      nav.replaceChildren();
      const panels={};
      const tabs={};
      for(const [key,label] of Object.entries({performance:'Desempenho',partners:'Parceiros e códigos',commissions:'Vendas e comissões',payments:'Pagamentos'})) {
        tabs[key]=button(label,nav,()=>show(key));
        panels[key]=element('div',null,body);
      }
      if(ui.openCampaigns)button('Campanhas',nav,ui.openCampaigns);
      function show(key) {
        view=key;
        for(const [id,panel] of Object.entries(panels)) {
          panel.hidden=id!==view;
          if(id===view)tabs[id].setAttribute('aria-current','page');
          else tabs[id].removeAttribute('aria-current');
        }
      }
      show(view);
      partnerSummary(ui,panels.performance,data,{show,selectPartner:id=>{
        filter.value=id;
        return filter.onchange();
      }});
      const extra=element('details',null,panels.performance);
      extra.className='partner-extra';
      element('summary','Mais indicadores',extra);
      const metrics=element('section',null,extra);metrics.className='dashboard-metrics';
      const values=[['Códigos ativos',data.codes.filter(item=>item.status==='active').length],
        ['Visitas por código',data.clicks],['Visitantes únicos',data.visitors],['Contas associadas',data.registrations],
        ['Contactos confirmados',data.leads],['Qualificados',data.qualified],['Pedidos de financiamento',data.finance],
        ['Unidades vendidas',data.units],
        ['Tempo médio até à venda',data.referralToSaleDays==null?'—':data.referralToSaleDays+' dias']];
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
          groups.push({label:formatDay(subset[0].day)+(subset.length>1?' – '+formatDay(subset.at(-1).day):''),
            value:subset.reduce((sum,item)=>sum+Number(item[key] || 0),0)});
        }
        const maximum=Math.max(1,...groups.map(item=>Math.abs(item.value)));
        const list=element('ul',null,chart);list.className='analytics-list partner-series';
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
      if(canEdit())button('+ Adicionar código',grid,()=>codeForm()).className='stock-create';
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
      if(data.conversions.length>=500)element('p','O detalhe e o CSV estão limitados às 500 vendas mais recentes. Reduza o período para consultar as restantes.',financial);
      const detailColumns=data.revenue==null?[]:['Receita sem IVA','Custos diretos','Lucro bruto','Contribuição'];
      const headings=['Data','Parceiro','Código','Produto','Unidades',...detailColumns,'Comissão','Estado',...(canPay()?['Ações']:[])];
      if(!conversions.length)element('p','Sem vendas atribuídas nesta seleção.',financial);
      else {
        const list=makeTable(headings,financial);
        for(const sale of conversions) {
          const details=detailColumns.length?[sale.revenue,sale.cost,sale.gross,sale.contribution].map(amount):[];
          const tr=row(list,[formatDay(sale.date),sale.affiliate,sale.code,sale.product,sale.units,...details,amount(sale.commission),statuses[sale.stage]]);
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
      element('p','Até 150 transferências recentes dos parceiros selecionados, independentemente do período.',payouts);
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
      if(!canEdit())throw Error('Esta conta não pode gerir códigos.');
      heading(item?'Editar código':'Adicionar código');
      const status=element('p','A carregar opções…',main);
      status.setAttribute('role','status');
      const [products,categories,campaigns]=await Promise.all([
        query(db.from('cms_products').select('id,name').order('name').limit(1000)),
        query(db.from('cms_categories').select('id,name').order('name').limit(500)),
        query(db.from('cms_campaigns').select('id,name,archived').order('name').limit(500))]).catch(error=>{
          status.textContent='Não foi possível carregar as opções do código.';
          throw error;
        });
      if(!status.isConnected || !canEdit())return;
      status.remove();
      if(!latest?.affiliates.length){
        element('p','Adicione um parceiro antes de criar o primeiro código.',main);
        button('Adicionar parceiro',main,()=>affiliateForm(),true);
        return;
      }
      const form=panel('Ligação e condições');
      const affiliates=latest?.affiliates || [];
      const affiliate=field(form,'Parceiro',item?.affiliate_id || (filter.value || ''),'text',option(affiliates,'Selecione'));affiliate.required=true;
      affiliate.disabled=Boolean(item);
      const code=field(form,'Código',item?.code);code.required=true;code.maxLength=40;
      button('Gerar código',form,()=>{
        code.value='LZ-'+crypto.randomUUID().slice(0,8).toUpperCase();
        code.dispatchEvent(new Event('input',{bubbles:true}));
      });
      const campaign=field(form,'Campanha',item?.campaign_id,'text',option(
        campaigns.filter(entry=>!entry.archived || entry.id===item?.campaign_id),'Sem campanha',item?.campaign_id,item?.campaign || 'Manter campanha atual'));
      const platform=field(form,'Plataforma',item?.platform);platform.maxLength=60;
      const route=field(form,'Destino no site',item?.destination || '/produtos/');route.required=true;
      const product=field(form,'Produto elegível',item?.product_id,'text',option(products,'Todos',item?.product_id));
      const category=field(form,'Categoria elegível',item?.category_id,'text',option(categories,'Todas',item?.category_id));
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
        const one=field(group,'Produto',id,'text',option(products,'Selecione',id));one.required=true;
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
    if(createLink===true && latest && canEdit() && body.isConnected)await codeForm();
  }
  return {dashboard,createLink:()=>dashboard(true)};
}

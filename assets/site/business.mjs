const dialog = document.querySelector('#b2b-proposal');
const form = dialog?.querySelector('#enquiry-form');
const sector = document.querySelector('[data-b2b-sector]')?.dataset.b2bSector || '';
const track = (name, context = {}) => document.dispatchEvent(new CustomEvent('luzion:analytics', {detail:{name,...context}}));
if (sector) track('b2b_sector_view', {sector});

const calculator = document.querySelector('#b2b-calculator');
let simulation = null;
const currency = new Intl.NumberFormat('pt-PT', {style:'currency',currency:'EUR'});
const numeric = (data, name) => Number(data.get(name));
function updateCalculation() {
  if (!calculator) return;
  const output = calculator.querySelector('.b2b-calculator-results');
  const data = new FormData(calculator);
  const required = ['investment','units','daily','days','operating','maintenance'];
  if (required.some(name => data.get(name) === '') || !calculator.checkValidity()) {
    simulation = null;
    output.replaceChildren(Object.assign(document.createElement('p'), {textContent:'Preencha valores válidos para ver a simulação.'}));
    return;
  }
  const units=numeric(data,'units');
  const investment=numeric(data,'investment')*units;
  const monthlyRevenue=units*numeric(data,'daily')*numeric(data,'days');
  const monthlyResult=monthlyRevenue-numeric(data,'operating')-numeric(data,'maintenance');
  simulation={investment,units,monthlyRevenue,annualRevenue:monthlyRevenue*12,monthlyResult,paybackMonths:monthlyResult>0?investment/monthlyResult:null};
  const rows=[['Investimento total',currency.format(investment)],['Receita mensal estimada',currency.format(monthlyRevenue)],['Receita anual estimada',currency.format(monthlyRevenue*12)],['Resultado operacional mensal',currency.format(monthlyResult)],['Prazo simples de recuperação',monthlyResult>0?`${new Intl.NumberFormat('pt-PT',{maximumFractionDigits:1}).format(investment/monthlyResult)} meses`:'Não calculável com este resultado']];
  const list=document.createElement('dl');
  for (const [label,value] of rows) {
    const row=document.createElement('div');
    row.append(Object.assign(document.createElement('dt'),{textContent:label}),Object.assign(document.createElement('dd'),{textContent:value}));
    list.append(row);
  }
  output.replaceChildren(list);
  track('b2b_calculator_used',{sector});
}
calculator?.addEventListener('change', updateCalculation);

document.addEventListener('click', event => {
  const sectorLink=event.target.closest('[data-b2b-sector-link]');
  if (sectorLink) track('b2b_sector_click',{sector:sectorLink.dataset.b2bSectorLink});
  const productLink=event.target.closest('.b2b-product-image,.b2b-product-copy h3 a');
  if (productLink) track('b2b_product_view',{sector,product:productLink.closest('.b2b-product')?.querySelector('[data-product]')?.dataset.product || ''});
  const whatsapp=event.target.closest('[data-b2b-whatsapp]');
  if (whatsapp) track('b2b_whatsapp_click',{sector});
  const open=event.target.closest('[data-b2b-proposal]');
  if (open && dialog && form) {
    const product=open.dataset.product || '';
    const productSelect=form.querySelector('#form-product');
    if(product && productSelect?.querySelector(`option[value="${CSS.escape(product)}"]`)) {
      productSelect.value=product;
      productSelect.dispatchEvent(new Event('change',{bubbles:true}));
    }
    form.querySelector('#form-business-sector').value=sector;
    const message=form.querySelector('#form-message');
    if(!message.value) message.value=sector?'Gostaria de receber uma proposta comercial para aquisição de equipamentos destinados à minha atividade.':'Gostaria de receber uma proposta comercial para a minha empresa.';
    form.querySelector('#form-business-simulation').value=calculator?.querySelector('#b2b-include-calculation')?.checked && simulation?JSON.stringify(simulation):'';
    dialog.showModal();
    form.querySelector('#form-name')?.focus();
    track('b2b_proposal_started',{sector,product});
  }
  if(event.target.closest('[data-b2b-close]')) dialog?.close();
});
dialog?.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});

const comparison=document.querySelector('#b2b-comparison');
const productData=document.querySelector('#b2b-products-data');
if(comparison && productData) {
  const products=JSON.parse(productData.textContent);
  document.querySelectorAll('[data-b2b-compare]').forEach(input=>input.addEventListener('change',()=>{
    const checked=[...document.querySelectorAll('[data-b2b-compare]:checked')];
    if(checked.length>3) {input.checked=false;return;}
    const selected=checked.map(item=>products.find(product=>product.slug===item.value)).filter(Boolean);
    comparison.hidden=selected.length<2;
    comparison.replaceChildren();
    if(selected.length<2)return;
    const title=document.createElement('h3');title.textContent='Comparar equipamentos';comparison.append(title);
    const table=document.createElement('table');
    const head=document.createElement('thead');const header=document.createElement('tr');
    header.append(document.createElement('th'));
    for(const product of selected) header.append(Object.assign(document.createElement('th'),{textContent:product.name}));
    head.append(header);table.append(head);
    const body=document.createElement('tbody');
    const keys=[...new Set(selected.flatMap(product=>Object.keys(product.specs || {})))].filter(key=>selected.some(product=>product.specs?.[key])).slice(0,12);
    for(const key of keys) {
      const row=document.createElement('tr');
      row.append(Object.assign(document.createElement('th'),{textContent:selected.find(product=>product.specLabels?.[key])?.specLabels[key] || key}));
      for(const product of selected) row.append(Object.assign(document.createElement('td'),{textContent:String(product.specs?.[key] || '—')}));
      body.append(row);
    }
    table.append(body);comparison.append(table);
    track('b2b_product_compare',{sector,count:selected.length});
  }));
}

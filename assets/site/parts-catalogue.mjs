const normal=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const grid=document.querySelector('#parts-grid');
if(grid){
 const cards=[...grid.querySelectorAll('[data-part]')],size=24;
 const search=document.querySelector('#parts-search'),model=document.querySelector('#parts-model'),category=document.querySelector('#parts-category'),sort=document.querySelector('#parts-sort');
 const count=document.querySelector('#parts-count'),empty=document.querySelector('#parts-empty'),clear=document.querySelector('#parts-clear'),pager=document.querySelector('.parts-pagination'),prev=document.querySelector('#parts-prev'),next=document.querySelector('#parts-next'),pageLabel=document.querySelector('#parts-page-number');
 const params=new URLSearchParams(location.search);search.value=params.get('q')||'';
 for(const [input,key] of [[model,'modelo'],[category,'categoria'],[sort,'ordem']])if([...input.options].some(o=>o.value===params.get(key)))input.value=params.get(key);
 let page=Math.max(0,(Number(params.get('pagina'))||1)-1);
 function paint(reset=false){
  if(reset)page=0;
  const term=normal(search.value.trim());
  const found=cards.filter(card=>(!term||normal(card.dataset.reference+' '+card.dataset.name+' '+card.dataset.category).includes(term))&&(!category.value||card.dataset.category===category.value)&&(!model.value||card.dataset.models.split(' ').includes(model.value)));
  found.sort((a,b)=>{if(sort.value.startsWith('price')){const ap=a.dataset.price===''?null:Number(a.dataset.price),bp=b.dataset.price===''?null:Number(b.dataset.price);if(ap===null||bp===null)return ap===bp?0:ap===null?1:-1;return sort.value==='price-desc'?bp-ap:ap-bp;}return a.dataset[sort.value==='name'?'name':'reference'].localeCompare(b.dataset[sort.value==='name'?'name':'reference'],'pt',{numeric:true});});
  const pages=Math.max(1,Math.ceil(found.length/size));page=Math.min(page,pages-1);cards.forEach(card=>card.hidden=true);
  found.forEach(card=>grid.append(card));found.slice(page*size,(page+1)*size).forEach(card=>card.hidden=false);
  count.textContent=found.length+' '+(found.length===1?'peça encontrada':'peças encontradas');empty.hidden=found.length>0;pager.hidden=pages<=1;prev.disabled=page===0;next.disabled=page===pages-1;pageLabel.textContent='Página '+(page+1)+' de '+pages;clear.hidden=!term&&!category.value&&!model.value&&sort.value==='reference';
  const url=new URL(location.href);for(const [key,value]of [['q',search.value.trim()],['modelo',model.value],['categoria',category.value],['ordem',sort.value==='reference'?'':sort.value],['pagina',page?String(page+1):'']])value?url.searchParams.set(key,value):url.searchParams.delete(key);history.replaceState(null,'',url.pathname+url.search+url.hash);
 }
 search.addEventListener('input',()=>paint(true));for(const input of [model,category,sort])input.addEventListener('change',()=>paint(true));
 clear.addEventListener('click',()=>{search.value='';model.value='';category.value='';sort.value='reference';paint(true);search.focus();});
 prev.addEventListener('click',()=>{page--;paint();count.scrollIntoView({block:'start'});});next.addEventListener('click',()=>{page++;paint();count.scrollIntoView({block:'start'});});paint();
}

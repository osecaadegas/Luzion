export function mountUrbanFilters(root=document) {
  const buttons=[...root.querySelectorAll('[data-urban-filter]')];
  const cards=[...root.querySelectorAll('[data-urban-category]')];
  const status=root.querySelector('[data-urban-status]');
  if(!buttons.length)return;
  for(const button of buttons)button.addEventListener('click',()=>{
    const selected=button.dataset.urbanFilter;
    for(const item of buttons)item.setAttribute('aria-pressed',String(item===button));
    let visible=0;
    for(const card of cards){card.hidden=selected!=='all' && card.dataset.urbanCategory!==selected;if(!card.hidden)visible++;}
    if(status)status.textContent=`${visible} ${visible===1?'veículo disponível':'veículos disponíveis'} em ${button.textContent.trim()}.`;
  });
}
if(typeof document!=='undefined')mountUrbanFilters();

export const crmId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const productId = /^[a-z0-9][a-z0-9_-]{0,127}$/i;
export const slugify = input => input.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100);
export const areaRoute=label=>({vista:slugify(label)});
export function routeURL(values) {
  const params=new URLSearchParams();
  for(const [key,value] of Object.entries(values))if(value)params.set(key,String(value));
  return '/admin/'+(params.size?'?'+params:'');
}
export function navigate(url,replace){
  const current=location.pathname+location.search+location.hash;
  const previous=history.state?.luzion;
  if(url!==current || !previous) {
    const position=replace?(previous?.position || 0):(previous?.position ?? -1)+1;
    const state={luzion:{position}};
    if(replace)history.replaceState(state,'',url);
    else history.pushState(state,'',url);
  }
  return history.state?.luzion?.position || 0;
}

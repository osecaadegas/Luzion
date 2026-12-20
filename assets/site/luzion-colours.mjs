import {productIdentity} from './product-identity.mjs';
// IDs belong to the supplied Luzion series. Legacy roof simulations keep their own palette.
const series = new Map([
  ['luzion-tres-rodas','sq3'], ['xiangyuan-sx-sq4','sq4'],
  ['xiangyuan-sq3-pickup','sq3-pickup'], ['xiangyuan-sq4-pickup','sq4-pickup']
]);
export const hasLuzionColours = slug => series.has(productIdentity(slug));
export const luzionColours = [
  ['periwinkle-blue','Azul pervinca','#8697ce'],
  ['pure-white','Branco puro','#fafafa'],
  ['sky-blue','Azul céu','#adcee5'],
  ['gloss-black','Preto brilhante','#17191d'],
  ['charcoal-metallic','Antracite metalizado','#45484a'],
  ['matte-black','Preto mate','#292a2c'],
  ['wine-red','Vermelho vinho','#782734'],
  ['silver-metallic','Prateado metalizado','#b9bec5'],
  ['champagne-gold','Dourado champanhe','#d4bd9a'],
  ['bright-yellow','Amarelo vivo','#ffd118'],
  ['deep-purple','Roxo profundo','#532963'],
  ['tangerine-orange','Laranja tangerina','#f67f24'],
  ['navy-blue','Azul marinho','#243c60'],
  ['electric-blue','Azul elétrico','#0686ed'],
  ['cobalt-blue','Azul cobalto','#1642ac'],
  ['mint-green','Verde menta','#95dac2'],
  ['pastel-green','Verde pastel','#bbd7a4'],
  ['candy-pink','Rosa rebuçado','#ec95ba'],
  ['pale-lilac','Lilás claro','#d0bede'],
  ['lime-green','Verde lima','#a5d841'],
  ['bronze-metallic','Bronze metalizado','#96683f'],
  ['cream-ivory','Marfim creme','#f6e8cd'],
  ['ruby-red','Vermelho rubi','#af1435'],
  ['desert-khaki','Caqui deserto','#c3ae87'],
  ['fire-red','Vermelho fogo','#e62220'],
  ['slate-blue','Azul ardósia','#687e9a'],
  ['rose-beige','Bege rosado','#dab5a8'],
  ['steel-grey','Cinzento aço','#858d94'],
  ['graphite-grey','Cinzento grafite','#414447'],
  ['olive-sage','Verde sálvia','#939875']
].map(([file,label,hex],index)=>({id:String(index+1),file,label,hex}));

export function luzionPhoto(slug,id) {
  slug=productIdentity(slug);
  const colour = luzionColours.find(item=>item.id===id);
  if (!colour || !series.has(slug)) return null;
  if (['luzion-tres-rodas','xiangyuan-sx-sq4'].includes(slug) && id === '3') {
    return '/assets/configurador-xiangyuan/cores-luzion/'+series.get(slug)+'/03-sky-blue-transparent.png';
  }
  return '/assets/configurador-xiangyuan/cores-luzion/'+series.get(slug)+'/'+id.padStart(2,'0')+'-'+colour.file+'.jpg';
}

export function publicModelText(value) {
  return typeof value === 'string' ? value.replace(/\b(?:Luzion\s+)?(?:SX|AERA)-SQ([34])\b/g,'Luzion SQ$1') : value;
}

export function publicVehicle(product) {
  const model = series.get(productIdentity(product));
  if (!model && product.slug!=='xiangyuan-sq4-cargo-box') return product;
  const name = product.slug === 'xiangyuan-sx-sq4' ? 'Microcarro Luzion SQ4' : model ? 'Luzion '+model.slice(0,3).toUpperCase()+(model.endsWith('pickup')?' Pickup':'') : 'Luzion SQ4 Cargo Box';
  const result = {...product,name,model:product.slug === 'xiangyuan-sx-sq4' ? 'SQ4' : name.replace('Luzion ','')};
  for (const key of ['description','shortDescription','commercialNote','seoTitle','seoDescription','safety']) {
    if (key in result) result[key]=publicModelText(result[key]);
  }
  if (result.images) result.images=result.images.map(image=>({...image,alt:publicModelText(image.alt)}));
  return result;
}

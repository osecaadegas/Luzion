import {normaliseQuestion, cataloguePriceReply} from './support-chat-policy.mjs';

const passengerPaths = ['/produtos/luzion-tres-rodas/', '/produtos/sx-sq3/', '/produtos/xiangyuan-sx-sq4/'];
const modelNumber = product => /sq\s*3|tres-rodas/.test(normaliseQuestion(product.model+' '+product.path)) ? '3' : '4';
const namedModels = text => [...new Set([...normaliseQuestion(text).matchAll(/\bsq[ -]?([34])\b|\b([34]) rodas\b/g)].map(m=>m[1]||m[2]))];

export function passengerPrices(products, text='', language='pt', business=false) {
  const named=namedModels(text);
  return ['3','4'].filter(id=>!named.length||named.includes(id)).map(id=>{
    const product=products.find(p=>passengerPaths.includes(p.path)&&modelNumber(p)===id)
      || {name:'Luzion SQ'+id,path:passengerPaths[id==='3'?0:2],priceMode:'quote'};
    return cataloguePriceReply(product,language,business);
  });
}

// Price prose from a provider or a legacy fallback never overrides live CMS facts.
// Replace only vehicle purchase-price claims, preserving credit/campaign amounts.
export function guardPassengerPrices(result, products, question, language='pt', business=false) {
  if (/pick[ -]?up|cargo|scooter|relvas|jardinagem/.test(normaliseQuestion(question+' '+result.reply))) return result;
  result.reply=result.reply.split(/(?<=[.!?])\s+/u).map(sentence=>{
    const t=normaliseQuestion(sentence);
    if (!/(?:€|euros?\b|eur\b)/i.test(sentence)
        || /reserva|adiantamento|entrada|escola|carta am|mensal|prestac|\/mes|per month|par mois/.test(t)
        || !/sq[ -]?[34]|microcarro|modelos|veiculos|carros/.test(t)) return sentence;
    return passengerPrices(products,sentence,language,business).map(p=>p.reply).join(' ');
  }).filter(Boolean).join(' ');
  return result;
}

import {normaliseQuestion} from './support-chat-policy.mjs';

const paths={
 'luzion-tres-rodas':'sq3','sx-sq3':'sq3','xiangyuan-sx-sq4':'sq4',
 'xiangyuan-sq3-pickup':'sq3-pickup','xiangyuan-sq4-pickup':'sq4-pickup','xiangyuan-sq4-cargo-box':'sq4-cargo'
};
const productKey=p=>paths[p.path.split('/')[2]];
function requestedKey(raw){
 const t=normaliseQuestion(raw),ids=[...new Set([...t.matchAll(/\bsq[ -]?([34])\b|\b([34]) rodas\b/g)].map(m=>m[1]||m[2]))];
 if(ids.length!==1)return null;
 return 'sq'+ids[0]+(/cargo|caixa fechada|cargo box/.test(t)?'-cargo':/pick[ -]?up/.test(t)?'-pickup':'');
}
export function selectedProduct(products,contents,context){
 for(const turn of [...contents].reverse()){
  if(turn.role!=='user')continue;
  const key=requestedKey(turn.parts[0].text);
  if(key)return products.find(p=>productKey(p)===key);
 }
 return products.find(p=>p.path===`/produtos/${context.product}/`);
}

export function actualFault(text){
 const t=normaliseQuestion(text);
 const ownedOther=/\b(?:my|our|mi|nuestro|nuestra) (?:luzion|sq[ -]?[34])\b|\b(?:i own|i bought|ya tengo|he comprado) (?:a |un |una )?(?:luzion|sq[ -]?[34])\b/.test(t);
 if(ownedOther&&!/\b(?:might|could|if|podria|si falla|no tiene problemas)\b/.test(t)&&/does not (?:charge|start|work)|doesn't (?:charge|start|work)|stopped (?:charging|working)|broken|no (?:carga|arranca|funciona)|averia/.test(t))return true;
 if(/nao (?:tenho|temos) (?:nenhum |qualquer )?problema|nao (?:e|se trata de) (?:uma )?avaria/.test(t))return false;
 if(/fiavel|cronic|registo.{0,45}(?:avarias?|problemas?)/.test(t)&&!/nao (?:funciona|carrega|liga|arranca)|deixou de|avariou/.test(t))return false;
 const owned=/\b(?:o meu|a minha|no meu|na minha|nosso|nossa).{0,35}(?:luzion|sq[ -]?[34]|carro|veiculo|bateria)|\b(?:comprei|ja tenho|sou proprietario|sou cliente)\b/.test(t);
 return owned && /avari|nao (?:funciona|carrega|liga|arranca)|deixou de|problema|reclamacao|fumo|queim|incendio/.test(t);
}
export function presaleReliability(text){
 return !actualFault(text)&&/fiavel|fiabilidade|problemas? cronic|registo.{0,45}(?:avarias?|problemas?)|(?:avarias?|problemas?).{0,30}baterias?|(?:tem|tido|ha).{0,25}problemas? (?:de|nas|com as) baterias?/.test(normaliseQuestion(text));
}
export function customerCareReply(text,context){
 if(presaleReliability(text))return {reply:'Não tenho acesso a um histórico técnico validado que permita confirmar a frequência de avarias ou a existência de problemas crónicos. A equipa pode esclarecer os dados disponíveis e as condições da bateria do modelo que está a avaliar.',links:[]};
 // Legal consumer warranty: https://www.gov.pt/guias/garantia-de-produtos-comprados-em-portugal
 if(/garantia/.test(normaliseQuestion(text))&&!actualFault(text))return {reply:context.client==='business'
  ?'Numa compra para empresa, as condições de garantia aplicáveis devem ser confirmadas com a equipa na ficha contratual, incluindo as condições da bateria.'
  :'Para bens novos vendidos a particulares em Portugal, a garantia legal é de 3 anos. As condições específicas de garantia e da bateria devem ser confirmadas na ficha contratual com a equipa, sem prejuízo dos direitos legais.',links:[]};
 return null;
}

export function rememberFinance(contents,context){
 for(const turn of contents){
  if(turn.role!=='user')continue;
  const t=normaliseQuestion(turn.parts[0].text);
  const months=[...t.matchAll(/\b(\d{1,3})\s*(anos?|mes(?:es)?)\b/g)].map(m=>Number(m[1])*(m[2].startsWith('ano')?12:1)).filter(n=>n>=12&&n<=120);
  if(months.length&&!/nao (?:quero|pretendo|pedi)/.test(t)&&/simul|financ|prazo|credito|prestac|a \d+ anos|outra a/.test(t)){context.financeMonths=[...new Set(months)];context.financing=true;}
  if(!context.financing&&!/simul|financ|credito/.test(t))continue;
  if(/\bsem entrada\b/.test(t))context.financeDeposit=0;
  const deposit=t.match(/\bentrada (?:de )?(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?)?|\b(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?)? de entrada\b/);
  if(deposit)context.financeDeposit=Number((deposit[1]||deposit[2]).replace(',','.'));
  const zone=turn.parts[0].text.match(/^\s*([\p{L}][\p{L} '-]{1,60})\s+sem entrada[.!]?$/iu);
  if(zone)context.zone=zone[1].trim();
 }
}
export function financeFollowup(text,context,product){
 if(!context.financeMonths?.length||/\?|fiavel|avaria|garantia|bateria|carta|fotos|imagens/.test(normaliseQuestion(text)))return null;
 if(!/simul|financ|prazo|entrada|\bsq[ -]?[34]\b/.test(normaliseQuestion(text)) && text.trim().split(/\s+/).length>4)return null;
 const known=[context.financeMonths.join(' e ')+' meses',context.financeDeposit===0?'sem entrada':context.financeDeposit!==undefined?'com entrada de '+context.financeDeposit+' €':null,context.zone?'em '+context.zone:null].filter(Boolean).join(', ');
 const question=!product?'Qual é o modelo que pretende simular?':context.financeDeposit===undefined?'Que entrada pretende dar?':!context.zone?'Qual é o seu concelho?':'Consegue reunir os três últimos recibos de vencimento ou comprovativo de pensão e o comprovativo de vínculo laboral?';
 return {reply:`${product?'Para '+product.name+', pretende avaliar':'Pretende avaliar'} ${known}.\nA disponibilidade dos prazos${context.financeMonths.includes(120)?', incluindo 120 meses,':''} depende das condições e da aprovação da financeira.\n${question}`,links:[]};
}

export function guardProductLinks(result,products,product,language,photoRequest=false){
 const canonical=path=>{
  const key=paths[path.split('/')[2]];
  return products.find(p=>p.path===path || key&&productKey(p)===key);
 };
 result.links=(result.links||[]).flatMap(link=>{
  if(!link.path.startsWith('/produtos/'))return [link];
  const p=canonical(link.path);return p?[{path:p.path,label:p.name}]:[];
 });
 result.reply=result.reply.replace(/(?:https:\/\/(?:www\.)?luzion\.pt)?\/produtos\/[a-z0-9-]+\//g,path=>canonical(path.replace(/^https:\/\/(?:www\.)?luzion\.pt/,''))?.path||'');
 if(!product)return result;
 const mentioned=requestedKey(result.reply);
 const replyProduct=mentioned?products.find(p=>productKey(p)===mentioned):product;
 if(!replyProduct)return result;
 const multipleModels=new Set([...normaliseQuestion(result.reply).matchAll(/\bsq[ -]?([34])\b/g)].map(m=>m[1])).size>1;
 if(!multipleModels)result.links=(result.links||[]).filter(l=>!l.path.startsWith('/produtos/')||l.path===replyProduct.path);
 if(photoRequest){
  result.links=[{path:product.path,label:product.name}];
  if(language==='pt')result.reply=`Pode ver as fotografias de ${product.name} na página do modelo: ${product.path}`;
 }else if(mentioned&&!result.links.some(l=>l.path===replyProduct.path)&&/ficha|pagina|fotograf|fotos/.test(normaliseQuestion(result.reply))){
  result.links.push({path:replyProduct.path,label:replyProduct.name});
 }
 return result;
}

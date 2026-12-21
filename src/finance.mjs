import {productIdentity} from '../assets/site/product-identity.mjs';

export function financingTerms(slug, requested = 60) {
  const options = ['vespy', 'raider-s4'].includes(slug) ? [24, 36]
    : ['luzion-tres-rodas', 'xiangyuan-sx-sq4'].includes(productIdentity(slug))
      ? [24, 36, 48, 60, 72, 84, 96, 108, 120]
      : [24, 36, 48, 60];
  return {options, months: options.includes(requested) ? requested : options.at(-1)};
}

export function simulate(price,deposit,n,tan=8.5,fee=350,upfront=false){
  const net=price-deposit, capital=net+(upfront?0:fee), rate=tan/1200;
  const payment=rate?capital*rate/(1-(1+rate)**-n):capital/n;
  const interest=Math.max(0,payment*n-capital);
  const tax = capital * (n > 60 ? 0.0216 : 0.0176) + 0.04 * (interest + fee);
  const charges=tax+(upfront?fee:0);
  const received=net-charges;
  let low=0,high=1;
  const pv=r=>payment*(1-(1+r)**-n)/r;
  if(received>0){
    while(pv(high)>received)high*=2;
    for(let i=0;i<60;i++){
      const mid=(low+high)/2;
      if(pv(mid)>received)low=mid;else high=mid;
    }
  }
  return {capital,payment,interest,tax,total:payment*n+charges,apr:received>0?((1+high)**12-1)*100:null};
}

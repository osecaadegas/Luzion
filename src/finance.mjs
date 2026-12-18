export function simulate(price,deposit,n,tan=8.5,fee=350,upfront=false){
  const net=price-deposit, capital=net+(upfront?0:fee), rate=tan/1200;
  const payment=rate?capital*rate/(1-(1+rate)**-n):capital/n;
  const interest=Math.max(0,payment*n-capital);
  const tax=capital*.0176+.04*(interest+fee);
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

import {createPortal} from 'react-dom';
import Savings from './savings.jsx';
const savingsRoot=document.getElementById('poupanca-combustivel');
import React,{useState,useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {motion,animate,useReducedMotion} from 'framer-motion';
import {BatteryCharging,Zap,Clock,Check,CarFront,ArrowRight} from 'lucide-react';
import {simulate,financingTerms} from './finance.mjs';
import './finance.css';

const root=document.getElementById('financiamento');
const models=JSON.parse(root?.dataset.models||'[]');
const euro=n=>n.toLocaleString('pt-PT',{style:'currency',currency:'EUR'});
function Amount({value}){
  const el=useRef(null),previous=useRef(value),reduce=useReducedMotion();
  useEffect(()=>{
    const animation=animate(previous.current,value,{duration:reduce?0:.32,onUpdate:v=>{
      previous.current=v;el.current.textContent=euro(v);
    }});
    return ()=>animation.stop();
  },[value,reduce]);
  return <strong ref={el}/>;
}
function Finance(){
  const [model,setModel]=useState(models.find(m=>m.slug==='raider-s4')||models[0]);
  const [deposit,setDeposit]=useState(0),[requestedMonths,setMonths]=useState(60);
  const {options,months}=financingTerms(model.slug,requestedMonths);
  const [tan,setTan]=useState(8.5),[fee,setFee]=useState(350),[upfront,setUpfront]=useState(false);
  const reduce=useReducedMotion();
  const {price,name,image,specs={}}=model;
  const max=Math.floor(price*.8);
  const result=price?simulate(price,deposit,months,tan,fee,upfront):null;
  const summary=result?name+' · '+euro(price)+' · entrada '+euro(deposit)+' · '+months+' meses · '+euro(result.payment)+'/mês.':name+' sob consulta.';

  const parts=result?[['Capital',result.capital,'#398aff'],['Juros',result.interest,'#41e1ff'],['Impostos',result.tax,'#a793ff']]:[];
  let offset=0;
  return <>
    {savingsRoot && createPortal(<Savings payment={result?.payment} summary={summary} phone={savingsRoot.dataset.phone} financeHref="#financiamento"/>,savingsRoot)}
    <div className="lz:grid lz:gap-8 lg-grid">
    <div>
      <div className="stage">
        <motion.img key={image} src={image} alt={name} initial={reduce?false:{opacity:0,x:32}} animate={{opacity:1,x:0}}/>
        {[[BatteryCharging,'Autonomia',specs.range],[Zap,'Potência',specs.motorPower],[Clock,'Carregamento',specs.chargingTime]].map(([Icon,label,value],i)=>
          <motion.div key={label} className={'spec s'+i} animate={reduce?{}:{y:[0,-5,0]}} transition={{duration:4+i,repeat:Infinity}}>
            <Icon size={20}/><span>{label}<b>{value?.split(/[,;(]/)[0]||'A confirmar'}</b></span>
          </motion.div>)}
      </div>
      <b className="kicker">FINANCIAMENTO &amp; PROPOSTA</b>
      <h2>Uma proposta para o teu próximo veículo.</h2>
      <p>{result?<>Conduz {name.startsWith('Scooter')?'a tua':'o teu'} <b>{name}</b> desde <b>~{euro(result.payment)}/mês.</b></>:name+' · Sob consulta'}</p>
      {['3 últimos recibos de vencimento ou pensão','Vínculo laboral confirmado','Aprovação pela entidade financeira'].map(t=><div key={t} className="line"><Check size={17}/>{t}</div>)}
    </div>
    <form action="/contactos/" className="lz:backdrop-blur-md lz:grid lz:gap-4">
      <h3>Simulador de financiamento</h3>
      <input type="hidden" name="tipo" value="financiamento"/><input type="hidden" name="origem" value="simulador-home"/>
      <input type="hidden" name="modelo" value={model.slug}/>
      <label className="line"><CarFront/><select aria-label="Modelo" name="produto" value={model.slug} onChange={e=>{setModel(models[e.target.selectedIndex]);setDeposit(0)}}>
        {models.map(m=><option key={m.slug} value={m.slug}>{m.name} · {m.price?euro(m.price):'Sob consulta'}</option>)}
      </select></label>
      {result?<><div className="controls">
        <div>
          <label>Entrada inicial <b>{euro(deposit)}</b>
            <input type="range" min="0" max={max} name="entrada" value={deposit} onChange={e=>setDeposit(+e.target.value)}/>
          </label>
          <small>Máximo de 80% · {euro(max)}</small>
          <p>Prazo em meses · até {options.at(-1)}</p>
          <input type="hidden" name="prazo" value={months}/>
          <input type="hidden" name="estimativaMensal" value={result.payment.toFixed(2)}/>
          <div className="terms" style={{gridTemplateColumns:'repeat('+(options.length>4?3:options.length)+',1fr)'}}>{options.map(n=><button type="button" key={n} aria-pressed={months===n} onClick={()=>setMonths(n)}>
            {months===n&&<motion.i layoutId="term" transition={{duration:reduce?0:.24}}/>}<span>{n}</span>
          </button>)}</div>
        </div>
        <div className="ring">
          <svg viewBox="0 0 110 110" aria-hidden="true">{parts.map(([label,value,color])=>{
            const length=value/(result.capital+result.interest+result.tax)*100;
            const start=offset;offset+=length;
            return <motion.circle key={label} cx="55" cy="55" r="47" fill="none" stroke={color} strokeWidth="9" pathLength="100" animate={{strokeDasharray:length+' 100',strokeDashoffset:-start}} transition={{duration:reduce?0:.3}}/>;
          })}</svg>
          <div><small>Mensalidade indicativa</small><Amount value={result.payment}/>/mês</div>
        </div>
      </div>
      <div className="legend">{parts.map(([label,value,color])=><span key={label}><b style={{color}}>●</b> {label}<strong>{euro(value)}</strong></span>)}</div>
      <details><summary>Detalhes da simulação</summary>
        <label>TAN de referência · {tan.toFixed(1).replace('.',',')} %<input type="range" name="tan" min="0" max="20" step=".1" value={tan} onChange={e=>setTan(+e.target.value)}/></label>
        <label>Comissão da financeira · {euro(fee)}<input type="range" name="comissao" min="0" max="1000" step="10" value={fee} onChange={e=>setFee(+e.target.value)}/></label>
        <select aria-label="Pagamento da comissão" name="modo" value={upfront?'upfront':'capital'} onChange={e=>setUpfront(e.target.value==='upfront')}><option value="capital">Somar ao capital financiado</option><option value="upfront">Pagar à cabeça</option></select>
        <p>TAEG estimada · {result.apr===null?'Indisponível':result.apr.toLocaleString('pt-PT',{maximumFractionDigits:2})+' %'}<br/>Imposto de Selo · {euro(result.tax)}<br/>MTIC estimado · {euro(result.total)}</p>
        <small>Simulação com impostos pagos à cabeça. A comissão só integra o capital se for financiada.</small>
      </details></>:<p>Preço sob consulta. Solicita uma proposta à equipa.</p>}
      <button className="submit">Solicitar Proposta de Financiamento <ArrowRight size={19}/></button>
      <small>Simulação meramente indicativa. Os valores apresentados não dispensam a consulta da FIN junto da entidade financeira.</small>
    </form>
  </div></>
}
if(models.length)createRoot(root).render(<Finance/>);

else if(savingsRoot) createRoot(savingsRoot).render(<Savings phone={savingsRoot.dataset.phone}/>);

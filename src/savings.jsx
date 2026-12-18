import React, {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowUpRight, RotateCw, UserRound, Zap} from 'lucide-react';
import {defaults, estimate} from './savings.mjs';
import './savings.css';

const fields = [
  ['Km por dia', 'km', 5, 150, 1, 0],
  ['Consumo de gasolina', 'L/100 km', 4, 12, 0.1, 1],
  ['Gasolina', '€/L', 1.4, 2.3, 0.01, 2],
  ['Eletricidade', '€/kWh', 0.1, 0.45, 0.01, 2],
  ['Consumo Luzion', 'kWh/100 km', 4, 12, 0.1, 1]
];
const section = document.getElementById('poupanca-combustivel');
const header = document.getElementById('site-header');
const money = n => n.toLocaleString('pt-PT',{maximumFractionDigits:2,minimumFractionDigits:2})+' €';
const periods = ['Mensal','Anual','5 anos'];
const units = ['mês','ano','5 anos'];

function SavingsNav(){
  useEffect(()=>{
    if(!header) return;
    function update(){
      const {top,bottom}=section.getBoundingClientRect();
      header.classList.toggle('show-savings',top<=100 && bottom>120);
    }
    update();
    window.addEventListener('scroll',update,{passive:true});
    window.addEventListener('resize',update);
    return ()=>{
      window.removeEventListener('scroll',update);
      window.removeEventListener('resize',update);
      header.classList.remove('show-savings');
    };
  },[]);
  return header && createPortal(<nav className="save-nav" aria-label="Navegação da calculadora">
    <a href="#home"><Zap/> LUZION</a>
    <div><a href="/produtos/">Models</a><a href="#gama">Showroom</a><a href="#financiamento">Financing</a>
      <a href="#poupanca-combustivel" aria-current="location">Savings</a><a href="#loja">Stores</a></div>
    <a href="/contactos/?tipo=test-drive">Book Test Ride</a>
    <a href="/account/" aria-label="Área de cliente"><UserRound size={20}/></a>
  </nav>,header);
}

export default function Savings({payment,summary=''}){
  const [values,setValues]=useState(defaults);
  const [period,setPeriod]=useState(0);
  const {costs,saving,monthly,yearly,co2}=estimate(values,[30,365,1825][period]);
  const message='Olá Marta, quero uma proposta/test-drive. '+summary+' Poupança mensal estimada: '+money(monthly);
  return <div className="save-grid">
    <SavingsNav/>
    <div className="adjust">
      <small>Estimativa rápida</small>
      <h2>Poupança gasolina vs. elétrico.</h2>
      <p>Ajusta os valores de referência para perceber o impacto mensal, anual e em cinco anos.</p>
      {fields.map(([name,unit,min,max,step,digits],i)=>{
        const value=values[i];
        const formatted=value.toFixed(digits).replace('.',',')+' '+unit;
        const edge=n=>n.toFixed(step===0.01?2:0).replace('.',',');
        return <label key={name}>{name}: <b>{formatted}</b>
          <span className="track"><span aria-hidden="true">{edge(min)}</span>
            <input type="range" min={min} max={max} step={step} value={value}
              aria-label={name} aria-valuetext={formatted}
              style={{'--fill':100*(value-min)/(max-min)+'%'}}
              onChange={e=>setValues(values.map((v,j)=>i===j?Number(e.target.value):v))}/>
            <span aria-hidden="true">{edge(max)}</span></span>
        </label>;
      })}
      <button className="reset" onClick={()=>setValues(defaults)}><RotateCw size={15}/> Repor valores de referência</button>
    </div>
    <div className="results">
      <small>Poupança estimada</small>
      <div className="periods" role="group" aria-label="Período">
        {periods.map((title,i)=><button key={title} aria-pressed={i===period} onClick={()=>setPeriod(i)}>{title}</button>)}
      </div>
      <div className="highlight" aria-live="polite">{saving<0?'Custo adicional':'Poupança estimada'}
        <strong>{money(Math.abs(saving))}/{units[period]}</strong></div>
      {costs.map((cost,i)=><div className="comparison" key={i}>
        {i?'Luzion elétrico':'Gasolina'} / {units[period]}
        <div><span><i style={{width:100*cost/Math.max(...costs)+'%'}}/></span>{money(cost)}</div>
      </div>)}
      <div className="net">
        {payment!=null && monthly>payment ? 'Poupança estimada acima da prestação' : 'Custo real estimado (prestação − poupança em combustível)'}
        {payment!=null?<strong>{money(Math.abs(payment-monthly))}/mês</strong>:<a href="#financiamento">Simular financiamento</a>}
      </div>
      <a className="proposal" target="_blank" rel="noopener noreferrer" href={'https://wa.me/'+section.dataset.phone+'?text='+encodeURIComponent(message)}>Pedir Proposta / Test-Drive <ArrowUpRight size={17}/></a>
      <p>Estimativa indicativa para 30 dias por mês e 365 dias por ano. A poupança depende da utilização e dos preços introduzidos.</p>
    </div>
    <div><small>Poupança anual</small><strong>{money(yearly)}</strong>Diferença de custos em 365 dias</div>
    <div><small>Poupança a 5 anos</small><strong>{money(yearly*5)}</strong>Com os mesmos preços e consumos</div>
    <div><small>Sustentabilidade</small><strong>{Math.round(co2).toLocaleString('pt-PT')} kg CO₂</strong>
      Emissões anuais evitadas no escape · <a href="https://www.epa.gov/greenvehicles/greenhouse-gas-emissions-typical-passenger-vehicle" target="_blank" rel="noreferrer">Fonte EPA</a></div>
  </div>;
}

import React,{useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {motion,MotionConfig} from 'framer-motion';
import {Search,LayoutGrid,List,MessageCircle,SlidersHorizontal,X,ArrowUpRight,Zap,Users,Gauge,Settings2} from 'lucide-react';
import './catalogue.css';
import {productImageMask} from '../assets/site/product-image-mask.mjs';

const root=document.querySelector('[data-catalogue]');
const {items,labels,phone}=JSON.parse(root.dataset.catalogue);
const order=['raider-s4','vespy','xiangyuan-sx-sq4','luzion-tres-rodas','corta-relvas-amd','scooter-mobilidade-ms03'];
const priority=p=>order.includes(p.slug)?order.indexOf(p.slug):99;
items.sort((a,b)=>priority(a)-priority(b));
const categories=[...new Set(items.map(p=>p.category))];
const count=c=>items.filter(p=>p.category===c).length;
const money=n=>n.toLocaleString('de-DE')+' €';
const normal=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const amounts=items.map(p=>p.amount).filter(Number.isFinite);
const floor=Math.floor(Math.min(1200,...amounts)/100)*100;
const ceiling=Math.ceil(Math.max(8000,...amounts)/100)*100;
const toggle=(array,value)=>array.includes(value)?array.filter(x=>x!==value):[...array,value];
const availability=p=>p.stock?'Em stock':'Sob consulta';

function Details({product:p}){
  const s=p.specs;
  const facts=[[Zap,s.range],[Users,s.seating],[Gauge,s.maxSpeed||s.travelSpeed],[Settings2,s.driveSystem]]
    .filter(([,v])=>v).slice(0,3);
  if(!facts.length) facts.push([Settings2,'Configuração sob consulta']);
  return <div className="specs">{facts.map(([Icon,value],i)=><span key={i} title={String(value)}><Icon size={13}/>{String(value).split(/\s*\(|;|, conforme/)[0]}</span>)}</div>;
}

function Comparison({chosen,dialog}){
  const keys=[...new Set(chosen.flatMap(p=>Object.keys(p.specs)))];
  return <dialog ref={dialog} aria-label="Comparação de produtos">
    <div className="toolbar"><h2>Comparar produtos</h2><button aria-label="Fechar" onClick={()=>dialog.current.close()}><X/></button></div>
    <div className="scroll"><table><thead><tr><th>Produto</th>{chosen.map(p=><th key={p.slug}><a href={p.url}>{p.name}</a></th>)}</tr></thead>
    <tbody>{['Preço','Disponibilidade',...keys].map(key=>{
      const label=chosen.find(p=>p.labels[key])?.labels[key]||Object.values(labels).find(group=>group[key])?.[key]||key;
      return <tr key={key}><th>{label}</th>{chosen.map(p=><td key={p.slug}>{key==='Preço'?p.price:key==='Disponibilidade'?availability(p):String(p.specs[key]??'—')}</td>)}</tr>
    })}</tbody></table></div>
  </dialog>
}

function Catalogue(){
  const params=new URLSearchParams(location.search);
  const initial=items.find(p=>p.categoryId===params.get('categoria'));
  const [query,search]=useState(params.get('q')||''),[cats,filter]=useState(initial?[initial.category]:[]),[stock,setStock]=useState([]);
  const [minimum,setMinimum]=useState(Math.min(ceiling,Math.max(floor,Number(params.get('de'))||floor)));
  const [limit,setLimit]=useState(Math.max(minimum,Math.min(ceiling,Number(params.get('ate'))||ceiling)));
  const [sort,orderBy]=useState(params.get('ordem')==='name'?'Nome':params.get('ordem')==='price'?'Preço ↑':'Destaques');
  const [list,setList]=useState(false),[open,setOpen]=useState(false),[chosen,select]=useState([]);
  const dialog=useRef(null);
  const clear=()=>{search('');filter([]);setStock([]);setMinimum(floor);setLimit(ceiling)};
  const results=items.filter(p=>
    normal([p.name,p.slug,p.category].join(' ')).includes(normal(query.trim())) &&
    (!cats.length||cats.includes(p.category)) && (!stock.length||stock.includes(availability(p))) &&
    (limit===ceiling&&minimum===floor||p.amount!=null&&p.amount>=minimum&&p.amount<=limit));
  if(sort==='Nome')results.sort((a,b)=>a.name.localeCompare(b.name,'pt'));
  if(sort.startsWith('Preço'))results.sort((a,b)=>a.amount==null?Number(b.amount!=null):b.amount==null?-1:(a.amount-b.amount)*(sort.endsWith('↑')?1:-1));
  const check=(name,array,set,title)=> <label key={title==='Comparar'?name.slug:name}><input type="checkbox" checked={array.includes(name)} onChange={()=>set(toggle(array,name))}/>{title||name}</label>;
  return <div className="wrap">
    <div className="crumb"><a href="/">Início</a> / Produtos</div>
    <h1>Catálogo Luzion</h1>
    <p>Produtos para diferentes desafios • {items.length} produtos disponíveis em Braga</p>
    <div className="tabs lz:flex lz:flex-wrap lz:gap-2">
      {['Todos',...categories].map((c,i)=><button key={c} aria-pressed={i===0?!cats.length:cats.length===1&&cats[0]===c} onClick={()=>filter(i?[c]:[])}>{c} ({i?count(c):items.length})</button>)}
    </div>
    <button className="filters-toggle" aria-expanded={open} onClick={()=>setOpen(!open)}><SlidersHorizontal size={16}/> Filtros e pesquisa</button>
    <div className="layout">
      <aside className={open?'opened':''}>
        <label className="search"><Search size={16}/><input aria-label="Pesquisar no catálogo" type="search" placeholder="Pesquisar no catálogo…" value={query} onChange={e=>search(e.target.value)}/></label>
        <section><h2>Categorias</h2>{categories.map(c=>check(c,cats,filter,c+' ('+count(c)+')'))}</section>
        <section><h2>Preço</h2>Mín. {money(minimum)} — Máx. {money(limit)}
        <div className="range"><input aria-label="Preço mínimo" aria-valuetext={money(minimum)} type="range" min={floor} max={ceiling} step="10" value={minimum} onChange={e=>setMinimum(Math.min(limit,+e.target.value))}/>
        <input aria-label="Preço máximo" aria-valuetext={money(limit)} type="range" min={floor} max={ceiling} step="10" value={limit} onChange={e=>setLimit(Math.max(minimum,+e.target.value))}/></div></section>
        <section><h2>Disponibilidade</h2>{['Em stock','Sob consulta'].map(s=>check(s,stock,setStock))}</section>
        <button className="clear" onClick={clear}>Limpar filtros</button>
      </aside>
      <div className="results">
        <div className="toolbar">
          <span aria-live="polite">{results.length} {results.length===1?'produto encontrado':'produtos encontrados'}</span>
          <label>Ordenar por <select value={sort} onChange={e=>orderBy(e.target.value)}>{['Destaques','Nome','Preço ↑','Preço ↓'].map(v=><option key={v}>{v}</option>)}</select></label>
          <div className="lz:flex">{[LayoutGrid,List].map((Icon,i)=><button key={i} aria-label={i?'Lista':'Grelha'} aria-pressed={list===!!i} onClick={()=>setList(!!i)}><Icon size={16}/></button>)}</div>
        </div>
        <div className={list?'cards rows':'cards'}>
        {results.map((p,i)=><motion.article key={p.slug} initial={{opacity:0,y:5}} animate={{opacity:1,y:0}} transition={{duration:.18,delay:Math.min(i,5)*.02}}>
          <a className="photo" href={p.url} aria-label={p.name}><img src={p.image} style={productImageMask(p.image)?{maskImage:`url('${productImageMask(p.image)}')`,maskMode:'alpha',maskSize:'contain',maskPosition:'center',maskRepeat:'no-repeat',objectFit:'contain'}:undefined} loading={i<6?'eager':'lazy'} alt={p.name}/>
            <span>{p.category}</span><span className={p.stock?'stock':''}>{p.stock?'● Em stock':p.slug==='luzion-tres-rodas'?'3 rodas':p.slug==='xiangyuan-sx-sq4'?'16+ · Carta AM':'Sob consulta'}</span>
          </a>
          <div className="info"><h2><a href={p.url}>{p.name}</a></h2><Details product={p}/>
            <strong>{p.price.split(' · ')[0]}</strong>{p.price.includes('IVA')&&<small> IVA incluído</small>}
            <div className="actions"><a className="primary" href={p.url}>Ver produto</a>
              <a href={'https://wa.me/'+phone+'?text='+encodeURIComponent('Olá! Gostaria de receber informações sobre '+p.name+'. '+new URL(p.url,location.origin))} target="_blank" rel="noopener"><MessageCircle size={15}/>Pedir info</a>
              {check(p,chosen,select,'Comparar')}
            </div>
          </div>
        </motion.article>)}
        </div>
        {!results.length&&<p>Não encontrámos produtos. <button onClick={clear}>Limpar filtros</button></p>}
      </div>
    </div>
    {!!chosen.length&&<motion.div className="compare" initial={{opacity:0,y:20}} animate={{opacity:1,y:0}}>
      <span>Comparar selecionados ({chosen.length})</span>
      <button className="primary" disabled={chosen.length<2} onClick={()=>dialog.current.showModal()}>Comparar agora <ArrowUpRight size={15}/></button>
      <button aria-label="Limpar seleção" onClick={()=>select([])}><X size={15}/></button>
    </motion.div>}
    <Comparison chosen={chosen} dialog={dialog}/>
  </div>
}
createRoot(root).render(<MotionConfig reducedMotion="user"><Catalogue/></MotionConfig>);

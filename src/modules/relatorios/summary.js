import {metricRow} from '../../components/metrics.js';
import {element} from '../../components/controls.js';
import {euro} from '../../core/formatters.js';

const integer=new Intl.NumberFormat('pt-PT',{maximumFractionDigits:0});
const percent=new Intl.NumberFormat('pt-PT',{style:'percent',maximumFractionDigits:1});
export const money=value=>value==null?'—':euro.format(value);
export const count=value=>value==null?'—':integer.format(value);
export const ratio=value=>value==null?'—':percent.format(value);

export function section(parent,title,css='') {
  const block=element('section',null,parent);
  block.className='panel '+css;
  element('h2',title,block);
  return block;
}

export function metrics(parent,items) {
  const grid=metricRow(parent,items.map(([glyph,label,value])=>[glyph,label,value]));
  grid.classList.add('insights-metrics');
  items.forEach(([, , ,note],i)=>{
    if(note)element('small',note,grid.children[i]);
  });
  return grid;
}

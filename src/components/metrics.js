import {element} from './controls.js';
import {icon} from '../../cms/admin.ui.mjs';

export function metricRow(parent,entries,button){
  const grid=element('div',null,parent);
  grid.className='dashboard-metrics day-metrics';
  for(const [glyph,label,value,action] of entries){
    const card=action?button(null,grid,action):element('article',null,grid);
    card.classList.add('day-metric');
    const symbol=element('div',null,card);
    symbol.append(icon(glyph));
    element('span',label,card);
    element('strong',value??'—',card);
  }
  return grid;
}

export function badge(parent,label,status){
  const tag=element('span',label,parent);
  tag.className='status-tag';
  tag.dataset.state=status;
  return tag;
}
export function avatar(parent,name){
  const initials=String(name||'').trim().split(/\s+/).slice(0,2).map(part=>part.charAt(0)).join('');
  const circle=element('span',initials.toLocaleUpperCase('pt-PT')||'·',parent);
  circle.className='contact-initials';
  circle.setAttribute('aria-hidden','true');
}

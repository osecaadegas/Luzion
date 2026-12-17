import {createEventBus} from './eventBus.js';
import {createStore} from './store.js';

export function createRegistry(){
  const areas=new Map();
  const events=createEventBus();
  const state=createStore({area:null,loading:false});
  function register(area){
    if(areas.has(area.label))throw Error('Área repetida: '+area.label);
    areas.set(area.label,area);
    return area;
  }
  function extend(label,{actions=[],filters=[],fields=[],onEnter}={}){
    if(!areas.has(label))return;
    const entry=areas.get(label);
    for(const [key,items] of Object.entries({actions,filters,fields}))
      (entry[key]??=[]).push(...items);
    if(onEnter)entry.onEnter=onEnter;
  }
  function mounted(area,root){
    const extension=areas.get(area.label);
    extension?.onEnter?.({root,actions:extension.actions,filters:extension.filters,fields:extension.fields});
    events.emit('mounted',{label:area.label,root});
  }
  return {areas,register,extend,state,events,mounted};
}

import {createEventBus} from './eventBus.js';
export function createStore(initial){
  const events=createEventBus();
  let state=Object.freeze({...initial});
  return {
    get:()=>state,
    set(patch){
      const previous=state;
      state=Object.freeze({...previous,...patch});
      events.emit('change',{previous,state});
    },
    subscribe:fn=>events.on('change',fn)
  };
}

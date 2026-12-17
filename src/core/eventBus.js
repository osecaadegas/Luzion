export function createEventBus(){
  const target=new EventTarget();
  return {
    on(type,handler,options) {
      const receive=event=>handler(event.detail);
      target.addEventListener(type,receive,options);
      return ()=>target.removeEventListener(type,receive);
    },
    emit(type,detail){target.dispatchEvent(new CustomEvent(type,{detail}));}
  };
}

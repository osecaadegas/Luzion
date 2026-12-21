// Each CRM session refreshes independently; returning to a tab also catches up.
export function startLiveRefresh({refresh,connected=()=>true,visible=()=>!document.hidden,
  target=document,windowTarget=window,interval=8000,onError=()=>{},
  schedule=setInterval,cancel=clearInterval}) {
  let busy=false,stopped=false;
  const run=async()=>{
    if(stopped)return;
    if(!connected()){stop();return;}
    if(!visible() || busy)return;
    busy=true;
    try {await refresh(()=>!stopped && connected());}
    catch(error){if(!stopped)onError(error);}
    finally {busy=false;}
  };
  const stop=()=>{
    if(stopped)return;
    stopped=true;cancel(timer);
    target.removeEventListener('visibilitychange',run);
    for(const event of ['focus','online'])windowTarget.removeEventListener(event,run);
  };
  const timer=schedule(run,interval);
  target.addEventListener('visibilitychange',run);
  for(const event of ['focus','online'])windowTarget.addEventListener(event,run);
  return {refresh:run,stop};
}

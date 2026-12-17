import {readPreference,writePreference} from '../../../cms/admin.ui.mjs';

export const channelNames={
  website:'Website',website_chat:'Chat do site',website_form:'Formulário do site',manual:'Registo manual',whatsapp:'WhatsApp',
  paid:'Publicidade paga',social:'Redes sociais',partner:'Parceiro',email:'Email',organic:'Pesquisa orgânica',other:'Outro',
  __direct__:'Venda sem contacto ou campanha'
};
export const channelLabel=id=>Object.hasOwn(channelNames,id)?channelNames[id]:id || 'Sem origem';
export const fundingStages={approved:'Aprovado',pending:'Em análise',declined:'Recusado',not_applicable:'Sem financiamento'};
export const share=(value,total)=>value==null || !Number(total)?null:Number(value)/Number(total);
export const monthStart=date=>date.slice(0,7)+'-01';
export const includesGoal=filters=>filters.from===monthStart(filters.until) &&
  !filters.channel && !filters.category && !filters.affiliate && !filters.supplier;

export function salesIntervals(daily,from,until) {
  const ms=86400000;
  const start=Date.parse(from),end=Date.parse(until);
  const days=(end-start)/ms+1;
  const size=days<=7?1:days<=42?7:Math.ceil(days/10);
  const key=t=>new Date(t).toISOString().slice(0,10);
  const bins=Array.from({length:Math.ceil(days/size)},(_,n)=>({
    from:key(start+n*size*ms),until:key(Math.min(end,start+((n+1)*size-1)*ms)),units:0,revenue:0
  }));
  for(const entry of daily) {
    if(entry.day<from || entry.day>until) continue;
    const bin=bins[Math.floor((Date.parse(entry.day)-start)/ms/size)];
    bin.units+=Number(entry.units);
    bin.revenue=Math.round((bin.revenue+Number(entry.revenue))*100)/100;
  }
  return bins;
}

export async function fetchOverview(db,filters) {
  const args={p_from:filters.from,p_until:filters.until,p_category:filters.category || null,p_supplier:filters.supplier || null,
    p_channel:filters.channel || null,p_affiliate:filters.affiliate || null};
  let response=await db.rpc('cms_sales_breakdown',args);
  // Only retry on a deployment with the original RPC. An authorization error is final.
  if(['PGRST202','42883'].includes(response.error?.code))response=await db.rpc('cms_admin_overview',args);
  if(response.error || response.data?.units==null)throw Error('Não foi possível carregar o relatório.');
  return response.data;
}

export async function monthlyGoal({db,goalKey,memberId},until) {
  const month=monthStart(until);
  const key=month.slice(0,7);
  const user=memberId?.();
  const old=readPreference(goalKey)?.[key];
  const previous=Number.isInteger(old) && old>=1 && old<=100000?old:null;
  const remote=user?await db.from('cms_sales_goals').select('units').eq('user_id',user).eq('goal_month',month).maybeSingle():null;
  const local=!remote || ['PGRST205','42P01'].includes(remote.error?.code);
  if(!local && remote.error)throw Error('Não foi possível consultar a meta.');
  return {
    units:remote?.data?.units ?? previous,
    local,
    migrated:remote?.data?.units!=null,
    async save(units) {
      if(!Number.isInteger(units) || units<1 || units>100000 || memberId?.()!==user)throw Error('Verifique a conta e a quantidade.');
      if(!local) {
        const {error}=await db.from('cms_sales_goals').upsert({user_id:user,goal_month:month,units},{onConflict:'user_id,goal_month'});
        if(error)throw Error('Não foi possível guardar a meta. Tente novamente.');
      }
      writePreference(goalKey,{...readPreference(goalKey),[key]:units});
      if(local && readPreference(goalKey)?.[key]!==units)throw Error('O navegador não permitiu guardar a meta.');
    }
  };
}

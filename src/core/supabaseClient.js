let connection;
export function getConnection(){
  return connection ??= (async()=>{
    const response=await fetch('/admin/config.json');
    if(!response.ok) throw new Error('Configuração indisponível.');
    const {url,key,publicOrigin,supportAssistantName}=await response.json();
    return {db:window.supabase.createClient(url,key,{auth:{flowType:'pkce'}}),publicOrigin,supportAssistantName};
  })().catch(error=>{connection=null;throw error;});
}

export async function query(operation) {
  const {data,error}=await operation;
  if(error) throw Object.assign(new Error(error.message),{code:error.code});
  return data;
}
export function createApiClient(db) {
  return async function salesRequest(path,method='GET',body,extraHeaders={}) {
    if(!/^\/admin\//.test(path))throw new Error('Destino inválido.');
    const {session}=await query(db.auth.getSession());
    if(!session)throw new Error('Inicia sessão para continuar.');
    const headers={...extraHeaders,Authorization:'Bearer '+session.access_token};
    if(body)headers['Content-Type']='application/json';
    const response=await fetch(path,{method,headers,...(body && {body:JSON.stringify(body)})});
    const result=await response.json().catch(()=>{throw new Error('Resposta indisponível. Tenta novamente.');});
    if(!response.ok)throw Object.assign(new Error(result.message || 'Não foi possível concluir o pedido.'),{code:result.code,status:response.status});
    return result;
  };
}

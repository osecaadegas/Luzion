import { sign } from 'node:crypto';

const tokenUrl='https://oauth2.googleapis.com/token';
const scopes={ga4:'https://www.googleapis.com/auth/analytics.readonly',search:'https://www.googleapis.com/auth/webmasters.readonly'};
const cache=new Map();
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');

async function getToken(provider,account) {
  const cached=cache.get(provider);
  if(cached?.expires>Date.now()+60000) return cached.value;
  const now=Math.floor(Date.now()/1000);
  const claims=encode({iss:account.client_email,scope:scopes[provider],aud:tokenUrl,iat:now,exp:now+3600});
  const assertion=encode({alg:'RS256',typ:'JWT',kid:account.private_key_id})+'.'+claims;
  const signature=sign('RSA-SHA256',Buffer.from(assertion),account.private_key).toString('base64url');
  const response=await fetch(tokenUrl,{method:'POST',body:new URLSearchParams({
    grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:assertion+'.'+signature
  }),signal:AbortSignal.timeout(7000)});
  if(!response.ok) throw new Error('A conta de serviço Google não conseguiu autenticar-se.');
  const token=await response.json();
  if(typeof token.access_token!=='string') throw new Error('A Google não devolveu um token válido.');
  cache.set(provider,{value:token.access_token,expires:Date.now()+Number(token.expires_in || 600)*1000});
  return token.access_token;
}

function configured() {
  return {
    ga4:process.env.LUZION_GA4_PROPERTY_ID || '',
    search:process.env.LUZION_SEARCH_CONSOLE_SITE || '',
    credentials:Boolean(process.env.LUZION_GOOGLE_REPORTS_SERVICE_ACCOUNT)
  };
}

export async function googleReport(provider) {
  const config=configured();
  if(provider==='status') return {ga4:Boolean(config.ga4 && config.credentials),search:Boolean(config.search && config.credentials)};
  if(!Object.hasOwn(scopes,provider)) throw new Error('Fornecedor desconhecido.');
  if(!config.credentials || !config[provider]) throw new Error('Configure a propriedade e a conta de serviço no ambiente de alojamento.');
  if(provider==='ga4' && !/^\d{4,20}$/.test(config.ga4)) throw new Error('Indique o ID numérico da propriedade Analytics.');
  if(provider==='search' && !/^(?:sc-domain:[a-z0-9.-]+|https:\/\/[a-z0-9.-]+\/[^\s?&#]*)$/i.test(config.search)) {
    throw new Error('Indique a propriedade Search Console tal como foi verificada na Google.');
  }
  let account;
  try {account=JSON.parse(process.env.LUZION_GOOGLE_REPORTS_SERVICE_ACCOUNT);}
  catch {throw new Error('O JSON da conta de serviço Google é inválido.');}
  if(!account?.client_email || !account.private_key) throw new Error('A credencial da conta de serviço está incompleta.');
  const token=await getToken(provider,account);
  const ga=provider==='ga4';
  const end=new Date();end.setUTCDate(end.getUTCDate()-3);
  const start=new Date(end);start.setUTCDate(start.getUTCDate()-29);
  const dates={startDate:start.toISOString().slice(0,10),endDate:end.toISOString().slice(0,10)};
  const metrics=['sessions','totalUsers','screenPageViews'];
  const response=await fetch(ga
    ? 'https://analyticsdata.googleapis.com/v1beta/properties/'+config.ga4+':runReport'
    : 'https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(config.search)+'/searchAnalytics/query',{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(ga?{dateRanges:[dates],metrics:metrics.map(name=>({name}))}:{...dates,rowLimit:1}),
    signal:AbortSignal.timeout(9000)
  });
  if(response.status===403) throw new Error('A API ou o acesso de leitura à propriedade ainda não está autorizado.');
  if(!response.ok) throw new Error('A Google recusou a consulta. Confirme a propriedade e o acesso.');
  const data=await response.json();
  const row=data.rows?.[0];
  return {dates,values:row?(ga?Object.fromEntries(metrics.map((name,index)=>[name,Number(row.metricValues[index].value)])):
    {clicks:row.clicks,impressions:row.impressions,ctr:row.ctr,position:row.position}):null};
}

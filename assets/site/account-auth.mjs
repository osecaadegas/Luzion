let connection;
export function accountClient() {
  connection ??= (async()=>{
    const config=await fetch('/admin/config.json');
    if(!config.ok) throw new Error('Serviço de conta indisponível.');
    const {url,key}=await config.json();
    if(!window.supabase) await new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='/admin/supabase.js';script.onload=resolve;script.onerror=reject;document.head.append(script);
    });
    return window.supabase.createClient(url,key,{auth:{flowType:'pkce'}});
  })();
  return connection;
}
const favouritesKey='luzion-favourites-v1';
export function localFavourites() {
  try {const ids=JSON.parse(localStorage.getItem(favouritesKey));return Array.isArray(ids)?ids.filter(id=>typeof id==='string').slice(0,200):[];}
  catch {return [];}
}
export function storeFavourites(value) {
  try {localStorage.setItem(favouritesKey,JSON.stringify(value));}catch { /* Storage is optional. */ }
}
export async function websiteSession() {
  try {
    if(!Object.keys(localStorage).some(key=>/^sb-[a-z0-9]+-auth-token$/.test(key))) return null;
    const db=await accountClient();
    return (await db.auth.getSession()).data.session;
  } catch {return null;}
}

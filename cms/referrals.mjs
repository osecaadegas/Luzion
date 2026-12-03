import { randomUUID } from 'node:crypto';
import qrcode from 'qrcode-generator';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const codePattern=/^[A-Z0-9][A-Z0-9-]{2,39}$/;
const pathPattern=/^\/([a-z0-9][a-z0-9-]*\/){0,12}$/;
const utmKeys=['utm_source','utm_medium','utm_campaign','utm_content','utm_term'];
export const safeReferralDestination=value=>typeof value==='string' && pathPattern.test(value)
  && !/^\/(?:admin|api|assets|account|parceiros|r|media)(?:\/|$)/.test(value);
export const referralCode=value=>typeof value==='string' && codePattern.test(value.trim().toUpperCase()) ? value.trim().toUpperCase() : null;

function cookie(req,name) {
  const found=String(req.headers.cookie || '').split(';').map(part=>part.trim()).find(part=>part.startsWith(name+'='));
  const value=found?.slice(name.length+1);
  return uuid.test(value || '') ? value : null;
}
export const referralVisit=req=>cookie(req,'luzion_ref');

export async function referralIdentity(req,db) {
  const token=/^Bearer ([\w.-]{10,8192})$/.exec(req.headers.authorization || '')?.[1];
  if(!token) return null;
  const {data,error}=await db.auth.getUser(token);
  return !error && data.user?.email_confirmed_at ? data.user : null;
}

async function bodyOf(req) {
  let bytes=0;
  const chunks=[];
  for await(const part of req) {
    bytes+=part.length;
    if(bytes>4096) throw new RangeError();
    chunks.push(part);
  }
  const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!data || Array.isArray(data) || typeof data!=='object') throw new TypeError();
  return data;
}

export function referralHandlers({db,service,send,origin,fromSite,allow}) {
  const reply=(res,status,value,cookies)=>send(res,status,JSON.stringify(value),'application/json; charset=utf-8',{
    'Cache-Control':'no-store',...(cookies?{'Set-Cookie':cookies}:{})
  });
  const secure=origin.startsWith('https:')?'; Secure':'';
  const setCookie=(name,value,age)=>`${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${secure}`;
  async function resolve(code) {
    const value=referralCode(code);
    if(!value) return null;
    const {data,error}=await service.rpc('cms_resolve_referral',{p_code:value});
    if(error) throw error;
    return data;
  }
  async function redirect(req,res,raw) {
    const code=await resolve(raw);
    if(code?.status!=='active' || !safeReferralDestination(code.destination)) {
      return send(res,404,'Código de referência indisponível.','text/plain; charset=utf-8',{'Cache-Control':'no-store'});
    }
    const query=new URLSearchParams({ref:code.code});
    const previous=new URL(req.url,origin).searchParams;
    for(const key of utmKeys) {
      const value=previous.get(key);
      if(value && /^[\w.-]{1,80}$/.test(value)) query.set(key,value);
    }
    return send(res,302,'','text/plain; charset=utf-8',{'Location':code.destination+'?'+query,'Cache-Control':'no-store'});
  }
  async function qr(res,raw) {
    const code=await resolve(raw);
    if(code?.status!=='active') return reply(res,404,{message:'Código de referência indisponível.'});
    const image=qrcode(0,'M');
    image.addData(new URL('/r/'+encodeURIComponent(code.code),origin).href);
    image.make();
    return send(res,200,image.createSvgTag({cellSize:6,margin:24,scalable:true}),'image/svg+xml; charset=utf-8',{
      'Cache-Control':'public,max-age=60','Content-Security-Policy':"default-src 'none'; sandbox"
    });
  }
  async function post(req,res,path) {
    if(!fromSite(req)) return reply(res,403,{message:'Origem inválida.'});
    if(!allow(req)) return reply(res,429,{message:'Aguarde antes de tentar novamente.'});
    if(path==='/api/referrals/clear') return reply(res,200,{ok:true},['luzion_ref','luzion_ref_visitor'].map(key=>setCookie(key,'',0)));
    let input;
    try {input=await bodyOf(req);}
    catch(error) {return reply(res,error instanceof RangeError?413:400,{message:'Pedido inválido.'});}
    if(path==='/api/referrals/validate') {
      const result=await resolve(input.code);
      return reply(res,200,{status:result?.status || 'unknown',discount:result?.discount || null});
    }
    if(path==='/api/referrals/visit') {
      const code=referralCode(input.code);
      if(input.consent!==true || !code || !uuid.test(input.event || '')) return reply(res,400,{message:'Código ou preferência inválidos.'});
      const visitor=cookie(req,'luzion_ref_visitor') || randomUUID();
      const {data,error}=await service.rpc('cms_record_referral',{
        p_code:code,p_visitor:visitor,p_selected:referralVisit(req),p_event:input.event,
        p_landing:safeReferralDestination(input.landing)?input.landing:'/',
        p_source:typeof input.source==='string' && /^[a-z0-9.-]{1,200}$/i.test(input.source)?input.source.toLowerCase():null,
        p_utm:Object.fromEntries(utmKeys.filter(key=>typeof input.utm?.[key]==='string' && /^[\w.-]{1,80}$/.test(input.utm[key])).map(key=>[key,input.utm[key]])),
      });
      if(error) throw error;
      if(!data?.id) return reply(res,404,{message:'Código inválido, inativo ou expirado.'});
      return reply(res,200,{ok:true,code:data.code},[setCookie('luzion_ref',data.id,data.max_age),
        setCookie('luzion_ref_visitor',visitor,Math.max(90*86400,data.max_age))]);
    }
    const visit=referralVisit(req);
    if(!visit) return reply(res,200,{bound:false});
    if(path==='/api/referrals/bind') {
      const user=await referralIdentity(req,db);
      if(!user) return reply(res,401,{message:'Inicie sessão.'});
      const {data,error}=await service.rpc('cms_bind_referral',{p_visit:visit,p_customer:user.id});
      if(error) throw error;
      return reply(res,200,{bound:data});
    }
    const product=typeof input.product==='string' && /^[a-z0-9-]{1,100}$/.test(input.product)?input.product:null;
    const {data,error}=await service.rpc('cms_referral_contact_reference',{p_visit:visit,p_product:product});
    if(error) throw error;
    return reply(res,200,{reference:data});
  }
  return {redirect,qr,post};
}

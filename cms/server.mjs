import {messengerWebhook,createMessengerTransport} from './messenger.mjs';
import {requestLanguage,supportedLanguage} from '../assets/site/languages.mjs';
import {publicTranslationTexts,translatePublicTexts} from './site-language.mjs';
import {loadPublicParts,loadPublicPartImage} from './public-parts.mjs';
import { enquiryContext, contextFields } from './enquiry-context.mjs';
import { classify, saveSummary } from './marta-triage.mjs';
import { createServer } from 'node:http';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cookiePolicyPath, publicRobots, createRenderer } from '../scripts/render-site.mjs';
import { dbClient, loadSite, productFromRow } from './data.mjs';
import { business as publicBusiness, supportAssistantName } from '../data/site.mjs';
import { campaignCode, extendedTrafficEvent, trafficEvent, visitId } from './traffic.mjs';
import { googleReport } from './google-reports.mjs';
import { metaConversionsConfigured, sendMetaLead } from './meta-conversions.mjs';
import { vendorConfig } from '../assets/site/vendor-config.mjs';
import { isSupplierPhoto } from '../assets/site/supplier-photos.mjs';
import { studioFile } from '../assets/site/product-studio.mjs';
import { referralCode, referralHandlers, referralIdentity, referralVisit, safeReferralDestination } from './referrals.mjs';
import { createSupportAssistant, supportChatHandler } from './support-chat.mjs';
import { validEnquiryPhone } from '../assets/site/support-chat-links.mjs';
import { whatsappWebhook } from './whatsapp.mjs';
import { createMetaTransport, createSalesDispatch, salesId } from './sales-dispatch.mjs';
import { preferredCallTime } from './support-chat-commercial.mjs';
import { crmConversation } from './crm-conversation.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key, SUPABASE_SERVICE_ROLE_KEY: secret,
  PORT = '3000' } = process.env;
const preview = process.env.VERCEL_ENV === 'preview';
const PUBLIC_ORIGIN = process.env.PUBLIC_ORIGIN ||
  (process.env.VERCEL_URL ? 'https://' + process.env.VERCEL_URL : 'http://localhost:3000');
if (!url || !key || (!key.startsWith('sb_publishable_') && !validAnonKey(key))) {
  throw new Error('Configure SUPABASE_URL e uma chave pública Supabase.');
}
if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url)) {
  throw new Error('SUPABASE_URL deve utilizar HTTPS.');
}
function validAnonKey(value) {
  try { return JSON.parse(Buffer.from(value.split('.')[1], 'base64url')).role === 'anon'; }
  catch { return false; }
}

const origin = new URL(PUBLIC_ORIGIN);
if (origin.origin !== PUBLIC_ORIGIN || (origin.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(origin.hostname))) {
  throw new Error('PUBLIC_ORIGIN deve ser a origem pública HTTPS, sem barra final.');
}
const canonicalOrigin = new URL(publicBusiness.domain).origin;
const canonicalHostname = new URL(canonicalOrigin).hostname;
const requestOrigins = new Set([PUBLIC_ORIGIN, canonicalOrigin]);
if (!canonicalHostname.startsWith('www.')) requestOrigins.add('https://www.' + canonicalHostname);
for (const hostname of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]) {
  if (hostname) requestOrigins.add('https://' + hostname);
}
if (process.env.LUZION_REQUEST_ORIGIN) {
  const extraOrigin = new URL(process.env.LUZION_REQUEST_ORIGIN);
  if (extraOrigin.origin !== process.env.LUZION_REQUEST_ORIGIN || extraOrigin.protocol !== 'https:') {
    throw new Error('LUZION_REQUEST_ORIGIN deve ser uma origem HTTPS, sem barra final.');
  }
  requestOrigins.add(extraOrigin.origin);
}
function fromSite(req) {
  const fetchSite = req.headers['sec-fetch-site'];
  return requestOrigins.has(req.headers.origin) && (!fetchSite || fetchSite === 'same-origin');
}
const db = dbClient(url, key);
const service = secret ? dbClient(url, secret) : null;
const trafficEnabled = Boolean(service && process.env.LUZION_TRAFFIC_ENABLED === 'true' &&
  (!preview || process.env.LUZION_TRAFFIC_PREVIEW_ENABLED === 'true'));
const formConfig = JSON.parse(await readFile(resolve(root,'data/site-config.json'),'utf8'));
let publicCache, publicLoad, partsCache, partsLoad;
async function publicParts(){
 if(partsCache?.expires>Date.now())return partsCache.data;
 partsLoad??=loadPublicParts(service).then(data=>{partsCache={data,expires:Date.now()+10000};return data;}).finally(()=>{partsLoad=null;});
 return partsLoad;
}
async function publicSite() {
  if (process.env.VERCEL_ENV!=='production') return loadSite(db);
  if(publicCache?.expires>Date.now()) return publicCache.data;
  publicLoad ??= loadSite(db).then(data=>{
    publicCache={data,expires:Date.now()+10000};return data;
  }).finally(()=>{publicLoad=null;});
  return publicLoad;
}
const mime = { '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8','.png':'image/png','.jpeg':'image/jpeg','.jpg':'image/jpeg','.avif':'image/avif',
  '.webp':'image/webp','.svg':'image/svg+xml','.pdf':'application/pdf','.mp4':'video/mp4','.ico':'image/x-icon' };
const campaignDocuments = new Map([
  ['termos-natal-2026','Luzion_Termos_Campanha_Natal_2026.pdf'],
  ['inscricao-antecipada-am','Luzion_Autorizacao_Inscricao_Antecipada_AM.pdf']
]);
const send = (res, code, body, type = 'text/html; charset=utf-8', headers = {}) => {
  res.writeHead(code, { ...(preview ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}), 'Content-Type': type, 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'strict-origin-when-cross-origin', ...headers });
  res.end(body);
};
const json = (res, code, payload) => send(res,code,JSON.stringify(payload),'application/json; charset=utf-8',{'Cache-Control':'no-store'});
const rate = new Map();
const trafficRate = new Map();
const trafficSalt = randomBytes(32);
function acceptAttempt(ip, records = rate, limit = 5, ttl = 600000) {
  const now = Date.now();
  for (const [key, record] of records) if (record.until <= now) records.delete(key);
  if (!records.has(ip) && records.size >= 10000) return false;
  const entry = records.get(ip) || { count: 0, until: now + ttl };
  entry.count++;
  records.set(ip,entry);
  return entry.count <= limit;
}
const referralRate=new Map();
const supportChatRate = new Map();
const supportChatOrigins = new Set([...requestOrigins, publicBusiness.domain, 'https://www.' + new URL(publicBusiness.domain).hostname,
  ...(formConfig.supportChatEndpoint ? [new URL(formConfig.supportChatEndpoint).origin] : [])]);
const assistant = createSupportAssistant({
  responseLanguage: undefined,
  service,
  apiKey: process.env.GEMINI_API_KEY,
  model: process.env.GEMINI_CHAT_MODEL || undefined,
  gatewayModel: process.env.GEMINI_CHAT_GATEWAY_MODEL || undefined,
  getGatewayToken: req => process.env.VERCEL === '1' && process.env.VERCEL_ENV === 'production'
    && typeof req.headers['x-vercel-oidc-token'] === 'string' ? req.headers['x-vercel-oidc-token'] : '',
  loadSite: () => loadSite(db)
});
const supportChat = supportChatHandler({
  assistant, origins: supportChatOrigins, send, service,
  allow: req => {
    const address = process.env.VERCEL === '1' ? req.headers['x-vercel-forwarded-for'] : req.socket?.remoteAddress;
    const ip = typeof address === 'string' ? address.split(',')[0].trim() : 'unknown';
    const bucket = createHmac('sha256', trafficSalt).update(ip).digest('hex');
    return acceptAttempt(bucket, supportChatRate, 8, 60000) && acceptAttempt('all', supportChatRate, 90, 60000);
  }
});
const messengerSettings={enabled:process.env.MESSENGER_ENABLED==='true',pageId:process.env.MESSENGER_PAGE_ID,appId:process.env.MESSENGER_APP_ID,verifyToken:process.env.MESSENGER_VERIFY_TOKEN,appSecret:process.env.MESSENGER_APP_SECRET || process.env.WHATSAPP_APP_SECRET,accessToken:process.env.MESSENGER_PAGE_ACCESS_TOKEN,graphVersion:process.env.MESSENGER_GRAPH_VERSION || 'v27.0'};
const messengerTransport=createMessengerTransport(messengerSettings);
const messenger=messengerWebhook({service,assistant,send,publicOrigin:publicBusiness.domain,settings:messengerSettings,transport:messengerTransport});
const whatsappSettings = {
  verifyToken: process.env.WHATSAPP_VERIFY_TOKEN,
  appSecret: process.env.WHATSAPP_APP_SECRET,
  accessToken: process.env.WHATSAPP_ACCESS_TOKEN,
  phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
  martaTestPhone: process.env.WHATSAPP_MARTA_TEST_PHONE,
  testDriveFlowId: process.env.WHATSAPP_TEST_DRIVE_FLOW_ID,
  salesLeadTemplateName: process.env.WHATSAPP_SALES_LEAD_TEMPLATE_NAME,
  salesLeadTemplateLanguage: process.env.WHATSAPP_SALES_LEAD_TEMPLATE_LANGUAGE,
  graphVersion: process.env.WHATSAPP_GRAPH_VERSION || undefined
};
const whatsappTransport = createMetaTransport(whatsappSettings);
const salesDispatch = createSalesDispatch({ service, transport: whatsappTransport, publicOrigin: publicBusiness.domain, settings: whatsappSettings });
const whatsapp = whatsappWebhook({
  service, assistant, send, publicOrigin: publicBusiness.domain,
  settings: whatsappSettings, transport: whatsappTransport, sales: salesDispatch
});
const referrals=referralHandlers({db,service,send,origin:PUBLIC_ORIGIN,fromSite,
  allow:req=>{
    const ip=process.env.VERCEL==='1'?req.headers['x-vercel-forwarded-for']:req.socket?.remoteAddress;
    return typeof ip!=='string' || acceptAttempt(createHmac('sha256',trafficSalt).update(ip).digest('hex'),referralRate,50,60000);
  }});
async function submit(req,res) {
  if (!fromSite(req)) return json(res,403,{success:false,message:'Origem inválida.'});
  const address=process.env.VERCEL==='1'?req.headers['x-vercel-forwarded-for']:req.socket?.remoteAddress;
  if (typeof address==='string' && !acceptAttempt(createHmac('sha256',trafficSalt).update(address).digest('hex'))) {
    return json(res,429,{success:false,message:'Aguarde antes de repetir o pedido.'});
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 32000) return json(res,413,{success:false,message:'Pedido demasiado grande.'});
    chunks.push(chunk);
  }
  let form;
  try {
    form = await new Request(PUBLIC_ORIGIN,{method:'POST',headers:{'Content-Type':req.headers['content-type'] || ''},body:Buffer.concat(chunks)}).formData();
  } catch { return json(res,400,{success:false,message:'Formato inválido.'}); }
  const get = name => typeof form.get(name) === 'string' ? form.get(name).trim() : '';
  const name = get('nome'), email = get('email'), message = get('mensagem'), phone = get('telefone'), company = get('empresa');
  const sandrine = get('origem') === 'sandrine';
  const chatSessionId = get('chat_session_id');
  const chatKey = sandrine && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(chatSessionId)
    ? createHash('sha256').update(chatSessionId.toLowerCase()).digest('hex') : null;
  const notifyTeam = async leadId => {
    if (!chatKey || preview) return;
    try {
      if (await salesDispatch.prepare(leadId, null, preferredCallTime(message))) await salesDispatch.flush({ leadId });
    } catch (error) { console.warn('Website sales contact notification failed', { code: error.code || 'unavailable' }); }
  };
  const preference = get('preferencia_contacto');
  const emailValid = email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const chatContact = ['telefone', 'email'].includes(preference) && (preference === 'telefone' ? validEnquiryPhone(phone) : emailValid)
    && (!email || emailValid) && (!phone || validEnquiryPhone(phone));
  if (get('botcheck') || !get('privacidade_confirmada') || name.length<2 || name.length>150 ||
      !(sandrine ? chatContact : emailValid) ||
      message.length<2 || message.length>5000 || phone.length>80 || company.length>150) {
    return json(res,400,{success:false,message:'Verifique os dados do pedido.'});
  }
  const details = enquiryContext(get);
  for (const field of ['tipo_pedido','quantidade','localidade','aplicacao','data_preferida','horario_preferido','codigo_postal_entrega','marketing']) {
    details[field] = get(field).slice(0,1000);
  }
  if (sandrine) details.preferencia_contacto = preference;
  const slug = get('produto');
  let productId = null;
  if (slug && /^[a-z0-9-]{1,100}$/.test(slug)) {
    const { data,error } = await db.from('cms_products').select('id').eq('slug',slug).maybeSingle();
    if (error) throw error;
    productId = data?.id || null;
  }
  const code=campaignCode(get('utm_campaign'));
  let campaign;
  if(code) {
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const {data,error}=await service.from('cms_campaigns').select('id').eq('code',code).eq('archived',false).lte('starts_on',today)
      .or('ends_on.is.null,ends_on.gte.'+today).maybeSingle();
    if(error) console.error('Lead attribution unavailable',error.code);
    else campaign=data?.id;
  }
  const requestId=get('request_id');
  const advertisingConsent=get('advertising_consent')==='sim';
  const id=visitId.test(requestId)?requestId:randomUUID();
  const enquiryRow={
    id,
    ...(campaign?{campaign_id:campaign}:{}),
    name,email:email || null,message,phone,company,details,product_id:productId,source:sandrine?'sandrine':get('source_page').slice(0,500) || '/contactos/'
  };
  const explicitCode=get('codigo_referencia');
  if(explicitCode && !referralCode(explicitCode)) return json(res,400,{success:false,message:'Código de referência inválido.'});
  const referral=get('referral_consent')==='sim' ? referralVisit(req) : null;
  const verified=await referralIdentity(req,db);
  const customer=verified && verified.email?.toLowerCase()===email.toLowerCase() ? verified.id : null;
  let error;
  if(explicitCode || referral || customer || chatKey) {
    const params={p_row:enquiryRow,p_code:explicitCode || null,p_visit:referral,p_customer:customer};
    const result=chatKey ? await service.rpc('luzion_submit_web_chat_enquiry',{...params,p_chat_key:chatKey})
      : await service.rpc('cms_referral_enquiry',params);
    error=result.error;
    if(error?.code==='P0001') return json(res,400,{success:false,message:error.message});
    if(!error && result.data===false) return json(res,200,{success:true,leadId:id});
  } else {
    ({error}=await service.from('cms_enquiries').insert(enquiryRow));
  }
  if(error?.code==='23505' && visitId.test(requestId)) return json(res,200,{success:true,leadId:id});
  if (error) throw error;
  if (sandrine && !preview) {
    let history=[];
    if (chatKey) {
      try {
        const session=await service.from('luzion_web_chat_sessions').select('history')
          .eq('session_key',chatKey).eq('crm_enquiry_id',id).maybeSingle();
        if (session.error) throw session.error;
        history=session.data?.history || [];
      } catch(error) { console.warn('Marta enquiry history unavailable',error.code || 'storage'); }
    }
    const lead=classify([...history,message],true);
    await saveSummary(service,id,lead);
    if (lead.rating==='QUENTE') await notifyTeam(id);
  }
  form.delete('chat_session_id');
  if (!preview && process.env.WEB3FORMS_NOTIFY === 'true') {
    form.set('access_key',formConfig.web3formsAccessKey);
    for (const field of [...contextFields,'email_to','redirect','subject','from_name','utm_campaign','request_id','advertising_consent','referral_consent']) form.delete(field);
    try {
      const result = await fetch('https://api.web3forms.com/submit',{method:'POST',body:form,signal:AbortSignal.timeout(5000)});
      if (!result.ok || !(await result.json()).success) console.error('Web3Forms notification rejected');
    } catch { console.error('Web3Forms notification failed'); }
  }
  if(!preview && metaConversionsConfigured() && advertisingConsent && email) {
    try {
      const {data}=await db.from('cms_settings').select('data').eq('id','business').maybeSingle();
      const {metaPixel}=vendorConfig(data?.data?.integrations);
      if(metaPixel && !await sendMetaLead({pixel:metaPixel,id,email,userAgent:String(req.headers['user-agent'] || ''),
        eventUrl:new URL('/contactos/',PUBLIC_ORIGIN).href})) console.error('Meta conversion not confirmed');
    } catch {console.error('Meta conversion unavailable');}
  }
  return json(res,201,{success:true,leadId:id});
}
async function serveFile(res,relative, headers = {}) {
  const file = resolve(root,relative);
  if (!file.startsWith(resolve(root)+sep) || !mime[extname(file)]) return send(res,404,'Não encontrado.');
  try { return send(res,200,await readFile(file),mime[extname(file)],headers); }
  catch (error) { if (error.code === 'ENOENT') return send(res,404,'Não encontrado.'); throw error; }
}

async function recordTraffic(req,res) {
  if (!trafficEnabled) return json(res,503,{success:false});
  const requestOrigin=req.headers.origin;
  if (!fromSite(req)) return json(res,403,{success:false});
  if (req.headers['content-type']?.split(';')[0]!=='application/json') return json(res,415,{success:false});
  const chunks=[];
  let length=0;
  for await (const chunk of req) {
    length+=chunk.length;
    if(length>2048) return json(res,413,{success:false});
    chunks.push(chunk);
  }
  let body;
  try { body=JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return json(res,400,{success:false}); }
  const event=trafficEvent(body,req.headers,{vercel:process.env.VERCEL==='1',origin:requestOrigin});
  if (!event) return send(res,204,'','text/plain',{'Cache-Control':'no-store'});
  const address=process.env.VERCEL==='1' ? req.headers['x-vercel-forwarded-for'] : req.socket?.remoteAddress;
  if (typeof address==='string') {
    const bucket=createHmac('sha256',trafficSalt).update(address).digest('hex');
    if(!acceptAttempt(bucket,trafficRate,120,60000)) return json(res,429,{success:false});
  }
  const extended=body.eventId ? extendedTrafficEvent(body,event) : null;
  if(body.eventId && !extended) return json(res,400,{success:false});
  const {error}=await service.rpc(extended?'cms_ingest_event':'cms_record_visit',extended || event);
  if(error) {
    console.error('Traffic recording failed',error.code);
    return json(res,503,{success:false});
  }
  return send(res,204,'','text/plain',{'Cache-Control':'no-store'});
}

async function readAdminMember(req) {
  const auth=/^Bearer ([\w.-]+)$/.exec(req.headers.authorization || '');
  if(!auth) return {status:401};
  const authenticated=dbClient(url,key,auth[1]);
  const {data:identity,error}=await authenticated.auth.getUser(auth[1]);
  if(error || !identity.user) return {status:401};
  const {data:member}=await authenticated.from('cms_users').select('role').eq('user_id',identity.user.id).eq('enabled',true).maybeSingle();
  return {status:member?200:403,authenticated,role:member?.role,user:identity.user.id};
}

async function salesAdmin(req,res,path) {
  const identity=await readAdminMember(req);
  if(identity.status!==200)return json(res,identity.status,{message:'Acesso recusado.'});
  const manager=['super','admin'].includes(identity.role);
  if(!service)return json(res,503,{message:'Gestão da equipa indisponível.'});
  if(req.method!=='GET' && !fromSite(req))return json(res,403,{message:'Origem inválida.'});

  const conversationRoute=/^\/admin\/sales-leads\/([^/]+)\/conversation$/.exec(path);
  if(conversationRoute)return crmConversation({req,res,id:conversationRoute[1],identity,service,transport:whatsappTransport,messengerTransport,json});

  const leadRoute=/^\/admin\/sales-leads\/([^/]+)\/(claim|retry)$/.exec(path);
  if(leadRoute) {
    const [,id,action]=leadRoute;
    if(req.method!=='POST' || !salesId.test(id))return json(res,404,{message:'Pedido não encontrado.'});
    if(action==='retry') {
      if(!manager)return json(res,403,{message:'Acesso recusado.'});
      const {data,error}=await service.from('cms_enquiries').select('id').eq('id',id)
        .not('sales_contact_requested_at','is',null).maybeSingle();
      if(error)throw error;
      if(!data)return json(res,404,{message:'Não há pedido de contacto nesta ficha.'});
      const {data:conversations,error:readError}=await service.from('luzion_whatsapp_leads').select('phone_number')
        .eq('crm_enquiry_id',id).order('updated_at',{ascending:false}).limit(1);
      if(readError)throw readError;
      await salesDispatch.prepare(id,conversations?.[0]?.phone_number || null,null);
      return json(res,200,await salesDispatch.flush({leadId:id,retry:true}));
    }
    const result=await salesDispatch.claim(id,{user:identity.user});
    if(result.status==='forbidden')return json(res,403,{message:'Este alerta não está disponível para a tua conta comercial.'});
    if(result.status==='taken')return json(res,409,{message:salesDispatch.claimReply(result)});
    return json(res,200,{leadId:result.leadId,message:'A lead ficou atribuída a ti.'});
  }

  if(!manager)return json(res,403,{message:'Acesso recusado.'});
  const agents=service.from('luzion_sales_agents');
  const fields='id,name,phone,crm_user_id,active,sort_order';
  const id=path.startsWith('/admin/sales-agents/')?path.slice('/admin/sales-agents/'.length):null;
  if(req.method==='GET' && !id) {
    const {data,error}=await agents.select(fields).is('archived_at',null).order('sort_order').order('name');
    if(error)throw error;
    return json(res,200,{agents:data,templateConfigured:salesDispatch.hasTemplate});
  }
  if(id && !salesId.test(id))return json(res,404,{message:'Comercial não encontrado.'});
  const now=new Date().toISOString();
  if(req.method==='DELETE' && id) {
    const {data,error}=await agents.update({active:false,archived_at:now,updated_at:now}).eq('id',id)
      .is('archived_at',null).select('id').maybeSingle();
    if(error)throw error;
    return json(res,data?200:404,data?{removed:true}:{message:'Comercial não encontrado.'});
  }
  if(!((req.method==='POST' && !id) || (req.method==='PATCH' && id)))return json(res,405,{message:'Método indisponível.'});
  const chunks=[];
  let size=0;
  for await(const chunk of req) {
    size+=chunk.length;
    if(size>4096)return json(res,413,{message:'Dados demasiado extensos.'});
    chunks.push(chunk);
  }
  let body;
  try {body=JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {return json(res,400,{message:'Formato inválido.'});}
  const name=typeof body?.name==='string'?body.name.trim():'';
  const phone=typeof body?.phone==='string'?body.phone.trim():'';
  const crmUser=body?.crm_user_id || null;
  if(name.length<2 || name.length>100 || !/^\+[1-9]\d{6,14}$/.test(phone) || (crmUser && !salesId.test(crmUser))
      || typeof body.active!=='boolean')return json(res,400,{message:'Indica um nome e um número internacional válido, como +351 seguido do número.'});
  if(crmUser) {
    const {data,error}=await service.from('cms_users').select('user_id').eq('user_id',crmUser).eq('enabled',true)
      .in('role',['super','admin','commercial']).maybeSingle();
    if(error)throw error;
    if(!data)return json(res,400,{message:'Seleciona uma conta comercial ou administrativa ativa.'});
  }
  const values={name,phone,crm_user_id:crmUser,active:body.active,updated_at:now};
  if(id) {
    const {data:previous,error:readError}=await service.from('luzion_sales_agents').select('phone').eq('id',id).is('archived_at',null).maybeSingle();
    if(readError)throw readError;
    if(!previous)return json(res,404,{message:'Comercial não encontrado.'});
    if(previous.phone!==phone)values.last_whatsapp_inbound_at=null;
  }
  const operation=id?agents.update(values).eq('id',id).is('archived_at',null):agents.insert(values);
  const {data,error}=await operation.select(fields).maybeSingle();
  if(error?.code==='23505')return json(res,409,{message:'O número ou a conta CRM já estão associados a outro comercial.'});
  if(error)throw error;
  return json(res,data?(id?200:201):404,data || {message:'Comercial não encontrado.'});
}

async function productPreview(req,res) {
  const {status,authenticated,role}=await readAdminMember(req);
  if(!['super','admin','manager'].includes(role)) return json(res,status===401?401:403,{message:'Acesso recusado.'});
  const chunks=[];
  let length=0;
  for await (const chunk of req) {
    length+=chunk.length;
    if(length>100000) return json(res,413,{message:'A pré-visualização excede o tamanho permitido.'});
    chunks.push(chunk);
  }
  let draft;
  try {draft=JSON.parse(Buffer.concat(chunks).toString('utf8'));}
  catch {return json(res,400,{message:'Dados de pré-visualização inválidos.'});}
  if(!draft || typeof draft.name!=='string' || typeof draft.category_id!=='string' ||
    !/^[a-z0-9][a-z0-9-]{0,99}$/.test(draft.slug) || typeof draft.data!=='object' || !draft.data) {
    return json(res,400,{message:'Indique um nome, uma categoria e um endereço válidos.'});
  }
  const [{data:categories,error:categoryError},site]=await Promise.all([
    authenticated.from('cms_categories').select('id,parent_id,name,slug,template_id').limit(1000),loadSite(db)
  ]);
  if(categoryError) throw categoryError;
  const map=new Map(categories.map(item=>[item.id,item]));
  const category=map.get(draft.category_id);
  if(!category) return json(res,400,{message:'Selecione uma categoria existente.'});
  let root=category, template=category.template_id, route='';
  while(map.has(root.parent_id)) {
    route=root.slug+(route?'/'+route:'');
    root=map.get(root.parent_id);
    template ||= root.template_id;
  }
  const {data:definitions,error:definitionError}=await authenticated.from('cms_specifications').select().eq('category_id',template || root.id);
  if(definitionError) throw definitionError;
  if(!site.categories.some(item=>item.id===root.id)) {
    site.categories.push({id:root.id,slug:root.slug,name:root.name,description:'',subcategories:[]});
  }
  const product=productFromRow(draft,root,{...category,route},definitions);
  await Promise.all(product.images.slice(0,20).map(async image=>{
    if(!image.src.startsWith('/media/')) return;
    const {data}=await authenticated.storage.from('luzion-derivatives').createSignedUrl(image.src.slice('/media/'.length),180);
    if(data?.signedUrl) image.src=data.signedUrl;
  }));
  product.mainImage=product.images[0].src;
  const renderer=createRenderer({...site,dynamic:true});
  return send(res,200,renderer.productPage(product),'text/html; charset=utf-8',{'Cache-Control':'no-store','X-Robots-Tag':'noindex,nofollow'});
}

async function reportIntegration(req,res,provider) {
  const {status,role,user}=await readAdminMember(req);
  if(!['super','admin','manager','analyst'].includes(role)) return json(res,status===401?401:403,{message:'Acesso recusado.'});
  if(provider!=='status' && !acceptAttempt('report:'+user,rate,30,60000)) return json(res,429,{message:'Aguarde antes de repetir a verificação.'});
  try {
    const report=await googleReport(provider);
    if(provider==='status') {
      const {data}=await db.from('cms_settings').select('data').eq('id','business').maybeSingle();
      report.tags=vendorConfig(data?.data?.integrations);
      report.metaConversions=Boolean(report.tags.metaPixel && metaConversionsConfigured());
    }
    return json(res,200,report);
  }
  catch(error) {return json(res,502,{message:error.message});}
}

export async function handleRequest(req,res,rewrittenPath) {
  try {
    const path = rewrittenPath ?? new URL(req.url,PUBLIC_ORIGIN).pathname;
    if (path === '/api/site-language') {
      if (req.method !== 'GET') return json(res,405,{error:'Method not allowed'});
      const params=new URL(req.url,PUBLIC_ORIGIN).searchParams;
      const language=supportedLanguage(params.get('lang'));
      const page=params.get('page');
      if(!language || !page || !/^\/([a-z0-9-]+\/){0,12}$/.test(page)) return json(res,400,{error:'Invalid language or page'});
      const config=await publicSite();
      const renderer=createRenderer({...config,dynamic:true,trafficEnabled:true,enquiryEndpoint:'/api/enquiries'});
      const render=renderer.routes().get(page);
      if(!render) return json(res,404,{error:'Page unavailable'});
      if(!acceptAttempt('translations-all',rate,30,60000)) return json(res,429,{error:'Please try later'});
      const source=publicTranslationTexts(await render());
      if(source.length>1800 || source.join('').length>150000) return json(res,503,{error:'Translation unavailable'});
      try {
        const translations=await translatePublicTexts(source,language,{apiKey:process.env.GEMINI_API_KEY,model:process.env.GEMINI_CHAT_MODEL || undefined,
          gatewayToken:process.env.VERCEL==='1' && process.env.VERCEL_ENV==='production'?req.headers['x-vercel-oidc-token']:'',gatewayModel:process.env.GEMINI_CHAT_GATEWAY_MODEL || undefined});
        return send(res,200,JSON.stringify({language,source,translations}),'application/json; charset=utf-8',{'Cache-Control':'public, max-age=300, s-maxage=3600'});
      } catch { return json(res,503,{error:'Translation temporarily unavailable'}); }
    }
    if (path === '/api/messenger') return await messenger(req,res);
    if (path === '/api/support-chat') return await supportChat(req, res);
    if (path==='/admin/sales-agents' || path.startsWith('/admin/sales-agents/') || path.startsWith('/admin/sales-leads/'))
      return await salesAdmin(req,res,path);
    if (path === '/api/whatsapp') return await whatsapp(req, res);
    if(req.method==='POST' && /^\/api\/referrals\/(validate|visit|clear|bind|contact)$/.test(path)) {
      return service ? await referrals.post(req,res,path) : json(res,503,{message:'Referências indisponíveis.'});
    }
    if (req.method === 'POST' && path === '/api/traffic') return await recordTraffic(req,res);
    if (req.method === 'POST' && path === '/admin/product-preview') return await productPreview(req,res);
    if (req.method === 'POST' && path === '/api/enquiries') {
      if (!service) return json(res,503,{success:false,message:'O envio de pedidos está desativado neste ambiente.'});
      return await submit(req,res);
    }
    if (req.method !== 'GET') return send(res,405,'Método indisponível.');
    const referralQr=/^\/r\/([A-Za-z0-9-]{3,40})\/qr\.svg$/.exec(path);
    if(referralQr && service) return await referrals.qr(res,referralQr[1]);
    const referralLink=/^\/r\/([A-Za-z0-9-]{3,40})\/?$/.exec(path);
    if(referralLink && service) return await referrals.redirect(req,res,referralLink[1]);
    if(path==='/privacidade/'||path==='/privacidade'){res.writeHead(308,{Location:'/politica-privacidade/'});res.end();return;}
    if (path === '/politica-cookies' || path === '/politica-cookies/') {
      res.writeHead(308,{Location:cookiePolicyPath});return res.end();
    }
    const adminHeaders = { 'X-Robots-Tag':'noindex, nofollow','Cache-Control':'no-store','X-Frame-Options':'DENY' };
    const campaignDocument=/^\/admin\/documents\/([a-z0-9-]+)\.pdf$/.exec(path);
    if(campaignDocument) {
      const filename=campaignDocuments.get(campaignDocument[1]);
      if(!filename) return send(res,404,'Documento não encontrado.');
      const identity=await readAdminMember(req);
      if(identity.status!==200)return json(res,identity.status,{message:'Acesso recusado.'});
      return serveFile(res,'cms/campaign-documents/'+filename,{
        ...adminHeaders,'Content-Disposition':`attachment; filename="${filename}"`,Vary:'Authorization'
      });
    }
    if (path === '/admin/config.json') return json(res,200,{url,key,publicOrigin:publicBusiness.domain,supportAssistantName});
    // A Vercel serve estes ficheiros pelo CDN. Em desenvolvimento usa a mesma origem.
    if (!process.env.VERCEL && /^\/admin\/(?:admin(?:\.[\w-]+)*\.(?:js|css|mjs)|chunks\/[\w.-]+\.(?:js|jpg|webp|svg|woff2))$/.test(path)) {
      return serveFile(res,'.vercel-static'+path,adminHeaders);
    }
    const integration=/^\/admin\/integrations\/(status|ga4|search)$/.exec(path);
    if(integration) return await reportIntegration(req,res,integration[1]);
    if (['/admin','/admin/','/admin/login','/admin/login/'].includes(path)) return await serveFile(res,'cms/admin.html',adminHeaders);
    if (path === '/admin/manifest.webmanifest')return send(res,200,await readFile(resolve(root,'cms/admin.webmanifest')),'application/manifest+json',adminHeaders);
    if (path === '/admin/crm-icon.png' || path === '/admin/crm-icon-512.png')return serveFile(res,'cms/'+path.split('/').at(-1),adminHeaders);
    if (path === '/admin/admin.js') return await serveFile(res,'cms/admin.js',adminHeaders);
    if (path === '/admin/admin.ui.mjs') return await serveFile(res,'cms/admin.ui.mjs',adminHeaders);
    if (path === '/admin/admin.dashboard.mjs') return await serveFile(res,'cms/admin.dashboard.mjs',adminHeaders);
    if (path === '/admin/admin.analytics.mjs') return await serveFile(res,'cms/admin.analytics.mjs',adminHeaders);
    if (path === '/admin/admin.commerce.mjs') return await serveFile(res,'cms/admin.commerce.mjs',adminHeaders);
    if (path === '/admin/admin.referrals.mjs') return await serveFile(res,'cms/admin.referrals.mjs',adminHeaders);
    if (path === '/admin/admin.procurement.mjs') return await serveFile(res,'cms/admin.procurement.mjs',adminHeaders);
    if (path === '/admin/admin.procurement-xlsx.mjs') return await serveFile(res,'cms/admin.procurement-xlsx.mjs',adminHeaders);
    if (path === '/admin/procurement-excel.js') return await serveFile(res,'node_modules/exceljs/dist/exceljs.min.js',adminHeaders);
    if (path === '/admin/procurement-zip.js') return await serveFile(res,'node_modules/fflate/umd/index.js',adminHeaders);
    if (path === '/admin/admin.css') return await serveFile(res,'cms/admin.css',adminHeaders);
    if (path === '/admin/supabase.js') return await serveFile(res,'node_modules/@supabase/supabase-js/dist/umd/supabase.js',adminHeaders);
    if (/^\/media\/[a-f0-9-]+\/(?:display|thumb)\.webp$/.test(path)) {
      const {data,error} = await db.storage.from('luzion-derivatives').download(path.slice(7));
      return error ? send(res,404,'Imagem indisponível.') : send(res,200,Buffer.from(await data.arrayBuffer()),'image/webp',{'Cache-Control':'public,max-age=60'});
    }
    if (path.startsWith('/assets/') || /^\/legalidades\/[a-z-]+\.html$/.test(path)) {
      const decoded = decodeURIComponent(path);
      const currentPhoto = studioFile(decoded);
      if (currentPhoto !== decoded) return send(res,302,'','text/plain; charset=utf-8',{Location:currentPhoto});
      if (isSupplierPhoto(decoded)) return send(res,404,'Não encontrado.');
      if (decoded.includes('\\') || decoded.split('/').some(part => part === '..' || part.startsWith('.'))) return send(res,404,'Não encontrado.');
      return await serveFile(res,decoded.slice(1));
    }
    // Temporarily withdrawn while retail prices are reviewed. Block direct URLs too.
    if (path === '/pecas' || path.startsWith('/pecas/')) {
      return send(res,404,'Página indisponível.','text/plain; charset=utf-8',{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'});
    }
    const partImage=/^\/pecas\/imagens\/([a-f0-9-]{36})[.]jpg$/.exec(path);
    if(partImage){
      const image=await loadPublicPartImage(service,partImage[1]);
      return image?send(res,200,image.body,image.type,{'Cache-Control':'public, max-age=3600'}):send(res,404,'Imagem indisponível.');
    }
    if (path === '/robots.txt') return send(res,200,preview ? 'User-agent: *\nDisallow: /\n' : publicRobots,'text/plain; charset=utf-8');
    const config = await publicSite();
    const categoryAlias=/^\/categorias\/([a-z0-9-]+)\/?$/.exec(path);
    if(categoryAlias) {
      const matched=config.categories.find(category=>category.slug===categoryAlias[1]);
      if(safeReferralDestination(matched?.path)) {
        return send(res,308,'','text/plain; charset=utf-8',{Location:matched.path+new URL(req.url,PUBLIC_ORIGIN).search});
      }
    }
    const business=preview || process.env.PUBLIC_ORIGIN?{...config.business,domain:PUBLIC_ORIGIN}:config.business;
    const vendors=preview?{}:{...config.vendors,
      ...(config.vendors.metaPixel && metaConversionsConfigured() && service?{metaConversions:true}:{})};
    const chatEnquiry = Boolean(service && path === '/contactos/' && new URL(req.url,PUBLIC_ORIGIN).searchParams.get('origem') === 'sandrine');
    let partsData={};
    if(path==='/pecas/' || path==='/pecas'){
      try{partsData={spareParts:await publicParts()};}
      catch{partsData={spareParts:[],partsUnavailable:true};}
    }
    const renderer = createRenderer({...config,...partsData,business,vendors,enquiryEndpoint:service || preview ? '/api/enquiries' : null,trafficEnabled,dynamic:true,chatEnquiry});
    if (path === '/sitemap.xml') return send(res,200,renderer.sitemapFor(await renderer.getPages()).sitemap,'application/xml; charset=utf-8');
    const pages = renderer.routes();
    const oldProduct=/^\/produtos\/([a-z0-9-]{1,100})\/?$/.exec(path);
    if(oldProduct && !pages.has(path) && !pages.has(path+'/')) {
      const {data:redirect}=await db.from('cms_product_redirects').select('product_id').eq('slug',oldProduct[1]).maybeSingle();
      const published=config.publishedProducts.find(product=>product.id===redirect?.product_id);
      if(published) {
        const destination=new URL(req.url,PUBLIC_ORIGIN);
        destination.searchParams.delete('__cms_path');
        res.writeHead(308,{Location:'/produtos/'+published.slug+'/'+destination.search});return res.end();
      }
    }
    if (!path.endsWith('/') && !path.startsWith('//') && pages.has(path+'/')) {
      res.writeHead(308,{Location:path+'/'+new URL(req.url,PUBLIC_ORIGIN).search});return res.end();
    }
    const html=await (pages.get(path) || renderer.notFoundPage)();
    const localized=html.replace('<html lang="pt-PT"','<html lang="pt-PT" data-site-language="'+requestLanguage(req,process.env.VERCEL==='1')+'"');
    return send(res,pages.has(path)?200:404,localized,'text/html; charset=utf-8',{'Cache-Control':'private, no-cache','Vary':'Accept-Language, X-Vercel-IP-Country'});
  } catch (error) {
    console.error('CMS request failed:',error.code || error.name || 'unknown');
    return send(res,503,'Serviço temporariamente indisponível.','text/plain; charset=utf-8');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createServer((req,res) => handleRequest(req,res)).listen(Number(PORT));
}

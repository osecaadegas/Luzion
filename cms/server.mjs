import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRenderer } from '../scripts/render-site.mjs';
import { dbClient, loadSite } from './data.mjs';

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
const db = dbClient(url, key);
const service = secret ? dbClient(url, secret) : null;
const formConfig = JSON.parse(await readFile(resolve(root,'data/site-config.json'),'utf8'));
const mime = { '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8','.png':'image/png','.jpeg':'image/jpeg','.jpg':'image/jpeg','.avif':'image/avif',
  '.webp':'image/webp','.svg':'image/svg+xml','.pdf':'application/pdf','.mp4':'video/mp4','.ico':'image/x-icon' };
const send = (res, code, body, type = 'text/html; charset=utf-8', headers = {}) => {
  res.writeHead(code, { ...(preview ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}), 'Content-Type': type, 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'strict-origin-when-cross-origin', ...headers });
  res.end(body);
};
const json = (res, code, payload) => send(res,code,JSON.stringify(payload),'application/json; charset=utf-8',{'Cache-Control':'no-store'});
const rate = new Map();
function acceptAttempt(ip) {
  const now = Date.now();
  for (const [key, record] of rate) if (record.until <= now) rate.delete(key);
  if (!rate.has(ip) && rate.size >= 10000) return false;
  const entry = rate.get(ip) || { count: 0, until: now + 600000 };
  entry.count++;
  rate.set(ip,entry);
  return entry.count <= 5;
}
async function submit(req,res) {
  if (req.headers.origin !== PUBLIC_ORIGIN) return json(res,403,{success:false,message:'Origem inválida.'});
  if (!acceptAttempt(req.socket.remoteAddress)) return json(res,429,{success:false,message:'Aguarde antes de repetir o pedido.'});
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
  if (get('botcheck') || !get('privacidade_confirmada') || name.length<2 || name.length>150 ||
      email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      message.length<2 || message.length>5000 || phone.length>80 || company.length>150) {
    return json(res,400,{success:false,message:'Verifique os dados do pedido.'});
  }
  const details = {};
  for (const field of ['tipo_pedido','quantidade','localidade','aplicacao','data_preferida','horario_preferido','codigo_postal_entrega','marketing']) {
    details[field] = get(field).slice(0,1000);
  }
  const slug = get('produto');
  let productId = null;
  if (slug && /^[a-z0-9-]{1,100}$/.test(slug)) {
    const { data,error } = await db.from('cms_products').select('id').eq('slug',slug).maybeSingle();
    if (error) throw error;
    productId = data?.id || null;
  }
  const {error} = await service.from('cms_enquiries').insert({
    name,email,message,phone,company,details,product_id:productId,source:get('source_page').slice(0,500) || '/contactos/'
  });
  if (error) throw error;
  if (!preview && process.env.WEB3FORMS_NOTIFY === 'true') {
    form.set('access_key',formConfig.web3formsAccessKey);
    for (const field of ['email_to','redirect','subject','from_name']) form.delete(field);
    try {
      const result = await fetch('https://api.web3forms.com/submit',{method:'POST',body:form,signal:AbortSignal.timeout(5000)});
      if (!result.ok || !(await result.json()).success) console.error('Web3Forms notification rejected');
    } catch { console.error('Web3Forms notification failed'); }
  }
  return json(res,201,{success:true});
}
async function serveFile(res,relative, headers = {}) {
  const file = resolve(root,relative);
  if (!file.startsWith(resolve(root)+sep) || !mime[extname(file)]) return send(res,404,'Não encontrado.');
  try { return send(res,200,await readFile(file),mime[extname(file)],headers); }
  catch (error) { if (error.code === 'ENOENT') return send(res,404,'Não encontrado.'); throw error; }
}

export async function handleRequest(req,res,rewrittenPath) {
  try {
    const path = rewrittenPath ?? new URL(req.url,PUBLIC_ORIGIN).pathname;
    if (req.method === 'POST' && path === '/api/enquiries') {
      if (!service) return json(res,503,{success:false,message:'O envio de pedidos está desativado neste ambiente.'});
      return await submit(req,res);
    }
    if (req.method !== 'GET') return send(res,405,'Método indisponível.');
    const adminHeaders = { 'X-Robots-Tag':'noindex, nofollow','Cache-Control':'no-store','X-Frame-Options':'DENY' };
    if (path === '/admin/config.json') return json(res,200,{url,key});
    if (['/admin','/admin/','/admin/login','/admin/login/'].includes(path)) return await serveFile(res,'cms/admin.html',adminHeaders);
    if (path === '/admin/admin.js') return await serveFile(res,'cms/admin.js',adminHeaders);
    if (path === '/admin/admin.css') return await serveFile(res,'cms/admin.css',adminHeaders);
    if (path === '/admin/supabase.js') return await serveFile(res,'node_modules/@supabase/supabase-js/dist/umd/supabase.js',adminHeaders);
    if (/^\/media\/[a-f0-9-]+\/(?:display|thumb)\.webp$/.test(path)) {
      const {data,error} = await db.storage.from('luzion-derivatives').download(path.slice(7));
      return error ? send(res,404,'Imagem indisponível.') : send(res,200,Buffer.from(await data.arrayBuffer()),'image/webp',{'Cache-Control':'public,max-age=60'});
    }
    if (path.startsWith('/assets/') || /^\/legalidades\/[a-z-]+\.html$/.test(path)) {
      const decoded = decodeURIComponent(path);
      if (decoded.includes('\\') || decoded.split('/').some(part => part === '..' || part.startsWith('.'))) return send(res,404,'Não encontrado.');
      return await serveFile(res,decoded.slice(1));
    }
    if (path === '/robots.txt') return send(res,200,preview ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nDisallow: /admin\nSitemap: ' + PUBLIC_ORIGIN + '/sitemap.xml\n','text/plain; charset=utf-8');
    const config = await loadSite(db);
    if (preview || process.env.PUBLIC_ORIGIN) config.business.domain = PUBLIC_ORIGIN;
    const renderer = createRenderer({...config,enquiryEndpoint:service || preview ? '/api/enquiries' : null,dynamic:true});
    if (path === '/sitemap.xml') return send(res,200,renderer.sitemapFor(await renderer.getPages()).sitemap,'application/xml; charset=utf-8');
    const pages = renderer.routes();
    if (!path.endsWith('/') && !path.startsWith('//') && pages.has(path+'/')) { res.writeHead(308,{Location:path+'/'}); return res.end(); }
    return send(res,pages.has(path)?200:404,await (pages.get(path) || renderer.notFoundPage)(),'text/html; charset=utf-8',{'Cache-Control':'no-cache'});
  } catch (error) {
    console.error('CMS request failed:',error.code || error.name || 'unknown');
    return send(res,503,'Serviço temporariamente indisponível.','text/plain; charset=utf-8');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createServer((req,res) => handleRequest(req,res)).listen(Number(PORT));
}

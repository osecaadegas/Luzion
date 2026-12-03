export const visitId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const publicPath = /^\/([a-z0-9-]+\/){0,12}$/;
const hostName = /^[a-z0-9.-]{1,200}$/;
const events = new Set(['page_view','category_view','product_view','product_search','product_filter','whatsapp_click',
  'phone_click','email_click','contact_form_started','contact_form_submitted','financing_requested','test_drive_requested']);
const trackingKeys = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term'];
const catalogKey = /^[a-z0-9][a-z0-9-]{0,99}$/;

export function campaignCode(value) {
  return typeof value==='string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value) ? value : null;
}

export function extendedTrafficEvent(body, basic) {
  if (!visitId.test(body.eventId || '') || !visitId.test(body.visitor || '') || !events.has(body.event) ||
      typeof body.page !== 'string' || body.page.length>500 || !publicPath.test(body.page) ||
      /^\/(?:admin|api|assets|media)\//.test(body.page)) return null;
  const {p_path,...context}=basic;
  return {...context,p_entry:p_path,p_path:body.page,p_event_id:body.eventId,p_event:body.event,p_visitor:body.visitor,
    p_product:typeof body.product==='string' && catalogKey.test(body.product) ? body.product : null,
    p_category:typeof body.category==='string' && catalogKey.test(body.category) ? body.category : null,
    p_attribution:Object.fromEntries(trackingKeys.flatMap(key=>{
      const value=body.attribution?.[key];
      return typeof value==='string' && /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(value) ? [[key,value.toLowerCase()]] : [];
    }))};
}

const readHeader = (headers, name) => typeof headers[name] === 'string' ? headers[name] : '';

function geoValue(headers, name) {
  const value = readHeader(headers,name);
  if (!value) return null;
  try { return decodeURIComponent(value).replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,100) || null; }
  catch { return null; }
}

export function trafficEvent(body, headers, { vercel = false, origin }) {
  if (!body || typeof body.id !== 'string' || !visitId.test(body.id) ||
      typeof body.path !== 'string' || body.path.length > 500 || !publicPath.test(body.path) ||
      /^\/(?:admin|api|assets|media)\//.test(body.path)) return null;
  const ua = readHeader(headers,'user-agent').slice(0,512);
  if (/bot\b|crawler|spider|slurp|headless|preview\b/i.test(ua)) return null;
  const device = /ipad|tablet|kindle|silk|android(?!.*mobile)|macintosh.*mobile/i.test(ua) ? 'tablet' :
    /iphone|ipod|mobile|windows phone/i.test(ua) ? 'mobile' : ua ? 'desktop' : 'unknown';
  const country = vercel ? readHeader(headers,'x-vercel-ip-country') : '';
  const source = typeof body.source === 'string' ? body.source.toLowerCase() : '';
  const normalizeHost = host => host.replace(/^www\./,'');
  return {
    p_id: body.id, p_path: body.path,
    p_source: hostName.test(source) && normalizeHost(source) !== normalizeHost(new URL(origin).hostname) ? normalizeHost(source) : null,
    p_country: /^[A-Z]{2}$/.test(country) ? country : null,
    p_region: vercel ? geoValue(headers,'x-vercel-ip-country-region') : null,
    p_city: vercel ? geoValue(headers,'x-vercel-ip-city') : null,
    p_device: device
  };
}

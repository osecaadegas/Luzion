export const chatEnquirySessionStorage = 'luzion-marta-enquiry-session';

export const enquiryLabels = Object.freeze({
  informacao: 'Abrir formulário de contacto',
  'test-drive': 'Pedir um test drive',
  demonstracao: 'Pedir uma demonstração',
  proposta: 'Pedir uma proposta',
  financiamento: 'Pedir informações sobre financiamento',
  assistencia: 'Contactar a assistência',
  entrega: 'Pedir informações sobre a entrega'
});

export const publicProductSlug = value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,99}$/.test(value);

export function supportWhatsAppHref(value) {
  const number=typeof value==='string'?value.replace(/[\s()+-]/g,''):'';
  return /^[1-9]\d{7,14}$/.test(number)?'https://wa.me/'+number:null;
}

export function supportEnquiryPath(type, product) {
  if (!Object.hasOwn(enquiryLabels, type)) return null;
  const params = new URLSearchParams({ tipo: type });
  if (publicProductSlug(product)) params.set('produto', product);
  params.set('origem', 'sandrine');
  return `/contactos/?${params}#enquiry-form`;
}

export function supportLinkHref(path, endpoint, pageUrl, whatsapp) {
  if (typeof path !== 'string') return null;
  if (path===supportWhatsAppHref(whatsapp)) return path;
  if (/^\/(?:produtos\/(?:[a-z0-9-]+\/)?|contactos\/|assistencia\/|calculadora-poupanca\/)$/u.test(path)) return path;
  if (!path.startsWith('/contactos/?')) return null;
  const action = new URL(path, pageUrl);
  if (supportEnquiryPath(action.searchParams.get('tipo'), action.searchParams.get('produto')) !== path) return null;
  return new URL(path, new URL(endpoint, pageUrl).origin).href;
}

export function validEnquiryPhone(value) {
  const number = value.replace(/[\s()-]/g, '');
  return /^(?:[29]\d{8}|(?:\+|00)[1-9]\d{7,14})$/.test(number);
}

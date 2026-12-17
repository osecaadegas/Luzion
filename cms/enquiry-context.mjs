import { models, paletteFor, paintColours, finishesFor, wheels, cabins, roofFinishes } from '../assets/site/vehicle-configurations.mjs';

const utm = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term'];
const finishes = { cor:paintColours, interior:cabins, jantes:wheels, acabamento:roofFinishes };
export const contextFields = [...utm, ...Object.keys(finishes), 'category_id','campanha'];

// Only non-sensitive public identifiers. Never store the full URL or query.
export function enquiryContext(get) {
  const details = {};
  const slug = get('produto');
  const source = get('source_page');
  if (/^\/(?:[a-z0-9-]+\/)*$/.test(source) && source.length <= 250) details.source_page = source;
  if (/^[a-z0-9-]{1,100}$/.test(slug)) details.product_slug = slug;
  if (/^[a-z0-9_-]{1,80}$/i.test(get('category_id'))) details.category_id = get('category_id');
  for (const key of utm) {
    if (/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(get(key))) details[key] = get(key);
  }
  if (get('campanha') === 'natal-2026' && (!slug || ['luzion-tres-rodas','xiangyuan-sx-sq4'].includes(slug))) {
    details.campanha = 'natal-2026';
  }
  if (Object.hasOwn(models,slug)) {
    for (const [key,options] of Object.entries(finishes)) {
      const choices = key==='cor' ? paletteFor(slug,get('acabamento')) : key==='acabamento' ? finishesFor(slug) : options;
      const match = choices.find(item => item.id === get(key));
      if (match) details[key] = match.id;
      if (match && key === 'cor') details.cor_nome = match.label;
    }
  }
  return details;
}

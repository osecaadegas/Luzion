import { categories, products, specificationLabels } from '../data/catalogue.mjs';
import { business, mainRoutes } from '../data/site.mjs';

const quote = value => value == null ? 'null' : "'" + String(value).replaceAll("'", "''") + "'";
const json = value => quote(JSON.stringify(value)) + '::jsonb';
const statements = ['begin;', 'set local standard_conforming_strings=on;'];
function insert(table, record) {
  statements.push('insert into public.' + table + ' (' + Object.keys(record).join(',') +
    ') values (' + Object.values(record).join(',') + ') on conflict do nothing;');
}
for (const [order, category] of categories.entries()) {
  const { id, slug, name, subcategories, ...data } = category;
  insert('cms_categories', { id: quote(id), slug: quote(slug), name: quote(name), status: "'published'", homepage: true, display_order: order, data: json(data) });
  for (const [index, child] of subcategories.entries()) {
    const { slug, name, ...data } = child;
    insert('cms_categories', { id: quote(id + '-' + slug), parent_id: quote(id), slug: quote(slug), name: quote(name), status: "'published'", display_order: index, data: json(data) });
  }
  for (const [index, [key, label]] of Object.entries(specificationLabels[id]).entries()) {
    insert('cms_specifications', { category_id: quote(id), key: quote(key), label: quote(label), display_order: index });
  }
}
for (const [order, product] of products.entries()) {
  const { categoryId, subcategory, id, slug, name, model, status, price, featured, availability, ...data } = product;
  insert('cms_products', { id: quote(id), slug: quote(slug), name: quote(name), model: quote(model),
    category_id: quote(categoryId + '-' + subcategory), status: quote(status), price_mode: quote(price?.mode || 'request'),
    price: quote(price?.amount), vat_included: quote(price?.vatIncluded), featured, availability: quote(availability),
    display_order: order, data: json(data) });
}
insert('cms_settings', { id: "'business'", data: json({ ...business, mainRoutes }) });
for (const [id, title] of [['home','Início'],['about','Sobre nós'],['assistance','Assistência'],['companies','Empresas'],['contact','Contactos'],['privacy','Privacidade'],['cookies','Cookies'],['terms','Termos']]) {
  insert('cms_pages', { id: quote(id), title: quote(title) });
}
console.log(statements.join('\n') + '\ncommit;');

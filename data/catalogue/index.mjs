// Public catalogue source. A draft never appears in generated customer pages.
// Add specifications only when supported by a product sheet or the supplier.
import { categories, specificationLabels } from './categories.mjs';
import { ms03 } from './products/assisted-mobility.mjs';
import { amdMower } from './products/garden.mjs';
import { jiajiL6e, luzionMicrocar } from './products/microcars.mjs';
import { raiderS4, vespy } from './products/scooters.mjs';
import { xiangyuanProducts } from './products/xiangyuan.mjs';

export { categories, specificationLabels };

// This order is used by the catalogue, contact form and related product cards.
export const products = [
  luzionMicrocar,
  amdMower,
  ms03,
  raiderS4,
  jiajiL6e,
  vespy,
  ...xiangyuanProducts
];

export const publishedProducts = products.filter(product => product.status === 'published');

export function getCategory(idOrSlug) { return categories.find(category => category.id === idOrSlug || category.slug === idOrSlug); }
export function getProduct(slug) { return publishedProducts.find(product => product.slug === slug); }

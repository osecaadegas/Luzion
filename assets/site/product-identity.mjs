// Published URLs may change in the CMS; asset identities must remain stable.
const aliases = new Map([['sx-sq3','luzion-tres-rodas']]);
export const productIdentity = product => {
  if(typeof product==='string')return aliases.get(product)||product;
  // The SQ3 has retained this database ID while its public slug was edited.
  if(product?.id==='luzion-tres-rodas')return product.id;
  return aliases.get(product?.slug)||product?.slug;
};

import {productIdentity} from './product-identity.mjs';
const order=['xiangyuan-sx-sq4','luzion-tres-rodas','xiangyuan-sq4-cargo-box','xiangyuan-sq3-pickup','xiangyuan-sq4-pickup','raider-s4','vespy'];
export function compareCatalogueProducts(a,b){
  const rank=item=>{const index=order.indexOf(productIdentity(item));return index<0?order.length:index;};
  return rank(a)-rank(b);
}

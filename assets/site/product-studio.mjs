import { defaultPaintFor, paintPhotoFor } from './vehicle-configurations.mjs';

const manufacturer='/assets/manufacturer/xiangyuan/';
const sources=new Map([
  ['corta-relvas-amd',['/assets/site/category-garden.jpg','/assets/corta relvas/corta relvas e comando.png']],
  ['scooter-mobilidade-ms03',['/assets/cadeiras de mobilidade/cadeira mobilidade.png']],
  ['raider-s4',['/assets/E-scooters/E-scooter.png']],
  ['vespy',['/assets/E-scooters/cartaz-vespy-raider.png','/media/99a363ae-61d7-43f5-80a6-2cfc67bf48b5/display.webp']],
  ['luzion-tres-rodas',[manufacturer+'aera-sq3-blue-front.png']],
  ['xiangyuan-sx-sq4',[manufacturer+'sx-sq4-blue-front.png']],
  ['xiangyuan-sq3-pickup',[manufacturer+'sq3-pickup-1200.jpg']],
  ['xiangyuan-sq4-pickup',[manufacturer+'sq4-pickup-front-1200.jpg']],
  ['xiangyuan-sq4-cargo-box',[manufacturer+'sq4-cargo-front-1200.jpg']],
  ['xiangyuan-triciclo-lazer',[manufacturer+'tricycle-leisure-front-1200.jpg']]
]);

// Os endereços por slug continuam válidos no CMS e nas fichas guardadas.
// O catálogo estático precisa do nome exato do ficheiro, incluindo maiúsculas.
const aliases = new Map([
  ['corta-relvas-amd','Rossadora_teleguiada'],
  ['scooter-mobilidade-ms03','scooter-mobilidade_ms03'],
  ['raider-s4','raider_s4'],
  ['xiangyuan-sx-sq4','sq4'],
  ['xiangyuan-sq3-pickup','sq3-pickup'],
  ['xiangyuan-sq4-pickup','sq4-pickup'],
  ['xiangyuan-sq4-cargo-box','sq4-cargo-box'],
  ['xiangyuan-triciclo-lazer','SQ3-open-lateral']
].map(([previous,current])=>['/assets/product-studio/'+previous+'.webp','/assets/product-studio/'+current+'.webp']));
aliases.set('/assets/product-studio/luzion-microcarro-eletrico.webp','/assets/Luzion-carros/luzion-red-city.jpeg');
export const studioFile = path => aliases.get(path) || path;

export function studioCover(product,original=product.images?.[0]) {
  const source=original?.storagePath?'/media/'+original.storagePath:original?.src;
  const preview=paintPhotoFor(product.slug,defaultPaintFor(product.slug));
  if(!source || (source!==preview && !sources.get(product.slug)?.includes(source)))return null;
  return {
    src:'/assets/product-studio/'+product.slug+'.webp',
    alt:product.name+' em fundo de estúdio'
  };
}

export function withStudioCover(product,resolveCover=path=>path) {
  const cover=studioCover(product);
  if(!cover)return product;
  cover.src=resolveCover(cover.src);
  const note='A primeira imagem foi tratada digitalmente a partir de uma referência do modelo.';
  return {
    ...product,
    mainImage:cover.src,
    images:[cover,...product.images],
    mediaNote:[note,product.mediaNote].filter(Boolean).join(' ')
  };
}

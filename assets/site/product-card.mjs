import {productIdentity} from './product-identity.mjs';
const euros=new Intl.NumberFormat('de-DE',{maximumFractionDigits:2});
const catalogueImages={
  'retroescavadora':'/assets/products/yc20/yc20-sem-fundo.png',
  'luzion-tres-rodas':'/assets/configurador-xiangyuan/cores-luzion/sq3/03-sky-blue-transparent.png',
  'xiangyuan-sx-sq4':'/assets/configurador-xiangyuan/cores-luzion/sq4/03-sky-blue-transparent.png',
  'xiangyuan-sq3-pickup':'/assets/site/catalogue-images/sq3-pickup-frente_sem_fundo.png',
  'xiangyuan-sq4-pickup':'/assets/site/catalogue-images/sq4-pickup-frente_sem_fundo.png',
  'xiangyuan-sq4-cargo-box':'/assets/site/catalogue-images/sq4-cargo-box.png',
  'xiangyuan-triciclo-lazer':'/assets/site/catalogue-images/leisure-oposto_sem_fundo.png',
  'raider-s4':'/assets/site/catalogue-images/E-scooter_sem_fundo.png',
  'vespy':'/assets/site/catalogue-images/vespy.png',
  'corta-relvas-amd':'/assets/site/catalogue-images/corta_relvas_e_comando_sem_fundo.png',
  'mini-escavadora':'/assets/site/catalogue-images/mini_excavator_sem_fundo.png',
  'scooter-mobilidade-ms03':'/assets/site/catalogue-images/cadeira_mobilidade_sem_fundo.png'
};

// Reuse the supplied transparent product cutouts in both cards and detail galleries.
export const productCutout = product => catalogueImages[productIdentity(product)] || null;

export function catalogueCard(product,{imagePath,categoryName}={}) {
  const image=product.images?.[0];
  const cutout=!imagePath && productCutout(product);
  const price=product.price;
  return {
    name:product.name,
    category:categoryName,
    description:product.shortDescription,
    image:imagePath || cutout || image?.thumbnailSrc || product.mainImage || '/assets/site/product-fallback.svg',
    alt:image?.alt || product.name,
    // Framing belongs to the original photograph, not its replacement cutout.
    scale:cutout ? 100 : image?.scale || 100,
    crop:cutout ? false : Boolean(image?.crop),
    x:cutout ? 50 : image?.x ?? 50,
    y:cutout ? 50 : image?.y ?? 50,
    url:'/produtos/'+product.slug+'/',
    price:price?.mode==='unavailable'?'Temporariamente indisponível':price?.amount!=null
      ? (price.mode==='from'?'Desde ':'')+euros.format(price.amount)+' €' : 'Sob consulta'
  };
}

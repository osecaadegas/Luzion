const euros=new Intl.NumberFormat('de-DE',{maximumFractionDigits:2});

export function catalogueCard(product,{imagePath,categoryName}={}) {
  const image=product.images?.[0];
  const price=product.price;
  return {
    name:product.name,
    category:categoryName,
    description:product.shortDescription,
    image:imagePath || image?.thumbnailSrc || product.mainImage || '/assets/site/product-fallback.svg',
    alt:image?.alt || product.name,
    scale:image?.scale || 100,
    crop:Boolean(image?.crop),
    x:image?.x ?? 50,
    y:image?.y ?? 50,
    url:'/produtos/'+product.slug+'/',
    price:price?.mode==='unavailable'?'Temporariamente indisponível':price?.amount!=null
      ? (price.mode==='from'?'Desde ':'')+euros.format(price.amount)+' €' : 'Sob consulta'
  };
}

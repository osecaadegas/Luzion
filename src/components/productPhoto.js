import {studioCover,studioFile} from '../../assets/site/product-studio.mjs';
import {catalogueCard,productCutout} from '../../assets/site/product-card.mjs';
import {applyProductImageMask} from '../../assets/site/product-image-mask.mjs';

const fallback='/assets/site/product-fallback.svg';

export function productPhoto(image,db,product,{decorative=true,canSign=false}={}) {
  const cutout=productCutout(product);
  // The same approved alpha artwork is used everywhere in the CRM. Resolve it
  // before Storage so a late signed URL cannot replace it with an opaque photo.
  if(cutout) {
    image.alt=decorative?'':product.name;
    image.addEventListener('error',()=>{image.src=fallback;applyProductImageMask(image,fallback);},{once:true});
    image.src=cutout;
    applyProductImageMask(image,cutout);
    return;
  }
  const original=product.data?.images?.[0];
  const photo=studioCover(product,original)||original;
  const path=photo?.thumbnailPath || photo?.storagePath;
  const local=photo?.src?.startsWith('/assets/')?studioFile(photo.src):null;
  const imagePath=local || (path && product.status==='published'?'/media/'+path:null);
  const card=catalogueCard({name:product.name,slug:product.slug,images:[photo]},{imagePath});
  image.alt=decorative?'':card.alt;
  image.addEventListener('error',()=>{image.src=fallback;},{once:true});
  image.src=card.image;
  applyProductImageMask(image,card.image);
  if(!imagePath && path && canSign){
    // As imagens privadas mantêm o controlo de acesso do Storage.
    void db.storage.from('luzion-derivatives').createSignedUrl(path,300).then(({data})=>{
      if(data?.signedUrl && image.isConnected)image.src=data.signedUrl;
    }).catch(()=>{if(image.isConnected)image.src=fallback;});
  }
}

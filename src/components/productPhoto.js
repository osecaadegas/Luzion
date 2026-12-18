import {studioCover,studioFile} from '../../assets/site/product-studio.mjs';
import {catalogueCard} from '../../assets/site/product-card.mjs';

const fallback='/assets/site/product-fallback.svg';

export function productPhoto(image,db,product,{decorative=true,canSign=false}={}) {
  const original=product.data?.images?.[0];
  const photo=studioCover(product,original)||original;
  const path=photo?.thumbnailPath || photo?.storagePath;
  const local=photo?.src?.startsWith('/assets/')?studioFile(photo.src):null;
  const imagePath=local || (path && product.status==='published'?'/media/'+path:null);
  // Keep the curated landing/catalogue artwork in sync with the admin product cards.
  // These models have approved local artwork that must take precedence over an older
  // image stored in the CMS row.
  const curated=['luzion-tres-rodas','xiangyuan-sx-sq4','xiangyuan-triciclo-lazer'].includes(product.slug);
  const card=catalogueCard({name:product.name,slug:product.slug,images:[photo]},{imagePath:curated?undefined:imagePath});
  image.alt=decorative?'':card.alt;
  image.addEventListener('error',()=>{image.src=fallback;},{once:true});
  image.src=card.image;
  if(!imagePath && path && canSign){
    // As imagens privadas mantêm o controlo de acesso do Storage.
    void db.storage.from('luzion-derivatives').createSignedUrl(path,300).then(({data})=>{
      if(data?.signedUrl && image.isConnected)image.src=data.signedUrl;
    }).catch(()=>{if(image.isConnected)image.src=fallback;});
  }
}

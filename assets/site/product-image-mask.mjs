import {productImageMasks} from './product-image-masks-data.mjs';
import {studioFile} from './product-studio.mjs';

export function productImageMask(src) {
  if(typeof src!=='string')return null;
  try{return productImageMasks[studioFile(decodeURI(src))] || null;}catch{return null;}
}

export function productMaskStyle(src) {
  const mask=productImageMask(src);
  return mask ? `mask-image:url('${mask}');mask-mode:alpha;mask-size:contain;mask-position:center;mask-repeat:no-repeat;object-fit:contain;object-position:center` : '';
}

// Every gallery transition must update (or clear) its own matte. Keeping the RGB
// photograph as the source preserves the exact body paint, highlights and detail.
export function applyProductImageMask(image,src) {
  if(!image?.style)return;
  const mask=productImageMask(src);
  image.style.maskImage=mask ? `url('${mask}')` : '';
  image.style.maskMode='alpha';
  image.style.maskSize='contain';
  image.style.maskPosition='center';
  image.style.maskRepeat='no-repeat';
  image.style.objectFit='contain';
  image.style.objectPosition='center';
}

const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Measured native sizes. Unknown/CMS assets default to preserving the subject.
export const mediaAssets={
 '/assets/site/hero-1920.jpg':{width:1920,height:1405,position:'88% 50%'},
 '/assets/Luzion-carros/luzion-red-city.jpeg':{width:2400,height:1792,position:'90% 50%'},
 '/assets/campaigns/natal-2026/microcarro-creme.png':{width:1254,height:1254,position:'95% 50%'},
 '/assets/site/empresas-hero-pickup.png':{width:1376,height:768,position:'70% 50%'},
 '/assets/configurador-xiangyuan/interior-preto.jpg':{width:900,height:675,position:'90% 50%'},
 '/assets/mini escavadora/Red Mini Excavator Digging Soil.png':{width:1254,height:1254,position:'85% 50%'},
 '/assets/mini escavadora/Teal Excavator Digging Rural Field.png':{width:1254,height:1254,position:'88% 50%'},
 '/assets/mini escavadora/Red Mini Digger Excavating Field Soil.png':{width:1254,height:1254,position:'50% 50%'},
 '/assets/mini escavadora/Mini Excavator Clearing Rural Ground.png':{width:1672,height:941,position:'70% 50%'}
};
export function mediaFrameAttributes(src,{position}={}){
 const asset=mediaAssets[src];
 const panoramic=asset && Math.abs((asset.width/asset.height)/(16/9)-1)<.035;
 const focal=position||asset?.position||'70% 50%';
 const align=/^\d+(?:\.\d+)?%/.exec(focal)?.[0]||'70%';
 const source=encodeURI(String(src||'')).replace(/['"()]/g,c=>'%'+c.charCodeAt(0).toString(16));
 return `data-media-frame data-media-fit="${panoramic?'cover':'preserve'}" style="${escape(`--media-source:url('${source}');--media-position:${focal};--media-align:${align}`)}"`;
}

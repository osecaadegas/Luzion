const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Measured native sizes. Unknown/CMS assets default to preserving the subject.
export const mediaAssets={
 '/assets/construcao/aplicacao-espacos-reduzidos.jpg':{width:1600,height:1200,position:'50% 50%'},
 '/assets/construcao/aplicacao-preparacao-terrenos.jpg':{width:1600,height:1200,position:'50% 50%'},
 '/assets/construcao/aplicacao-movimentacao-materiais.jpg':{width:1600,height:1200,position:'50% 50%'},
 '/assets/construcao/luzion-obra-urbana-hero.webp':{width:1920,height:1080,position:'100% 50%'},
 '/assets/construcao/luzion-escavadora-em-obra.webp':{width:1920,height:1080,position:'50% 50%'},
 '/assets/construcao/luzion-escavadora-espacos-reduzidos.webp':{width:1920,height:1080,position:'100% 50%'},
 '/assets/site/hero-1920.jpg':{width:1920,height:1405,position:'88% 50%',hero:{zoom:1.65,maxHeight:80,top:-27,center:72,mobileCenter:50,subject:[.23,.24,.75,.75]}},
 '/assets/Luzion-carros/luzion-red-city.jpeg':{width:2400,height:1792,position:'90% 50%',hero:{zoom:1.6,top:-60,center:85,mobileCenter:68,subject:[.14,.495,.57,.985]}},
 '/assets/campaigns/natal-2026/microcarro-creme.png':{width:1254,height:1254,position:'95% 50%'},
 '/assets/site/empresas-hero-pickup.png':{width:1376,height:768,position:'70% 50%',hero:{zoom:1.2,top:-17,center:58,mobileCenter:35,subject:[.475,.25,.84,.91]}},
 '/assets/configurador-xiangyuan/interior-preto.jpg':{width:900,height:675,position:'90% 50%'},
 '/assets/mini escavadora/Red Mini Excavator Digging Soil.png':{width:1254,height:1254,position:'85% 50%'},
 '/assets/mini escavadora/Teal Excavator Digging Rural Field.png':{width:1254,height:1254,position:'88% 50%'},
 '/assets/mini escavadora/Red Mini Digger Excavating Field Soil.png':{width:1254,height:1254,position:'50% 50%'},
 '/assets/mini escavadora/Mini Excavator Clearing Rural Ground.png':{width:1672,height:941,position:'70% 50%'}
};
export function mediaFrameAttributes(src,{position,variant}={}){
 const asset=mediaAssets[src];
 const focus=variant==='hero'?asset?.hero:null;
 const panoramic=variant!=='hero' && asset && Math.abs((asset.width/asset.height)/(16/9)-1)<.035;
 const focal=position||asset?.position||'70% 50%';
 const align=/^\d+(?:\.\d+)?%/.exec(focal)?.[0]||'70%';
 const source=encodeURI(String(src||'')).replace(/['"()]/g,c=>'%'+c.charCodeAt(0).toString(16));
 const focusStyle=focus?`;--media-zoom:${focus.zoom};--media-max-height:${focus.maxHeight?focus.maxHeight+'vw':'10000px'};--media-top:${focus.top}%;--media-center:${focus.center}%;--media-mobile-center:${focus.mobileCenter}%`:'';
 const focusData=focus?` data-media-subject="${focus.subject.join(',')}"`:'';
 return `data-media-frame${variant==='hero'?' data-media-variant="hero"':''}${focusData} data-media-fit="${panoramic?'cover':'preserve'}" style="${escape(`--media-source:url('${source}');--media-position:${focal};--media-align:${align}${focusStyle}`)}"`;
}

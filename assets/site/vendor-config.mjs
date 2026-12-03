export const vendorFields={
  ga4Tag:['ID de medição GA4','G-[A-Z0-9]{5,20}'],
  adsTag:['ID Google Ads','AW-[0-9]{5,20}'],
  adsConversion:['Etiqueta de conversão Google Ads','[A-Za-z0-9_-]{1,60}'],
  metaPixel:['ID do Meta Pixel','[0-9]{5,30}'],
  tiktokPixel:['ID do TikTok Pixel','[A-Z0-9]{8,40}']
};

export function vendorConfig(values) {
  return Object.fromEntries(Object.entries(vendorFields).flatMap(([key,[,pattern]])=>{
    const value=values?.[key];
    return typeof value==='string' && new RegExp('^'+pattern+'$').test(value) ? [[key,value]] : [];
  }));
}

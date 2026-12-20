const localAsset=value=>typeof value==='string' && /^\/assets\/[a-zA-Z0-9_./-]+$/.test(value) && !value.split('/').some(part=>part==='..'||part==='.');
export function productVideos(value){
  return Array.isArray(value)?value.filter(item=>item && localAsset(item.src) && /\.mp4$/i.test(item.src)).map((item,index)=>({
    src:item.src,title:typeof item.title==='string'?item.title.slice(0,160):`Apresentação ${index+1}`,
    description:typeof item.description==='string'?item.description.slice(0,600):'',
    poster:localAsset(item.poster) && /\.(?:png|jpe?g|webp)$/i.test(item.poster)?item.poster:null,
    duration:Number.isFinite(item.duration)&&item.duration>0?item.duration:null
  })):[];
}

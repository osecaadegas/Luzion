import { createHash } from 'node:crypto';

export const chatMediaBucket='luzion-conversation-media';
const mediaTypes={
  'image/jpeg':{kind:'image',extension:'jpg',limit:5*1024*1024},
  'image/png':{kind:'image',extension:'png',limit:5*1024*1024},
  'video/mp4':{kind:'video',extension:'mp4',limit:16*1024*1024},
  'video/3gpp':{kind:'video',extension:'3gp',limit:16*1024*1024}
};

export const mediaType=mime=>Object.hasOwn(mediaTypes,mime)?mediaTypes[mime]:null;
export const operatorMediaPath=(enquiry,user,request,media)=>'outbound/'+enquiry+'/'+user+'/'+request+'.'+media.extension;

export async function verifyChatMedia(blob,mime) {
  const media=mediaType(mime);
  if(!media || !blob.size || blob.size>media.limit)return false;
  const bytes=Buffer.from(await blob.slice(0,16).arrayBuffer());
  if(mime==='image/jpeg')return bytes.subarray(0,3).equals(Buffer.from([255,216,255]));
  if(mime==='image/png')return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  return bytes.length>=12 && bytes.toString('ascii',4,8)==='ftyp'
    && (mime!=='video/3gpp' || bytes.toString('ascii',8,11)==='3gp');
}

export async function storeInboundChatMedia({service,settings,fetchImpl,message}) {
  const {type,id}=message;
  const mediaId=message[type]?.id;
  if(!['image','video'].includes(type) || typeof mediaId!=='string' || !/^\d{1,40}$/.test(mediaId))return null;
  const headers={Authorization:'Bearer '+settings.accessToken};
  const version=settings.graphVersion || 'v27.0';
  if(!/^v\d{1,3}\.0$/.test(version))throw Error('Invalid WhatsApp Graph version');
  const current=await service.from('luzion_whatsapp_messages').select('media_path').eq('message_id',id).maybeSingle();
  if(current.error)throw current.error;
  if(current.data?.media_path)return null;
  const metadata=await fetchImpl('https://graph.facebook.com/'+version+'/'+mediaId,{
    headers,redirect:'error',signal:AbortSignal.timeout(6000)
  });
  if(!metadata.ok)throw Error('WhatsApp media metadata unavailable');
  const {url,mime_type,file_size}=await metadata.json();
  const expectedSize=Number(file_size);
  const media=mediaType(mime_type);
  if(!media || media.kind!==type || !Number.isSafeInteger(expectedSize) || expectedSize<=0 || expectedSize>media.limit)return null;
  const download=new URL(url);
  if(download.protocol!=='https:' || download.username || download.password || download.port
    || (download.hostname!=='lookaside.fbsbx.com' && !/^(?:[a-z0-9-]+\.)*(?:facebook\.com|fbcdn\.net)$/i.test(download.hostname)))throw Error('Invalid WhatsApp media host');
  const response=await fetchImpl(download,{headers,redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok || !response.body)throw Error('WhatsApp media download unavailable');
  const chunks=[];
  let size=0;
  for await(const chunk of response.body) {
    size+=chunk.length;
    if(size>media.limit)throw Error('WhatsApp media exceeds allowed size');
    chunks.push(chunk);
  }
  const bytes=Buffer.concat(chunks);
  if(!await verifyChatMedia(new Blob([bytes]),mime_type))return null;
  const path='inbound/'+createHash('sha256').update(id).digest('hex')+'.'+media.extension;
  const upload=await service.storage.from(chatMediaBucket).upload(path,bytes,{contentType:mime_type,upsert:true});
  if(upload.error)throw upload.error;
  return {media_path:path,media_type:type};
}

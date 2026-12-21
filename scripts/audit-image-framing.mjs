import {createServer} from 'node:http';
import {readFile,writeFile,mkdtemp} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {createRenderer} from './render-site.mjs';
const root=resolve(import.meta.dirname,'..');
const pages=await createRenderer().getPages();
const routes=[...pages.keys()].filter(route=>route.endsWith('/') );
const reportPath=process.env.LUZION_IMAGE_AUDIT_REPORT || resolve(root,'.image-framing-report.json');
let complete,fail;const finished=new Promise((yes,no)=>{complete=yes;fail=no;});
const html=`<!doctype html><meta charset="utf-8"><body><pre id="status">Starting</pre><script>
(async()=>{
const results=[];let images=0;
const frame=document.createElement('iframe');frame.style.cssText='height:1000px;border:0;display:block';document.body.append(frame);
for(const width of [360,768,1440])for(const route of ${JSON.stringify(routes)}){
 frame.style.width=width+'px';
 await new Promise(resolve=>{frame.onload=resolve;frame.src=route;});
 const doc=frame.contentDocument;
 for(const image of doc.images)image.loading='eager';
 await Promise.all([...doc.images].map(img=>Promise.race([img.decode().catch(()=>{}),new Promise(r=>setTimeout(r,1500))])));
 for(const img of doc.images){
  const box=img.getBoundingClientRect(),style=frame.contentWindow.getComputedStyle(img);
  if(box.width<10||box.height<10||style.display==='none'||style.visibility==='hidden')continue;
  const track=img.closest('.premium-product-track');
  if(track){const bounds=track.getBoundingClientRect();if(box.right<=bounds.left || box.left>=bounds.right)continue;}
  images++;
  const fit=style.objectFit, ratio=img.naturalWidth/img.naturalHeight,frameRatio=box.width/box.height;
  const cropped=fit==='cover'&&Number.isFinite(ratio)&&Math.abs(ratio/frameRatio-1)>.035;
  const scale=style.transform.match(/^matrix\\(([^,]+)/)?.[1];
  const parent=img.parentElement, parentBox=parent.getBoundingClientRect(),parentStyle=frame.contentWindow.getComputedStyle(parent);
  const subject=parent.dataset.mediaSubject?.split(',').map(Number);
  const protectedBox=subject?.length===4?{left:box.left+subject[0]*box.width,top:box.top+subject[1]*box.height,right:box.left+subject[2]*box.width,bottom:box.top+subject[3]*box.height}:box;
  const clipped=/(hidden|clip)/.test(parentStyle.overflow)&& (subject?.length===4 ? protectedBox.left<parentBox.left-2||protectedBox.top<parentBox.top-2||protectedBox.right>parentBox.right+2||protectedBox.bottom>parentBox.bottom+2 : box.width>parentBox.width+2||box.height>parentBox.height+2);
  let scrolling=false,ancestor=parent;
  while(ancestor && ancestor!==doc.body){if(/auto|scroll/.test(frame.contentWindow.getComputedStyle(ancestor).overflowX)){scrolling=true;break;}ancestor=ancestor.parentElement;}
  const viewportClipped=!scrolling && (protectedBox.left < -2 || protectedBox.right > frame.contentWindow.innerWidth+2);
  if(cropped||Number(scale)>1.01||clipped||viewportClipped||!img.naturalWidth)results.push({route,width,src:img.getAttribute('src'),parent:parent.className,fit,natural:[img.naturalWidth,img.naturalHeight],box:[Math.round(box.width),Math.round(box.height)],transform:style.transform,cropped,clipped,viewportClipped,broken:!img.naturalWidth});
 }
 document.querySelector('#status').textContent=width+' '+route;
}
await fetch('/__image-audit-result',{method:'POST',body:JSON.stringify({routes: ${routes.length},viewports:[360,768,1440],images,issues:results})});
})().catch(error=>fetch('/__image-audit-result',{method:'POST',body:JSON.stringify({error:String(error)})}));
</script>`;
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.avif':'image/avif'};
const server=createServer(async(req,res)=>{
 try{
 const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 if(path==='/__image-audit-result') {let body='';for await(const chunk of req)body+=chunk;const result=JSON.parse(body);await writeFile(reportPath,JSON.stringify(result,null,2));res.end('OK');complete(result);return;}
 if(path==='/__image-audit'){res.setHeader('Content-Type','text/html');res.end(html);return;}
 if(pages.has(path)){res.setHeader('Content-Type','text/html');res.end(pages.get(path).replace(/<link[^>]+(?:fonts.googleapis|fonts.gstatic)[^>]*>/g,''));return;}
 const file=resolve(root,'.'+path);if(!file.startsWith(root+sep)){res.writeHead(403);res.end();return;}
 res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.end(await readFile(file));
 }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=await mkdtemp(resolve(tmpdir(),'luzion-image-audit-'));
const chrome=spawn(process.env.LUZION_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+profile,'--window-size=1600,1100','http://127.0.0.1:'+server.address().port+'/__image-audit'],{windowsHide:true,stdio:'ignore'});
chrome.on('error',fail);
const timeout=setTimeout(()=>fail(new Error('Image audit timed out')),240000);
try {const result=await finished;if(result.error)throw Error(result.error);// The Braga window is an intentional decorative panorama, not a product photograph.
const unexpected=result.issues.filter(issue=>issue.parent!=='br-window'); console.log(JSON.stringify({routes:result.routes,viewports:result.viewports,images:result.images,issues:result.issues.length,unexpected:unexpected.length,report:reportPath})); if(unexpected.length)process.exitCode=1;}
finally{clearTimeout(timeout);chrome.kill();server.closeAllConnections();server.close();}

import {createServer} from 'node:http';
import {build} from 'vite';

// Um só servidor para OAuth, cookies, webhooks e ficheiros do Vite.
const port=Number(process.env.PORT || 3000);
const host=new URL(process.env.PUBLIC_ORIGIN || 'http://localhost').hostname==='127.0.0.1'?'127.0.0.1':'localhost';
process.env.PUBLIC_ORIGIN='http://'+host+':'+port;
const {handleRequest}=await import('../cms/server.mjs');
const watcher = await build({mode:'development',build:{watch:{},minify:false}});
let server;
watcher.on('event', event => {
  if (event.code === 'ERROR') console.error(event.error.message);
  if (event.code !== 'END' || server) return;
  server=createServer((req,res)=>handleRequest(req,res));
  server.listen(port,host,()=>console.log('Luzion CRM em '+process.env.PUBLIC_ORIGIN+'/admin/'));
});

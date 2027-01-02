import {store} from '../desk/store.mjs';
import {available} from '../desk/studio.mjs';
import {isLoggedIn} from './desk.js';
import {range,type,read} from '../desk/media.mjs';
import {once} from 'node:events';
export default async function media(req,res){
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Robots-Tag','noindex');
 const id=req.query?.id;
 if(!['HEAD','GET'].includes(req.method)||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))return res.status(404).end();
 try{
  const c=(await store.read('control')).val;
  const j=c?.jobs.find(j=>j.id===id);
  if(!j||!available(j,Date.now()))return res.status(404).end();
  const publicFile=!!j.webAt&&!j.rehearsal;
  if(!publicFile&&!isLoggedIn(req,(await store.read('settings')).val||{}))return res.status(404).end();
  const bounds=range(req.headers.range,j.size);
  res.setHeader('Accept-Ranges','bytes');
  if(!bounds){res.setHeader('Content-Range','bytes */'+j.size);return res.status(416).end()}
  const [lo,hi]=bounds;
  const bytes=req.method==='HEAD'?null:await read(j);
  if(publicFile)res.setHeader('Cache-Control','public, max-age=300, s-maxage=3600');
  if(req.headers.range)res.setHeader('Content-Range','bytes '+lo+'-'+hi+'/'+j.size);
  res.setHeader('Content-Length',hi+1-lo);
  res.setHeader('Content-Type',type(j));
  res.status(req.headers.range?206:200);
  if(bytes)for(let i=lo;i<=hi&&!res.destroyed;i+=65536){
   if(!res.write(bytes.subarray(i,Math.min(hi+1,i+65536))))await once(res,'drain');
  }
  res.end();
 }catch{if(!res.headersSent)res.status(503);res.end()}
}

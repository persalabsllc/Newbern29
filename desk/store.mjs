import * as blob from '@vercel/blob';
import {randomBytes,createCipheriv,createDecipheriv,createHmac,timingSafeEqual} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
const path = name => 'assignment-desk/v1/'+name+'.dat';
export function equal(a,b){
  if(!a||!b||typeof a!='string'||typeof b!='string') return false;
  const x=Buffer.from(a), y=Buffer.from(b);
  return x.length===y.length && timingSafeEqual(x,y);
}
export function mac(purpose,data){
  if(!process.env.DESK_MASTER)throw Error('Desk unavailable');
  return createHmac('sha256',process.env.DESK_MASTER).update(purpose+'\n'+data).digest('base64url');
}
function seal(name, value){
  const iv=randomBytes(12);
  const c=createCipheriv('aes-256-gcm',Buffer.from(mac('store',name),'base64url'),iv);
  const bytes=Buffer.concat([c.update(gzipSync(JSON.stringify(value))),c.final()]);
  return Buffer.concat([iv,c.getAuthTag(),bytes]);
}
function unseal(name,b){
  const c=createDecipheriv('aes-256-gcm',Buffer.from(mac('store',name),'base64url'),b.subarray(0,12));
  c.setAuthTag(b.subarray(12,28));
  return JSON.parse(gunzipSync(Buffer.concat([c.update(b.subarray(28)),c.final()])));
}
export const store={
  async read(name){
    // Read the authoritative storage version before the body. Never pair a newer
    // control-plane revision with an earlier document if another writer wins.
    let meta;
    try{meta=await blob.head(path(name))}catch(e){
      if(e instanceof blob.BlobNotFoundError)return {val:null,etag:null};
      throw e;
    }
    const r=await blob.get(path(name),{access:'private',useCache:false});
    if(!r) return {val:null,etag:null};
    if(!r.blob?.etag||!r.stream) throw Error('Missing revision');
    const b=Buffer.from(await new Response(r.stream).arrayBuffer());
    const etag=meta.etag;
    if(!etag||!r.blob.etag||b.length!==meta.size)throw Error('Missing revision');
    if(etag!==r.blob.etag){
      const after=await blob.head(path(name));
      if(after.etag!==etag)throw new blob.BlobPreconditionFailedError();
      if(name==='feed')console.info('desk revision types',etag.length,r.blob.etag.length,/^"/.test(etag),/^W/.test(r.blob.etag));
    }
    return {val:unseal(name,b),etag};
  },
  async write(name,val,etag){
    const r=await blob.put(path(name),seal(name,val),{access:'private',contentType:'application/octet-stream',
      addRandomSuffix:false,allowOverwrite:Boolean(etag),...(etag?{ifMatch:etag}:{})});
    return r.etag;
  },
  async claim(id){
    // The path is stable across workers and deployments. Never retry an ambiguous external post.
    try{
      await blob.put(path('claims/'+mac('publication',id)),Buffer.from('reserved'),{access:'private',ttlDays:30,addRandomSuffix:false,allowOverwrite:false});
      return true;
    }catch{return false}
  }
};
export async function update(name,change,db=store) {
  for(let i=0;i<4;i++){
    const {val,etag}=await db.read(name);
    const next=change(val??{});
    try{await db.write(name,next,etag);return next}
    catch(e){if(i===3||(!(!etag || e instanceof blob.BlobPreconditionFailedError)))throw e}
  }
}
export const viewerSource={
  id:'inbox',label:'Viewer submissions',interval:2,url:'https://vercel.com/persa-labs/newbern29/stores',
  async run({now}){
    // A viewer may take 2h to finish uploading. Only index server-written receipts.
    const lists=await Promise.all([0,1,2].map(h=>blob.list({
      prefix:'inbox/'+new Date(now-h*3600000).toISOString().slice(0,13),limit:1000
    })));
    return lists.flatMap(x=>x.blobs).filter(x=>/\/00-(REVIEW-ONLY|REBROADCAST-YES)\.json$/.test(x.pathname))
      .map(x=>({id:x.pathname,title:'New viewer upload · '+x.pathname.split('/')[1].slice(-12),
       at:x.uploadedAt.toISOString(),url:this.url,priority:'urgent',
       body:'Private submission. Check the original and the receipt in Vercel storage before use. '+(x.pathname.endsWith('YES.json')?'Rebroadcast permission indicated.':'Review only. No rebroadcast permission.')}));
  }
};

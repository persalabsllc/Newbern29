import {get,put} from '@vercel/blob';
export const type=j=>j.kind==='graphic'?'image/jpeg':'video/mp4';
const name=j=>'assignment-desk/studio/'+j.id+(j.kind==='video'?'.mp4':'.jpg');
export async function save(j,bytes){
 if(!bytes?.length)throw Error('Empty asset');
 await put(name(j),bytes,{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:type(j),ttlDays:8});
}
export async function read(j){
 const r=await get(name(j),{access:'private'});
 if(!r?.stream)throw Error('Asset unavailable');
 const bytes=Buffer.from(await new Response(r.stream).arrayBuffer());
 if(bytes.length!==j.size)throw Error('Incomplete asset');
 return bytes
}
export function range(value,size){
 if(!value)return [0,size-1];
 const m=/^bytes=(\d*)-(\d*)$/.exec(value);
 if(!m||!m[1]&&!m[2])return null;
 const lo=m[1]?+m[1]:Math.max(0,size-Number(m[2]));
 const hi=m[1]&&m[2]?Math.min(size-1,+m[2]):size-1;
 return lo<=hi&&lo<size?[lo,hi]:null
}

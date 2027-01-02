import {store} from '../desk/store.mjs';
import {guide,minute} from '../desk/studio.mjs';
import {collectToday} from '../desk/today-data.mjs';
import {local} from '../desk/briefing.mjs';

// Site previews and local development can use the already-public projection
// without opening the production assignment desk or needing its credentials.
const mirror=()=>process.env.VERCEL_ENV==='preview'||process.env.NB29_LOCAL_PREVIEW==='1';
export async function publicDay(now=Date.now(),db=store){
 let day;
 if(mirror()){
   const resp=await fetch('https://newbern29.com/api/today',{redirect:'error',signal:AbortSignal.timeout(9000)});
   if(!resp.ok)throw Error('Guide unavailable');
   day=await resp.json();
   if(!day?.asOf||now-day.asOf>3*minute||day.today!==local(now).date)throw Error('Stale guide');
 }else{
   day=(await db.read('day')).val;
   if(!day?.asOf||now-day.asOf>3*minute||day.today!==local(now).date){
     const st=(await db.read('feed')).val||{};
     day=await collectToday({now,st})
   }
 }
 // Do not reuse an expired warning or road report while the next refresh runs.
 return {...day,alerts:day.alerts.filter(x=>x.expires>now),
   traffic:day.traffic.filter(x=>(!x.end||x.end>now)&&(x.category==='planned'||now-x.at<15*minute)),
   events:day.events.filter(x=>x.at>=now)};
}
export default async function today(req,res){
 if(!['GET','HEAD'].includes(req.method))return res.status(405).end();
 const now=Date.now();
 try{
   const [day,control]=await Promise.all([publicDay(now),mirror()?null:store.read('control')]);
   res.setHeader('Cache-Control','public, max-age=10, s-maxage=30');
   return res.json(control?{...day,...guide(control.val,now)}:day);
 }catch{
   res.setHeader('Cache-Control','no-store');
   return res.status(503).json({error:'Guide temporarily unavailable.'})
 }
}

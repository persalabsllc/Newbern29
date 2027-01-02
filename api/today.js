import {store} from '../desk/store.mjs';
import {guide,minute} from '../desk/studio.mjs';
import {collectToday} from '../desk/today-data.mjs';
import {local} from '../desk/briefing.mjs';
export default async function today(req,res){
 if(!['GET','HEAD'].includes(req.method))return res.status(405).end();
 const now=Date.now();
 try{
   const [snap,control]=await Promise.all(['day','control'].map(k=>store.read(k)));
   let day=snap.val;
   if(!day?.asOf||now-day.asOf>3*minute||day.today!==local(now).date){
     const st=(await store.read('feed')).val||{};
     day=await collectToday({now,st})
   }
   // Do not reuse an expired warning or road report while the next refresh runs.
   day.alerts=day.alerts.filter(x=>x.expires>now);
   day.traffic=day.traffic.filter(x=>(!x.end||x.end>now)&&(x.category==='planned'||now-x.at<15*minute));
   day.events=day.events.filter(x=>x.at>=now);
   res.setHeader('Cache-Control','public, max-age=10, s-maxage=30');
   return res.json({...day,...guide(control.val,now)});
 }catch{
   res.setHeader('Cache-Control','no-store');
   return res.status(503).json({error:'Guide temporarily unavailable.'})
 }
}

import {randomUUID} from 'node:crypto';
import {store,update} from './store.mjs';
import {slots,local,compose} from './briefing.mjs';
import {init,manualScenes,archive,minute} from './studio.mjs';
import {collectToday} from './today-data.mjs';
import {publishPage,sendPush} from './delivery.mjs';
import {renderGraphic} from './graphics.mjs';
import * as files from './media.mjs';

const renderVideo=async job=>(await import('./video.mjs')).renderVideo(job);
function automatic(v,now,fb){
 const t=local(now);
 for(const slot of slots){
   const [h,m]=slot.time.split(':').map(Number);
   const delta=h*60+m-t.minutes;
   if(delta>4||delta< -4||!v.settings[slot.id]||!v.settings.web&&!v.settings.facebook)continue;
   const key=t.date+'-'+slot.id;
   if(v.jobs.some(j=>j.key===key))continue;
   v.jobs.unshift({id:randomUUID(),key,title:slot.title,slot:slot.id,kind:'video',auto:true,script:'',status:'queued',created:now,
     due:Math.floor(now/minute)*minute+delta*minute,guard:fb?.enabled?fb.since:null,web:v.settings.web,facebook:v.settings.facebook})
 }
}
export function plan(c,now,fb){
 const v=init(structuredClone(c));
 if(!v.started){
   v.started=now;
   // This commissioning test is permanently excluded from publishing.
   v.jobs.unshift({id:randomUUID(),rehearsal:true,slot:local(now).minutes>=12*60?'evening':'morning',kind:'video',title:'Private commissioning check',script:'',auto:false,web:false,facebook:false,created:now,status:'queued'})
 }
 v.jobs=v.jobs.filter(j=>j.created>now-archive);
 for(const j of v.jobs){
   if(j.status==='rendering'&&now-j.began>6*minute)Object.assign(j,{status:'failed',note:'The renderer timed out. Make a fresh copy.'});
   if(j.status==='publishing'&&now-j.dispatch>4*minute)Object.assign(j,{status:'check',note:'Dispatch interrupted. Check both destinations before reposting.'});
   if(['scheduled','queued'].includes(j.status)&&j.due&&now-j.due>9*minute)Object.assign(j,{status:'held',note:'The publishing window passed.'})
 }
 automatic(v,now,fb);
 return v
}
const pick=(v,now)=>{
 const oldest=arr=>arr.sort((a,b)=>a.created-b.created)[0];
 const due=oldest(v.jobs.filter(j=>j.status==='scheduled'&&j.due<=now));
 if(due)return due;
 const queue=v.jobs.filter(j=>j.status==='queued');
 return oldest(queue.filter(j=>j.auto))||oldest(queue)
};
const active=(j,s,channel)=>j&&j.status==='publishing'&&!j.rehearsal&&j[channel]&&(!j.auto||s[j.slot]&&s[channel]);
const followup=async(db,cfg,j)=>{
 if(db!==store||!cfg.devices?.length||!['failed','held','check'].includes(j.status)||j.rehearsal)return;
 const keys=JSON.parse(process.env.DESK_WEBPUSH||'{}');
 await Promise.allSettled(cfg.devices.map(d=>sendPush(d.sub,{title:'Master Control · '+j.title.slice(0,78),body:j.note,id:'studio'},keys)))
};
const reviewLabels=['TRAFFIC','WEATHER ALERT','UTILITIES','LOCAL NOTICE','PUBLIC MEETING','ON THE CALENDAR','PLAN YOUR DRIVE'];
function originalReports(scenes,day){
 const used=new Set(scenes.filter(s=>reviewLabels.includes(s.label)).map(s=>s.url));
 return [...day.alerts,...day.traffic,...day.events,...day.services].filter(x=>used.has(x.url))
   .map(({id,title,body,at,start,end,expires,lat,lon})=>JSON.stringify([id,title,body,at,start,end,expires,lat,lon])).sort()
}
export function stillCurrent(job,day,now){
 if(!job.slot)return true;
 if(now-job.asOf>minute*(job.auto?12:30)||local(job.asOf).date!==local(now).date)return false;
 if(job.reports&&JSON.stringify(originalReports(job.scenes,day))!==JSON.stringify(job.reports))return false;
 if(job.scenes.some(s=>s.label.endsWith('FORECAST'))){
   const updated=day.weather?.days?.find(x=>x.date===(job.slot==='evening'?day.tomorrow:day.today));
   if(!updated||job.outlook!==JSON.stringify([updated.high,updated.low,updated.rain,updated.summary]))return false
 }
 const items=[...day.alerts,...day.services,...day.traffic,...day.events];
 return job.scenes.every(s=>{
   if(!reviewLabels.includes(s.label))return true;
   return items.some(x=>x.url===s.url&&(
    s.label==='TRAFFIC'?x.title===s.headline&&(!x.end||x.end>now):
    s.label==='PLAN YOUR DRIVE'?x.title==='Planned work or event on '+s.headline:
    s.label==='WEATHER ALERT'?x.title.startsWith(s.headline)&&x.expires>now:
    x.title===s.headline
   ))
 })
}
export async function run({db=store,now=Date.now(),clock=Date.now,collect=collectToday,render=renderVideo,graphic=renderGraphic,media=files,send=publishPage}={}){
 const [snap,daySnap]=await Promise.all(['control','day'].map(k=>db.read(k)));
 const trial=plan(snap.val,now);
 const chosen=pick(trial,now);
 const refresh=!daySnap.val||now-daySnap.val.asOf>=115000||local(now).date!==daySnap.val.today||!!chosen?.slot;
 let changeNeeded=!!chosen||JSON.stringify(init(snap.val))!==JSON.stringify(trial);
 let cfg={},job,control;
 const changed=trial.jobs.filter(j=>['failed','held','check'].includes(j.status)&&snap.val?.jobs?.some(s=>s.id===j.id&&s.status!==j.status));
 if(changeNeeded){
   cfg=(await db.read('settings')).val||{};
   control=plan(snap.val,now,cfg.facebook);
   job=pick(control,now);
   if(job){
    if(job.status==='scheduled')Object.assign(job,{status:'publishing',dispatch:now});
    else Object.assign(job,{status:'rendering',began:now})
   }
   // Conditional claim before any expensive work or network side effects.
   await db.write('control',control,snap.etag);
   for(const j of changed)await followup(db,cfg,j)
 }
 const report={refresh,phase:job?.status||'idle',automatic:job?.auto||false,slot:job?.slot||null};
 async function patch(next){
   const result=await update('control',v=>{
     const row=v.jobs.find(x=>x.id===job.id);
     if(row&&row.status===job.status)Object.assign(row,next);
     return v
   },db);
   const last=result.jobs.find(j=>j.id===job.id);
   if(last){
    Object.assign(report,{outcome:last.status,duration:last.duration,audio:last.audio,bytes:last.size,web:!!last.webAt,facebook:!!last.fbAt});
    await followup(db,cfg,last)
   }
   return last
 }
 let day=daySnap.val;
 if(refresh){
   const st=(await db.read('feed')).val||{};
   day=await collect({now,st});
   report.sources=day.health.filter(x=>x.ok).length;
   try{await db.write('day',day,daySnap.etag)}
   catch(e){if(!job)throw e}
 }
 if(!job){
   if(refresh){
     const fb=(await db.read('settings')).val?.facebook;
     report.pageEnabled=!!fb?.enabled&&fb.since!=null;
     report.automation=trial.settings;
   }
   return report
 }
 if(job.status==='rendering'){
   let stage='script',copy={};
   try{
     if(job.slot){
       copy=compose(job.slot,day,now,!job.auto);
       if(copy.hold||copy.skip){
         if(job.rehearsal){
           copy={title:'Private commissioning check',script:'This is a private test of the New Bern 29 TV newsroom. This video is for station review only.'};
           copy.scenes=manualScenes(copy)
         }else{
           await patch({status:copy.skip?'skipped':'held',note:copy.skip||copy.hold,asOf:day.asOf});return report
         }
       }
       copy.asOf=day.asOf;
       copy.reports=originalReports(copy.scenes,day);
       const d=day.weather?.days?.find(x=>x.date===(job.slot==='evening'?day.tomorrow:day.today));
       if(d)copy.outlook=JSON.stringify([d.high,d.low,d.rain,d.summary]);
     }else if(job.kind==='video')copy.scenes=manualScenes(job);
     stage=job.kind;
     const made=job.kind==='video'?await render({...job,...copy}):{bytes:await graphic({title:job.title,subtitle:job.script,at:job.created,source:job.source,lat:job.lat,lon:job.lon})};
     stage='storage';
     await media.save(job,made.bytes);
     if(job.rehearsal){
       const back=await media.read({...job,size:made.bytes.length});
       if(!back.equals(made.bytes))throw Error('Asset verification failed');
       report.readback=true
     }
     await patch({...copy,status:job.auto?'scheduled':'ready',size:made.bytes.length,audio:made.audio,duration:made.duration,
       ...(job.rehearsal?{note:'Private rehearsal only. This check cannot be published.'}:{})})
   }catch(e){
     console.error('Studio creation',stage,e.name,String(e.code||'').slice(0,20));
     await patch({...copy,status:'failed',note:'Could not finish '+stage+'. No post was sent.'})
   }
   return report;
 }
 if(!stillCurrent(job,day,clock())||clock()-job.due>9*minute){
   await patch({status:'held',note:'The edition or a source changed. Review a fresh briefing.'});return report
 }
 const getControl=async()=>init((await db.read('control')).val);
 const isOn=async channel=>{
   const c=await getControl();
   return active(c.jobs.find(x=>x.id===job.id),c.settings,channel)
 };
 const checkFB=async()=>{
   const fb=(await db.read('settings')).val?.facebook;
   return !!(fb?.enabled&&job.guard!=null&&fb.since===job.guard&&fb.id===cfg.facebook?.id&&clock()-job.due<=9*minute&&await isOn('facebook'))
 };
 let bytes;
 if(job.kind!=='text'){
   try{bytes=await media.read(job)}catch{
     await patch({status:'failed',note:'Could not read back the finished media. No post was sent.'});return report
   }
 }
 if(job.web){
   await update('control',v=>{
     const j=v.jobs.find(x=>x.id===job.id);
     if(active(j,v.settings,'web'))j.webAt=clock();
     return v
   },db);
 }
 let result={status:'published'};
 if(job.facebook){
   if(!await checkFB())result={status:'held',note:'Facebook authorization changed or posting is paused. Check the website result separately.'};
   else if(!await db.claim('studio-'+(job.key||job.id)))result={status:'check',note:'Check the Page before publishing again. No automatic retry.'};
   else{
    const fb=cfg.facebook;
    const message=job.slot?job.summary+'\n\nWatch the briefing and check local updates at https://newbern29.com/today':
      job.title+'\n\n'+job.script+(job.source&&job.source!=='New Bern 29 TV'?'\n\nSource · '+job.source:'');
    try{
     const fbId=await send({id:fb.id,token:fb.token,message,video:job.kind==='video'?bytes:null,image:job.kind==='graphic'?bytes:null,allowPublish:checkFB});
     Object.assign(result,{fbAt:clock(),fbId})
    }catch(e){
     const auth=['auth','page'].includes(e.code);
     result={status:e.code==='ambiguous'?'check':e.code==='held'?'held':'failed',note:auth?'Reconnect the station Page.':'Check Facebook before posting manually. Delivery was not confirmed.'};
     if(auth)await update('settings',v=>{
       if(v.facebook?.since===fb.since)Object.assign(v.facebook,{enabled:false,error:'Reconnect the station Page.'});
       return v
     },db)
    }
   }
 }
 if(!job.facebook&&!(await getControl()).jobs.find(x=>x.id===job.id)?.webAt)result={status:'held',note:'Website publication paused.'};
 await patch(result);
 return report
}

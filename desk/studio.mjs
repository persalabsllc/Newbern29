import {randomUUID} from 'node:crypto';
import {store,update} from './store.mjs';
import {slots,local} from './briefing.mjs';
import {mapPoint} from './graphics.mjs';
export const minute=60000, dayMs=86400000, archive=7*dayMs;
export const defaults={morning:true,midday:true,evening:true,facebook:true,web:true};
export const init=c=>({settings:{...defaults,...c?.settings},jobs:c?.jobs||[],started:c?.started||null});
const validSlot=v=>slots.some(x=>x.id===v);
export const mediaUrl=id=>'/api/media?id='+id;
export const available=(j,now)=>j.created>now-archive && j.size>0;
const bad=m=>{throw Object.assign(Error(m),{code:'invalid'})};
const clean=(s,max,required=true)=>{
 if(typeof s!=='string'||s.trim().length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s)||required&&!/[\p{L}\p{N}]/u.test(s))bad('Check the text and length of each field.');
 return s.trim()
};
export function manual(b,now){
 const kind=b.kind;
 if(!['video','graphic','text'].includes(kind))bad('Select a format.');
 const title=clean(b.title,100).replace(/\s+/g,' '),script=clean(b.script,kind==='graphic'?180:2200),source=clean(b.source||'New Bern 29 TV',64);
 if(kind==='video'&&(/\S{56}/.test(script)||script.split(/\s+/).length>400))bad('Shorten the script to 400 words or fewer and spell out long web addresses.');
 const coords=[b.lat,b.lon].map(x=>x==null||x===''?null:Number(x));
 const pos={};
 if(coords.some(x=>x!==null)){
   if(!mapPoint(...coords))bad('Use both coordinates for a point in Craven County, or leave both blank.');
   [pos.lat,pos.lon]=coords
 }
 return {id:randomUUID(),kind,title,script,source,...pos,created:now,status:kind==='text'?'ready':'queued',web:false,facebook:false,auto:false}
}
export function manualScenes(job){
 const paras=job.script.split(/\n+/).map(x=>x.trim()).filter(Boolean);
 const scenes=[];
 let voice='';
 for(const p of paras){
   if(voice&&voice.length+p.length>230){scenes.push(voice);voice=''}
   voice+=(voice?' ':'')+p;
 }
 if(voice)scenes.push(voice);
 return scenes.map((voice,i)=>({voice,headline:job.title,source:job.source,label:'Newsroom update',detail:'New Bern & Craven County  /  NC',...(i%2===0&&job.lat?{lat:job.lat,lon:job.lon}:{})}))
}
export function guide(c,now=Date.now()){
 const list=(c?.jobs||[]).filter(j=>j.webAt&&now-j.webAt<dayMs&&now-j.webAt>=0&&j.created>now-archive&&!j.rehearsal).sort((a,b)=>b.webAt-a.webAt);
 const videos=list.filter(j=>j.kind==='video'&&available(j,now)).slice(0,10);
 const e=videos.shift();
 const edition=e?{id:e.id,title:e.title,summary:e.summary||'',script:e.script,slot:e.slot||null,publishedAt:e.webAt,videoUrl:mediaUrl(e.id)}:null;
 const updates=list.filter(j=>j.kind!=='video').slice(0,12).map(j=>({id:j.id,title:j.title,body:j.script,at:j.webAt,source:j.source||'New Bern 29 TV',category:'newsroom',date:local(j.webAt).date,url:'https://newbern29.com/today',...(j.kind==='graphic'&&available(j,now)?{imageUrl:mediaUrl(j.id)}:{})}));
 if(videos.length)edition.previous=videos.map(x=>({id:x.id,title:x.title,summary:x.summary||'',script:x.script,slot:x.slot||null,publishedAt:x.webAt,videoUrl:mediaUrl(x.id)}));
 return {edition,updates}
}
export function studioView(c,day,now){
 const {settings,jobs}=init(c);
 return {settings,slots,jobs:jobs.filter(j=>j.created>now-archive).slice(0,65).map(({fbId,scenes,guard,token,reports,outlook,...j})=>({...j,...(available(j,now)?{mediaUrl:mediaUrl(j.id)}:{})})),last:day?.asOf||null,health:day?.health||[],today:local(now).date,weather:day?.weather||{days:[],now:null}}
}
export function change(c,b,cfg,now){
 const v=init(structuredClone(c));
 if(b.op==='settings'){
   for(const k of Object.keys(defaults)){
     if(typeof b.settings?.[k]!=='boolean')bad('Check the edition and channel switches.');
     v.settings[k]=b.settings[k]
   }
   for(const j of v.jobs)if(j.auto&&['queued','rendering','scheduled'].includes(j.status)){
     j.web&&=v.settings.web;j.facebook&&=v.settings.facebook;
     if(!v.settings[j.slot]||!j.web&&!j.facebook)Object.assign(j,{status:'cancelled',note:'Paused in Master Control.'})
   }
 }else if(['create','preview'].includes(b.op)){
   if(v.jobs.filter(j=>['queued','rendering','scheduled'].includes(j.status)&&!j.auto).length>=8)bad('Eight jobs are waiting. Finish or cancel one first.');
   if(b.op==='preview'&&!validSlot(b.slot))bad('Select a briefing.');
   v.jobs.unshift(b.op==='preview'?{id:randomUUID(),auto:false,slot:b.slot,title:slots.find(x=>x.id===b.slot).title,created:now,kind:'video',status:'queued',web:false,facebook:false,script:''}:manual(b,now))
 }else{
   const j=v.jobs.find(j=>j.id===b.id);
   if(!j||j.created<=now-archive)bad('This draft expired. Make a new copy.');
   if(b.op==='cancel'){
     if(!['queued','rendering','ready','scheduled'].includes(j.status))bad('This job is no longer waiting.');
     Object.assign(j,{status:'cancelled',note:'Cancelled by the newsroom.'})
   }else if(b.op==='publish'){
     if(j.auto||j.rehearsal||j.status!=='ready'||j.fbAt||j.webAt)bad('Select a ready private draft.');
     if(b.web!==true&&b.facebook!==true)bad('Choose a destination.');
     if(j.slot&&now-j.asOf>30*minute)bad('Refresh this briefing before publishing it.');
     if(b.facebook===true&&!cfg.facebook?.enabled)bad('Facebook is paused or disconnected.');
     Object.assign(j,{status:'scheduled',due:now,web:b.web===true,facebook:b.facebook===true,guard:cfg.facebook?.since??null})
   }else bad('Unknown studio request.');
 }
 return v;
}
export async function studioAction(b,cfg,db=store,now=Date.now()){
 const [c,day]=await Promise.all([b.op==='read'?db.read('control').then(x=>x.val):update('control',v=>change(v,b,cfg,now),db),db.read('day')]);
 return studioView(c,day.val,now)
}

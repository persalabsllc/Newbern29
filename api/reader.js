import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {listEvents} from './events.js';
import {getLocalDetail} from '../desk/civic.mjs';
import {renderMap,mapPoint} from '../desk/graphics.mjs';
import {publicDay} from './today.js';
import {local} from '../desk/briefing.mjs';

const domain='https://newbern29.com';
const fmt=extra=>new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',...extra});
const day=fmt({month:'long',day:'numeric',year:'numeric'});
const moment=fmt({weekday:'short',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
const time=x=>x&&Number.isFinite(+new Date(x))?moment.format(new Date(x)):'';
const escape=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[m]);
const sources=new Set(['www.newbernnc.gov','newbernnc.gov','www.cravencountync.gov','cravencountync.gov','visitnewbern.com','www.drivenc.gov','www.havelocknc.us','havelocknc.us','www.readync.gov']);
const sourceLink=(label,url)=>{
 try{
  const u=new URL(url);
  if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&sources.has(u.hostname))return '<a target="_blank" rel="noopener noreferrer" href="'+escape(u.href)+'">'+escape(label)+' ↗</a>';
 }catch{}
 return escape(label)
};
let template;
const load=()=>template??=readFile(resolve('station-template/base.html'),'utf8');
const routes={news:['Local updates','/local'],events:['Community calendar','/community'],traffic:['On the roads','/today#traffic'],notices:['Today & Tomorrow','/today']};
const good=(section,id)=>Object.hasOwn(routes,section)&&typeof id==='string'&&(section==='news'?/^(city|county)-[1-9]\d{0,9}$/:/^[0-9a-f]{20}$/).test(id);
function eventArticle(x){
 const start=time(x.start),end=time(x.end);
 const place=x.venue||'';
 const geo=x.street&&x.street.toLowerCase()!==place.toLowerCase()?x.street:'';
 const organizer=x.organizer&&x.organizer!==place?x.organizer:'';
 return {title:x.title,source:'Visit New Bern',url:x.url,category:'Community calendar',action:'Organizer details and registration',
   paragraphs:[x.title.replace(/[.!?]+$/,'')+' is scheduled for '+start+(place?', '+place:'')+'.',
    'Check the organizer’s listing for any changes, admission costs or registration requirements before you go.'],
   facts:[{label:'Starts',value:start},{label:'Ends',value:end},{label:'Location',value:place},{label:'Address',value:geo},{label:'Organizer',value:organizer}],
   event:x}
}
async function guideRecord(section,id,now,read,detail){
 const d=await read(now);
 if(!Number.isFinite(d?.asOf)||d.today!==local(now).date||d.asOf<now-180000||d.asOf>now+60000)throw Error('Stale guide');
 if(section==='traffic'&&!d.health?.some(x=>x.id==='roads'&&x.ok))throw Error('Stale road data');
 const list=section==='traffic'?d.traffic:[...d.events,...d.services];
 const item=list.find(x=>x.id===id);
 if(!item)return null;
 const road=section==='traffic',planned=item.category==='planned';
 const common={title:item.title,url:item.url,source:item.source,checkedAt:d.asOf};
 if(!road){
   const county=item.url?.match(/^https:\/\/(?:www\.)?cravencountync\.gov\/CivicAlerts\.aspx\?aid=([1-9]\d{0,8})$/i);
   if(county){
     const brief=await detail('county-'+county[1]).catch(()=>null);
     if(brief)return brief;
   }
   const calendar=d.events.includes(item);
   if(calendar&&item.at<now)return null;
   return {...common,category:calendar?'Public calendar':'Community notices',
     paragraphs:[calendar?item.source+' lists this event for '+time(item.at)+'. '+item.body:item.body],
     facts:calendar?[{label:'When',value:time(item.at)}]:[],limited:true}
 }
 if((item.end&&item.end<=now)||(!planned&&(!item.at||now-item.at>=900000||now-item.start>1200000)))return null;
 let art='';
 if(mapPoint(item.lat,item.lon)){
  const bytes=await renderMap({lat:item.lat,lon:item.lon,width:1000,height:574}).catch(()=>null);
  if(bytes)art='<figure class="road-image"><img width="1000" height="574" alt="Approximate location of '+escape(item.title)+' in Craven County" src="data:image/jpeg;base64,'+bytes.toString('base64')+'"><figcaption>Approximate location from NCDOT. This map shows the reported point, not a detour.</figcaption></figure>';
 }
 return {...common,art,category:'Craven County traffic',source:'NCDOT / DriveNC',
   paragraphs:[item.body,planned?'The dates cover the project window. Lane restrictions may apply only on certain days or at certain hours.':'This is a time-stamped report. Road conditions can change before you arrive.'],
   facts:[{label:planned?'Scheduled start':'Reported start',value:time(item.start)},{label:'Estimated end',value:time(item.end)},{label:'Agency update',value:time(item.at)}]}
}

function story(x,section){
 const [name,path]=routes[section];
 const facts=(x.facts||[]).filter(f=>f.value).map(f=>'<div><dt>'+escape(f.label)+'</dt><dd>'+escape(f.value)+'</dd></div>').join('');
 const stamp=x.date?'Issued '+day.format(new Date(x.date)):'';
 const checked=time(x.checkedAt);
 const calendar=x.event?'<button class="button dark" id="save-event" type="button" data-start="'+escape(x.event.start)+'" data-end="'+escape(x.event.end)+'" data-venue="'+escape([x.event.venue,x.event.street].filter(Boolean).join(', '))+'">Add to calendar</button>':'';
 const paras=x.paragraphs.filter(Boolean).map(p=>'<p>'+escape(p)+'</p>');
 const sourcesHTML='<div class="reader-source"><strong>Source</strong> '+sourceLink(x.action||x.source,x.url)+(x.action?' · '+escape(x.source):'')+(checked?'<br>Checked '+escape(checked):'')+'</div>';
 return '<div class="wrap reader-layout"><article class="station-story">'+
  '<a class="desk-label" href="'+path+'">'+escape(x.category||name)+'</a><h1>'+escape(x.title)+'</h1>'+
  '<div class="by-station">New Bern 29 TV'+(section==='news'||x.limited?' · '+escape(x.source)+' brief':'')+(stamp?' · '+stamp:'')+'</div>'+
  '<div class="reader-buttons">'+calendar+'<button type="button" class="share-story" hidden>Share</button><span role="status"></span></div>'+
  (paras[0]||'')+(facts?'<dl class="story-facts">'+facts+'</dl>':'')+(x.art||'')+paras.slice(1).join('')+
  sourcesHTML+'<a class="return" href="'+path+'">← '+escape(name)+'</a></article>'+
  '<aside class="keep-reading"><h2>More from New Bern 29</h2><a href="/james-city">When will U.S. 70 in James City be finished?</a><a href="/today">Today &amp; Tomorrow</a><a href="/weather#radar">New Bern weather and radar</a><a href="/on-demand">Watch our original shows</a><a href="/contact">Send a tip or correction</a></aside></div>'
}

export async function resolveArticle(section,id,{now=Date.now(),detail=getLocalDetail,calendar=listEvents,read=publicDay}={}){
 if(!good(section,id))return null;
 if(section==='news')return detail(id);
 if(section==='events'){
   const listing=(await calendar({now})).find(e=>e.id===id&&Date.parse(e.start)>now);
   return listing?eventArticle(listing):null;
 }
 return guideRecord(section,id,now,read,detail);
}

export async function pageHTML(section,id,x,failed=false,layout){
 const [name,path]=routes[section]||routes.notices;
 const title=escape(x?.title||(failed?'Update temporarily unavailable':'This listing is no longer available'));
 const summary=escape(x?.paragraphs?.[0]?.slice(0,250)||'See the latest from New Bern 29 TV.');
 const canonical=domain+'/'+section+'/'+id;
 const meta=x?'<link rel="canonical" href="'+escape(canonical)+'"><meta property="og:url" content="'+escape(canonical)+'"><meta property="og:site_name" content="New Bern 29 TV"><meta property="og:type" content="article"><meta property="og:image" content="'+domain+'/assets/reader.jpg">':'<meta name="robots" content="noindex">';
 const unavailable='<div class="wrap section info about"><h1>'+title+'</h1><p>'+(failed?'The source could not be checked. Please try again in a few minutes.':'The original listing may have changed or expired.')+'</p><a href="'+path+'" class="button dark">'+escape(name)+'</a>'+(section==='traffic'?'<p>'+sourceLink('Check current road conditions at DriveNC','https://www.drivenc.gov/')+'</p>':'')+'</div>';
 const fields={TITLE:title,SUMMARY:summary,META:meta,ARTICLE:x?story(x,section):unavailable};
 return (layout??await load()).replace(/%%(TITLE|SUMMARY|META|ARTICLE)%%/g,(_,key)=>fields[key]);
}
export default async function handler(req,res){
 if(!['GET','HEAD'].includes(req.method))return res.status(405).end();
 const {section,id}=req.query||{};
 if(typeof section!=='string'||!good(section,id))return res.status(404).end();
 let data,failed=false;
 try{data=await resolveArticle(section,id)}catch{failed=true}
 res.setHeader('Content-Type','text/html; charset=utf-8');
 res.setHeader('Cache-Control',!data?'no-store':section==='news'?'public, max-age=30, s-maxage=300':'public, max-age=5, s-maxage=30');
 const body=await pageHTML(section,id,data,failed);
 res.status(failed?503:data?200:404).end(req.method==='HEAD'?undefined:body)
}

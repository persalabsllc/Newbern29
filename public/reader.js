const share=document.querySelector('.share-story');
if(share){
 share.hidden=false;
 share.addEventListener('click',async()=>{
   const text=share.nextElementSibling;
   const url=document.querySelector('link[rel="canonical"]')?.href||location.href;
   try{
     if(navigator.share)await navigator.share({title:document.title,url});
     else {await navigator.clipboard.writeText(url);text.textContent='Link copied'}
   }catch(e){
     if(e.name!=='AbortError')text.textContent=url;
   }
 })
}
const add=document.querySelector('#save-event');
if(add)add.addEventListener('click',()=>{
 const stamp=date=>new Date(date).toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';
 const clean=s=>s.replaceAll('\\','\\\\').replace(/\r?\n/g,'\\n').replace(/([,;])/g,'\\$1');
 const {start,end,venue}=add.dataset;
 const url=document.querySelector('link[rel="canonical"]').href;
 const data=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//New Bern 29//Community Calendar//EN','BEGIN:VEVENT',
   'UID:'+url.split('/').pop()+'@newbern29.com','DTSTAMP:'+stamp(Date.now()),'DTSTART:'+stamp(start),
   ...(end?['DTEND:'+stamp(end)]:[]),'SUMMARY:'+clean(document.querySelector('h1').textContent),
   'LOCATION:'+clean(venue),'URL:'+url,'END:VEVENT','END:VCALENDAR',''];
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([data.join('\r\n')],{type:'text/calendar;charset=utf-8'}));
 a.download='New-Bern-29.ics';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
});
const nearby=document.querySelector('#nearby');
if(nearby){
 const format=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
 let busy=false;
 async function roads(){
  if(busy)return;
  busy=true;
  try{
   const r=await fetch('/api/today',{signal:AbortSignal.timeout(11000)});
   if(!r.ok)throw Error();
   const day=await r.json();
   if(!day.asOf||Date.now()-day.asOf>240000||!day.health?.find(x=>x.id==='roads')?.ok)throw Error();
   // Use coordinates only to select nearby notices, never imply a project affiliation.
   const matches=day.traffic.filter(x=>/^[0-9a-f]{20}$/.test(x.id)&&x.lat>35.016&&x.lat<35.105&&x.lon>-77.054&&x.lon< -76.967&&
    /(?:\b70\b|cherry point|grantham|thurman|taberna|airport road|williams road)/i.test(x.title)&&(!x.end||x.end>Date.now()));
   const stamp=document.createElement('small');
   stamp.textContent='NCDOT • Checked '+format.format(day.asOf)+' ET';
   const seen=new Set();
   const links=[];
   for(const item of matches){
    if(seen.has(item.title.toLowerCase()))continue;
    seen.add(item.title.toLowerCase());
    const a=document.createElement('a');a.href='/traffic/'+item.id;a.textContent=item.title;links.push(a);
   }
   nearby.replaceChildren(stamp,...links.slice(0,4));
   if(!links.length)nearby.append('No matching notices in the latest station feed. Check road conditions before leaving.');
  }catch{nearby.textContent='Road reports are temporarily unavailable. Check the county traffic page before leaving.'}
  finally{busy=false}
 }
 roads();setInterval(()=>{if(!document.hidden)roads()},90000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)roads()})
}

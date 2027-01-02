import {createHash} from 'node:crypto';
const min=60000,day=86400000;
const short=(v,n)=>String(v??'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
const digest=str=>createHash('sha256').update(str).digest('hex').slice(0,28);
const time=val=>Date.parse(val)||0;
export const stamp=ms=>new Date(ms).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
function safeLink(url,backup){
  try{const v=new URL(url); if(v.protocol==='https:'&&!v.username&&!v.password&&v.href.length<=1800)return v.href}catch{}
  return backup;
}
export function draft(x){
  if(!x.road || !x.location || !['closure','crash'].includes(x.kind))return '';
  const where=[x.road,x.direction,x.location].filter(Boolean).join(' ');
  if(where.length>165||/[\r\n@<>]|https?:|\b(?:fatal|police|injur\w*|shooting|test|exercise|drill|canceled|cancelled|reopened)\b/i.test(where))return '';
  const what=x.kind==='crash'?'a crash':'a road closure';
  return 'TRAFFIC ALERT | CRAVEN COUNTY\n\nNCDOT reports '+what+' on '+where+'.'+(x.kind==='crash'&&x.closed?(x.direction&&/bound$/i.test(x.direction)?' NCDOT lists all lanes closed in that direction.':' NCDOT lists all lanes closed.'):'')+'\n\nStay tuned to New Bern 29 TV as this story develops.\n\nSource: NCDOT / DriveNC • '+stamp(time(x.at))+'\nhttps://drivenc.gov/';
}
export function canPost(x,now){
  const at=time(x.at), start=time(x.start);
  return x.auto===true&&x.active===true&&!x.resolved&&['crash','closure'].includes(x.kind)
    &&(x.kind==='crash'||x.closed===true)&&Boolean(draft(x))&&at>now-20*min&&at<=now+min
    &&start>now-40*min&&start<=now+min&&(!x.end||time(x.end)>now)
    &&time(x.upstreamAt)>now-16*min&&time(x.upstreamAt)<=now+2*min;
}
export function due(s,st,now){
  const f=st.feeds?.[s.id];
  return !f||now-f.tried>=min*Math.max(1,Math.min(s.interval,f.error?5:s.interval))-15000;
}
export function merge(st,results,now,cfg){
  st.feeds??={};st.items??=[];st.seen??={};st.notices??=[];st.posts??=[];st.pushes??=[];
  st.last=now;
  st.posts=st.posts.filter(p=>p.when>now-30*day).slice(0,500);
  st.pushes=st.pushes.filter(p=>p.until>now);
  const alerts=[], pending=[];
  for(const {source:s,items,error} of results){
    const old=st.feeds[s.id]||{};
    const f=st.feeds[s.id]={...old,tried:now};
    if(error){
      f.error=short(error,90); f.failures=(old.failures||0)+1;
      const late=s.id==='roads'&&error==='NCDOT update delayed. Posting held.';
      if(f.failures>=(late?10:3)&&!old.outage&&['roads','nws'].includes(s.id)){
        f.outage=true;
        alerts.push({id:'loss-'+s.id,title:s.label+(late?' delayed':' unavailable'),body:late?'Traffic posting held. Check DriveNC for the latest update.':'Three or more consecutive checks failed. Check the source directly.',priority:'urgent'});
      }
      continue;
    }
    Object.assign(f,{ok:now,count:items.length,error:null,outage:false,failures:0,upstreamAt:items.upstreamAt??null});
    if(old.outage&&['roads','nws'].includes(s.id))alerts.push({id:'up-'+s.id,title:s.label+' restored',body:'Monitoring has resumed.',priority:'urgent'});
    const road=s.id==='roads';
    if(road)for(const p of st.posts){
      if(p.status!=='sent'||p.followed||now-p.when>day)continue;
      const current=items.find(x=>digest('roads|'+String(x.id))===p.id);
      if(current&&current.active&&!current.resolved){p.missing=0;continue}
      p.missing=(p.missing||0)+1;
      if(p.missing>=2){
        p.followed=now;
        p.note='No longer in the active feed. Verify conditions before updating the post.';
        alerts.push({id:'post-'+p.id,title:'Follow up · '+p.title,body:p.note,priority:'urgent'});
      }
    }
    for(const x of items.slice(0,110)){
      if(!x.id||!x.title)continue;
      const id=digest(s.id+'|'+String(x.id));
      const at=time(x.at);
      const title=short(x.title,170),body=short(x.body,520);
      const priority=['breaking','urgent','tomorrow'].includes(x.priority)?x.priority:'today';
      const signature=digest(title+'|'+(road?JSON.stringify([x.kind,x.closed,x.active,x.resolved,x.location,x.direction,x.lanes,priority]):body));
      const seen=st.seen[id];
      const initial=!old.ok;
      const fresh=at?at>now-(road?30:180)*min&&at<=now+5*min:!initial&&now-old.ok<3*60*min;
      const changed=seen&&seen.sig!==signature;
      const first=!seen&&!initial;
      const out={id,source:s.id,label:s.label,title,body,priority,url:safeLink(x.url,s.url),at:at||null,
        found:seen?.found||now,changed:changed?now:seen?.changed||0,base:initial||!!seen?.base,
        ...(s.id==='nws'?{expires:x.expires}:{}),
        ...(road?{lat:x.lat,lon:x.lon,road:x.road,direction:x.direction,location:x.location,closed:x.closed,auto:canPost(x,now),lanes:x.lanes,draft:canPost(x,now)?draft(x):"",hold:seen?.hold||x.reviewReason,kind:x.kind,active:x.active,start:x.start,end:x.end,upstreamAt:x.upstreamAt}: {})};
      const prev=st.items.find(y=>y.id===id);
      const info=st.seen[id]={...seen,last:now,found:out.found,changed:out.changed,sig:signature,base:out.base};
      if(!prev||changed||prev.at!==out.at||road){
        st.items=st.items.filter(y=>y.id!==id);st.items.push(out);
      }
      if((first||changed)&&fresh&&['breaking','urgent'].includes(priority)&&(!seen?.alert||now-seen.alert>5*min||priority==='breaking'&&prev?.priority!=='breaking')){
        info.alert=now;
        alerts.push({...out,title:(changed?'Update · ':'')+out.title});
      }
      if(road && cfg.facebook?.enabled && !out.base && out.found>=cfg.facebook.since && !info.finished && !st.posts.some(p=>p.id===id)
        && canPost(x,now) && (first||now-out.found<12*min)){
        if(!info.approved){
          const area=short(x.road+' '+x.location,190).toLowerCase().replace(/[^a-z0-9]/g,'');
          if(!area||st.posts.some(p=>p.area===area&&now-p.when<45*min)||st.posts.filter(p=>now-p.when<15*min).length>=5){
            info.finished=true;info.hold=out.hold='Overlapping report or high volume. Check manually.';continue;
          }
          const p={id,area,when:now,title,status:'pending',message:out.draft};
          st.posts.unshift(p);info.approved=true;pending.push({id,item:x,post:p});
        }
      }
    }
  }
  for(const [id,y] of Object.entries(st.seen))if(y.last<now-7*day)delete st.seen[id];
  st.items=st.items.filter(x=>st.seen[x.id] && (!['roads','nws'].includes(x.source)||st.seen[x.id].last===st.feeds[x.source].ok&&now-st.seen[x.id].last<6*min))
    .sort((x,y)=>Math.max(y.changed,y.found)-Math.max(x.changed,x.found)||Math.min(now,y.at||y.found)-Math.min(now,x.at||x.found)).slice(0,260);
  if(cfg.devices?.length)for(const a of alerts){
    if(st.pushes.length>=40&&a.priority!=="breaking")continue;
    st.pushes.push({id:a.id,title:a.title,body:a.label||a.body,priority:a.priority,tries:0,until:now+15*min});
  }
  st.pushes.sort((a,b)=>Number(b.priority==="breaking")-Number(a.priority==="breaking")||a.tries-b.tries);
  st.pushes=st.pushes.slice(0,48);
  return {pending,alerts};
}
export async function collect(s,now,fetcher=fetch){
  let timer;
  try{
    const items=await Promise.race([s.run({now,fetcher}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timeout')),18000)})]);
    if(!Array.isArray(items))throw Error('Bad shape');
    return {source:s,items};
  }catch(e){
    if(s.id==='roads'&&e.message==='NCDOT feed timestamp is stale or invalid')return {source:s,error:'NCDOT update delayed. Posting held.'};
    return {source:s,error: e.message==='Timeout'||e.name==='TimeoutError'?'Timed out':(/\b[45]\d{2}\b/.test(e.message)?'HTTP '+e.message.match(/\b[45]\d{2}\b/)[0]:'Source unavailable or format changed')};
  }finally{clearTimeout(timer)}
}

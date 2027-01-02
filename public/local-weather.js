// Only loaded by the local weather page. Keep the observation strip, hourly
// outlook, radar and alerts independent when one source is delayed.
const panel=document.querySelector('#radar');
const minute=60000;
const fmt=options=>new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',...options}).format;
const stamp=fmt({month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
const hour=fmt({hour:'numeric',timeZoneName:'short'});
const node=(tag,text,style)=>Object.assign(document.createElement(tag),{textContent:text||'',className:style||''});
const button=text=>Object.assign(node('button',text),{type:'button'});
const source=(label,href)=>Object.assign(node('a',label+' ↗'),{href,target:'_blank',rel:'noopener noreferrer'});
const fresh=(t,age)=>Number.isFinite(t)&&t<=Date.now()+minute&&Date.now()-t<age*minute;
async function get(view){
  const r=await fetch('/api/radar?view='+view,{signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('Unavailable');
  return r;
}
const alerts=document.getElementById('alerts')||node('div');
alerts.id='alerts';
const alertTitle=node('h2','Craven County weather alerts');
const alertStatus=node('p','Checking the National Weather Service…');
alertStatus.setAttribute('role','status');
const bulletins=node('div');
alerts.replaceChildren(alertTitle,alertStatus,bulletins,source('National Weather Service · Newport / Morehead City','https://www.weather.gov/mhx/'));
const map=node('figure','','wx-map');
const head=node('div','','title-row');
const controls=node('div','','wx-actions');
const loop=button('Play loop'),refresh=button('Refresh');
loop.setAttribute('aria-pressed','false');
controls.append(loop,refresh);
head.append(node('h2','Eastern NC radar'),controls);
const screen=node('div','Checking KMHX radar…','wx-screen');
const caption=node('figcaption');
const radarTime=node('p');
radarTime.setAttribute('role','status');
caption.append(radarTime,source('National Weather Service · KMHX','https://radar.weather.gov/station/KMHX/standard'));
map.append(head,screen,caption);
const outlook=node('section');
outlook.id='hourly';
const hourText=node('p','Checking the hourly forecast…');
const rows=node('div');
const hourTime=node('small');
outlook.append(node('h2','New Bern by the hour'),hourText,rows,hourTime);
panel.replaceChildren(alerts,map,outlook);

let bulletinKey='',bulletinTime=0,nextExpiry=0,alertPending=false;
function missingAlerts(){
  bulletinTime=nextExpiry=0;
  bulletinKey='';
  alerts.className='wx-uncertain';
  alertStatus.textContent='Current alerts could not be verified. Check the National Weather Service directly.';
  bulletins.replaceChildren();
}
function bulletin(a){
  const box=node('article');
  box.append(node('h3',a.event),node('p',a.areaDesc));
  const times=['Issued '+stamp(a.sent)];
  if(a.onset)times.push('Starts '+stamp(a.onset));
  times.push('Expires '+stamp(Math.min(a.ends,a.expires)));
  box.append(node('small',times.join(' · ')));
  if(a.instruction) box.append(node('p',a.instruction,'wx-instructions'));
  const detail=node('details');
  detail.append(node('summary','Read the full bulletin'),node('p',a.headline),node('p',a.description,'wx-verbatim'));
  if(a.senderName)detail.append(node('small',a.senderName));
  box.append(detail);
  return box;
}
async function loadAlerts(){
  if(alertPending)return;
  alertPending=true;
  try{
    const data=await (await get('alerts')).json();
    if(!fresh(data.updated,5)||!Array.isArray(data.alerts))throw Error('Delayed');
    const live=data.alerts.filter(a=>Math.min(a.ends,a.expires)>Date.now());
    if(!live.length&&data.alerts.length)throw Error('Waiting for an updated bulletin');
    bulletinTime=data.updated;
    nextExpiry=Math.min(...live.map(a=>Math.min(a.ends,a.expires)));
    const key=JSON.stringify(live);
    if(key!==bulletinKey){
      bulletins.replaceChildren(...live.map(bulletin));
      bulletinKey=key;
    }
    alerts.className=live.length?'wx-active':'';
    const report=live.length?'National Weather Service · '+live.length+' listed':'No active alerts listed in the NWS feed';
    alertStatus.textContent=report+' · '+stamp(data.updated);
  }catch{missingAlerts()}
  finally{alertPending=false}
}

let radarTimeMs=0,mode='still',radarPending=false;
function missingMap(){
  radarTimeMs=0;
  screen.replaceChildren(node('p','A recent KMHX image is unavailable. Check the official radar below.'));
  radarTime.textContent='Radar delayed or unavailable';
  loop.setAttribute('aria-pressed','false');
  loop.textContent='Play loop';
  mode='still';
}
async function loadMap(view=mode){
  if(radarPending)return;
  radarPending=true;
  loop.disabled=refresh.disabled=true;
  try{
    const r=await get(view);
    const updated=Number(r.headers.get('X-NWS-Updated'));
    if(!fresh(updated,20)||r.headers.get('content-type')!=='image/gif')throw Error('Delayed');
    const image=new Image(600,550);
    image.alt='National Weather Service KMHX radar '+(view==='loop'?'loop':'image')+' for eastern North Carolina. File updated '+stamp(updated)+'.';
    // The station CSP permits only on-site and data images. Read the exact GIF,
    // including NWS attribution, color scale, warning outlines and scan times.
    const blob=await r.blob();
    image.src=await new Promise((resolve,reject)=>{
      const f=new FileReader();
      f.onload=()=>resolve(f.result);
      f.onerror=reject;
      f.readAsDataURL(blob);
    });
    await image.decode();
    if(!fresh(updated,20))throw Error('Delayed');
    radarTimeMs=updated;
    mode=view;
    screen.replaceChildren(image);
    radarTime.textContent='File updated '+stamp(updated)+' · Scan times appear on the map.';
    loop.setAttribute('aria-pressed',String(view==='loop'));
    loop.textContent=view==='loop'?'Show still':'Play loop';
  }catch{
    if(view==='loop'&&mode==='still'&&fresh(radarTimeMs,20)){
      radarTime.textContent='Loop unavailable · Still image updated '+stamp(radarTimeMs);
    }else missingMap();
  }finally{
    radarPending=false;
    loop.disabled=refresh.disabled=false;
  }
}

let hourlyData,hourlyKey='',hoursPending=false;
function updateHours(){
  const live=fresh(hourlyData?.updated,720)?hourlyData.hours.filter(x=>x.end>Date.now()).slice(0,6):[];
  if(!live.length){
    hourText.textContent='Hourly data is unavailable. Check the five-day forecast above.';
    hourTime.textContent=hourlyKey='';
    rows.replaceChildren();
    return;
  }
  const key=JSON.stringify([live,hourlyData.updated]);
  if(key===hourlyKey)return;
  hourlyKey=key;
  const first=live[0],last=live.at(-1);
  const rain=live.filter(a=>a.rain!=null).sort((a,b)=>b.rain-a.rain)[0];
  const start=hour(first.start),end=hour(last.start);
  const verb=last.temp>first.temp?'rise to':last.temp<first.temp?'fall to':'stay near';
  const summary=['The '+start+' forecast calls for '+first.condition.toLowerCase()+' conditions at '+first.temp+'°F.'];
  if(live.length>1)summary.push('Temperatures should '+verb+' '+last.temp+'°F by '+end+'.');
  if(rain?.rain>0)summary.push('The highest listed chance of precipitation is '+rain.rain+'% at '+hour(rain.start)+'.');
  hourText.textContent=summary.join(' ');
  rows.replaceChildren(...live.map(a=>{
    const row=node('div','','wx-hour');
    const time=node('time',hour(a.start));
    time.dateTime=new Date(a.start).toISOString();
    const detail=node('div');
    detail.append(node('b',a.condition));
    const extras=[a.wind,a.rain==null?'':a.rain+'% precipitation'].filter(Boolean);
    if(extras.length)detail.append(node('small',extras.join(' · ')));
    row.append(time,node('strong',a.temp+'°F'),detail);
    return row;
  }));
  hourTime.textContent='New Bern 29 outlook · National Weather Service data updated '+stamp(hourlyData.updated);
}
async function loadHours(){
  if(hoursPending)return;
  hoursPending=true;
  try{
    const data=await (await get('hourly')).json();
    if(!Array.isArray(data.hours)||!fresh(data.updated,720))throw Error('Unavailable');
    hourlyData=data;
  }catch{hourlyData=null}
  finally{hoursPending=false;updateHours()}
}
loop.onclick=()=>loadMap(mode==='still'?'loop':'still');
refresh.onclick=()=>{loadMap();loadAlerts();loadHours()};
function checkAge(){
  if(radarTimeMs&&!fresh(radarTimeMs,20))missingMap();
  if(bulletinTime&&(!fresh(bulletinTime,5)||Date.now()>=nextExpiry))missingAlerts();
  if(hourlyData)updateHours();
}
function resume(){
  if(document.hidden)return;
  checkAge();
  loadMap();loadAlerts();loadHours();
}
document.addEventListener('visibilitychange',resume);
window.addEventListener('pageshow',e=>{if(e.persisted)resume()});
setInterval(checkAge,10000);
setInterval(()=>{if(!document.hidden)loadAlerts()},minute);
setInterval(()=>{if(!document.hidden)loadMap()},3*minute);
setInterval(()=>{if(!document.hidden)loadHours()},10*minute);
resume();

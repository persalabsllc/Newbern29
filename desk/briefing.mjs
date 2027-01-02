// Deterministic copy from the allowlisted public guide only. No private desk state.
export const slots=[
 {id:'morning',title:'Good Morning, Craven',time:'06:29'},
 {id:'midday',title:'Craven County Midday Update',time:'12:29'},
 {id:'evening',title:'Tomorrow in Craven',time:'19:29'}
]
const min=60000,zone='America/New_York'
const fmt=(locale,options)=>new Intl.DateTimeFormat(locale,{timeZone:zone,...options})
const iso=fmt('en-CA',{year:'numeric',month:'2-digit',day:'2-digit'})
const hour=fmt('en-GB',{hourCycle:'h23',hour:'2-digit',minute:'2-digit'})
const clock=fmt('en-US',{hour:'numeric',minute:'2-digit'})
const long=fmt('en-US',{weekday:'long',month:'long',day:'numeric'})
const home='https://www.newbern29.com/today'
const weatherUrl='https://forecast.weather.gov/MapClick.php?lat=35.1085&lon=-77.0441'
const sunUrl='https://gml.noaa.gov/grad/solcalc/'
const station='New Bern 29 TV'
const nws='National Weather Service'
export function local(now=Date.now()){
 const [h,m]=hour.format(now).split(':').map(Number)
 return {date:iso.format(now),minutes:h*60+m}
}
const words=s=>s.trim().split(/\s+/).length
const safe=(s,n)=>typeof s==='string'&&s.trim()&&s.length<=n&&!/[<>@{}\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|https?:|www\.|\b(?:unconfirmed|unverified|private|confidential|sensitive|suicide|victim|suspect|fatal|shooting|arrest|investigation|injured|drill)\b/i.test(s)
const link=(url,...domains)=>{
 try{
   const u=new URL(url)
   return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&domains.includes(u.hostname.replace(/^www\./,''))&&u.href.length<500
 }catch{return false}
}
const speech=s=>s.replace(/[.!?]+$/,'').replace(/\bU\.?S\.? (?=\d)/g,'U.S. ').replace(/\bNC (?=\d)/g,'North Carolina ').replace(/\bSR (?=\d)/g,'State Road ')
const number=(v,lo=-100,hi=160)=>Number.isFinite(v)&&v>=lo&&v<=hi
const asClock=t=>clock.format(t)
const sourceByHost=url=>link(url,'havelocknc.us')?'City of Havelock':link(url,'cravencountync.gov')?'Craven County':link(url,'newbernnc.gov')?'City of New Bern':null

export function compose(slotId,day,now=Date.now(),force=false){
 const slot=slots.find(x=>x.id===slotId)
 if(!slot)throw new RangeError('Unknown briefing slot')
 const evening=slotId==='evening',mid=slotId==='midday',today=local(now).date
 const target=evening?day?.tomorrow:today
 const empty={title:slot.title,summary:'',script:'',scenes:[]}
 const hold=hold=>({...empty,hold})
 const fresh=(t,age)=>Number.isFinite(t)&&t<=now+min&&t>=now-age*min
 const tomorrow=new Date(Date.parse(today+'T00:00Z')+86400000).toISOString().slice(0,10)
 if(day?.today!==today||target!==(evening?tomorrow:today)||!fresh(day.asOf,5))return hold('Refresh the local guide before producing this briefing.')
 const dateAt=Date.parse(target+'T12:00Z'),date=long.format(dateAt),checked=asClock(day.asOf)
 const title=slot.title+' · '+date
 const status=id=>day.health?.find(h=>h.id===id)
 const good=(id,age)=>status(id)?.ok&&fresh(status(id).at,age)
 const sinceMorning=t=>fresh(t,1440)&&local(t).date===today&&local(t).minutes>6*60+29
 const scenes=[],updates=[],extras=[]
 const make=(label,headline,detail,voice,source,url)=>({label,headline,detail,voice,source,url})
 const welcome=evening?'Here’s your look at tomorrow in Craven County, '+date+'.':mid?'This is your Craven County midday update for '+date+'.':'Good morning, Craven County. It’s '+date+'.'
 const intro=make(evening?'TOMORROW':mid?'MIDDAY':'THIS MORNING',slot.title,date+' · New Bern, NC',welcome+' You’re watching New Bern 29 TV.',station,home)
 const signoff=make('NEW BERN 29 TV','Today & Tomorrow','newbern29.com/today','For updates and links to the original notices, visit newbern29.com/today. Thanks for watching New Bern 29 TV.',station,home)
 const w=day.weather,forecast=w?.days?.find(d=>d.date===target),current=w?.now
 const validForecast=good('forecast',24*60)&&fresh(w?.updated,24*60)&&number(forecast?.high)&&safe(forecast.summary,74)
 const validObs=!evening&&good('weather',120)&&fresh(current?.at,120)&&number(current.temp)
 if(!evening&&good('nws',4))for(const x of day.alerts||[]){
   if(x.date!==today||x.category!=='weather'||!link(x.url,'api.weather.gov')||!safe(x.title,170)||!fresh(x.at,72*60)||!(x.expires>now+5*min))continue
   const hazard=x.title.split(/ issued | until | in effect | for | by /i)[0].trim()
   if(!safe(hazard,74)||!/warning|advisory|watch|statement|emergency/i.test(hazard))continue
   const at=asClock(status('nws').at)
   updates.push({new:sinceMorning(x.at),scene:make('WEATHER ALERT',hazard,'Craven County · Listed at '+at+' ET',
     'At '+at+', the National Weather Service listed a '+hazard+' affecting Craven County. Read the full alert for the affected area and instructions.',nws,x.url)})
 }
 if(!evening&&good('roads',4))for(const x of day.traffic||[]){
   if(!['crash','closure'].includes(x.category)||x.date!==today||!safe(x.title,78)||!safe(x.body,110)||!link(x.url,'drivenc.gov')||
      !fresh(x.at,15)||!fresh(x.start,20)||x.end!=null&&!(x.end>now+5*min))continue
   const at=asClock(status('roads').at)
   const where=x.body.replace(/Check DriveNC for changes\.$/i,'').trim().replace(/NCDOT reports a (?:crash|closure) /i,'').replace(/ · /g,', ').replace(/\.$/,'')
   if(!/^(?:(?:(?:North|South|East|West)bound|Both Directions|All Directions), )?(at|near|past|from|before) [a-z0-9 .'\-]+$/i.test(where))continue
   const scene=make('TRAFFIC',x.title,'NCDOT · '+at+' ET · '+where,
     'As of '+at+', North Carolina DOT reported a '+speech(x.title).replace(/^(Crash|Road closure)/,v=>v.toLowerCase())+', '+where+'. Check DriveNC before you leave.','NCDOT',x.url)
   if(scene.detail.length>110)scene.detail='Checked at '+at+' ET · See DriveNC for the latest conditions'
   if(number(x.lat,34.74,35.5)&&number(x.lon,-77.65,-76.39))Object.assign(scene,{lat:x.lat,lon:x.lon})
   updates.push({new:sinceMorning(x.at),scene})
 }
 for(const x of day.services||[]){
   if(x.date!==target||!safe(x.title,78))continue
   if(x.category==='power'&&!evening&&good('power',35)&&link(x.url,'readync.gov')){
     const band=x.title.match(/^(?:Craven County · )(100|500|1000|5000)\+ reported power outages$/)?.[1]
     if(!band)continue
     const at=asClock(status('power').at)
     const scene=make('UTILITIES',x.title,'Checked at '+at+' ET · Counts may lag',
       'At '+at+', Ready NC listed at least '+band+' power outages in Craven County. Reports can lag by thirty minutes or more, so check your utility for current service information.','ReadyNC',x.url)
     updates.push({new:sinceMorning(x.observedAt)&&+band>=500,scene})
   }else if(x.category==='government'&&sourceByHost(x.url)&&fresh(x.at,24*60)&&/\b(water|roads?|streets?|utilities|power|parks?|sanitation|recycling|waste|holiday|hours|closure|closed|traffic|weather|transportation|maintenance|meeting|airport|service)\b/i.test(x.title)){
     const source=sourceByHost(x.url)
     const scene=make('LOCAL NOTICE',x.title,source+' · See the official notice for dates and details',
       'The '+source+' notice is titled “'+speech(x.title)+'.” Check the official notice for the schedule and affected locations.',source,x.url)
     updates.push({new:sinceMorning(x.at)&&/\b(water|closure|closed|outage|delay|cancellation|suspended|shelter|detour)\b/i.test(x.title),scene})
   }
 }
 if(mid&&!force&&!updates.some(x=>x.new))return {...empty,title,skip:'No significant new confirmed update since the morning briefing.'}
 const focus=updates.filter(x=>!mid||x.new).map(x=>x.scene)
 if(!mid&&!validForecast)return hold('A current daytime forecast for the requested date is unavailable.')
 if(mid&&!focus.length&&!validForecast&&!validObs)return hold('No fresh, verified information for a midday update.')
 scenes.push(intro)
 const add=(scene,limit=mid?124:190)=>{
   if(!scene||!safe(scene.headline,78)||!safe(scene.detail,110)||!safe(scene.voice,530))return false
   if([...scenes,scene,signoff].reduce((n,s)=>n+words(s.voice),0)>limit)return false
   scenes.push(scene);return true
 }
 for(const x of focus.slice(0,mid?2:3))add(x)
 if(mid&&focus.length&&scenes.length===1)return hold('The latest report needs an editorial check.')
 if(validObs){
   const sky=safe(current.summary,48)?speech(current.summary):''
   const wind=number(current.wind,0,250)?current.wind:null
   add(make('NEW BERN',current.temp+'°F'+(sky?' · '+sky:''),'Airport observation · '+asClock(current.at)+' ET',
     'At '+asClock(current.at)+', the National Weather Service recorded '+current.temp+' degrees at the New Bern airport'+(sky?', with '+sky.toLowerCase()+' conditions':'')+'.'+
     (wind===null?'':wind===0?' Winds were calm.':' The wind was '+wind+' miles per hour.'),nws,weatherUrl))
 }
 if(validForecast){
   const {high,low,summary,rain}=forecast
   const degreeRange='High '+high+'°'+(number(low)?' · Overnight low '+low+'°':'')
   const pop=number(rain,0,100)?rain:null
   const outlook=speech(summary).toLowerCase().replace(/^(sunny|mostly sunny|partly sunny|partly cloudy|mostly cloudy|cloudy|clear|mostly clear)$/,'$1 skies')
   add(make(evening?'TOMORROW’S FORECAST':'NEW BERN FORECAST',summary,degreeRange+(pop===null?'':' · '+pop+'% precipitation'),
     'Here’s the National Weather Service forecast for New Bern '+(evening?'tomorrow':'today')+'. Expect '+outlook+' with a high near '+high+' degrees'+
     (number(low)?' and an overnight low around '+low:'')+'.'+(pop===null?'':' The daytime chance of precipitation is '+pop+' percent.'),nws,weatherUrl))
 }
 if(!mid&&(!scenes.some(s=>/FORECAST/.test(s.label))))return hold('The forecast cannot fit safely alongside active alerts.')
 for(const e of day.events||[]){
   if(e.date!==target||!Number.isFinite(e.at)||e.at<now+20*min||iso.format(e.at)!==target||!safe(e.title,78)||/cancel|postpon|reschedul/i.test(e.title))continue
   const visit=link(e.url,'visitnewbern.com')
   const source=visit?'Visit New Bern':sourceByHost(e.url)
   if(!source||visit&&!good('visit',90))continue
   const venue=visit&&safe(e.body,72)?e.body:''
   const time=asClock(e.at)
   extras.push(make(e.category==='meeting'?'PUBLIC MEETING':'ON THE CALENDAR',e.title,time+' ET · '+(venue||source),
     source+' lists “'+speech(e.title)+'” at '+time+(venue==='New Bern'?' in New Bern':venue?' at '+venue:'')+'. Check the calendar for location and schedule changes.',source,e.url))
 }
 if(good('roads',4))for(const x of day.traffic||[]){
   if(x.category!=='planned'||!link(x.url,'drivenc.gov')||!safe(x.title,78)||!/^Planned work or event on /i.test(x.title))continue
   const starts=x.date===target&&Number.isFinite(x.start)&&iso.format(x.start)===target&&x.start>now
   const ongoing=x.start<=now&&x.end>now&&(evening?iso.format(x.end-1)>=target:true)
   if(!(starts||ongoing))continue
   const road=x.title.replace(/^Planned work or event on /i,'')
   const when=starts?' beginning at '+asClock(x.start):''
   const scene=make('PLAN YOUR DRIVE',road,'DriveNC · Check planned work and lane schedules',
     'If you’re taking '+speech(road)+(evening?' tomorrow':' today')+', DriveNC lists a planned project or event'+when+'. Check the map for the exact stretch of road and lane schedule before you leave.','NCDOT',x.url)
   if(number(x.lat,34.74,35.5)&&number(x.lon,-77.65,-76.39))Object.assign(scene,{lat:x.lat,lon:x.lon})
   extras.push(scene);break
 }
 const hunt=day.sources?.find(x=>x.id==='bears'&&link(x.url,'visitnewbern.com'))
 if(!mid&&hunt&&[0,6].includes(new Date(dateAt).getUTCDay())&&!extras.some(x=>x.source==='Visit New Bern')){
   extras.push(make('FREE FAMILY IDEA','Find New Bern’s painted bears','Bear Tracks Hunt · Free map from Visit New Bern',
     'Here’s a free idea for the family. Pick a painted bear on the Visit New Bern map and see who can spot the hidden details first. Find the map in our community resources.','Visit New Bern',hunt.url))
 }
 if(!mid&&/^\d{1,2}:\d{2} AM$/.test(forecast.sunrise)&&/^\d{1,2}:\d{2} PM$/.test(forecast.sunset)){
   const minutes=t=>Number(t.split(':')[0])%12*60+Number(t.split(':')[1].slice(0,2))
   const length=720+minutes(forecast.sunset)-minutes(forecast.sunrise)
   const duration=Math.floor(length/60)+' hours'+(length%60?' and '+length%60+' minutes':'')
   extras.push(make('DAYLIGHT','Sunrise and sunset in New Bern',forecast.sunrise+' · '+forecast.sunset+' ET',
     'New Bern gets about '+duration+' of daylight. Sunrise is around '+forecast.sunrise+' and sunset is around '+forecast.sunset+'.','NOAA solar calculations',sunUrl))
 }
 const school=day.sources?.find(x=>x.id==='schools'&&link(x.url,'cravenk12.org'))
 if(!mid&&school&&![0,6].includes(new Date(dateAt).getUTCDay()))extras.push(make('SCHOOL CALENDAR','Craven County Schools','Check your school’s calendar and direct messages',
   'For school plans '+(evening?'tomorrow':'today')+', check the Craven County Schools district calendar. Traditional schools and early colleges can follow different schedules.','Craven County Schools',school.url))
 if(!mid){
   const map=day.sources?.find(x=>x.id==='traffic'&&link(x.url,'drivenc.gov'))
   if(map&&!extras.some(x=>x.source==='NCDOT')&&!updates.some(x=>x.scene.source==='NCDOT')){
     extras.push(make('TRAVEL TOOLS','U.S. 70 through James City and Havelock','DriveNC.gov · Call 511 during the day',
       'Taking U.S. 70 through James City or Havelock '+(evening?'tomorrow':'today')+'? Check Drive N C for lane restrictions before you leave. North Carolina also offers daytime traffic updates by phone at five one one.','NCDOT','https://www.ncdot.gov/travel-maps/traffic-travel/511-information/Pages/default.aspx'))
   }
   const linkRow=day.sources?.find(x=>x.id==='events'&&link(x.url,'visitnewbern.com'))
   if(linkRow&&!extras.some(x=>x.source==='Visit New Bern'))extras.push(make('LOCAL CALENDAR','Looking for things to do?','Visit New Bern · Community calendar',
     'For more ideas for '+(evening?'tomorrow':'today')+', the Visit New Bern calendar links to event organizers. Check the start time and venue before making plans.','Visit New Bern',linkRow.url))
 }
 for(const s of extras){
   if(scenes.filter(x=>x.label===s.label).length>=2)continue
   add(s)
   if(scenes.reduce((n,x)=>n+words(x.voice),0)>=(mid?72:133))break
 }
 scenes.push(signoff)
 const script=scenes.map(x=>x.voice).join('\n\n')
 if(words(script)<(mid?62:105))return hold('Too few reliable local details for a full briefing.')
 const lead=scenes[1]
 const summary=slot.title+' for '+date+'. '+lead.headline+' · '+lead.detail+' · '+lead.source+'. Updated '+checked+' ET.'
 return {title,summary,script,scenes}
}

// A public projection of confirmed sources, shared by the page and daily briefings.
// Never return a desk object or a scraped description. Build each row from selected fields.
import {createHash} from 'node:crypto'
import {getWeather} from '../api/weather.js'
import {upcoming} from '../api/events.js'

const minute=60000,day=1440*minute,zone='America/New_York'
const et=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})
const clock=new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit'})
const month=new Intl.DateTimeFormat('en-US',{timeZone:zone,month:'long',year:'numeric'})
const asTime=v=>Number.isFinite(v)?v:typeof v==='string'?Date.parse(v):NaN
const hash=(...v)=>createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,20)
const within=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max?v:null
const plain=(v,max=160)=>typeof v==='string'&&v.length<=max&&!/[<>@\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|(?:https?:|www\.)|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/i.test(v)?v.replace(/\s+/g,' ').trim():''
const sensitive=/\b(?:test alert|exercise only|drill|training scenario|unconfirmed|unverified|investigation|arrest\w*|shooting|suicide|injur\w*|missing (?:child|person)|wanted|victim|suspect|fatal\w*|body found|law enforcement|homicide|obituary|deceased|private|residence)\b/i
const weatherUrl='https://forecast.weather.gov/MapClick.php?lat=35.1085&lon=-77.0441'
const alertsUrl='https://www.weather.gov/mhx/'
const calendarUrl='https://visitnewbern.com/event-calendar/'
const powerUrl='https://www.readync.gov/stay-informed/power-outages'
const roadsUrl='https://drivenc.gov/'
const city='https://www.newbernnc.gov/'
const county='https://www.cravencountync.gov/'
const havelock='https://www.havelocknc.us/'
const directory=[
 ['schools','schools','District calendar','See teacher workdays, holidays and school schedules.','Craven County Schools','https://www.cravenk12.org/district-calendar'],
 ['school-news','schools','School announcements','Check the latest news directly from the district.','Craven County Schools','https://www.cravenk12.org/district-news'],
 ['bears','free','Bear Tracks Hunt','Use the free map to find painted bear sculptures around New Bern.','Visit New Bern','https://visitnewbern.com/bear-town-bears-details/'],
 ['dining','restaurants','Greater New Bern dining','Browse local restaurants and check individual hours before you go.','Visit New Bern','https://visitnewbern.com/eat-drink/greater-new-bern/'],
 ['pets','pets','Lost and found pets','Report a lost or found animal and contact the local shelter.','Craven-Pamlico Animal Services',county+'1380/Lost-Found'],
 ['gas','gas','New Bern gas prices','Find New Bern in the North Carolina metro averages.','AAA','https://gasprices.aaa.com/?state=NC'],
 ['meals','meals','Food assistance','Find pantries and meal sites near your ZIP code.','Food Bank of Central & Eastern North Carolina','https://foodbankcenc.org/locations/new-bern'],
 ['menus','meals','School meals','Find daily menus and meal payment options.','Craven County Schools','https://www.cravenk12.org/departments/school-nutrition/school-menus'],
 ['jobs','jobs','Craven County jobs','Browse open positions and application deadlines.','Craven County','https://www.governmentjobs.com/careers/cravencountync?sort=PostingDate%7CDescending'],
 ['weather','weather','New Bern forecast','Check the latest forecast and local hazards.','National Weather Service',weatherUrl],
 ['traffic','traffic','Live road map','Check traffic, closures and planned work.','NCDOT',roadsUrl],
 ['power','power','Power outages','View reported outages by county.','ReadyNC',powerUrl],
 ['newbern','government','City notices','Read city announcements and public notices.','City of New Bern',city+'newslist.php'],
 ['county','government','County calendar','Check meeting times and locations.','Craven County',county+'Calendar.aspx'],
 ['havelock','government','Havelock calendar','Check city meetings and events.','City of Havelock',havelock+'Calendar.aspx'],
 ['events','events','Local event calendar','Find upcoming events and organizer details.','Visit New Bern',calendarUrl]
]

// NOAA solar equations, evaluated for downtown New Bern. Times are approximate.
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF
function daylight(date){
 const midnight=Date.parse(date+'T00:00:00Z'),year=+date.slice(0,4),start=Date.UTC(year,0,1)
 const {PI,cos,sin,tan,acos}=Math,degree=PI/180,lat=35.1085*degree,lon=-77.0441
 const g=2*PI*(midnight-start)/(Date.UTC(year+1,0,1)-start)
 const eq=229.18*(.000075+.001868*cos(g)-.032077*sin(g)-.014615*cos(2*g)-.040849*sin(2*g))
 const dec=.006918-.399912*cos(g)+.070257*sin(g)-.006758*cos(2*g)+.000907*sin(2*g)-.002697*cos(3*g)+.00148*sin(3*g)
 const angle=acos(cos(90.833*degree)/(cos(lat)*cos(dec))-tan(lat)*tan(dec))/degree
 const time=ha=>clock.format(midnight+minute*Math.round(720-4*(lon+ha)-eq))
 return {sunrise:time(angle),sunset:time(-angle)}
}
function weatherData(data,dates) {
 const current=data.current,temp=within(current?.temp,-100,160)
 return {url:weatherUrl,updated:data.updated,now:temp===null?null:{
   temp,summary:plain(current.condition),at:asTime(current.time),wind:within(current.wind,0,250),humidity:within(current.humidity,0,100)
 },days:dates.map(date=>{
   const d=data.days.find(x=>x.date===date)
   return {date,high:within(d?.high,-100,160),low:within(d?.low,-100,160),summary:plain(d?.condition),rain:within(d?.rain,0,100),...daylight(date)}
 })}
}
const desks=[
 ['nws','National Weather Service',alertsUrl,4],
 ['roads','NCDOT',roadsUrl,4],
 ['power','ReadyNC',powerUrl,35],
 ['newbern','City of New Bern',city+'newslist.php',20],
 ...[['craven','Craven County',county],['havelock','City of Havelock',havelock]].flatMap(([id,name,url])=>[
   [id+'-alerts',name,url+'AlertCenter.aspx',10],
   [id+'-news',name,url+'CivicAlerts.aspx',30],
   [id+'-calendar',name,url+'Calendar.aspx',90]
 ])
]
const urlFor=(x,base)=>{
 if(typeof x.url!=='string'||x.url.length>450)return ''
 try{
   const u=new URL(x.url)
   if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.hostname.replace(/^www\./,'')!==new URL(base).hostname.replace(/^www\./,''))return ''
   const pattern=x.source.endsWith('-calendar')?/^\/Calendar\.aspx\?EID=\d+$/i:
     x.source.endsWith('-alerts')?/^\/AlertCenter\.aspx\?AID=\d+$/i:
     x.source.endsWith('-news')?/^\/CivicAlerts\.aspx\?aid=\d+$/i:/^\/news_detail_T\d+_R\d+\.php$/i
   return pattern.test(u.pathname+u.search)?u.href:''
 }catch{return ''}
}
function roadNotice(x,now,today,tomorrow){
 const start=asTime(x.start),end=x.end==null?null:asTime(x.end),at=asTime(x.at),stamp=asTime(x.upstreamAt)
 if(!/^https:\/\/www\.drivenc\.gov\/Event\/Incidents\/\d+\?lang=en$/.test(x.url)||x.resolved||!Number.isFinite(start)||!Number.isFinite(at)||
   at>now+minute||!(stamp>=now-15*minute&&stamp<=now+minute)||end!==null&&!(end>now&&end>start)||et.format(start)>tomorrow)return null
 const planned=x.kind==='planned',road=plain(x.road,85),direction=plain(x.direction,20),location=plain(x.location,100)
 if(!/^[a-z][a-z0-9 .'()\-]{1,84}$/i.test(road)||sensitive.test(road+' '+location)||!Number.isFinite(x.lat)||!Number.isFinite(x.lon)||
   x.lat<34.74||x.lat>35.50||x.lon< -77.65||x.lon> -76.39)return null
 if(direction&&!/^(?:(?:North|South|East|West)bound|Both Directions|All Directions)$/i.test(direction))return null
 if(!planned&&(!['crash','closure'].includes(x.kind)||!x.active||x.auto!==true||x.hold||!location||start>now||now-start>20*minute||
    now-at>15*minute||x.kind==='closure'&&!x.closed||!/^(?:at|near|past|before|from) [a-z0-9 .'\-]+$/i.test(location)))return null
 if(planned&&(!end&&now-start>day||start<=now&&!x.active))return null
 const date=start>now?et.format(start):today
 const heading=planned?'Planned work or event':x.kind==='crash'?'Crash':'Road closure'
 const title=heading+' on '+road
 const status=planned?(start>now?'Scheduled for '+clock.format(start)+' ET. ':'')+'Check DriveNC for the work schedule and lane restrictions.':
   'NCDOT reports '+(x.kind==='crash'?'a crash':'a closure')+' '+location+'. Check DriveNC for changes.'
 return {id:hash('traffic',x.url),title,body:(direction?direction+' · ':'')+status,source:'NCDOT',url:x.url,
   date,at,category:x.kind,start,end,lat:+x.lat.toFixed(4),lon:+x.lon.toFixed(4)}
}
async function getEvents(now,fetcher){
 try{
   const res=await fetcher(calendarUrl,{headers:{'User-Agent':'New Bern 29 TV (https://newbern29.com)'},signal:AbortSignal.timeout(6500)})
   if(!res.ok||+res.headers?.get('content-length')>1800000)return null
   const html=await res.text()
   return html.length<=1800000?upcoming(html,now):null
 }catch{return null}
}
export async function collectToday({now=Date.now(),st={},fetcher=fetch}={}){
 now=+now
 const today=et.format(now),tomorrow=new Date(Date.parse(today+'T00:00:00Z')+day).toISOString().slice(0,10)
 const alerts=[],traffic=[],events=[],services=[],health=[]
 const sources=directory.map(([id,category,title,body,source,url])=>({id,category,title,body,source,url}))
 const fresh=(time,minutes)=>Number.isFinite(time)&&time<=now+minute&&time>=now-minutes*minute
 const recent=(id,minutes)=>!st.feeds?.[id]?.error&&fresh(st.feeds?.[id]?.ok,minutes)
 const matching=id=>(st.items||[]).filter(x=>x?.source===id&&st.seen?.[x.id]?.last===st.feeds[id].ok)
 const [forecast,listing]=await Promise.all([getWeather({now,fetcher}),getEvents(now,fetcher)])
 const weather=weatherData(forecast,[today,tomorrow])
 health.push({id:'weather',label:'New Bern observations',url:weatherUrl,at:weather.now?.at??null,ok:!!weather.now},
   {id:'forecast',label:'New Bern forecast',url:weatherUrl,at:weather.updated,ok:weather.days.some(d=>d.high!==null||d.low!==null)},
   {id:'visit',label:'Visit New Bern',url:calendarUrl,at:listing?now:null,ok:!!listing})
 for(const entry of listing||[]){
   const {url,date}=entry,title=plain(entry.title),body=plain(entry.venue)
   if((date!==today&&date!==tomorrow)||!title||!body||sensitive.test(title+' '+body))continue
   events.push({id:hash(url,entry.start),title,body,at:asTime(entry.start),date,url,source:'Visit New Bern',category:'event'})
 }
 for(const [id,source,base,minutes] of desks){
   const feed=st.feeds?.[id]
   const ok=recent(id,minutes)&&(id!=='roads'||fresh(asTime(feed.upstreamAt),15))
   const label=source+(id.endsWith('-calendar')?' meetings':id.endsWith('-alerts')?' alerts':id.endsWith('-news')?' news':'')
   health.push({id,label,url:base,at:Number.isFinite(feed?.ok)?feed.ok:null,ok})
   if(!ok)continue
   for(const x of matching(id)){
     if(id==='roads'){
       const row=roadNotice(x,now,today,tomorrow)
       if(row)traffic.push(row)
       continue
     }
     const title=plain(x.title,170),at=Number.isFinite(x.at)?x.at:null
     if(!title||sensitive.test(title))continue
     if(id==='nws'){
       const expires=asTime(x.expires)
       if(!(expires>now)||!at||at>now+minute||!/^(?:https:\/\/api\.weather\.gov\/alerts\/urn:oid:[a-z0-9.\-]+)$/i.test(x.url))continue
       alerts.push({id:hash(x.url),title,body:'Read the full National Weather Service alert for affected areas and instructions.',url:x.url,at,date:today,expires,source,category:'weather'})
     }else if(id==='power'){
       if(!/^Craven County · (?:100|500|1000|5000)\+ reported power outages$/.test(title)||x.url!==powerUrl)continue
       services.push({id:hash(id,title),title,body:'Countywide estimate from reporting utilities. Updates can lag by 30 minutes or more.',url:powerUrl,at:null,observedAt:!x.base&&Number.isFinite(x.found)?x.found:null,date:today,source,category:'power'})
     }else{
       const url=urlFor(x,base)
       if(!url)continue
       if(id.endsWith('-calendar')){
         if(!at||at<now||et.format(at)>tomorrow||/cancelled|canceled|postponed/i.test(title))continue
         const meeting=/\b(board|committee|meeting|commission|council|public hearing|session)\b/i.test(title)
         events.push({id:hash(url,at),title,body:'See the official calendar for location and details.',at,date:et.format(at),url,source,category:meeting?'meeting':'event'})
       }else{
         const currentMonth=id==='newbern'&&title.toLowerCase()===month.format(now).toLowerCase()+' newsletter'
         if(!currentMonth&&!(at?fresh(at,1440):!x.base&&fresh(x.found,720)))continue
         if(!currentMonth&&!/\b(?:water|road|street|utilities|power|public hearing|planning|parks?|recreation|sanitation|recycling|collection|holiday|hours|closure|closed|traffic|storm|weather|shelter|transportation|transit|office|maintenance|public notice|library|calendar|service|neighborhood|meeting|airport|waste|construction)\b/i.test(title))continue
         services.push({id:hash(url),title,body:'Check the official notice for dates and details.',at,date:today,url,source,category:'government'})
       }
     }
   }
 }
 traffic.sort((a,b)=>Number(a.category==='planned')-Number(b.category==='planned')||a.date.localeCompare(b.date)||b.at-a.at)
 services.sort((a,b)=>Number(b.category==='power')-Number(a.category==='power')||(b.at||0)-(a.at||0))
 events.sort((a,b)=>a.at-b.at)
 return {asOf:now,today,tomorrow,weather,alerts,traffic,events,services,sources,health}
}

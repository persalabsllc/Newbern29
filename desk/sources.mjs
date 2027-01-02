// Private lead adapters only. No adapter here is permitted to publish.
// Each endpoint supplies a separate heartbeat. Empty sources must still match their schema.
import {createHash} from 'node:crypto'

const hour=3600000, day=hour*24, MAX=1800000
const local=/\b(?:craven county|craven co\b|north(?:ern)? craven|south(?:ern)? craven|west craven|new bern|james city|havelock|vanceboro|fort barnwell|cove city|trent woods|cherry point|cherry branch|minnesott beach|carolinaeast|coastal carolina regional airport|neuse river bridge|trent river|fairfield harbour|river bend,? (?:nc|n\.c\.)|(?:dover|bridgeton),? (?:nc|n\.c\.)|croatan national forest)\b/i
const warning=/\b(?:evacuat\w+|shelter[ -]in[ -]place|tornado warning|active shooter|flash flood warning|do not (?:drink|use)|life.threatening|immediate threat)\b/i
const urgent=/\b(?:avoid (?:the )?area|police (?:activity|operation|presence)|missing (?:child|person|teen|man|woman|boy|girl)|(?:amber|silver|ashanti|blue) alert|boil[- ]water|water (?:main break|outage)|power outage|emergency closure|shelter opens|schools? (?:closed|delayed|dismissed)|early dismissal|lockdown|roadway closed|lanes? (?:blocked|closed)|crash(?:es)?|structure fire|house fire|wildfire|shooting|fire crews|manhunt|hazmat|gas leak|chemical spill|water rescue|flash flooding|traffic alert|storm warning|severe weather|road closed|detour in effect)\b/i
const scheduled=/\b(?:planned|scheduled|next week|next month|tomorrow|upcoming|will (?:be |begin |remain )?clos\w+|holiday|maintenance|public hearing|agenda|meeting)\b/i
const closed=/\b(?:rescinded|lifted|cancell?ed|all clear|reopened|restored|found safe|arrest (?:made|in)|charged|sentenced|indicted|training|drill|exercise|investigation into|last year|reopens?)\b/i
const digest=v=>createHash('sha256').update(String(v)).digest('hex').slice(0,24)
function check(ok,text='Unrecognized source response'){if(!ok) throw new Error(text)}
function decode(str='') {
 const named={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' ',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',ndash:'–',mdash:'—'}
 return String(str).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(m,x)=>{
   if(x[0]!=='#')return named[x.toLowerCase()]??m
   const n=x[1].toLowerCase()==='x'?parseInt(x.slice(2),16):Number(x.slice(1))
   return n>0&&n<=0x10ffff&&!(n>=55296&&n<=57343)?String.fromCodePoint(n):''
 })
}
function clean(s='') {
 return decode(String(s??'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi,'$1')).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^<>]{0,4096}>/g,' ').replace(/[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim()
}
const iso=v=>{const d=new Date(v);return v!=null && Number.isFinite(d.getTime())?d.toISOString():null}
const dateFmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'})
const dateET=v=>dateFmt.format(new Date(v))
const timeFmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
const offsetFmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',timeZoneName:'longOffset'})
function startsET(date,times) {
 const match=times.match(/^(\d{1,2}):(\d{2})\s*([AP])M/i)
 if(!match||+match[1]>12||+match[2]>59)return null
 const h=(+match[1]%12)+(match[3].toUpperCase()==='P'?12:0)
 const offset=offsetFmt.formatToParts(new Date(date)).find(x=>x.type==='timeZoneName').value.slice(3)
 return iso(dateET(date)+'T'+String(h).padStart(2,'0')+':'+match[2]+':00'+offset)
}
function sameSite(raw,base){
 try {
   const u=new URL(decode((raw||'').trim()).replace(/^www\./,'https://www.'),base)
   if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.port||u.hostname.replace(/^www\./,'')!==new URL(base).hostname.replace(/^www\./,'')) return base
   u.protocol='https:';return u.href.length>1000?base:u.href
 }catch{return base}
}
const topic=(txt,at,now,official)=>{
 if(at&&(+now-Date.parse(at)>4*hour||Date.parse(at)>+now+5*60000))return 'today'
 if(closed.test(txt))return 'today'
 if(warning.test(txt))return official?'breaking':'urgent'
 if(scheduled.test(txt))return 'tomorrow'
 return urgent.test(txt)?'urgent':'today'
}
function make(id,label,url,interval,parse){
 async function read(endpoint,now,fetcher,timeout){
   const r=await fetcher(endpoint,{headers:{'User-Agent':'NewBern29-NewsDesk/1.0 (+https://newbern29.com; newsroom@newbern29.com)',Accept:'application/geo+json,application/json,application/rss+xml,text/html,*/*'},cache:'no-store',signal:AbortSignal.timeout(timeout)})
   check(r.ok,'HTTP '+r.status)
   check(Number(r.headers?.get?.('content-length')||0)<=MAX,'Feed too large')
   let body=''
   if(r.body?.getReader){
     const reader=r.body.getReader(),decoder=new TextDecoder()
     let bytes=0
     for(;;){const {value,done}=await reader.read();if(done)break
       bytes+=value.length
       if(bytes>MAX){await reader.cancel();throw new Error('Feed too large')}
       body+=decoder.decode(value,{stream:true})
     }
     body+=decoder.decode()
   }else body=await r.text()
   check(body.length>0&&body.length<=MAX,'Empty or oversized source')
   const items=parse(body,+now,url),out=[],seen=new Set()
   for(const row of items){
     const title=clean(row.title).slice(0,177),key=row.id||row.url||title
     if(!title||seen.has(key))continue
     seen.add(key)
     out.push({id:digest(key),title,body:clean(row.body).slice(0,300),url:row.url||url,at:iso(row.at),priority:row.priority||'today',...(id==='nws'?{expires:row.expires}:{})})
   }
   return out.slice(0,24)
 }
 return {id,label,url,interval,async run({now=Date.now(),fetcher=fetch}={}){
   try{return await read(url,now,fetcher,7000)}
   catch(error){
     if(!id.startsWith('havelock-'))throw error
     // Same city RSS on CivicPlus. Keep the original base for article links.
     const alternate=new URL(url)
     alternate.hostname='nc-havelock.civicplus.com'
     return read(alternate.href,now,fetcher,9000)
   }
 }}
}
function tag(xml,key){return clean(xml.match(new RegExp('<'+key+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+key+'>','i'))?.[1])}
function rss({regional=false,press=false,calendar=false}={}){return (body,now,url)=>{
 check(/<rss\b/i.test(body)&&/<channel\b/i.test(body)&&/<\/channel>\s*<\/rss>/i.test(body),'Invalid RSS channel')
 const rows=[...body.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)]
 check(rows.length===(body.match(/<item\b/gi)||[]).length,'Truncated RSS items')
 const result=[]
 for(const [,xml] of rows){
   const title=tag(xml,'title'),link=tag(xml,'link'),text=tag(xml,'description'),at=iso(tag(xml,'pubDate'))
   check(title||text,'Missing RSS title and description')
   const combined=title+' '+text
   if(regional&&!local.test(combined))continue
   const dest=sameSite(link,url)
   if(calendar){
     const d=tag(xml,'calendarEvent:EventDates')
     const event=iso(d+' 12:00:00 GMT'),et=dateET(now)
     if(!event||dateET(event)<et||Date.parse(event)>now+8*day)continue
     result.push({title,body:text,url:dest,at:startsET(event,tag(xml,'calendarEvent:EventTimes')),priority:dateET(event)===et?'today':'tomorrow',id:link+'|'+d})
   }else{
     if(at&&(Date.parse(at)<now-(press?5:21)*day||Date.parse(at)>now+15*60000))continue
     result.push({title:title||text.slice(0,120),body:press?'Reporting lead only. Check the original source and confirm locally.':text===title?'See the official notice for details.':text,url:dest,at,id:link||tag(xml,'guid')||title,priority:topic(title+' '+text.slice(0,170),at,now,!press)})
   }
 }
 return result
}}
function civic(city,name,host){
 return [['alerts','alerts',2,'63&CID=All-0'],['news','news releases',10,'1&CID=All-newsflash.xml'],['agendas','public agendas',30,'65&CID=All-0'],['calendar','events',60,'58&CID=All-calendar.xml']].map(([part,title,interval,query])=>make(city+'-'+part,name+' · '+title,host+'/RSSFeed.aspx?ModID='+query,interval,rss({calendar:part==='calendar'})))
}
function nws(body,now){
 const data=JSON.parse(body)
 check(data.type==='FeatureCollection'&&Array.isArray(data.features),'Invalid NWS alerts')
 const result=[]
 for(const {properties:p} of data.features){
   check(p?.event&&p?.sent&&iso(p.sent)&&p.expires&&iso(p.expires),'Incomplete NWS alert')
   if(p.status!=='Actual'||!['Alert','Update'].includes(p.messageType)||p.scope!=='Public'||Date.parse(p.expires)<=now||Date.parse(p.ends)<=now||Date.parse(p.sent)>now+300000)continue
   const codes=[...(p.geocode?.UGC||[]),...(p.affectedZones||[]).map(u=>u.split('/').pop())]
   if(!codes.some(x=>['NCC049','NCZ193','NCZ194'].includes(x))&&!/\bCraven\b/i.test(p.areaDesc||''))continue
   const priority=['Extreme','Severe'].includes(p.severity)||/warning|emergency/i.test(p.event)?'breaking':'urgent'
   const link=sameSite(p['@id']||p.id||'','https://api.weather.gov/alerts/active?zone=NCC049,NCZ193,NCZ194')
   const expires=iso(Math.min(Date.parse(p.expires),p.ends?Date.parse(p.ends):Infinity))
   result.push({id:p.id||p['@id']||p.event+p.sent,title:p.headline||p.event,body:(p.instruction||p.description||p.areaDesc),at:p.sent,priority,url:link,expires})
 }
 return result
}
function gauge(code,label){
 return make('river-'+code.toLowerCase(),label, 'https://api.water.noaa.gov/nwps/v1/gauges/'+code,15,(body,now)=>{
   const d=JSON.parse(body),s=d.status?.observed,levels=d.flood?.categories
   check(d.lid===code&&d.county==='Craven'&&s?.primaryUnit==='ft'&&Number.isFinite(s.primary)&&s.primary>-900&&Number.isFinite(levels?.minor?.stage),'Gauge data unavailable')
   check(iso(s.validTime)&&now-Date.parse(s.validTime)<4*hour&&Date.parse(s.validTime)<=now+300000,'Stale river observation')
   const level=['major','moderate','minor','action'].find(x=>levels[x]?.stage>0&&s.primary>=levels[x].stage)
   if(!level)return []
   return [{id:code+'-'+level+'-'+dateET(s.validTime),title:label+' · '+(level==='action'?'Action stage':level+' flood stage'),body:'NOAA gauge at or above '+levels[level].stage+' ft. Minor flood stage is '+levels.minor.stage+' ft. Check the latest reading and trend before reporting.',priority:['major','moderate'].includes(level)?'breaking':level==='minor'?'urgent':'today',at:s.validTime,url:'https://water.noaa.gov/gauges/'+code.toLowerCase()}]
 })
}
function forecast(code,location){
 return make('forecast-'+code.toLowerCase(),'NWS · '+location,'https://api.weather.gov/zones/forecast/'+code+'/forecast',60,(body,now)=>{
   const d=JSON.parse(body).properties
   check(d?.zone?.endsWith('/'+code)&&d?.periods?.length>=2&&iso(d.updated)&&now-Date.parse(d.updated)<24*hour,'Stale or invalid forecast')
   return [{id:code+'-'+dateET(d.updated),title:location+' forecast',body:d.periods.slice(0,3).map(p=>p.name+' — '+p.detailedForecast).join(' '),priority:'tomorrow',at:d.updated,url:'https://forecast.weather.gov/MapClick.php?zoneid='+code}]
 })
}
function power(html,now){
 const text=clean(html)
 check(/County\s*#\s*Outages/i.test(text)&&/Statewide Outages/i.test(text),'Invalid ReadyNC table')
 const count=Number(text.match(/\bCraven\s+([\d,]+)/i)?.[1]?.replaceAll(',','')||0)
 check(!/\bCraven\b/i.test(text)||count>0||/\bCraven\s+0\b/i.test(text),'Unreadable outage total')
 if(count<100)return []
 const band=count>=5000?'5000+':count>=1000?'1000+':count>=500?'500+':'100+'
 return [{id:'craven-'+dateET(now)+'-'+band,title:'Craven County · '+band+' reported power outages',body:'ReadyNC county total from reporting utilities. May lag by 30 minutes or more. Verify location, cause and restoration with the provider.',url:'https://www.readync.gov/stay-informed/power-outages',at:null,priority:count>=500?'urgent':'today'}]
}
function quakes(body,now){
 const d=JSON.parse(body)
 check(d.type==='FeatureCollection'&&Array.isArray(d.features),'Missing USGS feed')
 return d.features.flatMap(({id,properties:p,geometry:g})=>{
   if(!p||p.type!=='earthquake'||p.mag<2.5||!Number.isFinite(p.time)||now-p.time>hour||p.time>now+60000)return []
   const [lon,lat]=g?.coordinates||[]
   const km=Math.hypot((lon+77.044)*91,(lat-35.108)*111)
   if(!(km<=100))return []
   return [{id,title:p.title,body:'USGS event approximately '+Math.round(km)+' km from New Bern. Check the location and any official impact reports.',at:p.time,url:sameSite(p.url,'https://earthquake.usgs.gov/earthquakes/map/'),priority:p.mag>=3.5?'urgent':'today'}]
 })
}
function city(html,now,url){
 check(/new bern, nc/i.test(html)&&/newslist\.php/i.test(html),'City news page changed')
 const items=[]
 for(const [,label,href] of html.matchAll(/<p\b[^>]*>\s*([^<>]{2,240})<a\s+href=["'](news_detail_[^"']+\.php)["']/gi)){
   const title=clean(label)
   if(title)items.push({title,url:sameSite(href,url),body:'City of New Bern notice. Check the date and status in the original.',priority:topic(title,null,now,true)})
 }
 for(const [,block] of html.matchAll(/<!--(?:Top )?Alert Area Starts-->([\s\S]*?)<!--(?:Top )?Alert Area Ends-->/gi)){
   const title=tag(block,'h1')||tag(block,'h2')
   if(!title||/subscribe|newsletter/i.test(title))continue
   items.push({id:title,title,body:clean(block).replace(/^×/,'').trim(),url,priority:topic(title,null,now,true)})
 }
 check(items.length||/news_item|Owl-slider|Top Alert Area Starts/i.test(html),'Missing city news')
 return items
}
function trentWoods(html,now,url){
 const rows=[...html.matchAll(/<h3[^>]*class="news-title"[^>]*>([\s\S]*?)<\/h3>\s*<time[^>]*>(\d\d)-(\d\d)-(\d{4})<\/time>/gi)]
 check(rows.length,'Missing Trent Woods notices')
 return rows.flatMap(([,str,m,d,y])=>{
   const title=clean(str),at=iso(y+'-'+m+'-'+d+'T12:00:00Z')
   if(!at||Date.parse(at)<now-21*day)return []
   const published=dateET(at)===dateET(now)?null:at
   return [{id:title+at,title,body:'Town of Trent Woods notice dated '+dateET(at)+'. Open for details.',url,at:published,priority:topic(title,published,now,true)}]
 })
}
function riverBend(html,now,url){
 check(/Town of River Bend/i.test(html)&&/\/public-notices/i.test(html),'Missing River Bend notices')
 const out=[]
 for(const [,path,inner] of html.matchAll(/<a\b[^>]*href="(\/(?:alert|news)\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)){
   const title=tag(inner,'h3')||clean(inner),at=iso(inner.match(/datetime="([^"]+)"/)?.[1])
   if(title&&(!at||Date.parse(at)>=now-21*day))out.push({title,url:sameSite(path,url),body:'River Bend notice. Verify the effective time on the town site.',at,priority:topic(title,at,now,true)})
 }
 return out
}
function college(html,now,url){
 const out=[]
 for(const [,href,inner] of html.matchAll(/<a\b[^>]*href="(\/news\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)){
   const title=tag(inner,'h2'),date=inner.match(/\b[A-Z][a-z]{2,8} \d{1,2}, 20\d\d\b/)?.[0],at=date?iso(date+' 12:00 GMT'):null
   if(title)out.push({title,url:sameSite(href,url),body:'Craven Community College newsroom. See campus details.',at,priority:topic(title,at,now,true)})
 }
 check(out.length,'No college stories found')
 return out.filter(x=>!x.at||Date.parse(x.at)>=now-21*day)
}
function ldList(html,now,url){
 const events=url.includes('visitnewbern.com')
 let found=false
 const out=[]
 for(const [,block] of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
   let d
   try{d=JSON.parse(block)}catch{continue}
   const list=(d?.mainEntity||d)?.itemListElement
   if(!Array.isArray(list))continue
   found=true
   for(const {item:x} of list){
     if(!x?.url)continue
     const link=sameSite(x.url,url)
     if(events){
       const ms=Date.parse(x.startDate)
       if(!Number.isFinite(ms)||ms<now-2*hour||ms>now+48*hour||!/EventScheduled$/.test(x.eventStatus||'EventScheduled'))continue
       out.push({id:link+'-'+x.startDate,title:x.name,body:timeFmt.format(new Date(ms))+' ET · '+(x.location?.address?.streetAddress||'Check event listing'),at:x.startDate,url:link,priority:dateET(ms)===dateET(now)?'today':'tomorrow'})
     }else{
       const at=iso(x.dateModified||x.datePublished)
       if(!local.test(x.headline+' '+x.description)||!at||Date.parse(at)<now-3*day)continue
       out.push({title:x.headline,body:'WCTI reporting lead. Verify independently.',url:link,at,priority:topic(x.headline,at,now,false)})
     }
   }
 }
 check(found,'No structured news or event listing')
 return out
}
function nbLive(html,now,url){
 const rows=[...html.matchAll(/data-url="([^"]+-p\d+-\d+\.htm)"[^>]{0,440}data-date="(\d\d)_(\d\d)_(\d{4})"/gi)]
 check(rows.length,'Missing New Bern Live index')
 return rows.flatMap(([match,href,m,d,y],idx)=>{
   const date=y+'-'+m+'-'+d
   const at=iso(date+'T12:00:00Z')
   if(!at||Date.parse(at)<now-5*day)return []
   const part=html.slice(rows[idx].index,rows[idx].index+3500)
   const title=clean(part.match(/<p[^>]*class="cus-section-[^"]*-heading[^"]*"[^>]*>\s*<a\b[^>]*>([\s\S]*?)<\/a>/i)?.[1]||part.match(/<img\b[^>]*alt="([^"]+)"/i)?.[1])
   return title?[{title,url:sameSite(href,url),body:'New Bern Live lead dated '+date+'. Verify independently.',at:date===dateET(now)?null:at,priority:date===dateET(now)?topic(title,null,now,false):'today'}]:[]
 })
}
function google(id,label,terms){
 const url='https://news.google.com/rss/search?q='+encodeURIComponent(terms)+'&hl=en-US&gl=US&ceid=US%3Aen'
 return make(id,label,url,15,rss({press:true,regional:true}))
}
export const sources=[
 make('nws','NWS · Craven warnings','https://api.weather.gov/alerts/active?zone=NCC049,NCZ193,NCZ194',1,nws),
 ...civic('craven','Craven County','https://www.cravencountync.gov'),
 ...civic('havelock','Havelock','https://havelocknc.us'),
 make('newbern','City of New Bern · web notices','https://www.newbernnc.gov/',5,city),
 make('riverbend','River Bend · notices','https://www.riverbendnc.org/',15,riverBend),
 make('trentwoods','Trent Woods · notices','https://www.trentwoodsnc.org/newslist.php',30,trentWoods),
 make('power','ReadyNC · Craven outages','https://fusion.ncsparta.gov/ReadyNC_PowerOutageAPI/html',15,power),
 gauge('BERN7','Trent River at New Bern'),gauge('FTBN7','Neuse River at Fort Barnwell'),gauge('VAAN7','Swift Creek at Vanceboro'),gauge('SWFN7','Swift Creek at Streets Ferry'),
 forecast('NCZ193','Northern Craven'),forecast('NCZ194','Southern Craven'),
 make('usgs','USGS · earthquakes near New Bern','https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson',10,quakes),
 make('mhx','NWS Newport · outlooks','https://www.weather.gov/rss_page.php?site_name=mhx',60,rss()),
 make('cravencc','Craven Community College','https://cravencc.edu/news',60,college),
 make('visit','Visit New Bern · events','https://visitnewbern.com/event-calendar/',60,ldList),
 ...[['ncdps','NC Public Safety','www.ncdps.gov'],['ncdhhs','NC Health & Human Services','www.ncdhhs.gov'],['ncagr','NC Agriculture & Forest Service','www.ncagr.gov'],['governor','NC Governor','governor.nc.gov']].map(([id,t,h])=>make(id,t+' · local mentions','https://'+h+'/news/feed',id==='ncdps'?10:45,rss({regional:true}))),
 make('wcti','WCTI · local mentions','https://wcti12.com/news/local',10,ldList),
 make('witn','WITN · local mentions','https://www.witn.com/arc/outboundfeeds/rss/?outputType=xml',5,rss({regional:true,press:true})),
 make('wnct','WNCT · local mentions','https://www.wnct.com/feed/',10,rss({regional:true,press:true})),
 make('pre','Public Radio East · local mentions','https://www.publicradioeast.org/news.rss',30,rss({regional:true,press:true})),
 make('nbnow','New Bern Now','https://newbernnow.com/feed/',20,rss({press:true})),
 make('nblocal','New Bern Live · local','https://newbernlive.org/index174.htm',10,nbLive),
 make('nbcrime','New Bern Live · crime','https://newbernlive.org/index260.htm',10,nbLive),
 google('safety-news','News search · police and sheriff','"Craven County Sheriff" OR "New Bern Police" OR "Havelock Police" when:2d'),
 google('school-news','News search · schools','"Craven County Schools" when:7d'),
 google('cherry-news','News search · Cherry Point','"MCAS Cherry Point" OR "Marine Corps Air Station Cherry Point" when:7d')
]

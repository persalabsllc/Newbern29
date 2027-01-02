import test from 'node:test'
import assert from 'node:assert/strict'
import {collectToday} from './today-data.mjs'
import {sources} from './sources.mjs'
import {merge} from './engine.mjs'

const now=Date.parse('2027-01-03T01:10:00Z'),minute=60000
const iso=(offset=0)=>new Date(now+minute*offset).toISOString()
const event={'@type':'Event',name:'Live jazz',location:{name:'Downtown New Bern'},startDate:iso(30),url:'https://visitnewbern.com/event-calendar/e/live-jazz/'}
const calendar=(...entries)=>'<script type="application/ld+json">'+JSON.stringify({mainEntity:{'@type':'ItemList',itemListElement:entries.map(row=>({item:{...event,...row}}))}})+'</script>'
const mocks=(calls=[],html=calendar())=>async (url,options)=>{
 calls.push(url)
 assert.ok(options.signal)
 if(url.endsWith('/event-calendar/'))return new Response(html)
 if(url.endsWith('/latest'))return Response.json({properties:{timestamp:iso(-15),temperature:{value:10},windSpeed:{value:0},relativeHumidity:{value:40},textDescription:'Clear'}})
 if(url.endsWith('/forecast'))return Response.json({properties:{units:'us',updateTime:iso(-30),periods:[
   {startTime:'2027-01-03T00:00:00Z',temperature:34,isDaytime:false,shortForecast:'Clear',probabilityOfPrecipitation:{value:0}},
   {startTime:'2027-01-03T12:00:00Z',temperature:59,isDaytime:true,shortForecast:'Rain showers',probabilityOfPrecipitation:{value:60}},
   {startTime:'2027-01-04T00:00:00Z',temperature:41,isDaytime:false,shortForecast:'Rain'}
 ]}})
 throw Error('Unplanned request')
}
const project=(st={},fetcher=mocks())=>collectToday({now,st,fetcher})
function state(...items){
 const feeds={},seen={}
 items=items.map((x,i)=>{
   feeds[x.source]={ok:now,tried:now,upstreamAt:iso(-3)}
   seen['internal-'+i]={last:now}
   return {label:'INTERNAL',body:'INTERNAL',found:now,at:now-minute,hold:null,...x,id:'internal-'+i}
 })
 return {feeds,items,seen,posts:[{message:'INTERNAL'}],pushes:[{title:'INTERNAL'}],credentials:'INTERNAL'}
}

test('Public days, temperatures, rain probability and event dates use Eastern time across UTC midnight',async()=>{
 const calls=[]
 const data=await project({},mocks(calls,calendar({},{startDate:iso(1440)},{startDate:iso(2880)},{startDate:iso(65),location:{name:'Private residence'}},{startDate:iso(50),eventStatus:'https://schema.org/EventCancelled'})))
 assert.equal(data.today,'2027-01-02');assert.equal(data.tomorrow,'2027-01-03')
 assert.equal(data.weather.now.temp,50);assert.equal(data.weather.now.wind,0)
 assert.deepEqual(data.weather.days.map(d=>[d.date,d.high,d.low,d.rain]),[['2027-01-02',null,34,0],['2027-01-03',59,41,60]])
 assert.match(data.weather.days[0].sunrise,/^7:1\d AM$/)
 assert.match(data.weather.days[0].sunset,/^5:0\d PM$/)
 assert.deepEqual(data.events.map(e=>e.date),[data.today,data.tomorrow])
 assert.equal(calls.length,3);assert.equal(new Set(calls).size,3)
})
test('Day rollover works at both daylight-saving time changes and New Year',async()=>{
 for(const [stamp,date,next] of [['2027-03-14T05:10Z','2027-03-14','2027-03-15'],['2027-11-07T04:05Z','2027-11-07','2027-11-08'],['2028-01-01T04:01Z','2027-12-31','2028-01-01']]){
   const x=await collectToday({now:Date.parse(stamp),fetcher:async()=>{throw Error('INTERNAL')}})
   assert.equal(x.today,date);assert.equal(x.tomorrow,next)
   assert.equal(x.weather.now,null);assert.equal(x.weather.days[0].high,null)
   assert.equal(x.health.some(y=>y.ok),false)
   assert.doesNotMatch(JSON.stringify(x),/INTERNAL/)
   for(const cat of ['schools','pets','gas','meals','jobs'])assert.ok(x.sources.some(y=>y.category===cat&&y.url.startsWith('https://')))
 }
})
test('Private tips, scraped body copy, personal information, off-site links and stale notices never reach the projection',async()=>{
 const base={source:'craven-news',title:'Public works holiday hours',url:'https://www.cravencountync.gov/CivicAlerts.aspx?aid=100'}
 const st=state(base,{...base,source:'viewer',title:'INTERNAL'},{...base,source:'witn',title:'INTERNAL'},
   {...base,title:'Missing child near street'},{...base,url:'https://www.cravencountync.gov.example.org/CivicAlerts.aspx?aid=1'},
   {...base,at:now-1500*minute},{...base,title:'Holiday service 252-555-0111'},
   {...base,title:'Office hours 2'},{source:'newbern',title:'January 2027 Newsletter',at:null,url:'https://www.newbernnc.gov/news_detail_T16_R405.php'})
 st.seen['internal-7'].last=now-minute
 const data=await project(st)
 assert.deepEqual(data.services.map(x=>x.title),[base.title,'January 2027 Newsletter'])
 assert.doesNotMatch(JSON.stringify(data),/internal|witn|viewer|example.org|555-0111/i)
 st.feeds['craven-news'].error='INTERNAL'
 assert.equal((await project(st)).services.length,1)
})
test('Only currently listed, verified traffic or factual planned work appears',async()=>{
 const base={source:'roads',url:'https://www.drivenc.gov/Event/Incidents/123?lang=en',road:'US 70',direction:'Eastbound',location:'at Main St',kind:'crash',auto:true,active:true,start:iso(-6),end:iso(45),upstreamAt:iso(-3),lat:35.11555,lon:-77.1}
 const st=state(base,{...base,auto:false},{...base,at:now-20*minute},{...base,end:iso(-1)},{...base,hold:'Review'},{...base,lat:50},
   {...base,kind:'planned',road:'SR 1155 (U.S. 70 Westbound Service Road)',url:'https://www.drivenc.gov/Event/Incidents/432?lang=en',auto:false,start:iso(900),end:iso(1300),active:false})
 const data=await project(st)
 assert.deepEqual(data.traffic.map(x=>[x.category,x.date]),[['crash',data.today],['planned',data.tomorrow]])
 assert.doesNotMatch(JSON.stringify(data),/INTERNAL/)
 st.feeds.roads.upstreamAt=iso(-16)
 assert.deepEqual((await project(st)).traffic,[])
 st.feeds.roads.upstreamAt=iso(-3)
 st.feeds.roads.ok=now-5*minute
 assert.equal((await project(st)).health.find(h=>h.id==='roads').ok,false)
})
test('NWS expiry survives desk normalization and the earliest end time removes the warning',async()=>{
 const source=sources.find(s=>s.id==='nws')
 const props={event:'Flood Warning',headline:'Flood Warning for Craven County','@id':'https://api.weather.gov/alerts/urn:oid:2.1.42',sent:iso(-15),expires:iso(60),ends:iso(2),status:'Actual',scope:'Public',messageType:'Alert',areaDesc:'Northern Craven',description:'INTERNAL'}
 const items=await source.run({now,fetcher:async()=>Response.json({type:'FeatureCollection',features:[{properties:props}]})})
 const st={}
 merge(st,[{source,items}],now,{})
 const data=await project(st)
 assert.equal(data.alerts[0].expires,Date.parse(iso(2)))
 assert.doesNotMatch(JSON.stringify(data),/INTERNAL/)
 const after=await collectToday({now:now+3*minute,st,fetcher:mocks()})
 assert.deepEqual(after.alerts,[])
})
test('Official public meetings start within two days and outages disappear after an empty refresh',async()=>{
 const m={source:'havelock-calendar',title:'Board of Commissioners meeting',url:'https://www.havelocknc.us/Calendar.aspx?EID=710',at:now+500*minute}
 const st=state(m,{...m,at:now-minute},{...m,at:now+2880*minute},
   {source:'power',url:'https://www.readync.gov/stay-informed/power-outages',title:'Craven County · 500+ reported power outages',at:null})
 const data=await project(st)
 assert.equal(data.events.length,1);assert.equal(data.events[0].category,'meeting')
 assert.equal(data.events[0].date,data.tomorrow)
 assert.equal(data.services[0].category,'power')
 st.feeds.power.ok=now+1
 assert.deepEqual((await project(st)).services,[])
})

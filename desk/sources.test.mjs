import test from 'node:test'
import assert from 'node:assert/strict'
import {sources} from './sources.mjs'

const now=Date.parse('2027-01-02T19:00:00Z')
const date=(mins=0)=>new Date(now+mins*60000).toISOString()
const lookup=id=>sources.find(s=>s.id===id)
const load=(id,data,at=now,status=200)=>lookup(id).run({now:at,fetcher:async url=>{
  if(url!==lookup(id).url){
    assert.match(id,/^havelock-/)
    assert.equal(new URL(url).hostname,'nc-havelock.civicplus.com')
  }
  return new Response(typeof data==='string'?data:JSON.stringify(data),{status})
}})
const channel=(s='')=>'<rss><channel>'+s+'</channel></rss>'
const item=(title,body='',url='/local',at=date(-2))=>'<item><title>'+title+'</title><description>'+body+'</description><link>'+url+'</link><pubDate>'+at+'</pubDate></item>'
const collection=features=>({type:'FeatureCollection',features})
const alert=overrides=>({properties:{'@id':'https://api.weather.gov/alerts/urn:oid:0123',status:'Actual',messageType:'Alert',scope:'Public',event:'Tornado Warning',geocode:{UGC:['NCC049']},sent:date(-5),expires:date(20),ends:null,...overrides}})

test('Private feeds have unique identifiers, HTTPS endpoints and positive polling intervals',()=>{
 assert.equal(new Set(sources.map(s=>s.id)).size,sources.length)
 for(const s of sources){
   assert.match(s.url,/^https:\/\//)
   assert.ok(s.id&&s.label&&s.interval>=1&&Number.isInteger(s.interval))
 }
})
test('Each source flags unrecognizable HTML, even when HTTP succeeds',async()=>{
 for(const s of sources)await assert.rejects(load(s.id,'<html>access blocked</html>'))
 await assert.rejects(load('nws','Unavailable',now,503),/HTTP 503/)
 await assert.rejects(load('craven-news',channel('<item>truncated')),/Truncated/)
 assert.deepEqual(await load('havelock-alerts',channel()),[])
 assert.deepEqual(await load('nws',collection([])),[])
})
test('Havelock retries failures once on official CivicPlus hosting and preserves www article links',async()=>{
 const feeds=sources.filter(s=>s.id.startsWith('havelock-'))
 assert.equal(feeds.length,4)
 for(const s of feeds){
   const attempts=[],link='https://www.havelocknc.us/CivicAlerts.aspx?aid=255'
   const data=channel(item('Water service notice','',link).replace('</item>','<calendarEvent:EventDates>January 3, 2027</calendarEvent:EventDates></item>'))
   const result=await s.run({now,fetcher:async u=>{
     attempts.push(u)
     if(u===s.url){
       if(s.id==='havelock-news')return new Response('Unavailable',{status:503})
       if(s.id==='havelock-agendas')return new Response('<html>Error</html>')
       throw new DOMException('Timed out','TimeoutError')
     }
     return new Response(data)
   }})
   assert.deepEqual(attempts,[s.url,'https://nc-havelock.civicplus.com'+new URL(s.url).pathname+new URL(s.url).search])
   assert.equal(result[0].url,link)
   assert.deepEqual(result,await load(s.id,data))
 }
})
test('Empty primary Havelock channel is valid and a double failure is reported',async()=>{
 const source=lookup('havelock-alerts')
 let n=0
 assert.deepEqual(await source.run({now,fetcher:async()=>{n++;return new Response(channel())}}),[])
 assert.equal(n,1)
 await assert.rejects(source.run({now,fetcher:async()=>{n++;return new Response('Error',{status:503})}}),/HTTP 503/)
 assert.equal(n,3)
})
test('NWS accepts only local, active, actual public warnings and watches',async()=>{
 const events=[{status:'Test'},{scope:'Private'},{messageType:'Cancel'},{expires:date(-1)},{ends:date(-2)},{sent:date(20)},{geocode:{UGC:['NCC141']}}]
 const result=await load('nws',collection([...events.map(alert),alert({}),alert({event:'Flood Watch',messageType:'Update',geocode:{UGC:['NCZ194']},id:'nws-2'})]))
 assert.equal(result.length,2)
 assert.deepEqual(result.map(r=>r.priority),['breaking','urgent'])
 assert.equal(result[0].at,date(-5))
 assert.equal(result[0].url,'https://api.weather.gov/alerts/urn:oid:0123')
 assert.equal(result[0].auto,undefined)
 await assert.rejects(load('nws',collection([alert({expires:'invalid'})])),/Incomplete/)
})
test('County feed strips markup, deduplicates and keeps same-site links',async()=>{
 const first=item('<![CDATA[Boil-water advisory &amp; impact]]>','&lt;b&gt;New Bern&lt;/b&gt;<script>no()</script>','https://www.cravencountync.gov/alert?ID=7&amp;A=0')
 const result=await load('craven-alerts',channel(first+first+item('Evacuate now','','https://example.org/')+item('Advisory lifted','','/done')+item('Planned road closure','','/future')+item('Structure fire','','/old',date(-60*24*30))))
 assert.equal(result.length,4)
 assert.equal(result[0].title,'Boil-water advisory & impact')
 assert.equal(result[0].body,'New Bern')
 assert.equal(result[0].url,'https://www.cravencountync.gov/alert?ID=7&A=0')
 assert.equal(result[1].url,lookup('craven-alerts').url)
 assert.deepEqual(result.map(x=>x.priority),['urgent','breaking','today','tomorrow'])
})
test('Regional reporting is restricted to local references and flagged as a private lead',async()=>{
 const [x,...rest]=await load('witn',channel(item('Evacuate now in Craven County','Copy here')+item('Shooting in Charlotte','','/other')))
 assert.deepEqual(rest,[])
 assert.equal(x.priority,'urgent')
 assert.doesNotMatch(x.body,/Copy here/)
 assert.match(x.body,/confirm locally/)
})
test('CivicPlus calendar start times use Eastern time in January and July',async()=>{
 for(const [stamp,month,utc] of [['2027-01-02','January','23'],['2027-07-02','July','22']]){
   const data=channel('<item><title>Meeting</title><calendarEvent:EventDates>'+month+' 2, 2027</calendarEvent:EventDates><calendarEvent:EventTimes>06:00 PM - 08:00 PM</calendarEvent:EventTimes></item>')
   const [x]=await load('craven-calendar',data,Date.parse(stamp+'T19:00:00Z'))
   assert.equal(x.at,stamp+'T'+utc+':00:00.000Z')
   assert.equal(x.priority,'today')
 }
})
test('NOAA uses gauge-specific stage thresholds and rejects stale or missing readings',async()=>{
 const reading=(primary,validTime=date(-4))=>({lid:'BERN7',county:'Craven',status:{observed:{primaryUnit:'ft',primary,validTime}},flood:{categories:{action:{stage:3},minor:{stage:4},moderate:{stage:6},major:{stage:10}}}})
 const gauge=(n,t)=>load('river-bern7',reading(n,t))
 assert.deepEqual(await gauge(2),[])
 assert.equal((await gauge(3))[0].priority,'today')
 assert.equal((await gauge(4))[0].priority,'urgent')
 assert.equal((await gauge(8))[0].priority,'breaking')
 assert.equal((await gauge(7))[0].id,(await gauge(8))[0].id)
 await assert.rejects(gauge(10,date(-300)),/Stale/)
 await assert.rejects(gauge(-999),/unavailable/)
})
test('ReadyNC filters small totals, handles missing Craven rows and groups changing counts',async()=>{
 const table=r=>'<td>County</td><td># Outages</td><td>Wake</td><td>2,300</td>'+r+'<td>Statewide Outages</td>'
 const power=count=>load('power',table('<td>CRAVEN</td><td>'+count+'</td>'))
 assert.deepEqual(await load('power',table('')),[])
 assert.deepEqual(await power(99),[])
 assert.equal((await power(150))[0].priority,'today')
 assert.equal((await power('1,304'))[0].priority,'urgent')
 assert.deepEqual(await power(1302),await power('1,304'))
 await assert.rejects(power('Unknown'),/Unreadable/)
})
test('Structured event listing omits cancelled or distant events',async()=>{
 const event={name:'Park outing',url:'/event',startDate:date(600)}
 const listing={mainEntity:{itemListElement:[event,{...event,eventStatus:'EventCancelled',url:'/no'},{...event,startDate:date(3600),url:'/far'}].map(item=>({item}))}}
 const [x,...rest]=await load('visit','<script type="application/ld+json">'+JSON.stringify(listing)+'</script>')
 assert.equal(x.title,'Park outing')
 assert.equal(x.priority,'tomorrow')
 assert.deepEqual(rest,[])
})
test('USGS filters by magnitude, recency and distance from New Bern',async()=>{
 const quake=(id,mag,lon,age)=>({id,properties:{title:'Earthquake',mag,type:'earthquake',time:now-age*60000},geometry:{coordinates:[lon,35.108]}})
 const rows=await load('usgs',collection([quake('a',4,-77,15),quake('b',2,-77,15),quake('c',4,-80,20),quake('d',4,-77,90)]))
 assert.equal(rows.length,1)
 assert.equal(rows[0].priority,'urgent')
})

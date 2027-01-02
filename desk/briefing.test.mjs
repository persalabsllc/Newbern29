import test from 'node:test'
import assert from 'node:assert/strict'
import {compose,local,slots} from './briefing.mjs'

const now=Date.parse('2027-01-04T17:29Z'),min=60000,today='2027-01-04',tomorrow='2027-01-05'
const at=(minutes=0)=>now+minutes*min
const dayRow=(date,high)=>({date,high,low:37,summary:'Partly Cloudy',rain:10,sunrise:'7:16 AM',sunset:'5:09 PM'})
const agenda=()=>({
 asOf:now,today,tomorrow,
 weather:{updated:at(-25),now:{temp:46,summary:'Mostly Cloudy',wind:7,at:at(-25)},days:[dayRow(today,50),dayRow(tomorrow,58)]},
 health:['weather','forecast','nws','roads','power','visit','craven-calendar','craven-news'].map(id=>({id,at:now,ok:true})),
 alerts:[],services:[],traffic:[],events:[],
 sources:[{id:'schools',url:'https://www.cravenk12.org/district-calendar'},{id:'events',url:'https://visitnewbern.com/event-calendar/'}]
})
const report={date:today,title:'Crash on US 70',body:'Eastbound · NCDOT reports a crash at Main St. Check DriveNC for changes.',source:'NCDOT',category:'crash',at:at(-4),start:at(-7),end:at(60),lat:35.1,lon:-77.04,url:'https://www.drivenc.gov/Event/Incidents/2147?lang=en'}
const alert={date:today,title:'Flood Warning issued by National Weather Service',category:'weather',at:at(-4),expires:at(75),url:'https://api.weather.gov/alerts/urn:oid:2.49.0.1.abcd.1.1'}
const event={date:today,title:'Music by the river',body:'Union Point Park',at:at(90),category:'event',url:'https://visitnewbern.com/event-calendar/e/music/'}
const power={date:today,title:'Craven County · 1000+ reported power outages',at:null,observedAt:at(-16),url:'https://www.readync.gov/stay-informed/power-outages',category:'power'}
function check(result,mid=false){
 assert.ok(!result.hold&&!result.skip,JSON.stringify([result.hold,result.skip]))
 const count=result.script.split(/\s+/).length
 assert.ok(count>=(mid?70:125)&&count<=(mid?124:190),'word count '+count)
 assert.equal(result.script,result.scenes.map(s=>s.voice).join('\n\n'))
 for(const s of result.scenes){
   assert.ok(s.headline.length<=78&&s.detail.length<=110)
   assert.ok(s.label&&s.voice&&s.source)
   assert.match(s.url,/^https:\/\//)
 }
 assert.match(result.script,/New Bern 29 TV\.$/)
}

test('Slots follow local Eastern time in winter, summer and at midnight',()=>{
 assert.deepEqual(slots.map(x=>x.time),['06:29','12:29','19:29'])
 assert.deepEqual(local(now),{date:today,minutes:749})
 assert.deepEqual(local(Date.parse('2027-06-12T10:29Z')),{date:'2027-06-12',minutes:389})
 assert.deepEqual(local(Date.parse('2027-01-05T00:29Z')),{date:today,minutes:1169})
 assert.deepEqual(local(Date.parse('2027-01-05T05:00Z')),{date:tomorrow,minutes:0})
 assert.throws(()=>compose('invalid',agenda(),now),RangeError)
})
test('Morning attributes observations and upcoming events without inventing school status',()=>{
 const d=agenda()
 d.events.push(event,{...event,title:'Cancelled show'},{...event,title:'Past event',at:at(-5)})
 const r=compose('morning',d,now)
 check(r)
 assert.match(r.script,/Monday, January 4/)
 assert.match(r.script,/National Weather Service/)
 assert.match(r.script,/Music by the river/)
 assert.doesNotMatch(r.script,/Cancelled|Past event|schools? (?:open|closed|delayed)/i)
})
test('Midday skips quiet days and old or expired notices unless forced',()=>{
 const d=agenda()
 d.alerts=[{...alert,at:at(-370)},{...alert,expires:at(-1)}]
 d.services=[{...power,observedAt:null}]
 d.traffic=[{...report,at:at(-16)}]
 assert.ok(compose('midday',d,now).skip)
 const r=compose('midday',d,now,true)
 check(r,true)
 assert.doesNotMatch(r.script,/Flood Warning|outages|crash/)
})
test('New verified warnings, traffic and significant outages independently trigger midday',()=>{
 for(const [name,x,pattern] of [['traffic',report,/crash on U\.S\. 70/],['alerts',alert,/Flood Warning/],['services',power,/at least 1000 power outages/]]){
   const d=agenda()
   d[name]=[x]
   const r=compose('midday',d,now)
   check(r,true)
   assert.match(r.script,pattern)
   if(name==='traffic')assert.equal(r.scenes[1].lat,35.1)
 }
})
test('Tomorrow excludes current observations and incidents while including applicable plans',()=>{
 const d=agenda()
 d.alerts=[alert];d.services=[power]
 d.traffic=[report,{...report,title:'Planned work or event on US 17',category:'planned',end:at(1440)}]
 d.events=[event,{...event,title:'Science day',at:at(1440),date:tomorrow}]
 const r=compose('evening',d,now)
 check(r)
 assert.match(r.script,/Tuesday, January 5/)
 assert.match(r.script,/58 degrees/)
 assert.match(r.script,/Science day/)
 assert.match(r.script,/U\.S\. 17/)
 assert.doesNotMatch(r.script,/Music by the river|Flood Warning|airport|46 degrees|power outages|US 70|crash/)
})
test('Force does not override stale guide, missing weather, insufficient facts or untrusted links',()=>{
 const d=agenda()
 assert.ok(compose('morning',{...d,asOf:at(-8)},now,true).hold)
 assert.ok(compose('morning',{...d,weather:null},now,true).hold)
 assert.ok(compose('midday',{...d,weather:null},now,true).hold)
 const stale={...d,weather:{...d.weather,updated:at(-1441)}}
 assert.ok(compose('evening',stale,now,true).hold)
 d.alerts=[{...alert,url:'https://api.weather.gov.example.com/alert'}]
 d.events=[{...event,title:'INTERNAL event title',url:'https://visitnewbern.com.example.org/news'}]
 assert.ok(compose('midday',d,now).skip)
 assert.doesNotMatch(JSON.stringify(compose('morning',d,now)),/INTERNAL|example\./)
})
test('A quiet Sunday uses forecast, calculated daylight and travel resources without making live claims',()=>{
 const d=agenda(),dt=Date.parse('2027-01-03T00:29Z')
 d.today='2027-01-02';d.tomorrow='2027-01-03';d.asOf=dt
 d.weather.days=[dayRow(d.tomorrow,47)]
 d.weather.updated=dt
 d.health=[{id:'forecast',ok:true,at:dt},{id:'roads',ok:false,at:null}]
 d.sources.push({id:'traffic',url:'https://drivenc.gov/'})
 const r=compose('evening',d,dt)
 check(r)
 assert.match(r.script,/Sunday, January 3/)
 assert.match(r.script,/9 hours and 53 minutes/)
 assert.match(r.script,/five one one/)
 assert.doesNotMatch(r.script,/no closures|all clear|no outages|school/i)
})

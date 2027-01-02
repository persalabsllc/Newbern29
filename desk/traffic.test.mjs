import test from 'node:test'
import assert from 'node:assert/strict'
import {traffic, parseTraffic, verifyTraffic,trafficUrl} from './traffic.mjs'
const now=Date.parse('2027-01-02T19:05:00Z')
const min=60000
const incident={
  Id:1000000, CountyName:'Craven', EventType:'accidentsAndIncidents', EventSubType:'Crash', Reason:'', Detour:'', EventName:'',
  Condition:'Open', LanesAffected:'Shoulder blocked.', IsFullClosure:'false', Road:'US-70', Direction:'Westbound',
  Location:'The right shoulder is closed on US 70 Westbound at Carolina Pines Blvd in Craven County due to crash. ID 27010200011.',
  Latitude:34.95, Longitude:-76.95, StartDateTime:now-3*min, LastUpdateDateTime:now-4*min, EndDateTime:null,
  DriveNCLink:'https://www.drivenc.gov/Event/Incidents/1000000?lang=en'
}
const closure={...incident,Condition:'Closed',LanesAffected:'All lanes closed.',IsFullClosure:'true',EventType:'closures',
  EventSubType:'Flooding',Direction:'Unknown',Location:'US-70 Eastbound CLOSED at Exit 416 in Craven County due to flooding. ID 27010200090.'}
const parse=(overrides={},base=incident)=>parseTraffic({...base,...overrides},now)
const fakePage = (description=incident.Location,comment='') =>
  '<meta property="og:description" content="'+description+'" /><td>'+description+'</td><td>'+comment+'</td><th scope="row">Last Updated</th><td>Jan 2 2027, 2:01 PM</td>'
const feed=(rows,html,age=1)=>async (url)=>{
  if(url===trafficUrl) return new Response(JSON.stringify({features:rows.map(attributes=>({attributes}))}),{
    headers:age===null?{}:{'last-modified':new Date(now-age*min).toUTCString()}
  })
  if(html instanceof Error) throw html
  return new Response(html??fakePage())
}
test('Craven crash uses UTC, permits slightly early update time and avoids equating shoulder with full closure', async()=>{
  const list=await traffic({now,fetcher:feed([incident])})
  assert.equal(list.upstreamAt,'2027-01-02T19:04:00.000Z')
  assert.equal(list.length,1)
  const item=list[0]
  assert.equal(item.at,'2027-01-02T19:01:00.000Z')
  assert.equal(item.id,'atms-27010200011')
  assert.equal(item.kind,'crash')
  assert.equal(item.road,'US 70')
  assert.equal(item.location,'at Carolina Pines Blvd')
  assert.equal(item.direction,'Westbound')
  assert.equal(item.closed,false)
  assert.equal(item.auto,true)
  assert.equal(item.active,true)
  assert.equal(item.resolved,false)
  assert.equal(item.priority,'urgent')
})
test('known unplanned full closure, freeway direction extracted from matching road phrase', async()=>{
  const [item]=await traffic({now,fetcher:feed([closure],fakePage(closure.Location))})
  assert.equal(item.location,'at Exit 416')
  assert.equal(item.direction,'Eastbound')
  assert.equal(item.closed,true)
  assert.equal(item.auto,true)
  assert.equal(item.priority,'breaking')
  assert.equal(item.kind,'closure')
  assert.equal(parse({Location:'All lanes are closed on US 70 Westbound past Exit 417A in Craven County due to crash. ID 27010200011.',EventSubType:'Crash'},closure).kind,'crash')
})
test('road and cross-street must match a specific expected agency pattern',()=>{
  assert.equal(parse({Location:'Use caution on US-70 in both directions near Wetherington Farm Rd in Craven County due to crash. ID 27010200011.',Direction:'Unknown'}).auto,true)
  assert.equal(parse({Location:'Flooding on US 70 Both Directions in Craven County from Williams Rd to  Old Cherry Point Rd. All lanes closed. Id: 7788'},closure).location,'from Williams Rd to Old Cherry Point Rd')
  for(const location of [
    incident.Location.replace('US 70','US 17'),incident.Location.replace('Westbound','Eastbound'),
    incident.Location.replace('Carolina Pines Blvd','unknown'),incident.Location.replace('Carolina Pines Blvd','123 Pine Dr'),
    incident.Location.replace('Carolina Pines Blvd','https://fake.invalid'),incident.Location.replace('Craven County','Jones County'),
    'Crash in Craven County. All lanes are closed on NC 43 Northbound from River Rd. ID 26121600028.'
  ])assert.equal(parse({Location:location}).auto,false,location)
})
test('sensitive details, drills, plans, bad links, contradictions and stale events cannot qualify',()=>{
  for (const row of [
    {Reason:'possible injuries'},{Reason:'TEST DRILL'},{EventName:'exercise'},{Reason:'Fatal crash'},{Reason:'No crash at this location'},
    {Reason:'medical assistance'},{Detour:'police activity'},{Reason:'traffic reopened'},{Reason:'scheduled maintenance'},
    {EventSubType:'Reported Incident'},{IsFullClosure:'true'},{Condition:'Closed'},{LanesAffected:'All lanes closed'},
    {DriveNCLink:'https://www.drivenc.gov.evil.invalid/'},{LastUpdateDateTime:now-16*min},{StartDateTime:now-21*min},
    {LastUpdateDateTime:now+3*min},{StartDateTime:now+min},{EndDateTime:now+30000},
    {Latitude:0},{Longitude:0},{Latitude:null},{CountyName:'Craven, Jones'}
  ])assert.equal(parse(row).auto,false,JSON.stringify(row))
  assert.equal(parse({CountyName:'Jones'}),null)
  assert.equal(parse({EndDateTime:now}),null)
  assert.equal(parse({EventSubType:'construction', StartDateTime:now+24*60*min},closure).priority,'tomorrow')
  assert.equal(parse({EventSubType:'construction'},closure).auto,false)
})
test('incomplete or stale feed fails distinctly from a successful empty query',async()=>{
  assert.equal((await traffic({now,fetcher:feed([])})).length,0)
  for(const fetcher of [
    feed([],null,16),feed([{CountyName:'Craven'}]),async()=>new Response('Bad gateway',{status:502}),
    async()=>new Response('not json'), async()=>Response.json({error:{code:400}}),
    async()=>Response.json({features:[],exceededTransferLimit:true}),async()=>Response.json({message:'retired'})
  ]) await assert.rejects(traffic({now,fetcher}))
})
test('detail mismatch, missing item, inaccessible detail, missing mirror timestamp or resolved text queues for review',async()=>{
  for(const fetcher of [feed([incident],'Item Not Found'),feed([incident],fakePage(closure.Location)),
    feed([incident],new Error('network down')),feed([incident],fakePage(),null),
    feed([incident],fakePage(incident.Location,'Road reopened')),feed([incident],fakePage(incident.Location,'injury'))]) {
    const list=await traffic({now,fetcher})
    assert.equal(list.length,1)
    assert.equal(list[0].auto,false)
    assert.equal(list[0].resolved,false)
  }
})
test('duplicates collapse by bulletin ID and contradictory duplicate rows are held',async()=>{
  const alt={...incident,Id:1000001,DriveNCLink:incident.DriveNCLink.replace('1000000','1000001')}
  for (const second of [alt,{...alt,Reason:'fatal'},{...alt,Location:incident.Location.replace('Carolina Pines Blvd','Pender St')}]) {
    const list=await traffic({now,fetcher:feed([incident,second])})
    assert.equal(list.length,1)
    assert.equal(list[0].auto,second===alt)
  }
})
test('recheck refuses stale queued notices or off-domain URLs before fetching',async()=>{
  const item=parse()
  const fetcher=()=>{throw Error('must never request this')}
  assert.equal(await verifyTraffic({...item,url:'https://fake.invalid'},{now,fetcher}),false)
  assert.equal(await verifyTraffic(item,{now:now+25*min,fetcher}),false)
})

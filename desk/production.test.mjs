import test from 'node:test';
import assert from 'node:assert/strict';
import {run,plan,stillCurrent} from './production.mjs';
import {change,defaults,guide,init,minute,studioAction} from './studio.mjs';
import {range} from './media.mjs';
const am=Date.parse('2027-01-04T11:29Z'),noon=am+360*minute,pm=am+780*minute;
const day=async({now})=>{
 const dates=['2027-01-04','2027-01-05'];
 return {asOf:now,today:dates[0],tomorrow:dates[1],weather:{updated:now-40000,now:{temp:30,at:now,summary:'Clear',wind:2},days:dates.map(date=>({high:48,low:32,summary:'Sunny',rain:10,date,sunrise:'7:16 AM',sunset:'5:08 PM'}))},
   health:['weather','forecast','roads','nws','visit'].map(id=>({id,at:now,ok:true})),
   traffic:[],alerts:[],events:[],services:[],sources:[{id:'schools',url:'https://www.cravenk12.org/district-calendar'},{id:'events',url:'https://visitnewbern.com/event-calendar/'}]}
};
function fixture(first=false){
 const state={settings:{facebook:{id:'123',token:'dummy-secret',enabled:true,since:am-600000}},control:first?null:{...init(),started:am-700000}};
 const mediaData={},revs={},claims=new Set(),calls=[];
 const db={async read(k){return {val:structuredClone(state[k]),etag:revs[k]||null}},async write(k,v,etag){
  if((revs[k]||null)!==etag)throw Error('Race');
  state[k]=structuredClone(v);revs[k]=(revs[k]||0)+1
 },async claim(k){if(claims.has(k))return false;claims.add(k);return true}};
 const media={save:async(j,b)=>{mediaData[j.id]=b},read:async j=>mediaData[j.id]};
 const tick=(now,extra={})=>run({db,now,clock:()=>now,collect:day,render:async()=>({bytes:Buffer.from('private-test'),audio:true,duration:76}),graphic:async()=>Buffer.from('jpg'),media,
   send:async m=>{assert.equal(await m.allowPublish(),true);calls.push(m);return 'post-id'},...extra});
 const op=(args,t=am-10*minute)=>studioAction(args,state.settings,db,t);
 return {tick,state,op,calls,db,claims}
}
test('commissioning rehearsal cannot leave private studio or disclose storage or credentials',async()=>{
 const f=fixture(true);
 const r=await f.tick(am-90*minute);
 assert.equal(r.readback,true);assert.equal(r.outcome,'ready');
 const view=await f.op({op:'read'});
 assert.equal(view.jobs[0].rehearsal,true);
 assert.doesNotMatch(JSON.stringify(view),/dummy-secret|post-id|guard/);
 await assert.rejects(()=>f.op({op:'publish',web:true,facebook:true,id:view.jobs[0].id}),/private draft/);
 assert.deepEqual(guide(f.state.control,am),{edition:null,updates:[]});
 assert.equal(f.calls.length,0)
});
test('all three Eastern jobs, ordinary noon skips, Vercel duplicate ticks publish once',async()=>{
 const f=fixture();
 for(const due of [am,noon,pm]){
  const work=await f.tick(due-4*minute);
  assert.equal(work.outcome,due===noon?'skipped':'scheduled');
  const before=f.calls.length;
  await f.tick(due-minute);assert.equal(f.calls.length,before);
  await Promise.allSettled([f.tick(due),f.tick(due)]);
  await f.tick(due+minute);
  assert.equal(f.calls.length,before+(due===noon?0:1));
  if(due!==noon){
   const page=guide(f.state.control,due);
   assert.equal(page.edition.slot,due===am?'morning':'evening');
   assert.ok(page.edition.videoUrl.startsWith('/api/media?id='));
   assert.equal(f.state.control.jobs[0].status,'published');
   assert.equal(f.calls.at(-1).video.toString(),'private-test');
   assert.doesNotMatch(JSON.stringify(page),/post-id|guard|rehearsal|fbAt/)
  }
 }
 assert.equal(f.claims.size,2)
});
test('midday developing update is held when authoritative source withdraws it before dispatch',async()=>{
 const f=fixture();
 await f.tick(noon-4*minute,{collect:async opt=>{
  const d=await day(opt);
  d.alerts.push({title:'Flood Warning issued by National Weather Service',category:'weather',date:d.today,at:opt.now-10*minute,expires:noon+90*minute,url:'https://api.weather.gov/alerts/urn:oid:2.49.0.1.abcd.1'});
  return d
 }});
 assert.equal(f.state.control.jobs[0].status,'scheduled');
 const r=await f.tick(noon);
 assert.equal(r.outcome,'held');assert.equal(f.calls.length,0);assert.equal(guide(f.state.control,noon).edition,null)
});
test('manual newsroom creation stays private until approved and channels stay independent',async()=>{
 const f=fixture(),now=pm-15*minute;
 for(const kind of ['text','graphic','video']){
  const v=await f.op({op:'create',title:'Local test',script:'Only local test copy',kind},now);
  const id=v.jobs[0].id;
  await f.tick(now);assert.equal(f.state.control.jobs[0].status,'ready');
  assert.doesNotMatch(JSON.stringify(guide(f.state.control,now)),new RegExp(id));
  await f.op({op:'publish',id,web:kind!=='video',facebook:kind!=='text'},now);
  await f.tick(now+minute);
  assert.equal(f.state.control.jobs[0].status,'published');
  await assert.rejects(()=>f.op({op:'publish',id,web:true},now),/ready/);
 }
 assert.equal(f.calls.length,2);
 assert.ok(f.calls[0].image);assert.ok(f.calls[1].video);
 const page=guide(f.state.control,now+minute);
 assert.equal(page.edition,null);assert.equal(page.updates.length,2);assert.ok(page.updates.some(j=>j.imageUrl))
});
test('a paused or reconnected Page cannot inherit a pending edition',async()=>{
 const f=fixture();
 await f.tick(am-4*minute);
 f.state.settings.facebook.since=am-2*minute;
 const r=await f.tick(am);assert.equal(r.outcome,'held');assert.equal(r.web,true);assert.equal(f.calls.length,0)
});
test('cancelling while rendering and pausing a slot prevent the due publication',async()=>{
 const f=fixture();
 await f.tick(am-3*minute,{render:async j=>{await f.op({op:'cancel',id:j.id},am-2*minute);return {bytes:Buffer.from('no')}}});
 await f.tick(am);assert.equal(f.state.control.jobs[0].status,'cancelled');
 await f.op({op:'settings',settings:{...defaults,evening:false}});
 await f.tick(pm-4*minute);await f.tick(pm);
 assert.equal(f.state.control.jobs.length,1);assert.equal(f.calls.length,0)
});
test('an ambiguous Facebook response leaves web live and never retries the Page',async()=>{
 const f=fixture();
 await f.tick(pm-4*minute);
 const r=await f.tick(pm,{send:async()=>{throw Object.assign(Error(),{code:'ambiguous'})}});
 assert.equal(r.outcome,'check');assert.equal(r.web,true);
 await f.tick(pm+minute);assert.equal(f.calls.length,0);assert.equal(f.claims.size,1)
});
test('invalid manual graphics and destinations are rejected, media supports Safari ranges',()=>{
 assert.throws(()=>change({}, {op:'create',kind:'graphic',title:'Map',script:'Test',lat:1,lon:2},{},am));
 assert.throws(()=>change({}, {op:'settings',settings:{web:'true'}},{},am));
 assert.deepEqual(range('bytes=0-1',100),[0,1]);
 assert.deepEqual(range('bytes=-10',100),[90,99]);
 assert.deepEqual(range('bytes=90-',100),[90,99]);
 assert.equal(range('bytes=0-1,4-5',100),null);assert.equal(range('bytes=100-',100),null)
})

test('changed forecast holds both channels before a scheduled public dispatch',async()=>{
 const f=fixture();
 await f.tick(pm-4*minute);
 const r=await f.tick(pm,{collect:async opt=>{
   const d=await day(opt);d.weather.days[1].high+=5;return d
 }});
 assert.equal(r.outcome,'held');assert.equal(r.facebook,false);assert.equal(r.web,false);
 assert.equal(f.calls.length,0)
});
test('previous public editions are available without private or unpublished jobs',()=>{
 const videos=['morning','evening','draft'].map((id,i)=>({id,title:id,kind:'video',created:am+i,size:321,webAt:i===2?null:am+i}));
 const result=guide({jobs:videos},am+10);
 assert.equal(result.edition.id,'evening');assert.equal(result.edition.previous[0].id,'morning');
 assert.doesNotMatch(JSON.stringify(result),/draft/)
});

test('the broadcast read expands dates, times and local road references',async()=>{
 const {normalize}=await import('./video.mjs');
 assert.equal(normalize('January 3 at 7:16 AM'),'January third at 7 16 in the morning');
 assert.equal(normalize('June 21 at 12:00 PM'),'June twenty-first at noon');
 assert.equal(normalize('5:08 PM'),'5 oh 8 in the evening');
 assert.equal(normalize('DriveNC lists State Road 1155.'),'Drive N C lists State Road 11, 55.');
 assert.equal(normalize('newbern29.com/today'),'New Bern twenty nine dot com slash today')
});

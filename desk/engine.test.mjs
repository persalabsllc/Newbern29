import test from 'node:test';
import assert from 'node:assert/strict';
import {merge,draft,canPost} from './engine.mjs';
import {scan} from './monitor.mjs';
const now=Date.now();
const iso=ms=>new Date(ms).toISOString();
const report={id:'agency-123',title:'Crash',body:'Never copy this narrative',at:iso(now-60000),upstreamAt:iso(now-60000),start:iso(now-120000),active:true,auto:true,kind:'crash',closed:false,road:'US 70',direction:'Westbound',location:'at Airport Rd',priority:'urgent',url:'https://drivenc.gov/'};
const cfg={facebook:{enabled:true,since:now-600000,id:'123',token:'mock'},devices:[{id:'phone',sub:{}}]};
const source={id:'roads',url:'https://drivenc.gov/',label:'NCDOT',interval:1};
const run=(st,items,opt=cfg,t=now,src=source)=>merge(st,[{source:src,items}],t,opt);
test('create a silent baseline and suppress replays',()=>{
 const st={};
 assert.deepEqual(run(st,[report]),{pending:[],alerts:[]});
 assert.equal(run(st,[report],cfg,now+60000).pending.length,0);
 assert.equal(st.pushes.length,0);
});
test('confirmed road notice produces one local templated post and phone alert',()=>{
 const st={};run(st,[],cfg,now-60000);
 const r=run(st,[report]);assert.equal(r.pending.length,1);assert.equal(st.pushes.length,1);
 assert.match(st.posts[0].message,/NCDOT reports a crash on US 70 Westbound at Airport Rd/);
 assert.doesNotMatch(st.posts[0].message,/narrative/);
 assert.equal(run(st,[{...report,id:'event2'}],cfg,now+60000).pending.length,0);
 assert.equal(run(st,[report],cfg,now+120000).pending.length,0);
});
test('stale, planned, sensitive, invalid or ended items cannot auto publish',()=>{
 for(const patch of [{at:iso(now-21*60000)},{kind:'planned'},{active:false},{auto:false},{end:iso(now-1)},{location:'at Injured Dr'},{location:''},{upstreamAt:null},{start:iso(now+120000)},{resolved:true},{kind:'closure'}])assert.equal(canPost({...report,...patch},now),false);
 assert.equal(canPost({...report,closed:true,kind:'closure'},now),true);
 assert.equal(draft({...report,road:'US 70\nget out'}),'');
});
test('other sources cannot publish even if the payload resembles official traffic',()=>{
 const st={};const src={...source,id:'tips'};run(st,[],cfg,now-60000,src);
 assert.equal(run(st,[report],cfg,now,src).pending.length,0);assert.equal(st.pushes.length,1);
});
test('connecting a page never backfills an earlier notice',()=>{
 const st={};run(st,[],{},now-60000);run(st,[report],{});
 assert.equal(run(st,[report],{facebook:{enabled:true,since:now+10}},now+60000).pending.length,0);
});
function dbMock(){
 const st={};run(st,[],cfg,now-60000);
 const data={feed:st,settings:structuredClone(cfg)},rev={feed:1,settings:1},ids=new Set();
 return {data,read:async n=>({val:structuredClone(data[n]),etag:rev[n]}),write:async(n,v,r)=>{if(rev[n]!==r)throw Error('collision');data[n]=structuredClone(v);return ++rev[n]},claim:async id=>{if(ids.has(id))return false;ids.add(id);return true}};
}
test('failed preflight holds a post and notification still runs',async()=>{
 const db=dbMock();let sent=0,phone=0;
 process.env.DESK_WEBPUSH='{}';
 await scan({db,definitions:[{...source,run:async()=>[report]}],verify:async()=>false,send:async()=>{sent++},notify:async()=>{phone++}});
 assert.equal(sent,0);assert.ok(phone);assert.equal(db.data.feed.posts[0].status,'held');
});
test('concurrent scans reserve once and do not resend on ambiguous responses',async()=>{
 for(const err of [false,true]){
  const db=dbMock();db.data.settings.devices=[];let sent=0;
  const start=()=>scan({db,definitions:[{...source,run:async()=>[report]}],verify:async()=>true,send:async()=>{sent++;if(err)throw Object.assign(Error(),{code:'ambiguous'});return '123_987'}});
  await Promise.allSettled([start(),start()]);await start();
  assert.equal(sent,1);assert.equal(db.data.feed.posts[0].status,err?'check':'sent');
 }
});
test('notify the editor once when a sent notice disappears twice, never claim reopening',()=>{
 const st={};run(st,[],cfg,now-60000);run(st,[report]);
 st.posts[0].status='sent';
 assert.equal(run(st,[],cfg,now+60000).alerts.length,0);
 const second=run(st,[],cfg,now+120000);
 assert.match(second.alerts[0].body,/Verify conditions/);assert.equal(second.pending.length,0);
 assert.equal(run(st,[],cfg,now+180000).alerts.length,0);
});
test('a slow noncritical source cannot block delivery',async()=>{
 const db=dbMock();let release,notified=false,expired=false;
 const late=new Promise(r=>release=r);const timeout=setTimeout(()=>{expired=true;release([])},1500);
 process.env.DESK_WEBPUSH='{}';
 try{
   const res=await scan({db,definitions:[{...source,run:async()=>[report]},{...source,id:'other',run:()=>late}],verify:async()=>true,send:async()=>'123_987',notify:async()=>{notified=!expired;release([])}});
   assert.equal(res.deliveryErrors,0);assert.ok(notified);assert.equal(res.checked,2);
   assert.ok(db.data.feed.feeds.other.ok);
 }finally{clearTimeout(timeout)}
});
test('daily read-only Page check pauses on wrong Page or revoked access only',async()=>{
 for(const result of ['healthy','auth','wrong','unavailable']){
  const db=dbMock();let called=0;const calls=[];
  const checkPage=async()=>{called++;if(['auth','unavailable'].includes(result))throw Object.assign(Error(),{code:result});return {id:result==='wrong'?'other':'123'}};
  const job=async time=>scan({db,definitions:[],now:time,checkPage,send:async()=>calls.push('post'),notify:async()=>calls.push('push')});
  const lost=['wrong','auth'].includes(result);
  await job(now);assert.equal(db.data.settings.facebook.enabled,!lost);
  assert.equal(db.data.feed.pushes.length,lost?1:0);
  assert.equal(db.data.feed.pageCheck.ok,result==='healthy'?now:null);
  await job(now+60000);assert.equal(called,1);
  assert.deepEqual(calls,lost?['push']:[]);
 }
});
test('a delayed feed immediately holds publication and does not repeatedly page the editor',()=>{
 const st={};run(st,[]);const bad={source,error:'NCDOT update delayed. Posting held.'};
 for(let i=1;i<=12;i++){
   const z=merge(st,[bad],now+i*60000,cfg);
   assert.equal(z.alerts.length,i===10?1:0);assert.equal(z.pending.length,0);
   assert.match(st.feeds.roads.error,/Posting held/);
 }
 assert.equal(run(st,[],cfg,now+13*60000).alerts.length,1)
});

test('the traffic dispatch supplies verified fields to the graphic and falls back before any upload only',async()=>{
 for(const failed of [false,true]){
  const db=dbMock();db.data.settings.devices=[];
  const item={...report,lat:35.11,lon:-77.04}, calls=[],image=Buffer.from('jpeg fixture');
  let fields;
  const render=async input=>{fields=input;if(failed)throw Error('missing fonts');return image};
  const send=async data=>{calls.push(data);return '123_987'};
  await scan({db,definitions:[{...source,run:async()=>[item]}],render,verify:async()=>true,send});
  assert.equal(fields.road,item.road);
  assert.equal(fields.at,Date.parse(item.at));
  assert.equal(fields.lat,item.lat);
  assert.equal(fields.lon,item.lon);
  assert.equal(fields.source,'NCDOT / DriveNC');
  assert.equal('body' in fields,false);
  assert.equal(calls.length,1);
  assert.equal(calls[0].image,failed?undefined:image);
  assert.equal(calls[0].message,draft(item));
  assert.equal(db.data.feed.posts[0].status,'sent');
  assert.equal(db.data.feed.posts[0].media,failed?'text':'image');
 }
});
test('pausing the Page while a graphic renders prevents publication',async()=>{
 const db=dbMock();db.data.settings.devices=[];
 let sent=0;
 const render=async()=>{db.data.settings.facebook.enabled=false;return Buffer.from('jpeg fixture')};
 await scan({db,definitions:[{...source,run:async()=>[report]}],render,verify:async()=>true,send:async()=>sent++});
 assert.equal(sent,0);
 assert.equal(db.data.feed.posts[0].status,'held');
});

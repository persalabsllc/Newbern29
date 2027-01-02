import test from 'node:test';
import assert from 'node:assert/strict';
import handler,{cravenAlerts,newBernHours,product} from '../api/radar.js';

const now=Date.parse('2027-01-02T14:30Z');
const time=n=>new Date(now+n*60000).toISOString();
const gif=Buffer.alloc(1200);
gif.write('GIF89a');gif.writeUInt16LE(600,6);gif.writeUInt16LE(550,8);gif[gif.length-1]=59;
const picture=(body=gif,type='image/gif',age=4)=>new Response(body,{
  headers:{'content-type':type,'last-modified':new Date(now-age*60000).toUTCString()}
});
const warning={event:'Local warning',headline:'Test bulletin',areaDesc:'Northern Craven',instruction:'Check the official bulletin.',
  description:'An example.\nAnother line.',senderName:'NWS',sent:time(-3),expires:time(50),
  status:'Actual',scope:'Public',messageType:'Alert',geocode:{UGC:['NCZ193']}};
const alerts=(...properties)=>({type:'FeatureCollection',updated:time(-1),features:properties.map(properties=>({properties}))});
const period={temperature:44,temperatureUnit:'F',shortForecast:'Mostly Sunny',startTime:time(-30),endTime:time(30),
  windSpeed:'8 mph',windDirection:'NE',probabilityOfPrecipitation:{value:0}};
const hours=(...periods)=>({properties:{units:'us',updateTime:time(-120),periods}});

test('returns unchanged, recent KMHX images from the two fixed NOAA products only',async()=>{
  for(const view of ['still','loop']){
    const r=await product(view,{now,fetcher:async(url,options)=>{
      assert.equal(url,'https://radar.weather.gov/ridge/standard/KMHX_'+(view==='still'?'0':'loop')+'.gif');
      assert.equal(options.redirect,'error');
      return picture();
    }});
    assert.ok(r.bytes.equals(gif));
    assert.equal(r.updated,Date.parse(time(-4)));
  }
  await assert.rejects(product('https://example.com',{now,fetcher:()=>assert.fail('unexpected fetch')}),/unavailable/);
});
test('rejects stale images, future dates, invalid content and oversized responses',async()=>{
  for(const bad of [
    picture(gif,'text/html'),picture(gif,'image/gif',21),picture(gif,'image/gif',-6),
    picture(Buffer.alloc(1200)),picture(gif.subarray(0,-1)),picture(Buffer.alloc(510000)),
    new Response(gif,{headers:{'Content-Type':'image/gif'}})
  ])await assert.rejects(product('still',{now,fetcher:async()=>bad}),/unavailable/);
});
test('only displays actual, public Craven bulletins that are still valid, with complete official text',()=>{
  const other={...warning,areaDesc:'New Hanover',geocode:{UGC:['NCZ107']}};
  const d=alerts(warning,other,{...warning,status:'Test'},{...warning,scope:'Private'},{...warning,messageType:'Cancel'},
    {...warning,expires:time(-1)},{...warning,ends:time(-1)});
  const items=cravenAlerts(d,now).alerts;
  assert.equal(items.length,1);
  assert.equal(items[0].description,warning.description);
  assert.equal(items[0].instruction,warning.instruction);
  const change={...warning,geocode:{UGC:['NCC049']},messageType:'Update',ends:time(7)};
  assert.equal(cravenAlerts(alerts(change),now).alerts[0].ends,Date.parse(time(7)));
});
test('a malformed or stale feed never becomes a no-alerts statement',()=>{
  for(const data of [{},alerts({}),alerts({...warning,description:null}),{...alerts(),updated:time(-7)}])
    assert.throws(()=>cravenAlerts(data,now));
  assert.deepEqual(cravenAlerts(alerts(),now).alerts,[]);
});
test('hourly data preserves zero precipitation, drops expired hours and enforces Fahrenheit and freshness',()=>{
  const result=newBernHours(hours({...period,startTime:time(-90),endTime:time(-30)},period),now);
  assert.equal(result.hours.length,1);
  assert.equal(result.hours[0].rain,0);
  assert.equal(result.hours[0].wind,'NE 8 mph');
  assert.equal(newBernHours(hours({...period,probabilityOfPrecipitation:null}),now).hours[0].rain,null);
  for(const bad of [{temperatureUnit:'C'},{temperature:null},{endTime:time(90)}])
    assert.throws(()=>newBernHours(hours({...period,...bad}),now));
  const stale=hours(period);stale.properties.updateTime=time(-800);
  assert.throws(()=>newBernHours(stale,now));
});
test('station API rejects non-read requests, arbitrary query keys and redirects and never caches errors',async t=>{
  const fetcher=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:302}));
  for(const [method,suffix,status] of [['POST','',405],['GET','?url=https://example.com',400],['GET','?view=other',400],
    ['GET','?view=still&view=loop',400],['HEAD','?view=alerts',503]]){
    const r={setHeader(k,v){this[k]=v},status(n){this.code=n;return this},end(){}};
    await handler({method,url:'/api/radar'+suffix},r);
    assert.equal(r.code,status);assert.equal(r['Cache-Control'],'no-store');
  }
  assert.equal(fetcher.mock.callCount(),1);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import weather from '../api/weather.js';

async function run(t, upstream, method = 'GET') {
  const response = {
    headers: {},
    setHeader(key,value) { this.headers[key] = value; },
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; },
    end() {}
  };
  const mock = t.mock.method(globalThis, 'fetch', async (url) => {
    const data = upstream(url);
    if (data == null) return new Response(null,{status:503});
    return typeof data === 'string' ? new Response(data) : Response.json(data);
  });
  await weather({method},response);
  response.calls = mock.mock.callCount();
  return response;
}

const observation = (time = new Date().toISOString()) => ({properties:{
  timestamp:time, textDescription:'Fog/Mist', temperature:{value:10}, windSpeed:{value:0}, relativeHumidity:{value:84}
}});

test('serves current conditions and pairs daytime and night forecast periods',async t=>{
  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format();
  const days = {properties:{units:'us',updateTime:new Date().toISOString(),periods:[
    {startTime:today+'T12:00:00-05:00',isDaytime:true,temperature:62,shortForecast:'Sunny'},
    {startTime:today+'T19:00:00-05:00',isDaytime:false,temperature:40,shortForecast:'Clear'}
  ]}};
  const r = await run(t,url=>url.endsWith('latest') ? observation() : days);
  assert.equal(r.calls,2);
  assert.equal(r.code,200);
  assert.equal(r.data.current.temp,50);
  assert.equal(r.data.current.icon,'fog');
  assert.equal(r.data.current.wind,0);
  assert.deepEqual(r.data.days,[{date:today,high:62,low:40,condition:'Sunny',icon:'sun',rain:null}]);
});

test('keeps the alternate observation when forecast services are down',async t=>{
  const xml = '<station_id>KEWN</station_id><temp_f>57</temp_f><observation_time_rfc822>'+new Date().toUTCString()+'</observation_time_rfc822>';
  const r = await run(t,url=>url.endsWith('.xml') ? xml : null);
  assert.equal(r.data.current.temp,57);
  assert.equal(r.data.current.icon,null);
  assert.deepEqual(r.data.days,[]);
  assert.equal(r.code,200);
});

test('rejects stale conditions when there is no fallback',async t=>{
  const r = await run(t,url=>url.endsWith('latest') ? observation('2020-01-01T00:00:00Z') : null);
  assert.deepEqual(r.data,{current:null,days:[],source:null});
  assert.equal(r.code,503);
});

test('rejects unsupported methods without fetching',async t=>{
  const r = await run(t,()=>null,'POST');
  assert.equal(r.calls,0);
  assert.equal(r.code,405);
});

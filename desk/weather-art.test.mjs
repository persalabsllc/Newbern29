import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {compose} from './briefing.mjs'
import {weatherArt} from './weather-art.mjs'

const now=Date.parse('2027-01-04T17:29:00Z')
const today='2027-01-04',tomorrow='2027-01-05'
const data={asOf:now,today,tomorrow,health:['weather','forecast'].map(id=>({id,ok:true,at:now})),
  weather:{updated:now,now:{temp:46,summary:'Mostly Cloudy',wind:7,at:now-25*60000},
    days:[today,tomorrow].map(date=>({date,summary:'Partly Cloudy',high:50,low:37,rain:10,sunrise:'7:16 AM',sunset:'5:09 PM'}))},
  sources:[{id:'schools',url:'https://www.cravenk12.org/district-calendar'},{id:'events',url:'https://visitnewbern.com/event-calendar/'}]}
const morning=compose('morning',data,now).scenes
const forecast=morning.find(s=>s.label==='NEW BERN FORECAST')
const observation=morning.find(s=>s.label==='NEW BERN')
const sun=morning.find(s=>s.label==='DAYLIGHT')
const crop=(image,left,top,width,height)=>sharp(image).extract({left,top,width,height}).raw().toBuffer()

test('morning and evening public weather scenes produce distinct 720×400 hero art',async()=>{
  const evening=compose('evening',data,now).scenes
  const tomorrowScene=evening.find(s=>s.label==='TOMORROW’S FORECAST')
  for(const scene of [forecast,observation,sun,tomorrowScene]) {
    assert.ok(scene)
    const img=await weatherArt(scene)
    assert.ok(Buffer.isBuffer(img))
    const {format,width,height}=await sharp(img).metadata()
    assert.deepEqual({format,width,height},{format:'png',width:720,height:400})
  }
  for(const scene of morning.filter(s=>![forecast,observation,sun].includes(s)))assert.equal(await weatherArt(scene),null)
})
test('the forecast carries independent high, low, precipitation and condition information',async()=>{
  const img=await weatherArt(forecast)
  const edits=[['50°','70°',[292,119,170,121]],['37°','39°',[498,119,184,121]],['10%','0%',[301,248,392,56]]]
  for(const [old,value,area] of edits){
    const changed=await weatherArt({...forecast,detail:forecast.detail.replace(old,value)})
    assert.ok(!(await crop(img,...area)).equals(await crop(changed,...area)))
  }
  const rain=await weatherArt({...forecast,headline:'Showers and Thunderstorms'})
  assert.ok(!(await crop(img,5,30,275,248)).equals(await crop(rain,5,30,275,248)))
  assert.ok(await weatherArt({...forecast,headline:'Snow Showers',detail:'High -2°'}))
})
test('airport art uses the observation clock and only includes wind when supplied',async()=>{
  const img=await weatherArt(observation)
  const none=await weatherArt({...observation,voice:''})
  const calm=await weatherArt({...observation,voice:'Winds were calm.'})
  const corrected=await weatherArt({...observation,detail:'Airport observation · 12:09 PM ET'})
  assert.ok(!img.equals(none)&&!none.equals(calm))
  assert.ok(!(await crop(img,35,37,365,55)).equals(await crop(corrected,35,37,365,55)))
})
test('daylight length and endpoint times change with the supplied local times',async()=>{
  const img=await weatherArt(sun)
  const plus=await weatherArt({...sun,detail:'7:16 AM · 5:24 PM ET'})
  const center=[183,166,360,51]
  assert.ok(!(await crop(img,...center)).equals(await crop(plus,...center)))
  const moved=await weatherArt({...sun,detail:'7:17 AM · 5:10 PM ET'})
  assert.ok((await crop(img,...center)).equals(await crop(moved,...center)))
  assert.ok(!img.equals(moved))
})
test('unrelated or malformed scenes fall back without inventing values',async()=>{
  for(const scene of [undefined,{}, {...forecast,label:'WEATHER ALERT'}, {...forecast,detail:'High 90° · 120% precipitation'},
    {...observation,detail:'Airport observation · 19:00 PM ET'}, {...observation,headline:'Unknown'}, {...sun,detail:'7:64 AM · 4:34 PM ET'},
    {...sun,detail:'1:00 AM · 11:30 PM ET'}])assert.equal(await weatherArt(scene),null)
})

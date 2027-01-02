import assert from 'node:assert/strict'
import test from 'node:test'
import sharp from 'sharp'
import {mapPoint,renderGraphic,renderMap} from './graphics.mjs'

const incident={kind:'crash',road:'US 70',direction:'Eastbound',location:'near Flanners Beach Road',
  lat:34.963437,lon:-76.957271,at:Date.parse('2027-01-02T20:30:00Z'),source:'NCDOT / DriveNC'}
async function redCount(jpg,top=0,height=640) {
  const rgb=await sharp(jpg).extract({top,left:0,width:1080,height}).removeAlpha().raw().toBuffer()
  let count=0
  for(let i=0;i<rgb.length;i+=3) if(rgb[i]>175 && rgb[i+1]<110 && rgb[i+2]<125) count++
  return count
}
test('accepts Craven locations but omits missing, malformed and nearby out-of-county pins',()=>{
  for(const p of [[35.11,-77.04],[34.91,-76.9],[35.30,-77.15],[35.215,-77.434]])assert.ok(mapPoint(...p))
  for(const p of [[null,null],[NaN,-77],[35,-77.5],[35.15,-76.77],[35.06,-77.35],['35.11',-77.04],[0,0]])assert.equal(mapPoint(...p),null)
})
test('traffic graphic is a portrait JPEG with a red marker, excluding freeform text', async()=>{
  const jpg=await renderGraphic(incident)
  const {format,width,height}=await sharp(jpg).metadata()
  assert.deepEqual({format,width,height},{format:'jpeg',width:1080,height:1350})
  assert.ok(jpg.length<1000000)
  assert.ok(await redCount(jpg,500,640)>2300)
  const extra=await renderGraphic({...incident,title:'Personal name',body:'Unconfirmed',subtitle:'Not for publication'})
  assert.ok(extra.equals(jpg))
  assert.ok(!(await renderGraphic({...incident,direction:'Westbound'})).equals(jpg))
})
test('manual card uses the custom copy, handles markup as text and shows no invented point', async()=>{
  const item={title:'Test & local <update>',subtitle:'This is an example only.',source:'Newsroom',at:incident.at}
  const jpg=await renderGraphic(item)
  assert.equal(await redCount(jpg,600,525),0)
  assert.ok(!(await renderGraphic({...item,subtitle:'Second line'})).equals(jpg))
  await assert.rejects(renderGraphic({title:'  '}),/headline/)
})
test('standalone video map supports alternate dimensions and county overview',async()=>{
  const jpg=await renderMap({width:1280,height:720,...incident})
  const {format,width,height}=await sharp(jpg).metadata()
  assert.deepEqual({format,width,height},{format:'jpeg',width:1280,height:720})
  assert.ok(await redCount(jpg)>2300)
  assert.equal(await redCount(await renderMap({lat:35.14,lon:-76.75})),0)
  await assert.rejects(renderMap({width:8000,height:8000}),/size/)
})

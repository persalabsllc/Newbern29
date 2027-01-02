import test from 'node:test';
import assert from 'node:assert/strict';
import {pageHTML,resolveArticle} from '../api/reader.js';
import {createHash} from 'node:crypto';

const now=Date.parse('2027-01-02T19:10:00Z');
const id='0a9012dd00012345efff';
const layout='<head>%%TITLE%% %%SUMMARY%% %%META%%</head><main>%%ARTICLE%%</main>';
const day={today:'2027-01-02',asOf:now,health:[{id:'roads',ok:true}],traffic:[],events:[],services:[]};
test('reader never treats an arbitrary slug or URL as an upstream request',async()=>{
 const bad=()=>{throw Error('unexpected fetch')};
 for(const [section,key] of [['news','https://a.test'],['news','city-2#'],['events','x'],['traffic',[id]],['constructor',id],['notices','../']])
   assert.equal(await resolveArticle(section,key,{now,calendar:bad,detail:bad,read:bad}),null);
});
test('source text stays inert, links are restricted and social cards use the station address',async()=>{
 const data={title:'News <script> %%META%%',source:'County',url:'https://www.newbernnc.gov.example.com/',facts:[{label:'test',value:'<svg onload=alert(1)>'}],paragraphs:['"First" & <bad>']};
 const html=await pageHTML('news','county-42',data,false,layout);
 assert.doesNotMatch(html,/<script>|<svg|<bad>|example\.com/);
 assert.match(html,/&lt;script&gt; %%META%%/);
 assert.match(html,/<link rel="canonical" href="https:\/\/newbern29.com\/news\/county-42">/);
 const failure=await pageHTML('news','city-1',null,true,layout);
 assert.match(failure,/noindex/);assert.match(failure,/href="\/local"/);
});
test('event pages keep one calendar key per scheduled start and hide expired events',async()=>{
 const url='https://visitnewbern.com/event-calendar/e/meeting/';
 const start='2027-01-03T01:00:00.000Z';
 const key=createHash('sha256').update(JSON.stringify([url,start])).digest('hex').slice(0,20);
 const calendar=async()=>[{id:key,title:'Town meeting',url,start,venue:'New Bern'}];
 const data=await resolveArticle('events',key,{now,calendar});
 assert.match(data.paragraphs[0],/Jan 2, 2027.*8:00 PM/);
 assert.match(await pageHTML('events',key,data,false,layout),/id="save-event"/);
 assert.equal(await resolveArticle('events',key,{now:Date.parse(start)+1,calendar}),null);
});
test('a countywide notice still opens when absent from the Home category',async()=>{
 const item={id,url:'https://www.cravencountync.gov/CivicAlerts.aspx?AID=42',title:'Calendar update',body:'Check agency hours.',source:'Craven County'};
 const read=async()=>({...day,services:[item]});
 const brief=await resolveArticle('notices',id,{now,read,detail:async()=>null});
 assert.equal(brief.title,item.title);assert.equal(brief.limited,true);
 assert.equal((await resolveArticle('notices',id,{now,read,detail:async key=>({title:key})})).title,'county-42');
});
test('road pages require a current healthy feed and remove expired reports',async()=>{
 const trip={id,title:'Planned work',category:'planned',start:now-2000,end:now+90000,at:now,lat:35.0819,lon:-77.0308,url:'https://www.drivenc.gov/'};
 const check=patch=>resolveArticle('traffic',id,{now,read:async()=>({...day,traffic:[trip],...patch})});
 await assert.rejects(check({health:[]}),/Stale/);
 await assert.rejects(check({asOf:now-181000}),/Stale/);
 assert.equal(await check({traffic:[{...trip,end:now}]}),null);
 assert.equal(await check({traffic:[{...trip,category:'crash',at:now-901000}]}),null);
 const record=await check({});
 assert.match(record.art,/data:image\/jpeg;base64,/);
 assert.equal(record.source,'NCDOT / DriveNC');
});

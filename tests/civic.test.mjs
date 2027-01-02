import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/local.js';
import {getLocalDetail,getLocalListings,isCivicId} from '../desk/civic.mjs';

const city='https://www.newbernnc.gov/newslist.php',county='https://www.cravencountync.gov/RSSFeed.aspx?CID=Home-1&ModID=1';
const now=Date.parse('2027-01-02T17:15:00Z');
const cityRow=(title='January 2027 Newsletter',id=405)=>'<div class="news-item"><p>'+title+'&nbsp;<a href="news_detail_T16_R'+id+'.php">MORE</a></p></div>';
const countyRow=(id=899,title='Parks meeting',summary='Public meeting on January 8, 2027 at 6 p.m. in River Bend.')=>
  '<item><title>'+title+'</title><link>https://www.cravencountync.gov/CivicAlerts.aspx?aid='+id+'</link><pubDate>Fri, 18 Dec 2026 14:46:16 -0500</pubDate><description>'+summary+'</description></item>';
const feed=s=>'<rss version="2.0"><channel>'+s+'</channel></rss>';
function fixture(content){
  const hits=[];
  const fetcher=async(url,opts)=>{
    assert.equal(opts.redirect,'manual');
    hits.push(url);
    const value=content[url];
    return typeof value==='string'?new Response(value):value||new Response('',{status:503});
  };
  return {fetcher,now,hits};
}

test('local listings keep agency URLs, expose stable IDs and avoid source prose',async()=>{
  const f=fixture({[city]:cityRow()+cityRow(),[county]:feed(countyRow()+countyRow(900,'Victim in shooting')+countyRow(901).replace('www.cravencountync.gov','elsewhere.example'))});
  const listing=await getLocalListings(f);
  assert.deepEqual(listing.city.map(x=>x.id),['city-405']);
  assert.deepEqual(listing.county.map(x=>x.id),['county-899']);
  assert.equal(listing.county[0].date,'2026-12-18T19:46:16.000Z');
  assert.equal(listing.city[0].url,'https://www.newbernnc.gov/news_detail_T16_R405.php');
  assert.equal(listing.city[0].sourceTitle,'January 2027 Newsletter');
  assert.doesNotMatch(JSON.stringify(listing),/6 p\.m\.|shooting|elsewhere/);
  const detail=await getLocalDetail('city-405',f);
  assert.equal(detail.title,listing.city[0].title);
  assert.equal(detail.limited,false);
  assert.equal(detail.facts.length,3);
  assert.match(detail.paragraphs.join(' '),/budget/);
});

test('a changed or withdrawn document cannot inherit earlier reporting',async()=>{
  const f=fixture({[city]:cityRow('February 2027 Newsletter'),[county]:feed(countyRow(1093,'Washington Dulles update','SkyWest adjusted the schedule for May 27, 2027.'))});
  for(const id of ['city-405','county-1093']){
    const record=await getLocalDetail(id,f);
    assert.equal(record.limited,true);
    assert.doesNotMatch(JSON.stringify(record),/nonstop|Stanley A\. White/);
  }
  assert.equal(await getLocalDetail('county-1089',f),null);
});

test('an ID can only resolve an official listing and the known same-record county redirect',async()=>{
  const url='https://www.cravencountync.gov/CivicAlerts.aspx?aid=899';
  const path='/m/newsflash/home/detail/899';
  const f=fixture({[county]:feed(countyRow()),[url]:new Response(null,{status:302,headers:{location:path}}),
    ['https://www.cravencountync.gov'+path]:'<h1 class="article-header-title">Parks meeting</h1><div class="article-content fr-view"><script>SECRET</script>Union Point Park has a $500,000 project.</div><hr/><p>Dover</p>'});
  for(const bad of ['city-0001','county-99/1','https://example.org',null,['city-405']]){
    assert.equal(isCivicId(bad),false);
    assert.equal(await getLocalDetail(bad,f),null);
  }
  assert.deepEqual(f.hits,[]);
  assert.equal(await getLocalDetail('county-123',f),null);
  assert.deepEqual(f.hits,[county]);
  const record=await getLocalDetail('county-899',f);
  assert.equal(record.limited,true);
  const values=record.facts.map(x=>x.value).join(' ');
  assert.match(values,/January 8, 2027/);assert.match(values,/6 p\.m/);
  assert.match(values,/Union Point Park/);assert.match(values,/\$500,000/);
  assert.doesNotMatch(JSON.stringify(record),/SECRET|Dover|project|Public meeting on/);
  assert.equal(f.hits.length,4);
});

test('untrusted redirects, missing feeds and emergency notices degrade safely',async()=>{
  const url='https://www.cravencountync.gov/CivicAlerts.aspx?aid=899';
  const f=fixture({[county]:feed(countyRow()+countyRow(901,'Boil water alert')), [url]:new Response(null,{status:302,headers:{location:'https://elsewhere.example/'}})});
  const listing=await getLocalListings(f);
  assert.equal(listing.city.length,0);
  assert.equal(listing.county.length,2);
  assert.equal((await getLocalDetail('county-899',f)).limited,true);
  assert.deepEqual((await getLocalDetail('county-901',f)).facts,[]);
  assert.ok(!f.hits.some(x=>x.includes('elsewhere')));
  await assert.rejects(getLocalDetail('city-405',f),/unavailable/);
});

test('the API rejects malformed detail selectors and unsupported methods before fetch',async t=>{
  const mock=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected')});
  for(const [method,url,status] of [['GET','/api/local?id=other',400],['GET','/api/local?id=city-4&id=county-4',400],['POST','/api/local',405]]){
    const res={setHeader(){},status(n){this.code=n;return this},json(){},end(){}};
    await handler({method,url},res);
    assert.equal(res.code,status);
  }
  assert.equal(mock.mock.callCount(),0);
})

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {onDemand, validateCatalog} from '../on-demand.mjs';

const catalog = JSON.parse(readFileSync('episodes.json','utf8'));
const {shows,episodes} = catalog;
const {front,pages} = onDemand(id=>`[${id}]`,(url,label)=>`<a href="${url}">${label}</a>`);

test('the landing page and each standalone page have a real cover and a direct fallback',()=>{
  assert.equal(Object.keys(pages).length,1+episodes.length+shows.length);
  const featured = episodes.find(e=>e.id===catalog.featured);
  assert.ok(pages['/on-demand'][2].includes('/reel/'+featured.reel+'/'));
  for (const [key,[title,description,body,art]] of Object.entries(pages)) {
    assert.ok(title && description,key);
    assert.match(art,/^\/assets\/shows\/[a-z0-9-]+\.webp$/);
    assert.equal(readFileSync('public'+art).toString('ascii',8,12),'WEBP');
    assert.match(body,/class="play-episode[^"]*" href="https:\/\/www\.facebook\.com\/reel\/\d+\/"/);
    assert.match(body,/Watch on Facebook/);
    assert.doesNotMatch(body,/<iframe|<video|\.mp4|fbcdn\.net/);
    assert.equal([...body.matchAll(/class="episode-card compact"/g)].length,episodes.length-1);
    for (const [,target] of body.matchAll(/href="(\/on-demand[^"#]*)/g)) assert.ok(pages[target],target);
  }
});

test('episode numbers, portrait flags and player URLs are kept with the corresponding show',()=>{
  for (const e of episodes) {
    const path = '/on-demand/'+e.show+'/'+e.id;
    const [title,,body,image] = pages[path];
    assert.ok(title.includes(e.title.replaceAll('&','&amp;')));
    assert.ok(body.includes('data-url="'+path+'"'));
    assert.equal(body.includes('class="vod-screen portrait"'),!!e.portrait);
    assert.equal(image,'/assets/shows/'+e.id+'.webp');
    assert.ok(body.includes('href="https://www.facebook.com/reel/'+e.reel+'/"'));
    const selection = pages['/on-demand/'+e.show][2].split('id="episodes"')[1];
    assert.ok(selection.includes(path+'#watch-video'));
    for(const other of episodes.filter(x=>x.show!==e.show)) assert.ok(!selection.includes('/'+other.show+'/'));
  }
  for (const e of episodes.slice(0,3)) assert.ok(front.includes('/'+e.id+'#watch-video'));
});

test('bad IDs, missing art and incomplete metadata stop publication',()=>{
  const invalid = change=>{const clone=structuredClone(catalog);change(clone);assert.throws(()=>validateCatalog(clone));};
  invalid(c=>c.episodes[0].reel=Number(c.episodes[0].reel));
  invalid(c=>c.episodes[0].reel='https://www.facebook.com/share/v/abc');
  invalid(c=>c.episodes[0].reel=c.episodes[1].reel);
  invalid(c=>c.episodes[0].show='unlisted');
  invalid(c=>c.episodes[0].id='../bad');
  invalid(c=>c.episodes[0].runtime='0:72');
  invalid(c=>c.featured='unknown');
  assert.throws(()=>validateCatalog(catalog,()=>false),/Missing artwork/);
});

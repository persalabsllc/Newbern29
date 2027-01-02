import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {onDemand, validateCatalog} from '../on-demand.mjs';
import {shareLinks} from '../public/share.js';

const catalog = JSON.parse(readFileSync('episodes.json','utf8'));
const {shows,episodes} = catalog;
const {front,pages,shareDialog} = onDemand(id=>`[${id}]`,(url,label)=>`<a href="${url}">${label}</a>`);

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

test('the player, shows and cards share clean station pages without a credits panel',()=>{
  for (const option of ['facebook','instagram','sms','email','copy']) {
    assert.ok(shareDialog.includes('id="share-'+option+'"'));
  }
  for (const [path,[,,body]] of Object.entries(pages)) {
    assert.doesNotMatch(body,/Cover art and photo credits|vod-credits/);
    const targets = [...body.matchAll(/data-url="([^"]+)"/g)].map(m=>m[1]);
    assert.ok(targets.includes(path),path);
    for (const target of targets) assert.ok(pages[target],target);
    for (const e of episodes) assert.ok(targets.includes('/on-demand/'+e.show+'/'+e.id));
  }
  assert.equal([...front.matchAll(/class="share-trigger"/g)].length,3);
});

test('Facebook, text and email keep the selected URL and escape punctuation',()=>{
  const title = 'A & B? #1 – New Bern';
  const path = '/on-demand/rewind/great-fire';
  const url = 'https://newbern29.com'+path;
  for (const apple of [true,false]) {
    const links = shareLinks(path,title,apple);
    assert.equal(links.url,url);
    assert.equal(new URL(links.facebook).searchParams.get('u'),url);
    const mail = new URL(links.email);
    assert.equal(mail.protocol,'mailto:');
    assert.equal(mail.searchParams.get('subject'),title+' | New Bern 29 TV');
    const message = title+' | New Bern 29 TV\r\n'+url;
    assert.equal(mail.searchParams.get('body'),message);
    assert.equal(links.sms,(apple?'sms:&body=':'sms:?body=')+encodeURIComponent(message));
  }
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

import {readFileSync, existsSync} from 'node:fs';

const text = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const cover = item => `/assets/shows/${item.id}.webp`;
const showPath = id => '/on-demand/'+id;
const episodePath = e => showPath(e.show)+'/'+e.id;
const facebook = e => `https://www.facebook.com/reel/${e.reel}/`;
const number = e => [e.number && 'Episode '+e.number, e.portrait && 'Short'].filter(Boolean).join(' · ');

export function validateCatalog({shows,episodes,featured}, hasArt = path => existsSync('public'+path)) {
  const slugs = new Set(), reels = new Set();
  for (const entry of [...shows,...episodes]) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(entry.id || '') || slugs.has(entry.id)) throw Error('Invalid or repeated slug: '+entry.id);
    slugs.add(entry.id);
    if (!hasArt(cover(entry))) throw Error('Missing artwork: '+cover(entry));
    if (!entry.title?.trim() || !entry.description?.trim()) throw Error('Missing copy: '+entry.id);
  }
  for (const show of shows) {
    if (!show.genre?.trim() || !episodes.some(e=>e.show===show.id)) throw Error('Incomplete show: '+show.id);
  }
  for (const e of episodes) {
    if (!shows.some(s=>s.id===e.show)) throw Error('Unknown show: '+e.show);
    if (typeof e.reel!=='string' || !/^[1-9]\d{5,24}$/.test(e.reel) || reels.has(e.reel)) throw Error('Invalid or repeated Facebook reel: '+e.id);
    reels.add(e.reel);
    if ((!e.portrait || e.number!=null) && !(Number.isInteger(e.number) && e.number>0)) throw Error('Missing episode number: '+e.id);
    if (!/^\d+:[0-5]\d$/.test(e.runtime) || e.runtime==='0:00') throw Error('Invalid runtime: '+e.id);
  }
  if (!episodes.some(e=>e.id===featured)) throw Error('Unknown featured episode');
}

export function onDemand(icon, link) {
  const catalog = JSON.parse(readFileSync('episodes.json','utf8'));
  validateCatalog(catalog);
  const {shows,episodes,featured} = catalog;
  const series = e => shows.find(s=>s.id===e.show);
  const thumb = (item,priority=false) => `<img src="${cover(item)}" alt="" width="1280" height="720" ${priority?'fetchpriority="high"':'loading="lazy"'}>`;
  const runtime = e => `<span class="runtime">${e.runtime}</span>`;
  const card = (e,compact=false) => `<a class="episode-card${compact?' compact':''}" href="${episodePath(e)}#watch-video">
    <span class="still">${thumb(e)}<span class="card-play">${icon('play')}</span>${runtime(e)}</span>
    <span class="episode-caption">
      <small>${text(series(e).title)}</small>
      <strong>${text(e.title)}</strong>
      <span>${number(e)}</span>
    </span>
  </a>`;
  const grid = items => `<div class="episode-grid">${items.map(e=>card(e)).join('')}</div>`;
  const front = `<section class="front-shows" aria-labelledby="front-shows-heading"><div class="wrap section">
    <div class="title-row"><h2 id="front-shows-heading">On Demand</h2>${link('/on-demand','All episodes')}</div>
    ${grid(episodes.slice(0,3))}
  </div></section>`;

  function player(e) {
    const s = series(e);
    return `<article class="vod-feature">
      <div id="watch-video" class="vod-screen${e.portrait?' portrait':''}">
        <a class="play-episode${e.titleCard?' title-card':''}" href="${facebook(e)}" data-title="${text(e.title)}" aria-label="Play ${text(e.title)}">
          ${thumb(e,true)}
          <span class="big-play">${icon('play')}</span>${runtime(e)}
        </a>
      </div>
      <div class="vod-detail">
        <p class="vod-meta"><a href="${showPath(e.show)}#shows">${text(s.title)}</a><span>${number(e)}</span></p>
        <h2>${text(e.title)}</h2>
        <p class="vod-synopsis">${text(e.description)}</p>
        <div class="vod-tools">
          <a href="${facebook(e)}" target="_blank" rel="noopener noreferrer">${icon('facebook')}Watch on Facebook${icon('open')}</a>
          <button type="button" id="share-episode" hidden data-url="${episodePath(e)}">${icon('share')}Share</button>
          <span role="status" id="share-status"></span>
        </div>
      </div>
    </article>`;
  }

  function gallery(active) {
    const matching = active ? episodes.filter(e=>e.show===active.id) : episodes;
    return `<section class="wrap section" id="shows" aria-labelledby="show-heading">
      <div class="title-row">
        <h2 id="show-heading">Browse by show</h2>
        ${link('/on-demand#episodes','All episodes')}
      </div>
      <div class="series-grid">
        ${shows.map(s=>{
          const count = episodes.filter(e=>e.show===s.id).length;
          return `<a class="series-card" aria-label="${text(s.title)}, ${count} ${count===1?'episode':'episodes'}" href="${showPath(s.id)}#shows"${s===active?' aria-current="true"':''}>
            <span class="still">${thumb(s)}</span>
            <span class="series-summary"><b>${text(s.title)}</b><em>${text(s.genre)}</em> <span>${count} ${count===1?'episode':'episodes'}</span> ${icon('chev')}</span>
          </a>`;
        }).join('')}
      </div>
      <section id="episodes" aria-labelledby="episode-heading">
        <h3 id="episode-heading">${active?text(active.title):'All episodes'}</h3>
        ${active?`<p>${text(active.description)}</p>`:''}
        ${grid(matching)}
      </section>
      <details class="vod-credits">
        <summary>Cover art and photo credits</summary>
        <p>New Bern 29 TV created the show artwork. The Great Fire of 1922, Before Florence and Three Seconds on Road 144 use AI reenactments. Craven County Rewind uses waterfront footage by Dominick Biocchi, FEMA. Hurricane Florence uses imagery by Lauren Dauphin, NASA Earth Observatory. The Day It Rained Ash uses a U.S. Forest Service image.</p>
        <p>One Shoe in the Croatan shows a 2011 training exercise photographed by Pfc. Cory D. Polom, U.S. Marine Corps, via DVIDS. Use of Department of Defense imagery does not imply endorsement.</p>
        <p>The $450 Tax Gap uses <a href="https://commons.wikimedia.org/wiki/File:New_Bern_Municipal_Building_(City_Hall).jpg">New Bern City Hall by Tradewinds</a>, cropped and color graded. The adapted image is available under <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>.</p>
      </details>
    </section>`;
  }

  function page(current,active) {
    const rest = episodes.filter(e=>e!==current);
    return `<section class="vod" aria-labelledby="vod-heading">
      <div class="wrap">
        <div class="vod-bar">
          <h1 id="vod-heading">On Demand</h1>
          <a href="#shows">${icon('tiles')}Browse shows</a>
        </div>
        <div class="vod-layout">
          ${player(current)}
          <aside class="vod-queue" aria-labelledby="queue-heading">
            <div class="queue-head"><h2 id="queue-heading">${icon('playlist')}More episodes</h2><a href="/on-demand#episodes">View all${icon('chev')}</a></div>
            <div class="queue-list">${rest.map(e=>card(e,true)).join('')}</div>
          </aside>
        </div>
      </div>
    </section>`+gallery(active);
  }

  const primary = episodes.find(e=>e.id===featured);
  const pages = {
    '/on-demand':['On Demand','Watch New Bern 29 TV originals, local documentaries and short videos from Craven County.',page(primary),cover(primary)]
  };
  for (const show of shows) {
    const latest = episodes.find(e=>e.show===show.id);
    pages[showPath(show.id)] = [text(show.title),text(show.description),page(latest,show),cover(show)];
  }
  for (const e of episodes) {
    pages[episodePath(e)] = [text(e.title)+' | '+text(series(e).title),text(e.description),page(e,series(e)),cover(e)];
  }
  return {pages,front};
}

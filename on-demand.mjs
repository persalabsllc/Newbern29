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
  const primary = episodes.find(e=>e.id===featured);
  const series = e => shows.find(s=>s.id===e.show);
  const thumb = (item,priority=false) => `<img src="${cover(item)}" alt="" width="1280" height="720" ${priority?'fetchpriority="high"':'loading="lazy"'}>`;
  const runtime = e => `<span class="runtime">${e.runtime}</span>`;
  const shareButton = (item, label='') => {
    const path = item.show ? episodePath(item) : item.id ? showPath(item.id) : '/on-demand';
    return `<button type="button" class="share-trigger" hidden aria-haspopup="dialog"
      aria-label="Share ${text(item.title)}" data-url="${path}" data-title="${text(item.title)}"
      data-series="${item.show ? text(series(item).title) : 'New Bern 29 TV'}" data-cover="${cover(item.id ? item : primary)}">
      ${icon('share')}${label}</button>`;
  };
  const card = (e,compact=false) => `<div class="episode-item"><a class="episode-card${compact?' compact':''}" href="${episodePath(e)}#watch-video">
    <span class="still">${thumb(e)}<span class="card-play">${icon('play')}</span>${runtime(e)}</span>
    <span class="episode-caption">
      <small>${text(series(e).title)}</small>
      <strong>${text(e.title)}</strong>
      <span>${number(e)}</span>
    </span>
  </a>${shareButton(e)}</div>`;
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
          ${shareButton(e,'Share')}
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
        <div class="episodes-head">
          <h3 id="episode-heading">${active?text(active.title):'All episodes'}</h3>
          ${shareButton(active || {title:'On Demand'},active?'Share show':'Share')}
        </div>
        ${active?`<p>${text(active.description)}</p>`:''}
        ${grid(matching)}
      </section>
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

  const shareDialog = `<dialog id="share-dialog" aria-labelledby="share-heading" aria-describedby="share-title">
    <div class="share-content">
      <div class="share-head">
        <h2 id="share-heading">Share</h2>
        <button type="button" id="share-close" aria-label="Close share menu" autofocus>${icon('exit')}</button>
      </div>
      <div class="share-preview">
        <img id="share-art" width="112" height="63" alt="">
        <div><small id="share-series"></small><strong id="share-title"></strong></div>
      </div>
      <div class="share-options">
        <a id="share-facebook" target="_blank" rel="noopener noreferrer"><span>${icon('facebook')}</span>Facebook</a>
        <button type="button" id="share-instagram" aria-controls="instagram-help" aria-expanded="false"><span>${icon('instagram')}</span>Instagram</button>
        <a id="share-sms"><span>${icon('message')}</span>Text</a>
        <a id="share-email"><span>${icon('envelope')}</span>Email</a>
      </div>
      <div class="share-link">
        <input type="text" id="share-url" aria-label="Share link" readonly>
        <button type="button" id="share-copy">${icon('copy-link')}Copy link</button>
      </div>
      <p id="share-status" role="status"></p>
      <div id="instagram-help" hidden>
        <p>Paste the link into a message or add it to your Story with a link sticker.</p>
        <div><a href="https://www.instagram.com/direct/inbox/" target="_blank" rel="noopener noreferrer">Open Instagram ${icon('open')}</a>
        <a id="share-download" download>Save cover ${icon('download-art')}</a></div>
      </div>
      <button type="button" id="share-more" hidden>${icon('share')}More sharing options</button>
    </div>
  </dialog>`;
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
  return {pages,front,shareDialog};
}

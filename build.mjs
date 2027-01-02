import {jamesCity,feature} from './desk/guide.mjs';
import {readFile,writeFile,rm,cp,copyFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import sharp from 'sharp';
import {build} from 'esbuild';
import {uploadPage,uploadCallout} from './upload-page.mjs';
import {onDemand} from './on-demand.mjs';
import {applicationHref,fileNumber,noticePage} from './fcc.mjs';
const symbols = await readFile('symbols.svg','utf8');
const data = JSON.parse(await readFile('public/programs.json','utf8'));
const streaming = !!data.streamUrl;
const newsroom = 'newsroom@newbern29.com';
const newsroomLink = `<a href="mailto:${newsroom}">${newsroom}</a>`;

const icon = key => `<svg class="icon" aria-hidden="true"><use href="#${key}"/></svg>`;
const sections = {'/today':'Today','/on-demand':'On Demand','/tv-guide':'TV Guide','/weather':'Weather','/community':'Community','/about':'About 29'};
const link = (url,label) => `<a class="text-link" href="${url}">${label}${icon(url.startsWith('/')?'arrow':'open')}</a>`;
const vod = onDemand(icon,link);
const shareArt = path => path.replace(/\.webp$/,'.jpg');
const banner = (title,text) => `<div class="inner-hero"><div class="wrap"><span class="eyebrow">New Bern 29 TV</span><h1>${title}</h1><p>${text}</p></div></div>`;
const lineup = `<div class="lineup" aria-live="polite"></div>`;

const menu = [
  ['list','TV Guide','On Channel 29','/tv-guide'],
  ['weather-symbol','Weather & Radar','Local forecast','/weather'],
  ['calendar','Event Calendar','Around town','/community'],
  ['newspaper','Today &amp; Tomorrow','Daily briefings','/today']
];
// Positions in the 1728 × 1128 regional map. Keep the text as vectors
// so that place names stay sharp when readers open the expanded view.
const towns = [
  ['Dover',273,412,'left'], ['Cove City',428,457,'right'],
  ['Vanceboro',652,268], ['Aurora',1153,268,'left'],
  ['Bayboro',1181,523], ['Trenton',381,666,'left'],
  ['Pollocksville',562,762,'right'], ['Havelock',1004,924],
  ['Oriental',1303,720,'right'], ['Maysville',548,926,'left']
];

const placeLabel = ([name,x,y,side]) => {
  const anchor = side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle';
  const dx = side === 'left' ? -21 : side === 'right' ? 21 : 0;
  return `<g transform="translate(${x} ${y})">
    <circle r="10"/><text x="${dx}" y="${side ? 13 : -34}" text-anchor="${anchor}">${name}</text>
  </g>`;
};
const signalMap = `<div class="signal-art">
  <img src="/assets/signal-area.webp" width="1728" height="1128" loading="lazy" alt="Estimated over-the-air coverage centered on Bridgeton, including New Bern, Vanceboro and Bayboro. Cove City and Havelock are near the edge.">
  <svg viewBox="0 0 1728 1128" class="places" aria-hidden="true">
    ${towns.map(placeLabel).join('')}
    <g transform="translate(811 591)" class="capital">
      <path d="M-163 -113H163V-38H13L0 -23 -13 -38H-163Z"/>
      <text text-anchor="middle" y="-59">NEW BERN</text>
      <circle r="15"/>
    </g>
    <g class="scale" transform="translate(83 1027)">
      <path d="M0 -12V0H241.4V-12"/><text x="120" y="-18" text-anchor="middle">10 mi</text>
    </g>
  </svg>
</div>`;
const mapKey = '<span class="map-key">Estimated signal area</span>';
const coverage = onWatch => `<section id="coverage" aria-labelledby="coverage-heading">
  <div class="wrap coverage-grid">
    <div class="coverage-copy">
      <span class="eyebrow">${icon('broadcast')}Over the air</span>
      <h2 id="coverage-heading">Planned coverage<span>.</span></h2>
      <p>We expect the TV signal to reach about 18 to 19 miles from our proposed transmitter in Bridgeton.</p>
      <p class="caveat">The bright outline shows our estimate. Reception will depend on terrain, nearby buildings and your antenna.</p>
      ${link(onWatch?'/public-notice':'/watch',onWatch?'Station Filing':'How to watch')}
    </div>
    <div class="regional">
      ${signalMap}
      <div class="map-caption">${mapKey}
        <button type="button" hidden aria-haspopup="dialog" id="expand-map">${icon('expand')}Enlarge map</button>
      </div>
    </div>
  </div>
  <dialog id="map-detail" aria-labelledby="map-title">
    <div class="dialog-head"><strong id="map-title">Planned coverage</strong>
      <button aria-label="Close coverage map" type="button" autofocus>${icon('exit')}</button>
    </div>
    <div class="map-viewport" tabindex="0">${signalMap}</div>
    <div class="map-caption">${mapKey}<span class="pan-hint">Scroll to explore</span></div>
  </dialog>
</section>`;

const slogan = 'Everything New Bern.';
const home = `<section class="hero" aria-label="New Bern 29 TV">
  <div class="stage" aria-hidden="true">
    <div class="atlas">
      <span class="beacon"><b>New Bern</b></span>
      <span class="pulse"></span>
    </div>
    <i class="glint"></i>
    <i class="ribbon"></i>
  </div>
  <div class="wrap slide-inner">
    <div class="slide-content">
      <span class="eyebrow">${icon('broadcast')}${streaming?'Watch online':'Broadcast coming soon'}</span>
      <h1 aria-label="${slogan}"><span>Everything</span> <span>New Bern<b>.</b></span></h1>
      <p>Local news, weather and community stories from New Bern and eastern North Carolina.</p>
      <div class="hero-actions">
        <a class="button red" href="${streaming?'/watch':'/on-demand'}">${icon('play')}${streaming?'Watch Live':'On Demand'}</a>
        <a class="button glass" href="#coverage">${icon('coverage-map')}Coverage Map</a>
      </div>
      ${lineup}
    </div>
  </div>
</section>
<nav class="shortcuts" aria-label="Station shortcuts"><div class="wrap">
  ${menu.map(([image,title,caption,href])=>`<a href="${href}"><i>${icon(image)}</i><span><small>${caption}</small><strong>${title}</strong></span>${icon('chev')}</a>`).join('')}
</div></nav>`;

const radar = '/weather#radar';
const weather = `<section id="weather">
  <div class="wrap section">
    <div class="title-row">
      <h2>New Bern Weather</h2>${link(radar,'Regional radar')}
    </div>
    <div class="weather-panel">
      <div id="observation"><p>Checking current conditions…</p></div>
      <div id="forecast"></div>
    </div>
    <div class="attribution">
      <span id="as-of">New Bern, North Carolina</span>
      <a href="/weather#alerts">Weather alerts ${icon('arrow')}</a>
    </div>
  </div>
</section>`;

const bulletin = (id,title,href,label) => `<section>
  <div class="title-row"><h2>${title}</h2>${href ? link(href,label) : ''}</div>
  <div class="updates" id="${id}" aria-live="polite"><p class="pending">Checking announcements…</p></div>
</section>`;
const eventsList = '<div class="updates" id="events" aria-live="polite"><p class="pending">Loading events…</p></div>';
const frontNews = `<div class="wrap section columns">
  ${bulletin('headlines','Local Updates','/local','View all')}
  <section><div class="title-row"><h2>Around Town</h2>${link('/community','Full calendar')}</div>${eventsList}
    <div class="source">Listings from Visit New Bern</div>
  </section>
</div>`;

const pages = {
  ...vod.pages,
  '/james-city':['When will the U.S. 70 project in James City be finished?', 'Compare the original bid sheet with NCDOT’s estimate and see where the five interchanges fit into James City.',jamesCity],
  '/':[`New Bern 29 TV | ${slogan}`,'Watch New Bern 29 shows on demand. Check the TV guide, local weather, civic announcements and community calendar.',home+vod.front+uploadCallout(icon)+frontNews+feature+weather+coverage(false)],
  '/upload':['Send Photos &amp; Videos','Share photos and videos privately with New Bern 29 TV. Contact information and rebroadcast permission are optional.',
    banner('Send photos &amp; videos','Send files privately to our team. You can leave your name and contact information blank.')+uploadPage(icon)],
  '/tv-guide':['TV Guide','Check Channel 29 listings for the next seven days.',
    banner('TV Guide','Channel 29.1 · All times Eastern')+
    `<section class="wrap section"><div id="guide"></div><noscript>Enable JavaScript to see the seven-day schedule.</noscript></section>`],
  '/weather':['Local Weather','New Bern weather alerts, hourly and five-day forecasts, and regional radar.',
    banner('Local Weather','Current conditions and the five-day forecast for New Bern, North Carolina.')+weather+
    `<section class="wrap section" id="radar"><div id="alerts"></div></section>
    <noscript><div class="wrap section info"><p>Enable JavaScript for radar and alerts, or check the <a href="https://www.weather.gov/mhx/">National Weather Service</a>.</p></div></noscript>`],
  '/local':['Local Updates','Announcements and public notices from the City of New Bern and Craven County.',
    banner('Local Updates','New Bern 29 briefs on city and county announcements. Each update includes its source.')+
    `<div class="wrap section columns">${bulletin('city','City of New Bern')}${bulletin('county','Craven County')}</div>`+feature],
  '/community':['Community Calendar','Upcoming New Bern events and activities. Search by event and venue.',
    banner('Community Calendar','Find events around New Bern. All times Eastern.')+
    `<section class="wrap section calendar">
      <div class="filters">
        <label>Find an event<input type="search" id="search" placeholder="Event or venue"></label>
        <label>Dates<select id="period"><option value="all">All upcoming</option><option value="1">Today</option><option value="7">Next 7 days</option><option value="30">Next 30 days</option></select></label>
        <button id="clear">Clear filters</button>
      </div>
      <div class="title-row"><h2>Upcoming Events</h2>${link('/today','Today &amp; Tomorrow')}</div>
      ${eventsList}<button id="more" hidden class="button dark">More events</button>
      <p class="source">Listings from Visit New Bern. Check with the organizer for changes before heading out.</p>
    </section>`],
  '/watch':['Watch New Bern 29','Watch New Bern 29 online or learn how to tune in with an antenna.',
    banner('Watch New Bern 29',streaming?'Stream New Bern 29 online.':'Our station is preparing to launch in Eastern North Carolina.')+
    `<div class="wrap section watch-layout">
      <div>
        <div id="player">
          <div class="station-screen">
            <img src="/assets/brand-light.svg?v=gloss" width="268" height="83" alt="New Bern 29 TV">
            <strong>${streaming?'Loading player…':'Coming soon'}</strong>
          </div>
        </div>
        ${lineup}
      </div>
      <div class="info">
        <div class="title-row"><h2>How to Watch</h2></div>
        <h3>Over the air</h3>
        <p>We plan to broadcast on channel 29.1 in the New Bern area. <a href="#coverage">See the proposed coverage map</a>. We’ll confirm the launch date and tuning details here.</p>
        <h3>Online</h3>
        <p>${streaming?'Press play to start the stream. Use the player controls for volume and full screen.':'Our live stream hasn’t started yet. You can watch our local shows on demand now.'}</p>
        <a class="button red" href="/on-demand">${icon('play')}On Demand</a>
        <a class="button dark" href="/tv-guide">${icon('list')}TV Guide</a>
      </div>
    </div>`+coverage(true)],
  '/public-notice':['Station Filing','Read the construction permit application for a proposed low-power TV station in New Bern, North Carolina.',
    banner('Station Filing','Filed December 30, 2026')+
    `<section class="wrap section info about filing">
      <div class="title-row"><h2>TV construction permit</h2></div>
      <p>Craven County SBA, Inc. applied to the Federal Communications Commission for a permit to build a new low-power television station in New Bern, North Carolina.</p>
      <dl>
        <div><dt>FCC file number</dt><dd>${fileNumber}</dd></div>
        <div><dt>Facility ID</dt><dd>800943</dd></div>
      </dl>
      <a class="button dark" href="${applicationHref}">View application at the FCC ${icon('open')}</a>
      <p>If the application won’t open, search for file number <strong>${fileNumber}</strong> in the <a href="https://enterpriseefiling.fcc.gov/dataentry/public/tv/publicSearchLanding.html">FCC’s Licensing and Management System</a>.</p>
      <h3>Why channel 11?</h3>
      <p>The application proposes RF channel 11 for the broadcast signal. We plan to use 29.1 as the channel number viewers would select on their TVs. We’ll confirm tuning details before launch.</p>
      <p>For formal public notices, see <a href="/fcc-applications">FCC Applications</a>.</p>
    </section>`],
  '/contact':['Contact Us','Email the New Bern 29 TV newsroom with news tips, community events, questions or corrections.',
    banner('Contact Us','Reach the New Bern 29 TV newsroom with a story idea, community event, question or correction.')+
    `<section class="wrap section info about">
      <div class="title-row"><h2>Email the newsroom</h2></div>
      <p><strong>${newsroomLink}</strong></p>
      <p>For a news tip, tell us what happened, where and when. If you’re requesting a correction, please include a link to the story or the date it aired.</p>
      <h3>Have photos or video?</h3>
      <p>Send files directly to our newsroom. You can choose whether to include your contact information and give us permission to use your footage.</p>
      <a class="button dark" href="/upload">${icon('upload')}Send Photos &amp; Videos</a>
    </section>`],
  '/about':['About New Bern 29','Local television for New Bern and Eastern North Carolina.',
    banner('About New Bern 29','Local television for New Bern and Eastern North Carolina.')+
    `<section class="wrap section info about">
      <div class="title-row"><h2>Our station</h2></div>
      <p>New Bern 29 TV is a local television station in development for New Bern and the communities along the Neuse and Trent rivers. Our plans include local news, weather reports, and coverage of community events.</p>
      <p>While we prepare to broadcast, you can follow <a href="/local">city and county updates</a>, see the <a href="/weather">New Bern forecast</a>, and find events on the <a href="/community">community calendar</a>.</p>
      <p>Read our <a href="/public-notice">construction permit application</a>. We’ll announce the over-the-air launch and confirmed channel details on our viewing page.</p>
      <p>Have a story idea or a question? <a href="/contact">Contact our newsroom</a>.</p>
      <a class="button dark" href="/watch">${icon('tv')}How to Watch</a>
      <details><summary>Sources and imagery</summary>
        <p>Local briefs draw on city and county notices. Each brief identifies its source. Event listings come from Visit New Bern. The National Weather Service provides observations and forecasts. The maps use U.S. Census Bureau 2025 TIGER/Line roads, water features and places. The coverage estimate uses the station’s proposed 600-watt facility in Bridgeton. The waterfront illustration on our viewing page was generated with AI.</p>
        <p>The $450 Tax Gap cover adapts <a href="https://commons.wikimedia.org/wiki/File:New_Bern_Municipal_Building_(City_Hall).jpg">New Bern City Hall by Tradewinds</a>. The cropped, color-graded image is available under <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>.</p>
        <p>Craven County Rewind uses imagery by Dominick Biocchi (FEMA), Lauren Dauphin (NASA Earth Observatory), the U.S. Forest Service and Pfc. Cory D. Polom (U.S. Marine Corps via DVIDS). The helicopter photograph shows a 2011 training exercise. Use of Department of Defense imagery does not imply endorsement.</p>
      </details>
    </section>`]
};

function documentHTML(route,[title,description,body,art]) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}${route === '/' ? '' : ' | New Bern 29 TV'}</title>
  <meta name="description" content="${description}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  ${art?`<meta property="og:site_name" content="New Bern 29 TV">
  <meta property="og:type" content="website">
  <meta property="og:image" content="https://newbern29.com${shareArt(art)}">
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="675">
  <meta property="og:url" content="https://newbern29.com${route}">
  <link rel="canonical" href="https://newbern29.com${route}">
  <script type="module" src="/on-demand.js?v=share"></script>`:''}
  <meta name="theme-color" content="#ffffff">
  <link rel="icon" href="/favicon.svg?v=gloss" type="image/svg+xml">
  <link rel="preload" href="/assets/inter-700.woff" as="font" type="font/woff" crossorigin>
  ${route === '/' ? '<link rel="preload" href="/assets/two-rivers.webp" as="image" fetchpriority="high">' : ''}
  <link rel="stylesheet" href="/style.css?v=contact">
  ${['/','/local','/reader','/james-city'].includes(route)?'<link rel="stylesheet" href="/reader.css">':''}
  ${route==='/weather'?'<link rel="stylesheet" href="/local-weather.css">':''}
  ${route==='/reader'||route==='/james-city'?'<script type="module" src="/reader.js"></script>':''}
  ${route==='/james-city'?'<link rel="canonical" href="https://newbern29.com/james-city"><meta property="og:url" content="https://newbern29.com/james-city"><meta property="og:image" content="https://newbern29.com/assets/james-city.jpg"><meta property="og:type" content="article">':''}
  ${route==='/upload'?'<link rel="stylesheet" href="/upload.css"><script type="module" src="/upload.js"></script>':''}
  ${art || route==='/'?`<link rel="stylesheet" href="/on-demand.css?v=share">
  <script type="module" src="/share.js"></script>`:''}
  <script src="/main.js?v=reader" type="module"></script>
</head>
<body id="top">
  ${symbols}
  <a class="skip" href="#main">Skip to content</a>
  <div class="station-links">
    <nav class="wrap" aria-label="Station information">
      <span class="dateline">${icon('pin')}New Bern, NC<time id="local-day"></time></span>
      <a href="/public-notice"><span>View station filing</span>${icon('arrow')}</a>
      <a href="/fcc-applications">${icon('newspaper')}FCC Applications</a>
    </nav>
  </div>
  <header class="mast">
    <div class="wrap head">
      <a href="/" class="brand" aria-label="New Bern 29 TV home"><img width="214" height="66" src="/assets/brand.svg?v=gloss" alt="New Bern 29 TV"></a>
      <nav id="navigation" aria-label="Main">
        ${Object.entries(sections).map(([url,label])=>`<a href="${url}"${route === url?' aria-current="page"':route.startsWith(url+'/')?' aria-current="location"':''}>${label}</a>`).join('')}
        <a href="/upload" class="upload-link"${route==='/upload'?' aria-current="page"':''}>${icon('upload')}Upload<span> photos &amp; videos</span></a>
        <a id="mobile-local" href="/local">Local Updates</a>
        <a id="mobile-watch" href="/watch">Watch 29</a>
      </nav>
      <div class="head-actions">
        <a class="weather-link" href="/weather" aria-label="New Bern weather">
          <span id="icon-now">${icon('pin')}</span>
          <span><strong id="temp">New Bern</strong><small id="weather-place">Local weather</small></span>
        </a>
        <a class="how button dark" href="/watch">${icon(streaming?'play':'tv')}${streaming?'Watch Live':'How to Watch'}</a>
        <button type="button" id="menu" aria-controls="navigation" aria-expanded="false" aria-label="Toggle navigation">${icon('bars')}</button>
      </div>
    </div>
  </header>
  <main id="main">${body}</main>
  ${art || route==='/' ? vod.shareDialog : ''}
  <footer>
    <div class="wrap">
      <a href="/"><img width="155" height="48" src="/assets/brand-light.svg?v=gloss" alt="New Bern 29 TV home"></a>
      <a href="/on-demand">On Demand</a>
      <a href="/watch">How to Watch</a>
      <a href="/#coverage">Coverage Map</a>
      <a href="/upload">Send Photos &amp; Videos</a>
      <a href="/local">Local Updates</a>
      <a href="/about">About 29</a>
      <a href="/contact">Contact Us</a>
      <a href="/fcc-applications">FCC Applications</a>
      <div class="newsroom-line">
        ${newsroomLink}
        <span>© ${new Date().getFullYear()} New Bern 29 TV</span>
      </div>
    </div>
  </footer>
</body>
</html>`;
}

await rm('dist',{recursive:true,force:true});
await cp('public','dist',{recursive:true});
await build({entryPoints:['upload-client.mjs'],bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,outfile:'dist/upload.js'});
await copyFile('node_modules/hls.js/dist/hls.min.mjs','dist/assets/hls.min.mjs');
await copyFile('node_modules/hls.js/LICENSE','dist/assets/hls-license.txt');
// Social previews and downloadable covers use JPEG. Browsing still uses WebP.
for (const art of new Set(Object.values(vod.pages).map(page=>page[3]))) {
  await sharp('public'+art).resize(1200,675).jpeg({quality:85}).toFile('dist'+shareArt(art));
}
for (const [route,page] of Object.entries(pages)) {
  const file = 'dist'+(route==='/' ? '/index' : route)+'.html';
  await mkdir(dirname(file),{recursive:true});
  await writeFile(file,documentHTML(route,page));
}
await writeFile('dist/fcc-applications.html',noticePage());

// The story function inserts escaped fields into this private template.
await mkdir('station-template',{recursive:true});
const reader=documentHTML('/reader',['%%TITLE%%','%%SUMMARY%%','%%ARTICLE%%']).replace('</head>','%%META%%</head>');
await writeFile('station-template/base.html',reader);
// Keep share images on the station's own domain.
await sharp('public/assets/harbor.webp').resize(1200,630).jpeg({quality:86}).toFile('dist/assets/reader.jpg');
const {renderMap}=await import('./desk/graphics.mjs');
await writeFile('dist/assets/james-city.jpg',await renderMap({lat:35.085,lon:-77.031,width:1200,height:630}));

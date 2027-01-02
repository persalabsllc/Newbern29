import { enableMap } from './coverage.js';
import { refreshWeather } from './weather.js?v=local';

const one = selector => document.querySelector(selector);


const nav = one('#navigation');
const menu = one('#menu');
function showMenu(open) {
  nav.classList.toggle('shown', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.querySelector('use').setAttribute('href', open ? '#exit' : '#bars');
}
menu.onclick = () => showMenu(!nav.classList.contains('shown'));
document.addEventListener('click', e => {
  if (!menu.contains(e.target)) showMenu(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && nav.classList.contains('shown')) {
    showMenu(false);
    menu.focus();
  }
});

import {loadPrograms, nowNext, renderGuide} from './programs.js';
const timeZone = 'America/New_York';
const dateFormat = options => new Intl.DateTimeFormat('en-US',{timeZone,...options});
const longDate = dateFormat({month:'short',day:'numeric',year:'numeric'});
const shortDate = dateFormat({month:'short',day:'numeric'});
const isoDay = new Intl.DateTimeFormat('en-CA',{timeZone});
const clock = dateFormat({hour:'numeric',minute:'2-digit'});

function el(tag, text='', className='') {
  return Object.assign(document.createElement(tag),{textContent:text,className});
}
function arrow() {
  const i = el('span','→','ext');
  i.setAttribute('aria-hidden','true');
  return i;
}
function notice(container, text, url, title) {
  const p = el('p',text + ' ','pending');
  if (url) p.append(Object.assign(el('a',title),{href:url,...(url.startsWith('https:')?{target:'_blank',rel:'noopener noreferrer'}:{})}));
  container.replaceChildren(p);
}
async function request(path) {
  const res = await fetch(path,{signal:AbortSignal.timeout(12000)});
  if (!res.ok) throw new Error('Unavailable');
  return res.json();
}

const calendarURL = 'https://visitnewbern.com/event-calendar/';
const countyURL = 'https://www.cravencountync.gov/CivicAlerts.aspx';
const cityURL = 'https://www.newbernnc.gov/newslist.php';
function announcements(container,items,url,label) {
  if (!items.length) return notice(container,'Announcements are unavailable.',url,label);
  const rows = items.map(item => {
    const a = el('a','','news-row');
    const info = el('span');
    a.href = '/news/'+encodeURIComponent(item.id);
    info.append(el('small',item.source+(item.date?'  ·  '+longDate.format(new Date(item.date)):'')));
    info.append(el('strong',item.title));
    a.append(info,arrow());
    return a;
  });
  container.replaceChildren(...rows);
}

async function local() {
  const {city=[],county=[]} = await request('/api/local').catch(()=>({}));
  if (one('#headlines')) {
    const items = [city[0],county[0],city[1],county[1]].filter(Boolean);
    announcements(one('#headlines'),items,'/local','View local resources');
  } else {
    announcements(one('#city'),city,cityURL,'City news');
    announcements(one('#county'),county,countyURL,'County news');
  }
}

const stamp = date => new Date(date).toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';
const escapeICS = value => value.replaceAll('\\','\\\\').replace(/\r?\n/g,'\\n').replace(/([,;])/g,'\\$1');
function saveDate(event) {
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//New Bern 29//Community Calendar//EN',
    'BEGIN:VEVENT','UID:'+event.id+'@newbern29.com',
    'DTSTAMP:'+stamp(Date.now()),'DTSTART:'+stamp(event.start)];
  if (event.end) lines.push('DTEND:'+stamp(event.end));
  lines.push('SUMMARY:'+escapeICS(event.title),'LOCATION:'+escapeICS(event.venue),'URL:https://newbern29.com/events/'+event.id,
    'DESCRIPTION:https://newbern29.com/events/'+event.id,'END:VEVENT','END:VCALENDAR','');
  const href = URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/calendar;charset=utf-8'}));
  const a = document.createElement('a');
  a.href = href;
  a.download = 'New-Bern-'+event.date+'.ics';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(href),60000);
}

function eventRow(event, full) {
  const row = el('div','','event-row');
  const eventLink = el('a');
  eventLink.href = '/events/'+event.id;
  const date = el('time');
  date.dateTime = event.start;
  const [m,d] = shortDate.format(new Date(event.start)).split(' ');
  date.append(el('small',m),el('b',d));
  const copy = el('span');
  copy.append(el('strong',event.title),el('span',event.time+'  ·  '+event.venue));
  eventLink.append(date,copy);
  row.append(eventLink);
  if (full) {
    const add = el('button','+ Add to calendar','add');
    add.setAttribute('aria-label','Add '+event.title+' to calendar');
    add.onclick = () => saveDate(event);
    row.append(add);
  } else eventLink.append(arrow());
  return row;
}

async function calendar() {
  const box = one('#events');
  const search = one('#search');
  const period = one('#period');
  const events = await request('/api/events').then(data=>data.events).catch(()=>null);
  if (!events?.length) {
    if (search) one('.filters').hidden=true;
    return notice(box,events?'No upcoming listings.':'Calendar temporarily unavailable.',calendarURL,'Check Visit New Bern');
  }
  let limit=12;
  function filter() {
    const today = Date.parse(isoDay.format()+'T12:00:00Z');
    const cut = Number(period?.value);
    const before = cut ? isoDay.format(today+cut*86400000) : '';
    const term = search?.value.toLowerCase().trim() || '';
    const list = events.filter(e=>Date.parse(e.start)>=Date.now() &&
        (!before||e.date<before) && (e.title+' '+e.venue).toLowerCase().includes(term));
    box.replaceChildren(...list.slice(0,search ? limit : 4).map(e=>eventRow(e,!!search)));
    if (!list.length) notice(box,search?'No matching events. Try another date or search.':'No upcoming listings.',calendarURL,'Visit New Bern');
    if (search) one('#more').hidden=list.length<=limit;
  }
  if (search) {
    search.oninput=period.onchange=()=>{limit=12;filter();};
    one('#clear').onclick=()=>{search.value='';period.value='all';limit=12;filter();search.focus();};
    one('#more').onclick=()=>{limit+=12;filter();};
  }
  filter();
}

async function attachStream(url) {
  const player = one('#player');
  const video = el('video');
  video.controls = true;
  video.playsInline = true;
  video.setAttribute('aria-label','New Bern 29 TV live stream');
  player.replaceChildren(video);
  let hls;
  function failed() {
    hls?.destroy();
    notice(player,'The stream is currently unavailable.','/watch','Try again');
  }
  video.addEventListener('error',failed,{once:true});
  if (!/\.m3u8(?:[?#]|$)/i.test(url) || video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src=url;
    return;
  }
  try {
    const {default:Hls} = await import('/assets/hls.min.mjs');
    if (!Hls.isSupported()) return failed();
    hls = new Hls();
    hls.on(Hls.Events.ERROR,(_,data)=>{ if(data.fatal) failed(); });
    hls.loadSource(url);
    hls.attachMedia(video);
  } catch { failed(); }
}

async function station() {
  const data = await loadPrograms().catch(()=>null);
  if (one('#guide')) renderGuide(one('#guide'),data);
  if (one('#player') && data?.streamUrl) attachStream(data.streamUrl);
  if (one('.lineup') && data?.programs.length) {
    const populate = () => {
      const {now,next} = nowNext(data.programs);
      const entry = now || next;
      const when = entry && new Date(entry.start);
      const date = when && (isoDay.format(when) === isoDay.format() ? '' : shortDate.format(when)+' ');
      one('.lineup').textContent = now ? 'On now  ·  '+now.title :
        next ? 'Up next  ·  '+date+clock.format(when)+' ET  ·  '+next.title : '';
    };
    populate();
    setInterval(populate,30000);
  }
}
if (one('#guide, #player, .lineup')) station();
if (one('#headlines, #city')) local();
if (one('#events')) calendar();
refreshWeather();
setInterval(()=>{if (!document.hidden) refreshWeather();},600000);
document.addEventListener('visibilitychange',()=>{if (!document.hidden) refreshWeather();});

enableMap();
const localDay = one('#local-day');
function showDate() {
  localDay.dateTime = isoDay.format();
  localDay.textContent = dateFormat({weekday:'long', month:'long', day:'numeric', year:'numeric'}).format();
}
if (localDay) {
  showDate();
  setInterval(showDate, 60000);
}

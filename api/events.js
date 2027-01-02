import {createHash} from 'node:crypto';
// Visit New Bern publishes its machine-readable Schema.org event list as JSON-LD.
// Only send listing facts and a link back to the calendar, never images or copy.
const url = 'https://visitnewbern.com/event-calendar/';
const source = 'Visit New Bern';
const timeZone = 'America/New_York';
const localDate = new Intl.DateTimeFormat('en-CA', {timeZone});
const localTime = new Intl.DateTimeFormat('en-US', {timeZone, hour:'numeric', minute:'2-digit'});

function clean(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/<[^>]*>/g, ' ').replace(/&amp;/gi, '&')
    .replace(/&#0?39;|&apos;/gi, "'").replace(/&quot;/gi, '"').replace(/&nbsp;/gi, ' ')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function listings(html) {
  for (const [,json] of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(json); } catch { continue; }
    const list = data?.mainEntity;
    if (list?.['@type'] === 'ItemList' && Array.isArray(list.itemListElement)) return list.itemListElement;
  }
  throw new Error('Calendar unavailable');
}

export function upcoming(html, now = Date.now()) {
  const events = new Map();
  for (const entry of listings(html)) {
    const item = entry?.item;
    if (item?.['@type'] !== 'Event' || (item.eventStatus && !/\/Event(Scheduled|Rescheduled)$/.test(item.eventStatus))) continue;
    const link = item.url || entry.url;
    if (typeof link !== 'string' || !/^https:\/\/visitnewbern\.com\/event-calendar\/e\/[a-z0-9_-]+\/?$/i.test(link)) continue;

    const title = clean(item.name);
    const place = clean(item.location?.name);
    const town = clean(item.location?.address?.addressLocality);
    if (!title || !(place || town) || /\b(private|residence)\b/i.test(place)) continue;
    const venue = place && town && town !== 'New Bern' && !place.includes(town) ? place + ', ' + town : place || town;

    const start = Date.parse(item.startDate);
    if (!Number.isFinite(start) || start < now || !/(Z|[+-]\d{2}:\d{2})$/.test(item.startDate)) continue;
    const end = /(?:Z|[+-]\d{2}:\d{2})$/.test(item.endDate||'') ? Date.parse(item.endDate) : NaN;
    const stamp = new Date(start).toISOString();
    // The guide uses this same key. Recurring events get separate station URLs.
    const id = createHash('sha256').update(JSON.stringify([link,stamp])).digest('hex').slice(0,20);
    const host = clean(item.organizer?.name);
    const address = clean(item.location?.address?.streetAddress);
    const publicField = (s,limit)=>s.length<=limit&&!/[<>@]|https?:|www\.|\b(?:private|residence|undisclosed)\b/i.test(s)?s:'';
    const organizer = publicField(host,100);
    const street = place && !/\b(?:private|residence|home|online|virtual)\b/i.test(title+' '+place) ? publicField(address,145):'';
    events.set(link + start, {
      id,title, venue, organizer,street, url:link, start:stamp, end:end > start ? new Date(end).toISOString() : null,
      date:localDate.format(start), time:localTime.format(start)
    });
  }
  return [...events.values()].sort((a,b) => a.start.localeCompare(b.start));
}

export async function listEvents({fetcher=fetch,now=Date.now()}={}) {
  const response = await fetcher(url, {
    headers: {'User-Agent':'New Bern 29 TV (https://newbern29.com)'},
    signal: AbortSignal.timeout(7000)
  });
  if(!response.ok||+response.headers?.get('content-length')>1800000)throw Error('Calendar unavailable');
  const html=await response.text();
  if(html.length>1800000)throw Error('Calendar unavailable');
  return upcoming(html,now);
}

export default async function handler(req,res) {
  if (!['GET','HEAD'].includes(req.method)) {
    res.setHeader('Allow','GET, HEAD');
    return res.status(405).end();
  }
  try {
    const events = await listEvents();
    res.setHeader('Cache-Control','public, max-age=30, s-maxage=300, stale-while-revalidate=60');
    return res.status(200).json({source,url,events});
  } catch {
    res.setHeader('Cache-Control','no-store');
    return res.status(503).json({source,url,events:[]});
  }
}

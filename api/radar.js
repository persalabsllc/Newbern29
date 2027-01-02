// NWS public products, always fetched from fixed endpoints. Keep the original
// radar image, marks, time and legend intact. No third-party browser requests.
// https://www.weather.gov/disclaimer · https://www.weather.gov/documentation/services-web-alerts
const districts = ['NCC049','NCZ193','NCZ194']; // county, Northern and Southern Craven
const sources = {
  still: 'https://radar.weather.gov/ridge/standard/KMHX_0.gif',
  loop: 'https://radar.weather.gov/ridge/standard/KMHX_loop.gif',
  hourly: 'https://api.weather.gov/gridpoints/MHX/45,74/forecast/hourly',
  alerts: 'https://api.weather.gov/alerts/active?zone='+districts.join(',')
};
const minute = 60000;
function check(ok) {
  if (!ok) throw Error('NWS product unavailable');
}
function stamp(str) {
  const t=typeof str==='string' ? Date.parse(str) : NaN;
  check(Number.isFinite(t));
  return t;
}
function recent(str,now,max) {
  const t=stamp(str);
  check(t >= now-max && t <= now+minute);
  return t;
}

async function readBytes(response,limit) {
  check(response.body && Number(response.headers.get('content-length')||0)<=limit);
  const buffers=[];
  let bytes=0;
  for await (const part of response.body) {
    bytes+=part.length;
    check(bytes<=limit);
    buffers.push(part);
  }
  return Buffer.concat(buffers);
}

export function cravenAlerts(data,now) {
  check(data?.type==='FeatureCollection' && Array.isArray(data.features) && data.features.length<=200);
  const updated=recent(data.updated,now,5*minute);
  const alerts=[];
  for (const f of data.features) {
    const p=f?.properties;
    check(p?.status && p.scope && p.messageType);
    if (p.status!=='Actual' || p.scope!=='Public' || !['Alert','Update'].includes(p.messageType)) continue;
    const zones=[...(p.geocode?.UGC||[]),...(p.affectedZones||[]).map(path=>path.split('/').pop())];
    check(zones.length || p.areaDesc);
    if (!zones.some(code=>districts.includes(code)) && !/\bCraven\b/i.test(p.areaDesc||'')) continue;
    const sent=stamp(p.sent),expires=stamp(p.expires),ends=p.ends?stamp(p.ends):expires;
    if (Math.min(ends,expires)<=now) continue;
    check(sent<=now+minute && sent<expires);
    const row={sent,expires,ends,onset:p.onset?stamp(p.onset):null};
    // Return the official bulletin in full, never the agency's unfiltered JSON,
    // arbitrary external URLs, shortened instructions or an AI rewrite.
    for (const k of ['event','headline','senderName','areaDesc','description','instruction']) {
      check(p[k]==null || typeof p[k]==='string' && p[k].length<48000);
      row[k]=p[k]||'';
    }
    check(row.event && row.areaDesc && row.description);
    alerts.push(row);
  }
  return {updated,alerts:alerts.sort((a,b)=>b.sent-a.sent)};
}

export function newBernHours(data,now) {
  const p=data?.properties;
  check(p?.units==='us' && Array.isArray(p.periods));
  const updated=recent(p.updateTime,now,12*60*minute);
  const hour=60*minute;
  const hours=[];
  for (const row of p.periods) {
    const start=stamp(row.startTime),end=stamp(row.endTime);
    if (end<=now || start>=now+13*hour) continue;
    const temp=row.temperature,condition=row.shortForecast,precip=row.probabilityOfPrecipitation?.value;
    check(end-start===hour && row.temperatureUnit==='F' && Number.isFinite(temp) && temp>=-100 && temp<=160);
    check(typeof condition==='string' && condition.trim() && condition.length<=130);
    const rain=Number.isFinite(precip) && precip>=0 && precip<=100 ? Math.round(precip) : null;
    const wind=/^(?:\d{1,3}(?: to \d{1,3})? mph|Calm)$/i.test(row.windSpeed)
      ? ((/^[NEWS]{1,3}$/.test(row.windDirection)?row.windDirection+' ':'')+row.windSpeed) : '';
    hours.push({start,end,temp:Math.round(temp),condition,rain,wind});
  }
  hours.sort((a,b)=>a.start-b.start);
  check(hours.length && hours[0].start<now+hour);
  return {updated,hours};
}

export async function product(view,{fetcher=fetch,now=Date.now()}={}) {
  check(Object.hasOwn(sources,view));
  const bulletin=view==='alerts'||view==='hourly';
  const response=await fetcher(sources[view], {
    headers:{'User-Agent':'New Bern 29 TV (https://newbern29.com; newsroom@newbern29.com)',
      Accept:bulletin?'application/geo+json':'image/gif'},
    signal:AbortSignal.timeout(7500),redirect:'error'
  });
  check(response.status===200);
  const type=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (bulletin) {
    check(['application/geo+json','application/json'].includes(type));
    const bytes=await readBytes(response,1200000);
    const json=JSON.parse(bytes.toString('utf8'));
    return view==='hourly'?newBernHours(json,now):cravenAlerts(json,now);
  }
  check(type==='image/gif');
  const updated=recent(response.headers.get('last-modified'),now,20*minute);
  const bytes=await readBytes(response,view==='loop'?2500000:500000);
  check(bytes.length>1000 && ['GIF89a','GIF87a'].includes(bytes.subarray(0,6).toString('latin1'))
    && bytes.readUInt16LE(6)===600 && bytes.readUInt16LE(8)===550 && bytes.at(-1)===0x3b);
  return {bytes,updated};
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (!['GET','HEAD'].includes(req.method)) {
    res.setHeader('Allow','GET, HEAD');
    return res.status(405).end();
  }
  const params=new URL(req.url,'https://newbern29.com').searchParams;
  const view=params.get('view')??'still';
  if (!Object.hasOwn(sources,view) || params.size>1 || params.size && !params.has('view')) return res.status(400).end();
  try {
    const {bytes,updated,alerts,hours}=await product(view);
    const body=bytes||Buffer.from(JSON.stringify({updated,alerts,hours}));
    const seconds=Math.min(bytes?90:hours?300:30,Math.floor((updated+(bytes?20:hours?720:5)*minute-Date.now())/1000));
    check(seconds>0);
    res.setHeader('Content-Type',bytes?'image/gif':'application/json; charset=utf-8');
    res.setHeader('Cache-Control','public, max-age=0, s-maxage='+seconds+', must-revalidate');
    res.setHeader('X-NWS-Updated',String(updated));
    return res.status(200).end(req.method==='HEAD'?undefined:body);
  } catch {
    return res.status(503).end();
  }
}

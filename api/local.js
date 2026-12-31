const city = 'https://www.newbernnc.gov/newslist.php';
const county = 'https://www.cravencountync.gov/RSSFeed.aspx?CID=Home-1&ModID=1';

function plain(text) {
  const entities = {amp:'&', quot:'"', apos:"'", nbsp:' ', lsquo:'‘', rsquo:'’', ndash:'–', mdash:'—'};
  return text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,'')
    .replace(/&(\w+|#\d+);/g, (s,key) => key.startsWith('#') ? String.fromCodePoint(Number(key.slice(1))) : entities[key] || s)
    .replace(/\s+/g,' ').trim().slice(0,240);
}

async function read(url) {
  const response = await fetch(url, {
    headers:{'User-Agent':'New Bern 29 TV (https://newbern29.com)'},
    signal:AbortSignal.timeout(6500)
  });
  if (!response.ok) throw new Error('Announcements unavailable');
  return response.text();
}

async function cityUpdates() {
  const html = await read(city);
  const items = [];
  for (const block of html.split(/class=["']news-item["']/i).slice(1,12)) {
    const match = block.match(/<p>\s*([\s\S]{1,600}?)<a\s+href=["']\/?(news_detail_T\d+_R\d+\.php)["']/i);
    if (match && plain(match[1])) items.push({title:plain(match[1]),url:new URL(match[2],city).href});
  }
  return items;
}

async function countyUpdates() {
  const xml = await read(county);
  const items = [];
  for (const [,item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const url = item.match(/<link>(https:\/\/www\.cravencountync\.gov\/CivicAlerts\.aspx\?aid=\d+)<\/link>/i)?.[1];
    const title = plain(item.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
    const stamp = Date.parse(item.match(/<pubDate>([^<]+)<\/pubDate>/i)?.[1]);
    if (url && title && Number.isFinite(stamp)) items.push({title,url,date:new Date(stamp).toISOString()});
  }
  return items.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,12);
}

export default async function handler(req,res) {
  if (!['GET','HEAD'].includes(req.method)) return res.status(405).end();
  const [city,county] = await Promise.all([cityUpdates().catch(()=>[]),countyUpdates().catch(()=>[])]);
  const ttl = city.length && county.length ? 1800 : 120;
  res.setHeader('Cache-Control','public, max-age=60, s-maxage='+ttl+', stale-while-revalidate=120');
  return res.status(city.length || county.length ? 200 : 503).json({city,county});
}

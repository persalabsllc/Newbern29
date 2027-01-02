import {createHash} from 'node:crypto';

// Public civic coverage. A request can select an ID from an official listing,
// never supply a destination, a headline, story text or a private desk record.
const city='https://www.newbernnc.gov/newslist.php';
const county='https://www.cravencountync.gov/RSSFeed.aspx?CID=Home-1&ModID=1';
const feeds={city,county};
const maxBytes=1_200_000;
const fmt=new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'America/New_York'});
const entities={amp:'&',quot:'"',apos:"'",nbsp:' ',lt:'<',gt:'>',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',ndash:'–',mdash:'—'};
function clean(raw=''){
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi,'$1')
    .replace(/&(#x[0-9a-f]{1,8}|#\d{1,10}|\w+);/gi,(_,key)=>{
      if(key[0]!=='#')return Object.hasOwn(entities,key)?entities[key]:' ';
      const cp=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
      return cp>0&&cp<=0x10ffff&&!(cp>=0xD800&&cp<=0xDFFF)?String.fromCodePoint(cp):' ';
    })
    .replace(/<!--[\s\S]*?-->/g,' ').replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
    .replace(/<[^<>]{0,5000}>/g,' ').replace(/[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim();
}
const unsafe=/https?:|www\.|[@<>]|\b\d{3}[ )\-.]+\d{3}[ .-]\d{4}\b|\b(?:unconfirmed|unverified|suspect|arrest\w*|wanted|shooting|homicide|fatal\w*|domestic violence|missing (?:person|child|teen)|child abuse|suicide|victim|sexual assault|overdose|ongoing investigation)\b/i;
const sensitive=/\b(?:boil water|do not use|warning|alert|evacuat\w*|shelter in place|emergency|all clear|rescinded|lifted|cancel(?:l)?(?:ed|ation)|postponed|rescheduled|correction|retracted|superseded|withdrawn)\b/i;
const validTitle=s=>s.length>2&&s.length<=240&&!unsafe.test(s);
export const isCivicId=id=>typeof id==='string'&&/^(?:city|county)-[1-9]\d{0,8}$/.test(id);
const fact=(label,value)=>({label,value});

// Original newsroom copy, reported against these specific dated documents.
// Never attach an old brief to a new, corrected or repurposed announcement.
const releaseTag=x=>createHash('sha256').update((x.sourceTitle+' '+x.summary).toLowerCase().replace(/[^a-z0-9]/g,'')).digest('hex').slice(0,24);
const briefs={
  // From the Clocktower, January 2027, page 1. The linked PDF and the
  // masthead identify January despite the older download-link caption.
  'city-405':{
    matches:x=>x.sourceTitle==='January 2027 Newsletter'&&x.url.endsWith('/news_detail_T16_R405.php'),
    title:'Three chances to weigh in on New Bern’s next budget',
    paragraphs:[
      'New Bern asked residents to help set spending priorities for the 2027–28 city budget. The city’s January newsletter lists three hourlong sessions, each at a different community or recreation center.',
      'City staff also want feedback on the draft strategic plan. Residents who can’t attend can use the survey code on the first page of the January newsletter.',
      'The city also outlined how to put out a Christmas tree. Remove lights and decorations from natural trees and cut them into pieces no longer than five feet before leaving them at the curb. Artificial trees go out unboxed on bulk waste day.'
    ],
    facts:[
      fact('Jan. 9, 2027','9–10 a.m. at Stanley A. White Recreation Center, 601 Third Ave.'),
      fact('Jan. 21, 2027','6–7 p.m. at West New Bern Recreation Center, 1225 Pine Tree Drive'),
      fact('Jan. 26, 2027','2–3 p.m. at Pleasant Hill Community Center, 424 N.C. 55')
    ]
  },
  // County News Flash, Dec. 18, 2026, flight details.
  'county-1093':{
    matches:x=>x.date?.startsWith('2026-12-18')&&releaseTag(x)==='a7be4aeca0b29a05b261c5b9',
    title:'New Bern to get two daily nonstop flights to Washington Dulles',
    paragraphs:[
      'Craven County announced a May 27, 2027, start date for nonstop service from Coastal Carolina Regional Airport to Washington Dulles. The schedule calls for two flights a day on 50-seat regional jets.',
      'For a traveler starting in New Bern, the route puts Washington within a single flight and opens up connections through United’s Dulles hub.',
      'SkyWest Airlines will operate the flights under the United Express name. The county announcement describes the planned service. Confirm departure times with the airline before booking.'
    ],
    facts:[fact('Route','New Bern (EWN) to Washington Dulles (IAD)'),fact('Scheduled start','May 27, 2027'),fact('Aircraft','50-seat CRJ200')]
  },
  // County News Flash, Dec. 8, 2026, final paragraph gives local award and scope.
  'county-1089':{
    matches:x=>x.date?.startsWith('2026-12-08')&&releaseTag(x)==='c7209db38e2e768fbf80595c',
    title:'Grant funds an accessible kayak launch and dock repairs at Latham Whitehurst',
    paragraphs:[
      'A $147,500 state grant will help Craven County install an accessible kayak launch at Latham Whitehurst Nature Park and replace boards on the dock, including the overlook and fishing pier.',
      'The local award is one of ten coastal access grants totaling more than $1.8 million statewide. Craven County put the start of dock work in early 2027 in its December announcement.'
    ],
    facts:[fact('County award','$147,500'),fact('Dock surface','About 2,000 square feet'),fact('Planned start','Early 2027 for dock work')]
  },
  // County News Flash, Dec. 8, 2026, reorganization and district breakdown.
  'county-1091':{
    matches:x=>x.date?.startsWith('2026-12-08')&&releaseTag(x)==='8082348b5483622dc3c4548f',
    title:'Craven commissioners elect Jones and Bucher to lead the board',
    paragraphs:[
      'Craven County commissioners picked Jason R. Jones as chair and Dennis “Denny” Bucher as vice chair at their Dec. 7, 2026, reorganization meeting. The board began a four-year term.',
      'The leadership vote connects two parts of the county. Jones represents District 2, which includes Dover and Cove City. Bucher represents District 7, which includes James City and much of downtown New Bern.',
      'Chadwick Howard returned in District 6 and Beatrice Smith returned in District 3. The other three seats changed hands.'
    ],
    facts:[fact('District 1','Joshua Whitford · including Bridgeton and Vanceboro'),fact('District 4','Guy D. Smith · including River Bend and Trent Woods'),fact('District 5','Theron McCabe · including much of Harlowe and Havelock')]
  }
};
function reviewed(row){
  const brief=briefs[row.id];
  return brief&&brief.matches(row)&&!sensitive.test(row.sourceTitle+' '+row.summary)?brief:null;
}
function rowData(row){
  const {id,source,sourceTitle,date,url}=row;
  return {id,source,sourceTitle,date,url,title:reviewed(row)?.title||sourceTitle};
}

function field(item,name){
  return clean(item.match(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+name+'>','i'))?.[1]);
}
function parseRows(scope,raw,now){
  const rows=new Map();
  if(scope==='city'){
    if(!/class=["']news-item["']/i.test(raw))throw Error('City list unavailable');
    for(const block of raw.split(/class=["']news-item["']/i).slice(1,100)){
      const match=block.match(/<p>\s*([\s\S]{1,800}?)<a\s+href=["']\/?(news_detail_T\d{1,6}_R([1-9]\d{0,8})\.php)["']/i);
      if(!match)continue;
      const id='city-'+match[3],sourceTitle=clean(match[1]);
      if(validTitle(sourceTitle)&&!rows.has(id))rows.set(id,{id,source:'City of New Bern',sourceTitle,date:null,url:new URL(match[2],city).href,summary:''});
    }
  }else{
    if(!/<rss\b/i.test(raw)||!/<\/rss>/i.test(raw))throw Error('County list unavailable');
    for(const [,chunk] of raw.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)){
      const url=field(chunk,'link');
      const match=url.match(/^https:\/\/www\.cravencountync\.gov\/CivicAlerts\.aspx\?aid=([1-9]\d{0,8})$/i);
      const stamp=Date.parse(field(chunk,'pubDate')),sourceTitle=field(chunk,'title'),summary=field(chunk,'description').slice(0,1200);
      if(!match||!validTitle(sourceTitle)||!Number.isFinite(stamp)||stamp>now+300000)continue;
      const id='county-'+match[1];
      if(!rows.has(id))rows.set(id,{id,source:'Craven County',sourceTitle,date:new Date(stamp).toISOString(),url,summary});
    }
  }
  return [...rows.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
}
async function read(url,fetcher,signal,countyId){
  const r=await fetcher(url,{headers:{'User-Agent':'New Bern 29 TV (https://newbern29.com; newsroom@newbern29.com)'},redirect:'manual',signal});
  if(countyId&&[301,302,307,308].includes(r.status)){
    const location=r.headers.get('location');
    const expected='/m/newsflash/home/detail/'+countyId;
    if(!location||location.toLowerCase()!==expected)throw Error('Unrecognized announcement redirect');
    return read(new URL(expected,county).href,fetcher,signal);
  }
  if(!r.ok||Number(r.headers?.get('content-length'))>maxBytes)throw Error('Announcements unavailable');
  if(!r.body?.getReader){
    const body=await r.text();
    if(body.length>maxBytes)throw Error('Large feed');
    return body;
  }
  const reader=r.body.getReader(),decoder=new TextDecoder();
  let bytes=0,body='';
  for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    bytes+=value.byteLength;
    if(bytes>maxBytes){await reader.cancel();throw Error('Large feed')}
    body+=decoder.decode(value,{stream:true});
  }
  return body+decoder.decode();
}
async function list(scope,fetcher,now){
  return parseRows(scope,await read(feeds[scope],fetcher,AbortSignal.timeout(8500)),now);
}
export async function getLocalListings({fetcher=fetch,now=Date.now()}={}){
  const readList=async(scope,n)=>(await list(scope,fetcher,+now)).slice(0,n).map(rowData);
  const [city,county]=await Promise.all([readList('city',11).catch(()=>[]),readList('county',12).catch(()=>[])]);
  return {city,county};
}

function extractContent(row,html){
  // Only the announcement itself, never site navigation or "related news".
  if(row.id.startsWith('county-')){
    const title=clean(html.match(/<h1[^>]*article-header-title[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
    if(title!==row.sourceTitle)return '';
    return clean(html.match(/<div class=["']article-content[^"']*["']>([\s\S]*?)<\/div>\s*<hr/i)?.[1]).slice(0,6000);
  }
  if(clean(html.match(/<h2 class=["']page-title["']>([\s\S]*?)<\/h2>/i)?.[1])!==row.sourceTitle)return '';
  return clean(html.match(/<!--Center Content Area Starts-->([\s\S]*?)(?:<div class="inner-slider"|<!--Center Content Area Ends-->)/i)?.[1]).slice(0,6000);
}
function factList(row,body){
  // Select only identifiable factual fields. No generated emergency instructions,
  // private names, quotes, copied descriptions, or guesses about the date's role.
  const text=[row.sourceTitle,row.summary,body].join(' ');
  if(sensitive.test(text)||unsafe.test(row.sourceTitle)||/\b(?:investigation|suspect|victim|arrested|injur\w*|fatal\w*|minor child)\b/i.test(text))return [];
  const facts=[];
  function select(label,pattern){
    const values=[...new Set([...text.matchAll(pattern)].map(m=>m[0]))];
    if(values.length)facts.push(fact(label,values.slice(0,3).join(' · ')));
  }
  select('Dates mentioned',/\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.? (?:[12]\d|3[01]|[1-9])(?:st|nd|rd|th)?,? 20\d{2}\b/gi);
  select('Times mentioned',/\b(?:1[0-2]|0?[1-9])(?::[0-5]\d)? ?[ap]\.?m\b\.?/gi);
  select('Places mentioned',/\b(?:Stanley A\.? White Recreation Center|Pleasant Hill Community Center|West New Bern Recreation Center|New Bern City Hall|Craven County Courthouse|Union Point Park|Latham Whitehurst Nature Park|Craven County Administration Building|New Bern Riverfront Convention Center|Coastal Carolina Regional Airport|Fort Totten Park|Lawson Creek Park|Martin Marietta Park|Kafer Park|Glenburnie Park|Havelock Tourist (?:and|&) Event Center|Brice['’]?s Creek|James City|Dover|Cove City|Vanceboro|Havelock|Trent Woods|River Bend|Bridgeton|Fort Barnwell|Fairfield Harbour)\b/gi);
  select('Roads mentioned',/\b(?:U\.?S\.?|N\.?C\.?|SR)[ -]\d{1,4}\b|\b(?:Neuse Boulevard|Broad Street|Trent Road|Glenburnie Road|Dr\.? Martin Luther King Jr\.? Boulevard|Old Cherry Point Road|Front Street|George Street|Pollock Street|Craven Street|East Front Street|South Front Street|Middle Street)\b/gi);
  select('Amounts mentioned',/\$(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?(?: (?:million|billion|thousand))?\b/gi);
  return facts;
}
export async function getLocalDetail(id,{fetcher=fetch,now=Date.now()}={}){
  if(!isCivicId(id))return null;
  const scope=id.split('-')[0];
  const row=(await list(scope,fetcher,+now)).find(x=>x.id===id);
  if(!row)return null;
  const base={...rowData(row),checkedAt:new Date(+now).toISOString()};
  const copy=reviewed(row);
  if(copy)return {...base,paragraphs:copy.paragraphs,facts:copy.facts,limited:false,...(scope==='city'?{action:'January 2027 newsletter and survey'}:{})};
  let body='';
  if(!sensitive.test(row.sourceTitle+' '+row.summary)){
    try{
      const html=await read(row.url,fetcher,AbortSignal.timeout(4200),scope==='county'?id.split('-')[1]:undefined);
      body=extractContent(row,html);
    }catch{ /* The RSS text can still contain verified dates or public venues. */ }
  }
  const facts=factList(row,body);
  const issued=row.date?' on '+fmt.format(new Date(row.date)):'';
  const paragraphs=[row.source+' published this notice'+issued+'. '+(facts.length?'These details appear in the announcement. Check the original for changes before making plans.':'See the original notice for the latest details and any instructions.')];
  return {...base,facts,paragraphs,limited:true};
}

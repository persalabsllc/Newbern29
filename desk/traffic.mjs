// GO!NC DriveNC/TIMS Incidents Points. Layer 1 and the old eapps APIs retired in 2026.
// https://www.arcgis.com/home/item.html?id=fde637b814884857aa06d133fef1b6c8
const layer = 'https://services.arcgis.com/NuWFvHYDMVmmxMeM/ArcGIS/rest/services/NCDOT_TIMS_Incidents/FeatureServer/0/query'
const fields = 'Id,Road,Reason,Condition,Detour,DriveNCLink,Latitude,Longitude,EventName,LanesAffected,EventType,EventSubType,StartDateTime,EndDateTime,LastUpdateDateTime,IsFullClosure,Direction,CountyName,Location'
export const trafficUrl = layer + '?' + new URLSearchParams({
  f: 'json', where: "UPPER(CountyName) LIKE '%CRAVEN%'", outFields: fields, returnGeometry: 'false'
})
const MIN = 60_000
const text = value => String(value ?? '').replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim()
const key = value => text(value).toLowerCase().replace(/[ -]/g, '')
const date = ms => Number.isSafeInteger(ms) && ms >= 946684800000 && ms < 4102444800000 ? new Date(ms).toISOString() : null
const usable = (t, now, age) => Number.isFinite(t) && t <= now + MIN && now-t <= age*MIN
const incidentUrl = id => 'https://www.drivenc.gov/Event/Incidents/' + id + '?lang=en'
const unsafe = /\b(?:tests?|testing|exercises?|drills?|simulation|training|mock|dummy|demo|cancel\w*|clear(?:ed|ing)?|re-?open\w*|resolved|unconfirmed|unverified|possible|unfounded|no (?:crash|collision|accident|closure)|not (?:a |an )?(?:crash|closed|collision|accident)|incorrect|false alarm|mistake|investigat\w*|fatal\w*|death\w*|died|deceased|injur\w*|victim\w*|trapped|medical|ambulance|police|sheriff|officer|shoot\w*|law enforcement|pursuit|suspect|pedestrian|child\w*|evacuat\w*|hazmat|hazardous|scheduled|planned|upcoming|future|overnight|construction|maintenance|detainment|standoff|suicide|gun\w*|weapon\w*|school bus|avoid area|tactical|credible threat)\b|\b(?:will|may|might|could) (?:be )?clos/i
const allowedClosures = new Set(['flooding','debris','debrisonroadway','downedtree','treeinroadway','fallenwire','downedpowerlines','washout','emergencyroadwork','rockslide','mudslide','sinkhole','highwater','ice','snow','bridgeout','disabledvehicle'])
const directions = new Map(['Northbound','Southbound','Eastbound','Westbound','Both Directions','All Directions'].map(v=>[key(v),v]))
const fmt = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'})
const roadName = s=>text(s).replace(/\b(US|NC|SR|I)-(?=\d)/gi,'$1 ')
const street = /^(?:(?:US|NC|SR|I) \d{1,5}(?: [NESW]| [NSEW]B| BR| BYP| Bus| Bypass| Business| Hwy [NESW])?|[A-Za-z][A-Za-z.'-]*(?: [A-Za-z0-9][A-Za-z0-9.'-]*){0,7} (?:Ave(?:nue)?|St(?:reet)?|Dr(?:ive)?|Way|Lane|Ln|Tr(?:ail)?|Trl|Ct|Court|Rd|Road|Blvd|Boulevard|Hwy|Highway|Pkwy|Parkway|Loop|Ext|Bridge|Circle|Cir|Bypass|Byp|Plaza|Place|Pl|Turnpike|Tpke)(?: [NSEW])?)$/i
const marker = s=>s.length<=65 && (street.test(s) || /^(?:Exit \d{1,4}[A-Z]?|mile marker \d{1,4}(?:\.\d+)?)$/i.test(s))
const scalar = s=>!/[<>@#_{}:!;\[\]\/\\=\u200b-\u200f\u202a-\u202e]/i.test(s)

// Use the agency's templated location, never a freeform reason, detour, or inferred address.
// No match or conflicting directions still gives editors the source, but cannot publish.
function extract(a, road, full) {
  const source = roadName(a.Location)
  const code = key(a.Direction)
  const stated = directions.get(code) || ''
  if (!scalar(road) || road.length>65 || !street.test(road) || !/\bin Craven County\b/i.test(source)) return null
  if (code && code !== 'unknown' && !stated) return null
  const prefix = /^(?:The (?:\d+ )?(?:left|right|center|middle|outside|inside) (?:lanes?|shoulder) (?:is|are) closed on |All lanes are closed on |Use caution on |[A-Za-z ]{2,42} on )/i
  const cut = source.replace(prefix,'')
  if (!cut.toLowerCase().startsWith(road.toLowerCase()+' ')) return null
  const after = cut.slice(road.length).trim()
  const dir = after.match(/^(?:CLOSED )?(?:in )?((?:North|South|East|West)bound|Both Directions|All Directions)\b/i)
  const explicit = directions.get(key(dir?.[1])) || ''
  if (explicit && stated && explicit!==stated) return null
  const loc = after.slice(dir?.[0].length || 0).trim().replace(/^CLOSED /i,'')
  const segment = loc.replace(/^in Craven County /i,'').split(/ in Craven County\b|\. (?:All lanes |ID[: ])/i)[0].trim()
  const m = segment.match(/^(at|past|near|before|from) (.+)$/i)
  if (!m || !scalar(segment)) return null
  const points=m[2].split(/ to /i)
  if (points.length !== (m[1].toLowerCase()==='from' ? 2 : 1) || !points.every(marker)) return null
  const saysClosed = /^(?:all lanes are closed on |.{2,85}? CLOSED (?:in |at |past |near |before |from ))|\. all lanes (?:are )?closed\b/i.test(source) && !/^(?:the |use caution )/i.test(source)
  if (full !== saysClosed) return null
  return { direction:stated || explicit,location:m[1].toLowerCase()+' '+m[2] }
}

export function parseTraffic(a, now = Date.now(), upstreamAt = null) {
  if (!a || typeof a !== 'object' || typeof a.CountyName !== 'string') throw Error('NCDOT incident fields missing')
  const county = text(a.CountyName)
  if (!county.split(/[,;\/]/).some(c=>/^craven(?: county)?$/i.test(c.trim()))) return null
  const start=date(a.StartDateTime),at=date(a.LastUpdateDateTime),end=date(a.EndDateTime)
  if (!Number.isSafeInteger(a.Id) || a.Id<=0 || !start || !at || (a.EndDateTime!=null && !end) ||
      !text(a.Road) || !text(a.EventType) || !text(a.Condition)) throw Error('NCDOT incident schema/date changed')
  const type = key(a.EventType), sub = key(a.EventSubType), condition=key(a.Condition)
  const active = a.StartDateTime<=now && (!end || a.EndDateTime>now)
  const old = end && a.EndDateTime<=now
  if (old) return null
  const report = text(a.Location)
  const road = roadName(a.Road)
  const closed = condition==='closed' && ['true','yes','1'].includes(key(a.IsFullClosure))
  const plan = type==='roadwork' || /construction|maintenance|^(?:roadwork|specialevent|parade)$/i.test(sub) || type==='specialevents'
  const collision = ['crash','vehiclecrash','collision','accident'].includes(sub) && ['accidentsandincidents','closures'].includes(type)
  const kind = plan ? 'planned' : collision ? 'crash' : closed ? 'closure' : 'traffic'
  const loc=extract(a,road,closed)
  const direction=loc?.direction || directions.get(key(a.Direction)) || ''
  const location=loc?.location || ''
  const countyOk=/^craven(?: county)?$/i.test(county)
  const lat=Number.isFinite(a.Latitude)?a.Latitude:null, lon=Number.isFinite(a.Longitude)?a.Longitude:null
  // Bounds are only a sanity check in addition to two matching county indications.
  const geoOk=lat>=34.74 && lat<=35.5 && lon>=-77.65 && lon<=-76.39
  const urgent=active && !plan && (closed || collision || condition==='partialaccess')
  const priority = urgent ? (closed?'breaking':'urgent') : !active && fmt.format(now)!==fmt.format(a.StartDateTime) ? 'tomorrow' : 'today'
  const desc=[report,a.Reason,a.LanesAffected,a.Detour,a.EventName,a.EventSubType].map(text).join(' ')
  const bulletin=report.match(/\bID\s+([0-9]{10,12})\.?$/i)?.[1]
  const id = bulletin ? 'atms-'+bulletin : 'tims-'+a.Id
  const lanes=text(a.LanesAffected)
  const coherent = closed
    ? type==='closures' && /^all lanes (?:are )?(?:closed|blocked)\.?$/i.test(lanes)
    : ['open','partialaccess'].includes(condition) && ['false','no','0'].includes(key(a.IsFullClosure)) && type!=='closures' && !/^all lanes (?:are )?(?:closed|blocked)/i.test(lanes)
  const auto = !!(report.length<=650 && urgent && countyOk && geoOk && loc && coherent && !unsafe.test(desc) && !text(a.EventName) &&
    (collision ? /\b(?:crash|collision|accident)\b/i.test(report) : closed && allowedClosures.has(sub)) &&
    usable(a.StartDateTime,now,20) && usable(a.LastUpdateDateTime,now,15) && (!end || a.EndDateTime>now+MIN) &&
    a.LastUpdateDateTime >= a.StartDateTime-5*MIN && text(a.DriveNCLink)===incidentUrl(a.Id))
  const label = {planned:'Road work / planned event',crash:'Crash',closure:'Road closure',traffic:'Traffic notice'}[kind]
  return {id, title:[label+' on '+road,direction,location].filter(Boolean).join(' ').slice(0,215),
    body:report.slice(0,650), url:incidentUrl(a.Id), at, start, end, priority, road, direction, location, kind, active,
    closed, lanes, resolved:false, auto, lat, lon, upstreamAt}
}

async function read(url, fetcher, timeout, limit) {
  const res=await fetcher(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(timeout)})
  if (!res.ok) throw Error('NCDOT HTTP '+res.status)
  if (Number(res.headers?.get('content-length'))>limit) throw Error('Oversized NCDOT response')
  const raw=await res.text()
  if (raw.length>limit) throw Error('Oversized NCDOT response')
  return { raw, modified:Date.parse(res.headers?.get('last-modified')) }
}
const decode = s=>text(s.replace(/&(?:#39|#x27|apos);/gi,"'").replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&nbsp;/g,' '))

// The public ArcGIS mirror refreshes every five minutes. DriveNC sometimes already shows a
// different lane state or "Item Not Found". Disappearance is never a confirmed reopening.
export async function verifyTraffic(item,{fetcher=fetch,now=Date.now()}={}) {
  if (!item.auto || !item.active || item.resolved || !usable(Date.parse(item.at),now,15) ||
      !usable(Date.parse(item.start),now,20) || (item.end && Date.parse(item.end)<=now+MIN) ||
      !/^https:\/\/www\.drivenc\.gov\/Event\/Incidents\/\d+\?lang=en$/.test(item.url)) return false
  try {
    const {raw}=await read(item.url,fetcher,4200,500000)
    const detail = raw.match(/<meta\s+property="og:description"\s+content="([^"]*)"/i)?.[1]
    if (!detail || decode(detail)!==item.body) return false
    const rows = [...raw.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(m=>decode(m[1].replace(/<[^>]*>/g,' '))).join(' ')
    return /\bLast Updated\b/i.test(rows) && !unsafe.test(rows) && !/\b(?:recurrence|item not found)\b/i.test(rows)
  } catch { return false }
}

export async function traffic({now=Date.now(),fetcher=fetch}={}) {
  now=+now
  const {raw,modified}=await read(trafficUrl,fetcher,7500,2500000)
  const json=JSON.parse(raw)
  if (json?.error || !Array.isArray(json?.features) || json.exceededTransferLimit) throw Error('Incomplete NCDOT feed')
  if (Number.isFinite(modified) && !usable(modified,now,15)) throw Error('NCDOT feed timestamp is stale or invalid')
  const upstreamAt = date(modified)
  const unique=new Map()
  for (const feature of json.features) {
    const item=parseTraffic(feature?.attributes,now,upstreamAt)
    if (!item) continue
    const prior=unique.get(item.id)
    if (prior) {
      if (prior.body!==item.body || prior.kind!==item.kind || prior.closed!==item.closed || prior.direction!==item.direction || !item.auto) prior.auto=false
      continue
    }
    unique.set(item.id,item)
  }
  const items=[...unique.values()].sort((a,b)=>b.at.localeCompare(a.at))
  Object.defineProperty(items,'upstreamAt',{value:upstreamAt})
  const candidates=items.filter(item=>item.auto)
  await Promise.all(candidates.map(async (item,i)=>{
    if (!upstreamAt || i>=6 || !(await verifyTraffic(item,{fetcher,now}))) {
      item.auto=false;item.reviewReason='Confirm current traffic details with DriveNC'
    }
  }))
  return items
}

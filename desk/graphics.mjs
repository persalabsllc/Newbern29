// Offline, deterministic image composition. Text is drawn as glyphs from the station's
// bundled web fonts so serverless hosts need neither system fonts nor a network request.
import {readFileSync} from 'node:fs'
import sharp from 'sharp'
import opentype from 'opentype.js'
import {county, major, project, roads, towns, water} from './geo.mjs'

const clamp = (v,a,b)=>Math.max(a,Math.min(b,v))
const clean = (v,max=200)=>String(v??'').slice(0,max).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim()
function font(url) {
  const b=readFileSync(url)
  return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset+b.byteLength))
}
let assets
function load() {
  if (!assets) assets={
    logo:readFileSync(new URL('../public/assets/brand-light.svg',import.meta.url),'utf8')
      .replace(/<svg[^>]*>/,'<g transform="translate(46 27) scale(1.54)" stroke-linejoin="round">').replace('</svg>','</g>'),
    bold:font(new URL('../public/assets/inter-700.woff',import.meta.url)),
    regular:font(new URL('../public/assets/inter-400.woff',import.meta.url)),
    display:font(new URL('../public/assets/montserrat-700.woff',import.meta.url))
  }
  return assets
}
const width=(s,sz,f=load().bold)=>f.getAdvanceWidth(s,sz)
function type(s,x,y,sz,fill='#fff',face=load().bold,alignment='left',halo=0) {
  const dx=alignment==='right'?width(s,sz,face):alignment==='center'?width(s,sz,face)/2:0
  const d=face.getPath(s,x-dx,y,sz).toPathData(1)
  return (halo?`<path d="${d}" stroke="#062343" stroke-width="${halo}" stroke-linejoin="round"/>`:'')+`<path d="${d}" fill="${fill}"/>`
}
function fit(s,w,sz,f=load().bold) {
  return Math.min(sz,w/Math.max(.01,width(s,1,f)))
}
function lines(s,w,maxSize,limit,face) {
  if (!s) return {height:0,draw:()=>''}
  const words=s.split(' '), lengths=words.map(v=>width(v,1,face)), space=width(' ',1,face)
  // Balance lines at word boundaries. Never insert an ellipsis into a traffic location.
  const wrap=max=>{
    const parts=[]
    let row='',used=0
    for(let i=0;i<words.length;i++) {
      if(row && used+space+lengths[i]>max) {parts.push(row);row='';used=0}
      if(row){row+=' ';used+=space}
      row+=words[i];used+=lengths[i]
    }
    return [...parts,row]
  }
  let parts=[s],size=fit(s,w,maxSize,face)
  for(let rows=2;rows<=Math.min(words.length,limit)&&size<maxSize*.62;rows++) {
    let lo=Math.max(...lengths),hi=lengths.reduce((a,b)=>a+b+space,0)
    for(let i=0;i<16;i++) {
      const mid=(lo+hi)/2
      if(wrap(mid).length>rows)lo=mid
      else hi=mid
    }
    parts=wrap(hi)
    size=Math.min(...parts.map(line=>fit(line,w,maxSize,face)))
  }
  return {height:size*(1.1*parts.length-.08),draw:(x,y,color)=>parts.map((part,i)=>
    type(part,x,y+(i*1.1+.79)*size,size,color,face)).join('')}
}

export function mapPoint(lat,lon) {
  if (!Number.isFinite(lat)||!Number.isFinite(lon)||lat<34.8||lat>35.43||lon< -77.49||lon> -76.64) return null
  const [x,y]=project(lat,lon)
  let inside=false
  for (let i=0,j=county.length-1;i<county.length;j=i++) {
    const [ax,ay]=county[i], [bx,by]=county[j]
    if ((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax) inside=!inside
  }
  return inside?[x,y]:null
}

const townPositions={
  'New Bern':'wens','Havelock':'eswn','Dover':'wnes','Vanceboro':'enws',
  'Cove City':'nsew','James City':'eswn','River Bend':'wsne','Bridgeton':'enws'
}
// Shield centers come from points along labeled 2026 TIGER highway centerlines.
const shields=[['70',6650,8571],['70',8532,10366],['17',7786,8175],['17',6449,9687]]
const outside=(r,q)=>r[0]>q[2]||r[2]<q[0]||r[1]>q[3]||r[3]<q[1]
function mapSvg(point,h) {
  const W=1080, p=point||[7662,8890]
  // Keep a north-up overview, with more local detail when a position is known.
  const k=point?Math.max(.136,h/5910):Math.max(.085,h/7900)
  const cx=clamp(7662+(p[0]-7662)*.64,1320+W/2/k,14140-W/2/k)
  const cy=clamp(8890+(p[1]-8890)*.72,4910+h/2/k,12890-h/2/k)
  const tx=W/2-cx*k, ty=h/2-cy*k
  const position=([x,y])=>[Math.round(tx+x*k),Math.round(ty+y*k)]
  const [px,py]=position(p)
  const used=[[970,0,1080,128]]
  if (point) used.push([px-53,py-114,px+53,py+33])
  function available(r) {
    return r[0]>=22 && r[1]>=14 && r[2]<=W-22 && r[3]<=h-57 && used.every(q=>outside(r,q))
  }
  const labels=[]
  const cities=Object.entries(towns).filter(([name],i)=>point || i<5)
  for (let i=0;i<cities.length;i++) {
    const [name,pos]=cities[i], [x,y]=position(pos)
    const sz=i===0?37:i<3?31:25, labelWidth=width(name,sz)
    const blocked=point&&!outside([x-7,y-7,x+7,y+7],used[1])
    // Omit small nearby labels when their reference dot would be hidden by the pin.
    if(blocked&&i>=3)continue
    if(!blocked&&!available([x-7,y-7,x+7,y+7])) continue
    const choices={e:[x+14,y+.35*sz],w:[x-14-labelWidth,y+.35*sz],n:[x-labelWidth/2,y-18],s:[x-labelWidth/2,y+15+sz*.76]}
    if(blocked) {
      choices.w=[px-66-labelWidth,y+.35*sz]
      choices.e=[px+66,y+.35*sz]
      choices.s=[x-labelWidth/2,py+47+sz]
      choices.n=[x-labelWidth/2,py-130]
    }
    for(const dir of townPositions[name]||'ewsn') {
      const [left,b]=choices[dir]
      const r=[left-6,b-sz,left+labelWidth+6,b+sz*.33]
      if(!available(r))continue
      used.push(r,[x-10,y-10,x+10,y+10])
      labels.push(blocked?'':`<circle cx="${x}" cy="${y}" r="${i===0?8:6}" fill="white" stroke="#062343" stroke-width="4"/>`,
        type(name,left,b,sz,i<3?'#fff':'#e6f5ff',load().bold,'left',7))
      break
    }
  }
  for (const [num,sx,sy] of shields) {
    const [x,y]=position([sx,sy]), r=[x-29,y-27,x+29,y+27]
    if(!available(r))continue
    used.push(r)
    labels.push(`<g transform="translate(${x} ${y})"><path d="M-22-14L-13-18 Q-6-15 0-19 Q6-15 13-18L22-14 20 4 Q20 14 0 20 Q-20 14-20 4Z" fill="#f1f8ff" stroke="#052042" stroke-width="3"/>`,
      type(num,0,8,23,'#082854',load().bold,'center'),'</g>')
  }
  const outline='M'+county.join(' ')+'Z'
  return `<defs>
    <linearGradient id="land" x2=".7" y2="1"><stop stop-color="#164775"/><stop offset="1" stop-color="#0b3468"/></linearGradient>
    <linearGradient id="fade" x2="0" y2="1"><stop stop-color="#031934" stop-opacity=".36"/><stop offset=".22" stop-color="#031934" stop-opacity="0"/><stop offset=".77" stop-color="#031934" stop-opacity="0"/><stop offset="1" stop-color="#031934" stop-opacity=".96"/></linearGradient>
    <linearGradient id="pin" x2=".4" y2="1"><stop stop-color="#ff5062"/><stop offset="1" stop-color="#e20021"/></linearGradient>
    <pattern id="grid" width="94" height="94" patternUnits="userSpaceOnUse"><path d="M94 0H0V94" fill="none" stroke="#bed6f8" stroke-opacity=".08" stroke-width="2"/></pattern>
  </defs>
  <rect width="1080" height="${h}" fill="#0b294b"/>
  <g transform="translate(${tx} ${ty}) scale(${k})" stroke-linejoin="round" stroke-linecap="round">
    <path d="${outline}" fill="url(#land)" stroke="#5597df" stroke-width="${2/k}" stroke-dasharray="${9/k} ${6/k}"/>
    <path d="${water}" fill="#0369ac" fill-rule="evenodd" stroke="#268ac8" stroke-width="${1.4/k}"/>
    <g fill="none">
      <path d="${roads}" stroke="#879fb7" stroke-width="${2.6/k}" opacity=".61"/>
      <path d="${major}" stroke="#142c48" stroke-width="${9/k}"/>
      <path d="${major}" stroke="#fcd692" stroke-width="${4.4/k}"/>
    </g>
  </g>
  <rect width="1080" height="${h}" fill="url(#grid)"/>
  <rect width="1080" height="${h}" fill="url(#fade)"/>
  ${labels.join('')}
  <g transform="translate(1015 72)">
    ${type('N',0,-18,24,'#fff',load().bold,'center')}
    <path d="M0-8L-16 34L0 25L16 34Z" fill="#ffffff"/><path d="M0-8L0 25L16 34Z" fill="#85bfff"/>
  </g>
  ${point?`<g transform="translate(${px} ${py})">
    <circle r="52" fill="#ff233f" opacity=".22"/><circle r="32" fill="#ff233f" opacity=".27"/>
    <ellipse rx="16" ry="7" fill="#001028" opacity=".53"/>
    <path d="M0 0 C-10-12-40-43-40-63A40 40 0 1 1 40-63C40-43 10-12 0 0Z" fill="url(#pin)" stroke="#fff" stroke-linejoin="round" stroke-width="5"/>
    <circle cy="-63" r="15" fill="#fff"/>
  </g>`:''}
  ${type(point?'Approximate location':'Craven County overview',38,h-23,25,'#ffffff')}
  ${type('Map data • U.S. Census Bureau, 2026',1042,h-23,22,'#dfecff',load().regular,'right')}`
}

function image(content,w,h,vh) {
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 1080 ${vh}">${content}</svg>`
  return sharp(Buffer.from(svg)).jpeg({quality:91,chromaSubsampling:'4:4:4'}).toBuffer()
}
export async function renderMap({lat,lon,width=1080,height=640}={}) {
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>4096||height>4096) throw Error('Invalid map size')
  const h=1080*height/width
  return image(mapSvg(mapPoint(lat,lon),h),width,height,h)
}

const timezone='America/New_York'
const stamp=new Intl.DateTimeFormat('en-US',{timeZone:timezone,month:'short',day:'numeric',year:'numeric'})
const clock=new Intl.DateTimeFormat('en-US',{timeZone:timezone,hour:'numeric',minute:'2-digit',timeZoneName:'short'})
const headings={crash:'Crash on',closure:'Closure on',traffic:'Traffic on',planned:'Road work on'}
export async function renderGraphic({title,subtitle,source,at=Date.now(),lat,lon,kind,road,direction,location,closed}={}) {
  const {bold,display,logo}=load()
  const traffic=Object.hasOwn(headings,kind)&&clean(road)
  const name=traffic?`${headings[kind]} ${clean(road,65)}`:clean(title)
  if (!name) throw Error('Graphic needs a headline')
  let second=traffic?[clean(direction),clean(location)].filter(Boolean).join(' '):clean(subtitle,260)
  if (traffic && kind==='crash' && closed===true) second+=second?' • All lanes closed':'All lanes closed'
  second=second.charAt(0).toUpperCase()+second.slice(1)
  const org=clean(source,96)||(traffic?'NCDOT / DriveNC':'New Bern 29 TV')
  const credit=lines(org,630,fit(org,630,46)<29?34:46,2,bold)
  const banner=traffic?'TRAFFIC ALERT':'BREAKING NEWS'
  const date=new Date(at)
  const first=lines(name,980,110,2,bold)
  const detail=lines(second,980,52,3,bold)
  const contentHeight=first.height+detail.height+(second?14:0)
  const mapY=Math.round(Math.max(465,255+contentHeight+26))
  const y=(mapY+238-contentHeight)/2
  const mapH=1164-mapY
  const map=mapSvg(mapPoint(lat,lon),mapH)
  return image(`
    <defs>
      <linearGradient id="night" x2="1" y2=".3"><stop stop-color="#031735"/><stop offset="1" stop-color="#062a5f"/></linearGradient>
      <linearGradient id="header" x2="1" y2=".1"><stop stop-color="#062151"/><stop offset=".45" stop-color="#0052c6"/><stop offset="1" stop-color="#012e60"/></linearGradient>
      <linearGradient id="red" x2="1" y2=".55"><stop stop-color="#cc0023"/><stop offset=".5" stop-color="#ef092a"/><stop offset="1" stop-color="#ba001f"/></linearGradient>
      <clipPath id="map-area"><rect width="1080" height="${mapH}"/></clipPath>
    </defs>
    <rect width="1080" height="1350" fill="url(#night)"/>
    <rect width="1080" height="156" fill="url(#header)"/>
    <path d="M518 0H1080V156H438Z" fill="url(#red)"/>
    <path d="M489 0H504L424 156H409Z" fill="white"/>
    <path d="M456 0H478L398 156H376Z" fill="#4a99ff"/>
    ${logo}
    ${type(banner,777,99,fit(banner,535,61,display),'#ffffff',display,'center')}
    <path d="M0 156H1080" stroke="#65bbff" stroke-width="5"/>
    ${type('CRAVEN COUNTY, NC',50,223,35,'#74c6ff',display)}
    ${first.draw(47,y,'#ffffff')}
    ${detail.draw(50,y+first.height+14,'#d7ebff')}
    <g transform="translate(0 ${mapY})" clip-path="url(#map-area)">${map}</g>
    <path d="M0 ${mapY}H1080M0 1164H1080" stroke="#459af4" stroke-width="4"/>
    ${type('SOURCE',50,1228,29,'#78caff',display)}
    ${credit.draw(49,1274-credit.height/2,'#fff')}
    ${type(stamp.format(date).toUpperCase(),1030,1228,29,'#78caff',display,'right')}
    ${type(clock.format(date),1030,1295,44,'#fff',bold,'right')}
    <path d="M0 1340H1080" stroke="#0879fc" stroke-width="20"/><path d="M0 1330H350L339 1350H0Z" fill="#ed1434"/>
  `,1080,1350,1350)
}

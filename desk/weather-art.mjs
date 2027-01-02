// Original broadcast illustrations for the exact public scene formats in briefing.mjs.
// No radar, current sun-position indicator, or externally loaded images.
import {readFileSync} from 'node:fs'
import opentype from 'opentype.js'
import sharp from 'sharp'

let font
function type(s,x,y,sz,max,fill='#fff',align='center') {
  if(!font) {
    const bytes=readFileSync(new URL('../public/assets/inter-700.woff',import.meta.url))
    font=opentype.parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
  }
  const size=Math.min(sz,max/font.getAdvanceWidth(s,1))
  const left=align==='center'?x-font.getAdvanceWidth(s,size)/2:x
  return `<path fill="${fill}" d="${font.getPath(s,left,y,size).toPathData(1)}"/>`
}
const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('')
const gradient=(id,colors,dir='x2="0" y2="1"')=>`<linearGradient id="${id}" ${dir}>${colors.map(([n,c])=>`<stop offset="${n}" stop-color="${c}"/>`).join('')}</linearGradient>`
const palette={
  day:[[0,'#054f9e'],[.5,'#229fe0'],[.73,'#96e9ff'],[1,'#21579f']],
  clouds:[[0,'#11386e'],[.55,'#528bb4'],[.85,'#9cc6d6'],[1,'#587c9e']],
  wet:[[0,'#071c40'],[.58,'#29527c'],[.85,'#6295ab'],[1,'#28486c']],
  dusk:[[0,'#121e54'],[.27,'#4a5594'],[.54,'#f2827b'],[.69,'#ffcb77'],[1,'#ec9252']],
  night:[[0,'#050e30'],[.66,'#244b85'],[.9,'#4a72ab'],[1,'#183967']]
}
const symbols=`<defs>
  ${gradient('gold',[[0,'#fffda7'],[.42,'#ffda49'],[1,'#ff9318']])}
  ${gradient('plume',[[0,'#fff'],[.56,'#f1faff'],[1,'#92c9fa']],'x1=".3" x2=".43" y2="1"')}
  ${gradient('back',[[0,'#c9e3ff'],[1,'#6794bf']])}
  ${gradient('aqua',[[0,'#aaf3ff'],[1,'#35beff']])}
  <radialGradient id="halo"><stop stop-color="#fff576" stop-opacity=".94"/><stop offset=".45" stop-color="#ffd952" stop-opacity=".39"/><stop offset="1" stop-color="#ffd032" stop-opacity="0"/></radialGradient>
  <g id="sun"><circle r="118" fill="url(#halo)"/>
    <g stroke="#ffdb52" stroke-width="10" stroke-linecap="round">${repeat(12,i=>`<path transform="rotate(${i*30})" d="M0-70V-89"/>`)}</g>
    <circle r="56" fill="url(#gold)" stroke="#ffeb8b" stroke-width="3"/>
  </g>
  <g id="moon">
    <path d="M-12-65 A67 67 0 1 0 66 9 A66 66 0 0 1-12-65Z" fill="url(#plume)"/>
    <path d="M42-78l4 16 15 4-15 4-4 16-4-16-15-4 15-4Z M73-35l2 9 9 2-9 2-2 9-2-9-9-2 9-2Z" fill="#fff8bb"/>
  </g>
  <path id="cloud" d="M-65 44C-120 44-124-28-73-34C-58-98 36-99 47-36C110-47 119 44 65 44Z"/>
  <path id="drop" d="M0-18C-3-11-12 1-12 6A12 12 0 1 0 12 6C12 1 4-9 0-18Z" fill="url(#aqua)"/>
  <path id="wind" d="M-24-6H4A8 8 0 1 0-4-14M-14 4H15A7 7 0 1 0 8-3M-20 13H5A6 6 0 1 1-1 19" fill="none" stroke="#caefff" stroke-width="4" stroke-linecap="round"/>
  <path id="snow" d="M0-14V14M-12-7L12 7M-12 7L12-7M-4-11L0-7 4-11M-4 11L0 7 4 11" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/>
</defs>`
function waterfront(tone,side){
  const dusk=tone==='dusk',night=tone==='night',H=dusk?251:318
  const water=dusk?'#ac6275':'#335e8b'
  // A waterfront silhouette, trestles and lights along the river. The horizon stays
  // below the information and behind the lower edge of the broadcast layout.
  return `<defs>
    ${gradient('sky',palette[tone])}
    ${gradient('water',[[0,water],[.2,dusk?'#493568':'#143e6b'],[1,'#041939']])}
    <linearGradient id="shade" x1="${side==='left'?0:1}" x2="${side==='left'?1:0}" y2="0">
      <stop stop-color="#061735" stop-opacity=".89"/><stop offset=".44" stop-color="#082045" stop-opacity=".73"/><stop offset=".73" stop-color="#071a40" stop-opacity=".12"/><stop offset="1" stop-color="#071a40" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="twilight"><stop stop-color="#ffe196"/><stop offset=".36" stop-color="#ff8063" stop-opacity=".48"/><stop offset="1" stop-color="#e4657f" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="720" height="400" fill="url(#sky)"/>
  ${dusk?`<ellipse cx="102" cy="239" rx="256" ry="167" fill="url(#twilight)"/><ellipse cx="618" cy="239" rx="255" ry="173" fill="url(#twilight)"/>`:''}
  ${night||dusk?repeat(38,i=>`<circle cx="${i*97%720}" cy="${i*i*37%127}" r="${.6+i%4*.24}" fill="white" opacity="${.23+i%4*.12}"/>`):''}
  <g fill="${dusk?'#ffe6bb':'#c2edff'}" opacity=".18">
    <path d="M0 75Q77 81 219 57Q130 78 0 96ZM720 97Q624 96 495 70Q660 95 720 81Z"/>
    <path d="M0 186Q95 170 242 183Q128 179 0 203ZM720 158Q604 179 514 168Q605 189 720 174Z"/>
    <path d="M0 125L111 116 19 128ZM720 140L633 143 713 130Z"/>
  </g>
  <g transform="translate(0 ${H})">
    <rect width="720" height="180" fill="url(#water)"/>
    <g fill="#102c51" opacity=".55">
      ${repeat(64,i=>`<path transform="translate(${i*12} 0) scale(1 ${.4+(i*13%23)/23})" d="M-3 1V-11Q-3-21 6-19Q14-16 11 0Z"/>`)}
    </g>
    <g fill="#0a2046">
      <path d="M0 1V-24L18-33 37-23V-15H61V-20H84V-11H101V-16L116-27 132-16V-11H163V-18H193V-9L223-16 246-8V-4H281V0Z"/>
      <path d="M42-8V-38H45V-49L50-55 55-49V-38H58V-8Z M50-55L47-48H53ZM667 0V-31H673V-45H677V-52H684V-45H688V-31H697V-18H720V1Z"/>
      <path d="M216-7Q432-10 480-25Q521-37 576-24L720-9V-3L571-18Q522-29 480-19Q417-2 216-2Z"/>
      ${repeat(14,i=>`<path d="M${238+i*33} 0v-${5+19*Math.exp(-(((238+i*33-528)/91)**2))}" stroke="#0a2046" stroke-width="5"/>`)}
    </g>
    ${repeat(62,i=>`<path d="M${(i*151)%722} ${3+(i*37)%(dusk?115:71)}h${8+i%19}" stroke="#b5eaff" stroke-opacity="${.02+i%6*.022}" stroke-width="1.8" stroke-linecap="round"/>`)}
    ${dusk||night?repeat(12,i=>`<circle cx="${i*62+19}" cy="-7" r="1.6" fill="#ffdd91"/><path d="M${i*62+16} 4h9m-6 6h4" stroke="#ffb770" stroke-width="2" opacity=".75"/>`):''}
  </g>
  ${dusk?'':`<rect width="720" height="400" fill="url(#shade)"/>`}`
}

function condition(summary) {
  const s=String(summary||'').toLowerCase()
  if(/thunder|t-storm/.test(s))return 'storm'
  if(/snow|sleet|flurr|wintry|ice pellets/.test(s))return 'snow'
  if(/rain|shower|drizzle/.test(s))return 'rain'
  if(/fog|haze|mist|smoke/.test(s))return 'fog'
  if(/partly|mostly sunny|mostly clear|few cloud|scattered cloud|increasing clouds|decreasing cloud/.test(s))return 'part'
  if(/cloud|overcast/.test(s))return 'cloud'
  if(/sunny|clear|fair/.test(s))return 'sun'
  if(/wind|breez/.test(s))return 'wind'
  return 'temp'
}
function symbol(icon,x,y,night) {
  const disk=night?'moon':'sun'
  let shape=''
  if(icon==='sun')shape=`<use href="#${disk}" transform="scale(1.33)"/>`
  else if(icon==='wind')shape='<use href="#wind" transform="scale(4.35)"/>'
  else if(icon==='temp')shape=`<path d="M-20 42V-71A20 20 0 0 1 20-71V42A39 39 0 1 1-20 42Z" fill="none" stroke="#fff" stroke-width="10"/>
    <circle cy="73" r="25" fill="url(#gold)"/><path d="M0 60V-21" stroke="#ffbf49" stroke-width="16" stroke-linecap="round"/>
    <path d="M38-61h29M38-30h18M38 1h29" stroke="white" stroke-width="8" stroke-linecap="round"/>`
  else {
    const wet=['storm','rain','snow','fog'].includes(icon), shift=wet?-23:icon==='part'?40:18
    shape+=icon==='part'?`<use href="#${disk}" transform="translate(46 -41) scale(.95)"/>`:
      `<use href="#cloud" fill="url(#back)" transform="translate(43 ${shift-50}) scale(.85)"/>`
    shape+=`<use href="#cloud" fill="#0b3267" opacity=".32" transform="translate(0 ${shift+7}) scale(1.15)"/>
      <use href="#cloud" fill="url(#plume)" stroke="#e2f6ff" stroke-width="2" transform="translate(0 ${shift}) scale(1.15)"/>`
    if(icon==='fog')shape+='<path d="M-77 56H89M-99 81H43M-58 106H72" stroke="#daefff" stroke-width="11" stroke-linecap="round"/>'
    if(icon==='rain'||icon==='snow')shape+=repeat(5,i=>`<use href="#${icon==='snow'?'snow':'drop'}" transform="translate(${(i-2)*39} ${i%2?89:61}) rotate(20)"/>`)
    if(icon==='storm')shape+='<path d="M4 8H42L10 59H32L-28 119-13 72H-38Z" fill="url(#gold)" stroke="#ffea73" stroke-width="2"/><use href="#drop" transform="translate(-70 58) rotate(20)"/><use href="#drop" transform="translate(65 79) rotate(20)"/>'
  }
  return `<g transform="translate(${x} ${y})">${shape}</g>`
}

const valid=v=>Number(v)>=-100 && Number(v)<=160
const toneFor=(icon,night)=>night?'night':['storm','rain','snow'].includes(icon)?'wet':['fog','cloud','temp'].includes(icon)?'clouds':'day'
function forecast(s) {
  const m=/^High (-?\d{1,3}(?:\.\d+)?)°(?: · Overnight low (-?\d{1,3}(?:\.\d+)?)°)?(?: · (\d{1,3}(?:\.\d+)?)% precipitation)?$/.exec(s.detail)
  if(!m||!valid(m[1])||m[2]&&!valid(m[2])||m[3]&&+m[3]>100)return null
  const [,high,low,pop]=m,icon=condition(s.headline),x=low?374:480,y=pop?92:115
  return waterfront(toneFor(icon,false),'right')+symbol(icon,147,173,false)+
    type('HIGH',x,y,24,138,'#ffde78')+type(high+'°',x,y+120,128,170)+
    (low?`<path d="M476 ${y-17}v144" stroke="#d9edff" stroke-opacity=".28" stroke-width="2"/>`+
      type('OVERNIGHT LOW',584,y,23,180,'#9adfff')+type(low+'°',584,y+120,128,170,'#c5edff'):'')+
    (pop?`<use href="#drop" transform="translate(322 278) scale(.8)"/>`+
      type(pop+'% precipitation',351,288,31,332,'#fff','left'):'')
}
function observed(s) {
  const m=/^(-?\d{1,3}(?:\.\d+)?)°F(?: · (.+))?$/.exec(s.headline)
  const t=/^Airport observation · ((?:1[0-2]|[1-9]):[0-5]\d (?:AM|PM)) ET$/.exec(s.detail)
  if(!m||!t||!valid(m[1]))return null
  const wind=/The wind was (\d{1,3}(?:\.\d+)?) miles per hour\.$/.exec(s.voice)?.[1]
  const windLabel=/Winds were calm\.$/.test(s.voice)?'Calm winds':wind&&+wind<=250?'Wind '+wind+' mph':''
  const hour=parseInt(t[1],10)%12+(t[1].endsWith('PM')?12:0)
  let icon=condition(m[2])
  const night=hour>=21||hour<5
  // Twilight depends on the date. Don't illustrate an unverified sun or moon.
  if(!night&&(hour<8||hour>=17)&&['part','sun'].includes(icon))icon='temp'
  return waterfront(toneFor(icon,night),'left')+symbol(icon,554,172,night)+
    type('OBSERVED '+t[1]+' ET',46,windLabel?78:102,25,359,'#a8e6ff','left')+
    type(m[1]+'°F',39,windLabel?220:251,167,378,'#fff','left')+
    (windLabel?'<use href="#wind" transform="translate(70 276) scale(.92)"/>'+type(windLabel,109,291,37,310,'#fff','left'):'')
}
function daylight(s) {
  const m=/^((1[0-2]|[1-9]):([0-5]\d) AM) · ((1[0-2]|[1-9]):([0-5]\d) PM) ET$/.exec(s.detail)
  if(!m)return null
  const duration=720+(m[5]%12-m[2]%12)*60+Number(m[6])-Number(m[3])
  if(duration<540||duration>930)return null
  const length=Math.floor(duration/60)+' hr '+duration%60+' min'
  return waterfront('dusk')+`
    <path d="M102 241Q360-103 618 241" fill="none" stroke="#fff4c6" stroke-width="4" stroke-dasharray="7 11" stroke-linecap="round"/>
    <path d="M102 241H618" stroke="#ffeebc" opacity=".8" stroke-width="2"/>
    <use href="#sun" transform="translate(360 69) scale(.56)"/>
    ${[102,618].map(x=>`<circle cx="${x}" cy="241" r="16" fill="#fff4a3" opacity=".42"/><circle cx="${x}" cy="241" r="9" fill="#fffddf"/>`).join('')}
    ${type('DAYLIGHT',360,159,24,220,'#161f49')}
    ${type(length,360,212,50,335,'#101b41')}
    ${type('SUNRISE',150,295,26,217,'#ffde89')}${type('SUNSET',570,295,26,217,'#ffde89')}
    ${type(m[1],150,350,52,247)}${type(m[4],570,350,52,247)}`
}

export async function weatherArt(scene) {
  if(!scene||typeof scene.detail!=='string'||scene.detail.length>140||typeof scene.headline!=='string'||scene.headline.length>120)return null
  const art=scene.label==='DAYLIGHT'?daylight(scene):scene.label==='NEW BERN'?observed(scene):
    ['NEW BERN FORECAST','TOMORROW’S FORECAST'].includes(scene.label)?forecast(scene):null
  if(!art)return null
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="720" height="400">${symbols}${art}</svg>`
  return sharp(Buffer.from(svg.replaceAll('<use href=', '<use xlink:href='))).png().toBuffer()
}

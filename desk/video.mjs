import {weatherArt} from './weather-art.mjs';
import {mkdtemp,readFile,writeFile,rm,copyFile,chmod} from 'node:fs/promises';
import {readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import sharp from 'sharp';
import opentype from 'opentype.js';
import {renderMap} from './graphics.mjs';

const run=promisify(execFile), W=720,H=1280,rate=22050;
let speaker;
async function voice(){
 if(speaker)return speaker;
 const dir=resolve('station-voice'),model=dir+'/en_US-ljspeech-medium.onnx';
 if(!existsSync(model)||!existsSync(dir+'/espeak-ng-data/phontab'))throw Error('Missing model');
 const {default:sherpa}=await import('sherpa-onnx-node');
 return speaker=new sherpa.OfflineTts({model:{vits:{model,tokens:dir+'/tokens.txt',dataDir:dir+'/espeak-ng-data'},numThreads:2,provider:'cpu',debug:false},maxNumSentences:1});
}
const faces={};
function font(name='inter-700'){
 if(faces[name])return faces[name];
 const b=readFileSync(resolve('public/assets/'+name+'.woff'));
 return faces[name]=opentype.parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
}
function block(text,x,y,w,h,max,ink='#fff',face='inter-700',center=false){
 const f=font(face),words=String(text||'').trim().split(/\s+/);
 const widths=words.map(v=>f.getAdvanceWidth(v,1)),space=f.getAdvanceWidth(' ',1);
 for(let size=max;size>0;size--){
   const rows=[];let width=0,row='';
   if(Math.max(...widths)*size>w)continue;
   words.forEach((word,i)=>{
     if(row&&(width+space+widths[i])*size>w){rows.push(row);row='';width=0}
     if(row){row+=' ';width+=space}
     row+=word;width+=widths[i]
   });
   rows.push(row);
   if(size*(rows.length*1.16-.16)>h)continue;
   return rows.map((r,i)=>{
     const dx=center?(w-f.getAdvanceWidth(r,size))/2:0;
     return '<path fill="'+ink+'" d="'+f.getPath(r,x+dx,y+size*(.82+1.16*i),size).toPathData(1)+'"/>'
   }).join('');
 }
 return '';
}
const svg=(s,w=W,h=H)=>Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'">'+s+'</svg>');
const when=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
async function slide(job,s,i,n){
 const map=Number.isFinite(s.lat)&&Number.isFinite(s.lon);
 const photo=await weatherArt(s)|| (map?await renderMap({lat:s.lat,lon:s.lon,width:W,height:400}):
   await sharp(resolve('public/assets/'+(i%2?'two-rivers':'harbor')+'.webp')).resize(W,400).png().toBuffer());
 const logo=await sharp(resolve('public/assets/brand-light.svg')).resize(214,66).png().toBuffer();
 const title=s.headline||job.title;
 const topper=job.rehearsal?'PRIVATE REHEARSAL':job.title.toUpperCase();
 const marks=Array.from({length:n},(_,a)=>'<rect x="'+(44+632*a/n)+'" y="893" height="6" width="'+(632/n-5)+'" fill="'+(a===i?'#ff3648':a<i?'#6fadf8':'#314b6c')+'"/>').join('');
 const art=svg('<defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#0a4481"/><stop offset="1" stop-color="#092039"/></linearGradient></defs>'+
 '<path fill="#061a31" d="M0 0h720v126H0z"/><path fill="#ff384f" d="M0 121h720v6H0z"/>'+
 block(topper,286,34,388,32,22,'#8acfff')+block(when.format(job.asOf||job.created)+' ET',286,70,389,26,21,'#fff','inter-400')+
 '<rect y="527" width="720" height="346" fill="url(#g)"/><path fill="#ff3146" d="M0 527h720v8H0z"/>'+
 '<rect y="507" x="44" width="450" height="53" fill="#be1133"/>'+
 block((s.label||'Newsroom').toUpperCase(),61,521,415,26,23)+
 block(title,44,584,612,134,55,'#fff','montserrat-700')+
 block(s.detail||'',46,729,602,75,30,'#d5eeff','inter-400')+
 block(s.source||'New Bern 29 TV',46,827,590,24,21,'#9bcfff')+marks+
 '<path d="M44 1118H642" stroke="#30527a" stroke-width="2"/>'+
 block('NEWBERN29.COM / TODAY',44,1141,415,26,22,'#9bcfff')+block('AI VOICE',520,1141,122,26,20,'#9bcfff'));
 return sharp({create:{width:W,height:H,channels:3,background:'#061629'}}).composite([{input:photo,left:0,top:127},{input:art},{input:logo,left:42,top:24}]).png().toBuffer();
}
function subtitles(text){
 const words=text.trim().split(/\s+/),list=[];
 while(words.length){
   let row=words.shift();
   while(words.length && row.length+words[0].length<65&&row.split(' ').length<11&&(!/[,?!;.]$/.test(row)||row.length<32))row+=' '+words.shift();
   list.push(row)
 }
 return list;
}
function sentences(value){
 return [...new Intl.Segmenter('en',{granularity:'sentence'}).segment(value)].flatMap(({segment})=>{
   const words=segment.trim().split(/\s+/),out=[];
   while(words.length)out.push(words.splice(0,Math.min(35,words.length)).join(' '));
   return out;
 }).filter(Boolean)
}
const ordinals='first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth twenty-first twenty-second twenty-third twenty-fourth twenty-fifth twenty-sixth twenty-seventh twenty-eighth twenty-ninth thirtieth thirty-first'.split(' ');
function timeText(original,h,m,period){
 if(+h===12&&+m===0)return period==='AM'?'midnight':'noon';
 const minutes=+m===0?'':+m<10?' oh '+Number(m):' '+m;
 const hour=Number(h)%12;
 const when=period==='AM'?' in the morning':hour<5?' in the afternoon':hour<9?' in the evening':' at night';
 return h+minutes+when
}
export function normalize(v){
 return v.replace(/New Bern 29(?: TV)?/gi,'New Bern twenty nine TV').replace(/newbern29\.com\/today/gi,'New Bern twenty nine dot com slash today')
  .replace(/\bNCDOT\b/g,'North Carolina D O T').replace(/\bNWS\b/g,'National Weather Service')
  .replace(/(\d)°F?/g,'$1 degrees').replace(/(\d)%/g,'$1 percent').replace(/\bUS[- ](?=\d)/g,'U S ').replace(/\bNC[- ](?=\d)/g,'N C ')
  .replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December) ([1-9]|[12]\d|3[01])\b/g,(_,m,n)=>m+' '+ordinals[Number(n)-1])
  .replace(/\b(1[012]|[1-9]):([0-5]\d) (AM|PM)\b/g,timeText)
  .replace(/\bState Road ([1-9]\d)([1-9]\d)\b/g,'State Road $1, $2')
  .replace(/\bDriveNC\b/g,'Drive N C')
  .replace(/\b(AM|PM)\b/g,(_,t)=>t[0]==='A'?'ay em':'pee em').replace(/&/g,' and ').replace(/\s+/g,' ').trim()
}
export async function renderVideo(job){
 const dir=await mkdtemp(join(tmpdir(),'news29-'));
 let stage='speech';
 try{
   const tts=await voice();
   const chunks=[],frames=[];let elapsed=0;
   const scenes=job.scenes;
   if(!scenes?.length||scenes.length>22)throw Error('Invalid scenes');
   for(const [i,s] of scenes.entries()){
     stage='graphics';
     const base=await slide(job,s,i,scenes.length);
     for(const sentence of sentences(s.voice)){
       stage='speech';
       const text=normalize(sentence);
       if(!/[\p{L}\p{N}]/u.test(text))continue;
       const res=await tts.generateAsync({text,sid:0,speed:1.0});
       const samples=res.samples;
       if(!samples?.length||samples.length>rate*45||tts.sampleRate!==rate)throw Error('Speech unavailable');
       const part=Buffer.alloc(Math.round(rate*.105)*2+samples.length*2);
       for(let a=0;a<samples.length;a++)part.writeInt16LE(Math.round(Math.min(1,Math.max(-1,samples[a]))*31500),a*2);
       chunks.push(part);
       stage='captions';
       const caps=subtitles(sentence);
       const weight=c=>c.split(' ').length*2+c.length;
       const sum=caps.reduce((a,c)=>a+weight(c),0);
       for(const cap of caps){
         const name='f'+frames.length+'.jpg',seconds=part.length/2/rate*weight(cap)/sum;
         const textLayer=svg(block(cap,43,942,588,145,38,'#fff','inter-700',false));
         await sharp(base).composite([{input:textLayer}]).jpeg({quality:93,chromaSubsampling:'4:4:4'}).toFile(join(dir,name));
         frames.push({name,seconds});elapsed+=seconds;
         if(elapsed>235)throw Error('Too long')
       }
     }
   }
   if(!frames.length)throw Error('Empty read');
   stage='encoding';
   const tail=Math.max(.85,3.5-elapsed);
   frames.at(-1).seconds+=tail;
   const duration=elapsed+tail;
   // Concat demuxer timestamps are quantized at 25 fps. Carry rounding through
   // the full read so the last sentence stays in sync on longer custom pieces.
   let total=0,ticks=0;
   const list=frames.map(f=>{total+=f.seconds;const n=Math.round(total*25)-ticks;ticks+=n;return "file '"+f.name+"'\nduration "+n/25+'\n'}).join('')+"file '"+frames.at(-1).name+"'\n";
   await writeFile(join(dir,'read.txt'),list);
   await writeFile(join(dir,'voice.pcm'),Buffer.concat([...chunks,Buffer.alloc(2*Math.round(rate*tail))]));
   const ffmpeg=resolve('node_modules/@ffmpeg-installer/linux-x64/ffmpeg');
   const args=['-loglevel','error','-threads','2','-f','concat','-safe','1','-i','read.txt','-f','s16le','-ar',String(rate),'-ac','1','-i','voice.pcm',
    '-vf','fps=25,format=yuv420p','-t',String(duration),'-threads','2','-c:v','libx264','-preset','veryfast','-crf','21','-maxrate','920k','-bufsize','1800k','-g','75',
    '-c:a','aac','-b:a','96k','-ar','44100','-movflags','+faststart','edition.mp4'];
   const exec=bin=>run(bin,args,{cwd:dir,timeout:140000});
   try{await exec(ffmpeg)}catch(e){
     if(e.code!=='EACCES')throw e;
     const bin=join(dir,'encode');await copyFile(ffmpeg,bin);await chmod(bin,0o700);await exec(bin)
   }
   const bytes=await readFile(join(dir,'edition.mp4'));
   if(bytes.length<8000||bytes.length>25e6)throw Error('Check output size');
   return {bytes,duration:Math.round(duration*10)/10,audio:true}
 }catch(e){
   console.error('Video stage',stage,e.name,e.code||'',String(e.stack).match(/video\.mjs:\d+/)?.[0]||'');
   throw e
 }finally{await rm(dir,{recursive:true,force:true})}
}

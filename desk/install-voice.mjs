import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,existsSync,rmSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import bzip from 'seek-bzip';

// Public-domain LJ Speech recording corpus. Fetch at build time only, pin both
// archive and model, and keep all speech synthesis inside the station worker.
const url='https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-ljspeech-medium.tar.bz2';
const model='station-voice/en_US-ljspeech-medium.onnx';
const digest=b=>createHash('sha256').update(b).digest('hex');
const valid=()=>existsSync(model)&&digest(readFileSync(model))==='8ceba58a4b540d4e7e7e24ad079cf0d92762a4fd334e059f12940787c6c37b3d';
if(!valid()){
  mkdirSync('station-voice',{recursive:true});
  try{
    const r=await fetch(url,{signal:AbortSignal.timeout(55000)});
    if(!r.ok)throw Error('Download unavailable '+r.status);
    const bytes=Buffer.from(await r.arrayBuffer());
    if(digest(bytes)!=='3dfb4b759d8be032a4903a9538d128b0fda2a06ab1de6cbc2d93a97e2dd83dba')throw Error('Unexpected archive');
    const extract=['--strip-components=1','-C','station-voice'];
    try{execFileSync('tar',['-xjf','-',...extract],{input:bytes})}
    catch{execFileSync('tar',['-xf','-',...extract],{input:Buffer.from(bzip.decode(bytes))})}
    if(!valid())throw Error('Voice checksum');
  }catch(e){
    rmSync(model,{force:true});
    console.warn('Studio voice unavailable',e.message?.slice(0,65));
  }
}
console.log('Station voice verified',valid());

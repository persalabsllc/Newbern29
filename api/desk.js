import {studioAction} from '../desk/studio.mjs';
import {randomBytes,scryptSync,createHash} from 'node:crypto';
import {equal,store,mac,update} from '../desk/store.mjs';
import {summary,deviceId,pushKeys} from '../desk/monitor.mjs';
import {sendPush,validateSubscription,verifyPage} from '../desk/delivery.mjs';

const base='__Host-newsdesk';
const cookie='; Path=/; HttpOnly; Secure; SameSite=Strict';
const expire=60*60*24*60;
const limits=new Map();
function throttle(req){
  const k=String(req.headers['x-real-ip']||req.socket?.remoteAddress||'unknown');
  const now=Date.now();
  if(limits.size>1000)for(const [ip,v] of limits)if(v.until<now)limits.delete(ip);
  let x=limits.get(k);
  if(!x||x.until<now){x={until:now+60000,n:0};limits.set(k,x)}
  return ++x.n>12;
}
const sha=v=>createHash('sha256').update(v).digest('hex');
const pass=(v,salt)=>scryptSync(v,salt,32,{N:16384,r:8,p:1}).toString('base64url');
export function isLoggedIn(req,cfg){
  if(!cfg.login)return false;
  const [until,sig]=((req.headers.cookie||'').split(';').map(c=>c.trim()).find(c=>c.startsWith(base+'='))||'').slice(base.length+1).split('.');
  return Number(until)>Date.now()&&equal(sig,mac('session',until+cfg.login.salt));
}
function login(res,cfg){
  const until=String(Date.now()+expire*1000);
  res.setHeader('Set-Cookie',base+'='+until+'.'+mac('session',until+cfg.login.salt)+cookie+'; Max-Age='+expire);
  return res.json({ok:true});
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  const reject=(msg,status=400)=>res.status(status).json({error:msg});
  if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host||!['www.newbern29.com','newbern29.com'].includes(req.headers.host)||req.headers['content-type']?.split(';')[0]!=='application/json')return reject('Use the secure station desk.',403);
  try{
    const b=req.body;
    if(!b || typeof b!=='object'||Buffer.byteLength(JSON.stringify(b))>16000)return reject('Invalid request.');
    if(!process.env.DESK_MASTER)return reject('Desk offline.',503);
    if(b.action==='logout'){
      res.setHeader('Set-Cookie',base+'='+cookie+'; Max-Age=0');return res.json({ok:true});
    }
    const {val,etag}=await store.read('settings'),cfg=val||{};
    const auth=isLoggedIn(req,cfg);
    if(b.action==='login'){
      if(throttle(req))return reject('Try again in one minute.',429);
      if(typeof b.password!=='string'||b.password.length<12||b.password.length>128)return reject('Use a password of 12 to 128 characters.');
      if(!cfg.login){
        if(typeof b.code!=='string'||!equal(sha(b.code.trim()),process.env.DESK_ACTIVATION))return reject('Check your activation code.',403);
        const salt=randomBytes(24).toString('base64url');
        cfg.login={salt,digest:pass(b.password,salt)};
        await store.write('settings',cfg,etag);
      }else if(!equal(pass(b.password,cfg.login.salt),cfg.login.digest))return reject('Check your password.',403);
      return login(res,cfg);
    }
    if(!auth)return res.status(401).json({setup:!cfg.login,error:'Sign in to view the desk.'});
    if(b.action==='studio')return res.json(await studioAction(b,cfg));
    if(b.action==='read'){
      const st=(await store.read('feed')).val||{};
      return res.json({...summary(st,cfg),publicKey:pushKeys().publicKey,items:st.items||[],posts:st.posts?.slice(0,45)||[],done:cfg.done||[],deviceIds:cfg.devices?.map(x=>x.id)||[]});
    }
    if(b.action==='track'){
      if(!/^[a-f0-9]{28}$/.test(b.id))return reject('Unknown story.');
      await update('settings',v=>({...v,done:[...new Set([...(b.done?[b.id]:[]),...(v.done||[]).filter(i=>i!==b.id)])].slice(0,500)}));
      return res.json({ok:true});
    }
    if(['subscribe','unsubscribe','test'].includes(b.action)){
      const sub=validateSubscription(b.sub),id=deviceId(sub);
      if(b.action==='test'){
        if(!cfg.devices?.some(d=>d.id===id))return reject('Enable alerts on this device first.');
        await sendPush(sub,{title:'New Bern 29 · Test alert',body:'Your assignment desk can reach this device.',id:'test'},pushKeys());
      }else await update('settings',v=>({...v,devices:[...(b.action==='subscribe'?[{id,sub}]:[]),...(v.devices||[]).filter(d=>d.id!==id)].slice(0,6)}));
      return res.json({ok:true,id});
    }
    if(b.action==='connect'){
      if(typeof b.token!=='string'||b.token.length<20)return reject('Enter a Page access token.');
      const token=b.token.trim();
      const page=await verifyPage(token);
      if(cfg.facebook&&cfg.facebook.id!==page.id)return reject('Disconnect the previous Page before changing the Page ID.');
      await update('settings',v=>({...v,facebook:{...page,token,enabled:false,since:null}}));
      return res.json({ok:true});
    }
    if(b.action==='pause'||b.action==='enable'||b.action==='disconnect'){
      const fb=cfg.facebook;
      if(b.action==='disconnect'){await update('settings',v=>({...v,facebook:null}));return res.json({ok:true})}
      if(!fb)return reject('Connect your station Page first.');
      if(b.action==='enable'){
        if(b.page!==fb.id||b.confirm!==true)return reject('Check the station name and ID first.');
        const verified=await verifyPage(fb.token);
        if(verified.id!==fb.id)return reject('Page mismatch.');
      }
      await store.write('settings',{...cfg,facebook:{...fb,enabled:b.action==='enable',since:Date.now(),error:null}},etag);
      return res.json({ok:true});
    }
    return reject('Unknown request.');
  }catch(e){
    if(['auth','page','unavailable','rejected','invalid','gone','push'].includes(e.code))return reject(e.message);
    console.error('Desk API',e.name);
    return reject('Could not complete that request. Refresh and try again.',503);
  }
}

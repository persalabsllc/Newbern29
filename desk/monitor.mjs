import {traffic, verifyTraffic} from './traffic.mjs';
import {sources} from './sources.mjs';
import {merge, canPost, collect, due} from './engine.mjs';
import {store,update,viewerSource,mac} from './store.mjs';
import {sendPush,publishPage} from './delivery.mjs';

export const feeds=[{id:'roads',label:'NCDOT · DriveNC',url:'https://drivenc.gov/',interval:1,run:traffic},viewerSource,...sources];
export const deviceId=s=>mac('device',s.endpoint).slice(0,24);
export const pushKeys=()=>JSON.parse(process.env.DESK_WEBPUSH);
export const summary=(st,conf)=>({
  last:st.last||null, pushDevices:conf.devices?.length||0,
  facebook:conf.facebook?{name:conf.facebook.name,id:conf.facebook.id,enabled:conf.facebook.enabled,since:conf.facebook.since,error:conf.facebook.error}:null,
  feeds:feeds.map(({id,label,url,interval})=>({id,label,url,interval,...st.feeds?.[id]})),
  queue:st.pushes?.length||0,posted:st.posts?.filter(y=>y.status==='sent').length||0,
  lastPush:st.lastPush||null
});

async function finishPost(db,id,result){
  return update('feed',state=>{
    const post=state.posts.find(x=>x.id===id);
    Object.assign(post,result);
    if(result.status!=='sent'){
      state.pushes.push({id:'post-'+id,title:'Check Facebook · '+post.title,body:result.note,tries:0,until:Date.now()+900000,priority:'urgent'});
    }
    return state;
  },db);
}
async function deliver(db,cfg,{id,item,post},verify,send){
  const end=result=>finishPost(db,id,result);
  if(!canPost(item,Date.now())||!await verify(item))return end({status:'held',note:'The latest DriveNC details could not be confirmed.'});
  const fb=(await db.read('settings')).val?.facebook;
  if(!fb?.enabled || fb.since!==cfg.facebook.since || fb.id!==cfg.facebook.id)return end({status:'held',note:'Publishing was paused or changed.'});
  if(!await db.claim(id))return end({status:'check',note:'Could not confirm an exclusive post. Check the Page.'});
  let postId;
  try{
    postId=await send({id:fb.id,token:fb.token,message:post.message});
  }catch(e){
    const auth=['auth','page'].includes(e.code);
    if(auth)await update('settings',c=>{
      if(c.facebook?.since===fb.since)Object.assign(c.facebook,{enabled:false,error:'Reconnect the station Page.'});
      return c;
    },db);
    return end({status:e.code==='ambiguous'?'check':'failed',note:auth?'Facebook access needs attention. Posting paused.':'Facebook delivery unconfirmed. Check the Page before posting manually.'});
  }
  return end({status:'sent',postId,sent:Date.now()});
}
async function pushBatch(db,devices,batch,notify){
  const dead=[],outcomes=[],keys=pushKeys();
  const group=batch.slice(0,5);
  await Promise.all(group.map(async x=>{
    const failed=[];
    await Promise.all(devices.filter(d=>!dead.includes(d.id)&&(!x.failed||x.failed.includes(d.id))).map(async d=>{
      try{
        await notify(d.sub,{title:'29 · '+x.title.slice(0,130),body:x.body.slice(0,180),id:x.id},keys);
        outcomes.push('ok');
      }catch(e){
        if(e.code==='gone')dead.push(d.id);else failed.push(d.id);
        outcomes.push('failed');
      }
    }));
    x.failed=failed;x.tries++;
  }));
  if(dead.length)await update('settings',v=>({...v,devices:v.devices.filter(d=>!dead.includes(d.id))}),db);
  await update('feed',v=>{
    for(const done of group){
      const index=v.pushes.findIndex(a=>a.id===done.id&&a.until===done.until);
      if(index<0)continue;
      if(done.failed.length && done.tries<3)v.pushes[index]=done;
      else v.pushes.splice(index,1);
    }
    v.lastPush={when:Date.now(),ok:outcomes.filter(x=>x==='ok').length,failed:outcomes.filter(x=>x==='failed').length};
    return v;
  },db);
}
export async function scan({db=store,definitions=feeds,now=Date.now(),notify=sendPush,send=publishPage,verify=verifyTraffic}={}){
  const [snap,cf]=await Promise.all([db.read('feed'),db.read('settings')]);
  const st=snap.val||{},cfg=cf.val||{};
  if(st.last&&now-st.last<38000)return {skipped:true};
  const scheduled=definitions.filter(s=>due(s,st,now));
  const urgent=s=>s.id==='roads'||s.id==='nws';
  const otherChecks=Promise.all(scheduled.filter(s=>!urgent(s)).map(s=>collect(s,now)));
  const results=await Promise.all(scheduled.filter(urgent).map(s=>collect(s,now)));
  const {pending}=merge(st,results,now,cfg);
  // Never hold an urgent traffic or weather delivery behind a slower local news site.
  const expedited=(pending.length||st.pushes.length&&cfg.devices?.length)&&results.length<scheduled.length;
  if(!expedited){
    const rest=await otherChecks;
    if(rest.length)merge(st,rest,now,cfg);
    results.push(...rest);
  }
  // Claim each scan by conditional write BEFORE dispatch. A competing worker must stop on conflict.
  for(const p of st.posts)if(p.status==='pending'&&now-p.when>120000){
    p.status='check';p.note='Interrupted. Check the Page before taking action.';
    st.pushes.push({id:'post-'+p.id,title:'Check Facebook · '+p.title,body:p.note,tries:0,until:now+900000,priority:'urgent'});
  }
  await db.write('feed',st,snap.etag);
  const jobs=pending.map(p=>deliver(db,cfg,p,verify,send));
  if(st.pushes.length&&cfg.devices?.length)jobs.push(pushBatch(db,cfg.devices,st.pushes,notify));
  const outcomes=await Promise.allSettled(jobs);
  if(expedited){
    const rest=await otherChecks;
    results.push(...rest);
    await update('feed',v=>{
      if(v.last===now)merge(v,rest,now,cfg);
      return v;
    },db);
  }
  return {checked:results.length,failed:results.filter(x=>x.error).map(x=>x.source.id),deliveryErrors:outcomes.filter(x=>x.status==='rejected').length};
}

import {createStudio} from './studio.js';
const $=id=>document.getElementById(id);
const el=(tag,cl='',txt='')=>{const x=document.createElement(tag);if(cl)x.className=cl;x.textContent=txt;return x};
const link=(label,url)=>{const a=el('a','',label+' ↗');try{const u=new URL(url);if(u.protocol!=='https:')return el('span','',label);a.href=u.href}catch{return el('span','',label)}a.target='_blank';a.rel='noreferrer noopener';return a};
const format=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const date=x=>x&&Number.isFinite(+new Date(x))?format.format(new Date(x)):'—';
const age=x=>{const n=Math.max(0,Math.floor((Date.now()-x)/60000));return !x?'waiting':n<1?'just now':n<60?n+'m ago':date(x)};
const nav=[...document.querySelectorAll('[data-view]')];
let data=null,view='studio',max=24,setup=false,sub=null,sw=null,timer=0,busy=false,loaded=false,focusId=location.hash.slice(1);
const known=()=>data?.deviceIds.includes(localStorage.getItem('nb29-notify-id'))&&!!sub;
const pushCapable=()=>sw&&('PushManager' in window)&&('Notification' in window);
const iphone=()=>/iPhone|iPod|iPad/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
const installed=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone;
const badge=(id,txt,style)=>{$(id).textContent=txt;$(id).className='badge '+style};
const show=(id,yes=true)=>{$(id).hidden=!yes};
const issue=(s)=>!s.ok||s.error||Date.now()-s.ok>(s.interval+3)*60000;
const active=x=>['urgent','breaking'].includes(x.priority)&&Date.now()-Math.max(x.changed||0,x.at||x.found)<10800000;
const studio=createStudio({$,el,api,note,go,show,date,age,link,active,getData:()=>data,visible:()=>view==='studio'&&!!data});
function note(txt){
 clearTimeout(timer);$('notice').textContent=txt;show('notice');timer=setTimeout(()=>show('notice',false),8000);
}
function lock(first){
 studio.clear();$('sourceList').replaceChildren();$('status').replaceChildren();$('search').value='';$('filter').value='all';show('notice',false);show('banner',false);
 setup=first;data=null;loaded=false;sub=null;show('office',false);show('gate');show('first',first);$('code').required=first;
 $('login').reset();$('connect').reset();$('stories').replaceChildren();$('history').replaceChildren();
 $('pass').autocomplete=first?'new-password':'current-password';
 $('passLabel').textContent=first?'Choose a password · 12+ characters':'Desk password';
 $('signIn').textContent=first?'Activate desk':'Sign in';
 $('gateNote').textContent=first?'Use your private setup code once, then sign in with your desk password on any device.':'Sign in with your private newsroom password.';
 show('login');show('retry',false);
}
async function api(action,payload={}){
 const r=await fetch('/api/desk',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload})});
 const j=await r.json().catch(()=>({error:'Refresh the desk and try again.'}));
 if(r.status===401){lock(j.setup);throw Object.assign(Error(j.error),{locked:true})}
 if(!r.ok||j.error)throw Error(j.error||'Unable to complete request.');
 return j;
}
async function task(btn,job){
 if(btn.disabled)return;
 btn.disabled=true;
 try{await job()}catch(e){
  if(!e.locked){const msg=e.name==='NotAllowedError'?'Allow notifications in your device’s Settings and reopen 29 Desk.':e.message;
  if(data)note(msg);else $('gateNote').textContent=msg}
 }finally{btn.disabled=false;if(data)settings()}
}
function action(id,job){$(id).onclick=()=>task($(id),job)}
function initialView(id){
 if(!id||id==='studio')return 'studio';
 if(['test','page-access'].includes(id))return 'settings';
 return id.startsWith('post-')?'posts':id.startsWith('loss-')?'feeds':'wire';
}
function go(name){
 view=name;
 for(const b of nav){const selected=name===b.dataset.view;b.setAttribute('aria-pressed',String(selected));show(b.dataset.view,selected)}
 if(data)render();
 if(name==='studio'&&data)studio.refresh();
 if(name!=='studio')studio.leave();
}
for(const b of nav)b.onclick=()=>go(b.dataset.view);
function render(){
 if(!data)return;
 const broken=data.feeds.filter(issue),late=!data.last||Date.now()-data.last>180000;
 $('health').textContent='Scan · '+age(data.last);
 const warn=[
   late?'Scan overdue. Check official sources directly.':'',
   broken.length?'Check '+broken.length+' source'+(broken.length===1?'':'s')+' under Sources.':'',
   data.facebook?.error||'',
   data.facebook?.enabled&&broken.some(x=>x.id==='roads')?'NCDOT data unavailable or delayed. Traffic posts are on hold.':'',
   data.posts.some(p=>['check','failed','held'].includes(p.status)&&Date.now()-p.when<3600000)?'Review the latest Facebook post log.':'',
   data.lastPush?.failed&&Date.now()-data.lastPush.when<900000?'Some phone alerts failed. Run a test on this device.':''
 ].filter(Boolean).join(' ');
 $('banner').textContent=warn;show('banner',!!warn);
 $('status').replaceChildren();
 for(const [label,value,target] of [['Sources',(data.feeds.length-broken.length)+' / '+data.feeds.length+' OK','feeds'],['This device',known()?'Alerts on':'Set up alerts','settings'],['Facebook',data.facebook?.enabled?'Auto on':data.facebook?'Paused':'Connect','settings']]){
   const tile=el('button');tile.append(el('span','',label),el('b','',value));tile.onclick=()=>go(target);$('status').append(tile)
 }
 if(view==='studio')studio.overview();
 if(view==='wire')wire();
 if(view==='feeds'){
   $('sourceList').replaceChildren();
   for(const s of [...data.feeds].sort((a,b)=>Number(!!issue(b))-Number(!!issue(a))||a.interval-b.interval)){
     const x=el('div','source'),r=el('div','line');
     r.append(link(s.label,s.url),el('span','badge '+(issue(s)?'wait':'ok'),issue(s)?s.error||'Waiting':'OK'));
     x.append(r,el('p','fine','Every '+s.interval+' min · Last success '+age(s.ok)+(s.ok?' · '+s.count+' items':'')+(s.upstreamAt?' · Feed '+date(s.upstreamAt):'')));
     $('sourceList').append(x)
   }
 }
 if(view==='posts'){
   const h=$('history');h.replaceChildren();
   if(!data.posts.length)h.append(el('p','empty','No automated posts yet.'));
   for(const p of data.posts){
     const x=el('article'),r=el('div','meta');
     r.append(el('span','tag '+p.status,p.status),el('time','',date(p.sent||p.when)));
     x.append(r,el('h3','',p.title),el('p','copy',p.message));
     if(p.note)x.append(el('p','fine',p.note));
     if(p.postId)x.append(link('Open on Facebook','https://www.facebook.com/'+encodeURIComponent(p.postId)));
     h.append(x)
   }
 }
 if(view==='settings')settings()
}
function wire(){
 if(!data)return;
 const filter=$('filter').value,q=$('search').value.toLowerCase().trim(),done=new Set(data.done);
 const items=data.items.filter(x=>{
  if(done.has(x.id)!==(filter==='done'))return false;
  if(filter==='urgent'&&!active(x)||filter==='roads'&&x.source!=='roads'||['today','tomorrow'].includes(filter)&&x.priority!==filter)return false;
  return !q||[x.title,x.body,x.label].join(' ').toLowerCase().includes(q)
 }).sort((a,b)=>Number(b.id===focusId)-Number(a.id===focusId)||Number(active(b))-Number(active(a))||Math.max(b.changed,b.found)-Math.max(a.changed,a.found)||Math.min(Date.now(),b.at||0)-Math.min(Date.now(),a.at||0));
 $('count').textContent=items.length+' leads · '+items.filter(active).length+' priority · Confirm before reporting';
 const h=$('stories');h.replaceChildren();
 if(!items.length)h.append(el('p','empty','No matching leads.'));
 for(const x of items.slice(0,max)){
  const a=el('article',x.id===focusId?'flash':''),m=el('div','meta');
  const p=active(x)?x.priority:x.priority==='tomorrow'?'tomorrow':x.priority==='today'?'today':'earlier';
  m.append(el('span','tag '+p,({tomorrow:'Ahead',today:'Lead'})[p]||p),el('span','',x.label),el('time','',x.at?date(x.at):'Seen '+date(x.found)));
  a.append(m,el('h3','',x.title));
  if(x.body)a.append(el('p','',x.body));
  if(x.start)a.append(el('p','fine','Starts '+date(x.start)+(x.end?' · Estimated end '+date(x.end):'')));
  const pub=data.posts.find(z=>z.id===x.id);
  if(pub)a.append(el('p','fine','Facebook · '+pub.status+(pub.note?' · '+pub.note:'')));
  else if(x.hold)a.append(el('p','fine',x.hold));
  else if(x.base&&!x.changed)a.append(el('p','fine','On file at first scan'));
  const r=el('div','row'),btn=el('button','right',done.has(x.id)?'Reopen':'Reviewed');
  btn.onclick=()=>task(btn,async()=>{await api('track',{id:x.id,done:!done.has(x.id)});focusId='';await refresh()});
  r.append(link('Open source',x.url),studio.draftButton(x),btn);a.append(r);h.append(a)
 }
 show('more',max<items.length)
}
function settings(){
 const fb=data.facebook,yes=known(),isIOS=iphone()&&!installed(),enabled=!!fb?.enabled;
 show('alerts',!yes);$('alerts').disabled=!pushCapable()||isIOS;show('stop',yes);show('test',yes);
 badge('pushStatus',yes?'On':'Off',yes?'ok':'');
 $('pushInfo').textContent=yes?'Alerts are enabled on this device. Send a test and check your lock screen.':isIOS?'In Safari, tap Share → Add to Home Screen, then open the 29 Desk icon and enable alerts.':!pushCapable()?'Web Push is unavailable here. Open the installed app or use a browser that supports notifications.':Notification.permission==='denied'?'Allow 29 Desk notifications in device settings first.':'Enable alerts, choose Allow, then run a test.';
 $('pushCount').textContent=data.pushDevices+' registered devices · '+data.queue+' queued alerts';
 badge('fbStatus',enabled?'Auto on':fb?'Paused':'Offline',enabled?'ok':'wait');
 $('pageInfo').textContent=fb?fb.name+' · Page ID '+fb.id+(fb.enabled&&fb.verifiedAt?' · Verified '+date(fb.verifiedAt)+' ET':''):'Connect the station Page to begin. Initial setup is easier on a computer.';
 show('connected',!!fb);show('setupMeta',!fb);show('affirm',fb&&!enabled);show('enable',fb&&!enabled);show('pause',enabled);$('enable').disabled=!$('confirm').checked;
}
async function refresh(){
 if(busy)return;
 busy=true;
 try{
  const next=await api('read');
  if(!loaded||next.facebook?.id!==data?.facebook?.id||next.facebook?.enabled!==data?.facebook?.enabled)$('confirm').checked=false;
  data=next;show('gate',false);show('office');
  if(!loaded){loaded=true;go(initialView(focusId));register()}
  else { render();if(view==='studio')studio.refresh() }
 }catch(e){
  if(e.locked)return;
  if(data){$('health').textContent='Offline · '+age(data.last);note('Refresh failed. Showing the last successful scan.')}
  else{$('gateNote').textContent='Unable to reach the station. Check your connection.';show('retry')}
 }finally{busy=false}
}
async function register(){
 try{
  if(!('serviceWorker' in navigator))return;
  await navigator.serviceWorker.register('/desk-worker.js',{scope:'/desk'});
  sw=await navigator.serviceWorker.ready;
  sub=await sw.pushManager?.getSubscription();
 }catch{sw=null}
 if(data)render()
}
$('login').onsubmit=e=>{e.preventDefault();task($('signIn'),async()=>{
 await api('login',{code:setup?$('code').value:'',password:$('pass').value});$('login').reset();await refresh()
})};
action('logout',async()=>{await api('logout');lock(false);location.replace('/desk');location.reload()});
action('retry',refresh);
action('refresh',refresh);
action('more',()=>{max+=24;wire()});
$('search').oninput=$('filter').onchange=()=>{max=24;focusId='';wire()};
action('alerts',async()=>{
 const allowed=await Notification.requestPermission();if(allowed!=='granted')throw Error('Notifications need permission on this device.');
 const key=Uint8Array.from(atob(data.publicKey.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
 sub=await sw.pushManager.getSubscription()||await sw.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 const r=await api('subscribe',{sub:sub.toJSON()});localStorage.setItem('nb29-notify-id',r.id);await refresh();note('Alerts enabled. Tap Test alert to verify delivery.');
});
action('test',async()=>{await api('test',{sub:sub.toJSON()});note('Test accepted by your push provider. Check your notifications.')});
action('stop',async()=>{await api('unsubscribe',{sub:sub.toJSON()});await sub.unsubscribe();sub=null;localStorage.removeItem('nb29-notify-id');await refresh()});
$('connect').onsubmit=e=>{e.preventDefault();task(e.currentTarget.querySelector('button'),async()=>{
 const token=$('token').value.trim();$('token').value='';await api('connect',{token});await refresh();note('Page verified. Check the ID before enabling public posts.')
})};
$('confirm').onchange=settings;
action('enable',async()=>{await api('enable',{page:data.facebook.id,confirm:$('confirm').checked});await refresh();note('Facebook publishing is on for eligible traffic reports and enabled Studio posts.')});
action('pause',async()=>{await api('pause');await refresh();note('All Facebook publishing paused.')});
action('disconnect',async()=>{if(confirm('Remove the saved Facebook Page token and stop automatic posting?')){await api('disconnect');await refresh();note('Station Page disconnected.')}});
function routeAlert(id){
 focusId=id;$('filter').value='all';$('search').value='';go(initialView(focusId));refresh();window.scrollTo(0,0)
}
navigator.serviceWorker?.addEventListener('message',e=>{
 if(typeof e.data?.id==='string')routeAlert(e.data.id)
});
window.addEventListener('hashchange',()=>routeAlert(location.hash.slice(1)));
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&data)refresh()});
setInterval(()=>{if(!document.hidden&&data)refresh()},45000);
refresh();

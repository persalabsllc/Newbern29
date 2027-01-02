self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
  let d={};
  try{d=event.data.json()}catch{}
  const id=/^[a-z0-9-]{1,56}$/.test(d.id)?d.id:'inbox';
  event.waitUntil(self.registration.showNotification(d.title||'New Bern 29 TV',{
    body:d.body||'Check the assignment desk.',icon:'/desk-app/icon.png',tag:'nb29-'+id,
    data:{id},timestamp:Date.now()
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const id=event.notification.data?.id||'inbox';
  event.waitUntil((async()=>{
    const url=new URL('/desk#'+encodeURIComponent(id),self.location.origin).href;
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const c of windows){
      const x=new URL(c.url);
      if(x.origin===self.location.origin&&x.pathname==='/desk'){
        c.postMessage({id});
        return c.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});

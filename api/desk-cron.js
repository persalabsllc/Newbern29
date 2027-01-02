import {equal,store} from '../desk/store.mjs';
import {scan,summary} from '../desk/monitor.mjs';
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='GET'||!process.env.CRON_SECRET||!equal(req.headers.authorization,'Bearer '+process.env.CRON_SECRET))return res.status(401).json({error:'Unauthorized'});
  try{
    if(req.query?.health==='1'){
      const [st,cfg]=await Promise.all(['feed','settings'].map(k=>store.read(k)));
      return res.json(summary(st.val||{},cfg.val||{}));
    }
    const result=await scan();
    console.info('assignment scan',JSON.stringify(result));
    res.status(result.deliveryErrors?502:200).json(result);
  }catch(e){
    // Only report a class and a code location. Vendor errors may include credentials.
    const frame=String(e.stack||'').match(/(?:desk\/[a-z]+\.mjs|desk-cron\.js):[0-9]+:[0-9]+/)?.[0];
    const reason=['ifmatch','etag','overwrite','precondition','not allowed','not authorized','invalid token','revision','authentication','unsupported','permission','not found','blob already exists'].find(t=>String(e.message).toLowerCase().includes(t))||'other';
    console.error('Desk scan failed',e.constructor.name,reason,frame);
    res.status(503).json({error:'Scan unavailable',type:e.name});
  }
}

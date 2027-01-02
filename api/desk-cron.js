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
    console.error('Desk scan failed',e.name,e.code?.toString().slice(0,20));
    res.status(503).json({error:'Scan unavailable',type:e.name});
  }
}

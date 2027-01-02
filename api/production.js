import {equal} from '../desk/store.mjs';
import {run} from '../desk/production.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET'||!process.env.CRON_SECRET||!equal(req.headers.authorization,'Bearer '+process.env.CRON_SECRET))return res.status(401).json({error:'Unauthorized'});
 try{
  const result=await run();
  console.info('Studio cycle',JSON.stringify(result));
  res.status(result.outcome==='failed'?502:200).json(result)
 }catch(e){
  const frame=String(e.stack||'').match(/(?:desk\/[a-z-]+\.mjs|production\.js):[0-9]+:[0-9]+/)?.[0];
  console.error('Studio cycle failed',e.constructor.name,frame);
  res.status(503).json({error:'Production unavailable'})
 }
}

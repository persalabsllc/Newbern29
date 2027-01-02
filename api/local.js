import {getLocalListings,getLocalDetail,isCivicId} from '../desk/civic.mjs';

export default async function handler(req,res) {
  if(!['GET','HEAD'].includes(req.method))return res.status(405).end();
  const ids=new URL(req.url||'/', 'https://newbern29.com').searchParams.getAll('id');
  const id=req.query?.id??ids[0];
  if(id!==undefined){
    const fail=(status,error)=>{
      res.setHeader('Cache-Control','no-store');
      return res.status(status).json({error});
    };
    if(ids.length>1||!isCivicId(id))return fail(400,'Invalid local update.');
    try{
      const item=await getLocalDetail(id);
      if(!item)return fail(404,'The source no longer lists this update.');
      res.setHeader('Cache-Control','public, max-age=30, s-maxage=120');
      return res.status(200).json(item);
    }catch{
      return fail(503,'The official listing is temporarily unavailable.');
    }
  }
  const {city,county}=await getLocalListings();
  res.setHeader('Cache-Control','public, max-age=30, s-maxage='+(city.length&&county.length?180:60));
  return res.status(city.length||county.length?200:503).json({city,county});
}

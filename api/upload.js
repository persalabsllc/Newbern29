import {randomUUID} from 'node:crypto';
import * as blob from '@vercel/blob';
import {handleUploadPresigned} from '@vercel/blob/client';
import {consent, reviewOnly, formats, fileProblem} from '../upload-rules.mjs';
import {matchesMedia} from '../media-signatures.mjs';

const jsonOptions = {access:'private',contentType:'application/json',allowOverwrite:false,addRandomSuffix:false};
const privateRead = {access:'private',useCache:false};
const hour = 3600000;
const sessionPath = id => 'sessions/'+id+'.json';
const dateKey = date => date.toISOString().slice(0,13);
const invalid = (message='Check the form and try again.',status=400) => {
  throw new FormError(message,status);
};
class FormError extends Error {
  constructor(message,status) { super(message); this.status=status; }
}

function details(body) {
  const values = {};
  for (const [key,limit] of Object.entries({name:100,email:254,phone:40,note:1500})) {
    const value = body[key] ?? '';
    if (typeof value!=='string' || value.length>limit) invalid();
    values[key] = value.trim();
  }
  if (values.email && !/^[^@\s]+@[^@\s]+$/.test(values.email)) invalid('Please check your email address.');
  if (body.rebroadcast!==undefined && typeof body.rebroadcast!=='boolean') invalid();
  return {...values,rebroadcast:body.rebroadcast===true,consentText:consent,uncheckedText:reviewOnly};
}

// Throttle bursts per instance. A separate shared ceiling bounds sessions across instances.
function makeLimiter() {
  const recent = new Map();
  return (req,start) => {
    const ip = req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress;
    const now = Date.now();
    if (recent.size>2048) for (const [key,rate] of recent) if (rate.until<now) recent.delete(key);
    let rate = recent.get(ip);
    if (!rate || rate.until<now) {
      rate = {until:now+600000,count:0,starts:0};
      recent.set(ip,rate);
    }
    if (++rate.count>120 || (start && ++rate.starts>12)) invalid('Too many requests. Please try again in a few minutes.',429);
  };
}

async function start(storage,body) {
  const problem = fileProblem(body.files);
  if (problem) invalid(problem);
  const info = details(body);
  const now = new Date();
  const prefix = dateKey(now);
  const {blobs} = await storage.list({prefix:'sessions/'+prefix,limit:100});
  if (blobs.length>=100) invalid('The station has reached its hourly upload limit. Please try again later.',429);
  const id = prefix+'-'+randomUUID();
  const folder = 'inbox/'+now.toISOString().slice(0,19).replaceAll(':','-')+'-'+id.slice(-12);
  const files = body.files.map(({name,type,size},i)=>({
    name,type,size,pathname:folder+'/0'+(i+1)+'.'+formats[type]
  }));
  const session = {...info,folder,files,submittedAt:now.toISOString(),expires:now.getTime()+2*hour};
  // This first private write must succeed before any upload is authorized.
  await storage.put(sessionPath(id),JSON.stringify(session),{...jsonOptions,ttlDays:1});
  return {id,paths:files.map(f=>f.pathname)};
}

async function readSession(storage,id) {
  if (typeof id!=='string' || !/^\d{4}-\d\d-\d\dT\d\d-[a-f0-9-]{36}$/.test(id)) invalid();
  const item = await storage.get(sessionPath(id),privateRead);
  const session = item?.stream && await new Response(item.stream).json();
  if (!session || Date.now()>session.expires) invalid('This upload has expired. Please send your files again.',410);
  return session;
}

async function authorize(storage,req,body) {
  const {pathname,clientPayload} = body.payload || {};
  const session = await readSession(storage,clientPayload);
  const file = session.files.find(file=>file.pathname===pathname);
  if (!file) invalid();
  return handleUploadPresigned({
    request:req,body,
    async getSignedToken() {
      const limits = {pathname,allowedContentTypes:[file.type],maximumSizeInBytes:file.size,
        validUntil:Math.min(Date.now()+hour,session.expires)};
      const token = await storage.issueSignedToken({...limits,operations:['put']});
      return {token,urlOptions:{...limits,allowOverwrite:false,addRandomSuffix:false,ttlDays:1}};
    }
  });
}

async function verify(storage,file) {
  const meta = await storage.head(file.pathname);
  if (meta.size!==file.size || meta.contentType!==file.type) invalid('One of the files didn’t match the upload. Please choose it again.',422);
  const item = await storage.get(file.pathname,{...privateRead,headers:{Range:'bytes=0-4095'}});
  if (!item?.stream) invalid('A file is still missing. Please retry.',409);
  const bytes = Buffer.alloc(4096);
  let used = 0;
  // Bound the read even if storage returns the full video instead of a range.
  for await (const chunk of item.stream) {
    used += Buffer.from(chunk).copy(bytes,used);
    if (used===bytes.length) break;
  }
  if (!matchesMedia(bytes.subarray(0,used),file.type)) invalid('A file didn’t match its format. Please export it as a photo or video and try again.',422);
  return {...file,etag:meta.etag};
}

async function finish(storage,id) {
  const {expires,folder,files,...info} = await readSession(storage,id);
  const receipt = folder+(info.rebroadcast?'/00-REBROADCAST-YES.json':'/00-REVIEW-ONLY.json');
  const success = {ok:true,reference:folder.slice(-12),rebroadcast:info.rebroadcast};
  // A retry after a lost response must not change the original consent or create a second receipt.
  try { await storage.head(receipt); return success; }
  catch (error) { if (!(error instanceof blob.BlobNotFoundError)) throw error; }
  const verified = await Promise.all(files.map(f=>verify(storage,f)));
  // Abandoned transfers expire. Only retain verified media and mark a batch complete with its receipt.
  const retained = await storage.setTtl(files.map(f=>f.pathname),{ttlDays:null});
  if (retained.length!==files.length || retained.some(r=>r.error || r.ttlDays!==null)) throw new Error('Retention failed');
  await storage.put(receipt,JSON.stringify({
    status:info.rebroadcast?'Rebroadcast permitted':'Private review only',
    ...info,receivedAt:new Date().toISOString(),files:verified
  },null,2),jsonOptions);
  return success;
}

export function createUploadHandler(storage) {
  const limit = makeLimiter();
  return async (req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    try {
      if (req.method!=='POST') { res.setHeader('Allow','POST'); invalid('Use POST.',405); }
      const {host,origin} = req.headers;
      const local = /^(localhost|127\.0\.0\.1):\d+$/.test(host);
      if (!host || origin!==(local?'http://':'https://')+host) invalid('Use the upload page on this site.',403);
      if (req.headers['content-type']?.split(';')[0]!=='application/json') invalid('Expected JSON.',415);
      if (Number(req.headers['content-length'])>20000) invalid('Please shorten your message.',413);
      const body = req.body;
      if (!body || typeof body!=='object' || Array.isArray(body) || Buffer.byteLength(JSON.stringify(body))>20000) invalid();
      limit(req,body.action==='start');
      let result;
      if (body.action==='start') result = await start(storage,body);
      else if (body.type==='blob.generate-presigned-url') result = await authorize(storage,req,body);
      else if (body.action==='finish') result = await finish(storage,body.id);
      else invalid();
      return res.status(200).json(result);
    } catch (error) {
      if (error instanceof FormError) return res.status(error.status).json({error:error.message});
      if (error instanceof blob.BlobNotFoundError) return res.status(409).json({error:'A file is missing. Please send it again.'});
      console.error('Submission storage error',error?.name);
      return res.status(503).json({error:'We couldn’t confirm delivery. Please try again.'});
    }
  };
}
export default createUploadHandler(blob);

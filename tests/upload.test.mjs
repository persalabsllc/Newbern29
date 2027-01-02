import test from 'node:test';
import assert from 'node:assert/strict';
import {BlobNotFoundError} from '@vercel/blob';
import {createUploadHandler} from '../api/upload.js';

const jpeg = Buffer.from('ffd8ffe000104a46494600010100ffd9','hex');
const photo = {name:'photo.jpg',type:'image/jpeg',size:jpeg.length};
const start = {action:'start',files:[photo]};
const headers = {host:'newbern29.com',origin:'https://newbern29.com','content-type':'application/json'};

function setup() {
  const blobs = new Map();
  function upload(pathname,body,contentType=photo.type) {
    const bytes = Buffer.from(body);
    const blob = {pathname,contentType,size:bytes.length,etag:'test',url:'https://test.private.blob.vercel-storage.com/'+pathname};
    blobs.set(pathname,{bytes,blob});
    return blob;
  }
  const handler = createUploadHandler({
    async put(path,body,options) {
      assert.equal(options.access,'private');
      assert.ok(!blobs.has(path) || options.allowOverwrite);
      return upload(path,body,options.contentType);
    },
    async get(path,options) {
      assert.equal(options.access,'private');
      const item = blobs.get(path);
      return item ? {statusCode:200,stream:new Response(item.bytes).body,blob:item.blob} : null;
    },
    async head(path) {
      if (!blobs.has(path)) throw new BlobNotFoundError();
      return blobs.get(path).blob;
    },
    async setTtl(paths,{ttlDays}) { return paths.map(pathname=>({pathname,ttlDays})); },
    async list() { return {blobs:[]}; },
    async issueSignedToken(scope) {
      const encoded = Buffer.from(JSON.stringify(scope)).toString('base64url');
      return {clientSigningToken:Buffer.alloc(32).toString('base64url'),delegationToken:encoded+'.mock',validUntil:scope.validUntil};
    }
  });
  async function send(body,overrides={}) {
    const res = {setHeader(){},status(code){this.code=code;return this;},json(data){this.data=data;}};
    await handler({method:'POST',headers,body,...overrides},res);
    return res;
  }
  const receipts = ()=>[...blobs.keys()].filter(key=>/^inbox\/.+\/00-.+\.json$/.test(key));
  return {upload,send,receipts,blobs};
}

test('sending without details or consent produces a private review-only receipt',async()=>{
  const {send,upload,receipts,blobs} = setup();
  const {code,data} = await send(start);
  assert.equal(code,200);
  assert.ok(data.id);
  assert.deepEqual(receipts(),[]);
  upload(data.paths[0],jpeg);
  const finish = await send({action:'finish',id:data.id});
  assert.equal(finish.code,200);
  assert.equal(finish.data.ok,true);
  const [key] = receipts();
  assert.match(key,/\/00-REVIEW-ONLY\.json$/);
  const row = JSON.parse(blobs.get(key).bytes);
  assert.equal(row.rebroadcast,false);
  assert.ok(!row.name && !row.email && !row.phone && !row.note);
  assert.equal(row.files[0].pathname,data.paths[0]);
});

test('contact details and consent are fixed at submission, even on retries',async()=>{
  for (const rebroadcast of [false,true]) {
    const {send,upload,receipts,blobs} = setup();
    const details = {name:'Pat',email:'pat@example.org',phone:'252-555-0100',note:'At the river',rebroadcast};
    const {data:{id,paths}} = await send({...start,...details});
    upload(paths[0],jpeg);
    const finish = {action:'finish',id};
    await send({...finish,rebroadcast:!rebroadcast,name:'Changed'});
    assert.equal((await send(finish)).code,200);
    assert.equal(receipts().length,1);
    const [key] = receipts();
    assert.ok(key.endsWith(rebroadcast?'/00-REBROADCAST-YES.json':'/00-REVIEW-ONLY.json'));
    const row = JSON.parse(blobs.get(key).bytes);
    for (const [field,value] of Object.entries(details)) assert.equal(row[field],value);
  }
});

test('a photo and a video receive one receipt only when both files arrive',async()=>{
  const {send,upload,receipts,blobs} = setup();
  const mp4 = Buffer.from('000000106674797069736f6d00000000','hex');
  const clip = {name:'clip.mp4',type:'video/mp4',size:mp4.length};
  const {data:{id,paths}} = await send({...start,files:[photo,clip]});
  const finish = {action:'finish',id};
  upload(paths[0],jpeg);
  assert.equal((await send(finish)).code,409);
  assert.deepEqual(receipts(),[]);
  upload(paths[1],mp4,clip.type);
  assert.equal((await send(finish)).code,200);
  assert.equal(receipts().length,1);
  assert.deepEqual(JSON.parse(blobs.get(receipts()[0]).bytes).files.map(file=>file.pathname),paths);
});

test('upload authorization is restricted to the paths assigned to that session',async()=>{
  const {send} = setup();
  const {data:{id,paths}} = await send(start);
  const second = await send(start);
  for (const pathname of [second.data.paths[0],paths[0].replace('01.jpg','00-REBROADCAST-YES.json')]) {
    const result = await send({type:'blob.generate-presigned-url',payload:{clientPayload:id,pathname}});
    assert.equal(result.code,400);
  }
});

test('rejects cross-site or invalid requests before issuing upload credentials',async()=>{
  const {send,blobs} = setup();
  for (const [override,code] of [[{method:'GET'},405],[{headers:{...headers,origin:'https://example.com'}},403],[{headers:{...headers,'content-type':'text/plain'}},415]]) {
    assert.equal((await send(start,override)).code,code);
  }
  for (const invalid of [{rebroadcast:'true'},{rebroadcast:'false'},{files:[]},{files:Array(6).fill(photo)},
    {files:[{...photo,size:0}]},{files:[{...photo,size:250_000_001}]},{files:Array(3).fill({...photo,size:200_000_000})},
    {files:[{...photo,type:'text/html',name:'file.html'}]}]) {
    assert.equal((await send({...start,...invalid})).code,400);
  }
  assert.equal(blobs.size,0);
});

test('missing, truncated, or mislabeled media never receives a receipt',async()=>{
  for (const bytes of [null,jpeg.subarray(0,8),Buffer.alloc(jpeg.length)]) {
    const {send,upload,receipts} = setup();
    const {data:{id,paths}} = await send(start);
    if (bytes) upload(paths[0],bytes);
    const result = await send({action:'finish',id});
    assert.equal(result.code,bytes?422:409);
    assert.deepEqual(receipts(),[]);
  }
});

test('upload URL grants one private write with constrained size and format, without contact data',async t=>{
  const previous = process.env.BLOB_WEBHOOK_PUBLIC_KEY;
  process.env.BLOB_WEBHOOK_PUBLIC_KEY = 'test-no-webhook';
  t.after(()=>{ if (previous===undefined) delete process.env.BLOB_WEBHOOK_PUBLIC_KEY; else process.env.BLOB_WEBHOOK_PUBLIC_KEY=previous; });
  const {send} = setup();
  const {data:{id,paths}} = await send({...start,email:'test@example.com',note:'PRIVATE MESSAGE'});
  const response = await send({type:'blob.generate-presigned-url',payload:{clientPayload:id,pathname:paths[0],multipart:false}});
  assert.equal(response.code,200);
  const result = response.data.presignedUrlPayload;
  const scope = JSON.parse(Buffer.from(result.delegationToken.split('.')[0],'base64url'));
  assert.equal(scope.pathname,paths[0]);
  assert.deepEqual(scope.operations,['put']);
  assert.deepEqual(scope.allowedContentTypes,['image/jpeg']);
  assert.equal(scope.maximumSizeInBytes,photo.size);
  assert.ok(scope.validUntil>Date.now() && scope.validUntil<=Date.now()+3600000);
  assert.doesNotMatch(JSON.stringify({result,scope}),/test@example.com|PRIVATE MESSAGE/);
});

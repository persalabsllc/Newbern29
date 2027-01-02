import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import webPush from 'web-push';
import { verifyPage, publishPage, validateSubscription, sendPush } from './delivery.mjs';

const token = 'LOCAL_DUMMY_NEVER_NETWORKED';
const profile = { id: '1234512345123451', name: 'New Bern 29 tv', category: 'Media' };
const endpoint = 'https://web.push.apple.com/LOCAL_BROWSER_HANDLE';
const sub = { endpoint, keys: {
  p256dh: webPush.generateVAPIDKeys().publicKey,
  auth: randomBytes(16).toString('base64url')
} };
const vapid = webPush.generateVAPIDKeys();
const post = { id: profile.id, token, message: 'Private test fixture & mock data only.' };
const fakeProfile = patch => async () => Response.json({ ...profile, ...patch });
function safe(code, statusCode) {
  return error => {
    assert.equal(error.code, code);
    if (statusCode) assert.equal(error.statusCode, statusCode);
    const exposed = String(error) + error.stack + JSON.stringify(error);
    for (const item of [token, endpoint, vapid.privateKey, sub.keys.auth, post.message]) {
      assert.ok(!exposed.includes(item));
    }
    return true;
  };
}

test('verifyPage requires the station’s Page identity and a Page-only field', async () => {
  const fetcher = fakeProfile({ name: ' New  Bern 29 tv ' });
  assert.deepEqual(await verifyPage(token, { fetcher }), { id: profile.id, name: profile.name });
  for (const patch of [{ category: undefined }, { category: '' }, { metadata: { type: 'user' } },
    { name: 'New Bern 29 TV extra' }, { name: 'NewBern29TV' }, { name: 'Other station' },
    { id: null }, { id: '0' }, { id: '123/not-a-page' }, { id: 123 }]) {
    await assert.rejects(verifyPage(token, { fetcher: fakeProfile(patch) }), safe('page'));
  }
  await assert.rejects(verifyPage(' ', { fetcher }), safe('auth'));
  await assert.rejects(verifyPage(token, { fetcher: async () => { throw new Error(token); } }), safe('unavailable'));
});

test('publish rechecks the bound Page ID and makes exactly one authenticated POST', async () => {
  const calls = [];
  const id = profile.id + '_56789';
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    return Response.json(options.method === 'GET' ? profile : { id });
  };
  assert.equal(await publishPage({ ...post, fetcher }), id);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://graph.facebook.com/v27.0/me?fields=id,name,category');
  assert.equal(calls[1].url, 'https://graph.facebook.com/v27.0/' + profile.id + '/feed');
  assert.equal(calls[1].options.method, 'POST');
  assert.deepEqual([...calls[1].options.body], [['message', post.message]]);
  for (const { options } of calls) {
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
  }
  calls.length = 0;
  await assert.rejects(publishPage({ ...post, fetcher, id: '333' }), safe('page'));
  await assert.rejects(publishPage({ ...post, fetcher, id: '45/55' }), safe('invalid'));
  await assert.rejects(publishPage({ ...post, fetcher, message: '  ' }), safe('invalid'));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.method, 'GET');
});

test('unsure sends stay ambiguous. No retries or secret-bearing vendor messages', async () => {
  const cases = [
    ['ambiguous', () => { throw new Error(token); }],
    ['ambiguous', () => Response.json({ id: '444_101' })],
    ['ambiguous', () => Response.json({ id: token })],
    ['ambiguous', () => new Response('bad gateway ' + token, { status: 502 })],
    ['ambiguous', () => new Response('unparseable')],
    ['rejected', () => Response.json({ error: { code: 100, message: token } }, { status: 400 })],
    ['auth', () => Response.json({ error: { code: 190, message: token } }, { status: 400 })],
    ['auth', () => new Response(token, { status: 403 })]
  ];
  for (const [code, result] of cases) {
    let posts = 0;
    const fetcher = async (_, opts) => {
      if (opts.method === 'GET') return Response.json(profile);
      posts++;
      return result();
    };
    await assert.rejects(publishPage({ ...post, fetcher }), safe(code));
    assert.equal(posts, 1);
  }
});

test('browser endpoint and subscription key validation only keeps the three required fields', () => {
  for (const url of [endpoint, 'https://fcm.googleapis.com/fcm/send/abc:1-2_3',
    'https://updates.push.services.mozilla.com/wpush/v2/example==']) {
    const normalized = validateSubscription({ ...sub, endpoint: url, expirationTime: null,
      keys: { ...sub.keys, auth: sub.keys.auth + '==', extra: 'drop' } });
    assert.deepEqual(normalized, { ...sub, endpoint: url });
  }
  for (const url of [undefined, null, 'http://web.push.apple.com/x', 'https://web.push.apple.com.example.org/x',
    'https://web.push.apple.com:8080/x', 'https://fcm.googleapis.com/foo', 'https://web.push.apple.com@localhost/x',
    'https://updates.push.services.mozilla.com/wpush/v2/../abc', endpoint + '?q=foo', endpoint + '#foo']) {
    assert.throws(() => validateSubscription({ ...sub, endpoint: url }), safe('invalid'));
  }
  for (const keys of [undefined, {}, { ...sub.keys, auth: 'x' },
    { ...sub.keys, p256dh: Buffer.alloc(65, 4).toString('base64url') }]) {
    assert.throws(() => validateSubscription({ ...sub, keys }), safe('invalid'));
  }
});

test('real locally generated VAPID and encrypted payload use a mock destination transport', async () => {
  let sent;
  const fetcher = async (url, options) => { sent = { url, ...options }; return new Response('', { status: 201 }); };
  const payload = { title: 'Local test', body: post.message };
  assert.deepEqual(await sendPush(sub, payload, { ...vapid, fetcher }), { statusCode: 201 });
  assert.equal(sent.url, endpoint);
  assert.equal(sent.method, 'POST');
  assert.equal(sent.redirect, 'error');
  assert.ok(sent.signal instanceof AbortSignal);
  assert.equal(sent.headers['Content-Encoding'], 'aes128gcm');
  assert.equal(sent.headers.Urgency, 'high');
  assert.ok(sent.body.length > Buffer.byteLength(JSON.stringify(payload)));
  assert.equal(sent.body.includes(payload.body), false);
  const auth = sent.headers.Authorization;
  assert.match(auth, /^vapid t=/);
  assert.ok(!auth.includes(vapid.privateKey));
  const claims = JSON.parse(Buffer.from(auth.split('.')[1], 'base64url').toString());
  assert.equal(claims.aud, 'https://web.push.apple.com');
  assert.equal(claims.sub, 'mailto:newsroom@newbern29.com');
});

test('push failures expose safe status only. Bad subscriptions never reach transport', async () => {
  for (const status of [404, 410, 429, 503]) {
    const fetcher = async () => new Response(endpoint + vapid.privateKey, { status });
    await assert.rejects(sendPush(sub, { title: 'local' }, { ...vapid, fetcher }),
      safe([404, 410].includes(status) ? 'gone' : 'push', status));
  }
  let count = 0;
  const fetcher = async () => { count++; throw new Error(endpoint + vapid.privateKey); };
  await assert.rejects(sendPush(sub, 'message', { ...vapid, fetcher }), safe('push'));
  await assert.rejects(sendPush(sub, 'a'.repeat(4001), { ...vapid, fetcher }), safe('push'));
  await assert.rejects(sendPush({}, 'test', { ...vapid, fetcher }), safe('invalid'));
  assert.equal(count, 1);
});

test('Page photo and video use one multipart write after the final approval check',async()=>{
  for(const media of ['image','video']){
    const photo=media==='image',calls=[]
    const bytes=Buffer.from('local fixture bytes')
    const fetcher=async(url,options)=>{
      calls.push({url,options})
      return Response.json(options.method==='GET'?profile:photo?{id:'999',post_id:profile.id+'_777'}:{id:'888'})
    }
    const allowPublish=async()=>calls.length===1 && calls[0].options.method==='GET'
    assert.equal(await publishPage({...post,[media]:bytes,fetcher,allowPublish}),photo?profile.id+'_777':'888')
    assert.equal(calls.length,2)
    const {url,options}=calls[1]
    assert.equal(options.method,'POST')
    assert.equal(url,(photo?'https://graph.facebook.com':'https://graph-video.facebook.com')+'/v27.0/'+profile.id+(photo?'/photos':'/videos'))
    assert.equal(options.headers.Authorization,'Bearer '+token)
    assert.equal(options.redirect,'error')
    const body=options.body
    assert.ok(body instanceof FormData)
    assert.equal(body.get(photo?'caption':'description'),post.message)
    assert.equal(body.get('published'),'true')
    const file=body.get('source')
    assert.equal(file.type,photo?'image/jpeg':'video/mp4')
    assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes)
    assert.equal(body.has('access_token'),false)
  }
})
test('invalid attachments and disabled or unavailable publication settings do not write', async()=>{
  const calls=[]
  const fetcher=async(_,opt)=>{calls.push(opt.method);return Response.json(profile)}
  const image=Buffer.from('fixture')
  for(const attachment of [{image,video:image},{image:Buffer.alloc(0)},{video:'invalid'}]){
    await assert.rejects(publishPage({...post,...attachment,fetcher}),safe('invalid'))
  }
  assert.equal(calls.length,0)
  for(const allowPublish of [async()=>false,async()=>{throw Error(token)}]){
    await assert.rejects(publishPage({...post,image,fetcher,allowPublish}),safe('held'))
  }
  assert.deepEqual(calls,['GET','GET'])
})
test('an ambiguous media POST never falls back to a second write',async()=>{
  for(const media of ['image','video']){
    const calls=[]
    const fetcher=async(_,opt)=>{
      calls.push(opt.method)
      if(opt.method==='GET')return Response.json(profile)
      throw Error(token)
    }
    await assert.rejects(publishPage({...post,[media]:Buffer.from('fixture'),fetcher}),safe('ambiguous'))
    assert.deepEqual(calls,['GET','POST'])
  }
})

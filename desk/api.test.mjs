import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import webPush from 'web-push';
import handler from '../api/desk.js';
import { store } from './store.mjs';

// Only fixtures. Each test has an isolated store, all outbound calls intercepted.
const activation = 'local-activation-fixture';
const password = 'demo-only-editor-password';
const token = 'local-facebook-fixture-not-a-live-token';
const page = { id: '99988111222', name: 'New Bern 29 TV', category: 'Media' };
const host = 'www.newbern29.com';
let counter = 0;
function device(label) {
  return {
    endpoint: 'https://web.push.apple.com/local-test-' + label,
    keys: { auth: randomBytes(16).toString('base64url'), p256dh: webPush.generateVAPIDKeys().publicKey }
  };
}

function fixture(t) {
  const original = process.env;
  const vapid = webPush.generateVAPIDKeys();
  process.env = {
    DESK_MASTER: 'local-fixture-master-key-for-tests',
    DESK_ACTIVATION: createHash('sha256').update(activation).digest('hex'),
    DESK_WEBPUSH: JSON.stringify(vapid)
  };
  t.after(() => { process.env = original; });
  const data = {}, revisions = {}, outbound = [];
  const read = t.mock.method(store, 'read', async name => ({
    val: structuredClone(data[name] ?? null), etag: revisions[name] ?? null
  }));
  t.mock.method(store, 'write', async (name, value, etag) => {
    assert.equal(etag, revisions[name] ?? null);
    data[name] = structuredClone(value);
    return revisions[name] = (revisions[name] ?? 0) + 1;
  });
  t.mock.method(store, 'claim', async () => { throw new Error('Unexpected publish reservation'); });
  const mock = { profile: page };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    outbound.push({ url, method: options.method });
    if (url.startsWith('https://graph.facebook.com/') && options.method === 'GET') return Response.json(mock.profile);
    if (url.startsWith('https://web.push.apple.com/local-test-') && options.method === 'POST') return new Response('', { status: 201 });
    throw new Error('Unexpected network request in local desk test');
  });
  const ip = '192.0.2.' + ++counter;
  let session = '';
  async function call(action, fields = {}, headers = {}, method = 'POST') {
    const response = {
      headers: {}, statusCode: 200,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      status(n) { this.statusCode = n; return this; },
      json(v) { this.body = JSON.parse(JSON.stringify(v)); }
    };
    await handler({
      method, body: { action, ...fields },
      headers: { host, origin: 'https://' + host, 'x-real-ip': ip, 'content-type': 'application/json; charset=utf-8', cookie: session, ...headers }
    }, response);
    const h = response.headers;
    assert.match(h['cache-control'], /no-store/);
    assert.match(h['x-robots-tag'], /noindex/);
    if (h['set-cookie']) session = h['set-cookie'].split(';')[0];
    const visible = JSON.stringify(response);
    for (const value of [password, token, activation, process.env.DESK_MASTER, vapid.privateKey,
      data.settings?.login?.digest, data.settings?.login?.salt, fields.sub?.endpoint, fields.sub?.keys?.auth,
      ...(data.settings?.devices ?? []).flatMap(d => [d.sub.endpoint, d.sub.keys.auth, d.sub.keys.p256dh])]) {
      if (value) assert.ok(!visible.includes(value), 'response disclosed private configuration');
    }
    return response;
  }
  async function activate() {
    const r = await call('login', { code: activation, password });
    assert.equal(r.statusCode, 200);
    assert.deepEqual(r.body, { ok: true });
    return r;
  }
  return { call, activate, data, vapid, read, outbound, mock };
}

test('private API accepts station HTTPS JSON requests only and denies anonymous data or changes', async t => {
  const { call, activate, data, read, outbound } = fixture(t);
  for (const headers of [
    { origin: 'https://elsewhere.invalid' }, { origin: undefined },
    { 'content-type': 'text/plain' }, { host: 'elsewhere.invalid', origin: 'https://elsewhere.invalid' }
  ]) assert.equal((await call('read', {}, headers)).statusCode, 403);
  assert.equal((await call('read', {}, {}, 'GET')).statusCode, 403);
  assert.equal(read.mock.callCount(), 0);
  const before = await call('read');
  assert.equal(before.statusCode, 401);
  assert.equal(before.body.setup, true);
  await activate();
  const snapshot = structuredClone(data);
  for (const action of ['read','subscribe','test','unsubscribe','track','connect','enable','pause','disconnect']) {
    const r = await call(action, { sub: device('anonymous'), token }, { cookie: '' });
    assert.equal(r.statusCode, 401);
    assert.deepEqual(Object.keys(r.body).sort(), ['error','setup']);
    assert.equal(r.body.setup, false);
  }
  assert.deepEqual(data, snapshot);
  assert.deepEqual(outbound, []);
});

test('one-time setup, private cookie, subsequent password sign-in and logout', async t => {
  const { call, activate, data } = fixture(t);
  assert.equal((await call('login', { code: 'wrong', password })).statusCode, 403);
  assert.equal((await call('login', { code: activation, password: 'too-short' })).statusCode, 400);
  assert.equal(data.settings, undefined);
  const r = await activate();
  const cookie = r.headers['set-cookie'];
  assert.match(cookie, /^__Host-newsdesk=.+; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=\d+$/);
  assert.ok(data.settings.login.digest && data.settings.login.salt);
  assert.ok(!JSON.stringify(data.settings).includes(password));
  assert.equal((await call('read')).statusCode, 200);
  const out = await call('logout');
  assert.match(out.headers['set-cookie'], /Max-Age=0$/);
  assert.equal((await call('read')).statusCode, 401);
  const prior = structuredClone(data.settings.login);
  assert.equal((await call('login', { code: activation, password: 'different-test-password' })).statusCode, 403);
  assert.deepEqual(data.settings.login, prior);
  assert.equal((await call('login', { password })).statusCode, 200);
  assert.equal((await call('read')).statusCode, 200);
  t.mock.method(Date, 'now', () => Number(cookie.split('=')[1].split('.')[0]) + 1000);
  assert.equal((await call('read')).statusCode, 401);
});

test('missing setup configuration fails closed and repeated invalid logins are limited', async t => {
  const { call, data } = fixture(t);
  const master = process.env.DESK_MASTER;
  delete process.env.DESK_MASTER;
  assert.equal((await call('login', { code: activation, password })).statusCode, 503);
  process.env.DESK_MASTER = master;
  for (let i = 0; i < 12; i++) assert.equal((await call('login', { password })).statusCode, 403);
  assert.equal((await call('login', { password })).statusCode, 429);
  assert.equal(data.settings, undefined);
});

test('registration is idempotent, alerts require a registered device and secrets stay private', async t => {
  const { call, activate, data, vapid, outbound } = fixture(t);
  await activate();
  const sub = device('phone');
  assert.equal((await call('test', { sub })).statusCode, 400);
  assert.equal((await call('subscribe', { sub: { endpoint: 'https://example.invalid/no' } })).statusCode, 400);
  const { body } = await call('subscribe', { sub });
  assert.equal(body.ok, true);
  assert.deepEqual((await call('subscribe', { sub })).body, body);
  const summary = (await call('read')).body;
  assert.equal(summary.pushDevices, 1);
  assert.deepEqual(summary.deviceIds, [body.id]);
  assert.equal(summary.publicKey, vapid.publicKey);
  assert.deepEqual(outbound, []);
  assert.equal((await call('test', { sub })).statusCode, 200);
  assert.deepEqual(outbound, [{ url: sub.endpoint, method: 'POST' }]);
  assert.equal((await call('unsubscribe', { sub })).statusCode, 200);
  assert.deepEqual(data.settings.devices, []);
  assert.equal((await call('test', { sub })).statusCode, 400);
  assert.equal(outbound.length, 1);
});

test('Page identity and confirmation are required. Disconnect and pause work without publishing', async t => {
  const { call, activate, mock, outbound } = fixture(t);
  await activate();
  assert.equal((await call('enable', { page: page.id, confirm: true })).statusCode, 400);
  mock.profile = { ...page, name: 'Elsewhere' };
  assert.equal((await call('connect', { token })).statusCode, 400);
  mock.profile = page;
  assert.equal((await call('connect', { token })).statusCode, 200);
  const fb = async () => (await call('read')).body.facebook;
  assert.equal((await fb()).enabled, false);
  for (const fields of [{ page: page.id }, { page: '123', confirm: true }, { page: page.id, confirm: 'true' }]) {
    assert.equal((await call('enable', fields)).statusCode, 400);
  }
  mock.profile = { ...page, id: '222' };
  assert.equal((await call('enable', { page: page.id, confirm: true })).statusCode, 400);
  assert.equal((await call('connect', { token })).statusCode, 400);
  assert.equal((await fb()).enabled, false);
  mock.profile = page;
  assert.equal((await call('enable', { page: page.id, confirm: true })).statusCode, 200);
  const active = await fb();
  assert.equal(active.id, page.id);
  assert.equal(active.enabled, true);
  assert.ok(active.since > 0);
  assert.equal((await call('pause')).statusCode, 200);
  assert.equal((await fb()).enabled, false);
  assert.equal((await call('disconnect')).statusCode, 200);
  assert.equal(await fb(), null);
  assert.ok(outbound.every(q => q.method === 'GET'));
});

test('safe dashboard counts, post history limit and private story tracking', async t => {
  const { call, activate, data } = fixture(t);
  await activate();
  const id = '1'.repeat(28);
  data.feed = {
    items: [{ id, title: 'Sample' }], seen: { [id]: { internal: token } },
    pushes: [{ id, body: token }], posts: Array.from({ length: 46 }, () => ({ status: 'sent' }))
  };
  assert.equal((await call('track', { id: 'unknown', done: true })).statusCode, 400);
  await call('track', { id, done: true });
  await call('track', { id, done: true });
  const view = (await call('read')).body;
  assert.equal(view.posted, 46);
  assert.equal(view.queue, 1);
  assert.equal(view.posts.length, 45);
  assert.equal(view.pushes, undefined);
  assert.equal(view.seen, undefined);
  assert.deepEqual(view.done, [id]);
  await call('track', { id, done: false });
  assert.deepEqual((await call('read')).body.done, []);
});

test('Studio creation, publishing, and private media are protected by the desk session',async t=>{
 const {call,activate,data,outbound}=fixture(t);
 const {default:media}=await import('../api/media.js');
 const auth=await activate();
 const cookie=auth.headers['set-cookie'].split(';')[0];
 for(const op of ['create','publish','settings','cancel','read'])assert.equal((await call('studio',{op},{cookie:''})).statusCode,401);
 const r=await call('studio',{op:'create',kind:'graphic',title:'Studio preview',script:'Test for the editor only.'});
 assert.equal(r.body.jobs[0].status,'queued');
 const job=data.control.jobs[0];
 job.status='ready';job.size=421;
 async function request(cookie,range){
   const res={headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},end(){}};
   await media({query:{id:job.id},method:'HEAD',headers:{cookie,range}},res);
   return res
 }
 assert.equal((await request('')).code,404);
 assert.equal((await request(cookie)).code,200);
 assert.equal((await request(cookie,'bytes=0-1')).headers['Content-Range'],'bytes 0-1/421');
 assert.equal((await request(cookie,'bytes=500-')).code,416);
 const publish=await call('studio',{op:'publish',web:true,id:job.id});
 assert.equal(publish.body.jobs[0].status,'scheduled');
 assert.equal((await request('')).code,404);
 data.control.jobs[0].webAt=Date.now();
 assert.equal((await request('')).code,200);
 assert.equal(outbound.length,0)
});

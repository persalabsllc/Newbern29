import { ECDH } from 'node:crypto';
import webPush from 'web-push';

const graph = 'https://graph.facebook.com/v27.0';
const graphVideo = 'https://graph-video.facebook.com/v27.0';
const pageId = /^[1-9][0-9]{0,24}$/;
const fail = (code, message, statusCode) => Object.assign(new Error(message), {
  code, ...(Number.isInteger(statusCode) ? { statusCode } : {})
});
const authError = () => fail('auth', 'Reconnect the station Page and check its publishing permissions.');
const pageError = () => fail('page', 'The selected profile is not the expected New Bern 29 TV Page.');
const uncertain = () => fail('ambiguous', 'Publication is unconfirmed. Check the Page before taking further action.');

// Never put a token in a URL or propagate a vendor error, body, or request object.
async function meta(fetcher, token, path, body, video = false) {
  if (typeof token !== 'string' || !/^[!-~]{1,8192}$/.test(token)) throw authError();
  const writing = body !== undefined;
  let status, data;
  try {
    const response = await fetcher((video ? graphVideo : graph) + path, {
      method: writing ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      ...(writing ? { body } : {}),
      signal: AbortSignal.timeout(video ? 45000 : body instanceof FormData ? 12000 : 6500),
      redirect: 'error', cache: 'no-store'
    });
    status = response.status;
    data = await response.json();
  } catch {
    // A transport or decoding failure after a POST does not establish failure.
  }
  const n = data?.error?.code;
  if (status === 401 || status === 403 || [10, 102, 190].includes(n) || (n >= 200 && n < 300)) {
    throw authError();
  }
  if (status >= 400 && status < 500 && status !== 408 && status !== 499) {
    throw fail('rejected', 'Facebook rejected the request. Check the Page settings.', status);
  }
  if (!(status >= 200 && status < 300) || !data || data.error) {
    if (writing) throw uncertain();
    throw fail('unavailable', 'The Facebook Page could not be verified.');
  }
  return data;
}

export async function verifyPage(token, { fetcher = fetch } = {}) {
  // category is a Page field, not a personal profile field. Never trust a
  // matching display name alone or identify the Page from a caller-supplied URL.
  const info = await meta(fetcher, token, '/me?fields=id,name,category');
  if (typeof info.id !== 'string' || !pageId.test(info.id) ||
      typeof info.name !== 'string' || info.name.trim().replace(/\s+/g, ' ').toLowerCase() !== 'new bern 29 tv' ||
      typeof info.category !== 'string' || !info.category.trim() ||
      (info.metadata?.type && info.metadata.type !== 'page')) throw pageError();
  return { id: info.id, name: info.name.trim().replace(/\s+/g, ' ') };
}

export async function publishPage({ id, token, message, image, video, fetcher = fetch, allowPublish }) {
  if (typeof id !== 'string' || !pageId.test(id) || typeof message !== 'string' ||
      !message.trim() || message.length > 60000) throw fail('invalid', 'Invalid Page ID or empty or oversized post.');
  const photo = image != null, clip = video != null;
  if ((photo && clip) || (photo && (!Buffer.isBuffer(image) || !image.length || image.length > 10000000)) ||
      (clip && (!Buffer.isBuffer(video) || !video.length))) throw fail('invalid', 'Choose one JPEG or MP4 attachment.');
  let body = new URLSearchParams({ message }), edge = 'feed';
  if (photo || clip) {
    edge = photo ? 'photos' : 'videos';
    body = new FormData();
    body.set(photo ? 'caption' : 'description', message);
    body.set('published', 'true');
    body.set('source', new Blob([photo ? image : video], { type: photo ? 'image/jpeg' : 'video/mp4' }),
      photo ? 'newbern29.jpg' : 'newbern29.mp4');
  }
  const page = await verifyPage(token, { fetcher });
  if (page.id !== id) throw pageError();
  if (allowPublish !== undefined) {
    let approved = false;
    try { approved = (await allowPublish()) === true; } catch { /* Fail closed before writing. */ }
    if (!approved) throw fail('held', 'Publishing was paused or the approval expired.');
  }
  // A lost upload response is ambiguous. Never retry as a text post here.
  const result = await meta(fetcher, token, '/' + id + '/' + edge, body, clip);
  const post = photo ? result.post_id ?? result.id : result.id;
  if (typeof post !== 'string' || !/^(?:[1-9]\d{0,24}_)?[1-9]\d{0,29}$/.test(post) ||
      (post.includes('_') && !post.startsWith(id + '_'))) throw uncertain();
  return post;
}

function invalidSubscription() {
  return fail('invalid', 'Invalid or unsupported browser push subscription.');
}

function readKey(encoded, bytes) {
  if (typeof encoded !== 'string' || !/^[a-zA-Z0-9_-]{1,90}={0,2}$/.test(encoded)) throw invalidSubscription();
  const data = Buffer.from(encoded, 'base64url');
  if (data.length !== bytes || data.toString('base64url') !== encoded.replace(/=+$/, '')) throw invalidSubscription();
  return data;
}

export function validateSubscription(s) {
  // Only Web Push services. Do not let device registration pick arbitrary
  // destinations, alternative ports, credentials, query strings or redirects.
  const endpoint = s?.endpoint;
  if (typeof endpoint !== 'string' || endpoint.length > 4096 ||
      !/^https:\/\/[a-z0-9.-]+\/[a-zA-Z0-9_~.:/=-]+$/.test(endpoint)) throw invalidSubscription();
  let u;
  try { u = new URL(endpoint); } catch { throw invalidSubscription(); }
  const { hostname: host, pathname: path } = u;
  if (u.href !== endpoint || !(
    (host === 'web.push.apple.com' && /^\/[\w~.:=-]+$/.test(path)) ||
    (host === 'fcm.googleapis.com' && /^\/(?:fcm\/send|wp)\/[\w~.:=-]+$/.test(path)) ||
    (host === 'updates.push.services.mozilla.com' && /^\/wpush\/v[12]\/[\w~.:=-]+$/.test(path))
  )) throw invalidSubscription();
  const publicKey = readKey(s.keys?.p256dh, 65);
  const auth = readKey(s.keys?.auth, 16);
  if (publicKey[0] !== 4) throw invalidSubscription();
  try { ECDH.convertKey(publicKey, 'prime256v1'); } catch { throw invalidSubscription(); }
  return { endpoint, keys: { p256dh: publicKey.toString('base64url'), auth: auth.toString('base64url') } };
}

export async function sendPush(subscription, payload, { publicKey, privateKey, fetcher = fetch }) {
  const target = validateSubscription(subscription);
  let status;
  try {
    const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
    if (!body || Buffer.byteLength(body) > 3800) throw new Error();
    const request = webPush.generateRequestDetails(target, body, {
      TTL: 600, urgency: 'high', contentEncoding: 'aes128gcm',
      vapidDetails: { subject: 'mailto:newsroom@newbern29.com', publicKey, privateKey }
    });
    const response = await fetcher(target.endpoint, {
      method: request.method, headers: request.headers, body: request.body,
      signal: AbortSignal.timeout(6000), redirect: 'error', cache: 'no-store'
    });
    status = response.status;
    await response.body?.cancel().catch(() => {});
  } catch {
    // Push service errors can contain the full device endpoint.
    throw fail('push', 'Push delivery failed.');
  }
  if (status === 410 || status === 404) throw fail('gone', 'This device needs to subscribe again.', status);
  if (!(status >= 200 && status < 300)) throw fail('push', 'The push service rejected the notification.', status);
  return { statusCode: status };
}

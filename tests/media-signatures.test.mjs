import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesMedia} from '../media-signatures.mjs';

function ftyp(major,...compatible) {
  const data = Buffer.from('....ftyp'+major+'\0\0\0\0'+compatible.join(''),'latin1');
  data.writeUInt32BE(data.length);
  return data;
}

test('recognizes image and WebM headers and rejects mismatched formats',()=>{
  for (const [type,header] of [
    ['image/jpeg','\xff\xd8\xff\xe1'],
    ['image/png','\x89PNG\r\n\x1a\n'],
    ['image/gif','GIF87a'], ['image/gif','GIF89a'],
    ['image/webp','RIFF....WEBPVP8X'],
    ['video/webm','\x1a\x45\xdf\xa3\x87\x42\x82\x84webm']
  ]) {
    const bytes = Buffer.from(header,'latin1');
    assert.ok(matchesMedia(bytes,type),type);
    assert.equal(matchesMedia(bytes,'video/mp4'),false);
    assert.equal(matchesMedia(bytes.subarray(0,2),type),false);
  }
  assert.equal(matchesMedia(Buffer.from('RIFF....WAVEfmt '),'image/webp'),false);
  assert.equal(matchesMedia(Buffer.from('1a45dfa34282886d6174726f736b61','hex'),'video/webm'),false);
});

test('distinguishes phone images, QuickTime and MP4 file brands',()=>{
  const avif = ftyp('avif','mif1','iso8');
  assert.ok(matchesMedia(avif,'image/avif'));
  assert.equal(matchesMedia(avif,'image/heif'),false);
  assert.equal(matchesMedia(avif,'video/mp4'),false);
  assert.ok(matchesMedia(ftyp('heic','mif1'),'image/heif'));
  assert.ok(matchesMedia(ftyp('mif1','heix'),'image/heic'));
  assert.ok(matchesMedia(ftyp('qt  '),'video/quicktime'));
  assert.ok(matchesMedia(Buffer.from('0000000877696465000020006d646174','hex'),'video/quicktime'));
  assert.ok(matchesMedia(ftyp('isom','iso2','mp41'),'video/mp4'));
  assert.ok(matchesMedia(ftyp('mp42','isom'),'video/x-m4v'));
  assert.ok(matchesMedia(ftyp('M4V '),'video/x-m4v'));
  assert.equal(matchesMedia(ftyp('mp42'),'image/heic'),false);
});

test('rejects unrecognized, truncated and misplaced signatures without throwing',()=>{
  assert.equal(matchesMedia(Buffer.from('<svg/>'),'image/svg+xml'),false);
  assert.equal(matchesMedia(Buffer.from('<html>ftypmp42</html>'),'video/mp4'),false);
  assert.equal(matchesMedia(Buffer.concat([ftyp('none'),Buffer.from('mp42')]),'video/mp4'),false);
  assert.equal(matchesMedia(ftyp('isom').subarray(0,12),'video/mp4'),false);
  assert.equal(matchesMedia(Buffer.alloc(0),'image/jpeg'),false);
});

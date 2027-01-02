// Screen the beginning of each private upload for a mislabeled file.
// A matching signature does not validate the entire file or its codecs.
export function matchesMedia(bytes,type) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 3) return false;
  const data = Buffer.from(bytes.buffer,bytes.byteOffset,Math.min(bytes.length,4096));
  const tag = (offset,length=4) => data.toString('latin1',offset,offset+length);
  switch (type) {
    case 'image/jpeg': return tag(0,3)==='\xff\xd8\xff';
    case 'image/png': return tag(0,8)==='\x89PNG\r\n\x1a\n';
    case 'image/gif': return ['GIF87a','GIF89a'].includes(tag(0,6));
    case 'image/webp': return tag(0)==='RIFF' && tag(8)==='WEBP' && ['VP8 ','VP8L','VP8X'].includes(tag(12));
    case 'video/webm': return tag(0)==='\x1a\x45\xdf\xa3' && data.includes('\x42\x82\x84webm',4,'latin1');
  }

  // Read only brands in the file type box, skipping its minor version.
  // Older QuickTime movies can begin directly with a movie or media atom.
  if (data.length < 12) return false;
  const size = data.readUInt32BE(0);
  if (tag(4)!=='ftyp') return type==='video/quicktime' && size>=8 && ['wide','moov','mdat'].includes(tag(4));
  if (size<16 || size%4 || data.length<16) return false;
  const brands = [tag(8)];
  for (let offset=16;offset+4<=Math.min(size,data.length);offset+=4) brands.push(tag(offset));
  // AVIF also advertises HEIF compatibility. Check the specific brand first.
  if (brands.some(b=>b==='avif'||b==='avis')) return type==='image/avif';
  if (brands.some(b=>/^(hei[cxms]|hev[cxms]|mif[12]|msf1)$/.test(b))) return type==='image/heic' || type==='image/heif';
  if (brands.includes('qt  ')) return type==='video/quicktime';
  return (type==='video/mp4' || type==='video/x-m4v') &&
    brands.some(b=>/^(isom|iso[2-9]|mp4[12]|avc1|M4V |M4VH|M4VP|3gp[4-9]|MSNV|XAVC|dash)$/.test(b));
}

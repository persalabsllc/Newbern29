// Minimal local server, production uses Vercel's static hosting and Node function.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';


const mime = {'.json':'application/json','.mjs':'text/javascript','.html':'text/html; charset=UTF-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff':'font/woff','.webp':'image/webp','.mp4':'video/mp4','.jpg':'image/jpeg'};
const root = resolve('dist');
const {headers} = JSON.parse(await readFile('vercel.json'));
createServer(async (req,res) => {
  for (const {key,value} of headers[0].headers) res.setHeader(key,value);
  const u = new URL(req.url,'http://localhost');
  req.query=Object.fromEntries(u.searchParams);
  let path=u.pathname;
  const story=path.match(/^\/(news|events|traffic|notices)\/([^/]+)$/);
  if(story){req.query={section:story[1],id:story[2]};path='/api/reader'}
  if (['/api/today','/api/weather','/api/local','/api/events','/api/upload','/api/radar','/api/reader'].includes(path)) {
    const {default:handler} = await import('.'+path+'.js');
    res.status = code => {res.statusCode=code;return res;};
    res.json = data => {res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));};
    if (path==='/api/upload' && req.method==='POST') {
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length>20000) return res.status(413).end();
      }
      try { req.body = JSON.parse(raw); } catch { return res.status(400).end(); }
    }
    return handler(req,res);
  }
  try {
    const file = resolve(root,'.'+(path === '/' ? '/index.html' : extname(path) ? path : path + '.html'));
    if (!file.startsWith(root+sep)) throw new Error('path');
    const data = await readFile(file);
    res.setHeader('Content-Type',mime[extname(file)] || 'text/plain');
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (range) {
      const start = Number(range[1]), end = Math.min(Number(range[2] || data.length-1),data.length-1);
      res.writeHead(206,{'Content-Range':'bytes '+start+'-'+end+'/'+data.length,'Content-Length':end-start+1,'Accept-Ranges':'bytes'});
      res.end(data.subarray(start,end+1));
    } else res.end(data);
  } catch { res.writeHead(404).end(); }
}).listen(Number(process.env.PORT || 4173),'127.0.0.1');

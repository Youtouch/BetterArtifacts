import { createServer } from 'node:http'; import { readFileSync, existsSync, statSync } from 'node:fs'; import { join, extname } from 'node:path'; import { gzipSync } from 'node:zlib';
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.mp4': 'video/mp4', '.json': 'application/json', '.svg': 'image/svg+xml' };
const packed = new Map();
export async function serve(dir) { // like GitHub Pages: gzip, ranges for clips, 404
  const srv = createServer((q, r) => { let u = decodeURIComponent(q.url.split('?')[0]); let f = join(dir, u);
    if (existsSync(f) && statSync(f).isDirectory()) { if (!u.endsWith('/')) { r.writeHead(301, { location: u + '/' }); return r.end(); } f = join(f, 'index.html'); }
    if (!existsSync(f)) { r.writeHead(404); return r.end('no'); }
    const t = T[extname(f)] || 'application/octet-stream', b = readFileSync(f), m = /bytes=(\d*)-(\d*)/.exec(q.headers.range || '');
    if (m && !/html/.test(t)) { const a = +m[1] || 0, z = m[2] ? Math.min(+m[2], b.length - 1) : b.length - 1; r.writeHead(206, { 'content-type': t, 'content-range': `bytes ${a}-${z}/${b.length}`, 'accept-ranges': 'bytes', 'content-length': z - a + 1 }); return r.end(b.subarray(a, z + 1)); }
    if (/text|json|svg/.test(t)) { if (!packed.has(f)) packed.set(f, gzipSync(b)); r.writeHead(200, { 'content-type': t, 'content-encoding': 'gzip' }); return r.end(packed.get(f)); }
    r.writeHead(200, { 'content-type': t, 'accept-ranges': 'bytes', 'content-length': b.length }); r.end(b); });
  await new Promise((k) => srv.listen(0, k)); return 'http://localhost:' + srv.address().port;
}

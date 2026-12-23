#!/usr/bin/env node
// Serves review pages on this computer and keeps their feedback in plain files, so an agent in the game project
// reads the developer's feedback straight from disk: no artifact, no account, no copy and paste.
//
// Usage: node tools/serve.mjs <pages dir> [--db <dir>] [--port 4417]
//   <pages dir>  a folder of built pages (dist/) or one page's folder (dist/my-review)
//   --db         where feedback and agent replies live; default ReviewKit/db in the current folder
//
// Then open http://localhost:4417/<review>/ . The page saves to:
//   <db>/feedback/<review>-r<round>-local.json   the developer's feedback (status "draft" while working, "sent" on Send)
// and shows anything the agent writes to:
//   <db>/agent/<review>.json                      { "round": 1, "message": "...", "replies": {"a#2": "..."}, "notes": {} }
// Only this computer can reach it (it listens on 127.0.0.1).
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, renameSync, readdirSync } from 'node:fs';
import { join, resolve, extname, sep, dirname } from 'node:path';
import { ran } from './say.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
};
const DOC = /^(feedback|agent|state)\/[\w.-]{1,120}$/; // the only documents a page may read or write

/** Where a review stands, from the files in the db: the newest round's feedback, the agent's reply, and one line
 *  per earlier round (newest first), so the list reads as the review's history. */
export function reviewStatus(db, review) {
  const dir = join(db, 'feedback');
  const read = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
  const mine = existsSync(dir) ? readdirSync(dir).filter((f) => f.startsWith(review + '-r') && f.endsWith('.json')) : [];
  const docs = mine.map((f) => read(join(dir, f))).filter((x) => x && x.review === review)
    .sort((a, b) => (+b.round || 0) - (+a.round || 0) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  const fb = docs[0], reply = read(join(db, 'agent', review + '.json'));
  const replied = reply && fb && +reply.round === +fb.round;
  const picked = (d) => (d.pick ? `picked ${d.pick}${d.options?.[d.pick]?.label ? ` (${d.options[d.pick].label})` : ''}` : '');
  const text = !fb ? 'Not opened yet'
    : fb.status === 'sent' ? `Round ${fb.round}: sent${fb.pick ? ', ' + picked(fb) : ''}${replied ? '. The agent replied.' : '. Waiting for the agent.'}`
      : `Round ${fb.round}: in progress, not sent yet`;
  const seen = new Set([+fb?.round]), earlier = [];
  for (const d of docs) {
    if (seen.has(+d.round)) continue; // the newest document of each round speaks for it
    seen.add(+d.round);
    earlier.push({ round: +d.round || null, status: d.status || 'draft', pick: d.pick || null,
      text: `Round ${d.round}: ${d.status === 'draft' ? 'not sent' : d.pick ? picked(d) : 'sent, no pick'}` });
  }
  return { title: fb?.title || '', round: fb?.round || null, status: fb?.status || 'new', replied: !!replied, text, earlier };
}

/** A picture for the page list: the page's own capture of Today, if it has one (captures/today.*). */
export function pageThumb(pageDir) {
  const dir = join(pageDir, 'captures');
  if (!existsSync(dir)) return '';
  return readdirSync(dir).find((f) => /^today\.(png|jpe?g|webp|gif|svg)$/i.test(f)) || '';
}

export function startServer({ root, db = 'ReviewKit/db', port = 4417, log = console.log } = {}) {
  root = resolve(root);
  db = resolve(db);
  const docFile = (p) => join(db, ...p.split('/')) + '.json';
  // one request that goes wrong (an address like /%, a full disk) is answered with an error: the server goes on
  const server = createServer((req, res) => { try { answer(req, res); } catch (e) { failed(res, e); } });
  const failed = (res, e) => { if (!res.headersSent) res.writeHead(e instanceof URIError || e instanceof TypeError ? 400 : 500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: e.message })); };
  const answer = (req, res) => {
    const u = new URL(req.url, 'http://localhost');
    const send = (code, body, type = 'application/json') => {
      res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    // only pages on this computer: another site can't write here, even by pointing its own name at 127.0.0.1
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '')) return send(403, { error: 'open the page as http://localhost' });
    const origin = req.headers.origin;
    if (origin && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) return send(403, { error: 'other sites cannot use this server' });
    if (u.pathname === '/__review/ping') return send(200, { reviewKit: true, db });
    if (u.pathname === '/__review/doc') {
      const p = u.searchParams.get('path') || '';
      if (!DOC.test(p) || p.includes('..')) return send(400, { error: 'path must be feedback/<id> or agent/<id>' });
      const file = docFile(p);
      if (req.method === 'GET') return existsSync(file) ? send(200, readFileSync(file)) : send(404, { error: 'not found' });
      if (req.method === 'PUT') {
        let body = '';
        req.setEncoding('utf8');
        req.on('data', (c) => { body += c; if (body.length > 2e8) req.destroy(); }); // pictures and voice notes are in it
        req.on('end', () => {
          let doc;
          try { doc = JSON.parse(body); } catch { return send(400, { error: 'not JSON' }); }
          if (!doc || typeof doc !== 'object') return send(400, { error: 'not a document' });
          try {
            mkdirSync(dirname(file), { recursive: true });
            writeFileSync(file + '.tmp', JSON.stringify(doc, null, 1));
            renameSync(file + '.tmp', file); // readers never see half a file
          } catch (e) { return failed(res, e); }
          if (doc.status === 'sent') log(`feedback sent: ${file}${doc.digest ? '\n' + doc.digest : ''}`);
          send(200, { ok: true });
        });
        return;
      }
      return send(405, { error: 'GET or PUT' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { error: 'GET only' });
    let file = resolve(join(root, decodeURIComponent(u.pathname)));
    if (file !== root && !file.startsWith(root + sep)) return send(403, { error: 'outside the pages folder' });
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!u.pathname.endsWith('/')) { res.writeHead(301, { location: u.pathname + '/' }); return res.end(); }
      if (existsSync(join(file, 'index.html'))) file = join(file, 'index.html');
      else {
        const pages = readdirSync(file).filter((d) => existsSync(join(file, d, 'index.html')));
        const clean = (t) => String(t).replace(/[<&]/g, '');
        return send(200, `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Review pages</title><body style="font:16px system-ui;padding:24px;max-width:640px"><main><h1>Review pages</h1><ul style="padding:0;list-style:none">${pages.map((d) => {
          const st = reviewStatus(db, d), thumb = pageThumb(join(file, d)), href = encodeURIComponent(d) + '/';
          const pic = thumb ? `<a href="${href}" tabindex="-1"><img src="${href}captures/${encodeURIComponent(thumb)}" alt="" width="96" height="54" style="object-fit:cover;border-radius:4px;background:#eef;flex:none"></a>` : '';
          const before = st.earlier.length ? `<br><small style="color:#889">${st.earlier.map((r) => clean(r.text)).join(' · ')}</small>` : '';
          return `<li style="margin:0 0 14px;display:flex;gap:12px;align-items:flex-start">${pic}<span><a href="${href}" style="font-weight:600">${clean(st.title || d)}</a><br><small style="color:#667">${clean(st.text)}</small>${before}</span></li>`;
        }).join('')}</ul></main>`, TYPES['.html']);
      }
    }
    if (!existsSync(file)) return send(404, { error: 'not found' });
    send(200, readFileSync(file), TYPES[extname(file).toLowerCase()] || 'application/octet-stream');
  };
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => ok(server));
  });
}

if (ran(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : d; };
  const db = opt('--db', 'ReviewKit/db'), port = +opt('--port', 4417);
  const root = args[0];
  if (!root || !existsSync(root)) { console.error('Usage: node tools/serve.mjs <pages dir> [--db ReviewKit/db] [--port 4417]'); process.exit(1); }
  startServer({ root, db, port }).then(() => {
    const one = existsSync(join(root, 'index.html'));
    console.log(`Review pages: http://localhost:${port}/${one ? '' : '<review>/'}`);
    console.log(`Feedback is saved in ${resolve(db, 'feedback')}; agent replies are read from ${resolve(db, 'agent')}.`);
  }, (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use: pass --port 4418, or use the server already running.` : e.message); process.exit(1); });
}

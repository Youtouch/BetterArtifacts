// `ba dev`: serves a static web game, injects the runtime, hosts the Studio and keeps everything in sync.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from './store.js';
import { validateProposal, digest, applyFeedback } from './proposals.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUNTIME = path.join(HERE, '..', 'runtime', 'runtime.js');
const STUDIO = path.join(HERE, '..', 'studio');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
};

function inside(dir, file) {
  return file === dir || file.startsWith(dir + path.sep);
}

const IGNORE = /(^|[\\/])(\.git|node_modules|\.DS_Store)([\\/]|$)|\.tmp$/;

function sameJSON(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

async function body(req, limit = 2_000_000) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error('body too large'), { status: 413 });
    chunks.push(c);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw Object.assign(new Error('invalid JSON'), { status: 400 });
  }
}

function send(res, status, data, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
}

export function overridesFor(store, spec) {
  // spec "proposalId:variantId"
  if (!spec) return { overrides: {}, variant: null };
  const [pid, vid] = String(spec).split(':');
  const p = store.proposal(pid);
  const v = p?.variants.find((x) => x.id === vid);
  return { overrides: v ? { ...v.set } : {}, variant: v ? `${pid}:${vid}` : null };
}

export function injectBoot(html, boot) {
  const json = JSON.stringify(boot).replace(/</g, '\\u003c');
  const tags = `<script>window.__BA_BOOT__=${json}</script><script src="/__ba/runtime.js"></script>`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => `${m}\n${tags}`);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (m) => `${m}\n<head>${tags}</head>`);
  return tags + html;
}

export function createDevServer({ root, log = console.log } = {}) {
  const store = new Store(root);
  const clients = new Set();

  function broadcast(event, data) {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of clients) res.write(msg);
  }

  async function api(req, res, route) {
    if (route === 'state' && req.method === 'GET') return send(res, 200, store.state());
    if (route === 'events' && req.method === 'GET') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      res.write(`event: hello\ndata: {}\n\n`);
      clients.add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 20000);
      req.on('close', () => {
        clearInterval(ping);
        clients.delete(res);
      });
      return;
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });
    const data = await body(req);

    if (route === 'registry') {
      const knobs = data.knobs && typeof data.knobs === 'object' ? data.knobs : {};
      const current = store.registry().knobs || {};
      const merged = { ...current, ...knobs };
      if (!sameJSON(merged, current)) store.saveRegistry(merged);
      return send(res, 200, { ok: true });
    }
    if (route === 'tuning') {
      const values = data.values && typeof data.values === 'object' ? data.values : {};
      const tuning = data.replace ? store.saveTuning(values) : store.mergeTuning(values);
      return send(res, 200, { ok: true, tuning });
    }
    if (route === 'proposals') {
      const { proposal, errors, warnings } = validateProposal({ by: 'human', ...data.proposal }, store);
      if (errors.length) return send(res, 422, { errors, warnings });
      store.saveProposal(proposal);
      return send(res, 200, { ok: true, proposal, warnings });
    }
    if (route === 'feedback') {
      const fb = data.feedback || {};
      const stamp = new Date().toISOString();
      const id = fb.kind === 'session' ? `session-${stamp.replace(/[-:T]/g, '').slice(0, 14)}` : fb.proposal;
      if (!id || (fb.kind !== 'session' && !store.proposal(fb.proposal))) {
        return send(res, 422, { errors: ['unknown proposal'] });
      }
      const saved = store.saveFeedback({ ...fb, id, at: stamp, consumed: false });
      let applied = null;
      if (data.apply) {
        applied = applyFeedback(store, id).changed;
        // The human already applied it; the agent still gets the verdict as news.
        store.saveFeedback({ ...store.feedback(id), consumed: false });
      }
      return send(res, 200, { ok: true, feedback: saved, digest: digest(saved), applied });
    }
    return send(res, 404, { error: 'unknown api route' });
  }

  function serveFile(res, file, url) {
    fs.stat(file, (err, st) => {
      if (!err && st.isDirectory()) return serveFile(res, path.join(file, 'index.html'), url);
      if (err) return send(res, 404, 'not found', 'text/plain');
      const ext = path.extname(file).toLowerCase();
      const type = TYPES[ext] || 'application/octet-stream';
      if (ext === '.html' && inside(store.root, file)) {
        const spec = url.searchParams.get('ba');
        const { overrides, variant } = overridesFor(store, spec);
        const boot = {
          api: '/__ba/api',
          tuning: store.tuning(),
          overrides,
          variant,
          noReport: url.searchParams.has('ba_noreport'),
        };
        return send(res, 200, injectBoot(fs.readFileSync(file, 'utf8'), boot), type);
      }
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'content-length': st.size });
      fs.createReadStream(file).pipe(res);
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);
      if (pathname === '/__ba/runtime.js') return serveFile(res, RUNTIME, url);
      if (pathname.startsWith('/__ba/api/')) return await api(req, res, pathname.slice('/__ba/api/'.length));
      if (pathname === '/__ba' || pathname === '/__ba/') return serveFile(res, path.join(STUDIO, 'index.html'), url);
      if (pathname.startsWith('/__ba/')) {
        const file = path.resolve(STUDIO, '.' + pathname.slice('/__ba'.length));
        if (!inside(STUDIO, file)) return send(res, 403, 'forbidden', 'text/plain');
        return serveFile(res, file, url);
      }
      const file = path.resolve(store.root, '.' + pathname);
      if (!inside(store.root, file)) return send(res, 403, 'forbidden', 'text/plain');
      return serveFile(res, file, url);
    } catch (err) {
      send(res, err.status || 500, { error: err.message });
    }
  });

  // Watch the game folder: .ba/ and tuning changes refresh the Studio; anything else reloads the game.
  let watcher = null;
  const pending = { state: false, tuning: false, reload: new Set() };
  let timer = null;
  function flush() {
    timer = null;
    if (pending.tuning) broadcast('tuning', store.tuning());
    if (pending.state || pending.tuning) broadcast('state', store.state());
    if (pending.reload.size) {
      const files = [...pending.reload];
      broadcast('reload', { files });
      log(`reload  ${files.slice(0, 3).join(', ')}${files.length > 3 ? ` +${files.length - 3}` : ''}`);
    }
    pending.state = pending.tuning = false;
    pending.reload.clear();
  }
  function onChange(_event, filename) {
    if (!filename || IGNORE.test(filename)) return;
    const rel = filename.split(path.sep).join('/');
    if (rel === 'ba.tuning.json') pending.tuning = true;
    else if (rel === '.ba' || rel.startsWith('.ba/')) pending.state = true;
    else pending.reload.add(rel);
    clearTimeout(timer);
    timer = setTimeout(flush, 80);
  }

  return {
    server,
    store,
    listen(port = 5177, host = '127.0.0.1') {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          try {
            watcher = fs.watch(store.root, { recursive: true }, onChange);
          } catch (err) {
            log(`file watching unavailable: ${err.message}`);
          }
          resolve(server.address());
        });
      });
    },
    close() {
      watcher?.close();
      for (const res of clients) res.end();
      clients.clear();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

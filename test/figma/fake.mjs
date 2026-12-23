// A stand-in for api.figma.com, for test/figma.test.mjs: the answers have the shape of Figma's own API description
// (npm @figma/rest-api-spec 0.47.0, openapi.yaml), which they were checked against with Python's jsonschema.
import { createServer } from 'node:http';
import zlib, { deflateSync } from 'node:zlib';

const base = (id, type, name, [x, y, width, height], more = {}) => {
  const b = { x, y, width, height };
  return { id, name, type, scrollBehavior: 'SCROLLS', absoluteBoundingBox: b, absoluteRenderBounds: b, ...(type === 'SECTION' ? {} : { blendMode: 'PASS_THROUGH', effects: [] }), fills: [], ...more };
};
const frame = (id, name, box, children = [], more = {}) => base(id, 'FRAME', name, box, { clipsContent: true, children, ...more });
const inst = (id, name, box, children = []) => base(id, 'INSTANCE', name, box, { clipsContent: false, componentId: '9:9', overrides: [], children });
const text = (id, characters, box) => base(id, 'TEXT', characters.slice(0, 40), box, { characters, style: {}, characterStyleOverrides: [], styleOverrideTable: {}, lineTypes: ['NONE'], lineIndentations: [0] });
const rect = (id, name, box) => base(id, 'RECTANGLE', name, box);
const wrap = (document) => ({ document, components: {}, componentSets: {}, schemaVersion: 0, styles: {} });

const screen = (n, name, x, pay) => frame(`${n}:1`, name, [x, 100, 800, 600], [
  rect(`${n}:2`, 'Rectangle 1', [x, 100, 800, 600]),
  text(`${n}:3`, 'Checkout', [x + 40, 130, 300, 40]),
  frame(`${n}:4`, 'Card form', [x + 40, 200, 720, 240], [text(`${n}:5`, 'Card number', [x + 60, 220, 200, 24]), base(`${n}:9`, 'RECTANGLE', 'Hidden layer', [x + 40, 200, 720, 240], { visible: false })]),
  inst(`${n}:6`, 'Pay button', [x + 40, 560, 300, 80], [rect(`I${n}:6;4:1`, 'Vector', [x + 40, 560, 300, 80]), text(`I${n}:6;4:2`, pay, [x + 120, 585, 140, 30])]),
]);
export const FRAMES = { '1:1': screen(1, 'Checkout', 100, 'Pay now'), '2:1': screen(2, 'Checkout v2', 1000, 'Place order'), '3:1': frame('3:1', '支払い画面', [2000, 100, 390, 844], [text('3:2', '支払う', [2020, 800, 350, 60])]) };
const section = base('5:1', 'SECTION', 'Proposals', [900, 0, 2000, 1200], { sectionContentsHidden: false, children: [FRAMES['3:1'], FRAMES['2:1']] });
export const NODES = { ...FRAMES, '5:1': section };
const file = { name: 'Web shop', role: 'editor', lastModified: '2026-12-20T10:00:00Z', editorType: 'figma', thumbnailUrl: 'https://example.com/t.png', version: '123' };
export const nodes = (ids, name = 'Web shop') => ({ ...file, name, nodes: Object.fromEntries(ids.filter((i) => NODES[i]).map((i) => [i, wrap(NODES[i])])) });

const user = (handle) => ({ id: String(handle.length * 7919), handle, img_url: 'https://example.com/a.png' });
const say = (id, by, message, at, client_meta, more = {}) => ({ id, file_key: 'KeyWebShop123', user: user(by), message, created_at: at, resolved_at: null, client_meta, order_id: null, reactions: [], ...more });
export const comments = () => ({ comments: [
  say('900', 'Lee', 'Agree, and "Pay" is enough', '2026-12-21T09:00:00Z', { x: 0, y: 0 }, { parent_id: '800' }),
  say('800', 'Ana', 'Too small on a phone,\nmake it 56 px high', '2026-12-20T10:00:00Z', { node_id: '1:1', node_offset: { x: 190, y: 495 } }, { order_id: '12', reactions: [{ user: user('Lee'), emoji: ':+1:', created_at: '2026-12-20T11:00:00Z' }] }),
  say('801', 'Lee', 'The form reads better here', '2026-12-20T12:00:00Z', { node_id: '2:1', node_offset: { x: 40, y: 100 }, region_width: 720, region_height: 240, comment_pin_corner: 'bottom-right' }, { order_id: '13' }),
  say('802', '美咲', 'ボタンの色を変えて 🙂', '2026-12-21T08:00:00Z', { node_id: '3:1', node_offset: { x: 100, y: 730 } }, { order_id: '15' }),
  say('803', 'Ana', 'Old: wrong font', '2026-12-01T08:00:00Z', { node_id: '1:1', node_offset: { x: 60, y: 50 } }, { order_id: '3', resolved_at: '2026-12-02T08:00:00Z' }),
  say('804', 'Ana', 'Which of these ships first?', '2026-12-21T10:00:00Z', { x: 640, y: -80 }, { order_id: '16' }),
  say('805', 'Lee', 'This screen is gone', '2026-12-21T11:00:00Z', { node_id: '7:7', node_offset: { x: 5, y: 5 } }, { order_id: '17' }),
] });

/** A plain picture of one color. */
export function png(w, h, [r, g, b] = [200, 210, 230]) {
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(crc(b)); return Buffer.concat([n, b, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, Buffer.from([r, g, b]))]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}
function crc(b) { // zlib.crc32 came with Node 22.2
  if (zlib.crc32) return zlib.crc32(b);
  let c = -1;
  for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); }
  return (c ^ -1) >>> 0;
}

/** Starts it. fail: { '/comments': [{ status, headers, body }] } is given out first, once each. seen: every request. */
export async function fakeFigma({ token = 'figd_test', fail = {}, picture = null } = {}) {
  const seen = [], posted = [], images = { round: 0 }, pics = createServer((q, a) => {
    seen.push({ host: 'pictures', url: q.url, headers: q.headers });
    const u = new URL(q.url, 'http://x');
    if (fail.pictures?.length) { a.writeHead(fail.pictures.shift()); return a.end('<Error>Request has expired</Error>'); }
    const id = u.searchParams.get('id'), n = NODES[id].absoluteBoundingBox, s = +u.searchParams.get('s');
    a.writeHead(200, { 'content-type': 'image/png' }); a.end(picture ? picture(id) : png(Math.round(n.width * s), Math.round(n.height * s)));
  });
  const api = createServer((q, a) => {
    let body = '';
    q.on('data', (d) => { body += d; }).on('end', () => {
      seen.push({ host: 'api', method: q.method, url: q.url, headers: q.headers, body });
      const send = (d, status = 200, headers = {}) => { a.writeHead(status, { 'content-type': 'application/json', ...headers }); a.end(JSON.stringify(d)); };
      const u = new URL(q.url, 'http://x'), first = Object.entries(fail).find(([k, l]) => k.startsWith('/') && l.length && q.url.includes(k));
      if (first) { const f = first[1].shift(); return send(f.body || { status: f.status, err: f.err || '' }, f.status, f.headers); }
      if (q.headers['x-figma-token'] !== token) return send({ status: 403, err: 'Invalid token' }, 403);
      const [, , what, key, sub] = u.pathname.split('/');
      if (!['KeyWebShop123', 'BranchKey456'].includes(key)) return send({ status: 404, err: 'Not found' }, 404);
      const ids = (u.searchParams.get('ids') || '').split(',');
      if (what === 'images') { images.round++; return send({ err: null, images: Object.fromEntries(ids.map((i) => [i, NODES[i] ? `http://127.0.0.1:${pics.address().port}/p?id=${encodeURIComponent(i)}&s=${u.searchParams.get('scale') || 1}&round=${images.round}` : null])) }); }
      if (sub === 'nodes') return send({ ...nodes(ids, key === 'BranchKey456' ? 'New checkout' : 'Web shop'), nodes: Object.fromEntries(ids.map((i) => [i, NODES[i] ? wrap(NODES[i]) : null])) });
      if (sub === 'comments' && q.method === 'POST') { const d = JSON.parse(body); posted.push(d); return send(say(String(1000 + posted.length), 'Me', d.message, '2026-12-23T09:00:00Z', d.client_meta || { x: 0, y: 0 }, d.comment_id ? { parent_id: d.comment_id } : { order_id: String(20 + posted.length) })); }
      if (sub === 'comments') return send({ comments: key === 'BranchKey456' ? [] : [...comments().comments, ...posted.map((d, i) => say(String(1001 + i), 'Me', d.message, '2026-12-23T09:00:00Z', d.client_meta || { x: 0, y: 0 }))] });
      send({ status: 404, err: 'Not found' }, 404);
    });
  });
  await Promise.all([api, pics].map((s) => new Promise((r) => s.listen(0, '127.0.0.1', r))));
  return { api: `http://127.0.0.1:${api.address().port}`, seen, posted, close: () => [api, pics].forEach((s) => { s.closeAllConnections?.(); s.close(); }) };
}

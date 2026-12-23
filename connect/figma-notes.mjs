// Figma's comments and frames as Review Format documents, and a review's notes as Figma comments. Only the turning of
// one into the other: tools/figma.mjs does the talking to Figma, and connect/from/figma.mjs reads saved answers in the page.
// Field names are those of Figma's own API description (npm @figma/rest-api-spec 0.47: Comment, FrameOffset, FrameOffsetRegion).
import { feedbackIssues } from './notes.mjs';

const line = (s) => String(s ?? '').replace(/[\s\x00-\x1f\x7f-\x9f]+/g, ' ').trim(); // nor codes a terminal would obey
const r2 = (n) => Math.round(n * 100) / 100, r3 = (n) => Math.round(n * 1000) / 1000;
const day = (s) => String(s || '').slice(0, 10);
const ascii = (s) => line(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
const partName = (s) => line(s).toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

/** "I1-2;3-4" as links write it, "I1:2;3:4" as the API does. */
export const nodeId = (s) => String(s).replace(/(\d)-(?=\d)/g, '$1:');
/** What a Figma link names: { key, node, name, kind }. A branch has a key of its own, which the API takes like a file's. */
export function figmaLink(text) {
  let u;
  const s = line(text);
  try { u = new URL(/^(www\.)?figma\.com\//i.test(s) ? `https://${s}` : s); } catch { throw new Error(`"${s.slice(0, 80)}" is not a Figma link: in Figma, Share > Copy link`); }
  if (!/(^|\.)figma\.com$/i.test(u.hostname)) throw new Error(`${u.hostname} is not figma.com`);
  if (/^\/embed/.test(u.pathname) && u.searchParams.get('url')) return figmaLink(u.searchParams.get('url'));
  const p = u.pathname.split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  if (p[0] === 'community') throw new Error('this is a Community page: open it in Figma (a copy of your own) and use that file\'s link');
  if (!/^(file|design|board|slides|deck|proto|buzz|site|make|dev)$/.test(p[0]) || !/^[A-Za-z0-9]{6,}$/.test(p[1] || '')) throw new Error('this Figma link names no file: open the file and use Share > Copy link');
  const branch = p[2] === 'branch' && /^[A-Za-z0-9]{6,}$/.test(p[3] || '');
  const node = u.searchParams.get('node-id') || '';
  return { kind: p[0], key: branch ? p[3] : p[1], ...(branch ? { main: p[1] } : {}), name: line((branch ? p[4] : p[2]) || '').replace(/-+/g, ' ').trim(), node: node && nodeId(node) };
}
export const nodeUrl = (key, node, kind = 'design') => `https://www.figma.com/${['board', 'slides', 'buzz', 'site'].includes(kind) ? kind : 'design'}/${key}${node ? `?node-id=${encodeURIComponent(node.replace(/:/g, '-'))}` : ''}`;

const box = (n) => { const b = n?.absoluteBoundingBox; return b && b.width > 0 && b.height > 0 ? b : null; };
const inside = (b, x, y) => x >= b.x && y >= b.y && x <= b.x + b.width && y <= b.y + b.height;
// names Figma gives by itself say nothing about what the layer is
const plainName = (n) => !line(n.name) || (/^(vector|rectangle|ellipse|line|group|frame|union|subtract|intersect|exclude|polygon|star|image|mask group|component|container|auto layout)( ?\d+)?$/i.test(line(n.name)) && n.type !== 'TEXT');
/** The layer under a point: the deepest one with a name someone gave it, from the topmost down. */
function layerAt(frame, x, y) {
  let best = null, n = frame;
  for (;;) {
    n = [...(n.children || [])].reverse().find((c) => c.visible !== false && box(c) && inside(box(c), x, y));
    if (!n) return best;
    if (!plainName(n)) best = n;
  }
}
const walk = (n, f, up = null) => { f(n, up); for (const c of n.children || []) walk(c, f, n); };
/** Every node in GET /v1/files/:key/nodes answers (or a whole GET /v1/files/:key), by id. */
function nodesOf(...answers) {
  const out = new Map(), tops = new Map();
  for (const a of answers.filter(Boolean)) {
    const roots = a.nodes ? Object.entries(a.nodes).map(([id, v]) => [id, v?.document]) : a.document ? [['', a.document]] : [];
    for (const [id, d] of roots) if (d) { if (id) tops.set(id, d); walk(d, (n, up) => { if (!out.has(n.id)) out.set(n.id, { node: n, up }); }); }
  }
  return { get: (id) => out.get(id)?.node || tops.get(id) || null, up: (id) => out.get(id)?.up || null };
}
const region = (x, y) => { const v = y < 0.34 ? 'top' : y > 0.66 ? 'bottom' : 'middle', h = x < 0.34 ? 'left' : x > 0.66 ? 'right' : 'center'; return v === 'middle' && h === 'center' ? 'center' : `${v}-${h}`; };
const EMOJI = { '+1': '👍', '-1': '👎', heart: '❤️', eyes: '👀', question: '❓', thumbsup: '👍', thumbsdown: '👎' };
const emoji = (s) => { const k = String(s || '').replace(/^:|:$/g, '').split('::')[0]; return EMOJI[k] || `:${k}:`; };

/** Comments as threads: each top one with its replies, oldest first. A reply whose comment was deleted stands by itself. */
export function threads(list) {
  if (!Array.isArray(list)) throw new Error('not Figma\'s comments: it needs the JSON that GET /v1/files/:key/comments returns');
  const all = list.filter((c) => c && c.id != null), ids = new Set(all.map((c) => String(c.id))), at = (a, b) => String(a.created_at || '').localeCompare(String(b.created_at || ''));
  const top = all.filter((c) => !c.parent_id || !ids.has(String(c.parent_id))).sort(at);
  const nums = top.map((c) => +c.order_id), own = nums.every((n) => Number.isInteger(n) && n > 0) && new Set(nums).size === nums.length;
  return top.map((c, i) => ({ c, n: own ? nums[i] : i + 1, replies: all.filter((r) => r !== c && String(r.parent_id) === String(c.id)).sort(at) }));
}
// Where a comment is: { node, dx, dy, w, h } in its frame (dx, dy the middle of a region), or { x, y } on the canvas.
function placeOf(m) {
  if (!m) return {};
  const w = +m.region_width || 0, h = +m.region_height || 0;
  if (m.node_id) return { node: String(m.node_id), dx: (+m.node_offset?.x || 0) + w / 2, dy: (+m.node_offset?.y || 0) + h / 2, w, h };
  return Number.isFinite(+m.x) && m.x != null ? { x: +m.x + w / 2, y: +m.y + h / 2, w, h } : {};
}
const who = (c) => line(c.user?.handle) || 'someone';
const reactionsOf = (c) => { const out = {}; for (const r of c.reactions || []) { const k = emoji(r.emoji), n = who(r); if (!(out[k] ||= []).includes(n)) out[k].push(n); } return out; };

/** The frames with comments on them, for GET /v1/files/:key/nodes. */
export const commentNodes = (list, { resolved = false } = {}) => [...new Set(threads(list).filter((t) => resolved || !t.c.resolved_at).map((t) => placeOf(t.c.client_meta).node).filter(Boolean))];

/**
 * A file's open comments as one feedback document, with a digest an agent reads. Each frame is an option (its name the label), and each
 * comment a mark numbered as Figma numbers it, so "#12" is 12 in both. nodes: the answer about those frames, for their
 * names, sizes and the layer under each pin; without it the frame's id stands in for its name.
 */
export function commentsFeedback({ comments, nodes, link = null, name = '', resolved = false }) {
  const list = Array.isArray(comments) ? comments : comments?.comments, all = threads(list), open = all.filter((t) => resolved || !t.c.resolved_at);
  const key = link?.key || line(list.find((c) => c?.file_key)?.file_key), kind = link?.kind, file = line(name) || line(nodes?.name) || link?.name || 'a Figma file';
  const N = nodesOf(nodes), options = {}, about = new Map(), ids = new Map(), used = new Set(), people = new Set();
  const free = (s) => { let out = s, i = 2; while (used.has(out)) out = `${s}-${i++}`; used.add(out); return out; };
  // frames in the order of their first comment, the canvas last
  for (const { c, n, replies } of [...open].sort((a, b) => !placeOf(a.c.client_meta).node - !placeOf(b.c.client_meta).node || a.n - b.n)) {
    const p = placeOf(c.client_meta), frame = p.node ? N.get(p.node) : null, b = box(frame), k = p.node || '';
    if (!ids.has(k)) {
      const label = p.node ? line(frame?.name) || `Frame ${p.node}` : 'On the canvas, beside the frames';
      const id = free(p.node ? ascii(frame?.name) || `frame-${ascii(p.node)}` : 'canvas');
      ids.set(k, id);
      options[id] = { label, marks: [], where: {} };
      about.set(id, { size: b ? [Math.round(b.width), Math.round(b.height)] : null, url: key ? nodeUrl(key, p.node || '', kind) : '', gone: !!nodes && !!p.node && !frame });
    }
    const id = ids.get(k), o = options[id], layer = b && layerAt(frame, b.x + p.dx, b.y + p.dy), m = { n, id: `fig-${c.id}`, kind: p.w && p.h ? 'box' : 'pin', on: [] };
    if (layer) {
      const url = key ? nodeUrl(key, layer.id, kind) : '', base = line(layer.name).slice(0, 60);
      let on = base, i = 2;
      while (o.where[on] && o.where[on] !== url) on = `${base} (${i++})`; // two layers of the same name
      m.on = [on];
      if (url) o.where[on] = url;
    }
    if (b) { const x = Math.min(1, Math.max(0, p.dx / b.width)), y = Math.min(1, Math.max(0, p.dy / b.height)); m.at = [r2(x), r2(y)]; m.region = region(x, y); }
    if (p.node) m.px = [Math.round(p.dx), Math.round(p.dy)]; else if (p.x != null) m.canvas = [Math.round(p.x), Math.round(p.y)];
    m.label = String(c.message ?? '').trim();
    m.by = who(c); m.made = String(c.created_at || '');
    people.add(m.by);
    if (replies.length) m.thread = replies.map((r) => (people.add(who(r)), { by: who(r), text: String(r.message ?? '').trim(), at: String(r.created_at || '') }));
    const rx = reactionsOf(c);
    if (Object.keys(rx).length) m.reactions = rx;
    if (c.resolved_at) m.resolved = { by: 'someone in Figma', at: String(c.resolved_at) };
    o.marks.push(m);
  }
  for (const o of Object.values(options)) if (!Object.keys(o.where).length) delete o.where;
  const sizes = [...about.values()].map((x) => x.size).filter(Boolean), same = sizes.length && sizes.every((s) => s[0] === sizes[0][0] && s[1] === sizes[0][1]) ? sizes[0] : null;
  const doc = {
    format: 'betterartifacts.feedback/1.3', kit: 'betterartifacts/figma', review: `figma-${ascii(file) || ascii(key) || 'file'}`, round: 1, title: `Comments on ${file} in Figma`,
    status: 'merged', updatedAt: open.flatMap((t) => [t.c, ...t.replies]).map((c) => String(c.created_at || '')).sort().pop() || '',
    ...(same ? { stage: same } : {}), pick: null, overall: '', reviewers: [...people], options, source: { app: 'figma', key, ...(key ? { url: nodeUrl(key, '', kind) } : {}) },
  };
  doc.digest = commentsDigest(doc, about, { file, resolved: all.length - open.length });
  return { doc, count: open.length, resolved: all.filter((t) => t.c.resolved_at).length };
}
function commentsDigest(doc, about, { file, resolved }) {
  const q = (s) => `"${line(s).slice(0, 1200)}"`, marks = Object.values(doc.options).flatMap((o) => o.marks), L = [];
  L.push(`REVIEW ${doc.review} r1: comments on "${file}" in Figma (${marks.length} ${marks.every((m) => !m.resolved) ? 'open' : 'in all'}${doc.reviewers.length ? `, from ${doc.reviewers.join(', ')}` : ''}${resolved ? `; ${resolved} resolved left out` : ''})`);
  if (doc.source.url) L.push(`FILE ${doc.source.url}`);
  for (const [id, o] of Object.entries(doc.options)) {
    const a = about.get(id);
    L.push(`[${id}] "${o.label}"${a.size ? ` ${a.size[0]}×${a.size[1]}` : ''}${a.gone ? ' (no longer in the file)' : ''}${id !== 'canvas' && a.url ? ` ${a.url}` : ''}`);
    for (const m of o.marks) {
      const on = m.on.length ? `[${m.on[0]}]` : m.region || '', at = m.px ? `at ${m.px[0]},${m.px[1]}px` : m.canvas ? `at ${m.canvas[0]},${m.canvas[1]} on the canvas` : '';
      L.push(`  ${m.n}. ${m.kind === 'box' ? 'box around' : 'pin'}${on ? ` ${on}` : ''}${at ? ` ${at}` : ''} ${q(m.label)} (${[m.by, day(m.made)].filter(Boolean).join(', ')})`);
      for (const x of m.thread || []) L.push(`     ↳ ${[x.by, day(x.at)].filter(Boolean).join(', ')}: ${q(x.text)}`);
      if (m.reactions) L.push(`     ${Object.entries(m.reactions).map(([k, n]) => `${k} ${n.join(', ')}`).join(' | ')}`);
      if (m.resolved) L.push(`     ✓ resolved ${day(m.resolved.at)}: settled, nothing to do`);
    }
  }
  const where = Object.values(doc.options).flatMap((o) => Object.entries(o.where || {}));
  if (where.length) L.push(`WHERE ${where.map(([p, s]) => `${p}=${s}`).join('; ')}`);
  return L.join('\n');
}

/* ---------- frames into a review ---------- */
/** The frames a chosen node stands for: itself, or what a section, a page or a component set holds. */
export function framesIn(node) {
  if (!['SECTION', 'CANVAS', 'COMPONENT_SET'].includes(node.type)) return box(node) ? [node] : [];
  return (node.children || []).filter((c) => c.visible !== false && ['FRAME', 'COMPONENT', 'INSTANCE', 'GROUP'].includes(c.type) && box(c))
    .sort((a, b) => (Math.abs(box(a).y - box(b).y) > Math.min(box(a).height, box(b).height) / 2 ? box(a).y - box(b).y : box(a).x - box(b).x));
}
// The layers worth naming on the page: named by someone, not a speck and not the whole frame, the biggest first.
function layersOf(frame, max = 30) {
  const f = box(frame), out = [], area = f.width * f.height;
  const go = (n, depth) => {
    for (const c of n.children || []) {
      const b = box(c);
      if (c.visible === false || !b) continue;
      const x = Math.max(b.x, f.x), y = Math.max(b.y, f.y), w = Math.min(b.x + b.width, f.x + f.width) - x, h = Math.min(b.y + b.height, f.y + f.height) - y;
      if (w <= 0 || h <= 0) continue;
      if (!plainName(c) && w * h < area * 0.9 && w >= 8 && h >= 8) out.push({ id: c.id, name: line(c.name), x: x - f.x, y: y - f.y, w, h });
      if (depth < 5) go(c, depth + 1);
    }
  };
  go(frame, 1);
  return out.sort((a, b) => b.w * b.h - a.w * a.h).slice(0, max);
}
const html = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Where a part of the page is in Figma. It comes back in the feedback ("where"), which is how a sent note finds its frame.
const place = (key, kind, node, frame) => `${nodeUrl(key, node, kind)} (${node === frame.id ? '' : 'in '}frame ${frame.id}, ${Math.round(box(frame).width)}×${Math.round(box(frame).height)})`;
const PLACE = /figma\.com\/\w+\/([A-Za-z0-9]+)\S* \((?:in )?frame ([^,]+), (\d+)×(\d+)\)/;

/**
 * A review.json from frames: the first is Today, the others the proposals, each at its own size on one stage, and the layers named so
 * a mark says what it is on. frames: [{ key, kind, node, comments }]; the caller saves each picture as frames/<option>.png.
 * Open comments come along as colleagues' feedback, one file per person.
 */
export function framesReview({ frames, title = '', question = '', file = '', answers = [] }) {
  if (frames.length < 2) throw new Error('a review compares at least two frames, today\'s first: add a second link, or link to a section that holds them');
  if (frames.length > 26) throw new Error(`${frames.length} frames are too many to compare: choose up to six`);
  const W = Math.ceil(Math.max(...frames.map((f) => box(f.node).width))), H = Math.ceil(Math.max(...frames.map((f) => box(f.node).height)));
  const id = (i) => (i ? String.fromCharCode(96 + i) : 'today'), used = new Set(['page', 'panel', 'frames']), where = {}, parts = [], labels = new Set();
  const options = frames.map((f, i) => {
    const oid = id(i), b = box(f.node), x = Math.round((W - b.width) / 2), pct = (v, of) => `${r3((v / of) * 100)}%`;
    const name = (s, alt) => { const p = partName(s) || alt; let out = p, k = 2; if (used.has(out)) out = `${p}-${oid}`; while (used.has(out)) out = `${p}-${oid}-${k++}`; used.add(out); return out; };
    const part = name(f.node.name, `frame-${oid}`), pic = `frames/${oid}.png`;
    where[part] = place(f.key, f.kind, f.node.id, f.node);
    const layers = layersOf(f.node).map((l) => {
      const p = name(l.name, `layer-${oid}`);
      where[p] = place(f.key, f.kind, l.id, f.node);
      return `<i data-part="${html(p)}" data-label="${html(l.name.slice(0, 60))}" style="left:${pct(l.x, b.width)};top:${pct(l.y, b.height)};width:${pct(l.w, b.width)};height:${pct(l.h, b.height)}"></i>`;
    });
    parts.push(`<div class="fig" data-show="shot == '${pic}'" data-part="${html(part)}" data-label="${html(line(f.node.name).slice(0, 60) || part)}" style="left:${x}px;width:${r2(b.width)}px;height:${r2(b.height)}px"><img data-src="${pic}" alt="${html(line(f.node.name))}">${layers.join('')}</div>`);
    let label = line(f.node.name).slice(0, 60) || `Frame ${f.node.id}`;
    if (labels.has(label)) label = `${label} (${oid})`;
    labels.add(label);
    return { id: oid, label, summary: `${i ? '' : 'What we have today. '}Frame from Figma, ${Math.round(b.width)} × ${Math.round(b.height)}${f.about ? `, ${f.about}` : ''}.`, ...(i ? { tokens: { shot: pic } } : {}),
      figma: { key: f.key, node: f.node.id, box: [x, 0, r2(b.width), r2(b.height)] } };
  });
  const t = line(title) || line(file) || options[0].label;
  const spec = {
    format: 'betterartifacts.review/1.0', review: ascii(t) || 'figma-frames', round: 1, title: t, question: line(question) || 'Which one should we build, and what should change?',
    search: `${options.length} frames from Figma side by side: ${options.map((o) => o.label).join(', ')}.`, view: options.length === 2 ? 'side' : 'grid', columns: 1, stage: { width: W, height: H },
    tokens: { shot: 'image =frames/today.png :Frame ?The frame, as Figma exported it' }, controls: { move: false },
    css: '.rk-panels{padding:0!important;gap:0!important;background:none!important}.rk-p-html,.rk-p-html .rk-p-body{padding:0!important;border-radius:0!important;background:none!important}.fig{position:absolute;top:0}.fig img{display:block;width:100%;height:100%}.fig i{position:absolute}',
    panels: [{ html: parts.join(''), part: 'frames' }], where, options,
  };
  const people = frameComments({ frames, stage: [W, H], spec, answers });
  if (people.length) spec.others = people.map((d) => `feedback/${ascii(d.reviewer) || 'person'}.feedback.json`).map((f, i, all) => (all.indexOf(f) === i ? f : f.replace(/\.feedback/, `-${i + 1}.feedback`)));
  return { spec, others: people.map((doc, i) => ({ name: spec.others[i], doc })) };
}
// Each person's open comments on these frames as their feedback file, so the page shows them read-only beside the reviewer's
// own notes. "(Figma)" keeps a reviewer who has the same name there apart: a page takes a file with your name for yours.
function frameComments({ frames, stage: [W, H], spec, answers }) {
  const docs = new Map(), of = (name) => {
    const r = `${name.replace(/[:#]/g, ' ')} (Figma)`;
    if (!docs.has(r)) docs.set(r, { format: 'betterartifacts.feedback/1.3', kit: 'betterartifacts/figma', review: spec.review, round: 1, title: spec.title, status: 'sent', updatedAt: '', stage: [W, H], reviewer: r, pick: null, options: {}, team: [] });
    return docs.get(r);
  };
  const N = nodesOf(...answers), later = (d, at) => { if (String(at || '') > d.updatedAt) d.updatedAt = String(at); }, seen = new Set();
  for (const f of frames) for (const { c, replies } of threads(f.comments || []).filter((t) => !t.c.resolved_at)) {
    const p = placeOf(c.client_meta), home = p.node && (box(N.get(p.node)) || null);
    if (!home || seen.has(`${f.key} ${c.id}`)) continue;
    const x = home.x + p.dx, y = home.y + p.dy;
    const i = frames.findIndex((g) => g.key === f.key && (g.node.id === p.node || related(N, p.node, g.node.id)) && inside(box(g.node), x, y));
    if (i < 0) continue;
    seen.add(`${f.key} ${c.id}`);
    const o = spec.options[i], b = box(frames[i].node), at = [(o.figma.box[0] + x - b.x) / W, (y - b.y) / H], d = of(who(c)), marks = (d.options[o.id] ||= { label: o.label, marks: [] }).marks, n = marks.length + 1;
    const layer = layerAt(frames[i].node, x, y), part = layer && Object.keys(spec.where).find((k) => spec.where[k].startsWith(`${nodeUrl(f.key, layer.id, f.kind)} `));
    marks.push({ n, id: `fig-${c.id}`, kind: 'pin', on: part ? [part] : [], region: region(...at), at: at.map(r3), label: String(c.message ?? '').trim().replace(/\s*\n\s*/g, ' ') }); // a mark's words stand on one line on the picture
    later(d, c.created_at);
    const on = `${d.reviewer}:${o.id}#${n}`;
    for (const r of replies) {
      const e = of(who(r)), mine = e.team.find((y) => y.on === on) || (e.team.push({ on, id: `fig-${c.id}`, replies: [] }), e.team[e.team.length - 1]);
      mine.replies.push({ text: String(r.message ?? '').trim(), at: String(r.created_at || '') });
      later(e, r.created_at);
    }
  }
  return [...docs.values()].map(({ team, ...d }) => ({ ...d, ...(team.length ? { team } : {}), sentAt: d.updatedAt }));
}
function related(N, a, b) {
  const up = (x, y) => { for (let n = N.up(x), i = 0; n && i < 200; n = N.up(n.id), i++) if (n.id === y) return true; return false; };
  return up(a, b) || up(b, a);
}

/* ---------- notes back to Figma ---------- */
// The frame of an option: from where its marks say they are, else from the review.json it was made with.
function frameOf(doc, id, spec) {
  for (const s of Object.values(doc.options?.[id]?.where || {})) { const m = PLACE.exec(s); if (m) return { key: m[1], node: m[2], w: +m[3], h: +m[4] }; }
  const o = spec?.options?.find((x) => x.id === (spec.options.some((y) => y.id === id) ? id : doc.options?.[id]?.from))?.figma;
  return o?.node ? { key: o.key, node: o.node, w: o.box[2], h: o.box[3], x: o.box[0], y: o.box[1] } : null;
}
const MEANS = { dislike: 'Problem', change: 'Change', like: 'Keep', idea: 'Idea' }; // as the page names them
/**
 * What to post: { ref, message, node, key, x, y, reply }, one per note that asks for something, plus replies written on the
 * page under comments that came from Figma. `ref` ends each message, so a second run finds what is already there.
 */
export function notesToPost(docs, { spec = null, all = false } = {}) {
  const out = [], lost = [];
  for (const doc of docs) {
    const [W, H] = doc.stage || (spec?.stage ? [spec.stage.width, spec.stage.height] : [0, 0]);
    const tag = (r, by) => `(${doc.review} r${doc.round} ${by ? `${line(by).replace(/[()]/g, '')}:` : ''}${r})`;
    // a note on an option comes line by line for the trackers; here it is one comment, not a pile of pins on one spot
    const list = [];
    for (const x of feedbackIssues(doc, { all })) {
      const p = list.at(-1);
      if (p && /:note\d+$/.test(x.ref) && /:note\d*$/.test(p.ref) && p.option === x.option && p.by === x.by) p.said += `\n${x.said}`; else list.push({ ...x });
    }
    for (const x of list) {
      if (x.ref === 'overall') continue;
      const m = (doc.options[x.option]?.marks || []).find((k) => x.ref === `${x.option}#${k.n}`), f = frameOf(doc, x.option, spec);
      if (typeof m?.id === 'string' && m.id.startsWith('fig-')) continue; // it came from Figma
      const by = line(x.by), kind = MEANS[x.meaning], note = /:note\d*$/.test(x.ref) ? line(/\n"([\s\S]*)"$/.exec(x.body)?.[1]) : '';
      const say = [x.said || note || (kind ? `${kind} here` : x.title), m?.also?.options?.length ? `Also on: ${m.also.options.map((o) => doc.options[o]?.label || spec?.options?.find((y) => y.id === o)?.label || o).join(', ')}.` : '',
        ...(m?.thread || []).map((r) => `${r.by}: ${r.text}`)].filter(Boolean).join('\n');
      const ref = tag(x.ref, by), message = `${say}\n\n${[x.said && kind, by].filter(Boolean).join(', ')}${by || (x.said && kind) ? ' ' : ''}${ref}`;
      if (!f) { lost.push({ ref: x.ref, message, option: x.option }); continue; }
      const ox = f.x ?? Math.round((W - f.w) / 2), oy = f.y ?? 0, at = m?.at && W ? [m.at[0] * W - ox, m.at[1] * H - oy] : [0, 0];
      out.push({ ref, message, key: f.key, node: f.node, frame: doc.options[x.option]?.label || x.option, x: Math.round(Math.min(f.w, Math.max(0, at[0]))), y: Math.round(Math.min(f.h, Math.max(0, at[1]))) });
    }
    for (const e of doc.team || []) if (/^fig-\d+$/.test(e.id || '')) (e.replies || []).forEach((r, i) => {
      const by = e.by || doc.reviewer || '', ref = tag(`re ${e.id.slice(4)}${i ? ` ${i + 1}` : ''}`, by);
      if (line(r.text)) out.push({ ref, message: `${String(r.text).trim()}\n\n${by ? `${line(by)} ` : ''}${ref}`, reply: e.id.slice(4), key: '', frame: `reply to ${e.on}` });
    });
  }
  return { posts: out, lost };
}
/** The posts not there yet. comments: what GET /v1/files/:key/comments returns now. */
export const notPosted = (posts, comments) => posts.filter((p) => !(comments || []).some((c) => String(c.message || '').includes(p.ref)));
/** The body of POST /v1/files/:key/comments. */
export const postBody = (p) => (p.reply ? { message: p.message, comment_id: p.reply } : { message: p.message, client_meta: { node_id: p.node, node_offset: { x: p.x, y: p.y } } });

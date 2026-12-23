#!/usr/bin/env node
// Many pictures in one review (review.json "set"): a folder to choose from, or two folders to compare.
//
//   node tools/set.mjs choose <folder | pictures...> --out reviews/shoot [--limit 15] [--title "Lea and Tom"] [--question "..."]
//   node tools/set.mjs compare <before folder> <after folder> --out reviews/ui [--title "..."] [--all]
//
// `choose` is a proofing gallery: keep, maybe or no on each picture, up to a limit, and the file names come back.
// `compare` pairs the pictures of two folders by name, leaves out the ones that are the same, and asks to accept or
// reject each change. Both copy the pictures into the review's folder, write its review.json, and build index.html beside
// it: one page, no server. In a review.json of your own, "set" takes the same things: { "folder": "shots", "limit": 15 }, { "before":
// "old", "after": "new" }, or "items" one by one.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, statSync, readdirSync, openSync, readSync, closeSync } from 'node:fs';
import { dirname, join, resolve, relative, basename, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const SHOWN = /\.(png|jpe?g|webp|gif|svg|avif)$/i;
const NOT_SHOWN = /\.(tiff?|heic|heif|psd|psb|ai|eps|cr2|cr3|nef|arw|dng|raf|orf|rw2|bmp|tga|exr|hdr|pdf)$/i;
const slash = (p) => p.split('\\').join('/');
const byName = (a, b) => a.localeCompare(b, 'en', { numeric: true });

// The pixel size of a picture, read from its first bytes; null when it can't be told (an .svg with no size).
export function imageSize(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.length > 10 && b.toString('latin1', 0, 3) === 'GIF') return [b.readUInt16LE(6), b.readUInt16LE(8)];
  if (b.length > 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const k = b.toString('latin1', 12, 16);
    if (k === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (k === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (k === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >>> 14) & 0x3fff)]; }
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let turned = false;
    for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m === 0xff) { i++; continue; }
      if (m === 0xe1 && b.toString('latin1', i + 4, i + 8) === 'Exif') turned = exifTurned(b.subarray(i + 10, i + 2 + len));
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { const h = b.readUInt16BE(i + 5), w = b.readUInt16BE(i + 7); return turned ? [h, w] : [w, h]; }
      i += 2 + len;
    }
    return null;
  }
  const s = b.toString('utf8', 0, Math.min(b.length, 4096)), svg = /<svg\b[^>]*>/i.exec(s);
  if (svg) {
    const at = (k) => +(new RegExp(`\\s${k}=["']([\\d.]+)(?:px)?["']`, 'i').exec(svg[0]) || [])[1], vb = /viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(svg[0]);
    if (at('width') && at('height')) return [Math.round(at('width')), Math.round(at('height'))];
    if (vb) return [Math.round(+vb[1]), Math.round(+vb[2])];
  }
  return null;
}
// A camera held upright writes the picture lying down and says so (Exif orientation 5 to 8); browsers turn it back.
function exifTurned(t) {
  if (t.length < 14) return false;
  const le = t.toString('latin1', 0, 2) === 'II', u2 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)), at = le ? t.readUInt32LE(4) : t.readUInt32BE(4);
  if (at + 2 > t.length) return false;
  for (let i = 0, n = u2(at); i < n && at + 14 + i * 12 <= t.length; i++) if (u2(at + 2 + i * 12) === 0x112) return u2(at + 10 + i * 12) >= 5;
  return false;
}
function sizeOf(file) {
  const fd = openSync(file, 'r'), b = Buffer.alloc(Math.min(statSync(file).size, 262144)); // enough for a photo's Exif and its preview
  try { readSync(fd, b, 0, b.length, 0); return imageSize(b); } catch { return null; } finally { closeSync(fd); }
}

// Every picture under a folder, as paths from it, in the order a person counts (2 before 10).
export function listPictures(dir) {
  const out = [], skipped = [];
  const walk = (d) => {
    for (const e of readdirSync(join(dir, d), { withFileTypes: true }).sort((a, b) => byName(a.name, b.name))) {
      const p = d ? `${d}/${e.name}` : e.name;
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      if (e.isDirectory()) walk(p);
      else if (SHOWN.test(e.name)) out.push(p);
      else if (NOT_SHOWN.test(e.name)) skipped.push(p);
    }
  };
  walk('');
  return { files: out, skipped };
}
const group = (p) => (p.includes('/') ? { group: dirname(p).split('/').map((x) => x.replace(/[-_]+/g, ' ')).join(' / ') } : {});
const sayName = (p) => basename(p, extname(p));

// Two folders paired by name: what changed, what is only in one, and how many are the same.
export function pairFolders(before, after, { all = false } = {}) {
  const a = listPictures(before), b = listPictures(after), names = [...new Set([...a.files, ...b.files])].sort(byName), items = [];
  let same = 0;
  for (const p of names) {
    const inA = a.files.includes(p), inB = b.files.includes(p);
    if (inA && inB && !all && readFileSync(join(before, p)).equals(readFileSync(join(after, p)))) { same++; continue; }
    items.push({ file: p, label: sayName(p), ...group(p), ...(inA ? { before: p } : {}), ...(inB ? { after: p } : {}), ...(inA && inB ? {} : { note: inA ? 'Gone: only in the folder before' : 'New: only in the folder after' }) });
  }
  return { items, same, skipped: [...a.skipped, ...b.skipped] };
}

const inside = (v) => typeof v === 'string' && !/^(?:[a-z]+:|\/|\\)/i.test(v) && !v.split(/[\\/]/).includes('..');
/** Fills in a review.json's "set": the folders it names become items, and every picture gets its size. */
export function withSet(spec, src) {
  if (!spec?.set || typeof spec.set !== 'object') return spec;
  const base = dirname(resolve(src)), set = Array.isArray(spec.set) ? { items: spec.set } : { ...spec.set }, skipped = [];
  const folder = (k) => { if (!inside(set[k])) throw new Error(`set.${k}: ${set[k]}: give a folder beside the review.json`); const d = join(base, set[k]); if (!existsSync(d) || !statSync(d).isDirectory()) throw new Error(`set.${k}: no folder ${set[k]}`); return d; };
  const under = (dir, p) => slash(join(dir, p));
  if (set.folder) {
    const l = listPictures(folder('folder'));
    set.items = [...(set.items || []), ...l.files.map((p) => ({ image: under(set.folder, p), file: p, label: sayName(p), ...group(p) }))];
    skipped.push(...l.skipped);
    delete set.folder;
  }
  if (typeof set.before === 'string' && typeof set.after === 'string') {
    const l = pairFolders(folder('before'), folder('after'), { all: set.all });
    set.items = [...(set.items || []), ...l.items.map((x) => ({ ...x, ...(x.before ? { before: under(set.before, x.before) } : {}), ...(x.after ? { after: under(set.after, x.after) } : {}) }))];
    if (l.same) set.same = l.same;
    skipped.push(...l.skipped);
    delete set.before; delete set.after; delete set.all;
  }
  if (!Array.isArray(set.items) || !set.items.length) throw new Error(set.same ? `set: all ${set.same} pictures are the same before and after, so there is nothing to review` : 'set: no pictures to show');
  if (skipped.length) console.log(`note: ${skipped.length} file${skipped.length > 1 ? 's' : ''} a browser can't show left out (${[...new Set(skipped.map((f) => extname(f).toLowerCase()))].join(', ')}): export them as .jpg, .png or .webp`);
  const size = (v) => (inside(v) && existsSync(join(base, v)) ? sizeOf(join(base, v)) : null);
  set.items = set.items.map((x) => {
    const it = typeof x === 'string' ? { image: x } : { ...x }, all = { ...(it.images || {}), ...(it.before ? { today: it.before } : {}), ...(it.after ? { a: it.after } : {}) };
    for (const v of [it.image, ...Object.values(all)]) if (inside(v) && !existsSync(join(base, v))) throw new Error(`set: no file ${v}`);
    if (!it.size && it.image) { const z = size(it.image); if (z) it.size = z; }
    const sizes = { ...Object.fromEntries(Object.entries(all).map(([k, v]) => [k, size(v)]).filter(([, z]) => z)), ...(it.sizes || {}) };
    if (Object.keys(sizes).length) it.sizes = sizes;
    return it;
  });
  return { ...spec, set };
}
/** The picture files a set names, as they are in the review.json. */
export function setFiles(spec) {
  const items = Array.isArray(spec?.set) ? spec.set : spec?.set?.items || [];
  return [...new Set(items.flatMap((x) => (typeof x === 'string' ? [x] : [x.image, x.before, x.after, ...Object.values(x.images || {})])).filter(inside))];
}

function usage() {
  console.error('usage: node tools/set.mjs choose <folder | pictures...> --out <folder> [--limit 15] [--title t] [--question q]\n       node tools/set.mjs compare <before folder> <after folder> --out <folder> [--title t] [--question q] [--all]');
  process.exit(2);
}
function main(argv) {
  const args = argv.slice(1), take = (f) => { const i = args.indexOf(f); return i >= 0 ? args.splice(i, 2)[1] : null; }, flag = (f) => { const i = args.indexOf(f); if (i >= 0) args.splice(i, 1); return i >= 0; };
  const out = take('--out'), limit = +take('--limit') || 0, title = take('--title'), question = take('--question'), all = flag('--all');
  if (!out || !['choose', 'compare'].includes(argv[0]) || !args.length || (argv[0] === 'compare' && args.length !== 2)) usage();
  const missing = args.find((a) => !existsSync(a));
  if (missing) { console.error(`error: no file or folder ${missing}`); process.exit(1); }
  const id = basename(resolve(out)).toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'pictures', put = (from, to) => { mkdirSync(dirname(join(out, to)), { recursive: true }); copyFileSync(from, join(out, to)); };
  const say = (n) => `${n} picture${n === 1 ? '' : 's'}`;
  let spec;
  if (argv[0] === 'choose') {
    const list = args.flatMap((a) => (statSync(a).isDirectory() ? listPictures(a).files.map((p) => [join(a, p), args.length > 1 ? `${basename(resolve(a))}/${p}` : p]) : [[a, basename(a)]]));
    if (!list.length) { console.error('error: no pictures there that a browser can show (.jpg, .png, .webp, .gif, .svg, .avif)'); process.exit(1); }
    const used = new Set(), items = list.map(([from, name]) => { let p = name; for (let n = 2; used.has(p); n++) p = name.replace(/(\.\w+)$/, `-${n}$1`); used.add(p); put(from, `pictures/${p}`); return { image: `pictures/${p}`, file: p, label: sayName(p), ...group(p) }; });
    spec = { format: 'betterartifacts.review/1.3', review: id, round: 1, title: title || 'Choose the pictures', question: question || (limit ? `Which ${limit} do you want to keep?` : 'Which ones do you want to keep?'),
      search: `${say(items.length)} to choose from: keep, maybe or no on each${limit ? `, up to ${limit}` : ''}.`, set: { ask: 'choose', ...(limit ? { limit } : {}), items } };
  } else {
    if (!args.every((a) => statSync(a).isDirectory())) usage();
    const l = pairFolders(args[0], args[1], { all });
    if (!l.items.length) { console.log(`Nothing changed: all ${say(l.same)} are the same in both folders. No page made.`); process.exit(0); }
    // "replaces": where the accepted picture goes when it is taken over, from where the command was run
    const items = l.items.map(({ before, after, ...x }) => ({ ...x, ...(before ? { before: `before/${before}` } : {}), ...(after ? { after: `after/${after}` } : {}), replaces: slash(relative(process.cwd(), join(resolve(args[0]), x.file))) }));
    for (const x of l.items) { if (x.before) put(join(args[0], x.before), `before/${x.before}`); if (x.after) put(join(args[1], x.after), `after/${x.after}`); }
    spec = { format: 'betterartifacts.review/1.3', review: id, round: 1, title: title || 'What changed', question: question || 'Which of these changes are right?',
      search: `${say(items.length)} that changed, before and after, to accept or reject one by one.`, set: { ask: 'changes', ...(l.same ? { same: l.same } : {}), items } };
  }
  mkdirSync(out, { recursive: true });
  const file = join(out, 'review.json');
  writeFileSync(file, JSON.stringify(spec, null, 1));
  const r = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'review.mjs'), file, out], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));

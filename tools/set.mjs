#!/usr/bin/env node
// Many pictures in one review (review.json "set"): a folder to choose from, or two folders to compare.
//
//   node tools/set.mjs choose <folder | pictures...> --out reviews/shoot [--limit 15] [--title "Lea and Tom"] [--question "..."]
//   node tools/set.mjs compare <before folder> <after folder> --out reviews/ui [--title "..."] [--all]
//   node tools/set.mjs compare test-results --out reviews/ui          a Playwright run: every screenshot that failed
//   node tools/set.mjs compare <before> <after> --out reviews/ui --next feedback.json     round 2: what is still open
//   node tools/set.mjs document <v1> [<another version>...] --out reviews/brochure   each a .pdf or a folder of page pictures
//   node tools/set.mjs accept reviews/ui/review.json feedback.json [--dry]   accepted pictures become the new ones
//
// `choose` is a proofing gallery: keep, maybe or no on each picture, up to a limit, and the file names come back.
// `compare` pairs the pictures of two folders by name, leaves out the ones that are the same, and asks to accept or
// reject each change. `document`: read one page by page, or one version beside another. All copy the pictures into the review's folder, write its review.json, and build index.html beside
// it: one page, no server. In a review.json of your own, "set" takes the same things: { "folder": "shots", "limit": 15 }, { "before":
// "old", "after": "new" }, or "items" one by one.
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, copyFileSync, existsSync, statSync, unlinkSync, readdirSync, openSync, readSync, closeSync } from 'node:fs';
import { dirname, join, resolve, relative, basename, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { ran } from './say.mjs';
import { diffFiles } from './diff.mjs';
import { idFrom, readText } from './text.mjs';
import { MESH, plain, RAW, READ } from './plain.mjs';

const SHOWN = /\.(png|jpe?g|webp|gif|svg|avif)$/i;
const NOT_SHOWN = new RegExp(`\\.(${[...new Set([...READ.filter((e) => !MESH.includes(e)), 'heic', 'heif', 'psb', 'ai', 'eps', 'bmp', 'pdf', 'xcf'])].join('|')})$`, 'i');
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
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const group = (p) => (p.includes('/') ? { group: dirname(p).split('/').map((x) => upper(x.replace(/[-_]+/g, ' ').trim())).join(' / ') } : {});
const sayName = (p) => basename(p, extname(p));

// Two folders paired by name: what changed, what is only in one, and how many are the same.
export function pairFolders(before, after, { all = false } = {}) {
  const a = listPictures(before), b = listPictures(after), names = [...new Set([...a.files, ...b.files])].sort(byName), items = [];
  const alike = [];
  for (const p of names) {
    const inA = a.files.includes(p), inB = b.files.includes(p);
    if (inA && inB && !all && readFileSync(join(before, p)).equals(readFileSync(join(after, p)))) { alike.push(p); continue; }
    items.push({ file: p, label: sayName(p), ...group(p), ...(inA ? { before: p } : {}), ...(inB ? { after: p } : {}), ...(inA && inB ? {} : { note: inA ? 'Gone: only in the folder before' : 'New: only in the folder after' }) });
  }
  return { items, same: alike.length, alike, skipped: [...a.skipped, ...b.skipped] };
}

// A Playwright run's results folder: <test>/<name>-expected.png and -actual.png for each screenshot that differs, once
// more in a -retry1 folder for each retry. The reference is somewhere in the project (snapshotPathTemplate says where,
// and is code), so it is found by what is in it: the same bytes as -expected.png, with the name and the project's name to tell twins apart.
export function pairResults(dir, project = process.cwd(), skip = []) {
  const { files } = listPictures(dir), last = new Map();
  for (const p of files) {
    const m = /^(.*)-(expected|actual)\.(png|jpe?g)$/i.exec(p);
    if (!m) continue;
    const key = m[1].replace(/-retry\d+(?=\/)/, ''), n = +(/-retry(\d+)\//.exec(p) || [])[1] || 0, was = last.get(key);
    if (was && was.n > n) continue;
    if (!was || was.n < n) last.set(key, { n, ext: m[3] });
    last.get(key)[m[2].toLowerCase()] = p;
  }
  let refs = null;
  const reference = (file, name, test) => {
    refs ??= picturesUnder(project, [dir, ...skip]);
    const b = readFileSync(file), same = refs.filter((f) => statSync(f).size === b.length && readFileSync(f).equals(b)).map((f) => ({ f, n: sayName(f) })).filter((x) => x.n === name || x.n.startsWith(name + '-'));
    const fits = same.length > 1 ? same.filter((x) => x.n.slice(name.length + 1).split('-').some((w) => w && test.toLowerCase().split('-').includes(w.toLowerCase()))) : same;
    return fits.length === 1 ? fits[0].f : null;
  };
  const items = [];
  for (const [key, x] of [...last].sort((a, b) => byName(a[0], b[0]))) {
    if (!x.actual) continue;
    const name = basename(key), test = dirname(key), ref = x.expected && reference(join(dir, x.expected), name, test);
    items.push({ file: `${key}.${x.ext}`, label: name, ...group(key), ...(x.expected ? { before: x.expected } : {}), after: x.actual, ...(ref ? { ref } : {}), ...(x.expected ? {} : { note: 'New: no reference yet' }) });
  }
  return { items, same: 0, skipped: [] };
}
function picturesUnder(dir, skip) {
  const out = [], not = skip.map((d) => resolve(d));
  const walk = (d) => {
    let list = [];
    try { list = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const p = join(d, e.name);
      if (e.isDirectory()) { if (!e.name.startsWith('.') && e.name !== 'node_modules' && !not.includes(resolve(p))) walk(p); }
      else if (SHOWN.test(e.name)) out.push(p);
    }
  };
  walk(dir);
  return out;
}

/** What accepting does to the files: [{ file, do: 'write' | 'remove' | 'stop', from, to, why }], and what is left as it is. */
export function acceptPlan(spec, fb, src, { cwd = process.cwd(), outside = false } = {}) {
  const base = dirname(resolve(src)), items = withSet(spec, src).set.items.map((x) => (typeof x === 'string' ? { image: x } : x)), said = new Map((fb.set?.items || []).map((x) => [x.file, x]));
  const plan = [], left = [];
  for (const it of items) {
    const name = it.file || String(it.image || it.after || it.before || '').split('/').pop(), v = said.get(name), after = it.after || it.images?.a, before = it.before || it.images?.today;
    if (v?.verdict !== 'accept') { left.push({ file: name, verdict: v?.verdict || '', note: v?.note || '' }); continue; }
    const to = it.replaces && resolve(base, it.replaces), step = { file: name, from: after && join(base, after), to };
    const stop = (why) => plan.push({ ...step, do: 'stop', why });
    if (!to) { stop('nothing says which file it replaces ("replaces" in the review.json)'); continue; }
    if (!outside && relative(resolve(cwd), to).split(/[\\/]/)[0] === '..') { stop(`${it.replaces} is outside this folder: add --outside if that is right`); continue; }
    const now = existsSync(to) ? readFileSync(to) : null, was = before && existsSync(join(base, before)) ? readFileSync(join(base, before)) : null;
    if (after && now?.equals(readFileSync(step.from))) { plan.push({ ...step, do: 'same' }); continue; }
    if (now && !(was && now.equals(was))) { stop('the file changed after the review was made: compare again'); continue; } // never over someone's newer work
    if (after) plan.push({ ...step, do: 'write' });
    else plan.push({ ...step, do: now ? 'remove' : 'same' });
  }
  return { plan, left };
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
    set.items = [...(set.items || []), ...l.items.map((x) => ({ ...x, replaces: under(set.before, x.file), ...(x.before ? { before: under(set.before, x.before) } : {}), ...(x.after ? { after: under(set.after, x.after) } : {}) }))];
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
/** What changed on each pair of .png files, for a page that keeps pictures beside it: opened from disk it can't read them itself. */
export function withChanged(spec, base, beside) {
  const items = spec?.set?.items, two = (x) => [x?.before || x?.images?.today, x?.after || x?.images?.a];
  if (!Array.isArray(items) || !items.some((x) => two(x).some((f) => beside.includes(f)))) return spec;
  const stop = Date.now() + 120000; let n = 0;
  const list = items.map((x) => { // all of them, not only the ones beside it: "the same change on 7 more" compares them with each other
    const [a, b] = two(x);
    if (x.changed || !inside(a) || !inside(b) || !/\.png$/i.test(a) || !/\.png$/i.test(b) || Date.now() > stop) return x;
    const changed = diffFiles(join(base, a), join(base, b));
    return changed ? (n++, { ...x, changed }) : x;
  });
  if (n) console.log(`looked for what changed on ${plural(n, 'picture')}`);
  return { ...spec, set: { ...spec.set, items: list } };
}
/** The picture files a set names, as they are in the review.json. */
export function setFiles(spec) {
  const items = Array.isArray(spec?.set) ? spec.set : spec?.set?.items || [];
  return [...new Set(items.flatMap((x) => (typeof x === 'string' ? [x] : [x.image, x.before, x.after, ...Object.values(x.images || {})])).filter(inside))];
}

// Round 2 of a comparison: the review moves on (review.r1.json, feedback.r1.json and a reply to fill in, as `next` leaves them),
// and what was accepted and still looks the same is not asked about again.
function nextCompare(out, fbFile, l, args) {
  const src = join(out, 'review.json'), stop = (m) => { console.error('error: ' + m); process.exit(1); };
  if (!existsSync(src)) stop(`${src} is not there: --next goes on from the review in --out`);
  const was = new Map(withSet(JSON.parse(readText(src)), src).set.items.map((x) => [x.file, x])), fb = JSON.parse(readText(fbFile)), said = new Map(((fb.data || fb).set?.items || []).map((x) => [x.file, x.verdict]));
  const kept = l.items.filter((x) => {
    const w = was.get(x.file), old = w?.after && join(out, w.after), now = x.after && join(args[1] || args[0], x.after);
    return said.get(x.file) === 'accept' && w && !old === !now && (!old || (existsSync(old) && readFileSync(old).equals(readFileSync(now))));
  });
  l.items = l.items.filter((x) => !kept.includes(x));
  if (!l.items.length) { console.log(`Nothing left to review: ${plural(kept.length, 'change')} accepted last round, and nothing else differs. No page made.`); process.exit(0); }
  const r = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'review.mjs'), 'next', src, fbFile], { stdio: 'inherit' });
  if (r.status) process.exit(r.status);
  const next = JSON.parse(readText(src)), again = l.items.filter((x) => said.get(x.file) === 'reject').length;
  return { ...next, changes: [...(kept.length ? [`${plural(kept.length, 'change')} you accepted ${kept.length === 1 ? 'is' : 'are'} not here again.`] : []), ...(again ? [`${plural(again, 'picture')} you rejected ${again === 1 ? 'is' : 'are'} back to look at.`] : [])] };
}

// The pages of a .pdf as pictures, made by a tool that is already on this computer. Nothing is installed for it.
const PDF_TOOLS = [
  ['pdftoppm', ['-v'], (pdf, dir, dpi) => ['-r', dpi, '-png', pdf, join(dir, 'page')]],
  ['mutool', ['-v'], (pdf, dir, dpi) => ['draw', '-r', dpi, '-o', join(dir, 'page-%d.png'), pdf]],
  ['magick', ['-version'], (pdf, dir, dpi) => ['-density', dpi, pdf, '-background', 'white', '-alpha', 'remove', '-scene', '1', join(dir, 'page-%d.png')]],
  [process.platform === 'win32' ? 'gswin64c' : 'gs', ['--version'], (pdf, dir, dpi) => ['-dSAFER', '-dBATCH', '-dNOPAUSE', '-q', '-sDEVICE=png16m', '-dTextAlphaBits=4', '-dGraphicsAlphaBits=4', `-r${dpi}`, `-sOutputFile=${join(dir, 'page-%d.png')}`, pdf]],
];
/** Makes them in a new folder under the system's temporary one; returns their paths in order. */
export function pdfPages(pdf, dpi = 150) {
  const said = [];
  for (const [cmd, ask, args] of PDF_TOOLS) {
    if (spawnSync(cmd, ask, { stdio: 'ignore' }).error) continue;
    const dir = mkdtempSync(join(tmpdir(), 'ba-pdf-')), r = spawnSync(cmd, args(resolve(pdf), dir, String(dpi)), { encoding: 'utf8' }), made = readdirSync(dir).filter((f) => /^page-\d+\.png$/.test(f)).sort(byName);
    if (!r.status && made.length) return made.map((f) => join(dir, f));
    said.push(`${cmd}: ${String(r.stderr || r.stdout || 'made no pages').trim().split('\n')[0]}`); // ImageMagick needs Ghostscript for a .pdf: the next one may do it
  }
  if (said.length) throw new Error(`${basename(pdf)} could not be turned into pictures. ${said.join('; ')}`);
  throw new Error(`no tool here turns a .pdf into pictures. Install one of these, or export the pages as .png and name their folder:
  Poppler      Mac: brew install poppler    Linux: apt install poppler-utils    Windows: winget install oschwartz10612.Poppler
  MuPDF        mutool, from mupdf.com
  ImageMagick with Ghostscript`);
}
/** A document, or several versions of it: the pages side by side by number. put(from, to) copies a file into the review's folder. */
function pagesOf(args, put, dpi) {
  const names = args.map((a) => basename(resolve(a)).replace(/\.pdf$/i, '')), used = new Set();
  const vers = args.map((a, i) => {
    let label = names[i] || `Version ${i + 1}`;
    for (let n = 2; used.has(label); n++) label = `${names[i]} (${n})`; // old/brochure.pdf and new/brochure.pdf
    used.add(label);
    let files;
    if (statSync(a).isDirectory()) files = listPictures(a).files.map((f) => join(a, f));
    else if (/\.pdf$/i.test(a)) files = pdfPages(a, dpi);
    else throw new Error(`${a}: name a .pdf, or a folder with a picture of each page`);
    if (!files.length) throw new Error(`${a}: no pictures of pages there that a browser can show (.png, .jpg, .webp, .svg)`);
    return { label, pages: files.map((f, n) => { const to = `v${i + 1}/page-${n + 1}${extname(f).toLowerCase()}`; put(f, to); return to; }) };
  });
  const id = (i) => (i ? String.fromCharCode(96 + i) : 'today'), n = Math.max(...vers.map((v) => v.pages.length));
  const items = Array.from({ length: n }, (_, p) => ({ id: `p${p + 1}`, file: `page ${p + 1}`, label: `Page ${p + 1}`, ...(vers.length > 1 ? { images: Object.fromEntries(vers.flatMap((v, i) => (v.pages[p] ? [[id(i), v.pages[p]]] : []))) } : { image: vers[0].pages[p] }) }));
  return { vers, items, options: vers.map((v, i) => ({ id: id(i), label: v.label, summary: plural(v.pages.length, 'page') })) };
}

const USAGE = `usage: node tools/set.mjs choose <folder | pictures...> --out <folder> [options]            keep, maybe or no on each picture
                                                                                            (.psd .kra .aseprite .tif .exr and camera files too)
       node tools/set.mjs compare <before folder> <after folder> --out <folder> [options]   accept or reject each one that changed
       node tools/set.mjs compare <test-results of Playwright> --out <folder>
       node tools/set.mjs document <document.pdf | folder of page pictures> [<another version>...] --out <folder>
                                                                                            page by page, versions side by side
       node tools/set.mjs accept <review.json> <feedback.json> [--dry] [--outside]          accepted pictures replace the ones before
       node tools/set.mjs accept <review.json> <feedback.json> --to <folder>                copies the pictures they kept
  --limit 6                  choose: how many they should keep
  --title "…" --question "…"   what it is called, and what they answer
  --from <name>              who the answer goes back to, when that is a person and not you: the page then says so
  --note "<file>=<text>"     a line shown with one picture: what to look at there (repeat)
  --all                      compare: also the ones that are the same
  --dpi 150                  document: how sharp the pages of a .pdf are drawn
  --next <feedback.json>     compare: round 2, with only what is still open
  It copies the pictures, writes <folder>/review.json and <folder>/index.html, and names what it left out.`;
function usage(m = '') {
  console[m === '--help' ? 'log' : 'error'](`${m && m !== '--help' ? `error: ${m}\n` : ''}${USAGE}`);
  process.exit(m === '--help' ? 0 : 2);
}
const some = (list, n = 12) => `${list.slice(0, n).join(', ')}${list.length > n ? ` and ${list.length - n} more` : ''}`;
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
function accept(args) {
  const flag = (f) => { const i = args.indexOf(f); if (i >= 0) args.splice(i, 1); return i >= 0; }, ti = args.indexOf('--to'), into = ti >= 0 ? args.splice(ti, 2)[1] : null, dry = flag('--dry'), outside = flag('--outside');
  if (args.length !== 2) usage();
  let spec, fb;
  try { [spec, fb] = args.map((f) => JSON.parse(readText(f))); } catch (e) { console.error('error: ' + e.message); process.exit(1); }
  if (fb && !fb.review && fb.data) fb = fb.data;
  if (!spec.set || !fb.set) { console.error('error: accept is for a review of many pictures ("set") and the feedback on it'); process.exit(1); }
  if (spec.shots) { console.error('error: this review was made with "shots", which says where the files are from the project\'s folder: use shots apply <feedback.json> --review <its folder>'); process.exit(1); }
  if (fb.review !== spec.review || (fb.round || 1) !== (spec.round || 1)) { console.error(`error: this feedback is on ${fb.review} round ${fb.round}, and the review.json is ${spec.review} round ${spec.round || 1}`); process.exit(1); }
  if (fb.status === 'draft') { console.error('error: this feedback is a draft: the reviewer has not pressed Send'); process.exit(1); }
  if (fb.set.ask === 'pages') { console.error('error: this review is of the pages of a document: there are no files to put in place'); process.exit(1); }
  if (fb.set.ask === 'choose') {
    if (!into) { console.error('error: this review was to choose pictures. Say where to copy the ones kept: --to <folder>'); process.exit(1); }
    const kept = new Set(fb.set.items.filter((x) => x.verdict === 'keep').map((x) => x.file)), base = dirname(resolve(args[0]));
    const list = withSet(spec, args[0]).set.items.map((x) => (typeof x === 'string' ? { image: x } : x)).map((x) => ({ image: x.image, file: x.file || String(x.image).split('/').pop() })).filter((x) => kept.has(x.file) && x.image && !/^data:/.test(x.image));
    for (const x of list) { const to = join(into, extname(x.file).toLowerCase() === extname(x.image).toLowerCase() ? x.file : x.image.split('/').pop()); if (!resolve(to).startsWith(resolve(into))) continue; if (!dry) { mkdirSync(dirname(to), { recursive: true }); copyFileSync(join(base, x.image), to); } }
    console.log(`${dry ? 'would copy' : 'copied'} the ${plural(list.length, 'picture')} they kept to ${into}${list.length ? `: ${list.map((x) => x.file).join(', ')}` : ''}`);
    process.exit(0);
  }
  let r;
  try { r = acceptPlan(spec, fb, args[0], { outside }); } catch (e) { console.error('error: ' + e.message); process.exit(1); }
  const rel = (p) => slash(relative(process.cwd(), p)), words = { write: dry ? 'would write' : 'wrote', remove: dry ? 'would remove' : 'removed', same: 'already done', stop: 'not done' };
  for (const x of r.plan) {
    if (!dry && x.do === 'write') { mkdirSync(dirname(x.to), { recursive: true }); copyFileSync(x.from, x.to); }
    if (!dry && x.do === 'remove') unlinkSync(x.to);
    console.log(`${words[x.do]}: ${x.do === 'stop' ? `${x.file}: ${x.why}` : rel(x.to)}`);
  }
  for (const x of r.left) console.log(`left as it is: ${x.file}: ${x.verdict === 'reject' ? 'rejected' : 'not decided'}${x.note ? `, "${x.note.replace(/\s+/g, ' ')}"` : ''}`);
  const done = r.plan.filter((x) => x.do !== 'stop').length;
  console.log(`${plural(done, 'change')} accepted${r.left.length ? `, ${r.left.length} left` : ''}${r.plan.length > done ? `, ${r.plan.length - done} not done` : ''}`);
  process.exit(r.plan.length > done ? 1 : 0);
}
async function main(argv) {
  if (argv.includes('--help')) usage('--help');
  if (argv[0] === 'accept') return accept(argv.slice(1));
  const args = argv.slice(1), take = (f) => { const i = args.indexOf(f); return i >= 0 ? args.splice(i, 2)[1] : null; }, flag = (f) => { const i = args.indexOf(f); if (i >= 0) args.splice(i, 1); return i >= 0; };
  const out = take('--out'), limit = +take('--limit') || 0, title = take('--title'), question = take('--question'), all = flag('--all'), after = take('--next'), from = take('--from'), dpi = Math.min(600, Math.max(36, +take('--dpi') || 150)), notes = [];
  for (let n = take('--note'); n !== null; n = take('--note')) { const m = /^([^=]+)=(.+)$/s.exec(n || '') || usage(`--note "${n}": write "<file>=<text>"`); notes.push([m[1].trim(), m[2].trim()]); }
  const odd = args.find((a) => a.startsWith('--'));
  if (odd) usage(`no option ${odd}`);
  if (!out || !['choose', 'compare', 'document'].includes(argv[0]) || !args.length || (argv[0] === 'compare' && args.length > 2) || (after && argv[0] !== 'compare')) usage();
  const missing = args.find((a) => !existsSync(a));
  if (missing) { console.error(`error: no file or folder ${missing}`); process.exit(1); }
  const id = idFrom(basename(resolve(out)), 'pictures'), put = (from, to) => { mkdirSync(dirname(join(out, to)), { recursive: true }); copyFileSync(from, join(out, to)); };
  const say = (n) => `${n} picture${n === 1 ? '' : 's'}`;
  let spec;
  if (argv[0] === 'document') {
    let d;
    try { if (args.length > 9) throw new Error('nine versions at most'); d = pagesOf(args, put, dpi); } catch (e) { console.error('error: ' + e.message); process.exit(1); }
    const last = d.vers[d.vers.length - 1].label, one = d.vers.length === 1;
    spec = { format: 'betterartifacts.review/1.3', review: id, round: 1, title: title || last, question: question || `Is ${one ? 'it' : last} ready?`, search: `${plural(d.items.length, 'page')}${one ? '' : `, ${d.vers.length} versions side by side`}, to read and mark up.`,
      set: { ask: 'pages', ...(one ? { label: last } : {}), items: d.items }, ...(one ? {} : { options: d.options }) };
  } else if (argv[0] === 'choose') {
    const lists = new Map(args.filter((a) => statSync(a).isDirectory()).map((a) => [a, listPictures(a)])), stem = (p) => p.replace(/\.[^./\\]+$/, '').toLowerCase();
    const all = args.flatMap((a) => { const l = lists.get(a), has = new Set(l?.files.map(stem)); return l ? [...l.files, ...l.skipped].sort(byName).map((p) => ({ from: join(a, p), name: args.length > 1 ? `${basename(resolve(a))}/${p}` : p, twin: !l.files.includes(p) && has.has(stem(p)) })) : [{ from: a, name: basename(a) }]; });
    const list = [], left = [], twins = [];
    for (const x of all) { // photos come as .cr2 and .jpg of one name, drawings as .psd and .png: the one a browser shows is enough
      const e = extname(x.name).slice(1).toLowerCase();
      if (x.twin) { twins.push(x.name); continue; }
      if (!SHOWN.test(x.name)) { if (!READ.includes(e) || MESH.includes(e)) { left.push(x.name); continue; } try { x.made = await plain(x.from); } catch { left.push(x.name); continue; } }
      list.push([x.from, x.name, x.made]);
    }
    if (left.length) console.log(`left out, a browser can't show ${left.length > 1 ? 'them' : 'it'}: ${some(left)}`);
    if (twins.length) console.log(`left out, the same name is there as a picture a browser shows: ${some(twins)}`);
    const made = list.filter((x) => x[2]);
    if (made.length) console.log(`shown as pictures made from ${made.length > 1 ? 'them' : 'it'}: ${some(made.map((x) => x[1]))}${made.some((x) => RAW.includes(extname(x[1]).slice(1).toLowerCase())) ? ' (camera files: the picture the camera put in them)' : ''}`);
    if (!list.length) { console.error('error: no pictures there that a browser can show (.jpg, .png, .webp, .gif, .svg, .avif)'); process.exit(1); }
    const used = new Set(), items = list.map(([from, name, is]) => { let p = name; for (let n = 2; used.has(p); n++) p = name.replace(/(\.\w+)$/, `-${n}$1`); used.add(p); const to = `pictures/${p}${is ? `.${is.ext}` : ''}`; if (is) { mkdirSync(dirname(join(out, to)), { recursive: true }); writeFileSync(join(out, to), is.bytes); } else put(from, to); return { image: to, file: p, label: sayName(p), ...group(p) }; });
    spec = { format: 'betterartifacts.review/1.3', review: id, round: 1, title: title || 'Choose the pictures', question: question || (limit ? `Which ${limit} do you want to keep?` : 'Which ones do you want to keep?'),
      search: `${say(items.length)} to choose from: keep, maybe or no on each${limit ? `, up to ${limit}` : ''}.`, set: { ask: 'choose', ...(limit ? { limit } : {}), items } };
  } else {
    if (!args.every((a) => statSync(a).isDirectory())) usage();
    const l = args.length === 2 ? pairFolders(args[0], args[1], { all }) : pairResults(args[0], process.cwd(), [out]);
    if (args.length === 1 && !l.items.length) { console.log(`No screenshots that differ in ${args[0]} (looked for -expected.png and -actual.png, as Playwright writes them). To compare two folders, name both. No page made.`); process.exit(0); }
    if (!l.items.length) { console.log(`Nothing changed: all ${say(l.same)} are the same in both folders. No page made.`); process.exit(0); }
    if (l.skipped.length) console.log(`left out, a browser can't show ${l.skipped.length > 1 ? 'them' : 'it'}: ${some(l.skipped)}`);
    if (l.alike?.length) console.log(`the same in both folders, so not on the page: ${some(l.alike)}`);
    const round = after ? nextCompare(out, after, l, args) : null, dir = round ? `r${round.round}/` : ''; // the last round keeps its own pictures
    // "replaces": the file an accepted picture is copied over (accept), from the review.json's folder
    const home = (x) => (args.length === 2 ? join(resolve(args[0]), x.file) : x.ref ? resolve(x.ref) : null);
    const items = l.items.map(({ ref, ...x }) => ({ ...x, ...(x.before ? { before: `${dir}before/${x.file}` } : {}), ...(x.after ? { after: `${dir}after/${x.file}` } : {}), ...(home({ ...x, ref }) ? { replaces: slash(relative(resolve(out), home({ ...x, ref }))) } : {}) }));
    for (const x of l.items) { if (x.before) put(join(args[0], x.before), `${dir}before/${x.file}`); if (x.after) put(join(args[1] || args[0], x.after), `${dir}after/${x.file}`); }
    spec = { format: 'betterartifacts.review/1.3', review: round?.review || id, round: round?.round || 1, title: title || round?.title || 'What changed', question: question || round?.question || 'Which of these changes are right?', ...(round ? { changes: round.changes } : {}),
      search: `${say(items.length)} that changed, before and after, to accept or reject one by one.`, set: { ask: 'changes', ...(l.same ? { same: l.same } : {}), items } };
  }
  if (from) spec.from = from;
  for (const [name, note] of notes) { const hit = spec.set.items.filter((x) => x.file === name || x.label === name || basename(x.file) === name); if (hit.length !== 1) { console.error(`error: --note ${name}: ${hit.length ? 'more than one picture is called that: give its folder too' : `not on the page (there is ${some(spec.set.items.map((x) => x.file))})`}`); process.exit(1); } hit[0].note = note; }
  console.log(`on the page: ${some(spec.set.items.map((x) => x.file), 24)}`);
  mkdirSync(out, { recursive: true });
  const file = join(out, 'review.json');
  writeFileSync(file, JSON.stringify(spec, null, 1));
  const r = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'review.mjs'), file, out], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
if (ran(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(`error: ${e.message}`); process.exitCode = 1; });

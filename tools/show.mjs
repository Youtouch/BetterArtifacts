#!/usr/bin/env node
// Clips, pictures, sounds, 3D models: a few versions of one thing next to each other, with nothing to write. The page maker's own page
// (maker/page.js), from the command line. Many pictures: set.mjs. Web pages: pages.mjs. Values to change: a review.json of your own.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { byName, extOf, howToExport, kindOf, niceNames, slug, specOf } from '../maker/page.js';
import { readClip } from '../maker/video.js';
import { imageSize } from './set.mjs';
import { MESH, plain, READ } from './plain.mjs';
import { isPng, readPng } from './png.mjs';
import { compactJson } from './review.mjs';
import { ran } from './say.mjs';

export const USAGE = `usage: node tools/show.mjs <file | folder>... --out <folder> [options]
  2 to 9 clips (.mp4 .webm .mov), pictures (also .psd .kra .aseprite .tga .tif .exr, camera files), sounds or 3D models
  (.glb .obj .fbx .stl .ply): one page, side by side; clips play in step.
  --now <file>                 the one that is in use today: first, and what the others are compared with
  --as "<file>=<Name>: <what is different>"   its name and one line under it (repeat). Without it, names come from the file names
  --moment "<seconds> <name>"  a moment to jump to on the play bar, in every clip (repeat): --moment "0.4 Dash starts"
  --moment "<file>=<seconds> <name>"  the same in one clip, where they differ: --moment "fast.mp4=0.9 Dash ends"
  --question "…" --title "…"   what they answer, and what it is called
  --from <name>                who the answer goes back to, when that is a person and not you: the page then says so
  --blind                      names hidden until they pick
  --behind white|grey|dark|checker   what is behind the pictures (chosen from them if left out)
  It writes <folder>/review.json and <folder>/index.html. For more, change review.json and build it again with review.mjs.`;

const bad = (m) => { throw new Error(m); };
// What every browser shows as it is, and what plain.mjs turns into that.
const PLAIN = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'mp4', 'm4v', 'mov', 'webm', 'mp3', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'flac', 'glb', 'obj', ...READ]);
const TRY = { mkv: 'Make an .mp4 of it (ffmpeg -i in.mkv -c copy out.mp4)', gltf: 'Export .glb, which is one file' };
/** Reads what a file is and how big: { kind, w, h, dur, audio, clear }. */
export async function itemOf(file, b = readFileSync(file)) {
  const kind = kindOf(file);
  if (kind === 'picture') {
    const z = imageSize(b) || [];
    let clear = false;
    if (isPng(b) && (b[25] === 4 || b[25] === 6) && b.length < 2e7) try { const { data } = readPng(b); for (let i = 3; i < data.length; i += 4) if (data[i] < 250) { clear = true; break; } } catch { /* its colors can wait for the browser */ }
    return { kind, ...(z[0] ? { w: z[0], h: z[1] } : {}), ...(clear || extOf(file) === 'svg' ? { clear: true } : {}) };
  }
  if (kind === 'clip') {
    try { const c = await readClip(new Blob([b])), turned = c.video.turn % 180 !== 0; return { kind, w: turned ? c.video.height : c.video.width, h: turned ? c.video.width : c.video.height, dur: Math.round(c.length * 100) / 100, ...(c.sound ? { audio: true } : {}) }; } catch { return { kind }; }
  }
  return { kind };
}

/** The page's review.json for these files: [{ path, file (its name on the page) }]. */
export async function showSpec(list, { id, now = '', as = {}, moments = [], own = {}, title = '', question = '', from = '', blind = false, behind = '' } = {}) {
  const nice = niceNames(list.map((x) => basename(x.path))), options = [];
  for (const [i, x] of list.entries()) {
    const said = as[x.path] || {}, it = await itemOf(x.path, x.bytes);
    options.push({ label: said.label || nice[i] || `Option ${String.fromCharCode(65 + i)}`, summary: said.text || basename(x.path), items: [{ ...it, file: x.file }], ...(x.path === now ? { now: true } : {}) });
  }
  const spec = specOf({ id, round: 1, title, question, from, blind, behind, options });
  if (moments.length) spec.moments = moments;
  for (const [i, x] of list.entries()) if (own[x.path]) spec.options[i].moments = [...moments, ...own[x.path]].sort((a, b) => a.t - b.t); // an option's moments take the place of the shared ones
  if (!from) delete spec.maker; // it makes the page speak of the person who made it; here that is an agent
  return { spec, options };
}

async function main(args) {
  const take = (f) => { const i = args.indexOf(f); if (i < 0) return null; const [, v] = args.splice(i, 2); return v === undefined ? bad(`${f} needs a value after it`) : v; }, all = (f) => { const out = []; for (let v = take(f); v !== null; v = take(f)) out.push(v); return out; };
  const flag = (f) => { const i = args.indexOf(f); if (i >= 0) args.splice(i, 1); return i >= 0; };
  if (flag('--help')) { console.log(USAGE); return 0; }
  if (!args.length) { console.error(USAGE); return 2; }
  const out = take('--out'), nowSaid = take('--now'), asSaid = all('--as'), momentSaid = all('--moment'), title = take('--title') || '', question = take('--question') || '', from = take('--from') || '', behind = take('--behind') || '', blind = flag('--blind');
  const odd = args.find((a) => a.startsWith('--'));
  if (odd) bad(`no option ${odd}\n${USAGE}`);
  if (!out) bad('say where the page goes: --out <folder>');
  if (behind && !['white', 'grey', 'dark', 'checker'].includes(behind)) bad('--behind is white, grey, dark or checker');
  const files = args.flatMap((a) => { const s = statSync(a, { throwIfNoEntry: false }); return !s ? bad(`no file or folder ${a}`) : s.isDirectory() ? readdirSync(a).filter((f) => f[0] !== '.' && kindOf(f)).map((name) => ({ name })).sort(byName).map((f) => join(a, f.name)) : [a]; });
  const which = (said, what) => { const hit = files.filter((f) => resolve(f) === resolve(said) || basename(f) === basename(said) || basename(f).replace(/\.\w+$/, '') === said); return hit.length === 1 ? hit[0] : bad(`${what} ${said}: ${hit.length ? 'more than one file is called that' : `not one of the files (${files.map((f) => basename(f)).join(', ')})`}`); };
  const now = nowSaid ? which(nowSaid, '--now') : '', kinds = new Set(files.map((f) => kindOf(f)));
  for (const f of files) if (kindOf(f) !== 'page' && !PLAIN.has(extOf(f))) bad(`${f}: a page can't show this. ${TRY[extOf(f)] || howToExport(f) || (kindOf(f) === 'picture' ? 'Export it as .jpg or .png' : 'Export it as a picture, an .mp4 clip, a .wav or .mp3 sound, or a .glb model')}.`);
  if (kinds.has('page')) bad('web pages have their own command: node tools/pages.mjs <a.html> <b.html> --out <folder>');
  if (files.length < 2) bad(files.length ? 'one file is nothing to compare: give at least two' : 'no pictures, clips, sounds or models there');
  if (files.length > 9) bad(`${files.length} files are too many to compare next to each other.${kinds.has('picture') && kinds.size === 1 ? ' For many pictures: node tools/set.mjs choose <folder> --out <folder> --limit <how many to keep>' : ' Give the best 9 or fewer.'}`);
  const as = {};
  for (const s of asSaid) { const m = /^([^=]+)=([^:]*)(?::\s*(.*))?$/s.exec(s) || bad(`--as "${s}": write "<file>=<Name>: <what is different>"`); as[which(m[1].trim(), '--as')] = { label: m[2].trim(), text: (m[3] || '').trim() }; }
  const moments = [], own = {};
  for (const s of momentSaid) {
    const m = /^(?:([^=]+)=)?\s*([\d.]+)\s*s?\s+(.+)$/s.exec(s) || bad(`--moment "${s}": write the seconds, then the name, like "0.4 Dash starts", or "fast.mp4=0.9 Dash ends" for one clip`);
    (m[1] ? own[which(m[1].trim(), '--moment')] ??= [] : moments).push({ t: +m[2], label: m[3].trim() });
  }
  moments.sort((a, b) => a.t - b.t);
  const order = now ? [now, ...files.filter((f) => f !== now)] : files, used = new Set();
  const list = order.map((path) => { const e = extOf(path), stem = slug(basename(path).replace(/\.\w+$/, '')) || 'file'; let n = stem; for (let i = 2; used.has(n); i++) n = `${stem}-${i}`; used.add(n); return { path, stem: `media/${n}`, file: `media/${n}.${e}` }; });
  for (const x of list) if (READ.includes(extOf(x.path))) {
    try { const p = await plain(x.path); x.bytes = p.bytes; x.file = `${x.stem}.${p.ext}`; if (p.note) console.log(`note: ${basename(x.path)}: ${p.note}`); } catch (e) { bad(`${x.path} can't be read: ${e.message.replace(/\.$/, '')}.${/\b(export|save)\b/i.test(e.message) ? '' : MESH.includes(extOf(x.path)) ? ' Export it as .glb.' : ' Export it as .jpg or .png.'}`); }
  }
  const { spec, options } = await showSpec(list, { id: slug(basename(resolve(out))) || 'review', now, as, moments, own, title, question, from, blind, behind });
  mkdirSync(join(out, 'media'), { recursive: true });
  for (const x of list) if (x.bytes) writeFileSync(join(out, x.file), x.bytes); else copyFileSync(x.path, join(out, x.file));
  const file = join(out, 'review.json');
  writeFileSync(file, compactJson(spec));
  console.log(options.map((o, i) => { const x = o.items[0]; return `${spec.options[i].id}: ${o.label} (${basename(list[i].path)}${x.w ? `, ${x.w}x${x.h}` : ''}${x.dur ? `, ${x.dur} s` : ''}${x.audio ? ', with sound' : ''})`; }).join('\n'));
  const d = options.map((o) => o.items[0].dur).filter(Boolean);
  if (d.length > 1 && Math.max(...d) - Math.min(...d) > 0.1) console.log(`note: the clips are ${d.join(', ')} s long; they start together, and the shorter ones wait on their last picture`);
  const r = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'review.mjs'), file, out, '--one-file'], { stdio: 'inherit' });
  return r.status ?? 1;
}
if (ran(import.meta.url)) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(`error: ${e.message}`); process.exitCode = 1; });

// Which values a review asked about, so that a feedback file, which can come from anybody, can't bring in others.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { tokenParts } from './rounds.mjs';

const SKIP = new Set(['node_modules', 'Library', 'Temp', 'obj', 'Intermediate', 'DerivedDataCache', 'Saved', 'site', 'captures']);
const isSpec = (d, id) => d && typeof d === 'object' && !Array.isArray(d) && String(d.review) === id && (d.text != null || (d.tokens && typeof d.tokens === 'object' && Array.isArray(d.options)));

/** The review.json that a feedback document answers: beside it, or anywhere in this project. The same round first (review.r1.json). */
export function reviewFor(doc, { near = '', cwd = process.cwd(), max = 4000 } = {}) {
  const id = String(doc?.review ?? ''), round = +doc?.round || 1, seen = new Set();
  if (!id) return null;
  let best = null, count = 0;
  const look = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    let spec;
    try { spec = JSON.parse(readFileSync(file, 'utf8')); } catch { return; }
    if (isSpec(spec, id) && (!best || (+best.spec.round || 1) !== round)) best = { file, spec, round: +spec.round || 1 };
  };
  const walk = (dir, d) => {
    let list;
    if (d < 0 || count > max) return;
    try { list = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    count += list.length;
    for (const e of list) if (e.isFile() && /^(review(\.r\d+)?|.*\.review)\.json$/i.test(e.name)) look(join(dir, e.name));
    for (const e of list) if (e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name)) { if (best?.round === round) return; walk(join(dir, e.name), d - 1); }
  };
  if (near) { const d = statSync(near, { throwIfNoEntry: false })?.isDirectory() ? near : dirname(resolve(near)); for (const x of [d, join(d, id), join(d, '..', '..', id)]) if (existsSync(x)) walk(x, 0); }
  if (best?.round !== round) walk(resolve(cwd), 5);
  return best && { file: best.file, spec: best.spec };
}

const whereOf = (v) => (typeof v === 'string' ? tokenParts(v).where : v && typeof v === 'object' ? v.src : undefined);
/** Says of one value in a feedback file whether the review has it: by its path, or by its name when it has none. A block (particles, motion…) has values of its own under it. */
export function askedIn(spec) {
  const all = Object.entries(spec.tokens || {}).map(([name, v]) => [name, whereOf(v)]);
  return ({ src, token }) => all.some(([name, where]) => (src ? !!where && (src === where || src.startsWith(`${where}.`)) : token === name || String(token).startsWith(`${name}-`)));
}
export const rel = (p, cwd = process.cwd()) => (relative(cwd, p) || '.').split('\\').join('/');

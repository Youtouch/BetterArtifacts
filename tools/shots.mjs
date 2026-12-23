#!/usr/bin/env node
// Before and after, to accept or reject one by one, from what a visual test runner left on disk:
//
//   node tools/shots.mjs [folder | report] [--out review/shots] [--runner playwright] [--title "..."]
//   node tools/shots.mjs --git main                    the pictures this branch changes; no test runner needed
//   node tools/shots.mjs <before folder> <after folder>
//   node tools/shots.mjs apply <feedback.json...> [--review <folder | page.html>] [--dry] [--restore]
//
// It finds out which runner it was (tools/runners.mjs), leaves out the pictures that are the same, and builds one page with
// the set builder (tools/set.mjs, docs/PICTURES.md). `apply` then puts the accepted ones where that runner keeps its
// reference pictures. Guides: docs/connect/playwright.md, docs/connect/visual-tests.md, docs/connect/pull-requests.md.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, lstatSync, rmSync, realpathSync, readdirSync } from 'node:fs';
import { join, dirname, basename, resolve, relative, extname, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readRunner, RUNNERS, PICTURE, slash, walk } from './runners.mjs';
import { readPng, pngDiff } from './png.mjs';
import { ME, guide, word, ran } from './say.mjs';
import { inside } from './config-edit.mjs';
import { oneLine } from './rounds.mjs';
import { isFeedback } from '../connect/notes.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const git = (cwd, ...a) => { const r = spawnSync('git', a, { cwd, maxBuffer: 1 << 30 }); return r.status === 0 ? r.stdout : null; };
const line = (b) => (b ? b.toString('utf8').trim() : '');
export const plural = (n, w = 'picture') => `${n} ${w}${n === 1 ? '' : 's'}`;
/** The folder paths are written from: the repository's, or where the command runs. */
export const projectRoot = (cwd = process.cwd()) => line(git(cwd, 'rev-parse', '--show-toplevel')) || cwd;
async function setBuilder() {
  if (!existsSync(join(here, 'set.mjs'))) throw new Error('this copy of BetterArtifacts can\'t put many pictures in one review yet (tools/set.mjs is not there): update it');
  return import('./set.mjs');
}

const POINTER = 'version https://git-lfs.github.com/spec/';
const isPointer = (b) => b.length < 1024 && b.toString('latin1', 0, POINTER.length) === POINTER;
/** The pictures that differ from another commit: before out of git, after from the folder as it is now (or, with committed,
 * from the last commit, so what a test run left lying around stays out). */
export function readGit(root, base, { inside = '', committed = false, skip = () => false } = {}) {
  if (!line(git(root, 'rev-parse', '--show-toplevel'))) throw new Error('--git needs a git repository');
  if (/^\.\.(\/|$)/.test(inside) || isAbsolute(inside)) throw new Error(`${inside} is not in this repository: run this in the one it belongs to`);
  // on a pull request GitHub checks out the merge: its first parent is the branch it goes into, exactly as it was
  const wanted = base ? [base, `origin/${base}`] : ['origin/HEAD', 'origin/main', 'main', 'origin/master', 'master'];
  const ref = wanted.find((r) => git(root, 'rev-parse', '--verify', '--quiet', '--end-of-options', `${r}^{commit}`));
  if (!ref) throw new Error(base ? `git knows no branch or commit "${base}" here (in GitHub Actions, check out with fetch-depth: 0)` : 'say what to compare with: --git main');
  const from = line(git(root, 'merge-base', ref, 'HEAD')) || line(git(root, 'rev-parse', `${ref}^{commit}`)), only = inside && inside !== '.' ? ['--', inside] : [];
  const list = (b) => (b ? b.toString('utf8').split('\0').filter(Boolean) : []), changed = list(git(root, 'diff', '--name-status', '-z', '--no-renames', from, ...(committed ? ['HEAD'] : []), ...only)), pairs = [], say = [];
  const names = changed.flatMap((x, i) => (i % 2 ? [] : [[x[0], changed[i + 1]]]));
  if (!committed) for (const p of list(git(root, 'ls-files', '--others', '--exclude-standard', '-z', ...only))) names.push(['A', p]);
  let lost = 0, odd = 0;
  const real = (p, b) => { if (!b || !isPointer(b)) return b; const r = spawnSync('git', ['lfs', 'smudge', '--', p], { cwd: root, input: b, maxBuffer: 1 << 30 }); return r.status === 0 && !isPointer(r.stdout) ? r.stdout : undefined; };
  for (const [how, p] of names) {
    if (!PICTURE.test(p) || skip(resolve(root, p))) continue;
    // a link would put whatever it points to on the page; a folder with such a name is a submodule
    if (!committed && how !== 'D' && !lstatSync(join(root, p)).isFile()) { odd++; continue; }
    const before = how === 'A' ? null : real(p, git(root, 'cat-file', 'blob', `${from}:${p}`)), after = how === 'D' ? null : real(p, committed ? git(root, 'cat-file', 'blob', `HEAD:${p}`) : readFileSync(join(root, p)));
    if (before === undefined || after === undefined) { lost++; continue; }
    pairs.push({ name: basename(p).replace(/\.\w+$/, ''), group: dirname(p).replace(/^\.$/, ''), who: '', before, after, ref: join(root, p), isNew: how === 'A', note: '' });
  }
  if (lost) say.push(`${plural(lost)} left out: Git LFS holds ${lost > 1 ? 'them' : 'it'} and only the pointer is here. Run git lfs pull (in GitHub Actions: lfs: true on actions/checkout).`);
  if (odd) say.push(`${plural(odd, 'link')} or submodule${odd > 1 ? 's' : ''} named like a picture left out.`);
  return { id: 'git', name: `git, against ${base || ref} (${from.slice(0, 7)})`, pairs, say, commit: from };
}
function readFolders(before, after) {
  const pics = (d) => new Map(walk(resolve(d)).filter((f) => PICTURE.test(f)).map((f) => [slash(relative(resolve(d), f)), f])), a = pics(before), b = pics(after);
  if (!a.size && !b.size) throw new Error(`no pictures in ${before} or ${after}`);
  return { id: 'folders', name: 'two folders', say: [], pairs: [...new Set([...a.keys(), ...b.keys()])].map((p) => ({ name: basename(p).replace(/\.\w+$/, ''), group: dirname(p).replace(/^\.$/, ''), who: '', before: a.get(p) || null, after: b.get(p) || null, ref: join(resolve(before), p), isNew: !a.has(p), note: '' })) };
}

const percent = (s) => (s >= 0.1 ? `${Math.round(s * 100)}%` : s >= 0.001 ? `${(s * 100).toFixed(1)}%` : 'under 0.1%');
/** Reads the pictures, drops the pairs that look the same, and says in words what changed in the others. */
export async function settle(found, { root = projectRoot(), all = false } = {}) {
  const { imageSize } = await setBuilder(), used = new Map(), out = [];
  let same = 0;
  // a report names files by path, and can be someone else's: only pictures go on the page, also behind a link
  const odd = (v) => typeof v === 'string' && !PICTURE.test(realpathSync(v)), said = [...found.say];
  const bytes = (v) => (v == null ? null : typeof v === 'string' ? readFileSync(v) : v);
  const unique = (n, map, key) => { let x = n; for (let i = 2; map.has(key(x)); i++) x = n.replace(/(\.\w+)?$/, (e) => ` (${i})${e}`); map.set(key(x), 1); return x; }, stored = new Map();
  for (const p of found.pairs) {
    if (odd(p.before) || odd(p.after)) { said.push(`${p.name} is left out: its file is not a picture.`); continue; }
    const before = bytes(p.before), after = bytes(p.after);
    if (!before && !after) continue;
    const size = { before: before && imageSize(before), after: after && imageSize(after) };
    let diff = null, share = '';
    if (before && after) {
      const eq = before.equals(after), a = eq ? null : readPng(before), b = a && readPng(after);
      if (a && b) diff = pngDiff(a, b);
      if ((eq || (a && b && !diff)) && !all) { same++; continue; }
      share = eq || (a && b && !diff) ? '0%' : diff ? percent(diff.share) : '';
    }
    const inRoot = p.ref && !slash(relative(root, p.ref)).startsWith('..') && !isAbsolute(relative(root, p.ref)) ? slash(relative(root, p.ref)) : '';
    const ext = extname(typeof p.after === 'string' ? p.after : typeof p.before === 'string' ? p.before : p.ref || '').toLowerCase() || '.png';
    const wide = size.before && size.after && String(size.before) !== String(size.after);
    const what = !before ? 'New: there was no picture before' : !after ? 'Gone: no picture now' : wide ? `Size ${size.before.join('×')} to ${size.after.join('×')}${share ? `, ${share} differs` : ''}`
      : diff ? `${share} differs, in ${diff.box[2]}×${diff.box[3]} px at ${diff.box[0]},${diff.box[1]}` : '';
    const file = unique(inRoot || slash(join(p.group, `${p.name}${p.who ? ` ${p.who}` : ''}${ext}`)), used, (x) => x.toLowerCase());
    const keep = unique(file.replace(/[^\w./ -]+/g, '_').replace(/(^|\/)\.+/g, '$1_').replace(/\.\w+$/, '') + ext, stored, (x) => x.toLowerCase());
    out.push({ file, keep, label: [p.name, p.who].filter(Boolean).join(', '), group: p.group || '', note: [what, p.note].filter(Boolean).join('. '), what, share, size, before, after, replaces: inRoot });
  }
  const order = (a, b) => a.localeCompare(b, 'en', { numeric: true });
  out.sort((a, b) => order(a.group, b.group) || order(a.label, b.label));
  return { ...found, say: said, items: out, same };
}
/** Writes before/, after/ and review.json into a folder and builds its page. */
export function buildReview(r, out, { title = '', question = '', max = 400 } = {}) {
  const put = (p, b) => { mkdirSync(dirname(join(out, p)), { recursive: true }); writeFileSync(join(out, p), b); };
  // only over what an earlier run made: not over a review somebody wrote, or the very folders that are compared
  let mine = false;
  try { mine = !!JSON.parse(readFileSync(join(out, 'review.json'), 'utf8')).shots; } catch { /* none, or not ours */ }
  const theirs = !mine && ['review.json', 'before', 'after'].find((n) => existsSync(join(out, n)));
  if (theirs) throw new Error(`${slash(join(out, theirs))} is there already and is not from an earlier run of this: choose another folder with --out`);
  if (mine) for (const d of ['before', 'after']) rmSync(join(out, d), { recursive: true, force: true }); // last run's
  const items = r.items.slice(0, max);
  for (const x of items) { if (x.before) put(`before/${x.keep}`, x.before); if (x.after) put(`after/${x.keep}`, x.after); }
  // the page keeps what somebody decided under this name. With other pictures it is another review, or last run's answers would be on these
  const seen = createHash('sha256');
  for (const x of items) for (const v of [x.file, x.before || '', x.after || '']) seen.update(v).update('\0');
  const id = `${basename(resolve(out)).toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'shots'}-${seen.digest('hex').slice(0, 6)}`;
  const spec = { format: 'betterartifacts.review/1.3', review: id, round: 1, title: title || 'What changed on screen', question: question || 'Which of these changes are right?',
    search: `${plural(items.length)} that changed, before and after, to accept or reject one by one.`, shots: { from: r.name, runner: r.id, ...(r.commit ? { against: r.commit } : {}) },
    set: { ask: 'changes', ...(r.same ? { same: r.same } : {}), items: items.map((x) => ({ file: x.file, label: x.label, ...(x.group ? { group: x.group } : {}), ...(x.note ? { note: x.note } : {}), ...(x.before ? { before: `before/${x.keep}` } : {}), ...(x.after ? { after: `after/${x.keep}` } : {}), ...(x.replaces ? { replaces: x.replaces } : {}) })) } };
  put('review.json', JSON.stringify(spec, null, 1));
  const b = spawnSync(process.execPath, [join(here, 'review.mjs'), join(out, 'review.json'), out], { encoding: 'utf8' });
  if (b.status !== 0) throw new Error(`the page could not be built:\n${b.stderr || b.stdout}`);
  // whether index.html works sent on by itself: the pictures are in it as long as they are small enough (tools/review.mjs)
  const sizes = items.flatMap((x) => [x.before, x.after].map((b) => b && (/\.avif$/.test(x.keep) ? Infinity : b.length))).filter(Boolean);
  return { spec, page: join(out, 'index.html'), alone: sizes.every((n) => n <= 3e6) && sizes.reduce((a, n) => a + n, 0) <= 12e6, left: r.items.length - items.length };
}

/** Reads what a page answers for: a review's folder, its review.json, or the page itself. */
export function openReview(at) {
  const f = statSync(at).isDirectory() ? ['review.json', 'index.html'].map((n) => join(at, n)).find(existsSync) || readdirSync(at).filter((n) => /\.html?$/i.test(n)).map((n) => join(at, n))[0] : at;
  if (!f) throw new Error(`${at}: no review.json or page in it`);
  const text = readFileSync(f, 'utf8'), beside = (p) => { const x = resolve(dirname(f), p); return existsSync(x) && statSync(x).isFile() ? readFileSync(x) : null; };
  if (!/\.html?$/i.test(f)) return { spec: JSON.parse(text), picture: (p) => { if (!inside(dirname(f), p)) throw new Error(`${p}: not in the review's folder`); return beside(p); } };
  const part = (id) => { const m = new RegExp(`<script type="application/json" id="${id}">([\\s\\S]*?)</script>`).exec(text); return m ? JSON.parse(m[1]) : null; }, spec = part('rk-config'), files = part('rk-files') || {};
  if (!spec) throw new Error(`${f}: not a review page`);
  return { spec, picture: (p) => { const d = files[p]; if (typeof d === 'string') return Buffer.from(d.slice(d.indexOf(',') + 1), 'base64'); return inside(dirname(f), p) ? beside(p) : null; } };
}
/** What everyone said about each picture of a set, from one feedback file, several, or a merged one: Map of file name to
 * { verdict, notes: [{ by, text }], by: { accept: [names] } }. The verdict is there only when all who gave one agree. */
export function verdicts(docs) {
  const out = new Map();
  for (const d of docs) for (const x of d.set?.items || []) {
    const file = x.file || x.id, o = out.get(file) || out.set(file, { file, id: x.id, by: {}, notes: [] }).get(file);
    if (x.by && typeof x.by === 'object') for (const [v, who] of Object.entries(x.by)) (o.by[v] ||= []).push(...[].concat(who)); else if (x.verdict) (o.by[x.verdict] ||= []).push(d.reviewer || '');
    if (Array.isArray(x.notes)) o.notes.push(...x.notes.map((n) => (typeof n === 'string' ? { by: '', text: n } : { by: n.by || '', text: n.text || n.note || '' }))); else if (x.note) o.notes.push({ by: d.reviewer || '', text: String(x.note) });
  }
  for (const o of out.values()) { const v = Object.keys(o.by); o.verdict = v.length === 1 ? v[0] : ''; }
  return out;
}
/** Takes the accepted pictures over: each goes to its item's "replaces"; an accepted removal deletes the file there. With
 * restore, a rejected change that is already in the project (git, or a new picture the runner wrote) is put back. */
export function applyShots(docs, review, { root = projectRoot(), dry = false, restore = false } = {}) {
  const said = verdicts(docs), done = [], skipped = [], open = [], rejected = [], top = realpathSync(root), items = review.spec?.set?.items || [];
  for (const d of docs) if (d.review && d.review !== review.spec.review) throw new Error(`the feedback is about "${d.review}", and this review is "${review.spec.review}": ${earlier(d.review, review.spec.review) ? EARLIER : 'give the right one with --review'}`);
  // a review can come from anywhere: write pictures only, and only inside the project, whatever its "replaces" says
  const target = (r) => {
    if (!r) return [null, 'the review doesn\'t say which file it is'];
    const p = resolve(top, r); let d = dirname(p);
    while (!existsSync(d)) d = dirname(d);
    const real = join(realpathSync(d), relative(d, p)), rel = relative(top, real);
    if (!rel || rel.startsWith('..') || isAbsolute(rel) || /(^|[\\/])\.git([\\/]|$)/.test(rel)) return [null, 'it is outside this project'];
    if (!PICTURE.test(rel)) return [null, 'it is not a picture'];
    if (existsSync(real) && slash(realpathSync(real)) !== slash(real)) return [null, 'it is a link to another file'];
    return [real, ''];
  };
  const write = (x, from, other) => {
    const [p, why] = target(x.replaces);
    if (!p) return skipped.push([x.file, why]);
    // never over somebody's newer picture: what is there now has to be one of the two the review showed
    const now = existsSync(p) ? readFileSync(p) : null, was = (f) => { const b = f && review.picture(f); return !!b && b.equals(now); };
    if (now && !isPointer(now) && !was(from) && !was(other)) return skipped.push([x.file, 'it changed after this review was made: run shots again']);
    if (!from) { if (existsSync(p)) { if (!dry) rmSync(p); done.push([x.replaces, 'deleted']); } return null; }
    const b = review.picture(from);
    if (!b) return skipped.push([x.file, `its picture is not in the review (${from})`]);
    if (existsSync(p) && readFileSync(p).equals(b)) return done.push([x.replaces, 'already there']);
    if (!dry) { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, b); }
    return done.push([x.replaces, 'written']);
  };
  for (const x of items) {
    const v = said.get(x.file) || [...said.values()].find((s) => s.id && s.id === x.id);
    if (v?.verdict === 'accept') write(x, x.after, x.before);
    else if (v?.verdict === 'reject') { rejected.push([x.file, v.notes.map((n) => n.text).join(' / ')]); if (restore) write(x, x.before, x.after); }
    else open.push([x.file, v && Object.keys(v.by).length > 1 ? Object.entries(v.by).map(([k, who]) => `${k}: ${who.filter(Boolean).join(', ') || 'someone'}`).join('; ') : 'not decided']);
  }
  return { done, skipped, open, rejected };
}

/** The review a feedback file answers: beside it, in review/<its name>, or here, or in any folder of review/ and reviews/,
 * which is where `shots` puts one. Without it the same folder's page from another run, whose name differs, and '' when there is none. */
export function reviewFor(doc, file) {
  const home = dirname(resolve(file)), all = (d) => { try { return readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join(d, e.name)); } catch { return []; } };
  let other = '';
  for (const d of new Set([home, dirname(home), join(home, doc.review), process.cwd(), ...['review', 'reviews'].flatMap((n) => [join(process.cwd(), n), ...all(join(process.cwd(), n))])])) for (const n of ['review.json', 'index.html']) {
    const f = join(d, n);
    try { const id = existsSync(f) && openReview(f).spec.review; if (id === doc.review) return f; if (id && earlier(doc.review, id)) other ||= f; } catch { /* not a review */ }
  }
  return other;
}
const EARLIER = 'it was made for an earlier run, and the pictures have changed since. Decide on the page there is now, or make that run\'s page again';
/* The same folder, other pictures: the end of the name says so (buildReview). */
const earlier = (a, b) => a !== b && /-[0-9a-f]{6}$/.test(a) && /-[0-9a-f]{6}$/.test(b) && a.slice(0, -7) === b.slice(0, -7);
export function readFeedback(files) {
  const lost = files.find((f) => !existsSync(f));
  if (lost) throw new Error(`no file or folder ${lost}`);
  const docs = files.flatMap((f) => (statSync(f).isDirectory() ? readdirSync(f).filter((n) => /\.feedback\.json$/i.test(n)).map((n) => join(f, n)) : [f])).map((f) => {
    let d;
    try { d = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { throw new Error(`${f}: ${e.message}`); }
    if (!d?.options && d?.data?.options) d = d.data;
    if (!isFeedback(d)) throw new Error(`${f}: not a feedback file from a review page`);
    return d;
  });
  if (!docs.length) throw new Error(`no feedback file in ${files.join(', ')}`);
  return docs;
}

const USAGE = `usage: ${ME} shots [folder | report]                    what a visual test runner left here
       ${ME} shots --git main [folder]            the pictures this branch changes
       ${ME} shots <before folder> <after folder>
       ${ME} shots apply <feedback.json...>       the accepted pictures into the project

The first three make one page to accept or reject each change on:
  --out f       its folder (review/shots)
  --runner r    ${Object.keys(RUNNERS).join(', ')} or git, when several left results
  --all         also the pictures that are the same
  --title t, --question q   the words at the top of the page
apply writes the accepted ones over the reference pictures, in this project only:
  --review r    the page's folder, or the page, when it isn't in review/ here
  --dry         say what it would write, write nothing
  --restore     also put back the rejected ones that are in the project already
Exit code 1: something could not be taken over, and it says what.
Guides: ${guide('connect/playwright.md')}, ${guide('connect/visual-tests.md')}`;
export async function findShots({ at = [], runner = '', base, out = '', cwd = process.cwd(), committed = false } = {}) {
  const root = projectRoot(cwd), missing = at.find((a) => !existsSync(a));
  if (missing) throw new Error(`no file or folder ${missing}`);
  const mine = resolve(out || '.');
  if (runner === 'git' || base !== undefined) { // not the pictures an earlier run of this put in its own folder
    const own = (p) => !!out && !relative(mine, p).startsWith('..') && !isAbsolute(relative(mine, p)) && existsSync(join(mine, 'review.json'));
    return readGit(root, base || '', { inside: at[0] ? slash(relative(root, realpathSync(at[0]))) : '', committed, skip: own });
  }
  if (at.length === 2) { if (!at.every((a) => statSync(a).isDirectory())) throw new Error('give two folders: before, then after'); return readFolders(at[0], at[1]); }
  const r = readRunner(at[0] || '.', { runner, root, cwd, skip: (p) => p === mine || existsSync(join(p, 'review.json')) });
  if (!r) throw new Error(`no visual test results ${at[0] ? `in ${at[0]}` : 'here'}${runner ? ` from ${runner}` : ''}. Run the tests first and point at their folder, or compare with a branch: --git main`);
  return r;
}
async function main(argv) {
  const args = [...argv], fail = (m, code = 1) => { console.error(m); process.exit(code); };
  const take = (f) => { const i = args.indexOf(f); if (i < 0) return undefined; const v = args[i + 1]; if (v === undefined || v.startsWith('--')) { if (f !== '--git') fail(`${f}: give it a value\n${USAGE}`, 2); args.splice(i, 1); return ''; } args.splice(i, 2); return v; }, flag = (f) => { const i = args.indexOf(f); if (i >= 0) args.splice(i, 1); return i >= 0; };
  if (flag('--help') || flag('-h')) return console.log(USAGE);
  const apply = args[0] === 'apply' && args.shift();
  if (apply) {
    const at = take('--review'), dry = flag('--dry'), restore = flag('--restore');
    if (!args.length || args.some((a) => a.startsWith('--'))) fail(USAGE, 2);
    const docs = readFeedback(args), found = at || reviewFor(docs[0], args[0]);
    if (!found) throw new Error(`which review is this feedback about? "${docs[0].review}" is not beside it or in review/ here. Add --review <its folder, or its page>, or run this in the project's folder`);
    const review = openReview(found);
    if (review.spec.set && !review.spec.shots) throw new Error(`this review was not made with "shots", so its files are found another way: ${ME} accept <its review.json> <the feedback file>`);
    const r = applyShots(docs, review, { dry, restore });
    for (const [f, how] of r.done) console.log(`  ${f}: ${dry && how !== 'already there' ? `would be ${how}` : how}`);
    for (const [f, why] of r.skipped) console.log(`  ${f}: left alone, ${why}`);
    for (const [f, why] of r.rejected) console.log(`  ${f}: rejected${why ? `, "${oneLine(why)}"` : ''}`);
    for (const [f, why] of r.open) console.log(`  ${f}: ${why}`);
    console.log(`${plural(r.done.length)} ${dry ? 'to take over' : 'taken over'}, ${r.rejected.length} rejected${restore ? ' and put back' : ''}, ${r.open.length} not decided${r.skipped.length ? `, ${r.skipped.length} left alone` : ''}.`);
    if (r.rejected.length && !restore) console.log('Rejected ones that are already in the project (a changed picture on this branch, a new one the runner wrote) stay as they are; --restore puts the old ones back.');
    return process.exit(r.skipped.length ? 1 : 0);
  }
  const out = take('--out') || 'review/shots', runner = take('--runner') || '', base = take('--git'), title = take('--title'), question = take('--question'), all = flag('--all'), root = projectRoot();
  const odd = args.find((a) => a.startsWith('--'));
  if (odd || args.length > 2) fail(odd ? `${odd}: not known\n${USAGE}` : USAGE, 2);
  const r = await settle(await findShots({ at: args, runner, base, out }), { root, all });
  console.log(`Found: ${r.name}`);
  for (const s of r.say) console.log(`note: ${s}`);
  if (!r.items.length) return console.log(`Nothing changed${r.same ? `: ${plural(r.same)} compared, all the same` : ''}. No page made.`);
  const b = buildReview(r, out, { title, question });
  for (const x of r.items) console.log(`  ${x.file}: ${x.what || 'changed'}${x.replaces ? '' : ' (its reference picture was not found, so it can\'t be taken over)'}`);
  if (b.left) console.log(`note: only the first ${b.spec.set.items.length} are on the page; ${b.left} more changed.`);
  const page = slash(relative(process.cwd(), b.page));
  console.log(`${plural(r.items.length)} to look at${r.same ? `, ${r.same} the same` : ''}: open ${page}${b.alone ? ' (one file, can be sent on by itself)' : ' (send its whole folder: the pictures are too large for one file)'}\nThen: ${ME} shots apply <the feedback file> --review ${word(relative(process.cwd(), resolve(out)) || '.')}${r.id === 'git' ? ' --restore\nThe accepted ones are on this branch already: that puts the rejected ones back.' : ''}`);
}
if (ran(import.meta.url)) await main(process.argv.slice(2)).catch((e) => { console.error(`error: ${e.message}`); process.exit(1); });

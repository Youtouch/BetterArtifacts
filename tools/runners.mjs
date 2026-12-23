// Where visual test runners leave the picture they expected and the one they got, read as one list of pairs for
// tools/shots.mjs. Each reader says which runner it is, and returns { pairs, say } or null when there is nothing of its own.
// A pair: { name, group, who, before, after, ref, note, isNew } where before and after are a file's path, bytes, or null,
// and ref is the runner's own reference picture, where an accepted one belongs ('' when that can't be told).
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, basename, extname, resolve, relative, isAbsolute } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { readPng, writePng, cropPng } from './png.mjs';

export const PICTURE = /\.(png|jpe?g|webp|gif|avif|svg)$/i;
export const slash = (p) => p.split('\\').join('/');
const SKIP = new Set(['node_modules', '.git', '.hg', '.svn', '.plastic', '.next', '.cache', 'Library', 'Temp', 'Logs', 'obj', 'Intermediate', 'DerivedDataCache', 'Binaries', '.venv', '__pycache__']);
/** Every file under a folder, without the folders that hold only what tools made. */
export function walk(dir, { skip = null, most = 300000 } = {}) {
  const out = [], todo = [dir];
  while (todo.length && out.length < most) {
    const d = todo.pop();
    let list = [];
    try { list = readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of list) {
      const p = join(d, e.name);
      if (e.isDirectory()) { if (!SKIP.has(e.name) && !skip?.(p, e.name)) todo.push(p); } else if (e.isFile()) out.push(p);
    }
  }
  return out.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}
const read = (p) => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
const json = (s) => { try { return JSON.parse(s); } catch { return null; } };
const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };
const when = (p) => { try { return statSync(p).mtimeMs; } catch { return 0; } };
const plain = (s) => String(s ?? '').replace(/\u001b\[[0-9;]*m/g, '');
const words = (s) => String(s).replace(/[-_]+/g, ' ').trim();
const parts = (p) => slash(p).split('/');
const underAny = (p, names) => parts(p).findLastIndex((x) => names.includes(x));

/** The files of a .zip as a Map of name to a function that gives its bytes (the kinds of zip Playwright writes). */
export function unzip(b) {
  const out = new Map();
  let e = b.length - 22;
  while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) return out;
  for (let i = b.readUInt32LE(e + 16), n = b.readUInt16LE(e + 10); n > 0 && i + 46 <= b.length && b.readUInt32LE(i) === 0x02014b50; n--) {
    const how = b.readUInt16LE(i + 10), size = b.readUInt32LE(i + 20), len = b.readUInt16LE(i + 28), at = b.readUInt32LE(i + 42), name = b.toString('utf8', i + 46, i + 46 + len);
    out.set(name, () => { const from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), d = b.subarray(from, from + size); return how ? inflateRawSync(d, { maxOutputLength: 512e6 }) : d; });
    i += 46 + len + b.readUInt16LE(i + 30) + b.readUInt16LE(i + 32);
  }
  return out;
}

/* A report made on another computer (a CI run) names files by where they were there: /home/runner/work/app/app/tests/a.png.
 * The same file here is the longest end of that path that fits under the project. */
export function relocate(p, root) {
  if (!p) return '';
  const there = existsSync(p) ? resolve(p) : '';
  if (there && slash(there).startsWith(`${slash(root)}/`)) return there;
  const seg = parts(p).filter((x) => x && !/^[a-z]:$/i.test(x));
  let best = '', deep = 0;
  for (let k = 0; k < seg.length; k++) {
    let d = root, n = 0;
    while (k + n < seg.length && existsSync(join(d, seg[k + n]))) d = join(d, seg[k + n++]);
    if (n > deep) { deep = n; best = join(root, ...seg.slice(k)); }
  }
  return there && !(best && existsSync(best)) ? there : best;
}

/* The runners copy the reference picture into their results, but few say where it came from. It is the picture in the project
 * with the same bytes; when several are the same, the one whose name fits best, and none when that is a guess. */
export function finder(root, skip) {
  let sizes = null;
  return (bytes, hints = []) => {
    if (!bytes) return '';
    if (!sizes) {
      sizes = new Map();
      const made = /^(test-results|playwright-report|blob-report|html_report|bitmaps_test|ActualImages~?|__diff_output__|__received_output__|actual|diff|difference|current|comparisons?)$/i;
      for (const f of walk(root, { skip: (p, name) => made.test(name) || skip?.(p) })) if (PICTURE.test(f)) { const n = statSync(f).size; (sizes.get(n) || sizes.set(n, []).get(n)).push(f); }
    }
    const same = (sizes.get(bytes.length) || []).filter((f) => readFileSync(f).equals(bytes));
    if (same.length < 2) return same[0] || '';
    const low = hints.filter(Boolean).map((h) => String(h).toLowerCase().replace(/[^a-z0-9]+/g, '-')).filter(Boolean);
    const score = (f) => { const s = slash(relative(root, f)).toLowerCase().replace(/[^a-z0-9]+/g, '-'); return low.reduce((n, h, i) => n + (s.includes(h) ? 2 ** (low.length - i) : 0), 0); };
    const ranked = same.map((f) => [score(f), f]).sort((a, b) => b[0] - a[0]);
    return ranked[0][0] > ranked[1][0] ? ranked[0][1] : '';
  };
}

/* Playwright. Its JSON report says where each reference picture lives; the HTML report, the blob report and the bare
 * test-results folder don't, so there it is found by its bytes. Names and paths as Playwright 1.66 writes them
 * (packages/playwright/src/matchers/toMatchSnapshot.ts); a new screenshot is told from "A snapshot doesn't exist at <path>". */
const MISSING = /A snapshot doesn't exist at (.+?)(?:, writing actual|, matchers using|\.?\s*(?:\n|$))|^(?:Error: )?(\S.*?) is missing in snapshots/m;
const PART = /^(.*?)-?(expected|actual|diff|previous)(\.\w+)?$/;
function fromTests(tests, { root, find, known }) {
  const pairs = [];
  let flaky = 0;
  for (const t of tests) {
    const got = new Map(), missing = [];
    for (const r of t.results) {
      for (const e of r.errors) { const m = MISSING.exec(plain(e)); if (m) missing.push((m[1] || m[2]).trim()); }
      for (const a of r.attachments) {
        const m = PART.exec(a.name || '');
        if (!m || !PICTURE.test(a.name + (m[3] ? '' : extname(a.path || ''))) || (!a.path && !a.bytes)) continue;
        (got.get(m[1]) || got.set(m[1], {}).get(m[1]))[m[2]] = a;
      }
    }
    const passed = t.results.at(-1)?.status === 'passed';
    for (const [name, x] of got) {
      if (!x.actual) continue;
      const base = basename(name).toLowerCase(), gone = x.expected?.path && missing.includes(x.expected.path) ? x.expected.path : missing.find((p) => basename(p).toLowerCase().startsWith(base));
      if (passed && !gone) { flaky++; continue; } // it matched on a later try
      const after = x.actual.bytes || (isFile(x.actual.path) ? x.actual.path : '');
      if (!after) continue;
      const copy = x.actual.path ? x.actual.path.replace(/-actual(\.\w+)$/, '-expected$1') : ''; // what it was compared with, kept beside it
      const before = gone ? null : copy !== x.actual.path && isFile(copy) ? copy : x.expected?.bytes || (x.expected?.path && isFile(x.expected.path) ? x.expected.path : null);
      let ref = gone ? relocate(gone, root) : known && x.expected?.path ? relocate(x.expected.path, root) : '';
      if (!ref) ref = find(before ? (typeof before === 'string' ? readFileSync(before) : before) : typeof after === 'string' ? readFileSync(after) : after, [t.project && `${basename(name)}-${t.project}`, basename(name), t.file && `${basename(t.file)}-snapshots`, t.project]);
      pairs.push({ name: words(name), group: t.file || '', who: t.project || '', before, after, ref, isNew: !!gone, note: t.titles.join(' › ') });
    }
  }
  return { pairs, say: flaky ? [`${flaky} screenshot${flaky > 1 ? 's' : ''} matched on a later try, so ${flaky > 1 ? 'they are' : 'it is'} left out.`] : [] };
}
function playwrightJson(file, ctx) {
  const j = json(read(file));
  if (!Array.isArray(j?.suites) || !j.config?.rootDir) return null;
  const tests = [], here = (p) => (!p ? '' : isFile(p) ? p : [ctx.dir, dirname(file), ctx.root].map((d) => relocate(p, d)).find((x) => x && isFile(x)) || p);
  const go = (s, titles) => {
    for (const x of s.specs || []) for (const t of x.tests || []) tests.push({ file: x.file, titles: [...titles, x.title], project: t.projectName, results: (t.results || []).map((r) => ({ status: r.status, errors: (r.errors || []).map((e) => e.message), attachments: (r.attachments || []).map((a) => ({ ...a, path: a.name?.includes('-expected') ? a.path : here(a.path), ...(a.body && !a.path ? { bytes: Buffer.from(a.body, 'base64') } : {}) })) })) });
    for (const c of s.suites || []) go(c, c.title && c.title !== c.file ? [...titles, c.title] : titles);
  };
  j.suites.forEach((s) => go(s, []));
  const r = fromTests(tests, { ...ctx, known: true });
  if (!r.pairs.length && tests.some((t) => t.results.some((x) => x.attachments.some((a) => /-actual\.\w+$/.test(a.name))) && t.results.at(-1)?.status !== 'passed')) return null; // its pictures aren't here
  return r;
}
function playwrightHtml(file, ctx) {
  const m = [...read(file).matchAll(/data:application\/zip;base64,([A-Za-z0-9+/=]+)/g)].at(-1);
  if (!m) return null;
  const tests = [], z = unzip(Buffer.from(m[1], 'base64'));
  for (const [name, get] of z) {
    if (name === 'report.json') continue;
    for (const t of json(get().toString('utf8'))?.tests || []) {
      const errs = (s) => (s || []).flatMap((x) => [x.error, ...errs(x.steps)]).filter(Boolean);
      tests.push({ file: t.location?.file, titles: [...(t.path || []), t.title], project: t.projectName, results: (t.results || []).map((r) => ({ status: r.status || (t.ok || t.outcome === 'flaky' ? 'passed' : 'failed'), errors: [...(r.errors || []).map((e) => e.message || e), ...errs(r.steps)], attachments: (r.attachments || []).map((a) => ({ name: a.name, path: a.path ? join(dirname(file), a.path) : '' })) })) });
    }
  }
  return tests.length ? fromTests(tests, ctx) : null;
}
function playwrightBlob(files, ctx) {
  const by = new Map();
  for (const f of files) {
    const z = unzip(readFileSync(f)), log = z.get('report.jsonl');
    if (!log) continue;
    for (const line of log().toString('utf8').split('\n')) {
      const { method, params: p } = json(line) || {};
      if (method === 'onProject') {
        const go = (e, titles, project) => { if (e.testId) by.set(e.testId, { file: e.location?.file, titles: [...titles, e.title], project, results: [] }); for (const c of e.entries || []) go(c, e.title && e.title !== e.location?.file ? [...titles, e.title] : titles, project); };
        for (const s of p.project.suites || []) go(s, [], p.project.name);
      }
      const t = by.get(p?.testId || p?.test?.testId);
      if (!t) continue;
      const id = p.resultId || p.result?.id, r = id && (t.results.find((x) => x.id === id) || (t.results.push({ id, errors: [], attachments: [] }), t.results.at(-1)));
      if (method === 'onAttach') r.attachments.push(...(p.attachments || []).map((a) => ({ name: a.name, bytes: a.path && PICTURE.test(a.path) ? z.get(a.path)?.() : null })));
      if (method === 'onTestEnd') { r.status = p.result.status; r.errors.push(...(p.result.errors || []).map((e) => e.message)); r.attachments.push(...(p.result.attachments || []).map((a) => ({ name: a.name, bytes: a.path && PICTURE.test(a.path) ? z.get(a.path)?.() : null }))); }
    }
  }
  return by.size ? fromTests([...by.values()], ctx) : null;
}
function playwrightFolder(files, ctx) {
  const dirs = new Map();
  for (const f of files) {
    if (!/-actual\.(png|jpe?g|webp)$/i.test(f)) continue;
    let d = dirname(f); // the test's own folder is the one with the report of the error; a named screenshot can sit deeper
    for (let u = d; u.length > ctx.dir.length; u = dirname(u)) if (existsSync(join(u, 'error-context.md'))) { d = u; break; }
    const made = f.replace(/-actual(\.\w+)$/, '-expected$1');
    if (!existsSync(made) && !existsSync(join(d, 'error-context.md'))) continue;
    (dirs.get(d) || dirs.set(d, []).get(d)).push(f);
  }
  const tests = [];
  for (const [d, list] of dirs) {
    const name = basename(d), tries = /^(.*)-retry(\d+)$/.exec(name), later = [...dirs.keys()].some((x) => { const m = /^(.*)-retry(\d+)$/.exec(basename(x)); return m && m[1] === (tries?.[1] || name) && +m[2] > +(tries?.[2] || 0) && dirname(x) === dirname(d); });
    if (later) continue;
    const text = read(join(d, 'error-context.md')), at = /^- Location: (.+?):\d+:\d+/m.exec(text)?.[1] || '', title = /^- Name: (.+)$/m.exec(text)?.[1]?.split(' >> ') || [words(tries?.[1] || name)];
    if (title[0] && at.endsWith(title[0])) title.shift();
    tests.push({ file: at, titles: title, project: '', hint: tries?.[1] || name, results: [{ status: 'failed', errors: text.split('```'), attachments: list.map((f) => ({ name: slash(relative(d, f)), path: f })) }] });
  }
  if (!tests.length) return null;
  // the folder's name ends in the project's; with the test's own name that is the hint for finding the reference
  const r = { pairs: [], say: [] };
  for (const t of tests) {
    const x = fromTests([t], { ...ctx, find: (b, h) => ctx.find(b, [...h, ...t.hint.split('-').slice(-2).reverse()]) });
    r.pairs.push(...x.pairs.map((p) => {
      if (!/-snapshots\//.test(slash(p.ref))) return { ...p, who: '' };
      const stem = basename(p.ref, extname(p.ref)), said = basename(p.name).replace(/ /g, '-');
      // a long name is cut in the middle here, around five letters of a hash; the reference has it whole
      const end = stem.startsWith(said) ? '' : /-[0-9a-f]{5}-(.+)$/.exec(said)?.[1], cut = end ? stem.lastIndexOf(end) : -1, at = cut < 0 ? said.length : cut + end.length;
      return { ...p, ...(cut < 0 ? {} : { name: p.name.slice(0, p.name.lastIndexOf('/') + 1) + words(stem.slice(0, at)) }), who: stem.slice(at + 1).replace(/-?(linux|darwin|win32)$/, '') };
    }));
  }
  return r;
}
function playwright(files, ctx) {
  const actual = Math.max(0, ...files.filter((f) => /-actual\.\w+$/.test(f)).map(when)), fresh = (f) => when(f) > actual - 60000;
  for (const f of files.filter((x) => /\.json$/i.test(x) && /(result|report|playwright|test)/i.test(basename(x)) && statSync(x).size < 2e8)) if (/"rootDir"/.test(read(f)) && fresh(f)) { const r = playwrightJson(f, ctx); if (r) return r; }
  for (const f of files.filter((x) => /(^|[\\/])index\.html$/i.test(x))) if (/playwrightReportBase64/.test(read(f)) && fresh(f)) { const r = playwrightHtml(f, ctx); if (r) return r; }
  const zips = files.filter((x) => /\.zip$/i.test(x) && /report/i.test(basename(x)));
  return playwrightFolder(files, ctx) || (zips.length ? playwrightBlob(zips, ctx) : null);
}

/* BackstopJS: html_report/config.js and json_report/jsonReport.json list each pair with paths from the report's own folder
 * (core/command/report.js); an approved picture is copied over the reference with the same file name (core/command/approve.js). */
function backstop(files, ctx) {
  const list = files.filter((f) => /(^|[\\/])(jsonReport\.json|html_report[\\/]config\.js)$/.test(f)).sort((a, b) => when(b) - when(a));
  for (const f of list) {
    const t = read(f), j = json(t.replace(/^\s*report\(/, '').replace(/\);?\s*$/, ''));
    if (!Array.isArray(j?.tests)) continue;
    const at = (p) => (p ? resolve(dirname(f), p) : ''), pairs = [], lost = [];
    for (const { pair: p, status } of j.tests) {
      if (status === 'pass' || !p) continue;
      const after = at(p.test), ref = at(p.reference);
      if (!isFile(after)) { lost.push(p.label || p.fileName); continue; }
      pairs.push({ name: p.label || p.fileName, group: p.selector && p.selector !== 'document' && p.selector !== 'viewport' ? p.selector : '', who: p.viewportLabel || '', before: isFile(ref) ? ref : null, after, ref, isNew: !isFile(ref), note: '' });
    }
    return { pairs, say: lost.length ? [`BackstopJS took no picture of ${lost.slice(0, 5).join(', ')}: see its own report.`] : [] };
  }
  return null;
}

/* jest-image-snapshot, and what is built on it: the Storybook test runner's recipe and Cypress Image Snapshot. A failed
 * one leaves <name>-diff.png in __diff_output__, three pictures in one: the reference, the difference, the new one. With
 * storeReceivedOnFailure the new one is also in __received_output__; without, it is cut out of the three
 * (src/diff-snapshot.js, composeDiff). */
export function thirdPicture(three, ref) {
  const c = readPng(three), r = readPng(ref);
  if (!c || !r) return null;
  const across = c.w % 3 === 0 && c.w / 3 >= r.w && c.h >= r.h, down = c.h % 3 === 0 && c.h / 3 >= r.h && c.w >= r.w;
  const fits = (x, y) => { for (const [i, j] of [[0, 0], [r.w - 1, r.h - 1], [r.w >> 1, r.h >> 1], [0, r.h >> 1]]) if (c.data.readUInt32LE(((y + j) * c.w + x + i) * 4) !== r.data.readUInt32LE((j * r.w + i) * 4)) return false; return true; };
  if (!(across || down) || !fits(0, 0)) return null; // only the difference was stored (onlyDiff), or it isn't ours to read
  const w = across ? c.w / 3 : c.w, h = across ? c.h : c.h / 3;
  let p = cropPng(c, across ? 2 * w : 0, across ? 0 : 2 * h, w, h);
  // a smaller picture was filled up to the size of the other one: see-through black, after one row or column of nothing
  const fill = (x, y) => { const i = (y * p.w + x) * 4; return !p.data[i] && !p.data[i + 1] && !p.data[i + 2] && (p.data[i + 3] === 64 || !p.data[i + 3]); };
  let nw = w, nh = h;
  if (w > r.w || h > r.h || (w === r.w && h === r.h && (fill(w - 1, 0) || fill(0, h - 1)))) {
    while (nw > 1 && Array.from({ length: h }, (_, y) => y).every((y) => fill(nw - 1, y))) nw--;
    while (nh > 1 && Array.from({ length: nw }, (_, x) => x).every((x) => fill(x, nh - 1))) nh--;
  }
  if (nw !== w || nh !== h) p = cropPng(p, 0, 0, nw, nh);
  return writePng(p);
}
function jestLike(files, ctx) {
  const diffs = files.filter((f) => underAny(f, ['__diff_output__']) >= 0 && /[-.]diff\.png$/i.test(f)), pairs = [], lost = [];
  if (!diffs.length) return null;
  for (const f of diffs) {
    const seg = parts(f), i = underAny(f, ['__diff_output__']), home = seg.slice(0, i).join('/'), rest = seg.slice(i + 1).join('/').replace(/[-.]diff\.png$/i, '');
    let ref = [`${rest}.png`, `${rest}.snap.png`, `${rest}-snap.png`].map((x) => join(home, x)).find(isFile);
    if (!ref) ref = files.filter((x) => PICTURE.test(x) && !/__(diff|received)_output__/.test(x) && basename(x).replace(/[-.]snap(?=\.png$)|\.png$/g, '') === basename(rest).replace(/-snap$/, '')).find((x, n, all) => all.length === 1) || '';
    const kept = [join(home, '__received_output__', `${rest}-received.png`)].find(isFile);
    const after = kept || (ref && thirdPicture(readFileSync(f), readFileSync(ref)));
    if (!after) { lost.push(basename(rest)); continue; }
    const spec = /[\\/]snapshots[\\/](.+)$/.exec(home)?.[1] || '';
    pairs.push({ name: words(basename(rest).replace(/-snap$/, '').replace(/-\d+$/, '').replace(/^(.+?)-(test|spec|stories)-[jt]sx?-/, '')), group: spec || (/^(.+?)-(test|spec|stories)-([jt]sx?)-/.exec(basename(rest)) || []).slice(1, 4).join('.'), who: '', before: ref || null, after, ref: ref || '', isNew: !ref, note: '' });
  }
  return { pairs, say: lost.length ? [`${lost.length} of them (${lost.slice(0, 3).join(', ')}) left only a difference: set storeReceivedOnFailure: true for toMatchImageSnapshot, and the new picture is kept too.`] : [] };
}
const jestName = (files) => (files.some((f) => /[\\/]\.storybook[\\/]test-runner\.\w+$/.test(f)) ? 'Storybook test runner' : files.some((f) => /[\\/]cypress[\\/].*__diff_output__/.test(f)) ? 'Cypress Image Snapshot' : 'jest-image-snapshot');

/* reg-cli and reg-suit: reg.json lists what failed, what is new and what is gone. reg-suit keeps its references in a bucket
 * under the commit (.reg/expected is a copy), so there is no file to put an accepted one in. */
function reg(files, ctx) {
  for (const f of files.filter((x) => /\.json$/i.test(x) && statSync(x).size < 5e7)) {
    const t = read(f);
    if (!t.includes('"failedItems"')) continue;
    const j = json(t);
    if (!Array.isArray(j?.failedItems) || !j.actualDir) continue;
    const at = (d) => [dirname(f), ctx.cwd, ctx.root].map((x) => resolve(x, d)).find(existsSync), a = at(j.expectedDir), b = at(j.actualDir), suite = underAny(f, ['.reg']) >= 0 || underAny(j.expectedDir, ['.reg']) >= 0;
    if (!a && !b) continue;
    const pic = (d, n) => (d && isFile(join(d, n)) ? join(d, n) : null), one = (n) => ({ name: words(basename(n).replace(/\.\w+$/, '')), group: words(dirname(n).replace(/^\.$/, '')), who: '', before: pic(a, n), after: pic(b, n), ref: suite || !a ? '' : join(a, n), note: '' });
    return { pairs: [...j.failedItems, ...(j.newItems || []), ...(j.deletedItems || [])].filter((n) => PICTURE.test(n)).map(one).map((x) => ({ ...x, isNew: !x.before })),
      say: suite ? ['reg-suit keeps the reference pictures in its own storage, by commit: merging the pull request is what accepts them.'] : [] };
  }
  return null;
}

/* Runners that keep three folders side by side, the same names in each. A picture with a difference failed; the other
 * folder may hold ones that passed. */
const THREE = [
  { name: 'cypress-image-diff', dir: 'cypress-image-diff-screenshots', before: 'baseline', after: 'comparison', diff: 'diff' },
  { name: 'cypress-visual-regression', dir: 'snapshots', before: 'base', after: 'actual', diff: 'diff' },
  { name: 'Loki', dir: '.loki', before: 'reference', after: 'current', diff: 'difference' },
];
function three(x) {
  return (files, ctx) => {
    const hit = (f) => { const s = parts(f), i = s.findLastIndex((n, k) => n === x.dir && [x.before, x.after, x.diff].includes(s[k + 1])); return i < 0 ? null : { home: s.slice(0, i + 1).join('/'), which: s[i + 1], rest: s.slice(i + 2).join('/') }; };
    const list = files.filter((f) => PICTURE.test(f)).map((f) => ({ f, ...hit(f) })).filter((h) => h.home), of = (w) => list.filter((h) => h.which === w);
    if (!of(x.after).length) return null;
    const failed = new Set(of(x.diff).map((h) => basename(h.rest).replace(/ \(attempt \d+\)/, ''))), pairs = [];
    for (const a of of(x.after)) {
      const n = basename(a.rest);
      if (/ \(attempt \d+\)/.test(n)) continue;
      // the actual pictures may sit under the spec's file name, the reference under its whole path
      const b = of(x.before).find((h) => h.home === a.home && h.rest === a.rest) || of(x.before).filter((h) => h.home === a.home && (h.rest.endsWith(`/${a.rest}`) || basename(h.rest) === n)).find((h, i, all) => all.length === 1);
      if (b && failed.size && !failed.has(n)) continue;
      pairs.push({ name: words(n.replace(/\.\w+$/, '')), group: dirname(b?.rest || a.rest).replace(/^\.$/, ''), who: '', before: b?.f || null, after: a.f, ref: b?.f || join(a.home, x.before, a.rest), isNew: !b, note: '' });
    }
    return { pairs, say: [] };
  };
}

/* Unity's Graphics Test Framework (com.unity.testframework.graphics): Assets/ActualImages/<color space>/<platform>/<API>/…/<test>.png,
 * with <test>.expected.png and <test>.diff.png beside it when it failed; ActualImages~ in batch mode since 9.0. "Accept Result"
 * puts it at the same place under Assets/ReferenceImages, also when the shared picture in ReferenceImagesBase was used. */
function unity(files, ctx) {
  const mine = files.filter((f) => underAny(f, ['ActualImages', 'ActualImages~']) >= 0 && /\.png$/i.test(f)), refs = files.filter((f) => /[\\/]ReferenceImages(Base)?[\\/]/.test(f) && /\.(png|exr)$/i.test(f));
  if (!mine.length) return null;
  const pairs = [], has = new Set(mine);
  for (const f of mine) {
    if (/\.(diff|expected)\.png$/i.test(f)) continue;
    const s = parts(f), i = underAny(f, ['ActualImages', 'ActualImages~']), rel = s.slice(i + 1).join('/'), stem = f.replace(/\.png$/i, ''), ref = join(s.slice(0, i).join('/') || '/', 'ReferenceImages', rel);
    const said = [`${stem}.expected.png`, `${stem}.diff.png`].filter((x) => has.has(x)), named = refs.filter((r) => basename(r).replace(/\.\w+$/, '') === basename(stem));
    if (!said.length && named.length) continue; // passed, and kept because "Always Save Results" is on
    const before = isFile(ref) ? ref : has.has(`${stem}.expected.png`) ? `${stem}.expected.png` : null;
    const where = dirname(rel);
    pairs.push({ name: words(basename(stem)), group: where === '.' ? '' : where.split('/').join(', '), who: '', before, after: f, ref, isNew: !before, note: '' });
  }
  return { pairs, say: pairs.some((p) => p.isNew && refs.some((r) => /\.exr$/i.test(r))) ? ['Reference pictures in .exr can\'t be shown, so those look new.'] : [] };
}

/* Unreal's screenshot tests: Saved/Automation/Comparisons, a folder per picture with a JSON of an FImageComparisonResult.
 * Its fields are documented (dev.epicgames.com, FImageComparisonResult); the names' case is read either way. ApprovedFilePath is the
 * ground truth it was compared with, from the project's folder; IdealApprovedFolderPath is where a new one belongs. */
function unreal(files, ctx) {
  const mine = files.filter((f) => /[\\/]Automation[\\/]/i.test(f)), pairs = [];
  let reports = 0;
  for (const f of mine.filter((x) => /\.json$/i.test(x) && statSync(x).size < 2e6)) {
    const t = read(f).replace(/^\ufeff/, '');
    if (!/idealApprovedFolderPath/i.test(t)) continue;
    const j = json(t);
    if (!j) continue;
    reports++;
    const o = Object.fromEntries(Object.entries(j).map(([k, v]) => [k.toLowerCase(), v])), beside = (n) => (n && [join(dirname(f), n), join(dirname(f), basename(slash(n)))].find(isFile)) || null;
    const s = parts(f), project = s.slice(0, s.findLastIndex((x) => x.toLowerCase() === 'saved')).join('/') || ctx.root, inProject = (p) => { if (!p) return ''; const x = slash(p); return isAbsolute(p) || /^[a-z]:/i.test(x) ? relocate(x, project) : resolve(project, x); };
    const after = beside(o.reportincomingfilepath) || [inProject(o.incomingfilepath)].find(isFile) || null;
    if (!after) continue;
    const truth = inProject(o.approvedfilepath), before = beside(o.reportapprovedfilepath) || (truth && isFile(truth) ? truth : null), limit = o.tolerance && Object.fromEntries(Object.entries(o.tolerance).map(([k, v]) => [k.toLowerCase(), v]));
    if (before && !String(o.errormessage?.text ?? o.errormessage ?? '') && limit && o.globaldifference <= limit.maximumglobalerror && o.maxlocaldifference <= limit.maximumlocalerror) continue; // inside its own tolerance
    const at = s.findLastIndex((x) => x.toLowerCase() === 'comparisons'), named = String(o.screenshotpath || '') || s.slice(at + 1, -1).join('/');
    pairs.push({ name: words(basename(slash(named)) || 'screenshot'), group: dirname(slash(named)).replace(/^\.$/, ''), who: [o.sourceplatform, o.sourcerhi].filter(Boolean).join(' '), before, after, ref: truth && before ? truth : o.idealapprovedfolderpath ? join(inProject(o.idealapprovedfolderpath), basename(slash(o.incomingfilepath || after))) : '', isNew: !before, note: '' });
  }
  if (!reports) for (const f of mine.filter((x) => /[\\/]incoming\.png$/i.test(x))) { // no report beside it: the pictures by their names in the viewer
    const near = mine.filter((x) => dirname(x) === dirname(f)), before = near.find((x) => /[\\/]approved\.png$/i.test(x)) || null, s = parts(f), at = s.findLastIndex((x) => x.toLowerCase() === 'comparisons');
    pairs.push({ name: words(s.at(-3) || 'screenshot'), group: s.slice(at + 1, -3).join('/'), who: s.at(-2), before, after: f, ref: before ? ctx.find(readFileSync(before), [s.at(-3), s.at(-2)]) : '', isNew: !before, note: '' });
  }
  return pairs.length || reports ? { pairs, say: [] } : null;
}

export const RUNNERS = {
  playwright: { name: 'Playwright', read: playwright },
  backstop: { name: 'BackstopJS', read: backstop },
  jest: { name: jestName, read: jestLike },
  cypress: { name: 'cypress-image-diff', read: three(THREE[0]) },
  'cypress-regression': { name: 'cypress-visual-regression', read: three(THREE[1]) },
  loki: { name: 'Loki', read: three(THREE[2]) },
  unity: { name: 'Unity Graphics Test Framework', read: unity },
  unreal: { name: 'Unreal screenshot tests', read: unreal },
  reg: { name: 'reg-cli', read: reg },
};
/** What the runners left in a folder (or the one report given): the first runner with anything to show, or the one asked for. */
export function readRunner(at, { runner = '', root, cwd = process.cwd(), skip } = {}) {
  const dir = statSync(at).isFile() ? dirname(resolve(at)) : resolve(at), files = statSync(at).isFile() ? [resolve(at)] : walk(dir, { skip });
  if (runner && !RUNNERS[runner]) throw new Error(`no runner "${runner}": there is ${Object.keys(RUNNERS).join(', ')}, git`);
  const ctx = { dir, root, cwd, find: finder(root, skip) }, found = [];
  let broken = '';
  for (const [id, r] of Object.entries(RUNNERS)) {
    if (runner && id !== runner) continue;
    let x = null;
    try { x = r.read(files, ctx); } catch (e) { broken ||= `${typeof r.name === 'function' ? r.name(files) : r.name} left results here that can't be read, cut short or from a version this doesn't know (${e.message})`; }
    if (x) found.push({ id, name: typeof r.name === 'function' ? r.name(files) : r.name, ...x });
  }
  const best = found.find((x) => x.pairs.length) || found[0];
  if (broken && !best?.pairs.length) throw new Error(broken);
  if (!best) return null;
  const more = found.filter((x) => x !== best && x.pairs.length);
  if (more.length) best.say.push(`${more.map((x) => x.name).join(', ')} left pictures here too; to see those: --runner ${more[0].id} (in the action, runner: ${more[0].id}).`);
  return best;
}

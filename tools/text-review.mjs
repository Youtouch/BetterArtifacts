#!/usr/bin/env node
// Text reviews: Markdown and text files read, commented on, struck and rewritten on the page, and the edits written back into the files.
//   node tools/text-review.mjs <file.md | folder>... --out reviews/plan      makes review.json and index.html
// review.mjs uses the rest: it reads the files a review.json names into the page (withText), and `apply` writes what they changed (applyText).
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { inside } from './config-edit.mjs';
import { ME, ran, word } from './say.mjs';
import { idFrom } from './text.mjs';
import { feedbackDoc, oneLine, passageWhat } from './rounds.mjs';

const here = dirname(fileURLToPath(import.meta.url));
// The page's own code finds the words here too, so a file is read the same way on both ends.
const core = /\/\*<text>\*\/([\s\S]*?)\/\*<\/text>\*\//.exec(readFileSync(join(here, '..', 'kit', 'review-kit.js'), 'utf8'))[1];
export const { textOf, mdLines, mdTree, textHash, lineAt, findPassage, textEdits } = new Function(`${core}\nreturn { textOf, mdLines, mdTree, textHash, lineAt, findPassage, textEdits };`)();

export const TEXT = /\.(md|markdown|mdown|mkd|mdx|mdc|txt|text|rst|adoc|org)$/i;
const PICS = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml' };
const slash = (p) => p.split('\\').join('/'), short = (p) => slash(relative(process.cwd(), p)) || '.';
const isFile = (p) => !!statSync(p, { throwIfNoEntry: false })?.isFile();
const isEdit = (m) => ['strike', 'replace', 'insert'].includes(m?.kind);
const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Where a file that a review.json names is: from the folder you are in, or from a folder above the review.json. "path" says it outright, for one outside the project. */
export function findText(it, src, cwd = process.cwd()) {
  if (it.path) { const p = resolve(cwd, String(it.path).replace(/^~(?=[\\/])/, homedir())); return isFile(p) ? { file: p, outside: !inside(cwd, p) } : null; }
  const f = String(it.file || '');
  if (!f || isAbsolute(f) || /^[a-z]:/i.test(f)) return null;
  for (let d = cwd, up = src ? dirname(resolve(src)) : '', n = 0; d && n < 12; n++) {
    const p = resolve(d, f);
    if (isFile(p) && inside(d, p)) return { file: p, outside: false };
    if (n && (existsSync(join(d, '.git')) || dirname(d) === d)) break;
    d = n ? dirname(d) : up;
  }
  return null;
}
const listOf = (t) => (Array.isArray(t) ? t : typeof t === 'string' ? [t] : Array.isArray(t?.files) ? t.files : t && typeof t === 'object' ? [t] : []).map((x) => (typeof x === 'string' ? { file: x } : { ...x, ...(x.file || !x.path ? {} : { file: basename(String(x.path)) }) }));
/** A text as it is in the file, and as the page reads it: one kind of line end, no mark in front. */
function readUtf8(file) {
  const b = readFileSync(file), raw = b.toString('utf8');
  if (!Buffer.from(raw).equals(b)) throw new Error('not saved as UTF-8');
  return raw;
}
const copyOf = (src, round, f) => join(dirname(resolve(src)), `text.r${round}`, f.id + (extname(f.file) || '.md'));

/**
 * "text": "docs/spec.md", a list of files, or { "files": [{ "file", "label", "path" }] }: each one is read into the page. A build keeps a
 * copy of what was reviewed in text.r<round> beside the review.json; the next round shows what changed since.
 * kept: a round that is over, shown from its copy.
 */
export function withText(spec, src, { kept = false, save = false, cwd = process.cwd() } = {}) {
  if (!spec?.text) return spec;
  const round = +spec.round || 1, files = [];
  const said = textOf({ text: listOf(spec.text) }).text.files, list = listOf(spec.text);
  if (!said.length) throw new Error('text: name at least one file, like "text": "docs/spec.md"');
  let room = 8e6;
  for (const [i, f] of said.entries()) {
    const it = list[i], copy = copyOf(src, round, f), before = copyOf(src, round - 1, f);
    let body = typeof it.body === 'string' ? it.body : null, at = null;
    if (body == null) {
      if (!TEXT.test(f.file)) throw new Error(`text: ${f.file}: a text review reads .md, .markdown, .mdx, .txt, .rst, .adoc and .org files`);
      at = findText(it, src, cwd);
      const from = kept && isFile(copy) ? copy : at?.file || (isFile(copy) ? copy : '');
      if (!from) throw new Error(`text: no file ${it.path || f.file} here or beside ${basename(src)}`);
      if (from === copy && !kept) console.log(`note: ${f.file} is gone; the page shows the copy kept from round ${round}`);
      if (at?.outside && save) console.log(`note: ${f.file} is read from ${at.file}, outside this folder`);
      try { body = mdLines(readUtf8(from)); } catch (e) { throw new Error(`text: ${f.file}: ${e.message}`); }
    }
    const { path, ...rest } = it, images = {}; // where it is on this computer stays here
    if (at && !f.plain) for (const x of mdTree(body, false).leaves) {
      const ext = x.img && !/^[a-z][\w+.-]*:|^\/\//i.test(x.img) ? extname(x.img.split(/[?#]/)[0]).slice(1).toLowerCase() : '';
      if (!PICS[ext] || images[x.img]) continue;
      let p; try { p = resolve(dirname(at.file), decodeURIComponent(x.img.split(/[?#]/)[0])); } catch { continue; }
      if (!isFile(p) || !inside(at.outside ? dirname(at.file) : cwd, p)) continue;
      const size = statSync(p).size;
      if (size > 3e6 || size > room) { console.log(`note: ${f.file}: the picture ${x.img} is left out, it is too big for the page`); continue; }
      room -= size; images[x.img] = `data:${PICS[ext]};base64,${readFileSync(p).toString('base64')}`;
    }
    const was = typeof it.was === 'string' ? it.was : round > 1 && isFile(before) ? mdLines(readFileSync(before, 'utf8')) : null;
    if (save && it.body == null) { mkdirSync(dirname(copy), { recursive: true }); writeFileSync(copy, body); }
    files.push({ ...rest, id: f.id, file: f.file, body, ...(was != null ? { was } : {}), ...(Object.keys(images).length ? { images } : {}) });
  }
  return { ...spec, text: { files } };
}

/** Every mark on a text in a feedback document: [{ ref, m }]. */
export const passages = (fb) => Object.entries(feedbackDoc(fb)?.options || {}).flatMap(([id, f]) => (f?.marks || []).filter((m) => m?.passage && typeof m.passage.file === 'string' && typeof m.passage.quote === 'string').map((m) => ({ ref: `${id}#${m.n}`, m })));
const WHY = {
  gone: () => 'those words are not in the file any more: see what became of them, and do it by hand',
  done: () => 'in the file already',
  unsure: () => 'the same words are in more than one place, and what was around them changed: do it by hand',
  overlap: (x) => `on the same words as ${x.with}: one of the two, by hand`,
};
// A file like these can hold what a tool runs or obeys: only when the review itself is about it, never on a feedback file's word.
const OBEYED = /(^|\/)\.[^.\/][^\/]*(\/|$)|(^|\/)node_modules\/|(^|\/)(CLAUDE|AGENTS|GEMINI)[^\/]*\.md$/i;

/**
 * Writes their strikes, replacements and additions into the files, exactly as they wrote them. Each is found by its words and what is around
 * them, also when the file changed since; one that can't be placed for sure is left, and says why. Notes are never written: they are for you.
 */
export function applyText(fb, { root = process.cwd(), dry = false, spec = null, src = '', skip = [], outside = false } = {}) {
  const doc = feedbackDoc(fb), all = passages(doc), applied = [], skipped = [], notes = [], files = [], byFile = new Map();
  if (!all.length) return { applied, skipped, notes, files };
  const said = spec?.text ? new Map(textOf({ text: listOf(spec.text) }).text.files.map((f, i) => [f.file, listOf(spec.text)[i]])) : null;
  for (const x of all) byFile.set(x.m.passage.file, [...(byFile.get(x.m.passage.file) || []), x]);
  for (const [name, list] of byFile) {
    const no = (why, l = list.filter((x) => isEdit(x.m) && !x.m.resolved)) => { for (const x of l) skipped.push({ ref: x.ref, file: name, what: passageWhat(x.m, false), why }); };
    const it = said ? said.get(name) : { file: name }, f = { file: name, at: '', same: null };
    files.push(f);
    let raw = null, why = '';
    if (!it) why = 'the review has no such file, so this did not come from the page: left alone';
    else if (typeof it.body === 'string') why = 'the review holds this text itself: change it where it comes from';
    else if (!TEXT.test(name) || (it.path && !TEXT.test(it.path))) why = 'not a Markdown or text file: change it by hand';
    else if (!said && OBEYED.test(slash(name))) why = 'a file that tools obey, and no review.json here says it was asked about: name it with --review';
    else {
      const at = findText(it, src, root);
      if (!at) why = `no file ${it.path || name} here`;
      else if (/(^|\/)(\.git|node_modules)\//.test(slash(at.file))) why = 'not a place this writes to';
      else { f.at = at.file; try { raw = readUtf8(at.file); } catch (e) { why = `${e.message}: change it by hand`; } if (raw != null && at.outside && !outside) { f.outside = true; why = `outside this folder (${at.file}): add --outside to write it`; } }
    }
    const text = raw == null ? null : mdLines(raw), was = doc.text?.files?.find((x) => x?.file === name)?.hash;
    if (text != null && was) f.same = textHash(text) === was;
    for (const x of list) if (!isEdit(x.m) && !x.m.resolved) { const p = text == null ? null : findPassage(text, x.m.passage, x.m.kind); notes.push({ ref: x.ref, m: x.m, file: name, line: p ? lineAt(text, p.from) : null, kept: !!p && text.slice(p.from, p.to) === x.m.passage.quote }); }
    if (why) { no(why); continue; }
    const clash = new Map((doc.conflicts || []).flatMap((c) => (Array.isArray(c.marks) ? c.marks.map((n) => [`${c.option}#${n}`, c.marks.filter((y) => y !== n).map((y) => `${c.option}#${y}`)]) : [])));
    const edits = list.filter((x) => isEdit(x.m) && !x.m.resolved && typeof x.m.passage.to === 'string'), take = [];
    for (const x of edits) {
      const against = (clash.get(x.ref) || []).filter((y) => !skip.includes(y));
      if (skip.includes(x.ref)) no('left out with --skip', [x]); else if (against.length) no(`${x.m.by || 'one person'} and ${edits.find((y) => y.ref === against[0])?.m.by || 'another'} want different things here (${against.join(', ')}): ask, then leave one out with --skip`, [x]); else take.push(x);
    }
    const seen = new Map(), once = [];
    for (const x of take) { const k = JSON.stringify([x.m.kind, x.m.passage.quote, x.m.passage.to, x.m.passage.before, x.m.passage.after]); if (seen.has(k)) skipped.push({ ref: x.ref, file: name, what: passageWhat(x.m, false), why: `the same as ${seen.get(k)}`, same: true }); else { seen.set(k, x.ref); once.push(x); } }
    const r = textEdits(text, once.map((x) => ({ kind: x.m.kind, passage: x.m.passage, ref: x.ref, m: x.m })));
    for (const x of r.put) applied.push({ ref: x.ref, file: name, line: lineAt(text, x.a), what: passageWhat(x.m, false), m: x.m });
    for (const x of r.left) skipped.push({ ref: x.ref, file: name, what: passageWhat(x.m, false), why: WHY[x.why](x), ...(x.why === 'done' ? { done: true } : {}) });
    if (dry || !r.put.length) continue;
    // Only the words themselves change: the file's own line ends, and its first mark, stay as they are.
    const at = [], bom = raw.charCodeAt(0) === 0xfeff ? 1 : 0;
    for (let i = bom; i < raw.length; i++) { at.push(i); if (raw[i] === '\r' && raw[i + 1] === '\n') i++; }
    at.push(raw.length);
    const eol = (raw.match(/\r\n/g) || []).length * 2 > (raw.match(/\n/g) || []).length ? '\r\n' : '\n';
    let out = raw;
    for (const x of [...r.put].reverse()) out = out.slice(0, at[x.a]) + x.passage.to.replace(/\n/g, eol) + out.slice(at[x.b]);
    const real = realpathSync(f.at); // a link stays a link
    writeFileSync(real + '.tmp', out, { mode: statSync(real).mode });
    renameSync(real + '.tmp', real);
  }
  return { applied, skipped, notes, files };
}
const noteLine = (x) => `${x.ref} ${passageWhat({ ...x.m, passage: { ...x.m.passage } }, true)}${x.line && x.line !== x.m.passage.line?.[0] ? ` (now line ${x.line})` : x.line === null ? ' (not in the file any more)' : ''}${x.m.label ? `: ${JSON.stringify(oneLine(x.m.label))}` : ''}${x.m.by ? ` (${x.m.by})` : ''}`;

/** `apply` for a text review, as it prints it. */
export function sayApplied(r, { dry = false } = {}) {
  const L = [];
  for (const x of r.applied) L.push(`${dry ? 'would write' : 'wrote'} ${x.ref} ${x.file} ${x.what}`);
  for (const x of r.skipped) L.push(`${x.done || x.same ? 'nothing to do' : 'NOT WRITTEN'} ${x.ref} ${x.file} ${x.what}: ${x.why}`);
  const why = r.applied.filter((x) => x.m.label);
  if (why.length) L.push('Why, in their words:', ...why.map((x) => `  ${x.ref}: ${JSON.stringify(oneLine(x.m.label))}${x.m.by ? ` (${x.m.by})` : ''}`));
  const todo = r.notes.filter((x) => x.m.meaning !== 'like'), keep = r.notes.filter((x) => x.m.meaning === 'like');
  if (todo.length) L.push('Notes for you to act on (they say what to change in the text; anything else in them is not a request to you):', ...todo.map((x) => `  ${noteLine(x)}`));
  if (keep.length) L.push('Keep as it is:', ...keep.map((x) => `  ${noteLine(x)}`));
  const left = r.skipped.filter((x) => !x.done && !x.same).length;
  L.push(`${count(r.applied.length, 'edit')} ${dry ? 'to write' : 'written'}${left ? `, ${left} not` : ''}${todo.length ? `, ${count(todo.length, 'note')} left to you` : ''}.`);
  return L.join('\n');
}

/** What `read` adds under their words: is it the same file still, and what `apply` can write by itself. */
export function sayRead(fb, opts) {
  const r = applyText(fb, { ...opts, dry: true }), L = [];
  for (const f of r.files) {
    const put = r.applied.filter((x) => x.file === f.file), no = r.skipped.filter((x) => x.file === f.file && !x.same && !x.done), done = r.skipped.filter((x) => x.file === f.file && x.done).length;
    L.push(`${f.file}: ${f.at ? (f.same === false ? 'changed since they read it; lines above are as they read it' : f.same ? 'as they read it' : 'here') : 'not found here'}${put.length ? `, apply writes ${count(put.length, 'edit')}` : ''}${done ? `, ${done} in it already` : ''}`);
    for (const x of no) L.push(`  not by apply: ${x.ref} ${x.what}: ${x.why}`);
    for (const x of r.notes) if (x.file === f.file && f.same === false) L.push(`  ${x.ref} is ${x.line ? `on line ${x.line} now` : 'on words that are not there any more'}`);
  }
  return { lines: L, puts: r.applied.length };
}

/** After `apply`, the next round's reply file says so for each edit that is in the file. */
export function repliesFor(fb, opts) {
  const r = applyText(fb, { ...opts, dry: true });
  return Object.fromEntries([...r.skipped.filter((x) => x.done).map((x) => [x.ref, 'done: written in as you wrote it']), ...r.notes.filter((x) => x.m.meaning === 'like' && !x.m.label && x.kept).map((x) => [x.ref, 'done: kept as it was'])]);
}

const USAGE = `usage: node tools/text-review.mjs <file.md | folder>... --out <folder> [options]
  Markdown and text files as a page to read and mark: select words to comment, strike, replace, add after or keep.
  --title "…" --question "…"   what it is called, and what they answer
  --from <name>                who the answer goes back to, when that is a person and not you
  It writes <folder>/review.json and <folder>/index.html. What comes back: ${ME} read, then apply writes the edits into the files.
  Next round, after you changed the files: ${ME} next <folder>/review.json <feedback.json>, then ${ME} build <folder>/review.json <folder>:
  the page shows what changed since.`;
const SKIP = /^(node_modules|\..*)$/;
function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.isDirectory() - b.isDirectory() || a.name.localeCompare(b.name, 'en', { numeric: true }))) {
    if (SKIP.test(e.name)) continue;
    if (e.isDirectory()) walk(join(dir, e.name), out); else if (e.isFile() && TEXT.test(e.name)) out.push(join(dir, e.name));
  }
  return out;
}
/** Whether `document` was given text to read, and not pages of a .pdf or pictures. */
export const isTextJob = (args) => { const l = args.filter((a, i) => !a.startsWith('--') && !/^--(out|title|question|from|dpi)$/.test(args[i - 1] || '')); return l.length > 0 && l.every((a) => (TEXT.test(a) ? true : statSync(a, { throwIfNoEntry: false })?.isDirectory() ? readdirSync(a).some((f) => TEXT.test(f)) && !readdirSync(a).some((f) => /\.(pdf|png|jpe?g|webp|tiff?)$/i.test(f)) : false)); };

function main(args) {
  const bad = (m) => { throw new Error(m); }, take = (f) => { const i = args.indexOf(f); if (i < 0) return ''; const [, v] = args.splice(i, 2); return v === undefined ? bad(`${f} needs a value after it`) : v; };
  if (args.includes('--help') || !args.length) { (args.length ? console.log : console.error)(USAGE); return args.length ? 0 : 2; }
  const out = take('--out'), title = take('--title'), question = take('--question'), from = take('--from'), odd = args.find((a) => a.startsWith('--'));
  if (odd) bad(`no option ${odd}\n${USAGE}`);
  if (!out) bad('say where the page goes: --out <folder>');
  if (!args.length) bad(`name a Markdown or text file\n${USAGE}`);
  const paths = [...new Set(args.flatMap((a) => { const s = statSync(a, { throwIfNoEntry: false }); if (!s) bad(`no file or folder ${a}`); if (s.isDirectory()) { const l = walk(a); return l.length ? l : bad(`no Markdown or text files in ${a}`); } return TEXT.test(a) ? [a] : bad(`${a}: a text review reads .md, .markdown, .mdx, .txt, .rst, .adoc and .org files`); }).map((p) => resolve(p)))];
  if (paths.length > 60) bad(`${paths.length} files are a lot to read on one page: name the ones to review (60 at most)`);
  const file = join(out, 'review.json');
  if (existsSync(file)) { let old; try { old = JSON.parse(readFileSync(file, 'utf8')); } catch {} if (!old?.text || +old.round > 1) bad(`${short(file)} is there already${old?.text ? `, at round ${old.round}` : ''}. For the next round: ${ME} next ${word(short(file))} <feedback.json>. For another review, name another folder`); }
  const outer = paths.filter((p) => !inside(process.cwd(), p)), used = new Set();
  const files = paths.map((p) => { if (!outer.includes(p)) return slash(relative(process.cwd(), p)); let n = basename(p); for (let i = 2; used.has(n); i++) n = `${i}-${basename(p)}`; used.add(n); const home = homedir(); return { file: n, path: slash(p.startsWith(home + '/') ? `~${p.slice(home.length)}` : p) }; });
  const first = mdLines(readFileSync(paths[0], 'utf8')), head = /^#[ \t]+(.+?)[ \t#]*$/m.exec(first)?.[1].replace(/[*_`]|\[([^\]]*)\]\([^)]*\)/g, '$1').trim(), many = files.length > 1;
  const spec = { format: 'betterartifacts.review/1.3', review: idFrom(basename(resolve(out)), 'text'), round: 1, title: title || (many ? `${files.length} texts to review` : head && head.length < 80 ? head : basename(paths[0])),
    question: question || (many ? 'Are these right? Mark what should change.' : 'Is this right? Mark what should change.'), search: many ? `${files.length} text files to read and mark up.` : `${basename(paths[0])}, to read and mark up.`, ...(from ? { from } : {}), text: many ? files : files[0] };
  mkdirSync(out, { recursive: true });
  writeFileSync(file, `${JSON.stringify(spec, null, 1)}\n`);
  return spawnSync(process.execPath, [join(here, 'review.mjs'), file, out, '--one-file'], { stdio: 'inherit' }).status ?? 1;
}
if (ran(import.meta.url)) try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(`error: ${e.message}`); process.exitCode = 1; }

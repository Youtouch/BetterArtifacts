#!/usr/bin/env node
// A review as the text of a pull request comment, with its pictures beside it:
//   node tools/pr.mjs <feedback.json... | review folder> [--review <folder | page.html>] [--out pr] [--before a.png --after b.png]
// It writes review.md and the pictures, and prints the gh command that posts them. It never posts anything itself.
// `gh pr comment --attach` came with GitHub CLI 2.99 (September 2026) and swaps the local paths in the text for the uploaded ones:
// https://docs.github.com/en/github-cli/github-cli/attaching-files-with-github-cli
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname, resolve, relative, extname } from 'node:path';
import { readFeedback, openReview, reviewFor, verdicts, plural } from './shots.mjs';
import { md } from './shots-ci.mjs';
import { slash } from './runners.mjs';
import { ME, word, ran } from './say.mjs';
import { withLast } from './last-round.mjs';
import { mergeFeedback, resolvedValues, tokenParts } from './rounds.mjs';
import { allNotes } from '../connect/notes.mjs';

const TYPES = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/svg+xml': '.svg' }; // what GitHub takes
const fromData = (s) => { const m = /^data:([\w/+.-]+)[^,]*?(;base64)?,(.*)$/s.exec(String(s || '')); return m && TYPES[m[1]] ? { ext: TYPES[m[1]], bytes: m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3])) } : null; };
const code = (s) => { const t = String(s).replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|'), n = Math.max(0, ...[...t.matchAll(/`+/g)].map((m) => m[0].length)); return n ? `${'`'.repeat(n + 1)} ${t} ${'`'.repeat(n + 1)}` : `\`${t}\``; };
const names = (a) => a.filter(Boolean).map(md).join(', ');
const said = (s) => `"${md(s)}"`;
const APPROVAL = { approved: 'Approved', 'approved-with-changes': 'Approved with changes', 'changes-required': 'Changes required' };

/** The picture an option shows, when it is one: its own picture, or an image value (a capture out of a game, an icon). */
function optionPictures(spec, id) {
  const o = (spec?.options || []).find((x) => x.id === id), out = {};
  if (!o) return out;
  if (o.media?.type === 'image' && o.media.src) out.picture = o.media.src;
  const v = resolvedValues(spec)[id] || {};
  for (const [k, def] of Object.entries(spec.tokens || {})) {
    const t = tokenParts(def), src = String(v[k] ?? t.def ?? '');
    if (t.kind === 'image' && /\.(png|jpe?g|gif|webp|svg)$|^data:image\//i.test(src)) out[k] = src;
  }
  return out;
}

/** The comment's text, and the pictures it shows: { text, files: [{ name, bytes }], say }. `review` as openReview gives it, or null. */
export function prText(docs, { review = null, before = null, after = null, pictures = 10 } = {}) {
  const d = docs.length > 1 ? mergeFeedback(docs) : docs[0], spec = review?.spec, L = [], files = [], say = [], people = d.reviewers?.length ? d.reviewers : [d.reviewer].filter(Boolean);
  const label = (id) => (id ? docs.concat(d).map((x) => x.options?.[id]?.label).find(Boolean) || spec?.options?.find((o) => o.id === id)?.label || id : '');
  const add = (stem, v) => { // a picture's bytes under a plain name, since the name ends up in Markdown and in a command
    const x = v && (Buffer.isBuffer(v.bytes) ? v : fromData(v) || (() => { const b = review?.picture(v), ext = extname(v).toLowerCase(); return b && Object.values(TYPES).concat('.jpeg').includes(ext) ? { ext, bytes: b } : null; })());
    if (!x || files.length >= 50) return '';
    if (x.bytes.length > 10e6) { say.push(`${stem} is over the 10 MB GitHub takes, so it is left out.`); return ''; }
    const name = `${stem}${x.ext}`;
    files.push({ name, bytes: x.bytes });
    return name;
  };
  const show = (alt, name) => (name ? `![${alt}](${name})` : '');
  L.push(`## Review: ${md(d.title || spec?.title || d.review)}${d.round > 1 ? ` (round ${+d.round})` : ''}`, '');
  const q = d.question || spec?.question;
  if (q) L.push(`**${md(q)}**${people.length ? ` Answered by ${names(people)}.` : ''}`, '');
  else if (people.length) L.push(`By ${names(people)}.`, '');
  const verdictLine = APPROVAL[d.approval] ? `**${APPROVAL[d.approval]}${new Set(Object.values(d.approvals || {})).size > 1 ? ' (the strictest answer)' : ''}.** ` : '';

  const set = verdicts(docs), items = spec?.set?.items || [], listed = new Set(); // the ones with a line to tick off already
  if (d.set || set.size || items.length) {
    const ask = d.set?.ask || docs.find((x) => x.set)?.set.ask || spec?.set?.ask, all = items.length ? items.map((x) => ({ ...x, file: x.file || x.id || slash(String(x.image || x.after || '')).split('/').pop() })) : [...set.values()];
    const of = (x) => set.get(x.file) || [...set.values()].find((s) => s.id && s.id === x.id), rows = { reject: [], no: [], accept: [], keep: [], maybe: [], split: [], open: [] };
    for (const x of all) { const v = of(x); (rows[v?.verdict] || (v && Object.keys(v.by).length > 1 ? rows.split : rows.open)).push([x, v]); }
    const HEAD = { reject: 'Rejected', no: 'No', accept: 'Accepted', keep: 'Kept', maybe: 'Maybe', split: 'Not agreed', open: 'Not decided' };
    const order = ask === 'choose' ? ['keep', 'maybe', 'no'] : ['reject', 'accept'], total = Math.max(+docs.find((x) => x.set)?.set.total || 0, all.length), known = Object.entries(rows).reduce((n, [k, r]) => (k === 'open' ? n : n + r.length), 0);
    L.push(`${verdictLine}${plural(total)}: ${[...order, 'split'].filter((k) => rows[k].length || order.includes(k)).map((k) => `${rows[k].length} ${HEAD[k].toLowerCase()}`).join(', ')}${total > known ? `, ${total - known} not decided` : ''}.`, '');
    let left = pictures;
    for (const k of [...order, 'split', 'open']) {
      if (!rows[k].length) continue;
      const long = k === 'accept' || k === 'no' || k === 'open';
      L.push(...(long ? [`<details><summary>${HEAD[k]} (${rows[k].length})</summary>`, ''] : [`### ${HEAD[k]}`, '']));
      const shown = []; // the pictures under the list, because a table can't stand inside a list item
      for (const [x, v] of rows[k]) {
        if (k === 'reject' || k === 'split') listed.add(`picture#${v.id ?? x.id}`);
        const who = v ? Object.entries(v.by).map(([w, n]) => (k === 'split' ? `${HEAD[w]?.toLowerCase() || md(w)}: ${names(n) || 'someone'}` : '')).filter(Boolean).join('; ') : '';
        L.push(`- ${k === 'reject' || k === 'split' ? '[ ] ' : ''}${code(x.file)}${v?.notes.length ? `: ${v.notes.map((n) => `${said(n.text)}${n.by && docs.length > 1 ? ` (${md(n.by)})` : ''}`).join(', ')}` : ''}${who ? ` (${who})` : ''}`);
        if (left > 0 && k !== 'open' && review && (x.before || x.after || x.image)) { const n = pictures - left + 1, a = add(`${n}-before`, x.before), b = add(`${n}-after`, x.after || x.image); if (a || b) { left--; shown.push([x, a, b]); } }
      }
      L.push('');
      if (shown.length) L.push(...(ask === 'choose' ? shown.flatMap(([x, , b]) => [show(md(x.label || x.file), b)]) : ['| | Before | After |', '|---|---|---|', ...shown.map(([x, a, b]) => `| ${md(x.label || x.file)} | ${show('Before', a) || 'none'} | ${show('After', b) || 'none'} |`)]), '');
      if (long) L.push('</details>', '');
    }
    if (left <= 0 && known > pictures) say.push(`Pictures of the first ${pictures} are in; --pictures 25 puts in more (GitHub takes 50 files a comment).`);
    if (!review) say.push('No pictures: the review itself was not found. Add --review <its folder or page>.');
  } else {
    const ids = spec?.options?.map((o) => o.id) || Object.keys(d.options);
    if (ids.length > 1) L.push(`Compared: ${ids.map((id) => md(label(id))).join(', ')}.`, '');
    if (d.pick) {
      const o = d.options[d.pick] || {}, picked = d.votes?.[d.pick]?.picks || [];
      L.push(`${verdictLine}**Picked: ${md(label(d.pick))}**${picked.length && people.length > 1 ? ` (${names(picked)})` : ''}${o.rating ? `, ${'★'.repeat(Math.min(5, Math.round(+o.rating) || 0))} of 5` : ''}.${o.note ? ` ${String(o.note).split('\n').filter((s) => s.trim()).map(said).join(' ')}` : ''}`, '');
    } else L.push(`${verdictLine}${d.votes && Object.values(d.votes).some((v) => v.picks?.length) ? `No agreement yet: ${Object.values(d.votes).filter((v) => v.picks?.length).map((v) => `${md(v.label)} (${names(v.picks)})`).join(', ')}.` : 'Nothing picked yet.'}`, '');
    const today = spec?.options?.[0]?.id, from = before ? { given: before } : spec && today ? optionPictures(spec, today) : {}, to = after ? { given: after } : spec && d.pick ? optionPictures(spec, d.options[d.pick]?.from || d.pick) : {};
    for (const [i, k] of [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((x) => before || after || from[x] !== to[x]).slice(0, 5).entries()) {
      const a = add(i ? `before-${i + 1}` : 'before', from[k]), b = add(i ? `after-${i + 1}` : 'after', to[k]);
      if (a || b) L.push(`| ${md(today ? label(today) : 'Before')} | ${md(d.pick ? label(d.pick) : 'After')} |`, '|---|---|', `| ${show('Before', a) || 'none'} | ${show('After', b) || 'none'} |`, '');
    }
    if (!files.length && d.pick) say.push('No pictures: this page draws its options itself. Take two screenshots and add --before a.png --after b.png.');
  }
  if (d.overall) L.push('**Overall**', '', ...String(d.overall).split('\n').filter((s) => s.trim()).map((s) => `> ${md(s)}`), '');

  // what asks for something, each with its reference, so an agent or a person can answer it by name
  const marks = new Map(Object.entries(d.options).flatMap(([id, f]) => (f.marks || []).map((m) => [`${id}#${m.n}`, m]))), byId = new Map(items.map((x) => [x.id, x.file]));
  for (const x of docs.flatMap((e) => e.set?.items || [])) byId.set(x.id, x.file);
  const list = allNotes([d], { all: true }).filter((n) => n.ref !== 'overall' && !n.labels.includes('resolved') && !listed.has(n.ref) && !(n.ref === `${d.pick}:note` || n.ref.startsWith(`${d.pick}:note`))), todo = list.filter((n) => n.meaning !== 'like'), liked = list.filter((n) => n.meaning === 'like');
  const one = (n) => {
    const m = marks.get(n.ref), on = m?.screen && byId.has(m.screen) ? `${code(byId.get(m.screen))}${m.px ? ` at ${m.px.map(Number).join(', ')} px` : ''}` : [n.option && md(label(n.option)), n.part && md(n.part)].filter(Boolean).join(', ');
    const t = Number.isFinite(n.t) ? ` at ${n.t} s${n.end ? ` to ${n.end} s` : ''}` : '', whole = /:\n"([\s\S]*)"$/.exec(n.body)?.[1], text = n.said ? said(n.said) : !m && whole ? said(whole) : md(n.title.replace(/^Not settled yet: /, '').replace(` (${label(n.option)}`, '\0').split('\0')[0]);
    const extra = [n.where && `in ${code(n.where)}`, n.assignee && `for ${md(n.assignee)}`, n.priority && `${n.priority} priority`, n.by && people.length > 1 && `from ${md(n.by)}`].filter(Boolean).join(', ');
    const pics = (m?.images || []).map((p) => show(md(p.name || 'Like this'), add(`like-this-${files.length + 1}`, p.data))).filter(Boolean);
    return `${n.labels.includes('reopened') ? 'Not settled yet: ' : ''}${text}${on || t ? ` (${on}${t})` : ''}${extra ? `, ${extra}` : ''} ${code(n.ref)}${(m?.thread || []).map((r) => `\n  - ${md(r.by || '')}: ${said(r.text)}`).join('')}${pics.map((p) => `\n\n  ${p}`).join('')}`;
  };
  if (todo.length) L.push('### To do', '', ...todo.map((n) => `- [ ] ${one(n)}`), '');
  if (liked.length) L.push('### Keep as it is', '', ...liked.map((n) => `- ${one(n)}`), '');

  const src = Object.fromEntries((d.apply?.set || []).map((x) => [x.token, x.src])), show2 = (v) => (typeof v === 'string' && /^data:/.test(v) ? 'a picture' : code(v === '' ? ' ' : v)), rows = [];
  if (d.pick) for (const x of d.apply?.set || []) { const was = spec ? resolvedValues(spec)[spec.options?.[0]?.id]?.[x.token] : undefined, t = d.options[d.pick]?.tokens?.[x.token]; rows.push([x.token, was ?? t?.[0], x.value, x.src]); }
  for (const [id, f] of Object.entries(d.options)) if (!(id === d.pick && rows.length)) for (const [k, v] of Object.entries(f.tokens || {})) if (Array.isArray(v)) rows.push([id === d.pick ? k : `${k} (${label(id)})`, v[0], v[1], src[k]]);
  if (rows.length) L.push('### Values', '', '| Value | Was | Now | Where |', '|---|---|---|---|', ...rows.map(([k, a, b, w]) => `| ${md(k)} | ${a === undefined ? '' : show2(a)} | ${show2(b)} | ${w ? code(w) : ''} |`), '');
  for (const c of d.conflicts || []) L.push(`> Not agreed on ${md(c.token)} (${md(label(c.option))}): ${Object.entries(c.values).map(([n, v]) => `${md(n)} ${show2(v)}`).join(', ')}.`, '');
  if (!todo.length && !liked.length && !rows.length && !d.pick && !set.size) L.push('No notes.', '');
  let text = L.join('\n');
  if (d.digest) { const g = String(d.digest), f = '`'.repeat(Math.max(3, ...[...g.matchAll(/`+/g)].map((m) => m[0].length + 1))), full = `${text}\n<details><summary>All of it as text, for an agent</summary>\n\n${f}text\n${g}\n${f}\n\n</details>\n`; if (full.length < 60000) text = full; }
  if (text.length > 65000) { text = `${text.slice(0, 64000).replace(/\n[^\n]*$/, '')}\n\n…cut here: GitHub takes 65,536 characters.\n`; say.push('The text was longer than a GitHub comment can be, so its end is cut.'); }
  return { text, files: files.filter((x) => text.includes(`](${x.name})`)), say };
}

async function main(argv) {
  const args = [...argv], usage = `usage: ${ME} pr <feedback.json... | review folder> [--review <folder | page.html>] [--out pr] [--before a.png --after b.png] [--pictures 10]`;
  const take = (f) => { const i = args.indexOf(f); if (i < 0) return undefined; const v = args.splice(i, 2)[1]; if (v === undefined || v.startsWith('--')) throw new Error(`${f} needs a value\n${usage}`); return v; };
  const at = take('--review'), out0 = take('--out'), b = take('--before'), a = take('--after'), max = Math.max(0, Math.min(25, +(take('--pictures') ?? 10) || 0));
  if (args.some((x) => x === '--help' || x === '-h')) return console.log(`${usage}
  --review    the review the feedback is about, for its pictures, when it isn't beside it or in review/ here
  --out       the folder for the text and the pictures (pr, beside the feedback)
  --before, --after   your own two pictures, for a page that draws its options itself
  --pictures  how many before and after pairs, 25 at most (10)
It writes files and prints the gh command that posts them. It posts nothing.`);
  if (!args.length || args.some((x) => x.startsWith('--'))) { console.error(usage); process.exit(2); }
  const missing = [...args, at, b, a].find((x) => x && !existsSync(x));
  if (missing) throw new Error(`no file or folder ${missing}`);
  const folder = statSync(args[0]).isDirectory() ? args[0] : '', home = folder || dirname(args[0]);
  let list = args;
  if (folder) { // everyone's files of the newest round
    const look = [folder, join(folder, 'feedback')].filter(existsSync).flatMap((d) => readdirSync(d).filter((n) => /\.feedback\.json$|^feedback(\.r\d+)?\.json$/i.test(n)).map((n) => join(d, n))), docs = look.map((f) => [f, readFeedback([f])[0]]), last = Math.max(...docs.map(([, d]) => +d.round || 1));
    list = docs.filter(([, d]) => (+d.round || 1) === last).map(([f]) => f);
    if (!list.length) throw new Error(`no feedback file in ${folder}: press Send feedback on the page, and put the file it saves there`);
  }
  const docs = readFeedback(list).map((d, i) => (list[i] && !statSync(list[i]).isDirectory() ? withLast(d, list[i]) : d)), found = at || reviewFor(docs[0], list[0]);
  let review = found ? openReview(found) : null;
  if (review && review.spec.review !== docs[0].review) { if (at) throw new Error(`the feedback is about "${docs[0].review}", and that review is "${review.spec.review}"`); review = null; }
  const pic = (f) => { const ext = f ? extname(f).toLowerCase() : ''; if (f && !Object.values(TYPES).concat('.jpeg').includes(ext)) throw new Error(`${f}: GitHub shows .png, .jpg, .gif, .webp and .svg`); return f ? { ext, bytes: readFileSync(f) } : null; };
  const r = prText(docs, { review, before: pic(b), after: pic(a), pictures: max }), out = out0 || join(home, 'pr');
  if (existsSync(join(out, 'review.md'))) for (const n of readdirSync(out)) if (/^(\d+-)?(before|after|like-this)(-\d+)?\.\w+$/.test(n)) rmSync(join(out, n)); // last time's
  mkdirSync(out, { recursive: true });
  for (const f of r.files) writeFileSync(join(out, f.name), f.bytes);
  writeFileSync(join(out, 'review.md'), r.text);
  const q = (p) => word(relative(process.cwd(), resolve(p)) || '.');
  console.log(`wrote ${slash(relative(process.cwd(), resolve(out, 'review.md')))}${r.files.length ? ` and ${plural(r.files.length)}` : ''}`);
  for (const s of r.say) console.log(`note: ${s}`);
  console.log(`To post it on this branch's pull request (nothing has been posted):\n  gh pr comment --body-file ${q(join(out, 'review.md'))}${r.files.map((f) => ` --attach ${q(join(out, f.name))}`).join('')}`);
  if (r.files.length) console.log('--attach needs GitHub CLI 2.99 or newer and write access to the repository. Without it, paste the text in the comment box and drag the pictures in.');
}
if (ran(import.meta.url)) await main(process.argv.slice(2)).catch((e) => { console.error(`error: ${e.message}`); process.exit(1); });

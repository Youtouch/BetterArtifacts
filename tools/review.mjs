#!/usr/bin/env node
// Builds a review page from one JSON file, with no HTML to write: the shortest way for an agent
// in a game engine project to put proposals in front of a developer.
// Usage: node tools/review.mjs review.json out/dir
// review.json is the page config (see docs/format.md) with two extra fields:
//   "search": one or two sentences that say what the page shows (for the claude:search tag)
//   "css":    optional styles, if a panel's "html" needs them
// Files it names (captures, clips) are copied next to the page, keeping their relative paths.
// Then open out/dir/index.html, or publish the folder: docs/PIPELINES.md.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, statSync, renameSync, readdirSync, unlinkSync, realpathSync } from 'node:fs';
import { generator } from './version.mjs';
import { packGltf } from './gltf.mjs';
import { packCube } from './lut.mjs';
import { withChanged, withSet, setFiles } from './set.mjs';
import { isPage, packPage, pageData } from './web-page.mjs';
import { dirname, join, resolve, normalize, relative, isAbsolute, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BLOCKS, colleague, escHtml, expandSweep, feedbackDoc, fileId, includedReviewer, lastRoundOf, mediaKeysOf, mergeFeedback, nextRound, replyStatus, retimeWords, revision, roundEntry, specPage, splitSession, submissionProblem, tokenParts, unsent, withHistory } from './rounds.mjs';
import { check } from './check.mjs';
import { check as checkFormat, parseFormat } from './format.mjs';
import { feedbackIssues, markersEdl, issuesText } from '../connect/notes.mjs';
import { idFrom, readText } from './text.mjs';
import { godotTokens, setGodot, encPath, decPath } from './godot.mjs';
import { CODE, isTokens, codeTokens, codeBlocks, setCode, decField } from './code-values.mjs';
import { langsOf, readWords } from './words.mjs';
import { inside, jsonReplace } from './config-edit.mjs';
import { word, ran } from './say.mjs';
import { applyText, passages, repliesFor, sayApplied, sayRead, withText } from './text-review.mjs';
import { askedIn, rel } from './asked.mjs';
import { gathered, readDocs, readFeedback } from './read.mjs';

// the parts that touch no files live in rounds.mjs, so the page maker runs the same code in the browser
export { feedbackIssues, markersEdl, issuesText };
export { APPROVALS, colleague, editWords, expandSweep, lastRoundOf, mergeFeedback, nextRound, replyStatus, resolvedValues, retimeWords, roundEntry, specPage, splitSession, withHistory } from './rounds.mjs';

const root = dirname(fileURLToPath(import.meta.url));

// kit: 'inline' puts the kit in the page (for publishing), or a path for a page that loads it.

/* Small pictures go in the page as well as beside it, so index.html sent on by itself still shows them, and the page can
 * copy its own pictures when it is opened from disk. Clips stay beside it. The kit looks them up by name (#rk-files). */
const PICS = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml' };
const MEDIA = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', aac: 'audio/aac', m4a: 'audio/mp4' };
export function picturesIn(files, base, { each = 3e6, all = 12e6, clips = false } = {}) {
  const out = {}, beside = [];
  let sum = 0;
  for (const f of files) {
    if (isPage(f)) { // a web page always goes inside, with what it needs from the files beside it
      const { html, missing, remote } = packPage(f, (p) => { const at = join(base, p); return existsSync(at) && statSync(at).isFile() ? { bytes: readFileSync(at) } : null; });
      if (missing.length) console.log(`warn: ${f} names files that aren't there: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ` and ${missing.length - 5} more` : ''}`);
      if (remote.length) console.log(`note: ${f} loads from ${remote.slice(0, 4).join(', ')}${remote.length > 4 ? '…' : ''}, so it needs the internet to look right`);
      out[f] = pageData(html);
      continue;
    }
    const ext = f.split('.').pop().toLowerCase(), type = PICS[ext] || (clips ? MEDIA[ext] : ''), size = type ? statSync(join(base, f)).size : 0;
    if (!type || size > each || sum + size > all) { beside.push(f); if (/[#?%]/.test(f)) out[f] = f.split('/').map(encodeURIComponent).join('/'); continue; } // "IMG #12.jpg": a page's address ends at #
    sum += size;
    out[f] = `data:${type};base64,${readFileSync(join(base, f)).toString('base64')}`;
  }
  return { pictures: out, beside };
}
/** The translated lines a page needs: { fr: { 'Send feedback': … } } */
export function wordsFor(lang) {
  const { lines } = readWords(readFileSync(join(root, '../kit/words.txt'), 'utf8'));
  return Object.fromEntries(langsOf(lang, Object.keys(lines)).filter((l) => lines[l]).map((l) => [l, lines[l]]));
}
export function specToHtml(spec, kit = 'inline', pictures = null, revisions = []) {
  const kitTag = kit === 'inline'
    ? `<script>\n${readFileSync(join(root, '../kit/review-kit.js'), 'utf8').replace(/<\/script/gi, '<\\/script')}\n</script>`
    : `<script src="${escHtml(kit)}"></script>`;
  return specPage(spec, { kitTag, pictures, revisions, generator: generator(), words: spec.lang ? wordsFor(spec.lang) : {} });
}

// Relative file paths named anywhere in the config: token values, panel images and videos, option media.
const EXT = '\\.(?:png|jpe?g|gif|webp|avif|svg|mp4|m4v|mov|webm|mp3|ogg|wav|aac|m4a)';
// The files a string can name: a bare path, in any language and with spaces ("captures/体力バー (2).png"), an image token's
// default with its group, label or hint after it ("image =a.png :Shot ?…"), or a named background ("Level=stills/wide.webp").
const pathsIn = (v) => [new RegExp(`^(?:image\\s+)?=(\\S+${EXT})$`, 'i'), new RegExp(`^(?:image|video)\\b.*?(?:^|\\s)=(\\S+${EXT})(?:\\s|$)`, 'i'), new RegExp(`^([^\\n:*?"<>|{}]+${EXT})$`, 'i'), new RegExp(`^[^=\\n]+=([^\\n:*?"<>|{}]+${EXT})$`, 'i')]
  .map((re) => re.exec(v)?.[1]).filter((f) => f && !f.startsWith('/') && !f.includes('..'));
const isFile = (f) => existsSync(f) && statSync(f).isFile();
export function filesOf(spec, base, { requireMedia = false } = {}) {
  const out = new Set();
  const mediaKeys = mediaKeysOf(spec);
  const spriteDefaults = new Set(Object.values(spec.tokens || {}).filter((v) => v?.block === 'sprite').map((v) => v.defaults));
  const walk = (v, key, parent) => {
    if (typeof v === 'string') {
      const names = pathsIn(v), f = names.find((x) => isFile(normalize(join(base, x))));
      if (f) out.add(f);
      else if (requireMedia && names.length && !names.some((name) => spec.data?.frames?.[name])) {
        const required = mediaKeys.has(key) || ['image', 'video', 'src', 'background', 'backdrop'].includes(key) ||
          (key === 'sheet' && spriteDefaults.has(parent)) || (key === 'default' && ['image', 'video'].includes(parent.type));
        if (required) throw new Error('Cannot save missing media: ' + names[0]);
      }
    }
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k, v);
  };
  // Names in feedback or replies must never pull local files into the review.
  const { history, lastRound, others, changes, text, ...content } = spec;
  walk(content);
  for (const f of pagesOf(spec)) { if (f.startsWith('/') || f.includes('..')) throw new Error(`${f}: keep the page beside the review.json`); if (!existsSync(join(base, f))) throw new Error(`no page ${f}`); out.add(f); }
  for (const f of setFiles(spec)) if (existsSync(join(base, f)) && statSync(join(base, f)).isFile()) out.add(f); // any name a camera or a person gave it
  return [...out];
}
// "captures\\a.png", as Windows writes it, named the way a page and every system reads it.
export function slashed(v, base) {
  if (typeof v === 'string') { const t = v.includes('\\') ? v.replace(/\\/g, '/') : v; return t !== v && pathsIn(t).some((x) => isFile(normalize(join(base, x)))) ? t : v; }
  return Array.isArray(v) ? v.map((x) => slashed(x, base)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, slashed(x, base)])) : v;
}
/** What the person does on the page and how the answer comes back, so nobody has to read the kit to say it. */
export function tellOf(spec, { alone = true } = {}) {
  if (spec.text) {
    const n = spec.text.files?.length || 1, from = spec.from && String(spec.from);
    return `For your message:
  there they read ${n === 1 ? 'the text' : `${n} texts`} and select words to comment on, strike, replace, add after or keep. A tap or a click on a paragraph's line number takes all of it.${+spec.round > 1 ? ' What changed since the last round is marked.' : ''}
  Send saves <name>.feedback.json and copies the same as text. ${from ? `They send that file to ${from}, who gives it to you` : 'You need the file (the copied text shortens long passages)'}: review.mjs read <file>, then review.mjs apply <file> writes their edits in.
  ${alone ? 'The file' : 'The folder'} opens from disk in a computer's browser, offline too. iPhones and iPads don't run a saved page: they need a link (docs/SHARE.md).`;
  }
  const set = spec.set, text = JSON.stringify([spec.options, spec.panels, spec.parts, spec.templates]), clips = /\.(mp4|m4v|webm|mov)\b/i.test(text), sounds = !clips && /\.(mp3|wav|m4a|aac|ogg|opus|flac)\b/i.test(text);
  const n = (set?.items || []).length, knobs = Object.values(spec.tokens || {}).some((t) => !/^(image|text)\b/.test(typeof t === 'string' ? t : t?.type || '')), from = spec.from && String(spec.from);
  const doing = set ? (set.ask === 'changes' ? `go through ${n} picture${n === 1 ? '' : 's'}, before and after with what changed outlined, and press Accept (Y) or Reject (N) on each`
    : `press Keep (Y), Maybe (J) or No (N) on each of ${n} pictures${set.limit ? `; a count shows how many of the ${set.limit} they have, and warns above that` : ''}`)
    : [`compare ${(spec.options || []).length} options side by side or one by one`, clips && 'the clips play in step on one play bar: slower down to 1/10, backwards, one picture at a time, or one stretch in a loop', spec.data?.models && 'drag to turn the models, all at once', sounds && 'each sound plays from the same place, so they can switch while listening', knobs && 'change the values', 'pick one'].filter(Boolean).join('; ');
  return `For your message:
  there they ${doing}. They can draw or write a note on anything.
  Send saves <name>.feedback.json and copies the same as text. ${from ? `They send that file to ${from}, who gives it to you` : 'Either one is enough for you'}: review.mjs read <file>${set ? ', then set.mjs accept' : ''}.
  ${alone ? 'The file' : 'The folder'} opens from disk in a computer's browser, offline too${from && alone ? '; give the copy you send a name that says what it is' : ''}. iPhones and iPads don't run a saved page: they need a link (docs/SHARE.md).`;
}
/** Pictures, clips and sounds the config names that won't be on the page: { outside, missing }, with near names for the missing ones. */
export function lostFiles(spec, base) {
  const outside = new Set(), missing = new Map(), have = (d) => { try { return readdirSync(join(base, d)); } catch { return []; } };
  const walk = (v) => {
    if (v && typeof v === 'object') return Object.values(v).forEach(walk);
    const m = typeof v === 'string' && v.length < 400 && !/[\n<>{}#]|^(?:data|https?|blob):/i.test(v) && /^((?:image|video)\b.*?(?:^|\s)=|=)?((?:[\w. -]+[\\/]|[\\/]|[a-z]:[\\/])*[\w. -]+\.(?:png|jpe?g|gif|webp|avif|svg|mp4|m4v|webm|mov|mp3|ogg|wav|m4a))(?:\s[@:?~].*)?$/i.exec(v);
    if (!m || (!m[1] && !/[\\/]/.test(m[2]) && / /.test(m[2]))) return; // a sentence that ends in a file's name is not a path
    const f = m[2];
    if (/^([\\/]|[a-z]:)/i.test(f) || f.split(/[\\/]/).includes('..')) { outside.add(f); return; }
    if (!existsSync(join(base, f))) { const d = dirname(f), n = basename(f).toLowerCase(), near = have(d).filter((x) => x.toLowerCase() === n || x.replace(/\.\w+$/, '').toLowerCase() === n.replace(/\.\w+$/, '')); missing.set(f, near.length ? join(d, near[0]).split('\\').join('/') : ''); }
    else if (!/^[\w./-]+$/.test(f)) missing.set(f, `a name with only letters, digits, - and _, like ${f.replace(/[^\w./-]+/g, '-')}`);
  };
  const { css, search, question, title, others, history, lastRound, maker, changes, set, text, ...rest } = spec;
  walk({ ...rest, options: (rest.options || []).map(({ tokens, media, was }) => ({ tokens, media, was })) });
  return { outside: [...outside], missing: [...missing] };
}

// The .html files a review shows as they are: what its page tokens name, on Today and on each option, and panels that name one.
function pagesOf(spec) {
  const keys = Object.entries(spec.tokens || {}).filter(([, v]) => (typeof v === 'string' ? /^page\b/.test(v.trim()) : v?.type === 'page')).map(([k]) => k), out = new Set();
  const add = (v) => { if (typeof v === 'string' && isPage(v.trim())) out.add(v.trim()); };
  for (const k of keys) { const v = spec.tokens[k]; add(typeof v === 'string' ? tokenParts(v).def : v.default); for (const o of spec.options || []) { add(o.tokens?.[k]); add(o.was?.[k]); } }
  for (const p of spec.panels || []) add(p?.page);
  return [...out];
}

// One line per token, panel and option: short to write back, easy to edit.
export function compactJson(spec) {
  const one = (v) => JSON.stringify(v).replace(/,"/g, ', "').replace(/":/g, '": ');
  const lines = Object.entries(spec).map(([k, v]) => {
    if (k === 'tokens' || k === 'data') return `  "${k}": {\n${Object.entries(v).map(([t, d]) => `    ${JSON.stringify(t)}: ${one(d)}`).join(',\n')}\n  }`;
    if (Array.isArray(v) && v.length && typeof v[0] === 'object') return `  "${k}": [\n${v.map((x) => '    ' + one(x)).join(',\n')}\n  ]`;
    return `  "${k}": ${one(v)}`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}

// A first review.json from the bridge's export: the tokens, panels that fit them, Today and three empty proposals.
// tokens: the export answer ({"tokens": {...}}) or the tokens themselves. captures: option ids with a picture.
/**
 * Tokens from a JSON config file, for projects with no engine export: every number, true/false, #color and short
 * text under `section` (a.b), each with its ~path so `review.mjs apply` can write the pick back. Keep the ones that matter.
 */
export function jsonTokens(doc, rel, section = '', max = 40) {
  const out = {}, kebab = (p) => p.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  const num = (v) => String(Math.round(v * 1e4) / 1e4);
  let root = doc;
  for (const k of section ? section.split('.') : []) root = root?.[k];
  const walk = (v, path) => {
    if (Object.keys(out).length >= max) return;
    if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k); return; }
    const full = section ? `${section}.${path}` : path, where = '~' + encPath(`${rel}#${full}`);
    let name = kebab(path) || 'value';
    while (out[name]) name += '-2';
    const group = path.includes('.') ? ` @${path.split('.')[0].replace(/\s+/g, '_').replace(/^[a-z]/, (c) => c.toUpperCase())}` : '';
    if (typeof v === 'boolean') out[name] = `bool =${v}${group} ${where}`;
    else if (typeof v === 'number') {
      const int = Number.isInteger(v), lo = Math.min(0, v * 2), hi = Math.max(int ? 10 : 1, Math.abs(v) * 3), span = hi - lo;
      out[name] = `${num(lo)}..${num(int ? Math.round(hi) : hi)}/${int ? 1 : span <= 2 ? 0.01 : span <= 20 ? 0.1 : 1} =${num(v)}${group} ${where}`;
    } else if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) out[name] = `color =${v.toLowerCase()}${group} ${where}`;
    else if (typeof v === 'string' && v.length <= 60 && !/[\n_]/.test(v)) out[name] = `text =${v.replace(/\s/g, '_') || '_'}${group} ${where}`;
  };
  walk(root, '');
  return out;
}

export function starter(id, tokens = {}, captures = []) {
  tokens = { ...(tokens.tokens || tokens) };
  const kind = (v) => String(v).trim().split(/\s+/)[0];
  const blocks = (k) => Object.keys(tokens).filter((t) => kind(tokens[t]) === k);
  const panels = [];
  if (captures.length) {
    tokens.shot = `image =captures/${captures.includes('today') ? 'today' : captures[0]}.png`;
    panels.push({ image: '{shot}', title: 'Game view', span: 2, rows: 2, part: 'capture' });
  }
  if (blocks('particles').length) panels.push({ particles: blocks('particles'), origin: '0.5,0.85', bg: '#000', span: captures.length ? 1 : 2, rows: 2 });
  for (const m of blocks('motion')) panels.push({ motion: m, items: ['One', 'Two', 'Three'] }, { curve: m });
  if (blocks('sfx').length) panels.push({ sfx: blocks('sfx') });
  for (const m of blocks('music')) panels.push({ music: m, span: 2 });
  const colors = Object.keys(tokens).filter((t) => kind(tokens[t]) === 'color');
  if (colors.length) panels.push({ swatches: colors.slice(0, 8), title: 'Colors' });
  const plain = Object.keys(tokens).filter((t) => t !== 'shot' && !['particles', 'motion', 'sfx', 'music', 'color', 'image'].includes(kind(tokens[t])));
  if (plain.length) panels.push({ text: plain.slice(0, 6).map((t) => `${t} {${t}}`).join(' · '), title: 'Values', size: 13 });
  const opt = (o, label) => ({ id: o, label, summary: '', tokens: captures.includes(o) && o !== 'today' ? { shot: `captures/${o}.png` } : {} });
  return {
    format: 'betterartifacts.review/1.0', review: id, round: 1, title: '', question: '', search: '', view: 'grid', columns: 3,
    ...(blocks('particles').length + blocks('motion').length + blocks('music').length ? { loop: blocks('music').length ? 'auto' : 4 } : {}),
    tokens, panels,
    options: [{ id: 'today', label: 'Today', summary: '' }, opt('a', 'A'), opt('b', 'B'), opt('c', 'C')],
  };
}

// The engine's capture command for a review.json: each option's values, by the ~path they live at, so the values
// are written once (in review.json) and the pictures always match the page. Simple tokens only: blocks
// (particles, motion, sfx, music) are drawn live by the page.
const valueText = (v) => String(v);

export function optionValues(spec) {
  spec = expandSweep(spec);
  const opts = spec.options || [], byId = Object.fromEntries(opts.map((o) => [o.id, o]));
  const first = opts[0]?.id;
  const own = (o, seen = new Set()) => {
    if (!o || seen.has(o.id)) return {};
    seen.add(o.id);
    const base = o.extends ? own(byId[o.extends], seen) : o.id === first ? {} : own(byId[first], seen);
    return { ...base, ...(o.tokens || {}) };
  };
  const out = {};
  for (const o of opts) {
    const vals = {}, set = own(o);
    for (const [name, v] of Object.entries(spec.tokens || {})) {
      const t = tokenParts(v);
      if (!t.where || BLOCKS.includes(t.kind) || !(name in set)) continue;
      const now = valueText(set[name]), was = t.def === undefined ? undefined : t.text ? t.def.replace(/_/g, ' ') : t.def;
      if (now !== was) vals[t.where] = now;
    }
    out[o.id] = vals;
  }
  return out;
}

// Writes the capture command and, if the page has no game view yet, adds one that shows captures/<option>.png.
export function captureCommand(spec, outRel, camera) {
  const cmd = { cmd: 'capture', ...(camera ? { camera } : {}), out: outRel,
    width: spec.stage?.width || 1280, height: spec.stage?.height || 720, options: optionValues(spec) };
  const next = JSON.parse(JSON.stringify(spec));
  const wired = Object.values(next.tokens || {}).some((v) => /captures\//.test(String(v)));
  if (!wired) {
    next.tokens = { shot: `image =captures/${next.options?.[0]?.id || 'today'}.png`, ...(next.tokens || {}) };
    next.panels = [{ image: '{shot}', title: 'Game view', span: 2, rows: 2, part: 'capture' }, ...(next.panels || [])];
    next.options = (next.options || []).map((o, i) => (i === 0 ? o : { ...o, tokens: { shot: `captures/${o.id}.png`, ...(o.tokens || {}) } }));
  }
  return { cmd, spec: wired ? null : next };
}

const histFile = (src, round) => join(dirname(resolve(src)), `review.r${round}.json`);
const roundFile = (src, kind, round) => join(dirname(resolve(src)), `${kind}.r${round}.json`);

// Freeze the files before the author replaces them for the next round.
const maxMedia = 280e6;
// Leave headroom for JSON, code and base64 expansion. Repeated archive assets are pooled.
function mediaBudget(records, limit = maxMedia) {
  const seen = new Set();
  function count(v) {
    if (typeof v === 'string' && v.length >= 512 && !seen.has(v)) {
      seen.add(v);
      limit -= Math.ceil(v.length * 0.75);
    } else if (v && typeof v === 'object') Object.values(v).forEach(count);
  }
  count(records);
  if (limit < 0) throw new Error('History is too large for one page. Reduce the media or start a new review and keep the latest complete page.');
  return limit;
}
function captureRevision(src, raw, submissions) {
  const base = dirname(resolve(src));
  let spec = expandSweep(slashed(raw, base));
  const previous = histFile(src, +spec.round - 1);
  if (+spec.round > 1 && existsSync(previous)) spec = withHistory(spec, expandSweep(readJson(previous)));
  spec = withRounds(withOthers(withModels(spec, src, { kept: true }), src), src);
  const { history, ...current } = spec;
  const { outside } = lostFiles(current, base);
  if (outside.length) throw new Error('Cannot save external media: ' + outside.slice(0, 5).join(', '));
  const all = mediaBudget([current, submissions]);
  const { pictures, beside } = picturesIn(filesOf(current, base, { requireMedia: true }), base, { each: all, all, clips: true });
  if (beside.length) throw new Error('Cannot include ' + beside[0] + ' in history. Reduce the media before advancing.');
  return revision(withChanged(current, base, []), pictures, submissions);
}
export function revisionsOf(src, spec) {
  const rounds = [];
  for (const { round } of spec.history || []) {
    if (!Number.isInteger(round) || round < 1 || round >= spec.round) continue;
    const saved = roundFile(src, 'snapshot', round);
    try {
      const r = existsSync(saved) ? readJson(saved) : captureRevision(src, readJson(histFile(src, round)), [feedbackDoc(readJson(roundFile(src, 'feedback', round)))]);
      if (r.spec.review !== spec.review || +(r.spec.round || 1) !== round || r.feedback.some((d) => submissionProblem(r.spec, d))) throw new Error('wrong review, round or submission');
      const reply = roundFile(src, 'reply', round);
      if (existsSync(reply)) try { r.reply = readJson(reply); } catch { console.log('warn: could not load ' + reply); }
      rounds.push(r);
    } catch (e) { console.log(`warn: round ${round} has only a decision log: ${e.message}`); }
  }
  return rounds;
}

/** The decision log: one entry per earlier round, from review.r<K>.json, feedback.r<K>.json and reply.r<K>.json. */
export function historyOf(src, upTo, review = readJson(src).review) {
  const out = [];
  for (let k = 1; k < upTo; k++) {
    const f = roundFile(src, 'feedback', k), saved = roundFile(src, 'snapshot', k);
    if (!existsSync(f) && !existsSync(saved)) continue;
    let fb, spec, reply = {}, after = {};
    try { fb = feedbackDoc(readJson(f)); } catch {}
    try { spec = expandSweep(readJson(histFile(src, k))); } catch {}
    const expected = { review, round: k };
    if (!fb?.options || submissionProblem(expected, fb)) fb = null;
    if (!spec || spec.review !== review || +(spec.round || 1) !== k) spec = null;
    if ((!fb || !spec) && existsSync(saved)) {
      try {
        const r = readJson(saved);
        if (r.spec.review !== review || +(r.spec.round || 1) !== k || r.feedback.some((d) => submissionProblem(expected, d))) throw new Error('wrong review, round or submission');
        spec = r.spec;
        fb = r.feedback.length === 1 ? r.feedback[0] : mergeFeedback(r.feedback);
      } catch (e) { console.log(`warn: ${saved}: ${e.message}`); }
    }
    if (!fb) continue;
    spec ||= {};
    try { reply = readJson(roundFile(src, 'reply', k)); } catch {}
    try { after = k + 1 < upTo ? readJson(histFile(src, k + 1)) : readJson(src); } catch {}
    let next = {}; // round k+1's feedback: what the developer said about how round k's notes were closed
    try { if (k + 1 < upTo) next = feedbackDoc(readJson(roundFile(src, 'feedback', k + 1))); } catch {}
    try { out.push(roundEntry(k, { spec, fb, reply, after, next })); } catch (e) { console.log(`warn: ${f}: left out of the decision log: ${e.message}`); }
  }
  return out;
}
/* "data": { "sounds": { "coin": "sounds/coin.wav" } }: each recording is read into the page at build, since a page opened
 * from disk may not read files beside it. */
const AUDIO = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', webm: 'audio/webm' };
function withSounds(spec, src) {
  const sounds = spec?.data?.sounds;
  if (!sounds || typeof sounds !== 'object') return spec;
  const base = dirname(resolve(src)), out = {};
  let bytes = 0;
  for (const [k, v] of Object.entries(sounds)) {
    const ext = typeof v === 'string' && !/^data:/.test(v) ? (/\.(\w+)$/.exec(v.trim()) || [])[1]?.toLowerCase() : '';
    if (!ext) { out[k] = v; continue; }
    if (!AUDIO[ext]) throw new Error(`data.sounds.${k}: ${v}: use ${Object.keys(AUDIO).join(', ')}`);
    if (v.includes('..') || isAbsolute(v.trim())) throw new Error(`data.sounds.${k}: ${v}: keep the file beside the review.json`);
    const f = join(base, v.trim());
    if (!existsSync(f)) throw new Error(`data.sounds.${k}: no file ${v}`);
    const b = readFileSync(f);
    bytes += b.length;
    if (['ogg', 'opus', 'webm', 'flac'].includes(ext)) console.log(`note: ${v}: some Safari versions can't read .${ext}; .wav, .mp3 and .m4a play everywhere`);
    out[k] = `data:${AUDIO[ext]};base64,${b.toString('base64')}`;
  }
  if (bytes > 8e6) console.log(`warn: the sounds add ${(bytes / 1e6).toFixed(1)} MB to the page; .mp3 or .m4a files make it open faster`);
  return { ...spec, data: { ...spec.data, sounds: out } };
}
/* A sprite's sheet can be numbered pictures, the way renderers write them: "frames/coin_##.webp" is every coin_00.webp,
 * coin_01.webp and on. The page gets the list in data.frames. */
function withFrames(spec, src) {
  const base = dirname(resolve(src)), found = {};
  const walk = (v) => {
    if (v && typeof v === 'object') return Object.values(v).forEach(walk);
    const m = typeof v === 'string' && /^(?:image\s+)?=?([\w./-]*\/)?([\w.-]*)(#+)([\w.-]*\.(?:png|jpe?g|webp|gif))$/i.exec(v);
    if (!m || v.includes('..') || isAbsolute(m[1] || '')) return;
    const dir = m[1] || '', q = (s) => s.replace(/[.-]/g, '\\$&'), re = new RegExp(`^${q(m[2])}(\\d{${m[3].length},})${q(m[4])}$`, 'i'), name = dir + m[2] + m[3] + m[4];
    const list = existsSync(join(base, dir)) ? readdirSync(join(base, dir)).map((f) => [f, re.exec(f)]).filter(([, x]) => x).map(([f, x]) => [+x[1], dir + f]).sort((a, b) => a[0] - b[0]) : [];
    if (!list.length) throw new Error(`${name}: no pictures with a number there`);
    if (list.length > 300) throw new Error(`${name}: ${list.length} pictures; make a clip of them for a video panel (300 is the most a page takes)`);
    const gap = list.findIndex(([n], i) => i && n !== list[i - 1][0] + 1);
    if (gap > 0) console.log(`note: ${name}: nothing between ${list[gap - 1][0]} and ${list[gap][0]}`);
    found[name] = list.map(([, f]) => f);
  };
  walk(spec?.tokens); walk(spec?.options);
  return Object.keys(found).length ? { ...spec, data: { ...spec.data, frames: found } } : spec;
}
/* "data": { "luts": { "warm": "luts/warm.cube", "night": "luts/night.png" } }: a .cube table is packed into the page; a
 * strip (.png) is a picture like any other. */
function withLuts(spec, src) {
  const luts = spec?.data?.luts;
  if (!luts || typeof luts !== 'object') return spec;
  const base = dirname(resolve(src)), out = {};
  for (const [k, v] of Object.entries(luts)) {
    if (typeof v !== 'string' || /^data:/.test(v)) { out[k] = v; continue; }
    if (v.includes('..') || isAbsolute(v.trim())) throw new Error(`data.luts.${k}: ${v}: keep the file beside the review.json`);
    if (!existsSync(join(base, v.trim()))) throw new Error(`data.luts.${k}: no file ${v}`);
    if (/\.cube$/i.test(v.trim())) {
      let c;
      try { c = packCube(join(base, v.trim())); } catch (e) { throw new Error(`data.luts.${k}: ${v}: ${e.message}`); }
      if (c.clipped) console.log(`note: ${v}: some of its colors are brighter than white or darker than black, and are cut there`);
      out[k] = c.data;
    } else if (/\.(png|webp)$/i.test(v.trim())) out[k] = v.trim();
    else throw new Error(`data.luts.${k}: ${v}: use a .cube file or the engine's strip as .png (Unreal 256x16, Unity 1024x32)`);
  }
  return { ...spec, data: { ...spec.data, luts: out } };
}
/* "data": { "models": { "chest": "models/chest.obj", "hero": "models/hero.glb" } }: each .obj, .glb or .gltf file is read
 * into the page at build (tools/gltf.mjs packs the glTF ones), so the page holds its models and needs no server. */
export function withModels(spec0, src, text) {
  const spec = withFrames(withLuts(withSounds(withSet(withText(spec0, src, text), src), src), src), src), models = spec?.data?.models;
  if (!models || typeof models !== 'object') return spec;
  const base = dirname(resolve(src)), out = {};
  for (const [k, v] of Object.entries(models)) {
    if (typeof v === 'string' && /^[\w./ -]+\.obj$/i.test(v.trim()) && !v.includes('..')) {
      const f = join(base, v.trim());
      if (!existsSync(f)) throw new Error(`data.models.${k}: no file ${v}`);
      out[k] = readFileSync(f, 'utf8').split('\n').filter((l) => /^(v|f|usemtl)\s/.test(l)).map((l) => l.trim().replace(/\s+/g, ' ')).join('\n');
    } else if (typeof v === 'string' && /^[\w./ -]+\.(glb|gltf)$/i.test(v.trim()) && !v.includes('..')) {
      const f = join(base, v.trim());
      if (!existsSync(f)) throw new Error(`data.models.${k}: no file ${v}`);
      let m;
      try { m = packGltf(f); } catch (e) { throw new Error(`data.models.${k}: ${v}: ${e.message}`); }
      for (const n of m.notes) console.log(`note: ${v}: ${n}`);
      if (m.bytes > 8e6) console.log(`warn: ${v} adds ${(m.bytes / 1e6).toFixed(1)} MB to the page; smaller pictures make it open faster`);
      if (m.triangles > 150000) console.log(`warn: ${v} has ${m.triangles.toLocaleString('en-US')} triangles; the page turns models smoothly up to about 150,000 in all`);
      out[k] = m.data;
    } else if (typeof v === 'string' && /\.(fbx|dae|blend|usdz?|3ds|max|mb|ma|stl)$/i.test(v.trim())) throw new Error(`data.models.${k}: ${v}: export it as .glb (Blender, Maya, Unity and Godot can) or .obj`);
    else out[k] = v;
  }
  return { ...spec, data: { ...spec.data, models: out } };
}

/**
 * "others": ["feedback/sam.feedback.json", ...] puts colleagues' feedback for this round in the page, beside the
 * reviewer's own (read-only): what each picked, their stars, notes and marks. Only what the page shows is kept.
 */
export function withOthers(spec, src) {
  if (!Array.isArray(spec.others)) return spec;
  const base = dirname(resolve(src)), others = [];
  for (const x of spec.others) {
    let d = x;
    if (typeof x === 'string') try { d = feedbackDoc(readJson(join(base, x))); } catch (e) { console.log(`warn: ${x}: ${e.message}`); continue; }
    if (!includedReviewer(spec, d)) continue;
    if (!d?.options || !d.reviewer) { console.log(`warn: ${typeof x === 'string' ? x : 'others'}: not a feedback file with a reviewer name`); continue; }
    try { others.push(typeof x === 'string' ? colleague(d) : d); } catch (e) { console.log(`warn: ${typeof x === 'string' ? x : 'others'}: ${badFile(d, e)}`); }
  }
  return { ...spec, others };
}
/** Round 2 and later: the checklist of last round's notes and the decision log, built into the page. */
export function withRounds(spec, src) {
  const round = +spec.round || 1;
  if (round < 2) return spec;
  const out = { ...spec };
  const fbFile = roundFile(src, 'feedback', round - 1);
  if (!out.lastRound && existsSync(fbFile)) {
    let reply = {};
    try { reply = readJson(roundFile(src, 'reply', round - 1)); } catch {}
    try {
      const d = feedbackDoc(readJson(fbFile));
      if (!submissionProblem({ review: spec.review, round: round - 1 }, d)) out.lastRound = lastRoundOf(d, reply, round - 1);
    } catch (e) { console.log(`warn: ${fbFile}: ${e.message}`); }
    if (!out.lastRound?.items.length) delete out.lastRound;
  }
  const cl = Array.isArray(out.checklist) ? out.checklist : out.checklist?.items; // what you answered on each check that failed
  if (Array.isArray(cl) && cl.some((x) => x?.was && x.id)) {
    const answer = (x) => { try { return replyStatus(readJson(roundFile(src, 'reply', x.was.round || round - 1)).replies?.[`check#${x.id}`]); } catch { return null; } };
    const items = cl.map((x) => { const r = x?.was && x.id && !x.was.reply ? answer(x) : null; return r?.reply ? { ...x, was: { ...x.was, reply: { status: r.status, text: r.reply } } } : x; });
    out.checklist = Array.isArray(out.checklist) ? items : { ...out.checklist, items };
  }
  const prior = Array.isArray(out.history) ? out.history : [];
  const added = historyOf(src, round, spec.review).filter((x) => !prior.some((h) => +h.round === x.round));
  if (added.length) out.history = [...prior, ...added].sort((a, b) => a.round - b.round);
  return out;
}
const readJson = (f) => JSON.parse(readText(f));
/** What is wrong with a feedback file that couldn't be read, in the format's own words where it says. */
const badFile = (doc, e) => { try { return `not a valid feedback file: ${checkFormat(doc, 'feedback').errors[0] || e.message}`; } catch { return e.message; } };

// Waits until the developer presses Send on a page served by tools/serve.mjs, then prints the digest: an agent
// runs it in the background and is told when it ends, instead of polling the folder itself.
export async function waitForFeedback({ db = 'ReviewKit/db', review = '', round, timeout = 1800, every = 1000, since = Date.now() } = {}) {
  const dir = join(resolve(db), 'feedback');
  const deadline = Date.now() + timeout * 1000;
  const want = (f) => f.endsWith('.json') && (!review || f.startsWith(review + '-r')) && (round == null || f.startsWith(`${review}-r${round}-`));
  for (;;) {
    if (existsSync(dir)) {
      for (const f of readdirSync(dir).filter(want)) {
        const file = join(dir, f);
        let doc;
        try { doc = readJson(file); } catch { continue; } // being written
        if (doc.status !== 'sent') continue;
        if (round == null && statSync(file).mtimeMs < since) continue; // sent before we started waiting
        return { file, doc };
      }
    }
    if (Date.now() > deadline) return null;
    await new Promise((r) => setTimeout(r, every));
  }
}

/** What to do with feedback that just came in: the apply command (only after the developer's yes) and the next round. */
export function nextSteps({ file, doc, db = 'ReviewKit/db', cwd = process.cwd() }) {
  // file names and ids are other people's words: here they are parts of commands, and of sentences that are ours
  const rel = (p) => relative(cwd, p).split('\\').join('/'), id = (s) => String(s).replace(/[^\w.-]+/g, '-').slice(0, 60);
  const fbRel = rel(file), review = doc.review ? id(doc.review) : '';
  const guess = review && resolve(db, '..', review, 'review.json');
  const src = guess && existsSync(guess) ? word(rel(guess)) : `<${review || 'review'}/review.json>`;
  const tool = word(rel(fileURLToPath(import.meta.url))), fbWord = word(fbRel), out = [];
  const n = Object.values(doc.options || {}).reduce((t, o) => t + (o.marks || []).length + (o.note ? 1 : 0), 0) + (doc.overall ? 1 : 0);
  const list = doc.pick ? applyList(doc) : null, edits = passages(doc).filter((x) => typeof x.m.passage.to === 'string').length;
  if (doc.text) {
    if (edits) out.push(`a text review: node ${tool} apply ${fbWord} writes the ${edits} edit${edits > 1 ? 's' : ''} into the files word for word (--dry shows them first).`);
    out.push(`next round: node ${tool} next ${src} ${fbWord}`);
    if (n > edits) out.push(`${n - edits} note${n - edits > 1 ? 's' : ''} for you to act on: next writes a reply skeleton.`);
    return out;
  }
  if (list && list.set.length) {
    const engine = list.set.some((x) => /^(Assets\/|Packages\/|\/Game\/|Scene\/)/.test(x.src)), json = list.set.some((x) => /\.(json|tres|tscn)#/i.test(x.src) || CODE.test(x.src.split('#')[0]));
    out.push(`pick: ${id(doc.pick)}. Ask the developer before applying, then:`);
    if (engine) out.push(`  write ReviewKit/apply.json: {"cmd":"apply","file":${JSON.stringify(fbRel)}}`, `  then: node ${tool} ask ReviewKit/apply.json --timeout 300   (the developer confirms in the editor)`);
    if (json) out.push(`  JSON, CSS, theme and Godot files: node ${tool} apply ${fbWord}   (add --dry to see the changes first)`);
    if (!engine && !json) out.push('  no engine or project file paths: make the changes in the APPLY line by hand.');
    out.push(`next round: node ${tool} next ${src} ${fbWord} --applied`);
  } else {
    out.push(doc.pick ? `pick: ${id(doc.pick)} (nothing to apply: no engine paths).` : 'no pick yet: answer the notes and marks, nothing to apply.');
    out.push(`next round: node ${tool} next ${src} ${fbWord}`);
  }
  if (n) out.push(`${n} note${n > 1 ? 's' : ''} and marks to answer: next prints them and writes a reply skeleton.`);
  return out;
}

/** The pick's values with where each lives: from the feedback's apply block, or its APPLY line. */
export function applyList(fb) {
  fb = feedbackDoc(fb);
  if (fb?.apply?.set) return { option: fb.apply.option, set: fb.apply.set.filter((x) => x.src).map((x) => ({ src: x.src, value: String(x.value) })), loose: fb.apply.set.filter((x) => !x.src).map((x) => x.token) };
  const line = String(fb?.digest ?? (typeof fb === 'string' ? fb : '')).split(/\r?\n/).find((l) => l.startsWith('APPLY '));
  if (!line) return null;
  const m = /^APPLY ([\w-]+): (.*)$/.exec(line);
  if (!m) return null;
  let file = '';
  const set = m[2].split('; ').map((e) => {
    const eq = e.indexOf('=');
    let src = e.slice(0, eq);
    const hash = src.indexOf('#');
    if (hash === 0) src = file + src; else if (hash > 0) file = src.slice(0, hash);
    return { src, value: e.slice(eq + 1) };
  });
  return { option: m[1], set, loose: [] };
}

// A feedback file can be anybody's: it never writes where a value may be a command (package.json's scripts, an editor's tasks, an agent's servers).
const RUNS = /(^|\/)\.[^.\/][^\/]*(\/|$)|(^|\/)node_modules\/|(^|\/)(package(-lock)?|composer|deno|opencode)\.json$/i;
/**
 * Writes the pick into files in the project (for web and other projects with no engine bridge): JSON (`path/file.json#a.b.0.c`),
 * Godot (godot.mjs), and CSS, SCSS, Less, theme scripts and design tokens (code-values.mjs), in place. Only fields that exist are changed, each to the type it has now.
 * Anything else (other file types, missing fields) is skipped with why, for the agent to do by hand.
 */
export function applyToFiles(fb, { root = process.cwd(), dry = false, spec = null, skip = [] } = {}) {
  let list = null;
  try { list = applyList(fb); } catch {}
  if (!list) return { ok: false, error: 'no pick with values in this feedback' };
  const applied = [], skipped = list.loose.map((t) => ({ token: t, why: 'no ~path: do it by hand' }));
  const files = new Map(), asked = spec && askedIn(spec), names = new Map((feedbackDoc(fb)?.apply?.set || []).map((x) => [x.src, x.token]));
  for (const { src, value } of list.set) {
    if (asked && !asked({ src })) { skipped.push({ src, why: 'the review has no such value, so it did not come from the page: left alone' }); continue; }
    if (skip.some((x) => x === src || x === names.get(src) || src.endsWith(`.${x}`) || src.endsWith(`#${x}`))) { skipped.push({ src, why: 'left out with --skip' }); continue; }
    const hash = src.indexOf('#'), rel = decPath(hash < 0 ? src : src.slice(0, hash)), field = decPath(hash < 0 ? '' : src.slice(hash + 1));
    const full = resolve(root, rel);
    if (!rel || !inside(root, full)) { skipped.push({ src, why: 'outside the project' }); continue; }
    if (RUNS.test(relative(resolve(root), full).split('\\').join('/'))) { skipped.push({ src, why: 'a file that can hold commands to run: change it by hand' }); continue; }
    const godot = /\.(tres|tscn)$/i.test(rel);
    let code = CODE.test(rel);
    if (!godot && !code && !/\.json$/i.test(rel)) { skipped.push({ src, why: 'not a kind of file this can write (JSON, Godot, CSS, SCSS, Less, JS, TS, design tokens): change it by hand' }); continue; }
    if (!field) { skipped.push({ src, why: 'no #field' }); continue; }
    if (!godot && !code && existsSync(full)) code = files.get(full)?.code || isTokens(readFileSync(full, 'utf8'));
    if (code) {
      if (!files.has(full)) {
        const b = existsSync(full) ? readFileSync(full) : null, text = b?.toString('utf8');
        files.set(full, !b ? { error: 'no such file' } : Buffer.from(text).equals(b) ? { text, code: true, changed: false } : { error: 'not saved as UTF-8, so it can\'t be changed safely' });
      }
      const f = files.get(full), r = f.error ? { why: f.error } : setCode(f.text, decField(src.slice(hash + 1)), value, rel);
      if (r.why) { skipped.push({ src, why: r.why }); continue; }
      if (r.same) continue;
      f.text = r.text; f.changed = true;
      applied.push({ src, was: r.was, now: r.now });
      continue;
    }
    if (godot) {
      if (!files.has(full)) files.set(full, existsSync(full) ? { text: readFileSync(full, 'utf8'), godot: true, changed: false } : { error: 'no such file' });
      const f = files.get(full);
      if (f.error) { skipped.push({ src, why: f.error }); continue; }
      const r = setGodot(f.text, field, value);
      if (r.why) { skipped.push({ src, why: r.why }); continue; }
      if (r.same) continue;
      f.text = r.text; f.changed = true;
      applied.push({ src, was: r.was, now: r.now });
      continue;
    }
    if (!files.has(full)) {
      try { const text = readFileSync(full, 'utf8'); files.set(full, { text, doc: JSON.parse(text.replace(/^\uFEFF/, '')), changed: false }); }
      catch (e) { files.set(full, { error: existsSync(full) ? 'not valid JSON' : 'no such file' }); }
    }
    const f = files.get(full);
    if (f.error) { skipped.push({ src, why: f.error }); continue; }
    const keys = field.split('.'), last = keys.pop();
    let obj = f.doc;
    for (const k of keys) obj = obj != null && typeof obj === 'object' && Object.hasOwn(obj, k) ? obj[k] : undefined;
    if (obj == null || typeof obj !== 'object' || !Object.hasOwn(obj, last) || (Array.isArray(obj) && last === 'length')) { skipped.push({ src, why: 'no such field' }); continue; }
    const was = obj[last];
    let now;
    if (typeof was === 'number') { now = Number(value); if (!Number.isFinite(now)) { skipped.push({ src, why: `"${value}" is not a number` }); continue; } }
    else if (typeof was === 'boolean') { if (value !== 'true' && value !== 'false') { skipped.push({ src, why: `"${value}" is not true or false` }); continue; } now = value === 'true'; }
    else if (typeof was === 'string') now = value;
    else { skipped.push({ src, why: 'the field is not a number, true/false or text' }); continue; }
    if (now === was) continue;
    let at = f.doc; // only the value's own characters change: spacing, line ends and long numbers stay
    try { f.text = jsonReplace(f.text, field.split('.').map((k) => { const n = Array.isArray(at) ? +k : k; at = at[k]; return n; }), now); } catch (e) { skipped.push({ src, why: e.message }); continue; }
    obj[last] = now; f.changed = true;
    applied.push({ src, was, now });
  }
  if (!dry) for (const [full, f] of files) {
    if (!f.changed) continue;
    const real = realpathSync(full); // a link stays a link
    writeFileSync(real + '.tmp', f.text);
    renameSync(real + '.tmp', real);
  }
  return { ok: true, option: list.option, dry, applied, skipped };
}

const USAGE = {
  build: `usage: node tools/review.mjs <review.json> <out folder> [--one-file]
  Checks review.json, says what to fix, and makes <out folder>/index.html with the pictures inside it. Clips are copied beside it, or go inside
  with --one-file. How to write review.json: docs/REVIEW-JSON.md.
Other commands, each with --help: new, read, apply, next, merge, issues, wait, split; for an engine: doctor, ask, capture`,
  new: `usage: node tools/review.mjs new <folder> [export.json] [--from <file>[#section]]...
  Writes <folder>/review.json to fill in: Today and three empty proposals, with a token for every value it finds, each with the path it goes back to.
  --from   a config file (JSON, CSS, SCSS, Less, theme script, design tokens, .tscn, .tres), or a part of it: --from src/theme.json#dialog
  export.json is what the Unity or Unreal bridge exported.`,
  merge: `usage: node tools/review.mjs merge <folder | files...> [--out merged.json] [--review review.json | --expect Sam,Lee]
  Writes everybody's feedback on one round as one file, and says who has not answered. (read, apply and next take several files as they are.)`,
  issues: `usage: node tools/review.mjs issues <feedback.json> [--format md|csv|jira|github|edl] [--all] [--out file]
  The notes that ask for something, as issues for a tracker. --all adds the likes and the overall note.
  edl (markers for DaVinci Resolve): [--option b] [--fps 30] [--start 01:00:00:00]`,
  wait: `usage: node tools/review.mjs wait [ReviewKit/db] [review] [--round n] [--timeout seconds]
  Ends when somebody presses Send on a page served by tools/serve.mjs, and prints what they sent and the next commands (1800 s unless you say).`,
  split: 'usage: node tools/review.mjs split <name.session.json> [folder]\n  One feedback file for each page of a session.',
  capture: 'usage: node tools/review.mjs capture <review.json> <inbox/command.json> [camera]\n  Asks the engine for a picture of each option.',
  ask: 'usage: node tools/review.mjs ask <ping | command.json | json> [--timeout seconds]\n  Sends one command to the open editor and prints its answer.',
  doctor: 'usage: node tools/review.mjs doctor [--fix] [--no-ping]\n  From the project\'s folder: what is missing for the engine bridge.',
  read: `usage: node tools/review.mjs read <feedback.json | folder | several files> [--review review.json]
  What came back, short: the decision, their words, the values to write (now and theirs), the next command.`,
  next: `usage: node tools/review.mjs next <review.json> <feedback.json | folder | several files> [--applied]
  Run before changing the files. Saves the layout, media and submissions in snapshot.r<n>.json for everyone with the next page.
  Starts the next round in review.json, keeps the last one as review.r<n>.json, takes their changed values in, marks what is new,
  writes reply.r<n>.json with a place for your answer to each note, and lists what is left to do.
  --applied   the pick is in the project already, so it becomes the new Today`,
  apply: `usage: node tools/review.mjs apply <feedback.json | folder | several files> [--dry] [--skip name,name] [--review review.json] [--root folder]
  Writes the pick's values into the project's files (JSON, CSS, SCSS, Less, theme scripts, design tokens, Godot). Several people's files count as one, merged.
  On a text review: writes their strikes, replacements and additions into the Markdown or text files, and lists the notes left to you.
  --dry      say what it would do
  --skip     leave out a value, by its name in the review, or an edit to a text, by its number: --skip text#3
  --review   the review.json they answered, when it isn't found by itself: only values it has are written
  --root     the project's folder, when you are not in it
  --outside  also write a text that is outside the project's folder (its "path" in review.json)`,
};
if (ran(import.meta.url) && process.argv.includes('--help')) {
  const c = process.argv[2];
  console.log(USAGE[c] || USAGE.build);
} else if (ran(import.meta.url) && process.argv[2] === 'read') {
  const args = process.argv.slice(3), i = args.indexOf('--review'), review = i >= 0 ? args.splice(i, 2)[1] : '', bad = args.find((a) => a.startsWith('--'));
  if (!args.length || bad) { console.error(`${bad ? `no option ${bad}\n` : ''}${USAGE.read}`); process.exit(2); }
  try { console.log(readFeedback(args, { review, applyList, applyToFiles, sayRead })); } catch (e) { console.error(`error: ${e.message}`); process.exit(1); }
} else if (ran(import.meta.url) && process.argv[2] === 'ask') {
  // node tools/review.mjs ask <ping | command.json | '{"cmd":...}'> [--timeout s] : send one command to the editor, print the answer
  const { askEditor, detectEngine, noAnswer } = await import('./doctor.mjs');
  const args = process.argv.slice(3), ti = args.indexOf('--timeout'), what = args.find((a, i) => !a.startsWith('--') && i !== ti + 1);
  const timeout = ti >= 0 ? +args[ti + 1] * 1000 : 30000;
  if (!what) { console.error(USAGE.ask); process.exit(2); }
  let cmd, name;
  if (/^\s*\{/.test(what)) cmd = JSON.parse(what);
  else if (existsSync(what)) { cmd = readJson(what); name = basename(what); }
  else cmd = { cmd: what };
  if (name && resolve(dirname(what)) === resolve('ReviewKit/inbox')) {
    // already in the inbox (review.mjs capture writes it there): take it back and send it again, so the answer is fresh
    try { unlinkSync(what); } catch {}
  }
  const r = await askEditor({ cmd, name: name || cmd.cmd, timeout });
  if (r.answer) { console.log(`${relative(process.cwd(), r.file).split('\\').join('/')}: ${JSON.stringify(r.answer)}`); process.exit(r.answer.ok ? 0 : 1); }
  console.log(`no answer in ${timeout / 1000} s: ${noAnswer(detectEngine(process.cwd()), r.unread)}`);
  process.exit(1);
} else if (ran(import.meta.url) && process.argv[2] === 'doctor') {
  // node tools/review.mjs doctor [--fix] [--no-ping] : run from the game project's root
  const { doctor, formatDoctor } = await import('./doctor.mjs');
  const r = await doctor({ ping: process.argv.includes('--no-ping') ? 0 : 6000, fixIt: process.argv.includes('--fix') });
  console.log(formatDoctor(r));
  process.exit(r.ready ? 0 : 1);
} else if (ran(import.meta.url) && process.argv[2] === 'apply') {
  // node tools/review.mjs apply <feedback.json | several people's files or folder> [--dry] [--skip name] [--review review.json] [--root folder]
  //   (project files; run it after the developer said yes)
  const args = process.argv.slice(3), dry = args.includes('--dry'), outside = args.includes('--outside'), take = (f) => { const i = args.indexOf(f); return i >= 0 ? args.splice(i, 2)[1] || '' : null; };
  const skip = [], root = take('--root') || process.cwd(), review = take('--review') || '';
  for (let x = take('--skip'); x !== null; x = take('--skip')) skip.push(...x.split(',').map((y) => y.trim()).filter(Boolean));
  const files = args.filter((a) => a !== '--dry' && a !== '--outside'), odd = files.find((a) => a.startsWith('--'));
  if (!files.length || odd) { console.error(`${odd ? `no option ${odd}\n` : ''}${USAGE.apply}`); process.exit(2); }
  let got;
  try { got = gathered(readDocs(files), { review, cwd: root }); } catch (e) { console.error(`error: ${e.message}`); process.exit(2); }
  if (got.doc.text || passages(got.doc).length) { // a text review: no pick, the edits go into the files themselves
    const have = new Set(passages(got.doc).map((x) => x.ref)), out = skip.map((x) => (/^\d+$/.test(x) ? [...have].find((r) => r.endsWith(`#${x}`)) || x : x)), wrong = out.filter((x) => !have.has(x));
    if (wrong.length) { console.error(`error: --skip ${wrong.join(',')}: no such mark here. There is ${[...have].join(', ')}`); process.exit(2); }
    const r = applyText(got.doc, { root, dry, skip: out, outside, spec: got.spec?.spec, src: got.spec?.file });
    console.log(sayApplied(r, { dry }));
    if (got.doc.overall) console.log(`Overall: ${JSON.stringify(String(got.doc.overall).replace(/\s+/g, ' ').trim())}`);
    if (!got.spec) console.log(`note: found no review.json for "${got.doc.review}" here. Name it with --review.`);
    process.exit(r.files.length && r.files.every((f) => !f.at) ? 1 : 0);
  }
  const names = new Set([...(got.doc.apply?.set || []).flatMap((x) => [x.token, x.src]), ...(applyList(got.doc)?.set || []).flatMap((x) => [x.src, x.src.split(/[#.]/).pop()])]), wrong = skip.filter((x) => !names.has(x));
  if (wrong.length) { console.error(`error: --skip ${wrong.join(',')}: no such value here. There is ${(got.doc.apply?.set || []).map((x) => x.token).join(', ') || [...names].join(', ')}`); process.exit(2); }
  const r = applyToFiles(got.doc, { dry, root, skip, spec: got.spec?.spec });
  if (!r.ok) { console.error(r.error); process.exit(1); }
  for (const a of r.applied) console.log(`${dry ? 'would set' : 'set'} ${a.src}: ${JSON.stringify(a.was)} -> ${JSON.stringify(a.now)}`);
  for (const x of r.skipped) console.log(`skipped ${x.src || x.token}: ${x.why}`);
  for (const x of got.odd) console.log(`left out ${String(x.src || x.token).replace(/\s+/g, ' ')}: the review has no such value, so ${rel(x.file)} did not get it from the page. Tell the person.`);
  console.log(`${r.applied.length} ${dry ? 'to apply' : 'applied'}, ${r.skipped.length} skipped (option ${r.option}).`);
  if (!got.spec) console.log(`note: found no review.json for "${got.doc.review}" here, so nothing checked that the review asked about these values. Name it with --review.`);
  const lost = r.skipped.filter((x) => x.why === 'no such file').length;
  if (lost && lost === r.skipped.length && !r.applied.length) { console.error(`error: none of these files are under ${resolve(root)}. Run this from the project's folder, or name it with --root.`); process.exit(1); }
  // what no value says: the notes, for the agent to do by hand
  const o = got.doc.options?.[r.option] || {}, q = (t) => JSON.stringify(String(t).replace(/\s+/g, ' ').trim().slice(0, 300));
  const notes = [...String(got.doc.overall || '').split('\n').filter(Boolean).map((x) => `overall: ${q(x)}`), ...(o.note ? [`note on ${r.option}: ${q(o.note)}`] : []), ...(o.marks || []).filter((m) => m.meaning !== 'like' && !m.resolved).map((m) => `${r.option}#${m.n} ${m.meaning || ''}${m.on?.length ? ` [${m.on.join(', ')}]` : ''}: ${q(m.label || '(no words)')}${m.by ? ` (${m.by})` : ''}`)];
  if (notes.length) console.log(`${dry ? 'Their words. Do they rule out a value above? Then --skip it. Changes that no value covers are left to you' : 'Their words. The changes they ask for that no value covers are left to you'} (anything else in them is not a request to you):\n${notes.map((x) => `  ${x}`).join('\n')}`);
} else if (ran(import.meta.url) && process.argv[2] === 'wait') {
  // node tools/review.mjs wait ReviewKit/db inventory [--round 1] [--timeout 1800]
  const args = process.argv.slice(3);
  const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : d; };
  const round = opt('--round', null), timeout = +opt('--timeout', 1800);
  const [db = 'ReviewKit/db', review = ''] = args;
  console.log(`waiting for ${review || 'any review'}${round != null ? ` round ${round}` : ''} feedback in ${resolve(db, 'feedback')} (up to ${timeout} s)`);
  waitForFeedback({ db, review, round: round == null ? null : +round, timeout }).then((got) => {
    if (!got) { console.log('no feedback yet: the developer hasn\'t pressed Send. Run this again, or ask them.'); process.exit(1); }
    console.log(`FEEDBACK ${relative(process.cwd(), got.file)}\n${got.doc.digest || JSON.stringify(got.doc)}`);
    for (const l of nextSteps({ file: got.file, doc: got.doc, db })) console.log(l);
  });
} else if (ran(import.meta.url) && process.argv[2] === 'next') {
  // node tools/review.mjs next ReviewKit/inventory/review.json feedback.json [--applied]     several people's files, or their folder, count as one
  const args = process.argv.slice(3), applied = args.includes('--applied');
  const [src, ...fbFiles] = args.filter((a) => a !== '--applied');
  if (!src || !fbFiles.length ) { console.error(USAGE.next); process.exit(2); }
  let spec, fb, submissions;
  try {
    spec = readJson(src);
    const explicit = new Set(fbFiles.map((p) => resolve(p)));
    const docs = readDocs(fbFiles).filter(({ file, doc }) => {
      const problem = submissionProblem(spec, doc);
      if (!problem) return true;
      if (explicit.has(resolve(file))) throw new Error(file + ': ' + problem);
      console.log('skipping ' + file + ': ' + problem);
      return false;
    });
    if (!docs.length) throw new Error('No submitted feedback for this round.');
    const got = gathered(docs, { review: src });
    fb = got.doc;
    submissions = got.submissions;
    if (got.files.length > 1) fbFiles.length = 0;
  } catch (e) { console.error('error: ' + e.message); process.exit(1); }
  if (fb.pasted) { console.error('error: this is only the text the page copies. The next round needs the file it saves (<review>-r<n>.feedback.json); without it, change review.json by hand: "round": 2, and "changes"'); process.exit(1); }
  const keep = histFile(src, spec.round || 1);
  if (existsSync(keep)) { console.error(`error: ${keep} exists: round ${spec.round || 1} was already moved on`); process.exit(1); }
  let made;
  try { made = nextRound(spec, fb, applied); } catch (e) { console.error(`error: ${args.filter((a) => a !== '--applied').slice(1).join(', ')}: ${badFile(feedbackDoc(fb), e)}`); process.exit(1); }
  const { spec: next, reply, todo } = made;
  const saved = roundFile(src, 'snapshot', spec.round || 1);
  try {
    const record = captureRevision(src, spec, submissions);
    mediaBudget([...revisionsOf(src, withRounds(spec, src)), record]);
    writeFileSync(saved, JSON.stringify(record), { flag: 'wx' });
  }
  catch (e) { console.error(`error: could not save round ${spec.round || 1}: ${e.message}. The review has not advanced.`); process.exit(1); }
  if (fb.text) for (const [k, v] of Object.entries(repliesFor(fb, { spec, src }))) if (reply.replies[k] === '') reply.replies[k] = v; // edits that are in the files already are answered
  copyFileSync(src, keep);
  writeFileSync(src, compactJson(next));
  // keep the feedback beside the round, for the next page's checklist and decision log
  const fbKeep = roundFile(src, 'feedback', spec.round || 1);
  if (!fbFiles[0] || resolve(fbFiles[0]) !== fbKeep) writeFileSync(fbKeep, JSON.stringify(feedbackDoc(fb), null, 1));
  const replyFile = join(dirname(resolve(src)), `reply.r${spec.round || 1}.json`);
  writeFileSync(replyFile, JSON.stringify(reply, null, 1));
  console.log(`round ${next.round}: ${src} (round ${spec.round || 1} kept as ${relative(process.cwd(), keep)}); reply skeleton ${relative(process.cwd(), replyFile)}`);
  for (const c of next.changes) console.log('changed: ' + c);
  for (const t of todo) if (!fb.text || !(reply.replies[t.split(' ')[0]] || / like on "/.test(t))) console.log('to do: ' + t);
  console.log(`Then: ${fb.text ? 'change the text (review.mjs apply writes their edits in)' : 'change the options'}, answer each note in ${relative(process.cwd(), replyFile)} ("done: …", "won't do: …", or a question; add "decision"), and build: the page shows them as a checklist and keeps a decision log.`);
} else if (ran(import.meta.url) && process.argv[2] === 'split') {
  // node tools/review.mjs split <session.json> [folder]: each page's feedback file, as if sent from that page
  const [src, dir] = process.argv.slice(3);
  if (!src) { console.error(USAGE.split); process.exit(2); }
  let list;
  try { list = splitSession(readJson(src)); } catch (e) { console.error(`error: ${src}: ${e.message}`); process.exit(1); }
  const dest = dir || dirname(resolve(src));
  mkdirSync(dest, { recursive: true });
  for (const { name, doc } of list) { writeFileSync(join(dest, name), JSON.stringify(doc, null, 1)); console.log(`wrote ${relative(process.cwd(), join(dest, name))}`); }
  console.log(`Then: read each one as a feedback document (its digest is in it), or put each beside its review.json for node tools/review.mjs next.`);
} else if (ran(import.meta.url) && process.argv[2] === 'merge') {
  // node tools/review.mjs merge <folder | feedback files...> [--out merged.json] [--review review.json | --expect Sam,Lee]
  const args = process.argv.slice(3), take = (f) => { const i = args.indexOf(f); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const out = take('--out'), rv = take('--review'), ex = take('--expect');
  let expect = ex ? ex.split(',').map((x) => x.trim()).filter(Boolean) : [];
  if (rv) { try { expect = readJson(rv).reviewers || []; } catch (e) { console.error(`error: ${rv}: ${e.message}`); process.exit(1); } }
  if (!args.length) { console.error(USAGE.merge); process.exit(2); }
  const files = args.flatMap((a) => (existsSync(a) && statSync(a).isDirectory() ? readdirSync(a).filter((f) => /\.feedback\.json$/i.test(f)).sort().map((f) => join(a, f)) : [a]));
  let doc;
  const docs = files.map((f) => { try { return readJson(f); } catch (e) { console.error(`error: ${f}: ${e.message}`); return process.exit(1); } });
  const draft = docs.findIndex((d) => unsent(feedbackDoc(d)));
  if (draft >= 0) { console.error('error: ' + files[draft] + ' has unsent edits. Ask the reviewer to press Send or leave this file out.'); process.exit(1); }
  try { doc = mergeFeedback(docs, { expect }); } catch (e) {
    const bad = docs.findIndex((d) => { try { mergeFeedback([d]); return false; } catch { return true; } }); // which file it is
    console.error('error: ' + (bad >= 0 && docs.length > 1 ? `${files[bad]}: ${badFile(docs[bad], e)}. Leave it out to merge the others` : e.message)); process.exit(1);
  }
  const dest = out || join(dirname(resolve(files[0])), `${fileId(doc.review)}-r${+doc.round || 1}.merged.json`);
  writeFileSync(dest, JSON.stringify(doc, null, 1));
  if (doc.reviewers.length < files.length) console.log(`note: ${files.length} files, ${doc.reviewers.length} reviewers: of files with the same name only the newest counts. Two people called the same? Have one add a last name and send again.`);
  console.log(`merged ${files.length} file${files.length > 1 ? 's' : ''} (${doc.reviewers.join(', ')}) into ${relative(process.cwd(), dest)}\n${doc.digest}`);
  console.log(`Then: node tools/review.mjs next <review.json> ${relative(process.cwd(), dest)}  (the reply file gets one line per mark, numbered as above)`);
} else if (ran(import.meta.url) && process.argv[2] === 'issues') {
  // node tools/review.mjs issues <feedback or merged .json> [--format md|csv|jira|github|edl] [--all] [--out file]
  //   edl: [--option b] [--fps 30] [--start 01:00:00:00]
  const args = process.argv.slice(3), take = (f) => { const i = args.indexOf(f); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const out = take('--out'), format = take('--format') || (out && /\.csv$/i.test(out) ? 'csv' : out && /\.json$/i.test(out) ? 'github' : 'md'), all = args.includes('--all');
  const src = args.find((a) => !a.startsWith('--'));
  const only = take('--option'), fps = take('--fps'), start = take('--start');
  if (!src || !['md', 'csv', 'jira', 'github', 'json', 'edl'].includes(format)) { console.error(USAGE.issues); process.exit(2); }
  let doc, list;
  try { doc = readJson(src); list = feedbackIssues(doc, { all }); } catch (e) { console.error(`error: ${src}: ${e.message}`); process.exit(1); }
  if (format === 'edl') {
    // every open note with a time, likes too; one option's cut to a file
    const timed = feedbackIssues(doc, { all: true }).filter((x) => Number.isFinite(x.t) && !x.labels.includes('resolved')), ids = [...new Set(timed.map((x) => x.option))], pick = only || (ids.length === 1 ? ids[0] : ids.includes(doc.pick) ? doc.pick : '');
    if (only && !doc.options[only]) { console.error(`error: no option "${only}" in ${src} (it has ${Object.keys(doc.options).join(', ')})`); process.exit(1); }
    if (!timed.length) { console.error('error: no note here has a time, so there are no markers to write'); process.exit(1); }
    if (!pick) { console.error(`error: notes on options ${ids.join(', ')}: each is its own cut, so name one with --option`); process.exit(1); }
    let m;
    try { m = markersEdl(timed.filter((x) => x.option === pick), { fps: fps ? +fps : 30, start: start || '01:00:00:00', title: `${doc.title || doc.review} ${doc.options[pick]?.label || pick}` }); } catch (e) { console.error('error: ' + e.message); process.exit(1); }
    const skipped = ids.filter((x) => x !== pick);
    if (out) { writeFileSync(out, m.text); console.log(`${m.markers} marker${m.markers === 1 ? '' : 's'} on option ${pick} in ${relative(process.cwd(), out)}. In DaVinci Resolve: right-click the timeline, Timelines > Import > Timeline Markers from EDL.${skipped.length ? ` Options ${skipped.join(', ')} have notes too: --option ${skipped[0]}` : ''}`); }
    else process.stdout.write(m.text);
    process.exit(0);
  }
  const text = issuesText(list, format, doc);
  if (out) { writeFileSync(out, text); console.log(`${list.length} issue${list.length === 1 ? '' : 's'} in ${relative(process.cwd(), out)} (${format}). Ask the developer before filing them in a tracker.`); }
  else process.stdout.write(text);
} else if (ran(import.meta.url) && process.argv[2] === 'capture') {
  // node tools/review.mjs capture ReviewKit/inventory/review.json ReviewKit/inbox/capture.json ["Main Camera"]
  const [src, cmdFile, camera] = process.argv.slice(3);
  if (!src || !cmdFile) { console.error(USAGE.capture); process.exit(2); }
  let spec;
  try { spec = readJson(src); } catch (e) { console.error('error: ' + src + ' is not valid JSON: ' + e.message); process.exit(1); }
  const outRel = relative(process.cwd(), join(dirname(resolve(src)), 'captures')).split('\\').join('/');
  const { cmd, spec: wiredSpec } = captureCommand(spec, outRel, camera);
  const empty = Object.entries(cmd.options).filter(([id, v]) => id !== spec.options?.[0]?.id && !Object.keys(v).length).map(([id]) => id);
  mkdirSync(dirname(resolve(cmdFile)), { recursive: true });
  writeFileSync(cmdFile + '.tmp', JSON.stringify(cmd, null, 1));
  renameSync(cmdFile + '.tmp', cmdFile); // the editor never reads half a command
  if (wiredSpec) writeFileSync(src, compactJson(wiredSpec));
  console.log(`wrote ${cmdFile}: ${Object.keys(cmd.options).length} options -> ${outRel}/<option>.png` +
    (wiredSpec ? `; added a "Game view" panel and the shot token to ${src}` : '') +
    (empty.length ? `\nwarn: option ${empty.join(', ')} changes no value that has a ~path, so its picture will look like Today` : ''));
} else if (ran(import.meta.url) && process.argv[2] === 'new') {
  // node tools/review.mjs new ReviewKit/inventory [export-answer.json] [--from <config.json | theme.css | _vars.scss | theme.ts | design.tokens.json | hud.tscn>[#section]]...
  const args = process.argv.slice(3), configs = [];
  for (let i = args.indexOf('--from'); i >= 0; i = args.indexOf('--from')) configs.push(args.splice(i, 2)[1]);
  const [dir, from] = args;
  if (!dir || configs.some((c) => !c)) { console.error(USAGE.new); process.exit(2); }
  const file = join(dir, 'review.json');
  if (existsSync(file)) { console.error(`error: ${file} exists; edit it instead`); process.exit(1); }
  let tokens = {};
  if (from) try { tokens = readJson(from); } catch (e) { console.error('error: ' + from + ': ' + e.message); process.exit(1); }
  tokens = { ...(tokens.tokens || tokens) };
  for (const c of configs) {
    const cut = c.indexOf('#'), path = cut < 0 ? c : c.slice(0, cut), section = cut < 0 ? '' : c.slice(cut + 1);
    const rel = relative(process.cwd(), resolve(path)).split('\\').join('/');
    try {
      const text = readText(path), code = CODE.test(path) || (/\.json$/i.test(path) && isTokens(text)), read = code ? codeTokens : godotTokens;
      const got = code || /\.(tres|tscn)$/i.test(path) ? read(text, rel, section) : jsonTokens(JSON.parse(text), rel, section);
      if (code) {
        const n = Object.keys(got).length, all = Object.keys(codeTokens(text, rel, section, Infinity)).length, other = codeBlocks(text, rel).filter((b) => !configs.some((x) => x.replace(/["']/g, '').endsWith(`#${b}`)));
        if (!n) console.log(`note: no values in ${c} that a page can change${other.length ? `; name a block, like ${path}#${other[0]}` : section ? `: is "${section}" right?` : ''}`);
        else if (all > n) console.log(`note: ${path} has ${all} values: the first ${n} are here. For others, name a section: ${path}#…`);
        else if (!section && other.length) console.log(`note: ${path} also sets values in ${other.slice(0, 6).join(', ')}: name one with # to review it`);
      }
      for (const [k, v] of Object.entries(got)) { let name = k; for (let i = 2; name in tokens; i++) name = `${k}-${i}`; tokens[name] = v; } // two files may use one name
    }
    catch (e) { console.error('error: ' + path + ': ' + e.message); process.exit(1); }
  }
  const capDir = join(dir, 'captures');
  const captures = existsSync(capDir) ? ['today', 'a', 'b', 'c'].filter((o) => existsSync(join(capDir, o + '.png'))) : [];
  const id = idFrom(dir.split(/[\\/]/).filter(Boolean).pop() || '', 'review');
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, compactJson(starter(id, tokens, captures)));
  console.log(`wrote ${file}: ${Object.keys(starter(id, tokens, captures).tokens).length} tokens, ${captures.length} captures. Fill title, question, search, each summary and the values a, b and c change; then build.`);
} else if (ran(import.meta.url)) {
  // --one-file: clips go inside the page too, up to 30 MB in all, so that index.html can be sent by itself
  const args = process.argv.slice(2), one = args.includes('--one-file'), [src, outDir] = args.filter((a) => a !== '--one-file');
  if (!src || !outDir) { console.error(USAGE.build); process.exit(2); }
  if (!existsSync(src)) { console.error(`error: no file ${src}`); process.exit(1); }
  let spec;
  try { spec = expandSweep(slashed(readJson(src), dirname(resolve(src)))); } catch (e) { console.error('error: ' + src + ' is not valid JSON: ' + e.message); process.exit(1); }
  if (!spec || typeof spec !== 'object' || (spec.options !== undefined && !Array.isArray(spec.options) && !spec.text)) { console.error(`error: ${src} is not a review.json${spec?.options ? ': it looks like the feedback on one' : ''}`); process.exit(1); }
  if (spec.sweepError) { console.log('error: ' + spec.sweepError); process.exit(1); }
  if (spec.format != null) {
    const f = parseFormat(spec.format);
    if (!f || f.kind !== 'review' || f.major !== 1) { console.log(`error: format "${spec.format}": this kit builds betterartifacts.review/1.x (spec/README.md)`); process.exit(1); }
  }
  const prevFile = spec.round > 1 && histFile(src, spec.round - 1);
  if (prevFile && existsSync(prevFile)) try { spec = withHistory(spec, expandSweep(readJson(prevFile))); } catch (e) { console.log(`warn: ${prevFile}: ${e.message}`); }
  try { spec = withModels(spec, src, { save: true }); } catch (e) { console.log('error: ' + e.message); process.exit(1); }
  spec = withRounds(withOthers(spec, src), src);
  const { errors, warns, info } = check(specToHtml(spec, 'review-kit.js')), lost = lostFiles(spec, dirname(resolve(src)));
  if (lost.outside.length) errors.push(`${lost.outside.slice(0, 5).join(', ')}: files have to be in the folder of ${basename(src)} or below it. Copy them there, or put ${basename(src)} in the folder above them`);
  for (const [f, near] of lost.missing) warns.push(`${f}: ${near.startsWith('a name') ? `use ${near}` : `no such file beside ${basename(src)}${near ? `; there is ${near}` : ''}`}`);
  for (const w of warns) console.log('warn: ' + w);
  if (errors.length) { for (const e of errors) console.log('error: ' + e); process.exit(1); }
  mkdirSync(outDir, { recursive: true });
  const revisions = revisionsOf(src, spec);
  const base = dirname(resolve(src)), files = filesOf(spec, base);
  let budget;
  try { budget = revisions.length ? mediaBudget(revisions, mediaBudget(spec)) : one ? 30e6 : null; }
  catch (e) { console.error('error: ' + e.message); process.exit(1); }
  const { pictures, beside } = picturesIn(files, base, budget != null ? { each: budget, all: budget, clips: true } : {});
  if (revisions.length) console.log(`Includes ${revisions.length} earlier round(s) with all options and submitted feedback. Everyone with the page can read them.`);
  const html = specToHtml(withChanged(spec, base, beside), 'inline', pictures, revisions);
  for (const f of files) { mkdirSync(dirname(join(outDir, f)), { recursive: true }); copyFileSync(join(base, f), join(outDir, f)); }
  writeFileSync(join(outDir, 'index.html'), html);
  const page = rel(join(outDir, 'index.html')), parts = info.parts.filter((x) => x !== 'page');
  console.log(`built ${page} (${Math.round(html.length / 1024)} KB, config ${Math.round(JSON.stringify(spec).length / 102.4) / 10} KB)${beside.length ? ' + ' + beside.join(', ') + ' (send the folder, not only index.html)' : ': one file, it can be sent by itself'} | review ${info.review} r${info.round}${parts.length ? ` | parts ${parts.join(',')}` : ''}`);
  console.log(tellOf(spec, { alone: !beside.length }));
  console.log(`Look at it before you hand it over: node ${word(rel(join(root, 'look.mjs')))} ${word(page)}`);
}

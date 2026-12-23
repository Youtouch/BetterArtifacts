#!/usr/bin/env node
// Builds a review page from one JSON file, with no HTML to write: the shortest way for an agent
// in a game engine project to put proposals in front of a developer.
// Usage: node tools/review.mjs review.json out/dir
// review.json is the page config (see docs/format.md) with two extra fields:
//   "search": one or two sentences that say what the page shows (for the claude:search tag)
//   "css":    optional styles, if a panel's "html" needs them
// Files it names (captures, clips) are copied next to the page, keeping their relative paths.
// Then open out/dir/index.html, or publish the folder: docs/PIPELINES.md.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, statSync, renameSync, readdirSync, unlinkSync } from 'node:fs';
import { generator } from './version.mjs';
import { packGltf } from './gltf.mjs';
import { packCube } from './lut.mjs';
import { withSet, setFiles } from './set.mjs';
import { dirname, join, resolve, normalize, relative, isAbsolute, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check } from './check.mjs';
import { parseFormat } from './format.mjs';
import { godotTokens, setGodot, encPath, decPath } from './godot.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// kit: 'inline' puts the kit in the page (for publishing), or a path for a page that loads it.
// "sweep": "jump 10 12 14" (or {"token":"jump","values":[10,12,14]}) adds one option per value, Today with only
// that value changed: a tuning sweep in one line instead of three options.
export function expandSweep(spec) {
  if (!spec?.sweep) return spec;
  const sw = typeof spec.sweep === 'string' ? (([token, ...values]) => ({ token, values }))(spec.sweep.trim().split(/\s+/)) : spec.sweep;
  const def = String(spec.tokens?.[sw.token] ?? '');
  if (!sw.token || !(sw.token in (spec.tokens || {})) || !Array.isArray(sw.values) || !sw.values.length) return { ...spec, sweepError: `sweep: name a token from "tokens" and at least one value ("sweep": "${sw.token || 'token'} 10 12 14")` };
  const num = /^(px|ms|s|deg|%|hz|x|db)$/i.test(def.split(/\s+/)[0]) || /^-?[\d.]+\.\./.test(def.split(/\s+/)[0]);
  const unit = (def.match(/^(px|ms|s|deg|%|hz|x|db)\b/i) || [])[1] || '';
  const label = ((def.match(/(?:^|\s):(.+?)(?=\s~|$)/) || [])[1] || sw.token).replace(/_/g, ' ');
  const { sweep, ...rest } = spec, opts = [...(spec.options || [])], used = new Set(opts.map((o) => o.id));
  for (const raw of sw.values) {
    const v = num && typeof raw === 'string' && /^-?[\d.]+$/.test(raw) ? +raw : raw;
    const id = 'abcdefghijklmnopqrstuvwxyz'.split('').find((c) => !used.has(c)) || `s${used.size}`;
    used.add(id);
    const shown = `${typeof v === 'string' ? v.replace(/_/g, ' ') : v}${unit}`;
    opts.push({ id, label: `${label} ${shown}`.slice(0, 40), summary: `${opts[0]?.label || 'Today'} with ${label} at ${shown}.`, tokens: { [sw.token]: v } });
  }
  return { ...rest, options: opts };
}

/* Small pictures go in the page as well as beside it, so index.html sent on by itself still shows them, and the page can
 * copy its own pictures when it is opened from disk. Clips stay beside it. The kit looks them up by name (#rk-files). */
const PICS = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
export function picturesIn(files, base, { each = 3e6, all = 12e6 } = {}) {
  const out = {}, beside = [];
  let sum = 0;
  for (const f of files) {
    const type = PICS[f.split('.').pop().toLowerCase()], size = type ? statSync(join(base, f)).size : 0;
    if (!type || size > each || sum + size > all) { beside.push(f); continue; }
    sum += size;
    out[f] = `data:${type};base64,${readFileSync(join(base, f)).toString('base64')}`;
  }
  return { pictures: out, beside };
}
export function specToHtml(spec, kit = 'inline', pictures = null) {
  spec = expandSweep(spec);
  const { search = '', css = '', sweepError, ...cfg } = spec;
  if (sweepError) throw new Error(sweepError);
  const json = JSON.stringify(cfg, null, 1).replace(/<\//g, '<\\/');
  const kitTag = kit === 'inline'
    ? `<script>\n${readFileSync(join(root, '../kit/review-kit.js'), 'utf8').replace(/<\/script/gi, '<\\/script')}\n</script>`
    : `<script src="${escHtml(kit)}"></script>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="${escHtml(generator())}">
<title>${escHtml(cfg.title || cfg.review || 'Review')}</title>
<meta name="claude:search" content="${escHtml(search || cfg.question || cfg.title || '')}">
${css ? `<style>\n${css}\n</style>\n` : ''}</head>
<body>
<script type="application/json" id="rk-config">
${json}
</script>
${pictures && Object.keys(pictures).length ? `<script type="application/json" id="rk-files">\n${JSON.stringify(pictures)}\n</script>\n` : ''}${kitTag}
</body>
</html>
`;
}

// Relative file paths named anywhere in the config: token values, panel images and videos, option media.
export function filesOf(spec, base) {
  const out = new Set();
  const walk = (v) => {
    if (typeof v === 'string') {
      // a bare path, an image token's default with its group, label or hint after it ("image =a.png :Shot ?…"),
      const m = v.match(/^(?:image\s+)?=?([\w./-]+\.(?:png|jpe?g|gif|webp|svg|mp4|webm|mp3|ogg|wav|m4a))$/i)
        || v.match(/^(?:image|video)\b.*?(?:^|\s)=([\w./-]+\.(?:png|jpe?g|gif|webp|svg|mp4|webm|mp3|ogg|wav|m4a))(?:\s|$)/i)
        // a named background in a panel's list: "Level=stills/wide.webp"
        || v.match(/^[\w ]+=([\w./-]+\.(?:png|jpe?g|gif|webp|svg))$/i);
      if (m && !m[1].startsWith('/') && !m[1].includes('..')) {
        const f = normalize(join(base, m[1]));
        if (existsSync(f) && statSync(f).isFile()) out.add(m[1]);
      }
    } else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x);
  };
  walk(spec);
  for (const f of setFiles(spec)) if (existsSync(join(base, f)) && statSync(join(base, f)).isFile()) out.add(f); // any name a camera or a person gave it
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
const BLOCKS = ['particles', 'motion', 'sfx', 'music', 'curve', 'image', 'video'];
const tokenParts = (v) => {
  const s = String(v).trim();
  const def = s.match(/(?:^|\s)=(\S+)/), where = s.match(/(?:^|\s)~(\S+)/);
  return { kind: s.split(/\s+/)[0], def: def ? def[1] : undefined, where: where ? where[1] : undefined, text: /^text\b/.test(s) };
};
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

// ---------- rounds ----------
// Every value an option shows: Today's token defaults, then what it inherits, then its own tokens.
export function resolvedValues(spec) {
  const defs = {};
  for (const [k, v] of Object.entries(spec.tokens || {})) {
    const t = tokenParts(v);
    if (BLOCKS.includes(t.kind) || t.def === undefined) continue;
    defs[k] = t.text ? t.def.replace(/_/g, ' ') : /^-?\d+(\.\d+)?$/.test(t.def) ? Number(t.def) : t.def === 'true' || t.def === 'false' ? t.def === 'true' : t.def;
  }
  const opts = spec.options || [], byId = Object.fromEntries(opts.map((o) => [o.id, o]));
  const own = (o, seen = new Set()) => {
    if (!o || seen.has(o.id)) return {};
    seen.add(o.id);
    const base = o.extends ? own(byId[o.extends], seen) : o === opts[0] ? {} : own(opts[0], seen);
    return { ...base, ...(o.tokens || {}) };
  };
  const out = {};
  for (const o of opts) {
    const vals = { ...defs };
    Object.assign(vals, own(o)); // values keep their type, so "was" works in expressions
    out[o.id] = vals;
  }
  return out;
}

// Round N+1 marks what changed since round N by itself: "was" holds last round's value of each value that moved,
// options that weren't there get "new". Options that already say was/new keep what they say.
export function withHistory(spec, prev) {
  if (!prev || !(spec.round > 1)) return spec;
  const now = resolvedValues(spec), then = resolvedValues(prev);
  const media = (k) => /^(image|video)\b/.test(String(spec.tokens?.[k] ?? prev.tokens?.[k] ?? '')) || k === 'shot';
  const options = (spec.options || []).map((o) => {
    if (o.was || o.new) return o;
    if (!then[o.id]) return { ...o, new: true };
    const was = {};
    for (const k of new Set([...Object.keys(now[o.id]), ...Object.keys(then[o.id])])) {
      if (media(k) || !(k in now[o.id]) || !(k in then[o.id])) continue;
      if (String(now[o.id][k]).toLowerCase() !== String(then[o.id][k]).toLowerCase()) was[k] = then[o.id][k];
    }
    return Object.keys(was).length ? { ...o, was } : o;
  });
  return { ...spec, options };
}

const histFile = (src, round) => join(dirname(resolve(src)), `review.r${round}.json`);
const roundFile = (src, kind, round) => join(dirname(resolve(src)), `${kind}.r${round}.json`);

// What a mark or note was, in a few words, for the next round's checklist and the decision log.
// "leg-left (iron) of the model hero, turned 35°, tilted 18°": where a mark on a 3D model sits, for people
const onModel = (a) => `${[a.part, a.material && a.material !== a.part ? (a.part ? `(${a.material})` : a.material) : ''].filter(Boolean).join(' ')}${a.part || a.material ? ' of ' : ''}the model ${a.mesh || ''}${a.view ? `, turned ${Math.round(a.view.yaw)}°, tilted ${Math.round(a.view.pitch)}°` : ''}`;
const KIND_WORDS = { pin: 'pin', pen: 'stroke', stroke: 'stroke', loop: 'loop around', circle: 'circle', cross: 'cross out', arrow: 'arrow', span: 'note on a stretch', box: 'box around', text: 'text written on' };
function markWhat(m) {
  const on = m.model ? `on ${onModel(m.model)}` : m.on?.length ? `on ${m.on.join(', ')}` : m.region ? `at ${m.region}` : '';
  const to = m.to ? ` → ${m.to.part || m.to.region || ''}` : '';
  const at = Array.isArray(m.span) ? ` @${m.span[0]}-${m.span[1]}s` : m.t != null ? ` @${m.t}s` : '';
  const tags = Array.isArray(m.tags) && m.tags.length ? ` [${m.tags.join(', ')}]` : '', pri = ['high', 'medium', 'low'].includes(m.priority) ? ` (priority ${m.priority})` : '';
  const also = m.also ? ` (the same note ${[m.also.options?.length ? `also on ${m.also.options.join(', ')}` : '', m.also.times?.length ? `also at ${m.also.times.map((t) => `${t}s`).join(', ')}` : ''].filter(Boolean).join('; ')})` : '';
  return `${m.meaning || ''} ${KIND_WORDS[m.kind] || m.kind || 'mark'} ${on}${to}${at}${tags}${pri}${also}`.replace(/\s+/g, ' ').trim();
}
// The timing the person tried on an option: "hold 0.10 s at 0.42 s; cut 0.60-0.72 s (2.10 s becomes 2.08 s)".
const secs = (n) => (+n).toFixed(2);
export const editWords = (e) => (e.do === 'hold' ? `hold ${secs(e.seconds)} s at ${secs(e.at)} s` : e.do === 'cut' ? `cut ${secs(e.from)}-${secs(e.to)} s` : `${secs(e.from)}-${secs(e.to)} s at ${e.rate}×`);
export const retimeWords = (rt) => `${(rt.edits || []).map(editWords).join('; ')}${Array.isArray(rt.length) ? ` (${secs(rt.length[0])} s becomes ${secs(rt.length[1])} s)` : ''}`;
// A reply is text or { status, text }. From text alone: "done: …", "won't do: …", a question mark at the end.
export function replyStatus(v) {
  if (v && typeof v === 'object') return { status: ['done', 'question', 'wontdo', 'answered'].includes(v.status) ? v.status : v.text ? 'answered' : 'open', reply: String(v.text || '') };
  const t = String(v || '').trim();
  if (!t) return { status: 'open', reply: '' };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  if (/^(done|fixed|changed)\b[:.,]?\s*/i.test(t)) return { status: 'done', reply: cap(t.replace(/^(done|fixed|changed)\b[:.,]?\s*/i, '')) || t };
  if (/^(won'?t( do)?|not doing( it)?|skipped?|no)\b[:.,]?\s*/i.test(t)) return { status: 'wontdo', reply: cap(t.replace(/^(won'?t( do)?|not doing( it)?|skipped?|no)\b[:.,]?\s*/i, '')) || t };
  if (/\?\s*$/.test(t)) return { status: 'question', reply: t };
  return { status: 'answered', reply: t };
}
/**
 * Round N's checklist on round N+1's page: every mark, option note and the overall note the developer wrote,
 * each with the agent's answer from the reply file (status done, question, wontdo, answered or open).
 */
export function lastRoundOf(fb, reply = {}, round) {
  fb = feedbackDoc(fb);
  const rep = reply?.replies || {}, items = [];
  for (const [id, f] of Object.entries(fb.options || {})) {
    for (const m of f.marks || []) {
      const key = `${id}#${m.n}`, r = replyStatus(rep[key] ?? (m.id && rep[m.id]));
      items.push({ key, option: id, label: f.label || id, what: markWhat(m) + (m.by ? ` (${m.by})` : ''), said: m.label || '', ...(Array.isArray(m.at) ? { at: m.at } : {}), ...(m.t != null ? { t: m.t } : {}), ...(Array.isArray(m.span) ? { span: m.span } : {}), ...(m.screen ? { screen: m.screen } : {}), ...(m.model ? { model: m.model } : {}), ...r });
    }
    if (f.retime?.edits?.length) items.push({ key: `${id}#timing`, option: id, label: f.label || id, what: 'timing', said: retimeWords(f.retime), t: f.retime.edits[0].at ?? f.retime.edits[0].from, ...replyStatus(rep[`${id}#timing`]) });
    if (f.note) items.push({ key: `${id}#note`, option: id, label: f.label || id, what: 'note', said: f.note, ...replyStatus(rep[`${id}#note`] ?? reply?.notes?.[id]) });
  }
  if (fb.overall) items.push({ key: 'overall', option: '', label: 'Overall', what: '', said: fb.overall, ...replyStatus(rep.overall ?? reply?.message) });
  return { round: fb.round || round, items };
}
/** The decision log: one entry per earlier round, from review.r<K>.json, feedback.r<K>.json and reply.r<K>.json. */
export function historyOf(src, upTo) {
  const out = [];
  for (let k = 1; k < upTo; k++) {
    const f = roundFile(src, 'feedback', k);
    if (!existsSync(f)) continue;
    let fb, spec = {}, reply = {}, after = {};
    try { fb = feedbackDoc(readJson(f)); } catch { continue; }
    try { spec = expandSweep(readJson(histFile(src, k))); } catch {}
    try { reply = readJson(roundFile(src, 'reply', k)); } catch {}
    try { after = k + 1 < upTo ? readJson(histFile(src, k + 1)) : readJson(src); } catch {}
    let next = {}; // round k+1's feedback: what the developer said about how round k's notes were closed
    try { if (k + 1 < upTo) next = feedbackDoc(readJson(roundFile(src, 'feedback', k + 1))); } catch {}
    const lr = Object.entries(next.lastRound || {}), keysOf = (f) => lr.filter(([, v]) => f(v || {})).map(([key]) => key);
    const retest = { settled: keysOf((v) => v.ok === true), still: keysOf((v) => v.ok === false), retested: keysOf((v) => v.retested && v.ok != null) };
    // what was picked, with the developer's own changes, and that round's Today: every value, so a later page can
    // show either one again beside another round
    let values = null, today = null, todayLabel = '';
    try {
      const all = resolvedValues(expandSweep(spec)), f = fb.pick ? fb.options?.[fb.pick] : null, first = (spec.options || [])[0];
      if (f?.values && typeof f.values === 'object') values = { ...f.values };
      else if (fb.pick && all[fb.pick]) { values = { ...all[fb.pick] }; for (const [t, ba] of Object.entries(f?.tokens || {})) if (Array.isArray(ba)) values[t] = ba[1]; }
      if (first && all[first.id]) { today = all[first.id]; todayLabel = first.label || first.id; }
    } catch {}
    const label = (id) => fb.options?.[id]?.label || (spec.options || []).find((o) => String(o.id) === String(id))?.label || id;
    const stars = {};
    for (const [id, o] of Object.entries(fb.options || {})) if (o.rating) stars[label(id)] = o.rating;
    out.push({
      round: k, date: fb.sentAt || fb.updatedAt || '', question: spec.question || fb.question || '',
      pick: fb.pick || null, pickLabel: fb.pick ? label(fb.pick) : '', stars, overall: fb.overall || '',
      ...(APPROVALS.includes(fb.approval) ? { approval: fb.approval } : {}),
      reviewers: fb.reviewers || (fb.reviewer ? [fb.reviewer] : []),
      message: reply.message || '', decision: reply.decision || '', changes: Array.isArray(after.changes) ? after.changes : [],
      ...(retest.settled.length || retest.still.length ? { retest } : {}),
      ...(values ? { values } : {}), ...(today ? { todayValues: today, todayLabel } : {}),
    });
  }
  return out;
}
/**
 * "others": ["feedback/sam.feedback.json", ...] puts colleagues' feedback for this round in the page, beside the
 * reviewer's own (read-only): what each picked, their stars, notes and marks. Only what the page shows is kept.
 */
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
export function withModels(spec0, src) {
  const spec = withFrames(withLuts(withSounds(withSet(spec0, src), src), src), src), models = spec?.data?.models;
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

export function withOthers(spec, src) {
  if (!Array.isArray(spec.others) || !spec.others.some((x) => typeof x === 'string')) return spec;
  const base = dirname(resolve(src)), others = [];
  for (const x of spec.others) {
    let d = x;
    if (typeof x === 'string') try { d = feedbackDoc(readJson(join(base, x))); } catch (e) { console.log(`warn: ${x}: ${e.message}`); continue; }
    if (!d?.options || !d.reviewer) { console.log(`warn: ${typeof x === 'string' ? x : 'others'}: not a feedback file with a reviewer name`); continue; }
    const options = Object.fromEntries(Object.entries(d.options).map(([id, f]) => [id, {
      label: f.label, ...(f.rating ? { rating: f.rating } : {}), ...(f.note ? { note: f.note } : {}), ...(f.retime?.edits?.length ? { retime: f.retime } : {}),
      ...(f.marks?.length ? { marks: f.marks.map(({ n, id, kind, at, meaning, label, screen, t, span, tags, priority, model, also }) => ({ n, ...(also ? { also } : {}), ...(typeof id === 'string' ? { id } : {}), at, meaning, label, ...(screen ? { screen } : {}), ...(kind === 'span' ? { kind } : {}), ...(Array.isArray(span) ? { span, t } : {}), ...(Array.isArray(tags) && tags.length ? { tags } : {}), ...(priority ? { priority } : {}), ...(model ? { model } : {}) })) } : {}),
    }]));
    // what they said about notes (replies, resolved), without anything else from their file
    const team = (Array.isArray(d.team) ? d.team : []).filter((e) => e && typeof e.on === 'string')
      .map((e) => ({ on: e.on, ...(typeof e.id === 'string' ? { id: e.id } : {}),
        ...(Array.isArray(e.replies) && e.replies.length ? { replies: e.replies.filter((y) => y && typeof y.text === 'string').map((y) => ({ text: y.text, ...(y.at ? { at: y.at } : {}) })) } : {}),
        ...(typeof e.resolved?.done === 'boolean' ? { resolved: { done: e.resolved.done, at: String(e.resolved.at || '') } } : {}),
        ...(typeof e.pinned?.done === 'boolean' ? { pinned: { done: e.pinned.done, at: String(e.pinned.at || '') } } : {}),
        ...(Array.isArray(e.reactions) && e.reactions.length ? { reactions: e.reactions.filter((y) => typeof y === 'string') } : {}),
        ...(typeof e.assigned?.to === 'string' ? { assigned: { to: e.assigned.to, at: String(e.assigned.at || '') } } : {}) }))
      .filter((e) => e.replies || e.resolved || e.pinned || e.reactions?.length || e.assigned);
    others.push({ reviewer: d.reviewer, round: d.round, pick: d.pick || null, overall: d.overall || '', options, ...(team.length ? { team } : {}),
      ...(['approved', 'approved-with-changes', 'changes-required'].includes(d.approval) ? { approval: d.approval } : {}), ...(d.status ? { status: d.status } : {}), ...(d.sentAt ? { sentAt: d.sentAt } : {}) });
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
    try { out.lastRound = lastRoundOf(readJson(fbFile), reply, round - 1); } catch (e) { console.log(`warn: ${fbFile}: ${e.message}`); }
    if (!out.lastRound?.items.length) delete out.lastRound;
  }
  if (!out.history) { const h = historyOf(src, round); if (h.length) out.history = h; }
  return out;
}
const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
/**
 * Several reviewers' feedback files for one round, as one feedback file: votes (who picked what, average stars), every
 * note and mark with who made it (marks numbered again, so the reply file has one key per mark), values two reviewers
 * set differently listed as conflicts, and parts that more than one reviewer marked. `next` takes the result as it is.
 */
/* Issues for a tracker, from a feedback file or a merged one: one per mark that asks for something (dislike,
 * change, idea; likes only with all), one per option note line, one per last-round note marked "not yet".
 * The page never talks to a tracker: the agent turns these into issues with its own tools, after the developer
 * says yes. Each keeps its reference (b#2), the one the reply file uses, so the agent can close the loop. */
export function feedbackIssues(doc, { all = false } = {}) {
  if (!doc || typeof doc.options !== 'object') throw new Error('not a feedback file: no "options"');
  const one = (s, n = 80) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const kinds = { pin: 'pin', pen: 'stroke', loop: 'loop', circle: 'circle', cross: 'cross out', arrow: 'arrow', span: 'note' };
  const from = `From the review "${doc.title || doc.review}" (${doc.review}, round ${doc.round})`;
  const out = [];
  for (const [id, f] of Object.entries(doc.options)) {
    const where = f.where || {}, opt = `option ${id} "${f.label || id}"`;
    for (const m of f.marks || []) {
      if (m.meaning === 'like' && !all) continue;
      if (m.resolved && !all) continue; // someone on the team settled it
      const on = m.kind === 'span' ? 'a stretch of the timeline' : m.model ? onModel(m.model) : m.on?.length ? m.on.join(', ') : m.region || 'the picture';
      const place = (m.on || []).map((p) => where[p]).find(Boolean) || '';
      const what = m.label ? cap(m.label) : `${cap(m.meaning || 'note')} ${kinds[m.kind] || m.kind} on ${on}`;
      const by = m.by || doc.reviewer || '';
      const body = [
        `${from}, ${opt}.`,
        `${cap(m.meaning || 'note')} ${kinds[m.kind] || m.kind} on ${on}${m.at ? ` at (${m.at.join(', ')}) of the screen` : ''}${m.to ? `, pointing to ${m.to.part || m.to.region}` : ''}.`,
        m.label ? `"${m.label}"${by ? ` (${by})` : ''}` : by ? `From ${by}.` : '',
        place ? `In the game: ${place}` : '',
        Array.isArray(m.span) ? `From ${m.span[0]} s to ${m.span[1]} s${m.moment ? ` (from ${m.moment})` : ''}: the whole stretch, not one moment.` : m.t != null ? `At ${m.t} s${m.moment ? ` (${m.moment})` : ''}.` : '',
        m.play?.presses?.length ? `Input before the mark (last ${m.play.seconds} s): ${m.play.presses.map((p) => `${p.key} at ${p.at} s for ${p.held} s`).join(', ')}.` : '',
        m.clip ? `Video of those seconds: ${m.clip} (sent beside the feedback).` : '',
        m.screen ? `On the ${m.screen} screen.` : '', m.seenAs ? `Seen in the ${m.seenAs} check.` : '',
        m.thread?.length ? `Replies: ${m.thread.map((x) => `${x.by}: "${x.text}"`).join(' / ')}` : '',
        m.assigned?.to ? `For ${m.assigned.to}${m.assigned.by && m.assigned.by !== m.assigned.to ? ` (assigned by ${m.assigned.by})` : ''}.` : '',
        m.reactions?.['👍']?.length ? `Agreed by ${m.reactions['👍'].join(', ')}.` : '', m.reactions?.['👎']?.length ? `Disagreed: ${m.reactions['👎'].join(', ')}.` : '',
        `Reference: ${id}#${m.n} (answer it as ${id}#${m.n} in the reply file).`,
      ].filter(Boolean).join('\n');
      out.push({ ref: `${id}#${m.n}`, title: one(`${what} (${f.label || id}, ${on})`), body, assignee: m.assigned?.to || '', labels: ['review', m.meaning || 'note', ...(m.resolved ? ['resolved'] : []), ...(m.pinned ? ['pinned'] : []), ...(Array.isArray(m.tags) ? m.tags.map((t) => String(t).trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean) : []), ...(['high', 'medium', 'low'].includes(m.priority) ? [`priority-${m.priority}`] : [])], option: id, part: on, where: place, by, ...(Array.isArray(m.span) ? { t: m.span[0], end: m.span[1] } : Number.isFinite(m.t) ? { t: m.t } : {}), meaning: m.meaning || 'note', said: m.label || '', priority: m.priority || '' });
    }
    for (const x of f.retimes || (f.retime?.edits?.length ? [{ by: doc.reviewer || '', ...f.retime }] : [])) out.push({ ref: `${id}#timing`, title: one(`Timing: ${x.edits.map(editWords).join('; ')} (${f.label || id})`), body: `${from}, the timing ${x.by || 'they'} tried on ${opt} and want${x.by ? 's' : ''}:\n${retimeWords(x)}`, labels: ['review', 'change', 'timing'], option: id, part: '', where: '', by: x.by });
    if (f.note) String(f.note).split('\n').filter((s) => s.trim()).forEach((line, i) => {
      const mm = doc.reviewers && /^([^:]{1,40}): (.*)$/.exec(line), by = mm ? mm[1] : doc.reviewer || '', text = mm ? mm[2] : line;
      out.push({ ref: `${id}:note${i ? i + 1 : ''}`, title: one(`${cap(text)} (${f.label || id})`), body: `${from}, note on ${opt}${by ? ` from ${by}` : ''}:\n"${text}"`, labels: ['review', 'note'], option: id, part: '', where: '', by });
    });
  }
  for (const [k, v] of Object.entries(doc.lastRound || {})) if (v?.ok === false) {
    out.push({ ref: k, title: one(`Not settled yet: ${v.text || k}`), body: `${from}: the developer says your answer to last round's note ${k} didn't settle it${v.text ? `:\n"${v.text}"` : '.'}`, labels: ['review', 'reopened'], option: k.split('#')[0], part: '', where: '', by: doc.reviewer || '' });
  }
  if (all && doc.overall) out.push({ ref: 'overall', title: one(`Overall: ${doc.overall}`), body: `${from}, overall:\n${doc.overall}`, labels: ['review', 'note'], option: '', part: '', where: '', by: doc.reviewer || '' });
  return out;
}
// Seconds as timecode (non-drop) at a whole frame rate: 01:00:01:12
function timecode(s, fps) {
  const f = Math.max(0, Math.round(s * fps)), p = (n) => String(n).padStart(2, '0');
  return [Math.floor(f / fps / 3600), Math.floor(f / fps / 60) % 60, Math.floor(f / fps) % 60, f % fps].map(p).join(':');
}
/** The notes with a time as a marker EDL, the file DaVinci Resolve reads with Timelines > Import > Timeline Markers from EDL.
 * One option at a time, since each option is its own cut; `start` is where the timeline begins (Resolve: 01:00:00:00). */
export function markersEdl(list, { fps = 30, start = '01:00:00:00', title = 'Review notes' } = {}) {
  const m = /^(\d+):(\d+):(\d+)[:;](\d+)$/.exec(start);
  if (!m) throw new Error(`--start ${start}: write it as 01:00:00:00`);
  if (!Number.isInteger(+fps) || fps < 1 || fps > 240) throw new Error(`--fps ${fps}: a whole number of frames a second`);
  const from = +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / fps, COLOR = { dislike: 'Red', change: 'Yellow', like: 'Green', idea: 'Blue' };
  const text = (s) => String(s).replace(/[|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const at = list.filter((x) => Number.isFinite(x.t)).sort((a, b) => a.t - b.t), used = new Set();
  const L = [`TITLE: ${text(title)}`, 'FCM: NON-DROP FRAME', ''];
  at.forEach((x, i) => {
    let f = Math.round(x.t * fps);
    while (used.has(f)) f++; // one marker to a frame
    used.add(f);
    const a = timecode(from + f / fps, fps), b = timecode(from + (f + 1) / fps, fps), len = x.end > x.t ? Math.max(1, Math.round((x.end - x.t) * fps)) : 1, n = String(i + 1).padStart(3, '0');
    L.push(`${n}  001      V     C        ${a} ${b} ${a} ${b}  `, ` |C:ResolveColor${COLOR[x.meaning] || 'Blue'} |M:${text(`${x.by ? `${x.by}: ` : ''}${x.said || x.meaning} (${x.ref})`)} |D:${len}`, '');
  });
  return { text: L.join('\r\n') + '\r\n', markers: at.length, timeless: list.length - at.length };
}
export function issuesText(list, format = 'md', doc = {}) {
  if (format === 'jira') { // Jira's importer: Summary is the one field it needs, and each label sits in its own Labels column
    const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`, n = Math.max(1, ...list.map((x) => x.labels.length));
    const PRI = { high: 'High', medium: 'Medium', low: 'Low' };
    return [['Summary', 'Issue Type', 'Priority', 'Description', ...Array(n).fill('Labels')].join(','),
      ...list.map((x) => [x.title, x.labels.includes('bug') ? 'Bug' : 'Task', PRI[x.priority] || 'Medium', x.assignee ? `${x.body}\nAssign to: ${x.assignee}` : x.body, ...Array.from({ length: n }, (_, i) => (x.labels[i] || '').replace(/\s+/g, '-'))].map(q).join(','))].join('\r\n') + '\r\n';
  }
  if (format === 'json' || format === 'github') return JSON.stringify(list.map(({ title, body, labels }) => ({ title, body, labels })), null, 1) + '\n';
  if (format === 'csv') {
    const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    return ['Title,Description,Labels,Reference,Option,Part,Where,Reviewer,Assignee', ...list.map((x) => [x.title, x.body, x.labels.join(' '), x.ref, x.option, x.part, x.where, x.by, x.assignee || ''].map(q).join(','))].join('\r\n') + '\r\n';
  }
  const L = [`# Issues from ${doc.title || doc.review || 'the review'}${doc.round ? `, round ${doc.round}` : ''}`, ''];
  for (const x of list) L.push(`- [ ] **${x.title}** \`${x.ref}\` ${x.labels.filter((l) => l !== 'review').map((l) => `#${l}`).join(' ')}${x.assignee ? ` → ${x.assignee}` : ''}`, ...x.body.split('\n').map((s) => `  ${s}`), '');
  if (!list.length) L.push('Nothing to file: no notes or marks that ask for a change.');
  return L.join('\n');
}

export function mergeFeedback(list, { expect = [] } = {}) {
  const docs = list.map(feedbackDoc).filter((d) => d && d.options && d.status !== 'merged');
  if (!docs.length) throw new Error('no feedback files to merge');
  const f0 = docs[0];
  for (const d of docs) {
    if (String(d.review) !== String(f0.review)) throw new Error(`files are for different reviews: ${f0.review} and ${d.review}`);
    if (+d.round !== +f0.round) throw new Error(`files are from different rounds: ${f0.round} and ${d.round}`);
  }
  const by = new Map(); // one file per reviewer: the newest wins
  docs.forEach((d, i) => {
    const name = oneLine(d.reviewer) || `Reviewer ${i + 1}`, k = name.toLowerCase(), prev = by.get(k);
    if (!prev || String(d.sentAt || d.updatedAt || '') >= String(prev.doc.sentAt || prev.doc.updatedAt || '')) by.set(k, { name, doc: d });
  });
  const rs = [...by.values()], names = rs.map((r) => r.name);
  const ids = [...new Set(rs.flatMap((r) => Object.keys(r.doc.options || {})).concat(rs.map((r) => r.doc.pick).filter(Boolean)))].sort((a, b) => (a === 'today' ? -1 : b === 'today' ? 1 : a.localeCompare(b)));
  const labelOf = (id) => rs.map((r) => r.doc.options?.[id]?.label).find(Boolean) || id;
  const avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
  const votes = {};
  for (const id of ids) {
    const picks = rs.filter((r) => r.doc.pick === id).map((r) => r.name);
    const stars = Object.fromEntries(rs.filter((r) => +r.doc.options?.[id]?.rating).map((r) => [r.name, +r.doc.options[id].rating]));
    if (picks.length || Object.keys(stars).length) votes[id] = { label: labelOf(id), picks, stars, avg: avg(Object.values(stars)) };
  }
  const ranked = Object.entries(votes).sort(([, a], [, b]) => b.picks.length - a.picks.length || (b.avg || 0) - (a.avg || 0));
  const top = ranked[0], second = ranked[1];
  const tie = top && second && top[1].picks.length === second[1].picks.length && (top[1].avg || 0) === (second[1].avg || 0);
  const pick = top && top[1].picks.length && !tie ? top[0] : null;
  const options = {}, conflicts = [], spots = new Map(), byNote = new Map(); // "name|id:b#m3" and "name|ref:b#2" -> the merged mark
  for (const id of ids) {
    const out = { label: labelOf(id) }, notes = [], marks = [], tokens = {}, seen = {};
    for (const r of rs) {
      const f = r.doc.options?.[id];
      if (!f) continue;
      if (f.note) notes.push(`${r.name}: ${f.note}`);
      if (f.retime?.edits?.length) (out.retimes ||= []).push({ by: r.name, ...f.retime });
      for (const m of f.marks || []) {
        const mm = { ...m, n: marks.length + 1, by: r.name };
        marks.push(mm);
        const who = r.name.toLowerCase();
        byNote.set(`${who}|ref:${id}#${m.n}`, mm);
        if (typeof m.id === 'string') byNote.set(`${who}|id:${id}#${m.id}`, mm);
        for (const p of m.on || []) { const k = `${id}|${p}`; if (!spots.has(k)) spots.set(k, new Set()); spots.get(k).add(r.name); }
      }
      for (const [k, v] of Object.entries(f.tokens || {})) (seen[k] ||= []).push([r.name, v]);
      if (f.layout) out.layout = { ...(out.layout || {}), ...Object.fromEntries(Object.entries(f.layout).map(([p, e]) => [p, { ...e, by: r.name }])) };
      if (f.backToLastRound) out.backToLastRound = [...new Set([...(out.backToLastRound || []), ...f.backToLastRound])];
      if (f.from) { out.from = f.from; out.by = r.name; }
    }
    for (const [k, list] of Object.entries(seen)) {
      if (new Set(list.map(([, v]) => JSON.stringify(v[1]))).size === 1) tokens[k] = list[0][1];
      else conflicts.push({ option: id, token: k, values: Object.fromEntries(list.map(([n, v]) => [n, v[1]])) });
    }
    if (notes.length) out.note = notes.join('\n');
    if (marks.length) out.marks = marks;
    if (Object.keys(tokens).length) out.tokens = tokens;
    if (votes[id]?.avg) out.rating = Math.round(votes[id].avg);
    // two reviewers' own versions of the same option stay apart
    const key = out.from && options[id] ? `${id}-${out.by.toLowerCase().replace(/[^\w-]+/g, '-')}` : id;
    if (Object.keys(out).length > 1) options[key] = out;
  }
  const set = mergeSet(rs);
  const overall = rs.filter((r) => r.doc.overall).map((r) => `${r.name}: ${r.doc.overall}`).join('\n');
  const lastRound = {};
  for (const r of rs) for (const [k, v] of Object.entries(r.doc.lastRound || {})) {
    const x = (lastRound[k] ||= { by: {} });
    x.by[r.name] = v;
  }
  for (const x of Object.values(lastRound)) {
    const vs = Object.values(x.by);
    if (vs.some((v) => v.ok === false)) x.ok = false; else if (vs.every((v) => v.ok === true)) x.ok = true;
    const t = Object.entries(x.by).filter(([, v]) => v.text).map(([n, v]) => `${n}: ${v.text}`).join('; ');
    if (t) x.text = t;
  }
  const team = teamOnMarks(rs, byNote);
  const apply = pick ? rs.find((r) => r.doc.pick === pick && r.doc.apply?.option === pick)?.doc.apply : null;
  const agree = [...spots].filter(([, s]) => s.size > 1).map(([k, s]) => { const [option, part] = k.split('|'); return { option, part, by: [...s] }; });
  const doc = {
    format: 'betterartifacts.feedback/1.3', kit: 'betterartifacts/review.mjs merge', review: f0.review, round: f0.round, title: f0.title || '', question: f0.question || '',
    status: 'merged', updatedAt: docs.map((d) => d.sentAt || d.updatedAt || '').sort().pop() || new Date().toISOString(),
    reviewers: names, ...notYet(expect, names), pick, votes, ...(set ? { set } : {}), overall, options,
    ...approvalsOf(rs),
    ...(rs.some((r) => r.doc.setup && typeof r.doc.setup === 'object') ? { setups: Object.fromEntries(rs.filter((r) => r.doc.setup && typeof r.doc.setup === 'object').map((r) => [r.name, r.doc.setup])) } : {}),
    ...(Object.keys(lastRound).length ? { lastRound } : {}), ...(team.length ? { team } : {}), ...(conflicts.length ? { conflicts } : {}), ...(agree.length ? { sameSpot: agree } : {}), ...(apply ? { apply } : {}),
  };
  doc.digest = mergedDigest(doc, tie && ranked.filter(([, v]) => v.picks.length === top[1].picks.length && (v.avg || 0) === (top[1].avg || 0)).map(([id]) => id));
  return doc;
}
// What each reviewer said about the pictures of a set: every picture with who said what, and the verdict they agree on.
const SET_VERDICTS = { choose: ['keep', 'maybe', 'no'], changes: ['accept', 'reject'] };
function mergeSet(rs) {
  const docs = rs.filter((r) => Array.isArray(r.doc.set?.items)), items = new Map();
  if (!docs.length) return null;
  for (const r of docs) for (const x of r.doc.set.items) {
    if (!x || x.id == null) continue;
    const it = items.get(x.id) || items.set(x.id, { id: x.id, file: x.file || String(x.id), by: {} }).get(x.id);
    if (x.verdict) (it.by[x.verdict] ||= []).push(r.name);
    if (x.note) it.note = [it.note, `${r.name}: ${x.note}`].filter(Boolean).join('\n');
  }
  const list = [...items.values()].map(({ by, ...x }) => { const said = Object.keys(by); return { ...x, ...(said.length === 1 && by[said[0]].length === docs.length ? { verdict: said[0] } : {}), ...(said.length ? { by } : {}) }; });
  const s = docs[0].doc.set;
  return { ask: s.ask, total: s.total, ...(s.limit ? { limit: s.limit } : {}), items: list };
}
function mergedSetLines(s) {
  const L = [], names = (l) => l.map((x) => x.file).join(', '), agreed = (v) => s.items.filter((x) => x.verdict === v), split = s.items.filter((x) => x.by && !x.verdict);
  for (const v of SET_VERDICTS[s.ask] || []) if (agreed(v).length && v !== 'no') L.push(`EVERYONE SAYS ${v.toUpperCase()} ${agreed(v).length} of ${s.total}: ${names(agreed(v))}`);
  for (const x of split) L.push(`NOT AGREED ${x.file}: ${Object.entries(x.by).map(([v, who]) => `${v} (${who.join(', ')})`).join(', ')}`);
  for (const x of s.items) for (const n of String(x.note || '').split('\n').filter(Boolean)) L.push(`  note on ${x.file} ${n.replace(/^([^:]+): /, '$1: "')}"`);
  return L;
}
// The team from review.json "reviewers" (or --expect) who sent nothing in these files.
function notYet(expect, names) {
  const want = (Array.isArray(expect) ? expect : []).map((x) => oneLine(typeof x === 'object' ? x?.name : x)).filter(Boolean);
  const left = want.filter((n) => !names.some((x) => x.toLowerCase() === n.toLowerCase()));
  return left.length ? { notYet: left } : {};
}
function mergedDigest(d, tie) {
  const L = [], q = (s) => `"${oneLine(s).slice(0, 600)}"`, fv = (v) => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : String(v));
  L.push(`REVIEW ${d.review} r${d.round}: ${d.title} (${d.reviewers.length} reviewers: ${d.reviewers.join(', ')})`);
  if (d.question) L.push(`Q: ${d.question}`);
  if (d.notYet?.length) L.push(`NOT YET ${d.notYet.join(', ')}: no feedback from them in these files. Ask the developer whether to wait before you build.`);
  const vs = Object.entries(d.votes).sort(([, a], [, b]) => b.picks.length - a.picks.length || (b.avg || 0) - (a.avg || 0));
  if (vs.length) L.push(`VOTES ${vs.map(([id, v]) => `${id} ${q(v.label)} ${v.picks.length}${v.picks.length ? ` (${v.picks.join(', ')})` : ''}${v.avg ? ` ★${v.avg}` : ''}`).join(' | ')}`);
  if (d.set) L.push(...mergedSetLines(d.set));
  if (d.pick || vs.length || !d.set) L.push(d.pick ? `PICK ${d.pick} ${q(d.votes[d.pick].label)} (most votes)` : tie?.length ? `PICK none: a tie between ${tie.join(' and ')}. Ask the developer.` : 'PICK none');
  if (d.approval) L.push(`${APPROVAL_LINE[d.approval]}${Object.keys(d.approvals || {}).length > 1 ? ` (the strictest: ${Object.entries(d.approvals).map(([n, a]) => `${n} ${a}`).join(', ')})` : ''}`);
  for (const [n, x] of Object.entries(d.setups || {})) L.push(`SETUP ${n}: ${[`${x.browser || '?'}${x.os ? ` on ${x.os}` : ''}`, x.refreshHz ? `${x.refreshHz} Hz` : '', x.fps && x.refreshHz && x.fps < x.refreshHz * 0.9 ? `ran at ${x.fps} fps` : '', Array.isArray(x.input) && x.input.length ? `input: ${x.input.join(', ')}` : ''].filter(Boolean).join('; ')}`);
  for (const s of d.sameSpot || []) L.push(`SAME SPOT [${s.part}] on ${s.option}: marked by ${s.by.join(', ')}`);
  for (const c of d.conflicts || []) L.push(`DISAGREE ${c.option} ${c.token}: ${Object.entries(c.values).map(([n, v]) => `${n} ${fv(v)}`).join(', ')}`);
  for (const line of String(d.overall || '').split('\n').filter(Boolean)) L.push(`OVERALL ${line.replace(/^([^:]+): /, '$1: "')}"`);
  for (const [k, x] of Object.entries(d.lastRound || {})) L.push(`LAST ROUND ${k}: ${x.ok === true ? 'agreed' : x.ok === false ? 'not yet' : 'mixed'}${x.text ? ` "${oneLine(x.text)}"` : ''}`);
  for (const [id, f] of Object.entries(d.options)) {
    if (!f.note && !f.marks && !f.tokens && !f.layout && !f.from && !f.retimes) continue;
    L.push(`[${id}] ${q(f.label)}${f.from ? ` (${f.by}'s version, from ${f.from})` : ''}`);
    for (const n of String(f.note || '').split('\n').filter(Boolean)) L.push(`  note ${n.replace(/^([^:]+): /, '$1: "')}"`);
    for (const x of f.retimes || []) L.push(`  timing ${x.by} tried and wants: ${retimeWords(x)}`);
    if (f.tokens) L.push(`  values: ${Object.entries(f.tokens).map(([k, [a, b]]) => `${k} ${fv(a)}→${fv(b)}`).join('; ')}`);
    if (f.layout) L.push(`  layout: ${Object.entries(f.layout).map(([p, e]) => `${p} (${e.by})`).join('; ')}`);
    for (const m of f.marks || []) {
      L.push(`  ${m.n}. ${markWhat(m)}${m.label ? ` ${q(m.label)}` : ''} (${m.by})`);
      for (const x of m.thread || []) L.push(`     ↳ ${x.by}: ${q(x.text)}`);
      if (m.reactions) L.push(`     ${Object.entries(m.reactions).map(([y, ns]) => `${y} ${ns.join(', ')} (${REACTION_WORDS[y] || 'reacted'})`).join(' | ')}`);
      if (m.assigned) L.push(`     → for ${m.assigned.to}${m.assigned.by !== m.assigned.to ? ` (assigned by ${m.assigned.by})` : ''}`);
      if (m.pinned) L.push(`     📌 pinned by ${m.pinned.by}: keep in sight`);
      if (m.resolved) L.push(`     ✓ resolved by ${m.resolved.by}: settled, nothing to do`);
    }
  }
  for (const x of d.team || []) { for (const y of x.replies || []) L.push(`ON ${x.on} (not in these files) ${x.by}: ${q(y.text)}`); if (x.resolved?.done) L.push(`ON ${x.on} (not in these files) resolved by ${x.by}`); if (x.pinned?.done) L.push(`ON ${x.on} (not in these files) pinned by ${x.by}`); if (x.assigned?.to) L.push(`ON ${x.on} (not in these files) assigned to ${x.assigned.to} by ${x.by}`); }
  if (d.apply?.set?.length) L.push(`APPLY ${d.apply.option}: ${d.apply.set.map((x) => `${x.src || x.token}=${x.value}`).join('; ')}`);
  return L.join('\n');
}
// What reviewers said on notes (Review Format 1.3 `team`), put on the merged marks they are about: each reply goes in
// the mark's `thread` with who wrote it, oldest first; the newest resolve or reopen from anyone decides `resolved`. What is about a note that none of these files has stays in
// `team`, with `by`.
const REACTION_WORDS = { '👍': 'agree', '👎': 'disagree', '❤️': 'love it', '👀': 'looking into it', '❓': 'unclear' };
function teamOnMarks(rs, byNote) {
  const left = [], last = new Map(), asgs = new Map(), pins = new Map(); // the newest resolve or reopen, assignment and pin or unpin, per mark
  for (const r of rs) for (const e of Array.isArray(r.doc.team) ? r.doc.team : []) {
    const m = /^(?:(.+):)?([^:#\s]+#\d+)$/.exec(String(e?.on || ''));
    if (!m) continue;
    const who = (m[1] ?? r.name).toLowerCase(), mark = (typeof e.id === 'string' && byNote.get(`${who}|id:${m[2].split('#')[0]}#${e.id}`)) || byNote.get(`${who}|ref:${m[2]}`);
    const replies = (Array.isArray(e.replies) ? e.replies : []).filter((y) => y && typeof y.text === 'string' && y.text.trim());
    const res = e.resolved && typeof e.resolved.done === 'boolean' ? { by: r.name, done: e.resolved.done, at: String(e.resolved.at || '') } : null;
    const pin = e.pinned && typeof e.pinned.done === 'boolean' ? { by: r.name, done: e.pinned.done, at: String(e.pinned.at || '') } : null;
    const rx = [...new Set((Array.isArray(e.reactions) ? e.reactions : []).filter((y) => REACTION_WORDS[y]))];
    const asg = e.assigned && typeof e.assigned.to === 'string' ? { to: e.assigned.to.trim(), by: r.name, at: String(e.assigned.at || '') } : null;
    if (!mark) { if (replies.length || res || pin || rx.length || asg) left.push({ ...e, by: r.name }); continue; }
    if (pin && (!pins.has(mark) || pin.at >= pins.get(mark).at)) pins.set(mark, pin);
    if (asg && (!asgs.has(mark) || asg.at >= asgs.get(mark).at)) asgs.set(mark, asg);
    for (const y of rx) ((mark.reactions ||= {})[y] ||= []).push(r.name);
    if (replies.length) (mark.thread ||= []).push(...replies.map((y) => ({ by: r.name, text: y.text, ...(y.at ? { at: y.at } : {}) })));
    if (res && (!last.has(mark) || res.at >= last.get(mark).at)) last.set(mark, res);
  }
  for (const mark of byNote.values()) mark.thread?.sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
  for (const [mark, res] of last) if (res.done) mark.resolved = { by: res.by, ...(res.at ? { at: res.at } : {}) };
  for (const [mark, p] of pins) if (p.done) mark.pinned = { by: p.by, ...(p.at ? { at: p.at } : {}) };
  for (const [mark, a] of asgs) if (a.to) mark.assigned = { to: a.to, by: a.by, ...(a.at ? { at: a.at } : {}) };
  return left;
}
// The reviewer's decision (Review Format 1.3). Merged, the strictest one counts: one "changes required" means
// another round; "approved with changes" beats "approved".
export const APPROVALS = ['approved', 'approved-with-changes', 'changes-required'];
const APPROVAL_LINE = {
  approved: 'APPROVED: build the pick as it is; no new round',
  'approved-with-changes': 'APPROVED WITH CHANGES: build the pick with the notes below taken in; no new round',
  'changes-required': 'CHANGES REQUIRED: make another round to review',
};
function approvalsOf(rs) {
  const approvals = Object.fromEntries(rs.filter((r) => APPROVALS.includes(r.doc.approval)).map((r) => [r.name, r.doc.approval]));
  const vals = Object.values(approvals);
  if (!vals.length) return {};
  return { approval: APPROVALS[Math.max(...vals.map((a) => APPROVALS.indexOf(a)))], approvals };
}
/** A session file (tools/session.mjs, Review Format 1.3): [{ name, doc }], one feedback document per page. */
export function splitSession(s) {
  s = s?.data?.pages ? s.data : s;
  if (!s || !Array.isArray(s.pages)) throw new Error('not a session file: it has no "pages"');
  const slug = (x) => String(x).toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '');
  return s.pages.filter((d) => d && d.review && d.options).map((d) => ({ name: `${d.review}-r${d.round || 1}${d.reviewer ? '-' + slug(d.reviewer) : ''}.feedback.json`, doc: d }));
}
// A feedback file as the db or the local server returns it, or wrapped by a tool.
const feedbackDoc = (x) => (x && x.review && x.options ? x : x?.data?.review ? x.data : x?.value?.review ? x.value : x?.doc?.review ? x.doc : x);

// Starts round N+1 from round N's feedback: keeps round N as review.r<N>.json, folds the developer's own tweaks
// into the options they made them on, turns "my version" into an option, and (applied=true, once the pick was
// written into the game) makes the pick the new Today. Returns the new spec, a reply skeleton and what's left to do.
// The next round of many pictures: the ones settled (a clear no, or an accepted change) are not asked about again.
function nextSet(next, fb) {
  if (!next.set || !fb.set) return { todo: [], changes: [] };
  const set = (next.set = Array.isArray(next.set) ? { items: next.set } : next.set), done = fb.set.ask === 'changes' ? 'accept' : 'no', said = new Map(fb.set.items.map((x) => [x.file, x]));
  const todo = fb.set.items.filter((x) => x.verdict !== done && (x.verdict === 'reject' || x.note)).map((x) => `${x.file}${x.verdict ? ` (${{ reject: 'rejected', accept: 'accepted', keep: 'kept', maybe: 'maybe', no: 'no' }[x.verdict] || x.verdict})` : ''}${x.note ? `: "${x.note}"` : ''}`);
  if (!Array.isArray(set.items)) { todo.unshift(`the set reads its pictures from a folder: take out the ones settled (${[...said.values()].filter((x) => x.verdict === done).map((x) => x.file).join(', ') || 'none'})`); return { todo, changes: [] }; }
  const n = set.items.length, name = (x) => (typeof x === 'string' ? x : x.file || x.image || x.after || x.before || '').split('/').pop();
  set.items = set.items.filter((x) => (said.get(x.file) || said.get(name(x)))?.verdict !== done);
  const gone = n - set.items.length;
  if (!set.items.length) todo.unshift('every picture is settled: there is no next round to make');
  return { todo, changes: gone ? [`${gone} picture${gone === 1 ? '' : 's'} you ${done === 'no' ? 'said no to' : 'accepted'} ${gone === 1 ? 'is' : 'are'} not here again.`] : [] };
}
export function nextRound(spec, fb, applied = false) {
  fb = feedbackDoc(fb);
  const round = (spec.round || 1) + 1;
  const next = JSON.parse(JSON.stringify(expandSweep(spec))); // round 2 lists the swept options, so tweaks land on them
  delete next.sweepError;
  next.round = round;
  delete next.changes;
  next.options = (next.options || []).map(({ was, new: isNew, changes, ...o }) => o);
  const setTodo = nextSet(next, fb);
  const todo = [], changes = [];
  const byId = () => Object.fromEntries(next.options.map((o) => [o.id, o]));
  const fv = (v) => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : String(v));
  for (const [id, f] of Object.entries(fb.options || {})) {
    const tweaks = Object.entries(f.tokens || {});
    if (f.from) {
      // the developer's own version: keep it as an option of its own
      const nid = byId()[id] ? id : id.replace(/[^\w-]/g, '') || 'mine';
      if (!byId()[nid]) {
        next.options.push({ id: nid, label: f.label || 'Your version', summary: `Your version of ${byId()[f.from]?.label || f.from}, from round ${round - 1}.`,
          extends: f.from, tokens: Object.fromEntries(tweaks.map(([k, [, b]]) => [k, b])) });
        changes.push(`Your version of ${byId()[f.from]?.label || f.from} is an option now.`);
      }
    } else if (tweaks.length && byId()[id]) {
      const o = byId()[id];
      o.tokens = { ...(o.tokens || {}), ...Object.fromEntries(tweaks.map(([k, [, b]]) => [k, b])) };
      changes.push(`${o.label}: your tweaks kept (${tweaks.map(([k, [a, b]]) => `${k} ${fv(a)}→${fv(b)}`).join(', ')}).`);
    }
    const left = [];
    if (f.note) left.push(`note: "${f.note}"`);
    for (const x of f.retimes || (f.retime?.edits?.length ? [f.retime] : [])) left.push(`timing${x.by ? ` (${x.by})` : ''}: ${retimeWords(x)}`);
    for (const m of f.marks || []) left.push(`${id}#${m.n} ${m.meaning || ''} ${m.kind || ''}${m.on?.length ? ` [${m.on.join(', ')}]` : ''}${m.label ? ` "${m.label}"` : ''}${m.by ? ` (${m.by})` : ''}`.replace(/\s+/g, ' '));
    if (f.layout) left.push(`layout: ${Object.keys(f.layout).join(', ')} (moved, scaled or hidden on the page)`);
    if (left.length) todo.push(`[${id}] ${f.label || id}: ${left.join(' | ')}`);
  }
  if (applied && fb.pick && byId()[fb.pick]) {
    const vals = resolvedValues(next)[fb.pick], first = next.options[0]; // with their tweaks, as the page applied it
    const extra = {};
    for (const [k, v] of Object.entries(vals)) {
      const t = next.tokens?.[k];
      if (typeof t === 'string' && / =\S+/.test(' ' + t.trim())) {
        const parts = tokenParts(t), val = parts.text ? String(v).replace(/ /g, '_') : String(v);
        next.tokens[k] = (' ' + t.trim()).replace(/ =\S+/, ' =' + val).trim();
      } else if (k !== 'shot' && !/^(image|video)\b/.test(String(t ?? ''))) extra[k] = v; // block values stay on Today itself
    }
    if (Object.keys(extra).length) first.tokens = { ...(first.tokens || {}), ...extra };
    const picked = byId()[fb.pick];
    first.summary = `${picked.label}, applied after round ${round - 1}.`;
    picked.tokens = Object.fromEntries(Object.entries(picked.tokens || {}).filter(([k]) => k === 'shot'));
    changes.unshift(`Today is now ${picked.label} (written into the game).`);
    todo.unshift(`option ${picked.id} now equals Today: give it a new idea, or remove it`);
  }
  next.changes = changes;
  todo.push(...setTodo.todo); changes.push(...setTodo.changes);
  if (!next.options.length) delete next.options; // a set says its own
  const reply = { format: 'betterartifacts.reply/1.0', review: spec.review, round: round - 1, message: '', replies: {}, notes: {} };
  for (const [id, f] of Object.entries(fb.options || {})) {
    for (const m of f.marks || []) reply.replies[`${id}#${m.n}`] = '';
    if (f.retime?.edits?.length) reply.replies[`${id}#timing`] = '';
    if (f.note) reply.replies[`${id}#note`] = '';
  }
  if (fb.overall) reply.replies.overall = '';
  reply.decision = '';
  return { spec: next, reply, todo };
}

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
  const rel = (p) => relative(cwd, p).split('\\').join('/');
  const fbRel = rel(file), review = doc.review || '';
  const guess = review && resolve(db, '..', review, 'review.json');
  const src = guess && existsSync(guess) ? rel(guess) : `<${review || 'review'}/review.json>`;
  const tool = rel(fileURLToPath(import.meta.url)), out = [];
  const n = Object.values(doc.options || {}).reduce((t, o) => t + (o.marks || []).length + (o.note ? 1 : 0), 0) + (doc.overall ? 1 : 0);
  const list = doc.pick ? applyList(doc) : null;
  if (list && list.set.length) {
    const engine = list.set.some((x) => /^(Assets\/|Packages\/|\/Game\/|Scene\/)/.test(x.src)), json = list.set.some((x) => /\.(json|tres|tscn)#/i.test(x.src));
    out.push(`pick: ${doc.pick}. Ask the developer before applying, then:`);
    if (engine) out.push(`  write ReviewKit/apply.json: {"cmd":"apply","file":"${fbRel}"}`, `  then: node ${tool} ask ReviewKit/apply.json --timeout 300   (the developer confirms in the editor)`);
    if (json) out.push(`  JSON and Godot files: node ${tool} apply ${fbRel}   (add --dry to see the changes first)`);
    if (!engine && !json) out.push('  no engine, JSON or Godot paths: make the changes in the APPLY line by hand.');
    out.push(`next round: node ${tool} next ${src} ${fbRel} --applied`);
  } else {
    out.push(doc.pick ? `pick: ${doc.pick} (nothing to apply: no engine paths).` : 'no pick yet: answer the notes and marks, nothing to apply.');
    out.push(`next round: node ${tool} next ${src} ${fbRel}`);
  }
  if (n) out.push(`${n} note${n > 1 ? 's' : ''} and marks to answer: next prints them and writes a reply skeleton.`);
  return out;
}

/** The pick's values with where each lives: from the feedback's apply block, or its APPLY line. */
export function applyList(fb) {
  fb = feedbackDoc(fb);
  if (fb?.apply?.set) return { option: fb.apply.option, set: fb.apply.set.filter((x) => x.src).map((x) => ({ src: x.src, value: String(x.value) })), loose: fb.apply.set.filter((x) => !x.src).map((x) => x.token) };
  const line = String(fb?.digest ?? (typeof fb === 'string' ? fb : '')).split('\n').find((l) => l.startsWith('APPLY '));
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

/**
 * Writes the pick into JSON files in the project (for web and other projects with no engine bridge):
 * `path/file.json#a.b.0.c`. Only fields that exist are changed, each to the type it has now.
 * Anything else (other file types, missing fields) is skipped with why, for the agent to do by hand.
 */
export function applyToFiles(fb, { root = process.cwd(), dry = false } = {}) {
  const list = applyList(fb);
  if (!list) return { ok: false, error: 'no pick with values in this feedback' };
  const applied = [], skipped = list.loose.map((t) => ({ token: t, why: 'no ~path: do it by hand' }));
  const files = new Map();
  for (const { src, value } of list.set) {
    const hash = src.indexOf('#'), rel = decPath(hash < 0 ? src : src.slice(0, hash)), field = decPath(hash < 0 ? '' : src.slice(hash + 1));
    const full = resolve(root, rel), inside = relative(resolve(root), full);
    if (inside.startsWith('..') || isAbsolute(inside) || !rel) { skipped.push({ src, why: 'outside the project' }); continue; }
    const godot = /\.(tres|tscn)$/i.test(rel);
    if (!godot && !/\.json$/i.test(rel)) { skipped.push({ src, why: 'not a JSON or Godot file: change it by hand' }); continue; }
    if (!field) { skipped.push({ src, why: 'no #field' }); continue; }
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
      try { const text = readFileSync(full, 'utf8'); files.set(full, { text, doc: JSON.parse(text), changed: false }); }
      catch (e) { files.set(full, { error: existsSync(full) ? 'not valid JSON' : 'no such file' }); }
    }
    const f = files.get(full);
    if (f.error) { skipped.push({ src, why: f.error }); continue; }
    const keys = field.split('.'), last = keys.pop();
    let obj = f.doc;
    for (const k of keys) obj = obj != null && typeof obj === 'object' ? obj[k] : undefined;
    if (obj == null || typeof obj !== 'object' || !(last in obj)) { skipped.push({ src, why: 'no such field' }); continue; }
    const was = obj[last];
    let now;
    if (typeof was === 'number') { now = Number(value); if (!Number.isFinite(now)) { skipped.push({ src, why: `"${value}" is not a number` }); continue; } }
    else if (typeof was === 'boolean') { if (value !== 'true' && value !== 'false') { skipped.push({ src, why: `"${value}" is not true or false` }); continue; } now = value === 'true'; }
    else if (typeof was === 'string') now = value;
    else { skipped.push({ src, why: 'the field is not a number, true/false or text' }); continue; }
    if (now === was) continue;
    obj[last] = now; f.changed = true;
    applied.push({ src, was, now });
  }
  if (!dry) for (const [full, f] of files) {
    if (!f.changed) continue;
    if (f.godot) { writeFileSync(full + '.tmp', f.text); renameSync(full + '.tmp', full); continue; }
    const indent = /^[ \t]+(?=")/m.exec(f.text)?.[0] || 2;
    writeFileSync(full + '.tmp', JSON.stringify(f.doc, null, indent) + (f.text.endsWith('\n') ? '\n' : ''));
    renameSync(full + '.tmp', full);
  }
  return { ok: true, option: list.option, dry, applied, skipped };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'ask') {
  // node tools/review.mjs ask <ping | command.json | '{"cmd":...}'> [--timeout s] : send one command to the editor, print the answer
  const { askEditor, detectEngine, noAnswer } = await import('./doctor.mjs');
  const args = process.argv.slice(3), ti = args.indexOf('--timeout'), what = args.find((a, i) => !a.startsWith('--') && i !== ti + 1);
  const timeout = ti >= 0 ? +args[ti + 1] * 1000 : 30000;
  if (!what) { console.error('usage: node tools/review.mjs ask <ping | command.json | \'{"cmd":"export",...}\'> [--timeout seconds]'); process.exit(2); }
  let cmd, name;
  if (/^\s*\{/.test(what)) cmd = JSON.parse(what);
  else if (existsSync(what)) { cmd = JSON.parse(readFileSync(what, 'utf8')); name = basename(what); }
  else cmd = { cmd: what };
  if (name && resolve(dirname(what)) === resolve('ReviewKit/inbox')) {
    // already in the inbox (review.mjs capture writes it there): take it back and send it again, so the answer is fresh
    try { unlinkSync(what); } catch {}
  }
  const r = await askEditor({ cmd, name: name || cmd.cmd, timeout });
  if (r.answer) { console.log(`${relative(process.cwd(), r.file).split('\\').join('/')}: ${JSON.stringify(r.answer)}`); process.exit(r.answer.ok ? 0 : 1); }
  console.log(`no answer in ${timeout / 1000} s: ${noAnswer(detectEngine(process.cwd()), r.unread)}`);
  process.exit(1);
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'doctor') {
  // node tools/review.mjs doctor [--fix] [--no-ping] : run from the game project's root
  const { doctor, formatDoctor } = await import('./doctor.mjs');
  const r = await doctor({ ping: process.argv.includes('--no-ping') ? 0 : 6000, fixIt: process.argv.includes('--fix') });
  console.log(formatDoctor(r));
  process.exit(r.ready ? 0 : 1);
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'apply') {
  // node tools/review.mjs apply feedback.json [--dry]   (JSON files only; run it after the developer said yes)
  const args = process.argv.slice(3), dry = args.includes('--dry');
  const [fbFile] = args.filter((a) => a !== '--dry');
  if (!fbFile) { console.error('usage: node tools/review.mjs apply <feedback.json> [--dry]'); process.exit(2); }
  let fb;
  try { const t = readFileSync(fbFile, 'utf8'); try { fb = JSON.parse(t); } catch { fb = { digest: t }; } } catch (e) { console.error(`${fbFile}: ${e.message}`); process.exit(2); }
  const r = applyToFiles(fb, { dry });
  if (!r.ok) { console.error(r.error); process.exit(1); }
  for (const a of r.applied) console.log(`${dry ? 'would set' : 'set'} ${a.src}: ${JSON.stringify(a.was)} -> ${JSON.stringify(a.now)}`);
  for (const x of r.skipped) console.log(`skipped ${x.src || x.token}: ${x.why}`);
  console.log(`${r.applied.length} ${dry ? 'to apply' : 'applied'}, ${r.skipped.length} skipped (option ${r.option}).`);
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'wait') {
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
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'next') {
  // node tools/review.mjs next ReviewKit/inventory/review.json feedback.json [--applied]
  const args = process.argv.slice(3), applied = args.includes('--applied');
  const [src, fbFile] = args.filter((a) => a !== '--applied');
  if (!src || !fbFile) { console.error('usage: node tools/review.mjs next <review.json> <feedback.json> [--applied]'); process.exit(2); }
  let spec, fb;
  try { spec = readJson(src); fb = readJson(fbFile); } catch (e) { console.error('error: ' + e.message); process.exit(1); }
  const keep = histFile(src, spec.round || 1);
  if (existsSync(keep)) { console.error(`error: ${keep} exists: round ${spec.round || 1} was already moved on`); process.exit(1); }
  const { spec: next, reply, todo } = nextRound(spec, fb, applied);
  copyFileSync(src, keep);
  writeFileSync(src, compactJson(next));
  // keep the feedback beside the round, for the next page's checklist and decision log
  const fbKeep = roundFile(src, 'feedback', spec.round || 1);
  if (resolve(fbFile) !== fbKeep) writeFileSync(fbKeep, JSON.stringify(feedbackDoc(fb), null, 1));
  const replyFile = join(dirname(resolve(src)), `reply.r${spec.round || 1}.json`);
  writeFileSync(replyFile, JSON.stringify(reply, null, 1));
  console.log(`round ${next.round}: ${src} (round ${spec.round || 1} kept as ${relative(process.cwd(), keep)}); reply skeleton ${relative(process.cwd(), replyFile)}`);
  for (const c of next.changes) console.log('changed: ' + c);
  for (const t of todo) console.log('to do: ' + t);
  console.log(`Then: change the options, answer each note in ${relative(process.cwd(), replyFile)} ("done: …", "won't do: …", or a question; add "decision"), and build: the page shows them as a checklist and keeps a decision log.`);
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'split') {
  // node tools/review.mjs split <session.json> [folder]: each page's feedback file, as if sent from that page
  const [src, dir] = process.argv.slice(3);
  if (!src) { console.error('usage: node tools/review.mjs split <name.session.json> [folder]'); process.exit(2); }
  let list;
  try { list = splitSession(readJson(src)); } catch (e) { console.error(`error: ${src}: ${e.message}`); process.exit(1); }
  const dest = dir || dirname(resolve(src));
  mkdirSync(dest, { recursive: true });
  for (const { name, doc } of list) { writeFileSync(join(dest, name), JSON.stringify(doc, null, 1)); console.log(`wrote ${relative(process.cwd(), join(dest, name))}`); }
  console.log(`Then: read each one as a feedback document (its digest is in it), or put each beside its review.json for node tools/review.mjs next.`);
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'merge') {
  // node tools/review.mjs merge <folder | feedback files...> [--out merged.json] [--review review.json | --expect Sam,Lee]
  const args = process.argv.slice(3), take = (f) => { const i = args.indexOf(f); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const out = take('--out'), rv = take('--review'), ex = take('--expect');
  let expect = ex ? ex.split(',').map((x) => x.trim()).filter(Boolean) : [];
  if (rv) { try { expect = readJson(rv).reviewers || []; } catch (e) { console.error(`error: ${rv}: ${e.message}`); process.exit(1); } }
  if (!args.length) { console.error('usage: node tools/review.mjs merge <folder | *.feedback.json ...> [--out merged.json] [--review review.json | --expect Sam,Lee]'); process.exit(2); }
  const files = args.flatMap((a) => (existsSync(a) && statSync(a).isDirectory() ? readdirSync(a).filter((f) => /\.feedback\.json$/i.test(f)).sort().map((f) => join(a, f)) : [a]));
  let doc;
  try { doc = mergeFeedback(files.map((f) => { try { return readJson(f); } catch (e) { throw new Error(`${f}: ${e.message}`); } }), { expect }); } catch (e) { console.error('error: ' + e.message); process.exit(1); }
  const dest = out || join(dirname(resolve(files[0])), `${doc.review}-r${doc.round}.merged.json`);
  writeFileSync(dest, JSON.stringify(doc, null, 1));
  console.log(`merged ${files.length} file${files.length > 1 ? 's' : ''} (${doc.reviewers.join(', ')}) into ${relative(process.cwd(), dest)}\n${doc.digest}`);
  console.log(`Then: node tools/review.mjs next <review.json> ${relative(process.cwd(), dest)}  (the reply file gets one line per mark, numbered as above)`);
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'issues') {
  // node tools/review.mjs issues <feedback or merged .json> [--format md|csv|jira|github|edl] [--all] [--out file]
  //   edl: [--option b] [--fps 30] [--start 01:00:00:00]
  const args = process.argv.slice(3), take = (f) => { const i = args.indexOf(f); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const out = take('--out'), format = take('--format') || (out && /\.csv$/i.test(out) ? 'csv' : out && /\.json$/i.test(out) ? 'github' : 'md'), all = args.includes('--all');
  const src = args.find((a) => !a.startsWith('--'));
  const only = take('--option'), fps = take('--fps'), start = take('--start');
  if (!src || !['md', 'csv', 'jira', 'github', 'json', 'edl'].includes(format)) { console.error('usage: node tools/review.mjs issues <feedback.json | merged.json> [--format md|csv|jira|github|edl] [--all] [--out file]\n       edl (markers for DaVinci Resolve): [--option b] [--fps 30] [--start 01:00:00:00]'); process.exit(2); }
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
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'capture') {
  // node tools/review.mjs capture ReviewKit/inventory/review.json ReviewKit/inbox/capture.json ["Main Camera"]
  const [src, cmdFile, camera] = process.argv.slice(3);
  if (!src || !cmdFile) { console.error('usage: node tools/review.mjs capture <review.json> <inbox/command.json> [camera]'); process.exit(2); }
  let spec;
  try { spec = JSON.parse(readFileSync(src, 'utf8')); } catch (e) { console.error('error: ' + src + ' is not valid JSON: ' + e.message); process.exit(1); }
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
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'new') {
  // node tools/review.mjs new ReviewKit/inventory [export-answer.json] [--from config.json[#section]]...
  const args = process.argv.slice(3), configs = [];
  for (let i = args.indexOf('--from'); i >= 0; i = args.indexOf('--from')) configs.push(args.splice(i, 2)[1]);
  const [dir, from] = args;
  if (!dir || configs.some((c) => !c)) { console.error('usage: node tools/review.mjs new <folder> [export-answer.json] [--from config.json[#section]]'); process.exit(2); }
  const file = join(dir, 'review.json');
  if (existsSync(file)) { console.error(`error: ${file} exists; edit it instead`); process.exit(1); }
  let tokens = {};
  if (from) try { tokens = JSON.parse(readFileSync(from, 'utf8')); } catch (e) { console.error('error: ' + from + ': ' + e.message); process.exit(1); }
  tokens = { ...(tokens.tokens || tokens) };
  for (const c of configs) {
    const [path, section = ''] = c.split('#');
    const rel = relative(process.cwd(), resolve(path)).split('\\').join('/');
    try { Object.assign(tokens, /\.(tres|tscn)$/i.test(path) ? godotTokens(readFileSync(path, 'utf8'), rel, section) : jsonTokens(JSON.parse(readFileSync(path, 'utf8')), rel, section)); }
    catch (e) { console.error('error: ' + path + ': ' + e.message); process.exit(1); }
  }
  const capDir = join(dir, 'captures');
  const captures = existsSync(capDir) ? ['today', 'a', 'b', 'c'].filter((o) => existsSync(join(capDir, o + '.png'))) : [];
  const id = (dir.split(/[\\/]/).filter(Boolean).pop() || 'review').toLowerCase().replace(/[^\w-]+/g, '-');
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, compactJson(starter(id, tokens, captures)));
  console.log(`wrote ${file}: ${Object.keys(starter(id, tokens, captures).tokens).length} tokens, ${captures.length} captures. Fill title, question, search, each summary and the values a, b and c change; then build.`);
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [src, outDir] = process.argv.slice(2);
  if (!src || !outDir) { console.error('usage: node tools/review.mjs review.json out/dir   |   doctor [--fix] [--no-ping]   |   ask <ping | command.json | json> [--timeout s]   |   new <folder> [export-answer.json] [--from config.json[#section]]   |   capture <review.json> <inbox/command.json> [camera]   |   next <review.json> <feedback.json> [--applied]   |   merge <folder | feedback files...> [--out file]   |   wait [db] [review] [--round N]   |   apply <feedback.json> [--dry]'); process.exit(2); }
  let spec;
  try { spec = expandSweep(JSON.parse(readFileSync(src, 'utf8'))); } catch (e) { console.error('error: ' + src + ' is not valid JSON: ' + e.message); process.exit(1); }
  if (spec.sweepError) { console.log('error: ' + spec.sweepError); process.exit(1); }
  if (spec.format != null) {
    const f = parseFormat(spec.format);
    if (!f || f.kind !== 'review' || f.major !== 1) { console.log(`error: format "${spec.format}": this kit builds betterartifacts.review/1.x (spec/README.md)`); process.exit(1); }
  }
  const prevFile = spec.round > 1 && histFile(src, spec.round - 1);
  if (prevFile && existsSync(prevFile)) try { spec = withHistory(spec, expandSweep(readJson(prevFile))); } catch (e) { console.log(`warn: ${prevFile}: ${e.message}`); }
  try { spec = withModels(spec, src); } catch (e) { console.log('error: ' + e.message); process.exit(1); }
  spec = withRounds(withOthers(spec, src), src);
  const { errors, warns, info } = check(specToHtml(spec, 'review-kit.js'));
  for (const w of warns) console.log('warn: ' + w);
  if (errors.length) { for (const e of errors) console.log('error: ' + e); process.exit(1); }
  mkdirSync(outDir, { recursive: true });
  const base = dirname(resolve(src)), files = filesOf(spec, base), { pictures, beside } = picturesIn(files, base), html = specToHtml(spec, 'inline', pictures);
  for (const f of files) { mkdirSync(dirname(join(outDir, f)), { recursive: true }); copyFileSync(join(base, f), join(outDir, f)); }
  writeFileSync(join(outDir, 'index.html'), html);
  console.log(`built ${relative(process.cwd(), join(outDir, 'index.html'))} (${Math.round(html.length / 1024)} KB, config ${Math.round(JSON.stringify(spec).length / 102.4) / 10} KB)${beside.length ? ' + ' + beside.join(', ') + ' (send the folder, not only index.html)' : ''} | review ${info.review} r${info.round} | parts ${info.parts.join(',')}`);
}

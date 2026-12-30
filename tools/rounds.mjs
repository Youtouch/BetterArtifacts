// What happens to a review between rounds, with no files involved: one option per value of a sweep, what changed since
// last round, last round's notes as a checklist, several people's feedback as one, the decision log, and the page around
// it all. review.mjs reads and writes the files; the page maker (maker/) runs this same code in the browser, so nothing
// here may import a Node module.
import { makeSay, wordsTag } from './words.mjs';

export const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// JSON inside a <script> tag: a text with </script> or <!-- in it stays a text
export const scriptJson = (v, space) => JSON.stringify(v, null, space).replace(/<\//g, '<\\/').replace(/<!--/g, '\\u003c!--');
const map = (entries = []) => Object.assign(Object.create(null), Object.fromEntries(entries)); // keys come from files: "constructor" is a name like any other
const star = (v) => (+v >= 1 && +v <= 5 ? +v : 0);
export const oneLine = (s) => String(s ?? '').replace(/[\s\x00-\x1f\x7f-\x9f]+/g, ' ').trim(); // no codes a terminal would obey either
// The first n units of a text, never ending inside a letter (an emoji, a Thai or Hindi syllable).
export function cutAt(s, n) {
  s = String(s ?? '');
  if (s.length <= n) return s;
  const i = (cutAt.seg ||= new Intl.Segmenter()).segment(s.slice(0, n + 64)).containing(n)?.index;
  return s.slice(0, i || n);
}
const eachLine = (name, text) => String(text).split(/\r?\n/).filter((l) => l.trim()).map((l) => `${name}: ${l}`).join('\n'); // a note of several lines is theirs on every line
const slugOf = (s) => String(s).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, ''); // letters of any language, so 山田 and 李雷 stay two people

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
    opts.push({ id, label: `${cutAt(label, Math.max(8, 39 - shown.length))} ${shown}`, summary: `${opts[0]?.label || 'Today'} with ${label} at ${shown}.`, tokens: { [sw.token]: v } });
  }
  return { ...rest, options: opts };
}

/* Some places show a web page without running it: the file preview of an iPhone or iPad, a mail or chat app, a cloud
   drive. There the page would be an empty white sheet, so it says what to do instead. Where it runs, it is gone at once. */
const ASLEEP = "document.getElementById('rk-asleep').remove()";
/** `still` is what can be shown without running: { title, question, many, items: [{ name, text, words, picture (a data: URL) }] }. */
export function notRunning(still = null, say = (s) => s) {
  const wrap = (s) => `<div id="rk-asleep" style="max-width:${still ? 44 : 34}em;margin:${still ? '28px' : '12vh'} auto;padding:0 20px;font:17px/1.5 system-ui,sans-serif">${s}</div>\n<script>${ASLEEP}</script>`;
  if (!still?.items?.length) return wrap(`<h1 style="font-size:22px">This page needs a web browser</h1><p>You are looking at a preview, which can't run it. On a computer, save the file and open it with Chrome, Edge, Firefox or Safari.</p><p>On an iPhone or iPad, a saved file always opens like this. Ask whoever sent it for a link instead, or open it on a computer.</p>`);
  const n = still.items.length, pic = (x) => (x.picture ? `<img src="${escHtml(x.picture)}" alt="" style="display:block;max-width:100%;margin:6px auto 0;border-radius:8px">` : '');
  const ask = still.many === 'pages' ? 'reply with the page and what you would change' : still.many === 'changes' ? 'reply with the numbers that look wrong' : still.many ? 'reply with the numbers you would keep' : n > 1 ? 'reply with the number you would pick, and why' : 'reply with what you would change';
  return wrap(`<h1 style="font-size:24px;line-height:1.25;margin:0 0 6px">${escHtml(still.title)}</h1><p style="margin:0 0 12px">${escHtml(say(still.question))}</p>
<p style="margin:0 0 20px;padding:12px 14px;border-radius:10px;background:#ecebff;color:#14171c">${escHtml(say(`This is a preview, so you can look but not draw. For now, ${ask}. To compare them up close and draw on them, open the file in a browser on a computer, or ask for a link.`))}</p>
<ol style="list-style:none;margin:0;padding:0${still.many ? ';display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:14px' : ''}">
${still.items.map((x, i) => `<li style="margin:0 0 ${still.many ? 0 : 26}px;min-width:0;overflow-wrap:anywhere${still.many ? ';font-size:14px' : ''}"><b>${n > 1 ? `${i + 1}. ` : ''}${escHtml(x.name)}</b>${x.text ? `<br>${escHtml(x.text)}` : ''}${x.words ? `<p style="margin:8px 0 0;padding:14px;border:1px solid #c9cdd4;border-radius:10px;font-size:20px;white-space:pre-wrap">${escHtml(x.words)}</p>` : ''}${pic(x)}</li>`).join('\n')}
</ol>`);
}

/** The first thing on the screen: the kit is a big script, and on a slow phone or line the sheet would stay white for seconds.
    A bar with the page's title, there until the page is drawn. A script puts it up, so it never shows where nothing runs. */
export function waiting() {
  return `<div id="rk-wait" role="status" hidden><style>#rk-wait{position:fixed;inset:0;z-index:2147483000;background:#eef0f3;color:#14171c;font:700 15px/52px system-ui,sans-serif}#rk-wait b{display:block;height:52px;padding:0 14px;background:#fff;border-bottom:1px solid #d9dde4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#rk-wait i{position:absolute;left:50%;top:50%;width:34px;height:34px;margin:-17px;border-radius:50%;border:3px solid #8884;border-top-color:#5b5bf0;animation:rk-wait 1s linear infinite}@keyframes rk-wait{to{transform:rotate(1turn)}}@media (prefers-color-scheme:dark){#rk-wait{background:#111317;color:#e9ecf1}#rk-wait b{background:#1a1d23;border-color:#2b3039}}@media (prefers-reduced-motion:reduce){#rk-wait i{animation-duration:4s}}[hidden]#rk-wait{display:none}</style><b></b><i></i></div>
<script>(function(w){w.querySelector('b').textContent=document.title;w.hidden=false;addEventListener('DOMContentLoaded',function(){w.remove()})})(document.getElementById('rk-wait'))</script>`;
}

// A local server can keep working drafts in the same folder as sent feedback.
export const unsent = (d) => d?.status === 'draft' || d?.status === 'sent-then-edited';
export const includedReviewer = (spec, d) => d && !unsent(d) && (!d.review || d.review === spec.review) && +(d.round || 1) === +(spec.round || 1);
export function submissionProblem(spec, d) {
  if (unsent(d)) return 'This feedback includes unsent edits. Ask the reviewer to press Send.';
  if (String(d.review) !== String(spec.review)) return 'This feedback is for another page: "' + (d.title || d.review) + '".';
  if (+(d.round || 1) !== +(spec.round || 1)) return 'This feedback is for round ' + (d.round || 1) + ', and the page is round ' + (spec.round || 1) + '.';
  return '';
}

// Save the original inputs, never a copy of the HTML or an archive inside another archive.
export function revision(spec, files, feedback, reply) {
  const { history, revisions, ...original } = spec;
  if (Array.isArray(original.others)) original.others = original.others.filter((d) => d?.reviewer && includedReviewer(spec, d));
  return { spec: original, files, feedback, reply };
}

// Side by side reuses today's renderer. Only offer it when that renderer still fits.
function comparable(record, b, pictures, pick) {
  if (record?.spec?.text || b?.text) return false; // a text has no values to set beside another round's
  const a = record.spec;
  // A comparison shares the current stage. A moved or hidden part needs its saved stage.
  if (pick && record.feedback?.some((d) => Object.keys(d.options?.[pick]?.layout || {}).length ||
    (Array.isArray(d.state?.opts) && d.state.opts.some((o) => o?.id === pick && Object.keys(o.layout || {}).length)))) return false;
  if ([a, b].some((s) => s.set || s.data || s.options?.some((o) => o.media || o.template))) return false;
  if (Object.values(record.files || {}).some((value) => !/^data:(image|video)\//.test(value))) return false;
  const initial = (v) => v?.default ?? tokenParts(v).def;
  if (Object.entries(a.tokens || {}).some(([k, v]) => {
    if (['page', 'video', 'sprite'].includes(tokenKind(v))) return true;
    // The shared stage only resolves old pictures through the saved file table.
    if (tokenKind(v) === 'image' && [initial(v), ...(a.options || []).map((o) => o.tokens?.[k])].some((x) => /^data:/i.test(x))) return true;
    // Implicit defaults are filled in by the kit. A new explicit default would change the old option.
    return initial(v) == null && initial(b.tokens?.[k]) != null;
  })) return false;
  const layout = (s) => JSON.stringify([s.stage, s.columns, s.panels, s.parts, s.templates, s.widths, s.theme, s.css?.trim(),
    Object.entries(s.tokens || {}).map(([k, v]) => {
      if (typeof v === 'string') return [k, v.replace(/(?:^|\s)=\S+/, '')];
      const { default: initial, ...shape } = v || {};
      return [k, shape];
    })]);
  const before = layout(a);
  return before === layout(b) && !Object.entries(record.files || {}).some(([name, value]) =>
    before.includes(name) && pictures?.[name] !== value);
}

function withAnswers(r) {
  if (!r.reply || !r.feedback?.length) return r;
  const fb = r.feedback.length === 1 ? r.feedback[0] : mergeFeedback(r.feedback);
  const answered = lastRoundOf(fb, r.reply).items.filter((x) => x.reply);
  return { ...r, reply: { ...r.reply, answered } };
}

// Each round has its own namespace, so replacing a file with the same name is safe.
// Large strings (including attachments) live once, even across many rounds.
function revisionTags(rounds, pictures, data) {
  if (!rounds.length) return '';
  const pool = [], refs = new Map();
  for (const [name, value] of Object.entries(pictures || {})) if (typeof value === 'string' && value.startsWith('data:')) refs.set(value, name);
  // A string points to rk-files, an array to a named asset in the current config, a number to the archive pool.
  for (const kind of ['sounds', 'models']) for (const [name, value] of Object.entries(data?.[kind] || {})) {
    if (typeof value === 'string' && (value.length >= 512 || value.startsWith('data:'))) refs.set(value, [kind, name]);
  }
  const pack = (_, v) => {
    if (typeof v !== 'string' || (v.length < 512 && !v.startsWith('data:') && !v.startsWith('\0rk:'))) return v;
    if (!refs.has(v)) refs.set(v, pool.push(v) - 1);
    return '\0rk:' + JSON.stringify(refs.get(v));
  };
  const pages = rounds.map((r) => `<script type="application/json" id="rk-round-${Number(r.spec.round || 1)}">${JSON.stringify(withAnswers(r), pack).replace(/</g, '\\u003c')}</script>\n`);
  return pages.join('') + `<script type="application/json" id="rk-assets">${scriptJson(pool)}</script>\n`;
}

/** The page itself: the config, the pictures built into it, and the kit (its script tag comes from the caller). */
export function specPage(spec, { kitTag, pictures = null, still = null, generator = 'BetterArtifacts', words = {}, revisions = [] }) {
  spec = expandSweep(spec);
  const { search = '', css = '', sweepError, ...cfg } = spec;
  if (sweepError) throw new Error(sweepError);
  if (revisions.length && cfg.history) {
    const byRound = new Map(revisions.map((r) => [+(r.spec.round || 1), r]));
    cfg.history = cfg.history.map(({ openOnly, ...entry }) => {
      const earlier = byRound.get(+entry.round);
      return earlier && !comparable(earlier, spec, pictures, entry.pick) ? { ...entry, openOnly: true } : entry;
    });
  }
  const json = scriptJson(cfg, 1), only = Object.keys(words).length === 1 ? Object.keys(words)[0] : '';
  return `<!DOCTYPE html>
<html lang="${only || 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="${escHtml(generator)}">
<title>${escHtml(cfg.title || cfg.review || 'Review')}</title>
<meta name="claude:search" content="${escHtml(search || cfg.question || cfg.title || '')}">
${css ? `<style>\n${css}\n</style>\n` : ''}</head>
<body>
${notRunning(still, only ? makeSay(words[only]) : undefined)}
${waiting()}
<script type="application/json" id="rk-config">
${json}
</script>
${pictures && Object.keys(pictures).length ? `<script type="application/json" id="rk-files">\n${scriptJson(pictures)}\n</script>\n` : ''}${revisionTags(revisions, pictures, cfg.data)}${wordsTag(words)}${kitTag}
</body>
</html>
`;
}

export const BLOCKS = ['particles', 'motion', 'sfx', 'music', 'curve', 'image', 'video', 'page'];
export const tokenParts = (v) => {
  const s = String(v).trim();
  const def = s.match(/(?:^|\s)=(\S+)/), where = s.match(/(?:^|\s)~(\S+)/);
  return { kind: s.split(/\s+/)[0], def: def ? def[1] : undefined, where: where ? where[1] : undefined, text: /^text\b/.test(s) };
};

// ---------- rounds ----------
// Every value an option shows: Today's token defaults, then what it inherits, then its own tokens.
export function resolvedValues(spec, forHistory = false) {
  const defs = {};
  for (const [k, v] of Object.entries(spec.tokens || {})) {
    const t = tokenParts(v);
    if (forHistory && (t.kind === 'image' || typeof v === 'object')) {
      const value = v?.default ?? t.def;
      if (['number', 'boolean', 'string'].includes(typeof value)) defs[k] = value;
      continue;
    }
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

const tokenKind = (v) => v?.block || v?.type || tokenParts(v).kind;
// A sprite expands to several controls, including the image or numbered sequence in its sheet.
export function mediaKeysOf(spec) {
  const keys = new Set();
  for (const [k, v] of Object.entries(spec.tokens || {})) {
    const kind = tokenKind(v);
    if (kind === 'sprite') keys.add(k + '-sheet');
    if (['image', 'video', 'page'].includes(kind)) keys.add(k);
  }
  return keys;
}

// Round N+1 marks what changed since round N by itself: "was" holds last round's value of each value that moved,
// options that weren't there get "new". Options that already say was/new keep what they say.
export function withHistory(spec, prev) {
  if (!prev || !(spec.round > 1)) return spec;
  const now = resolvedValues(spec), then = resolvedValues(prev);
  // Files belong to their own snapshot. Do not add a reference to yesterday's path to today's options.
  const media = new Set(['shot', ...mediaKeysOf(spec), ...mediaKeysOf(prev)]);
  const options = (spec.options || []).map((o) => {
    if (o.was || o.new) return o;
    if (!then[o.id]) return { ...o, new: true };
    const was = {};
    for (const k of new Set([...Object.keys(now[o.id]), ...Object.keys(then[o.id])])) {
      if (media.has(k) || !(k in now[o.id]) || !(k in then[o.id])) continue;
      if (String(now[o.id][k]).toLowerCase() !== String(then[o.id][k]).toLowerCase()) was[k] = then[o.id][k];
    }
    return Object.keys(was).length ? { ...o, was } : o;
  });
  return { ...spec, options };
}

// What a mark or note was, in a few words, for the next round's checklist and the decision log.
// "leg-left (iron) of the model hero, turned 35°, tilted 18°": where a mark on a 3D model sits, for people
export const onModel = (a) => `${[a.part, a.material && a.material !== a.part ? (a.part ? `(${a.material})` : a.material) : ''].filter(Boolean).join(' ')}${a.part || a.material ? ' of ' : ''}the model ${a.mesh || ''}${a.view ? `, turned ${Math.round(a.view.yaw)}°, tilted ${Math.round(a.view.pitch)}°` : ''}`;
// "“Buy now” (.hero > button), 640 px down": where a mark on a web page points, for people
export const onWeb = (a) => [[a.text ? `“${a.text}”` : '', a.selector ? (a.text ? `(${a.selector})` : a.selector) : ''].filter(Boolean).join(' '), a.y ? `${a.y} px down` : 'at the top'].filter(Boolean).join(', ');
const KIND_WORDS = { pin: 'pin', pen: 'stroke', stroke: 'stroke', loop: 'loop around', circle: 'circle', cross: 'cross out', arrow: 'arrow', span: 'note on a stretch', box: 'box around', text: 'text written on', measure: 'measurement', words: 'words' };
export const measureWords = (x) => (typeof x?.text === 'string' ? `${x.text}${x.options && Object.keys(x.options).length ? `; ${Object.entries(x.options).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''}` : '');
// Other words suggested for text on the page: '"Pay now" → "Pay $24"'.
export const wordsWhat = (w) => (w && typeof w.from === 'string' ? `"${w.from}" → ${w.to ? `"${w.to}"` : '(take it out)'}${w.everywhere ? ' everywhere it says this' : ''}${w.within ? ` (in "${w.within}")` : ''}` : '');
// The element under a mark on live markup: '<a.btn "Buy now"> 128×49, 18px #ffffff on #c2255c, padding 12 26, src/Buy.tsx:12'.
export const elementWhat = (e) => (e && typeof e.selector === 'string' ? `<${e.selector}${e.text ? ` "${e.text}"` : ''}>${e.component ? ` ${e.component}` : ''}${Array.isArray(e.size) ? ` ${e.size.join('×')}` : ''}${e.fontSize ? `, ${e.fontSize}px` : ''}${e.color ? ` ${e.color}` : ''}${e.background ? ` on ${e.background}` : ''}${Array.isArray(e.padding) ? `, padding ${e.padding.join(' ')}` : ''}${e.gap ? `, gap ${e.gap}` : ''}${e.source ? `, ${e.source}` : ''}` : '');
const snip = (s, n) => { s = String(s ?? '').trim().replace(/\s*\n\s*/g, ' ⏎ '); return s.length > n ? `${cutAt(s, Math.ceil(n * 0.6)).trimEnd()} … ${s.slice(-Math.floor(n * 0.3)).trimStart()}` : s; };
/** A mark on a text (Review Format 1.3 `passage`), short: 'docs/dash.md L7 "25 stamina" → "20 stamina"'. */
export function passageWhat(m, named = true) {
  const p = m.passage || {}, q = JSON.stringify(snip(p.quote, 160)), [a, b] = Array.isArray(p.line) ? p.line : [1, 1], at = `${named ? `${p.file} ` : ''}L${a}${b > a ? `-${b}` : ''}`, to = String(p.to ?? '');
  return m.kind === 'strike' ? `${at} take out ${q}${to.trim() ? ` (leaving ${JSON.stringify(to)})` : ''}` : m.kind === 'replace' ? `${at} ${q} → ${JSON.stringify(snip(to, 1200))}` : m.kind === 'insert' ? `${at} after ${q} add ${JSON.stringify(snip(to, 1200))}` : `${at} ${m.meaning || 'note'} on ${q}`;
}
export const isTextEdit = (m) => !!m?.passage && ['strike', 'replace', 'insert'].includes(m.kind);
function markWhat(m) {
  const on = m.model ? `on ${onModel(m.model)}` : m.web ? `on ${onWeb(m.web)}` : m.on?.length ? `on ${m.on.join(', ')}` : m.region ? `at ${m.region}` : '';
  const to = m.to ? ` → ${m.to.part || m.to.region || ''}` : '';
  const at = Array.isArray(m.span) ? ` @${m.span[0]}-${m.span[1]}s` : m.t != null ? ` @${m.t}s` : '';
  const tags = Array.isArray(m.tags) && m.tags.length ? ` [${m.tags.join(', ')}]` : '', pri = ['high', 'medium', 'low'].includes(m.priority) ? ` (priority ${m.priority})` : '';
  const also = m.also ? ` (the same note ${[m.also.options?.length ? `also on ${m.also.options.join(', ')}` : '', m.also.times?.length ? `also at ${m.also.times.map((t) => `${t}s`).join(', ')}` : ''].filter(Boolean).join('; ')})` : '';
  if (m.passage) return `${passageWhat(m)}${tags}${pri}`;
  const pr = Array.isArray(m.print?.at) ? ` at ${m.print.at.map((v) => `${v} ${m.print.unit}`).join(', ')}${m.print.size ? ` (${m.print.size.join(' × ')} ${m.print.unit})` : ''}` : '';
  const kind = KIND_WORDS[m.kind] || m.kind || 'mark', spot = / (on|around)$/.test(kind) ? on.replace(/^on /, '') : on; // "box around cut", not "around on cut"
  return `${m.meaning || ''} ${kind} ${spot}${pr}${to}${m.words ? ` ${wordsWhat(m.words)}` : ''}${at}${m.width ? ` at ${m.width} px wide` : ''}${measureWords(m.measure) ? ` [${measureWords(m.measure)}]` : ''}${tags}${pri}${also}`.replace(/\s+/g, ' ').trim();
}
// The timing the person tried on an option: "hold 0.10 s at 0.42 s; cut 0.60-0.72 s (2.10 s becomes 2.08 s)".
const secs = (n) => (+n).toFixed(2);
export const editWords = (e) => (e.do === 'hold' ? `hold ${secs(e.seconds)} s at ${secs(e.at)} s` : e.do === 'cut' ? `cut ${secs(e.from)}-${secs(e.to)} s` : `${secs(e.from)}-${secs(e.to)} s at ${e.rate}×`);
export const retimeWords = (rt) => `${(rt.edits || []).map(editWords).join('; ')}${Array.isArray(rt.length) ? ` (${secs(rt.length[0])} s becomes ${secs(rt.length[1])} s)` : ''}`;
/** The timings people tried on an option, one a person: a merged file has several. */
export const retimesOf = (f) => (f.retimes || [f.retime]).filter((x) => x?.edits?.length);
/** What a set's pictures were given to act on: a note, or a rejected change. `ref` (picture#cart) is the key its answer has in a reply file. */
export const picturesSaid = (fb) => (Array.isArray(fb.set?.items) ? fb.set.items : []).filter((x) => x?.id != null && (x.note || x.verdict === 'reject' || x.by?.reject?.length))
  .map((x) => ({ id: String(x.id), ref: `picture#${x.id}`, file: x.file || String(x.id), note: x.note || '', rejected: x.verdict === 'reject' || !!x.by?.reject?.length, settled: x.verdict === (fb.set.ask === 'changes' ? 'accept' : 'no'), by: x.by || {} }));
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
  [fb] = withTeam([feedbackDoc(fb)]);
  const rep = reply?.replies || {}, items = [];
  for (const [id, f] of Object.entries(fb.options || {})) {
    for (const m of f.marks || []) {
      const key = `${id}#${m.n}`, said = replyStatus(rep[key] ?? (m.id && rep[m.id]));
      const r = said.status === 'open' && m.resolved ? { status: 'answered', reply: `Settled by ${m.resolved.by} last round` } : said;
      items.push({ key, option: id, label: f.label || id, what: markWhat(m) + (m.by ? ` (${m.by})` : ''), said: m.label || '', ...(Array.isArray(m.at) ? { at: m.at } : {}), ...(m.t != null ? { t: m.t } : {}), ...(Array.isArray(m.span) ? { span: m.span } : {}), ...(m.screen ? { screen: m.screen } : {}), ...(m.width ? { width: m.width } : {}), ...(m.model ? { model: m.model } : {}), ...(m.web ? { web: m.web } : {}), ...(m.passage ? { kind: m.kind, passage: m.passage } : {}), ...r });
    }
    const rts = retimesOf(f);
    if (rts.length) items.push({ key: `${id}#timing`, option: id, label: f.label || id, what: 'timing', said: rts.map((x) => `${x.by ? `${x.by}: ` : ''}${retimeWords(x)}`).join('\n'), t: rts[0].edits[0].at ?? rts[0].edits[0].from, ...replyStatus(rep[`${id}#timing`]) });
    if (f.note) items.push({ key: `${id}#note`, option: id, label: f.label || id, what: 'note', said: f.note, ...replyStatus(rep[`${id}#note`] ?? reply?.notes?.[id]) });
  }
  const on = { choose: 'set', changes: 'a' }[fb.set?.ask] || fb.pick || Object.keys(fb.options || {})[0] || '';
  for (const x of picturesSaid(fb)) items.push({ key: x.ref, option: on, label: x.file, what: x.rejected ? 'rejected' : 'note', said: x.note, screen: x.id, ...replyStatus(rep[x.ref]) });
  if (fb.overall) items.push({ key: 'overall', option: '', label: 'Overall', what: '', said: fb.overall, ...replyStatus(rep.overall ?? reply?.message) });
  return { round: fb.round || round, items };
}
/**
 * One earlier round, for the decision log: its spec, the feedback it got, the reply to that, the spec that came after it
 * (its "changes") and the feedback the next round got (what the reviewer said about how the notes were closed).
 */
export function roundEntry(k, { spec = {}, fb, reply = {}, after = {}, next = {} }) {
  const lr = Object.entries(next.lastRound || {}), keysOf = (f) => lr.filter(([, v]) => f(v || {})).map(([key]) => key);
  const retest = { settled: keysOf((v) => v.ok === true), still: keysOf((v) => v.ok === false), retested: keysOf((v) => v.retested && v.ok != null) };
  // what was picked, with the developer's own changes, and that round's Today: every value, so a later page can
  // show either one again beside another round
  let values = null, today = null, todayLabel = '';
  try {
    const all = resolvedValues(expandSweep(spec), true), f = fb.pick ? fb.options?.[fb.pick] : null, first = (spec.options || [])[0];
    if (f?.values && typeof f.values === 'object') values = { ...all[fb.pick], ...f.values };
    else if (fb.pick && all[fb.pick]) { values = { ...all[fb.pick] }; for (const [t, ba] of Object.entries(f?.tokens || {})) if (Array.isArray(ba)) values[t] = ba[1]; }
    if (first && all[first.id]) { today = all[first.id]; todayLabel = first.label || first.id; }
  } catch {}
  const label = (id) => fb.options?.[id]?.label || (spec.options || []).find((o) => String(o.id) === String(id))?.label || id;
  const stars = {};
  for (const [id, o] of Object.entries(fb.options || {})) if (o.rating) stars[label(id)] = o.rating;
  return {
    round: k, date: fb.sentAt || fb.updatedAt || '', question: spec.question || fb.question || '',
    pick: fb.pick || null, pickLabel: fb.pick ? label(fb.pick) : '', stars, overall: fb.overall || '',
    ...(APPROVALS.includes(fb.approval) ? { approval: fb.approval } : {}),
    reviewers: fb.reviewers || (fb.reviewer ? [fb.reviewer] : []),
    message: reply.message || '', decision: reply.decision || '', changes: Array.isArray(after.changes) ? after.changes : [],
    ...(retest.settled.length || retest.still.length ? { retest } : {}),
    ...(values ? { values } : {}), ...(today ? { todayValues: today, todayLabel } : {}),
  };
}

/** What a page shows of a colleague's feedback file: their pick, stars, notes, marks and what they said on notes. */
export function colleague(d) {
  const options = Object.fromEntries(Object.entries(d.options).map(([id, f]) => [id, {
    label: f.label, ...(f.from ? { from: f.from } : {}), ...(f.rating ? { rating: f.rating } : {}), ...(f.note ? { note: f.note } : {}), ...(f.retime?.edits?.length ? { retime: f.retime } : {}),
    ...(f.marks?.length ? { marks: f.marks.map(({ n, id, kind, at, meaning, label, screen, t, span, tags, priority, model, web, also, print, measure, width, px, words, passage }) => ({ n, ...(passage ? { passage } : {}), ...(print ? { print } : {}), ...(width ? { width, ...(px ? { px } : {}) } : {}), ...(measure ? { measure } : {}), ...(words ? { words } : {}), ...(web ? { web } : {}), ...(also ? { also } : {}), ...(typeof id === 'string' ? { id } : {}), at, meaning, label, ...(screen ? { screen } : {}), ...(kind === 'span' || passage ? { kind } : {}), ...(Array.isArray(span) ? { span, t } : {}), ...(Array.isArray(tags) && tags.length ? { tags } : {}), ...(priority ? { priority } : {}), ...(model ? { model } : {}) })) } : {}),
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
  const checks = (Array.isArray(d.checklist?.items) ? d.checklist.items : []).filter((x) => x && (x.verdict || x.note));
  return { reviewer: d.reviewer, round: d.round, pick: d.pick || null, overall: d.overall || '', options, ...(team.length ? { team } : {}), ...(Array.isArray(d.set?.items) ? { set: { ask: d.set.ask, items: d.set.items.map(({ id, file, verdict, note }) => ({ id, ...(file ? { file } : {}), ...(verdict ? { verdict } : {}), ...(note ? { note } : {}) })) } } : {}), ...(checks.length ? { checklist: { total: d.checklist.total, items: checks } } : {}),
    ...(['approved', 'approved-with-changes', 'changes-required'].includes(d.approval) ? { approval: d.approval } : {}), ...(d.status ? { status: d.status } : {}), ...(d.sentAt ? { sentAt: d.sentAt } : {}) };
}

// Two reviewers' own versions both start as "mine-1" and are different things: the second one and on get their maker's name.
function apart(rs) {
  const taken = new Set();
  return rs.map(({ name, doc }) => {
    const ids = {};
    for (const [id, f] of Object.entries(doc.options || {})) {
      if (!f?.from) continue;
      if (taken.has(id)) { const to = `${id}-${slugOf(name) || 'other'}`; let n = to; for (let i = 2; taken.has(n); i++) n = `${to}-${i}`; ids[id] = n; }
      taken.add(ids[id] || id);
    }
    return { name, doc: Object.keys(ids).length ? renamed(doc, ids) : doc, ids };
  });
}
function renamed(doc, ids) {
  const at = (id) => ids[id] || id, marks = (l) => l.map((m) => (m.also?.options ? { ...m, also: { ...m.also, options: m.also.options.map(at) } } : m));
  return { ...doc, pick: doc.pick && at(doc.pick), ...(doc.apply ? { apply: { ...doc.apply, option: at(doc.apply.option) } } : {}),
    options: Object.fromEntries(Object.entries(doc.options).map(([id, f]) => [at(id), f?.marks ? { ...f, marks: marks(f.marks) } : f])) };
}

export function latestSubmissions(docs) {
  const by = new Map(); // one file per reviewer: the newest wins
  docs.forEach((d, i) => {
    const name = oneLine(d.reviewer) || `Reviewer ${i + 1}`, k = name.toLowerCase(), prev = by.get(k), at = (x) => [x.sentAt, x.updatedAt].map((y) => String(y || '')).sort().pop(); // edited after sending: that is the newer one
    if (!prev || at(d) >= at(prev.doc)) by.set(k, { name, doc: d });
  });
  return [...by.values()];
}

/**
 * Several reviewers' feedback files for one round, as one feedback file: votes (who picked what, average stars), every
 * note and mark with who made it (marks numbered again, so the reply file has one key per mark), values two reviewers
 * set differently listed as conflicts, and parts that more than one reviewer marked. `next` takes the result as it is.
 */
export function mergeFeedback(list, { expect = [] } = {}) {
  const docs = list.map(feedbackDoc).filter((d) => d && d.options && d.status !== 'merged');
  if (!docs.length) throw new Error('no feedback files to merge');
  const f0 = docs[0];
  for (const d of docs) {
    if (String(d.review) !== String(f0.review)) throw new Error(`files are for different reviews: ${f0.review} and ${d.review}`);
    if (+d.round !== +f0.round) throw new Error(`files are from different rounds: ${f0.round} and ${d.round}`);
  }
  const rs = apart(latestSubmissions(docs)), names = rs.map((r) => r.name);
  const ids = [...new Set(rs.flatMap((r) => Object.keys(r.doc.options || {})).concat(rs.map((r) => r.doc.pick).filter(Boolean)))].sort((a, b) => (a === 'today' ? -1 : b === 'today' ? 1 : a.localeCompare(b)));
  const labelOf = (id) => rs.map((r) => r.doc.options?.[id]?.label).find(Boolean) || id;
  const avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
  const votes = {};
  for (const id of ids) {
    const picks = rs.filter((r) => r.doc.pick === id).map((r) => r.name);
    const stars = Object.fromEntries(rs.filter((r) => star(r.doc.options?.[id]?.rating)).map((r) => [r.name, star(r.doc.options[id].rating)]));
    if (picks.length || Object.keys(stars).length) votes[id] = { label: labelOf(id), picks, stars, avg: avg(Object.values(stars)) };
  }
  const ranked = Object.entries(votes).sort(([, a], [, b]) => b.picks.length - a.picks.length || (b.avg || 0) - (a.avg || 0));
  const top = ranked[0], second = ranked[1];
  const tie = top && second && top[1].picks.length === second[1].picks.length && (top[1].avg || 0) === (second[1].avg || 0);
  const pick = top && top[1].picks.length && !tie ? top[0] : null;
  const options = {}, conflicts = [], spots = new Map(), byNote = new Map(); // "name|id:b#m3" and "name|ref:b#2" -> the merged mark
  for (const id of ids) {
    const out = { label: labelOf(id) }, notes = [], marks = [], tokens = {}, seen = map();
    for (const r of rs) {
      const f = r.doc.options?.[id];
      if (!f) continue;
      if (f.note) notes.push(eachLine(r.name, f.note));
      if (f.retime?.edits?.length) (out.retimes ||= []).push({ by: r.name, ...f.retime });
      for (const m of f.marks || []) {
        const mm = { ...m, n: marks.length + 1, by: r.name };
        marks.push(mm);
        const who = r.name.toLowerCase();
        const own = r.was?.[id] || id; // as their file and the replies to it call it
        byNote.set(`${who}|ref:${own}#${m.n}`, mm);
        if (typeof m.id === 'string') byNote.set(`${who}|id:${own}#${m.id}`, mm);
        for (const p of m.on || []) { const k = `${id}|${p}`; if (!spots.has(k)) spots.set(k, new Set()); spots.get(k).add(r.name); }
      }
      for (const [k, v] of Object.entries(f.tokens || {})) (seen[k] ||= []).push([r.name, v]);
      if (f.layout) out.layout = { ...(out.layout || {}), ...Object.fromEntries(Object.entries(f.layout).map(([p, e]) => [p, { ...e, by: r.name }])) };
      if (f.backToLastRound) out.backToLastRound = [...new Set([...(out.backToLastRound || []), ...f.backToLastRound])];
      if (f.from) { out.from = f.from; out.by = r.name; for (const k of ['values', 'accepted', 'rejected']) if (f[k]) out[k] = f[k]; }
    }
    const said = new Map(); // two people who want other words for the same text
    for (const m of marks) if (m.words) said.set(m.words.from, [...(said.get(m.words.from) || []), [m.by, m.words.to]]);
    for (const [from, l] of said) if (new Set(l.map(([, to]) => to)).size > 1 && new Set(l.map(([n]) => n)).size > 1) conflicts.push({ option: id, words: from, values: Object.fromEntries(l) });
    const edits = marks.filter((m) => isTextEdit(m) && !m.resolved); // two people who changed the same words of a text, not to the same
    edits.forEach((a, i) => { for (const b of edits.slice(i + 1)) if (a.by !== b.by && crossed(a, b)) conflicts.push({ option: id, passage: `${a.passage.file} L${a.passage.line?.[0] ?? 1}`, marks: [a.n, b.n], values: Object.fromEntries([a, b].map((m) => [m.by, m.passage.to])) }); });
    for (const [k, list] of Object.entries(seen)) {
      if (new Set(list.map(([, v]) => JSON.stringify(v[1]))).size === 1) tokens[k] = list[0][1];
      else conflicts.push({ option: id, token: k, values: Object.fromEntries(list.map(([n, v]) => [n, v[1]])) });
    }
    if (notes.length) out.note = notes.join('\n');
    if (marks.length) out.marks = marks;
    if (Object.keys(tokens).length) out.tokens = tokens;
    if (votes[id]?.avg) out.rating = Math.round(votes[id].avg);
    const where = Object.assign({}, ...rs.map((r) => r.doc.options?.[id]?.where)); // what their notes point to in the game
    if (Object.keys(out).length > 1) options[id] = Object.keys(where).length ? { ...out, where } : out;
  }
  const set = mergeSet(rs), checklist = mergeChecklist(rs), text = mergeText(rs, options);
  const overall = rs.flatMap((r) => [r.doc.overall, r.doc.voice && `(a spoken note of ${Math.round(r.doc.voice.seconds) || 1} s, in their own file)`].filter(Boolean).map((x) => eachLine(r.name, x))).join('\n');
  const lastRound = map();
  for (const r of rs) for (const [k, v] of Object.entries(r.doc.lastRound || {})) {
    const x = (lastRound[k] ||= { by: {} });
    x.by[r.name] = v;
  }
  for (const x of Object.values(lastRound)) {
    const vs = Object.values(x.by);
    if (vs.some((v) => v.ok === false)) x.ok = false; else if (vs.every((v) => v.ok === true)) x.ok = true;
    const t = Object.entries(x.by).filter(([, v]) => v.text).map(([n, v]) => `${n}: ${v.text}`).join('; ');
    if (t) x.text = t;
    if (vs.some((v) => v.retested)) x.retested = true;
  }
  const team = teamOnMarks(rs, byNote);
  const apply = pick ? rs.find((r) => r.doc.pick === pick && r.doc.apply?.option === pick)?.doc.apply : null;
  const agree = [...spots].filter(([, s]) => s.size > 1).map(([k, s]) => { const [option, part] = k.split('|'); return { option, part, by: [...s] }; });
  const doc = {
    format: 'betterartifacts.feedback/1.3', kit: 'betterartifacts/review.mjs merge', review: f0.review, round: f0.round, title: f0.title || '', question: f0.question || '',
    status: 'merged', updatedAt: docs.map((d) => d.sentAt || d.updatedAt || '').sort().pop() || new Date().toISOString(),
    reviewers: names, ...notYet(expect, names), pick, votes, ...(checklist ? { checklist } : {}), ...(f0.print ? { print: f0.print } : {}), ...(set ? { set } : {}), ...(text ? { text } : {}), overall, options,
    ...approvalsOf(rs),
    ...(rs.some((r) => r.doc.setup && typeof r.doc.setup === 'object') ? { setups: Object.fromEntries(rs.filter((r) => r.doc.setup && typeof r.doc.setup === 'object').map((r) => [r.name, r.doc.setup])) } : {}),
    ...(Object.keys(lastRound).length ? { lastRound } : {}), ...(team.length ? { team } : {}), ...(conflicts.length ? { conflicts } : {}), ...(agree.length ? { sameSpot: agree } : {}), ...(apply ? { apply } : {}),
  };
  doc.digest = mergedDigest(doc, tie && ranked.filter(([, v]) => v.picks.length === top[1].picks.length && (v.avg || 0) === (top[1].avg || 0)).map(([id]) => id));
  return doc;
}
// Everyone's checklist as one: who said what on each check. One "no" fails it, since somebody saw something wrong.
function crossed(a, b) {
  const p = a.passage, q = b.passage, [short, long] = String(p.quote).length < String(q.quote).length ? [p, q] : [q, p];
  if (p.file !== q.file || p.line?.[1] < q.line?.[0] || q.line?.[1] < p.line?.[0]) return false;
  if (p.quote === q.quote && p.before === q.before && a.kind === b.kind && (p.to === q.to || a.kind === 'insert')) return false; // the same, or two additions after the same words
  const around = String(long.before ?? '') + long.quote + String(long.after ?? ''), from = String(long.before ?? '').length;
  for (let i = around.indexOf(short.quote); i >= 0; i = around.indexOf(short.quote, i + 1)) {
    const back = String(short.before ?? '').slice(-Math.min(i, 12)), same = !back || around.slice(0, i).endsWith(back);
    if (same) { const s = short === p ? a : b, l = long === p ? a : b, at = (m, x, y) => (m.kind === 'insert' ? [y, y] : [x, y]), [x1, y1] = at(s, i, i + short.quote.length), [x2, y2] = at(l, from, from + long.quote.length); return s.kind === 'insert' || l.kind === 'insert' ? x1 < y2 && y1 > x2 : x1 < y2 && x2 < y1; }
  }
  return false;
}
// The files of a text review and what everyone together asks of each.
function mergeText(rs, options) {
  const by = new Map();
  for (const r of rs) for (const f of Array.isArray(r.doc.text?.files) ? r.doc.text.files : []) if (f && typeof f.file === 'string') by.set(f.file, [...(by.get(f.file) || []), f]);
  if (!by.size) return null;
  const marks = Object.values(options).flatMap((o) => o.marks || []);
  return { files: [...by].map(([file, l]) => { const mine = marks.filter((m) => m.passage?.file === file), edits = mine.filter(isTextEdit).length; return { file, ...(new Set(l.map((x) => x.hash)).size === 1 ? { hash: l[0].hash } : {}), lines: l[0].lines, edits, notes: mine.length - edits }; }) };
}
function mergeChecklist(rs) {
  const items = new Map();
  for (const r of rs) for (const x of Array.isArray(r.doc.checklist?.items) ? r.doc.checklist.items : []) {
    if (!x || x.id == null) continue;
    const { verdict, note, by, ...own } = x, it = items.get(x.id) || items.set(x.id, { ...own, by: {} }).get(x.id);
    if (CHECK_WORDS[verdict]) (it.by[verdict] ||= []).push(r.name);
    if (note) it.note = [it.note, `${r.name}: ${note}`].filter(Boolean).join('\n');
  }
  const list = [...items.values()].map(({ by, ...x }) => { const v = Object.keys(CHECK_WORDS).find((k) => by[k]); return { ...x, ...(v ? { verdict: v, by } : {}) }; });
  return list.length ? { total: list.length, items: list } : null;
}
const CHECK_WORDS = { fail: 'FAILED', pass: 'passed', na: "doesn't apply" };
function mergedCheckLines(c) {
  const said = (v) => c.items.filter((x) => (x.verdict || '') === v), q = (x) => `check#${x.id} "${oneLine(x.text || x.id)}"`, open = said(''), whose = (x) => `${x.required ? ' (required)' : ''}${x.for ? ` (for ${x.for.join(', ')})` : ''}`;
  const L = [`CHECKLIST ${c.total} checks: ${[['fail', 'failed'], ['pass', 'passed'], ['na', "didn't apply"], ['', 'nobody answered']].filter(([v]) => said(v).length).map(([v, w]) => `${said(v).length} ${w}`).join(', ')}`];
  const notes = (x) => String(x.note || '').split('\n').filter(Boolean).map((n) => n.replace(/^([^:]+): /, '$1: "') + '"').join('; ');
  for (const x of said('fail')) L.push(`  FAILED ${q(x)}${whose(x)}: no from ${x.by.fail.join(', ')}${x.by.pass ? `, yes from ${x.by.pass.join(', ')}` : ''}${x.note ? `. ${notes(x)}` : ''}`);
  for (const x of c.items) if (x.verdict !== 'fail' && x.note) L.push(`  note on ${q(x)}: ${notes(x)}`);
  if (open.length) L.push(`  NOBODY ANSWERED ${open.map((x) => q(x) + whose(x)).join('; ')}`);
  return L;
}
// What each reviewer said about the pictures of a set: every picture with who said what, and the verdict they agree on.
const SET_VERDICTS = { choose: ['keep', 'maybe', 'no'], changes: ['accept', 'reject'] };
function mergeSet(rs) {
  const docs = rs.filter((r) => Array.isArray(r.doc.set?.items)), items = new Map();
  if (!docs.length) return null;
  for (const r of docs) for (const x of r.doc.set.items) {
    if (!x || x.id == null) continue;
    const it = items.get(x.id) || items.set(x.id, { id: x.id, file: x.file || String(x.id), by: map() }).get(x.id);
    if (typeof x.verdict === 'string') (it.by[x.verdict] ||= []).push(r.name);
    if (x.changed) it.changed ||= x.changed;
    if (x.note) it.note = [it.note, eachLine(r.name, x.note)].filter(Boolean).join('\n');
  }
  const list = [...items.values()].map(({ by: said0, ...x }) => { const by = { ...said0 }; const said = Object.keys(by); return { ...x, ...(said.length === 1 && by[said[0]].length === docs.length ? { verdict: said[0] } : {}), ...(said.length ? { by } : {}) }; });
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
  const L = [], q = (s) => { s = oneLine(s); return `"${s.length > 4000 ? cutAt(s, 4000) + '… (cut: the whole text is in the feedback file)' : s}"`; }, fv = (v) => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : String(v));
  L.push(`REVIEW ${d.review} r${d.round}: ${d.title} (${d.reviewers.length} reviewers: ${d.reviewers.join(', ')})`);
  if (d.question) L.push(`Q: ${d.question}`);
  if (d.notYet?.length) L.push(`NOT YET ${d.notYet.join(', ')}: no feedback from them in these files. Ask the developer whether to wait before you build.`);
  const vs = Object.entries(d.votes).sort(([, a], [, b]) => b.picks.length - a.picks.length || (b.avg || 0) - (a.avg || 0));
  if (vs.length) L.push(`VOTES ${vs.map(([id, v]) => `${id} ${q(v.label)} ${v.picks.length}${v.picks.length ? ` (${v.picks.join(', ')})` : ''}${v.avg ? ` ★${v.avg}` : ''}`).join(' | ')}`);
  if (d.set) L.push(...mergedSetLines(d.set));
  if (d.pick || vs.length || !(d.set || d.text)) L.push(d.pick ? `PICK ${d.pick} ${q(d.votes[d.pick].label)} (most votes)` : tie?.length ? `PICK none: a tie between ${tie.join(' and ')}. Ask the developer.` : 'PICK none');
  if (d.approval) L.push(`${(d.text ? TEXT_APPROVAL : APPROVAL_LINE)[d.approval]}${Object.keys(d.approvals || {}).length > 1 ? ` (the strictest: ${Object.entries(d.approvals).map(([n, a]) => `${n} ${a}`).join(', ')})` : ''}`);
  for (const f of d.text?.files || []) L.push(`TEXT ${f.file}: ${f.edits} edit${f.edits === 1 ? '' : 's'} to write in, ${f.notes} note${f.notes === 1 ? '' : 's'}`);
  if (d.print?.width) L.push(`PRINT ${d.print.width} × ${d.print.height} ${d.print.unit} once cut${d.print.bleed ? `, ${d.print.bleed} ${d.print.unit} bleed` : ''}; places on it are from the top left corner of the cut page`);
  for (const x of d.print?.pictures || []) L.push(`  ${{ low: `LOW RESOLUTION ${x.dpi} dpi`, bleed: 'NO BLEED', shape: 'WRONG SHAPE' }[x.problem] || x.problem}: ${[x.file, x.option && `on ${x.option}`].filter(Boolean).join(' ')}`);
  if (d.checklist) L.push(...mergedCheckLines(d.checklist));
  for (const [n, x] of Object.entries(d.setups || {})) L.push(`SETUP ${n}: ${[`${x.browser || '?'}${x.os ? ` on ${x.os}` : ''}`, x.refreshHz ? `${x.refreshHz} Hz` : '', x.fps && x.refreshHz && x.fps < x.refreshHz * 0.9 ? `ran at ${x.fps} fps` : '', Array.isArray(x.input) && x.input.length ? `input: ${x.input.join(', ')}` : ''].filter(Boolean).join('; ')}`);
  for (const s of d.sameSpot || []) L.push(`SAME SPOT [${s.part}] on ${s.option}: marked by ${s.by.join(', ')}`);
  for (const c of d.conflicts || []) L.push(c.passage ? `DISAGREE ${c.passage}: ${c.marks.map((n) => `${c.option}#${n}`).join(' and ')} change the same words: ${Object.entries(c.values).map(([n, v]) => `${n} ${v ? q(v) : '(take it out)'}`).join(', ')}. Ask which` : `DISAGREE ${c.option} ${c.words ? `words ${q(c.words)}` : c.token}: ${Object.entries(c.values).map(([n, v]) => `${n} ${c.words ? (v ? q(v) : '(take it out)') : fv(v)}`).join(', ')}`);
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
      if (m.element) L.push(`     on ${elementWhat(m.element)}`);
      for (const x of m.thread || []) L.push(`     ↳ ${x.by}: ${q(x.text)}`);
      if (m.reactions) L.push(`     ${Object.entries(m.reactions).map(([y, ns]) => `${y} ${ns.join(', ')} (${REACTION_WORDS[y] || 'reacted'})`).join(' | ')}`);
      if (m.assigned) L.push(`     → for ${m.assigned.to}${m.assigned.by !== m.assigned.to ? ` (assigned by ${m.assigned.by})` : ''}`);
      if (m.pinned) L.push(`     📌 pinned by ${m.pinned.by}: keep in sight`);
      if (m.resolved) L.push(`     ✓ resolved by ${m.resolved.by}: settled, nothing to do`);
    }
  }
  for (const x of d.team || []) { for (const y of x.replies || []) L.push(`ON ${x.on} (not in these files) ${x.by}: ${q(y.text)}`); if (x.resolved?.done) L.push(`ON ${x.on} (not in these files) resolved by ${x.by}`); if (x.pinned?.done) L.push(`ON ${x.on} (not in these files) pinned by ${x.by}`); if (x.assigned?.to) L.push(`ON ${x.on} (not in these files) assigned to ${x.assigned.to} by ${x.by}`); }
  if (d.apply?.set?.length) L.push(`APPLY ${d.apply.option}: ${d.apply.set.map((x) => `${x.src || x.token}=${x.value}`).join('; ')}`);
  return L.map((l) => l.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]+/g, ' ')).join('\n'); // a title or a value with a new line in it must not look like a line of ours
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
    const maker = rs.find((x) => x.name.toLowerCase() === (m[1] ?? r.name).toLowerCase()), [oid, no] = m[2].split('#');
    if (maker?.ids?.[oid]) m[2] = `${maker.ids[oid]}#${no}`;
    const who = (m[1] ?? r.name).toLowerCase(), there = byNote.get(`${who}|ref:${m[2]}`);
    // by its id; by its number only where one side has no id, since the numbers move when a note is taken off
    const mark = (typeof e.id === 'string' && byNote.get(`${who}|id:${m[2].split('#')[0]}#${e.id}`)) || (typeof e.id === 'string' && typeof there?.id === 'string' ? null : there);
    const replies = (Array.isArray(e.replies) ? e.replies : []).filter((y) => y && typeof y.text === 'string' && y.text.trim());
    const res = e.resolved && typeof e.resolved.done === 'boolean' ? { by: r.name, done: e.resolved.done, at: String(e.resolved.at || '') } : null;
    const pin = e.pinned && typeof e.pinned.done === 'boolean' ? { by: r.name, done: e.pinned.done, at: String(e.pinned.at || '') } : null;
    const rx = [...new Set((Array.isArray(e.reactions) ? e.reactions : []).filter((y) => Object.hasOwn(REACTION_WORDS, y)))];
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
/** Files of one round with what their people said on notes (settled, replies, who takes it) put on the marks, as a merge does, each file still its own. */
export function withTeam(docs) {
  if (!docs.some((d) => d?.options && d.status !== 'merged' && Array.isArray(d.team) && d.team.length)) return docs;
  const byNote = new Map(), rs = docs.map((d, i) => ({ name: oneLine(d.reviewer) || `Reviewer${docs.length > 1 ? ` ${i + 1}` : ''}`, doc: d }));
  const out = rs.map(({ name, doc }) => ({ ...doc, team: [], options: Object.fromEntries(Object.entries(doc.options || {}).map(([id, f]) => [id, !f?.marks ? f : { ...f, marks: f.marks.map((m) => {
    const mm = { ...m }, who = name.toLowerCase();
    byNote.set(`${who}|ref:${id}#${m.n}`, mm);
    if (typeof m.id === 'string') byNote.set(`${who}|id:${id}#${m.id}`, mm);
    return mm;
  }) }])) }));
  teamOnMarks(rs, byNote);
  return out;
}
// The reviewer's decision (Review Format 1.3). Merged, the strictest one counts: one "changes required" means
// another round; "approved with changes" beats "approved".
export const APPROVALS = ['approved', 'approved-with-changes', 'changes-required'];
const APPROVAL_LINE = {
  approved: 'APPROVED: build the pick as it is; no new round',
  'approved-with-changes': 'APPROVED WITH CHANGES: build the pick with the notes below taken in; no new round',
  'changes-required': 'CHANGES REQUIRED: make another round to review',
};
export const TEXT_APPROVAL = {
  approved: 'APPROVED: the text is good as it is; no new round',
  'approved-with-changes': 'APPROVED WITH CHANGES: write the edits below in and act on the notes; no new round',
  'changes-required': 'CHANGES REQUIRED: write the edits in, act on the notes, and make another round to review',
};
function approvalsOf(rs) {
  const approvals = Object.fromEntries(rs.filter((r) => APPROVALS.includes(r.doc.approval)).map((r) => [r.name, r.doc.approval]));
  const vals = Object.values(approvals);
  if (!vals.length) return {};
  return { approval: APPROVALS[Math.max(...vals.map((a) => APPROVALS.indexOf(a)))], approvals };
}
/** A review's id as the start of a file name: whatever a file says its review is called, it stays in its folder. */
export const fileId = (s) => oneLine(s).replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').replace(/^[.-]+/, '') || 'review';
/** A session file (tools/session.mjs, Review Format 1.3): [{ name, doc }], one feedback document per page. */
export function splitSession(s) {
  s = s?.data?.pages ? s.data : s;
  if (!s || !Array.isArray(s.pages)) throw new Error('not a session file: it has no "pages"');
  return s.pages.filter((d) => d && d.review && d.options).map((d, i) => ({ name: `${fileId(d.review)}-r${+d.round || 1}${d.reviewer ? '-' + (slugOf(d.reviewer) || i + 1) : ''}.feedback.json`, doc: d }));
}
// A feedback file as the db or the local server returns it, or wrapped by a tool.
export const feedbackDoc = (x) => (x && x.review && x.options ? x : x?.data?.review ? x.data : x?.value?.review ? x.value : x?.doc?.review ? x.doc : x);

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
// The next round's checklist: what passed or didn't apply is not asked again; what failed comes back with what they said.
function nextChecklist(next, fb, round) {
  const spec = next.checklist, wrap = spec && !Array.isArray(spec) && typeof spec === 'object';
  const said = new Map((Array.isArray(fb.checklist?.items) ? fb.checklist.items : []).map((x) => [oneLine(x.text), x])), list = wrap ? spec.items : spec, todo = [], changes = [];
  if (!said.size || !Array.isArray(list)) return { todo, changes, failed: [] };
  const failed = [], settled = [], left = [];
  for (const x of list) {
    const o = typeof x === 'string' ? { text: x } : x, s = said.get(oneLine(o?.text));
    if (s?.verdict === 'pass' || s?.verdict === 'na') { settled.push(o); continue; }
    if (s?.verdict !== 'fail') { left.push(x); continue; }
    failed.push(s);
    left.push({ ...o, id: s.id, was: { round, ...(s.note ? { note: s.note } : {}) } });
    todo.push(`check#${s.id} "${oneLine(s.text)}" failed${s.note ? `: "${oneLine(s.note)}"` : ''}`);
  }
  if (!left.length) delete next.checklist; else if (wrap) spec.items = left; else next.checklist = left;
  if (settled.length) {
    changes.push(`${settled.length} check${settled.length === 1 ? '' : 's'} you settled ${settled.length === 1 ? 'is' : 'are'} not asked again.`);
    todo.push(`checks they settled are out of the checklist; put back any that your changes could break: ${settled.map((o) => `"${oneLine(o.text)}"`).join(', ')}`);
  }
  return { todo, changes, failed };
}
// Starts round N+1 from round N's feedback: keeps round N as review.r<N>.json, folds the developer's own tweaks
// into the options they made them on, turns "my version" into an option, and (applied=true, once the pick was
// written into the game) makes the pick the new Today. Returns the new spec, a reply skeleton and what's left to do.
export function nextRound(spec, fb, applied = false) {
  [fb] = withTeam([feedbackDoc(fb)]);
  const round = (spec.round || 1) + 1;
  const next = JSON.parse(JSON.stringify(expandSweep(spec))); // round 2 lists the swept options, so tweaks land on them
  delete next.sweepError;
  next.round = round;
  delete next.changes;
  next.options = (next.options || []).map(({ was, new: isNew, changes, ...o }) => o);
  const setTodo = nextSet(next, fb), checks = nextChecklist(next, fb, round - 1);
  const todo = [], changes = [];
  const byId = () => map(next.options.map((o) => [o.id, o]));
  const fv = (v) => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : String(v));
  const blocks = Object.keys(next.tokens || {}).filter((k) => BLOCKS.includes(tokenParts(next.tokens[k]?.block || next.tokens[k]).kind));
  const known = (k) => (Object.hasOwn(next.tokens || {}, k) ? !/^(image|video|page)\b/.test(String(next.tokens[k]?.type ?? next.tokens[k])) : blocks.some((b) => k.startsWith(b + '-')));
  for (const [id, f] of Object.entries(fb.options || {})) {
    // only values this review has, and never where a picture comes from: the page can't change those either
    const tweaks = Object.entries(f.tokens || {}).filter(([k, v]) => Array.isArray(v) && known(k));
    if (f.from) {
      // the developer's own version: keep it as an option of its own
      let nid = byId()[id] ? id : id.replace(/[^\w-]/g, '') || 'mine';
      if (nid !== id) { const base = nid.replace(/-+$/, '') || 'mine'; nid = base; for (let i = 2; byId()[nid]; i++) nid = `${base}-${i}`; } // two people's versions, whose names leave nothing in an id, both stay
      if (!byId()[nid]) {
        // gone through one by one, it is Today with what they accepted: built on the proposal, what they rejected would come back
        const from = f.accepted ? next.options[0]?.id : f.from;
        const whose = f.by ? `${f.by}'s` : 'Your'; // merged, there can be one from each reviewer
        next.options.push({ id: nid, label: f.by && !(f.label || '').includes(f.by) ? `${f.label || 'My version'} (${f.by})` : f.label || 'Your version', summary: `${whose} version of ${byId()[f.from]?.label || f.from}, from round ${round - 1}.`,
          ...(byId()[from] ? { extends: from } : {}), tokens: Object.fromEntries(tweaks.map(([k, [, b]]) => [k, b])) });
        changes.push(`${whose} version of ${byId()[f.from]?.label || f.from} is an option now.`);
      }
    } else if (tweaks.length && byId()[id]) {
      const o = byId()[id];
      o.tokens = { ...(o.tokens || {}), ...Object.fromEntries(tweaks.map(([k, [, b]]) => [k, b])) };
      changes.push(`${o.label}: your tweaks kept (${tweaks.map(([k, [a, b]]) => `${k} ${fv(a)}→${fv(b)}`).join(', ')}).`);
    }
    const left = [];
    if (f.note) left.push(`note: "${oneLine(f.note)}"`);
    for (const x of f.retimes || (f.retime?.edits?.length ? [f.retime] : [])) left.push(`timing${x.by ? ` (${x.by})` : ''}: ${retimeWords(x)}`);
    for (const m of (f.marks || []).filter((x) => !x.resolved)) left.push(m.passage ? `${id}#${m.n} ${passageWhat(m)}${m.label ? ` "${oneLine(m.label)}"` : ''}${m.by ? ` (${m.by})` : ''}` : `${id}#${m.n} ${m.meaning || ''} ${m.kind || ''}${m.on?.length ? ` [${m.on.join(', ')}]` : ''}${m.words ? ` ${wordsWhat(m.words)}` : ''}${m.label ? ` "${m.label}"` : ''}${m.by ? ` (${m.by})` : ''}`.replace(/\s+/g, ' '));
    if (f.layout) left.push(`layout: ${Object.keys(f.layout).join(', ')} (moved, scaled or hidden on the page)`);
    if (left.length && fb.text) todo.push(...left); else if (left.length) todo.push(`[${id}] ${f.label || id}: ${left.join(' | ')}`);
  }
  if (applied && fb.pick && byId()[fb.pick]) {
    const vals = resolvedValues(next)[fb.pick], first = next.options[0]; // with their tweaks, as the page applied it
    const extra = {};
    for (const [k, v] of Object.entries(vals)) {
      const t = next.tokens?.[k];
      if (typeof t === 'string' && / =\S+/.test(' ' + t.trim())) {
        const parts = tokenParts(t), val = parts.text ? String(v).replace(/ /g, '_') : String(v);
        next.tokens[k] = (' ' + t.trim()).replace(/ =\S+/, ' =' + val).trim();
      } else if (k !== 'shot' && !/^(image|video|page)\b/.test(String(t ?? ''))) extra[k] = v; // block values stay on Today itself
    }
    if (Object.keys(extra).length) first.tokens = { ...(first.tokens || {}), ...extra };
    const picked = byId()[fb.pick];
    first.summary = `${picked.label}, applied after round ${round - 1}.`;
    picked.tokens = Object.fromEntries(Object.entries(picked.tokens || {}).filter(([k]) => k === 'shot'));
    if (picked !== first) delete picked.extends; // equal to Today, not to what it was built on
    changes.unshift(`Today is now ${picked.label} (written into the game).`);
    todo.unshift(`option ${picked.id} now equals Today: give it a new idea, or remove it`);
  }
  next.changes = changes;
  todo.push(...setTodo.todo, ...checks.todo); changes.push(...setTodo.changes, ...checks.changes);
  if (!next.options.length) delete next.options; // a set says its own
  const reply = { format: 'betterartifacts.reply/1.0', review: spec.review, round: round - 1, message: '', replies: {}, notes: {} };
  for (const [id, f] of Object.entries(fb.options || {})) {
    for (const m of f.marks || []) reply.replies[`${id}#${m.n}`] = '';
    if (retimesOf(f).length) reply.replies[`${id}#timing`] = '';
    if (f.note) reply.replies[`${id}#note`] = '';
  }
  for (const x of picturesSaid(fb)) reply.replies[x.ref] = '';
  for (const x of checks.failed) reply.replies[`check#${x.id}`] = '';
  if (fb.overall) reply.replies.overall = '';
  reply.decision = '';
  return { spec: next, reply, todo };
}

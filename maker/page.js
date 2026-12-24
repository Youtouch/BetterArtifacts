// What the page maker makes: from the options someone put together to a review page, and back again from a page (and the
// feedback it got) to the options of the next round. No file reading and no buttons here, so Node's tests run it too.
import { RASTER } from './raster.js';
import { cutAt, expandSweep, feedbackDoc, lastRoundOf, latestSubmissions, mergeFeedback, nextRound, oneLine, revision, roundEntry, specPage, submissionProblem } from '../tools/rounds.mjs';
import { docOptions, fromSet, picsOf, setOf, setQuestion, setTitle } from './set.js';
import { WIDTHS, pagePanels } from '../tools/web-page.mjs';
import { atWidths, checksSpec, failedChecks, printSpec, widthsSpec } from './extra.js';

/* A review being made:
 *   { id, round, title, question, from, reviewers, view, blind, behind, options, last }, or `set` for many pictures (set.js)
 * An option: { id?, label, summary, items: [item], was: [item], now, isNew }
 * An item is one file (or a set of numbered pictures, or typed words), by its name in `files`:
 *   { kind: 'picture' | 'clip' | 'sound' | 'model' | 'frames' | 'words' | 'page', file, w, h, dur, list, fps, text }
 * files: { name: { type, url } }: url is what the page gets, a data: URL (or a blob: URL for the preview). */
export const KINDS = {
  picture: { one: 'picture', many: 'pictures', token: 'shot' },
  clip: { one: 'clip', many: 'clips', token: 'clip' },
  frames: { one: 'animation', many: 'animations', token: 'anim' },
  sound: { one: 'sound', many: 'sounds', token: 'sound' },
  model: { one: '3D model', many: '3D models', token: 'model' },
  words: { one: 'text', many: 'texts', token: 'words' },
  page: { one: 'web page', many: 'web pages', token: 'page' },
};
// Drawing apps' own files, read as they are (art.js).
export const ART = ['psd', 'aseprite', 'ase', 'kra', 'ora', 'tga'];
const EXT = {
  picture: [...ART, 'png', 'jpg', 'jpeg', 'jfif', 'gif', 'webp', 'svg', 'avif', 'bmp', 'heic', 'heif', 'ico', ...RASTER],
  clip: ['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv'],
  sound: ['mp3', 'wav', 'aif', 'aiff', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac'],
  model: ['glb', 'gltf', 'obj', 'fbx', 'stl', 'ply'],
  page: ['html', 'htm'],
};
export const extOf = (name) => (/\.([a-z0-9]+)$/i.exec(String(name)) || [])[1]?.toLowerCase() || '';
export function kindOf(name, type = '') {
  const e = extOf(name);
  for (const [k, list] of Object.entries(EXT)) if (list.includes(e)) return k;
  if (/^image\//.test(type)) return 'picture';
  if (/^video\//.test(type)) return 'clip';
  if (/^audio\//.test(type)) return 'sound';
  return '';
}
// Files people have that a browser can't show, and how to get one it can.
const EXPORT = {
  psb: 'Save it from Photoshop as PSD or PNG', xcf: 'Export it from GIMP as PNG', procreate: 'Share it from Procreate as PSD or PNG',
  clip: 'Export it from Clip Studio as PSD or PNG', eps: 'Export it as SVG or PNG',
  indd: 'Export its pages from InDesign as a PDF', fig: 'Export the frames from Figma as PNG or SVG', sketch: 'Export the artboards from Sketch as PNG or SVG', xd: 'Export the artboards as PNG',
  dds: 'Export it as PNG',
  blend: 'Export it from Blender as GLB or FBX', dae: 'Export it as GLB', usd: 'Export it as GLB', usdz: 'Export it as GLB', max: 'Export it from 3ds Max as FBX or GLB', ma: 'Export it from Maya as FBX or GLB', mb: 'Export it from Maya as FBX or GLB', ztl: 'Export it from ZBrush as GLB or OBJ',
  avi: 'Export it as MP4 (H.264)', wmv: 'Export it as MP4 (H.264)', prproj: 'Export the sequence from Premiere as MP4', aep: 'Render the composition as MP4', drp: 'Export the timeline from Resolve as MP4',
  mid: 'Render it as WAV or MP3', midi: 'Render it as WAV or MP3', flp: 'Render it from FL Studio as WAV or MP3', als: 'Export it from Live as WAV or MP3', logicx: 'Bounce it from Logic as WAV or MP3',
  doc: 'Save it as .docx or as a PDF', odt: 'Save it as .docx or as a PDF', rtf: 'Save it as .docx or as a PDF', pages: 'Export it from Pages as Word or PDF', xls: 'Save it as .xlsx or CSV', numbers: 'Export it from Numbers as CSV or PDF',
  pptx: 'Export its slides as pictures', key: 'Export its slides as pictures', rar: 'Unpack it first, then drop the files inside', '7z': 'Unpack it first, then drop the files inside',
};
export const howToExport = (name) => EXPORT[extOf(name)] || '';

/* ---------- names ---------- */
const natural = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });
export const byName = (a, b) => natural(a.name, b.name);
const bare = (n) => String(n).replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]+$/i, '');
const MACHINE = /^(img|dsc|dscn|dscf|mvimg|pxl|image|photo|picture|screenshot|screen shot|screen recording|screenrecording|capture|untitled|unnamed|download|snap|scan|recording|clip|video|audio|sans titre|capture d.?écran|bildschirmfoto|whatsapp \w+|signal|frame|render|output|export|copy|chatgpt image|gemini generated image|\w*\d{6,}\w*|[0-9a-f]{8,}|[\d\s._:()\-]+)([\s._()\-]|\d|at\b|am\b|pm\b|copy\b|from\b)*$/i;
/** Short names for a set of files: "logo_v2-fox.png" and "logo_v2-owl.png" are "Fox" and "Owl". Camera and screenshot names give ''. */
export function niceNames(names) {
  const words = names.map((n) => bare(n).replace(/([a-z])([A-Z])/g, '$1 $2').split(/[\s._()[\]-]+/).filter(Boolean));
  if (names.length > 1) {
    const same = (get) => { const w = words.map(get); return w.every((x) => x != null && x.toLowerCase() === w[0].toLowerCase()); };
    while (words.every((w) => w.length > 1) && same((w) => w[0])) words.forEach((w) => w.shift());
    while (words.every((w) => w.length > 1) && same((w) => w[w.length - 1])) words.forEach((w) => w.pop());
  }
  return words.map((w, i) => {
    const s = w.join(' ').trim();
    if (!s || MACHINE.test(bare(names[i])) || MACHINE.test(s) || /^v?\d+$/i.test(s)) return /^v\d+$/i.test(s) ? `Version ${s.slice(1)}` : '';
    return cutAt(s.charAt(0).toUpperCase() + s.slice(1), 40);
  });
}
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const letterName = (i) => `Option ${i < 26 ? LETTERS[i] : i + 1}`;
export const slug = (s, n = 40) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, n).replace(/^-+|-+$/g, '');

/** Numbered pictures ("coin_00.png" to "coin_23.png") among the files: [{ name, list }], six or more in a row each. */
export function numbered(files) {
  const sets = new Map();
  for (const f of files) {
    const m = /^(.*?)(\d+)(\.(?:png|jpe?g|webp|gif))$/i.exec(f.name);
    if (!m) continue;
    const k = `${m[1]}|${m[3].toLowerCase()}`;
    if (!sets.has(k)) sets.set(k, []);
    sets.get(k).push([+m[2], f]);
  }
  const out = [];
  for (const [k, list] of sets) {
    list.sort((a, b) => a[0] - b[0]);
    const step = list.length > 1 ? list[1][0] - list[0][0] : 0;
    if (list.length < 6 || list.length > 300 || step < 1 || step > 10 || !list.every(([n], i) => n === list[0][0] + i * step)) continue;
    out.push({ name: k.split('|')[0].replace(/[\s._-]+$/, '') || 'Animation', list: list.map(([, f]) => f) });
  }
  return out;
}

/* ---------- the page's config ---------- */
/** Written work: everything on the page is a text, on a sheet of its own width. */
export const onPaper = (st) => st.options.length > 0 && st.options.every((o) => o.items.length && o.items.every((x) => x.paper));
const PAPER = 820;
export const kindsIn = (st) => [...new Set(st.options.flatMap((o) => o.items.map((x) => x.kind)))];
const DEFAULT_Q = {
  picture: 'Which one works best, and why?', clip: 'Which take works best, and why?', frames: 'Which one moves best?', sound: 'Which one sounds right?', model: 'Which model should we go with?', words: 'Which words work best?', page: 'Which page works best, and what would you change?',
};
export function defaultQuestion(st) {
  if (st.set) return setQuestion(st.set);
  if (st.options.length === 1) return 'What would you change?';
  const k = kindsIn(st);
  return onPaper(st) ? 'Which one reads best, and what would you change?' : k.length === 1 ? DEFAULT_Q[k[0]] : 'Which one works best, and why?';
}
export const defaultTitle = (st) => { if (st.set) return setTitle(st.set); if (onPaper(st)) return st.options.length === 1 ? 'One text' : `${st.options.length} texts`; const k = kindsIn(st), n = st.options.length; return n ? `${n} ${k.length === 1 ? (n === 1 ? KINDS[k[0]].one : KINDS[k[0]].many) : 'options'}`.replace(/^1 /, 'One ') : ''; };
const r2 = (x) => Math.round(x * 100) / 100;
/** The size of the picture area, in pixels: the shape most items have, as big as the biggest. */
export function stageOf(st) {
  const n = Math.max(1, ...st.options.map((o) => o.items.length)), all = st.options.flatMap((o) => o.items), seen = all.filter((x) => x.w && x.h);
  const cols = n === 1 ? 1 : n <= 4 && seen.length && seen.every((x) => x.h > x.w * 1.2) ? n : Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
  let w = 1280, h = 720, small = false;
  if (onPaper(st)) return { width: PAPER * cols + 16 * (cols - 1), height: 1060 * rows + 16 * (rows - 1), cols, small, gap: n > 1 ? 16 : 0 };
  const web = all.length && all.every((x) => x.kind === 'page') && n === 1 && pagePanels('page', st.at);
  if (web) return { ...web.stage, cols: web.columns, small, gap: st.at === 'both' ? 16 : 0 };
  if (seen.length) {
    const shapes = new Map();
    for (const x of seen) { const k = Math.round((x.w / x.h) * 50); if (!shapes.has(k)) shapes.set(k, []); shapes.get(k).push(x); }
    const most = [...shapes.values()].sort((a, b) => b.length - a.length || b[0].w * b[0].h - a[0].w * a[0].h)[0], big = most.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
    ({ w, h } = big);
    small = Math.max(...seen.map((x) => Math.max(x.w, x.h))) <= 128; // pixel art and icons: grown by whole steps, edges kept sharp
    const up = Math.max(w, h) < 640 ? Math.ceil(640 / Math.max(w, h)) : 1, down = Math.max(w, h) > 2560 ? 2560 / Math.max(w, h) : 1;
    w = Math.round(w * up * down); h = Math.round(h * up * down);
    if (w / h > 4) h = Math.round(w / 4); // a strip still needs room for notes
    if (h / w > 4) w = Math.round(h / 4);
  } else if (all.some((x) => x.kind === 'page')) h = 800;
  else if (all.every((x) => x.kind === 'sound')) [w, h] = [1000, 420];
  else if (all.every((x) => x.kind === 'model')) [w, h] = [1280, 900];
  else if (all.every((x) => x.kind === 'words')) [w, h] = [1000, 460];
  const gap = n > 1 ? 16 : 0;
  return { width: w * cols + gap * (cols - 1), height: h * rows + gap * (rows - 1), cols, small, gap };
}
const BEHIND = { white: '#ffffff', grey: '#7d828c', dark: '#14171d', checker: 'repeating-conic-gradient(#d9dce1 0 25%,#ffffff 0 50%) 0 0/28px 28px' };
/** What to put behind the pictures: what was chosen, or white under see-through ones, so a black logo is not lost on a dark page. */
export const behindOf = (st) => (st.behind && st.behind !== 'auto' ? st.behind : kindsIn(st).every((k) => k === 'words') || onPaper(st) ? 'white' : st.options.some((o) => o.items.some((x) => x.clear)) ? 'checker' : 'dark');
const tokenOf = (kind, i) => KINDS[kind].token + (i ? `-${i + 1}` : '');
/** The tokens an option sets for its items. */
function valuesOf(items, uses) {
  const t = {};
  items.forEach((x, i) => {
    const k = tokenOf(x.kind, i);
    uses?.add(`${x.kind}|${i}`);
    if (['picture', 'clip', 'page'].includes(x.kind)) t[k] = x.file;
    else if (x.kind === 'words') t[k] = x.text || '';
    else if (x.kind === 'sound') t[`${k}-sound`] = keyOf(x.file);
    else if (x.kind === 'model') t[`${k}-mesh`] = keyOf(x.file);
    else if (x.kind === 'frames') { t[`${k}-sheet`] = x.file; t[`${k}-fps`] = x.fps || 24; }
  });
  return t;
}
const keyOf = (file) => bare(file);
export function reviewId(st) { return st.id || (st.id = `${slug(st.title, 28) || 'review'}-${Math.random().toString(36).slice(2, 6)}`); }
function giveIds(st) {
  const used = new Set(st.options.map((o) => o.id).filter(Boolean));
  if (st.round === 1 && !st.again) { st.options.forEach((o) => { delete o.id; }); used.clear(); if (st.options[0]?.now) { st.options[0].id = 'today'; used.add('today'); } }
  const free = [...'abcdefghijklmnopqrstuvwxyz'].filter((c) => !used.has(c));
  for (const o of st.options) if (!o.id) o.id = free.shift() || `o${used.size + 1}`;
}
function setSpec(st) {
  const set = setOf(st.set), title = st.title || setTitle(st.set), question = st.question || setQuestion(st.set), back = st.behind && st.behind !== 'auto' ? st.behind : '';
  return {
    format: 'betterartifacts.review/1.3', review: reviewId(st), round: st.round || 1, title, question,
    search: set.ask === 'pages' ? `${title}: ${set.items.length} page${set.items.length === 1 ? '' : 's'}${st.set.docs.length > 1 ? ` in ${st.set.docs.length} versions` : ''}.` : `${title}: ${set.items.length} pictures, ${set.ask === 'changes' ? 'before and after, to accept or reject' : 'to keep or not'}.`,
    maker: { v: 1, ...(st.paper ? { paper: st.paper } : {}), ...(back ? { behind: back } : {}) }, ...(st.from ? { from: st.from } : {}), ...(st.reviewers?.length ? { reviewers: st.reviewers } : {}), ...(st.lang ? { lang: st.lang } : {}), ...checksSpec(st), ...printSpec(st), ...widthsSpec(st),
    ...(back ? { theme: { stage: { white: '#ffffff', grey: '#7d828c', dark: '#14171d', checker: '#eceef1' }[back] } } : {}), set, ...(set.ask === 'pages' ? { options: docOptions(st.set), ...(st.blind && st.set.docs.length > 1 ? { blind: true } : {}) } : {}),
    ...(st.changes?.length ? { changes: st.changes } : {}),
  };
}
/** The review.json of a review being made. */
export function specOf(st) {
  if (st.set) return setSpec(st);
  giveIds(st);
  const uses = new Set(), S = stageOf(st), slots = Math.max(1, ...st.options.map((o) => o.items.length));
  const options = st.options.map((o) => {
    const was = o.was && o.was.length ? valuesOf(o.was) : null, tokens = valuesOf(o.items, uses);
    const back = was ? Object.fromEntries(Object.entries(was).filter(([k, v]) => k in tokens && tokens[k] !== v)) : {};
    return { id: o.id, label: o.label || 'Option', summary: o.summary || '', tokens, ...(o.isNew ? { new: true } : {}), ...(Object.keys(back).length ? { was: back } : {}) };
  });
  const bg = BEHIND[behindOf(st)] || BEHIND.dark, tokens = {}, panels = [], data = {};
  const has = (kind, i) => uses.has(`${kind}|${i}`), names = st.slots || [];
  for (let i = 0; i < slots; i++) {
    const here = Object.keys(KINDS).filter((k) => has(k, i));
    for (const kind of here) {
      const t = tokenOf(kind, i), values = options.map((o) => o.tokens), mixed = here.length > 1 || options.some((o, j) => (st.options[j].items[i]?.kind || '') !== kind);
      const called = slug(names[i] || ''), part = called && !names.slice(0, i).some((x) => slug(x) === called) ? called : slots > 1 ? `${KINDS[kind].one}-${i + 1}` : KINDS[kind].one;
      const p = { part, ...(names[i] ? { title: names[i] } : {}) };
      if (mixed) { // each option shows the panel of the kind it has; the others keep an empty name there
        const on = `${t}-on`;
        tokens[on] = { type: 'image', default: '' };
        st.options.forEach((o, j) => { values[j][on] = o.items[i]?.kind === kind ? 'yes' : ''; });
        p.show = on;
      }
      if (kind === 'picture' || kind === 'clip') {
        const first = st.options.map((o) => o.items[i]).find((x) => x?.kind === kind);
        tokens[t] = { type: 'image', default: first.file };
        if (mixed) values.forEach((v) => { v[t] ??= first.file; });
        panels.push({ [kind === 'clip' ? 'video' : 'image']: `{${t}}`, ...(kind === 'clip' && st.options.some((o) => o.items[i]?.audio) ? { sound: true } : {}), ...p });
      } else if (kind === 'page') {
        const first = st.options.map((o) => o.items[i]).find((x) => x?.kind === kind), sheet = onPaper(st), two = st.at === 'both' && slots === 1 && !sheet;
        tokens[t] = `page =${first.file}`;
        if (mixed) values.forEach((v) => { v[t] ??= first.file; });
        if (two) pagePanels(t, 'both').panels.forEach((q, j) => panels.push({ ...q, part: j ? 'phone' : 'computer', ...(p.show ? { show: p.show } : {}) }));
        else panels.push({ page: `{${t}}`, width: sheet ? PAPER : st.at === 'phone' ? WIDTHS.phone : WIDTHS.computer, ...p, part: called ? part : slots > 1 ? part : 'web-page' });
      } else if (kind === 'words') {
        tokens[t] = { type: 'text', label: slots > 1 ? `Words ${i + 1}` : 'Words', group: 'Words', hint: 'Change them here to suggest your own', default: st.options.map((o) => o.items[i]).find((x) => x?.kind === kind)?.text || '' };
        panels.push({ html: `<div class="bm-words" data-text="{${t}}"></div>`, ...p });
      } else if (kind === 'sound') { tokens[t] = 'sound @Sound'; panels.push({ sound: t, ...p }); }
      else if (kind === 'model') { tokens[t] = 'model @Look'; panels.push({ model: t, ...p }); }
      else { tokens[t] = 'sprite @Animation'; panels.push({ sprite: t, ...p }); }
    }
  }
  for (const o of st.options) for (const x of [...o.items, ...(o.was || [])]) {
    if (x.kind === 'sound') (data.sounds ||= {})[keyOf(x.file)] = x.file;
    if (x.kind === 'model') (data.models ||= {})[keyOf(x.file)] = x.file;
    if (x.kind === 'frames') (data.frames ||= {})[x.file] = x.list;
  }
  const kinds = kindsIn(st), clips = st.options.flatMap((o) => o.items).filter((x) => x.kind === 'clip');
  const loop = clips.length ? r2(Math.max(...clips.map((x) => x.dur || 0))) || 0 : kinds.some((k) => ['sound', 'model', 'frames'].includes(k)) ? 'auto' : 0;
  const plain = slots === 1 && !(st.slots || [])[0];
  const css = [
    `.rk-panels{${plain ? 'padding:0;' : `padding:0;gap:${S.gap}px;`}background:${bg};--page-ink:${behindOf(st) === 'dark' ? '#e9ecf1' : '#14171c'}}`,
    `.rk-p{border-radius:0;background:none}.rk-p-sound .rk-p-fill{inset:14px 20px}.rk-p-image .rk-p-body,.rk-p-video .rk-p-body{padding:0}`,
    ...(S.small ? ['.rk-p-img{image-rendering:pixelated}'] : []),
    ...(kinds.includes('words') ? ['.bm-words{height:100%;display:grid;place-items:center;text-align:center;white-space:pre-wrap;font-size:44px;line-height:1.25;font-weight:600;padding:24px 40px;overflow:hidden}'] : []),
  ].join('');
  const n = st.options.length;
  return {
    format: 'betterartifacts.review/1.3', review: reviewId(st), round: st.round || 1, title: st.title || defaultTitle(st), question: st.question || defaultQuestion(st),
    search: `${st.title || defaultTitle(st)}: ${st.options.map((o) => o.label).join(', ')}. ${st.question || defaultQuestion(st)}`,
    maker: { v: 1, ...(st.paper ? { paper: st.paper } : {}), ...(st.at && st.at !== 'computer' && kinds.includes('page') ? { at: st.at } : {}), ...((st.slots || []).some(Boolean) ? { slots: st.slots.map((x) => x || '') } : {}), ...(st.behind && st.behind !== 'auto' ? { behind: st.behind } : {}), ...(st.view && st.view !== 'auto' ? { view: st.view } : {}), items: Object.fromEntries(st.options.map((o) => [o.id, o.items.map(({ kind, w, h, dur, clear, audio, fps, title, paper }) => ({ kind, ...(paper ? { paper } : {}), ...(w ? { w, h } : {}), ...(dur ? { dur } : {}), ...(clear ? { clear } : {}), ...(audio ? { audio } : {}), ...(fps ? { fps } : {}), ...(title ? { title } : {}) }))])) },
    ...(st.from ? { from: st.from } : {}), ...(st.reviewers?.length ? { reviewers: st.reviewers } : {}), ...(st.lang ? { lang: st.lang } : {}), ...checksSpec(st), ...printSpec(st), ...widthsSpec(st),
    view: n === 1 ? 'single' : st.view && st.view !== 'auto' ? st.view : n === 2 ? 'side' : kinds.includes('page') ? 'single' : 'grid', ...(loop ? { loop } : {}), ...(st.blind && n > 1 ? { blind: true } : {}),
    theme: { stage: { white: '#ffffff', grey: '#7d828c', dark: '#14171d', checker: '#eceef1' }[behindOf(st)] || '#14171d', ...(atWidths(st) ? { stage: '#dfe3ea' } : {}) }, // room beside a narrow page
    columns: S.cols, stage: { width: S.width, height: S.height }, css, tokens, panels, ...(Object.keys(data).length ? { data } : {}), options,
    ...(st.changes?.length ? { changes: st.changes } : {}),
  };
}
function reviewSpec(st) {
  let spec = { ...specOf(st), ...st.carried };
  if (st.last) {
    const { fbs, spec: prev, replies = {}, message = '', decision = '' } = st.last, reply = { round: prev.round || 1, message, decision, replies }, merged = st.last.fb;
    const list = lastRoundOf(merged, reply, prev.round || 1), lr = Object.entries(merged.lastRound || {});
    const keys = (f) => lr.filter(([, v]) => f(v || {})).map(([k]) => k), settled = keys((v) => v.ok === true), still = keys((v) => v.ok === false);
    const past = (prev.history || []).map((h, i, all) => (i === all.length - 1 && (settled.length || still.length) ? { ...h, retest: { settled, still, retested: keys((v) => v.retested && v.ok != null) } } : h));
    const entry = roundEntry(prev.round || 1, { spec: prev, fb: merged, reply, after: spec });
    spec = { ...spec, ...(list.items.length ? { lastRound: list } : {}), history: [...past, entry] };
    if (fbs?.length > 1 || !merged.sentAt) entry.date ||= merged.updatedAt || '';
  }
  return spec;
}
// The browser prepares only these files before building. The pick and Today often use the same token name.
function pictureFiles(st, files, spec) {
  const need = new Set(st.set ? picsOf(st.set).map((p) => p.file) : []);
  for (const o of st.options) for (const x of [...o.items, ...(o.was || [])]) {
    if (['picture', 'clip', 'page'].includes(x.kind)) need.add(x.file);
    if (x.kind === 'frames') x.list.forEach((f) => need.add(f));
  }
  // an earlier round's pick, to look at again in History
  for (const h of spec.history || []) for (const vals of [h.values, h.todayValues]) for (const v of Object.values(vals || {})) if (typeof v === 'string' && files[v] && /^image\//.test(files[v].type)) need.add(v);
  return [...need];
}
export function filesNeeded(st, files) {
  const spec = reviewSpec(st);
  return [...pictureFiles(st, files, spec), ...Object.values(spec.data?.sounds || {}), ...Object.values(spec.data?.models || {})].filter((n) => files[n]);
}
/** Everything the page is made of: its config with the sounds and models read in, and the pictures and clips beside it. */
export function pageParts(st, files) {
  const spec = reviewSpec(st), pictures = {};
  const url = (n) => { if (!files[n]) throw new Error(`the file ${n} is missing`); return files[n].url; };
  for (const n of pictureFiles(st, files, spec)) pictures[n] = url(n);
  if (spec.data?.sounds) spec.data.sounds = Object.fromEntries(Object.entries(spec.data.sounds).map(([k, f]) => [k, url(f)]));
  if (spec.data?.models) spec.data.models = Object.fromEntries(Object.entries(spec.data.models).map(([k, f]) => [k, files[f].text ?? url(f)]));
  const revisions = [...(st.revisions || [])];
  if (st.last) {
    const { spec: prev, pictures: old, fbs, message, decision, replies } = st.last;
    revisions.push(revision(prev, old, st.last.submissions || fbs, { round: prev.round || 1, message, decision, replies }));
  }
  return { spec, pictures, revisions };
}
/** What a preview that can't run the page shows instead: the options as plain pictures (`shown`: file to a small data: URL). */
export function stillOf(st, shown = {}) {
  const base = { title: st.title || defaultTitle(st), question: st.question || defaultQuestion(st) };
  if (st.set?.ask === 'pages') return { ...base, many: 'pages', items: st.set.docs.flatMap((d, k) => d.pages.map((p, i) => ({ name: `${st.set.docs.length > 1 ? `${st.blind ? letterName(k) : d.label}, ` : ''}page ${i + 1}`, picture: shown[p.file] }))).filter((x) => x.picture).slice(0, 120) };
  if (st.set) return { ...base, many: st.set.ask, items: picsOf(st.set).filter((p) => shown[p.file]).slice(0, 120).map((p) => ({ name: `${p.name || ''}${st.set.ask === 'changes' ? (st.set.old.includes(p) ? ' (before)' : ' (after)') : ''}`, picture: shown[p.file] })) };
  return { ...base, items: st.options.map((o, i) => {
    const x = o.items.find((y) => shown[y.file]) || {}, w = o.items.find((y) => y.kind === 'words'), k = kindsIn({ options: [o] }).filter((y) => y !== 'picture' && y !== 'words');
    return { name: st.blind && st.options.length > 1 ? letterName(i) : o.label || letterName(i), text: [st.blind ? '' : o.summary, k.length ? `(${k.map((y) => KINDS[y].one).join(', ')}: it plays on a computer)` : ''].filter(Boolean).join(' '), words: w?.text || '', picture: shown[x.file] || '' };
  }) };
}
export function pageHtml(st, files, { kit, generator, shown, words }) {
  const { spec, pictures, revisions } = pageParts(st, files);
  return specPage(spec, { kitTag: `<script>\n${kit}\n</script>`, pictures, revisions, still: shown ? stillOf(st, shown) : null, generator, words });
}
export const pageName = (st) => `${slug(st.title || defaultTitle(st)) || 'review'}${(st.round || 1) > 1 ? `-round-${st.round}` : ''}.html`;

/* ---------- back from a page ---------- */
/** What a review page holds, from its text: { spec, files }. Throws in plain words when it is not one. */
export function readPage(html) {
  const grab = (id, revive) => { const m = new RegExp(`<script type="application/json" id="${id}">([\\s\\S]*?)</script>`).exec(html); return m ? JSON.parse(m[1], revive) : null; };
  let spec, pics;
  try { spec = grab('rk-config'); pics = grab('rk-files') || {}; } catch { throw new Error('This review page is damaged and can\'t be read.'); }
  if (!spec) throw new Error(/ba-lock|Locked review page/.test(html) ? 'This page is locked. Open it with its passphrase, then use the page it was made from.' : 'This is not a review page.');
  const pool = grab('rk-assets') || [], revisions = [];
  const revive = (_, v) => {
    if (typeof v !== 'string' || !v.startsWith('\0rk:')) return v;
    const key = JSON.parse(v.slice(4)), value = typeof key === 'number' ? pool[key] :
      Array.isArray(key) ? spec.data?.[key[0]]?.[key[1]] : Object.hasOwn(pics, key) && pics[key];
    if (typeof value !== 'string') throw new Error('A file in the review history is missing.');
    return value;
  };
  for (const entry of spec.history || []) {
    const raw = grab('rk-round-' + Number(entry.round), revive);
    if (raw) revisions.push(raw);
  }
  const css = /<style>\s*([\s\S]*?)<\/style>\s*<\/head>/i.exec(html)?.[1]?.trim();
  return { spec: expandSweep(spec), files: pics, revisions, css };
}
// A reopened page may still have high, nonconsecutive file numbers after options were removed.
// Reopened sounds and models use their name without the file extension.
export function lastFileNumber(round, files) {
  let n = 0;
  for (const key of Object.keys(files)) {
    const m = /\/r(\d+)-(\d{1,9})(?:[._]|$)/.exec(key);
    if (m && +m[1] === +round) n = Math.max(n, +m[2]);
  }
  return n;
}

/** A review to go on with, from the page's config. Only pages made here: others draw things this maker can't. */
export function fromPage({ spec, files: pics, revisions = [] }) {
  if (!spec.maker?.v) throw new Error('An agent or another app made this page, so its next round comes from there. To make a new page from the same pictures, drop the pictures themselves.');
  const files = {}, typeOf = (u) => (/^data:([^;,]+)/.exec(u) || [])[1] || 'application/octet-stream';
  for (const [n, u] of Object.entries(pics)) files[n] = { type: typeOf(u), url: u };
  for (const [k, u] of Object.entries(spec.data?.sounds || {})) files[`sounds/${k}`] = { type: typeOf(u), url: u };
  for (const [k, u] of Object.entries(spec.data?.models || {})) files[`models/${k}`] = /^data:/.test(u) ? { type: 'model/gltf-binary', url: u } : { type: 'text/plain', url: '', text: u };
  const itemsOf = (id, v) => (spec.maker.items?.[id] || []).map((x, i) => {
    const t = tokenOf(x.kind, i);
    if (x.kind === 'words') return { ...x, text: v[t] || '' };
    if (x.kind === 'sound') return { ...x, file: `sounds/${v[`${t}-sound`]}` };
    if (x.kind === 'model') return { ...x, file: `models/${v[`${t}-mesh`]}` };
    if (x.kind === 'frames') return { ...x, file: v[`${t}-sheet`], fps: v[`${t}-fps`], list: spec.data?.frames?.[v[`${t}-sheet`]] || [] };
    return { ...x, file: v[t] };
  });
  const options = (spec.set ? [] : spec.options || []).map((o) => ({
    id: String(o.id), label: o.label || '', summary: o.summary || '', ...(o.id === 'today' ? { now: true } : {}),
    items: itemsOf(o.id, o.tokens || {}),
    ...(o.was ? { was: itemsOf(o.id, { ...o.tokens, ...o.was }) } : {}),
  }));
  const st = { lang: spec.lang || '', paper: spec.maker.paper || '', checks: Array.isArray(spec.checklist) ? spec.checklist : spec.checklist?.items || [], mustCheck: !!spec.checklist?.required, id: spec.review, round: spec.round || 1, title: spec.title || '', question: spec.question || '', from: spec.from || '', reviewers: spec.reviewers || [], blind: !!spec.blind, behind: spec.maker.behind || 'auto', at: spec.maker.at || 'computer', view: spec.maker.view || 'auto', slots: (spec.maker.slots || []).map(String), options, ...(spec.set ? { set: fromSet(spec.set, spec.options) } : {}) };
  st.revisions = revisions;
  if (spec.history) st.carried = { history: spec.history, lastRound: spec.lastRound, changes: spec.changes };
  return { st, files };
}
/** "1, 4 and 7-9" as [1, 4, 7, 8, 9], up to `max`. */
export function numbersIn(s, max) {
  const out = new Set();
  for (const [, a, b] of String(s).matchAll(/(\d+)(?:\s*(?:-|–|to)\s*(\d+))?/g)) for (let i = +a; i <= Math.min(+(b || a), max); i++) if (i > 0) out.add(i);
  return [...out].sort((x, y) => x - y);
}
/** An answer someone gave in a message, typed in by whoever sent the page, as the feedback file it would have been. */
export function typedAnswer(spec, { who = '', pick = null, text = '', keep = [] }, now = new Date().toISOString()) {
  if (spec.set?.ask === 'pages') spec = { ...spec, set: undefined };
  const said = text.trim(), one = (spec.options || []).length < 2, at = spec.set ? null : pick || (one ? spec.options?.[0]?.id : null), pics = spec.set ? spec.set.items : [];
  return {
    review: String(spec.review), round: spec.round || 1, title: spec.title || '', reviewer: who.trim() || 'Someone', sentAt: now, updatedAt: now, pick: one ? null : pick,
    options: Object.fromEntries((spec.options || []).map((o) => [o.id, { label: o.label || '', ...(said && o.id === at ? { note: said } : {}) }])), ...(said && !at ? { overall: said } : {}),
    ...(spec.set ? { set: { ask: spec.set.ask, total: pics.length, items: keep.filter((n) => pics[n - 1]).map((n) => ({ id: pics[n - 1].id, file: pics[n - 1].file, verdict: 'keep' })) } } : {}),
  };
}
/** Feedback files for one page, as one: { fb, fbs }. Says in plain words when they are for another page. */
export function gather(spec, docs) {
  const fbs = docs.map(feedbackDoc).filter((d) => d && d.options);
  if (!fbs.length) throw new Error('That is not a feedback file. It ends in .feedback.json and comes from Send feedback on the review page.');
  for (const d of fbs) {
    const problem = submissionProblem(spec, d);
    if (problem) throw new Error(problem);
  }
  const newest = latestSubmissions(fbs).map((x) => x.doc);
  return { submissions: fbs, fbs: newest, fb: newest.length > 1 ? mergeFeedback(newest) : newest[0] };
}
/** The next round: the options as they were (with the words someone changed), each one's notes, and what is left to answer. */
export function startRound(page, docs) {
  const { spec, files: pics, css } = page;
  const { fb, fbs, submissions } = gather(spec, docs), { st, files } = fromPage(page);
  delete st.carried;
  const { spec: next, reply } = nextRound({ ...spec, lastRound: undefined, history: undefined }, fb);
  if (st.set) { // the pictures that are settled stay behind
    st.set = fromSet(next.set, next.options || spec.options); delete st.set.same0;
    st.changes = next.changes || [];
  } else for (const o of next.options) {
    const mine = st.options.find((x) => x.id === String(o.id));
    if (mine) { mine.was = mine.items.map((x) => ({ ...x })); mine.items.forEach((x, i) => { if (x.kind === 'words') x.text = o.tokens?.[tokenOf('words', i)] ?? x.text; }); continue; }
    const from = st.options.find((x) => x.id === String(o.extends)); // someone's own version, as an option of its own
    if (from) st.options.push({ id: String(o.id), label: o.label, summary: o.summary || '', isNew: true, items: from.items.map((x, i) => (x.kind === 'words' ? { ...x, text: o.tokens?.[tokenOf('words', i)] ?? x.text } : { ...x })) });
  }
  st.checks = Array.isArray(next.checklist) ? next.checklist : next.checklist?.items || [];
  st.round = (spec.round || 1) + 1;
  st.last = { fb, fbs, submissions, spec: { ...spec, css }, pictures: pics, replies: Object.fromEntries(Object.keys(reply.replies).map((k) => [k, ''])), message: '', decision: '' };
  return { st, files };
}
/** Every note of last round, by option, to show and to answer: { b: [{ key, text, who, at, t, kind }], '': [overall…] }. */
export function notesOf(fb) {
  const out = {}, names = (s) => { const m = /^([^:\n]{1,40}): ([\s\S]*)$/.exec(s); return fb.status === 'merged' && m ? { who: m[1], text: m[2] } : { who: fb.reviewer || '', text: s }; };
  for (const [id, f] of Object.entries(fb.options || {})) {
    const list = (out[id] = []);
    for (const m of f.marks || []) if (!(m.screen && fb.set)) list.push({ key: `${id}#${m.n}`, kind: 'mark', n: m.n, meaning: m.meaning || '', text: m.label || '', who: m.by || fb.reviewer || '', ...(Array.isArray(m.at) ? { at: m.at } : {}), ...(m.t != null ? { t: m.t } : {}), ...(Array.isArray(m.span) ? { span: m.span } : {}), shape: m.kind });
    if (f.note) { const parts = fb.status === 'merged' ? String(f.note).split(/\n(?=[^:\n]{1,40}: )/) : [f.note]; list.push({ key: `${id}#note`, kind: 'note', parts: parts.map(names) }); }
  }
  const failed = failedChecks(fb);
  if (failed.length) out[''] = failed;
  if (fb.overall) out[''] = [...failed, { key: 'overall', kind: 'overall', parts: (fb.status === 'merged' ? String(fb.overall).split(/\n(?=[^:\n]{1,40}: )/) : [fb.overall]).map(names) }];
  return out;
}
/** Who picked what and the stars: [{ id, label, picks: [names], stars: average or 0 }], the most wanted first. */
export function votesOf(fb, options) {
  return options.map((o) => {
    const v = fb.votes?.[o.id], f = fb.options?.[o.id];
    return { id: o.id, label: o.label, picks: v ? v.picks : fb.pick === o.id ? [fb.reviewer || 'Someone'] : [], stars: v ? v.avg || 0 : +f?.rating || 0 };
  }).sort((a, b) => b.picks.length - a.picks.length || b.stars - a.stars);
}
export { oneLine };

// The page maker's own page: drop files, name them, ask the question, get one HTML file to send; and drop that page with
// the feedback it got to make the next round. Everything happens in the browser; nothing is uploaded.
import { STARTS } from './starts.js';
import { KINDS, behindOf, byName, defaultQuestion, defaultTitle, fromPage, gather, kindsIn, kindOf, letterName, niceNames, notesOf, numbered, pageHtml, pageName, readPage, reviewId, slug, specOf, startRound, votesOf } from './page.js';
import { dataUrl, draft, readItem, size } from './files.js';
import { colleague, specPage } from '../tools/rounds.mjs';

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const text = (id) => document.getElementById(id)?.textContent || '';
const KIT = text('bm-kit').trim(), GENERATOR = document.querySelector('meta[name=generator]')?.content || 'BetterArtifacts', SAMPLES = JSON.parse(text('bm-samples') || '{}'), ICONS = JSON.parse(text('bm-icons') || '{}');
const ico = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
/** Makes an element: h('button.big', { onclick, title }, child, 'text'). */
function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split('.'), el = document.createElement(name);
  if (cls.length) el.className = cls.join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'html') el.innerHTML = v; else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v; else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x != null && x !== false && x !== ''));
  return el;
}
const btn = (icon, label, onclick, cls = '', title = '') => { const b = h(['button', 'btn', ...cls.split(' ').filter(Boolean)].join('.'), { type: 'button', onclick, title: title || null, 'aria-label': !label && title ? title : null, html: icon ? ico(icon) : '' }); if (label) b.append(h('span', label)); return b; };
const tryLS = (f) => { try { return f(); } catch { return null; } };

/* ---------- what is being made ---------- */
let st = null, files = {}, start = null, page = null; // page: the review page opened, waiting for its feedback files
let seq = 0;
const fresh = () => ({ round: 1, title: '', question: '', from: tryLS(() => localStorage.getItem('bm:from')) || '', reviewers: [], view: 'auto', blind: false, behind: 'auto', options: [], slots: [] });
const errors = []; // files that could not be used, each with why

function fileName(kind, ext) { const n = ++seq; return kind === 'picture' ? `pictures/r${st.round}-${n}.${ext}` : kind === 'clip' ? `clips/r${st.round}-${n}.${ext}` : `${kind}s/r${st.round}-${n}.${ext}`; }
function keep(item, name) {
  const ext = item.ext || (/\.([a-z0-9]+)$/i.exec(name) || [])[1]?.toLowerCase() || 'png';
  const file = fileName(item.kind, ext);
  files[file] = { type: item.blob.type, blob: item.blob, ...(item.text ? { text: item.text } : {}), ...(item.url ? { url: item.url } : {}), ...(item.full ? { full: item.full } : {}), size: item.blob.size };
  const { kind, w, h: hh, dur, clear, audio, thumb, note, triangles } = item;
  return { kind, file, ...(w ? { w, h: hh } : {}), ...(dur ? { dur } : {}), ...(clear ? { clear } : {}), ...(audio ? { audio } : {}), thumb, ...(note ? { note } : {}), ...(triangles ? { triangles } : {}), from: name };
}
/** Reads dropped files into items: numbered pictures become one animation, a review page or feedback goes its own way. */
async function take(list) {
  let all = [...list].filter((f) => f.size || f.name).sort(byName);
  if (!all.length) return [];
  const pages = all.filter((f) => /\.html?$/i.test(f.name)), said = all.filter((f) => /\.json$/i.test(f.name));
  if (pages.length || said.length) { await answers(pages, said); all = all.filter((f) => !pages.includes(f) && !said.includes(f)); if (!all.length) return []; }
  errors.length = 0;
  const out = [], sets = numbered(all), inSet = new Set();
  const asSets = start?.id === 'one' ? [] : sets.filter((s) => start?.id === 'clip' || !/^(img|dsc|dscn|dscf|pxl|image|photo|picture|screenshot|scan)$/i.test(s.name)); // a camera numbers its photos too
  asSets.forEach((s) => s.list.forEach((f) => inSet.add(f)));
  const used = new Set(), todo = all.filter((f) => !inSet.has(f)), models = todo.filter((f) => kindOf(f.name) === 'model');
  const total = todo.length + asSets.length; let done = 0;
  const step = () => { done++; if (total > 1) busy(`Reading ${done} of ${total}`); };
  busy(total > 1 ? `Reading ${total} files` : 'Reading your file');
  for (const f of [...models, ...todo.filter((x) => !models.includes(x))]) {
    if (used.has(f)) { step(); continue; }
    if (/\.bin$/i.test(f.name) && models.length) { step(); continue; }
    try { const item = await readItem(f, todo); item.used?.forEach((x) => used.add(x)); out.push({ item: keep(item, f.name), name: f.name }); } catch (e) { errors.push({ name: f.name, why: e.message }); }
    step();
  }
  for (const s of asSets) {
    try {
      const items = []; for (const f of s.list) items.push(await readItem(f));
      const n = ++seq, ext = items[0].ext || (/\.(\w+)$/.exec(s.list[0].name))[1].toLowerCase(), names = items.map((it, i) => { const k = `frames/r${st.round}-${n}_${String(i).padStart(3, '0')}.${ext}`; files[k] = { type: it.blob.type, blob: it.blob, size: it.blob.size }; return k; });
      out.push({ item: { kind: 'frames', file: `frames/r${st.round}-${n}_###.${ext}`, list: names, fps: 24, w: items[0].w, h: items[0].h, clear: items[0].clear, thumb: items[0].thumb }, name: `${s.name}.${ext}` });
    } catch (e) { errors.push({ name: s.name, why: e.message }); }
    step();
  }
  busy('');
  return out.sort((a, b) => byName(a, b));
}
async function addFiles(list, { option = null, slot = null } = {}) {
  const had = !!st;
  if (!st) begin(start);
  const got = await take(list);
  if (!st) return; // the files were a review page: that opened instead
  if (got.length) {
    if (option) {
      if (slot == null) option.items.push(...got.map((x) => x.item)); else { option.items[slot] = got[0].item; if (st.round > 1) option.touched = true; got.slice(1).forEach((x) => option.items.push(x.item)); }
    } else {
      const names = niceNames(got.map((x) => x.name));
      got.forEach((x, i) => { st.options.push({ label: names[i], summary: '', items: [x.item], ...(st.round > 1 ? { isNew: true } : {}) }); });
      nameBlanks();
      if (start?.now && st.options.length > 1 && st.round === 1 && !st.options.some((o) => o.now)) st.options[0].now = true;
    }
  } else if (!had && !st.options.length && !start) { st = null; }
  changed(true);
}
function nameBlanks() { st.options.forEach((o, i) => { if (!o.label) o.label = start?.now && i < 2 && st.options.length === 2 ? ['Before', 'After'][i] : letterName(i); }); }
function begin(s = null) {
  start = s; st = fresh(); files = {}; seq = 0; page = null;
  if (s) Object.assign(st, { question: s.question || '', view: s.view || 'auto', blind: !!s.blind });
  if (s?.words) st.options = [0, 1].map((i) => ({ label: letterName(i), summary: '', items: [{ kind: 'words', text: '' }] }));
}
async function sample(s) {
  begin(s);
  st.title = s.sample.title; if (s.sample.behind) st.behind = s.sample.behind;
  if (s.sample.words) st.options = s.sample.words.map(([w, label, summary]) => ({ label, summary, items: [{ kind: 'words', text: w }] }));
  else {
    busy('Reading the samples');
    st.options = [];
    for (const [f, label, summary] of s.sample.files) {
      const m = /^data:([^;,]+);base64,(.*)$/s.exec(SAMPLES[f]), b = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
      try { st.options.push({ label, summary, items: [keep(await readItem(new File([b], f.replace(/^.*\//, ''), { type: m[1] })), f)] }); } catch (e) { errors.push({ name: label, why: e.message }); }
    }
    busy('');
  }
  if (s.now) st.options[0].now = true;
  st.sample = true;
  changed(true); scrollTo(0, 0);
}

/* ---------- a page and its feedback, coming back ---------- */
async function answers(pages, said) {
  if (pages.length && st?.options.length && !st.made && !st.sample && !confirm('Open this review page? What you put together here will be gone.')) return;
  try {
    if (pages.length) {
      const f = pages[0];
      busy('Reading the review page');
      const p = readPage(await f.text());
      fromPage(p); // says why, when the next round can't be made here
      page = { ...p, name: f.name, docs: [] };
    }
    const docs = [];
    for (const f of said) { let d; try { d = JSON.parse(await f.text()); } catch { throw new Error(`${f.name} is not a feedback file.`); } docs.push(...(Array.isArray(d.pages) ? d.pages : [d])); }
    if (docs.length) {
      if (!page && st?.last && docs.some((d) => String(d.review) === String(st.last.spec.review))) page = { ...st.last.source, docs: st.last.fbs };
      if (!page) throw new Error('That is feedback. Drop the review page you sent as well (the .html file), so the two go together.');
      gather(page.spec, docs);
      const who = new Map([...page.docs, ...docs].map((d) => [String(d.reviewer || JSON.stringify(d)).toLowerCase(), d]));
      page.docs = [...who.values()];
    }
    if (page.docs.length) openRound(); else { st = null; render(); }
  } catch (e) { toast(e.message, true); }
  busy('');
}
async function blobOf(u) { return (await fetch(u)).blob(); }
async function hydrate(fs) { // data: URLs from a page, as blobs with a thumbnail
  for (const [n, f] of Object.entries(fs)) if (f.url && !f.blob) { try { f.blob = await blobOf(f.url); } catch { const m = /^data:([^;,]+)[^,]*;base64,(.*)$/s.exec(f.url); f.blob = m ? new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] }) : new Blob([]); } f.size = f.blob.size; } else if (f.text) { f.blob ||= new Blob([f.text]); f.size = f.blob.size; }
}
async function thumbs() {
  for (const o of st.options) for (const x of o.items) if (!x.thumb && x.kind !== 'words' && x.kind !== 'model') {
    const f = files[x.kind === 'frames' ? x.list[0] : x.file];
    if (!f) continue;
    if (x.kind === 'picture' || x.kind === 'frames') x.thumb = URL.createObjectURL(f.blob);
    else try { x.thumb = (await readItem(new File([f.blob], x.kind === 'clip' ? 'a.mp4' : 'a.mp3', { type: f.type }))).thumb; } catch {}
  }
}
async function openRound() {
  const r = startRound(page, page.docs);
  st = r.st; files = r.files; start = null; seq = 0;
  st.last.source = { spec: page.spec, files: page.files, name: page.name };
  await hydrate(files); await thumbs();
  page = null;
  changed(true);
  scrollTo(0, 0);
}
async function editPage() { // the page itself, to change it before (or instead of) asking again
  const r = fromPage(page);
  st = r.st; files = r.files; start = null; seq = 0; st.id = page.spec.review; st.again = true;
  await hydrate(files); await thumbs();
  page = null;
  changed(true);
}

/* ---------- output ---------- */
function filesNeeded() {
  const spec = specOf(st), need = new Set();
  for (const o of st.options) for (const x of [...o.items, ...(o.was || [])]) { if (x.file && x.kind !== 'frames') need.add(x.file); if (x.list) x.list.forEach((f) => need.add(f)); }
  for (const e of st.last?.spec.history || []) for (const v of Object.values({ ...e.values, ...e.todayValues })) if (typeof v === 'string' && files[v]) need.add(v);
  return { spec, need: [...need].filter((n) => files[n]) };
}
const weight = () => filesNeeded().need.reduce((a, n) => a + (files[n].size || 0) * 1.34, KIT.length);
async function filesFor(preview) {
  const out = {};
  for (const n of filesNeeded().need) {
    const f = files[n], inPage = /^(sounds|models)\//.test(n);
    out[n] = { type: f.type, ...(f.text ? { text: f.text } : {}), url: preview && !inPage && location.protocol !== 'file:' ? (f.view ||= URL.createObjectURL(f.blob)) : f.url || (f.url = await dataUrl(f.blob)) };
  }
  return out;
}
const build = async (preview = false) => pageHtml(preview ? { ...st, id: 'preview' } : st, await filesFor(preview), { kit: KIT, generator: GENERATOR });
function ready() {
  if (!st.options.length) return 'Add something to review first.';
  const empty = st.options.find((o) => !o.items.length || o.items.some((x) => x.kind === 'words' && !x.text.trim()));
  return empty ? `"${empty.label}" has nothing in it yet.` : '';
}
function saveAs(blob, name) { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
async function getPage() {
  const no = ready();
  if (no) return toast(no, true);
  if (weight() > 400e6) return toast('This is too much for one page (over 400 MB). Make the clips shorter or smaller.', true);
  reviewId(st);
  busy('Making the page');
  try {
    const html = await build(), blob = new Blob([html], { type: 'text/html' }), name = pageName(st);
    saveAs(blob, name);
    st.made = { name, size: blob.size, at: Date.now() };
    store();
    done(blob, name);
  } catch (e) { toast(`The page could not be made: ${e.message}`, true); }
  busy('');
}
const message = () => {
  const q = st.question || defaultQuestion(st), n = st.options.length;
  return `${st.round > 1 ? `Round ${st.round} is ready: your notes are in.` : `Could you look at ${n > 1 ? `these ${n} versions` : 'this'}?`} ${q}\n\nOpen the attached file in a browser on a computer. Draw or write on it, ${n > 1 ? 'pick one, ' : ''}and press Send feedback. That saves a small file: please send it back to me.${st.blind ? ' The names stay hidden until you pick.' : ''}`;
};

/* ---------- the preview: the real page, in a frame ---------- */
let pvTimer = 0, pvUrl = '', pvRun = 0;
const wide = () => matchMedia('(min-width:1000px)').matches;
function preview(now = false) { clearTimeout(pvTimer); pvTimer = setTimeout(showPreview, now ? 0 : 700); }
async function showPreview() {
  const box = $('.pv-frame');
  if (!box || !st || (!wide() && !document.body.classList.contains('pv-open'))) return;
  const no = ready(), run = ++pvRun;
  $('.pv').classList.toggle('none', !!no);
  if (no) { $('iframe', box)?.remove(); return; }
  try {
    const html = (await build(true)).replace('</head>', '<style>.rk-coach{display:none!important}</style></head>'); // the first-visit card would cover the preview at every change
    if (run !== pvRun) return;
    tryLS(() => { for (const k of Object.keys(localStorage)) if (/^rk:.*preview/.test(k) || /^rk[:-]preview/.test(k)) localStorage.removeItem(k); });
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' })), f = h('iframe', { title: 'The review page as people will see it', src: url });
    f.addEventListener('load', () => { $$('iframe', box).forEach((x) => x !== f && x.remove()); f.classList.add('on'); if (pvUrl) URL.revokeObjectURL(pvUrl); pvUrl = url; }, { once: true });
    box.append(f); fitPreview();
  } catch (e) { console.warn(e); }
}
function fitPreview() {
  const box = $('.pv-frame'); if (!box) return;
  const small = document.body.classList.contains('pv-open') && !wide(), W = small ? box.clientWidth : 1280, k = box.clientWidth / W;
  box.style.setProperty('--w', `${W}px`); box.style.setProperty('--h', `${small ? box.clientHeight : box.clientHeight / k}px`); box.style.setProperty('--k', k);
}
addEventListener('resize', fitPreview);
async function openBig() { const no = ready(); if (no) return toast(no, true); const w = open('', '_blank'); const url = URL.createObjectURL(new Blob([await build(true)], { type: 'text/html' })); if (w) w.location = url; else location.href = url; }

/* ---------- drawing the page ---------- */
let storeTimer = 0;
function store() { clearTimeout(storeTimer); storeTimer = setTimeout(() => { if (st?.options.length) draft.save({ st, files: Object.fromEntries(Object.entries(files).map(([k, { view, ...f }]) => [k, f])), start: start?.id || '', at: Date.now() }); }, 1200); }
function changed(structure = false) { if (st?.made && !structure) st.made = null; if (structure) render(); preview(structure); foot(); store(); }
function render() {
  const main = $('main');
  document.body.dataset.at = st ? (st.last ? 'round' : 'make') : page ? 'waiting' : 'start';
  main.replaceChildren(...(st ? workView() : page ? waitingView() : startView()));
  $('.top .again').hidden = !st && !page;
  foot(); fitPreview();
}
function dropZone(cls, title, line, { accept = '', option = null, slot = null, multiple = true, icon = 'drop' } = {}) {
  const input = h('input', { type: 'file', multiple, accept: accept || null, tabindex: '-1', 'aria-hidden': 'true', onchange: () => { const f = [...input.files]; input.value = ''; addFiles(f, { option, slot }); } });
  const z = h(`div.drop.${cls}`, { ondragover: (e) => { e.preventDefault(); z.classList.add('over'); }, ondragleave: () => z.classList.remove('over'), ondrop: (e) => { e.preventDefault(); e.stopPropagation(); lift(); z.classList.remove('over'); addFiles([...e.dataTransfer.files], { option, slot }); } },
    h('button.dropb', { type: 'button', onclick: () => input.click() }, h('span.dropi', { html: ico(icon) }), h('b', title), line ? h('span', line) : null), input);
  return z;
}
function startView() {
  const saved = h('div.saved', { hidden: true });
  draft.load().then((d) => {
    if (!d?.st?.options?.length || st || page) return;
    saved.hidden = false;
    saved.append(h('span', { html: ico('back') }), h('p', h('b', d.st.title || defaultTitle(d.st)), ` is still here from ${when(d.at)}.`), btn('', 'Go on with it', async () => { st = d.st; files = d.files; start = STARTS.find((s) => s.id === d.start) || null; seq = Object.keys(files).length + 100; for (const o of st.options) for (const x of o.items) if (/^blob:/.test(x.thumb || '')) x.thumb = ''; await thumbs(); changed(true); }, 'main'), btn('', 'Forget it', () => { draft.drop(); saved.hidden = true; }));
  });
  return [h('section.hero',
    h('h1', 'Show the options. Get a clear answer.'),
    h('p.lead', 'Drop your pictures, clips, sounds or 3D models. You get one file to send. People open it in their browser, draw on it, pick one and send you their notes.'),
    saved,
    dropZone('big', 'Drop your files here', 'or press to choose them. You can also paste a picture.'),
    h('p.safe', { html: `${ico('lock')}<span>Your files stay on this computer. Nothing is uploaded, there is no account, and it works offline.</span>` })),
  h('section',
    h('h2', 'What do you want an answer on?'),
    h('div.starts', STARTS.map((s) => h('div.start', h('button.go', { type: 'button', onclick: () => { begin(s); history.replaceState(null, '', `#${s.id}`); changed(true); scrollTo(0, 0); } }, h('span.si', { html: ico(s.icon) }), h('b', s.title), h('span', s.line)), h('button.try', { type: 'button', onclick: () => sample(s), 'aria-label': `Try "${s.title}" with a sample` }, 'Try a sample'))))),
  h('section.back',
    h('div', h('h2', 'Got feedback back?'), h('p', 'Drop the review page you sent and the feedback files you got. You see who picked what and every note in one place, and you can make the next round from there.')),
    dropZone('small', 'Drop the page and the feedback', '.html and .json files', { accept: '.html,.htm,.json', icon: 'inbox' })),
  h('section.also', h('p', 'Working with a coding agent or a game engine? ', h('a', { href: 'https://github.com/Youtouch/BetterArtifacts#readme' }, 'BetterArtifacts on GitHub'), ' makes the same pages live, with values to tweak. ', h('a', { href: 'https://youtouch.github.io/BetterArtifacts/' }, 'See what they look like'), '.'),
    btn('save', 'Keep this maker on your computer', () => saveAs(new Blob([SOURCE], { type: 'text/html' }), 'review-maker.html'), 'quiet', 'One file. Open it any time, with no internet.'))];
}
const SOURCE = '<!DOCTYPE html>\n' + document.documentElement.outerHTML; // as it was opened, before anything was drawn
function when(t) { const m = Math.round((Date.now() - t) / 60000); return m < 60 ? 'just now' : m < 60 * 20 ? 'earlier today' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }); }
function waitingView() {
  return [h('section.hero', h('h1', page.spec.title || 'Your review page'), h('p.lead', `This is round ${page.spec.round || 1}, with ${page.spec.options.length} options. Now drop the feedback you got back.`),
    dropZone('big', 'Drop the feedback files here', 'They end in .feedback.json. Several people? Drop them all.', { accept: '.json', icon: 'inbox' }),
    h('div.row', btn('edit', 'Change the page instead', editPage), btn('', 'Start over', reset, 'quiet')))];
}
function field(label, input, hint) { const id = input.id || (input.id = `f${Math.random().toString(36).slice(2, 7)}`); return h('div.field', h('label', { for: id }, label), input, hint ? h('small', hint) : null); }
const grow = (t) => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
function workView() {
  const q = h('textarea.q', { rows: 1, maxlength: '240', placeholder: defaultQuestion(st), oninput: () => { st.question = q.value.replace(/\n/g, ' '); grow(q); changed(); } });
  q.value = st.question; requestAnimationFrame(() => grow(q));
  const left = h('div.form',
    st.last ? answersView() : null,
    h('div.step', field(st.last ? `The question for round ${st.round}` : 'Your question', q)),
    h('div.step', h('h2', st.options.length ? (st.last ? `Round ${st.round}` : `The options (${st.options.length})`) : 'The options'),
      errors.length ? h('div.bad', { role: 'alert' }, h('span', { html: ico('warn') }), h('ul', errors.map((e) => h('li', h('b', e.name), ' ', e.why))), h('button.x', { type: 'button', 'aria-label': 'Hide', html: ico('x'), onclick: () => { errors.length = 0; render(); } })) : null,
      h('ol.opts', st.options.map(optionCard)),
      h('div.add', dropZone(st.options.length ? 'more' : 'mid', st.options.length ? (start?.words ? 'Add a file' : 'Add more') : start?.drop || 'Drop your files here', st.options.length ? '' : 'or press to choose them. You can also paste a picture.', { accept: st.options.length ? '' : start?.accept, icon: st.options.length ? 'plus' : 'drop' }),
        btn('text', 'Type some words', () => { st.options.push({ label: letterName(st.options.length), summary: '', items: [{ kind: 'words', text: '' }], ...(st.round > 1 ? { isNew: true } : {}) }); changed(true); $$('.opt textarea.words').pop()?.focus(); }, 'quiet')),
      !st.options.length && start?.sample ? h('p.hint', 'Nothing at hand? ', h('button.link', { type: 'button', onclick: () => sample(start) }, 'Try it with a sample')) : null),
    st.options.length ? settings() : null);
  return [h('div.work', left, h('aside.pv', { 'aria-label': 'Preview' },
    h('div.pv-top', h('b', 'What they will see'), h('span', 'Go on, try it.'), btn('out', 'Open full size', openBig, 'quiet'), btn('x', '', () => { document.body.classList.remove('pv-open'); }, 'quiet pv-close', 'Close the preview')),
    h('div.pv-frame', h('p.pv-none', 'Your page shows here as soon as there is something in it.')))),
  h('footer.foot', h('div.foot-in', h('p.size', { role: 'status' }), btn('eye', 'Preview', () => { document.body.classList.add('pv-open'); fitPreview(); preview(true); }, 'pv-btn'), btn('save', st.last ? `Get round ${st.round}` : 'Get the review page', getPage, 'main big')))];
}
function foot() {
  const el = $('.size'); if (!el || !st) return;
  const no = ready(), w = no ? 0 : weight();
  el.replaceChildren(...(no ? [] : [h('span.w', 'One file, about '), size(w), h('span.w', '.'), ...(w > 20e6 ? [h('span', ' Too big for most email: share it from a drive or a chat.')] : [])]));
  $('.foot').classList.toggle('off', !st.options.length);
}
function thumb(x, notes = []) {
  const k = x?.kind;
  const el = h(`div.th.${k || 'none'}`, k === 'words' ? h('p', x.text || '…') : x?.thumb ? h('img', { src: x.thumb, alt: '', draggable: 'false' }) : h('span', { html: ico(k === 'model' ? 'cube' : 'drop') }));
  if (k === 'clip' || k === 'sound') el.append(h('i.tag', `${x.dur ? x.dur.toFixed(1) : '?'} s`)); else if (k === 'frames') el.append(h('i.tag', `${x.list.length} pictures`)); else if (k === 'model') el.append(h('i.tag', '3D'));
  if (notes.length && x?.w) { // where last round's notes are, on the picture itself
    const pins = h('div.pins'); pins.style.aspectRatio = `${x.w}/${x.h}`; pins.classList.toggle('tall', x.h > x.w * 0.6);
    for (const n of notes) if (n.at) { const p = h('i', String(n.n)); p.style.left = `${n.at[0] * 100}%`; p.style.top = `${n.at[1] * 100}%`; p.dataset.m = n.meaning; pins.append(p); }
    el.append(pins);
  }
  return el;
}
function optionCard(o, i) {
  const notes = st.last ? st.last.notes?.[o.id] || (st.last.notes = notesOf(st.last.fb))[o.id] || [] : [], many = st.options.length;
  const swap = h('input', { type: 'file', hidden: true, onchange: () => { const f = [...swap.files]; swap.value = ''; addFiles(f, { option: o, slot: swap.slotNo || 0 }); } });
  const replace = (n) => { swap.slotNo = n; swap.click(); };
  const name = h('input.name', { type: 'text', value: o.label, maxlength: '40', 'aria-label': `Name of option ${i + 1}`, oninput: () => { o.label = name.value; changed(); } });
  const sum = h('input.sum', { type: 'text', value: o.summary, maxlength: '200', placeholder: st.last ? 'What is different now? (optional)' : 'The idea in a few words (optional)', 'aria-label': `About ${o.label}`, oninput: () => { o.summary = sum.value; changed(); } });
  const move = (d) => { const j = i + d; [st.options[i], st.options[j]] = [st.options[j], st.options[i]]; changed(true); $$('.opt')[j]?.querySelector(d < 0 ? '.up' : '.down')?.focus(); };
  const menu = h('details.menu', h('summary', { 'aria-label': `More for ${o.label}`, title: 'More', html: ico('dots') }), h('div',
    btn('up', 'Move up', () => move(-1), 'up'), btn('down', 'Move down', () => move(1), 'down'),
    o.items[0]?.kind !== 'words' ? btn('swap', 'Replace the file', () => replace(0)) : null,
    btn('plus', 'Add a second file to it', () => replace(o.items.length)),
    st.round === 1 && !st.again && many > 1 ? btn(o.now ? 'check' : 'flag', o.now ? 'Not what we have now' : 'This is what we have now', () => { const on = !o.now; st.options.forEach((x) => delete x.now); if (on) { o.now = true; st.options = [o, ...st.options.filter((x) => x !== o)]; } changed(true); }) : null,
    btn('bin', st.last ? `Leave it out of round ${st.round}` : 'Remove it', () => { st.options.splice(i, 1); changed(true); }, 'danger')));
  $('.up', menu).disabled = i === 0; $('.down', menu).disabled = i === many - 1;
  const card = h('li.opt', { ondragover: (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); card.classList.add('over'); } }, ondragleave: () => card.classList.remove('over'),
    ondrop: (e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); lift(); card.classList.remove('over'); addFiles([...e.dataTransfer.files], { option: o, slot: 0 }); } },
  h('div.ths', o.items.map((x, n) => { const b = h('button.thb', { type: 'button', title: x.kind === 'words' ? null : 'Replace the file', disabled: x.kind === 'words', onclick: () => replace(n) }, thumb(x, n ? [] : notes)); return h('div.thw', b, n ? h('button.x', { type: 'button', title: 'Take this file out', 'aria-label': 'Take this file out', html: ico('x'), onclick: () => { o.items.splice(n, 1); changed(true); } }) : null); })),
  h('div.ob', h('div.on', name, o.now ? h('span.chip', 'What we have now') : null, o.isNew ? h('span.chip.new', 'New') : o.touched ? h('span.chip.new', 'New file') : null, menu), sum,
    o.items.map((x) => (x.kind === 'words' ? (() => { const t = h('textarea.words', { rows: 2, maxlength: '600', placeholder: 'Type the words here', 'aria-label': `Words of ${o.label}`, oninput: () => { x.text = t.value; $('.th.words p', card).textContent = t.value || '…'; changed(); } }); t.value = x.text; return t; })() : null)),
    o.items.filter((x) => x.note).map((x) => h('p.note', x.note, files[x.file]?.full ? h('button.link', { type: 'button', onclick: () => { const f = files[x.file]; Object.assign(f, { blob: f.full.blob, type: f.full.blob.type, size: f.full.blob.size, url: '', view: '' }); Object.assign(x, { w: f.full.w, h: f.full.h, note: '' }); delete f.full; changed(true); } }, 'Use the original') : null)),
    o.items[0]?.kind === 'frames' && st.round === 1 ? h('p.note', `${o.items[0].list.length} numbered pictures, played as one animation. `, h('button.link', { type: 'button', onclick: () => { st.options.splice(i, 1, ...o.items[0].list.map((f, n) => ({ label: `${o.label} ${n + 1}`.slice(0, 40), summary: '', items: [{ kind: 'picture', file: f, w: o.items[0].w, h: o.items[0].h, clear: o.items[0].clear, thumb: URL.createObjectURL(files[f].blob) }] }))); changed(true); } }, 'Show them separately')) : null,
    o.items.some((x) => x.kind === 'frames') ? h('label.fps', 'Pictures a second ', (() => { const n = h('input', { type: 'number', min: '1', max: '60', value: String(o.items.find((x) => x.kind === 'frames').fps), oninput: () => { o.items.filter((x) => x.kind === 'frames').forEach((x) => { x.fps = Math.min(60, Math.max(1, +n.value || 24)); }); changed(); } }); return n; })()) : null,
    st.last && !o.isNew && o.items[0]?.kind !== 'words' ? h('div.newv', btn(o.touched ? 'check' : 'swap', o.touched ? 'New version in. Change it' : 'Put in the new version', () => replace(0))) : null,
    notes.length ? h('ul.notes', notes.map((n) => noteRow(n))) : null), swap);
  return card;
}
const ANSWERS = [['done', 'Done', 'done: '], ['wontdo', 'Not doing it', 'won\'t do: '], ['question', 'Ask back', '']];
const MEANING = { dislike: 'Problem', change: 'Change', like: 'Keep', idea: 'Idea' };
function noteRow(n) {
  const L = st.last, a = (L.how ||= {})[n.key] || { how: '', text: '' };
  const put = () => { L.how[n.key] = a; const t = a.text.trim(); L.replies[n.key] = !a.how ? t : a.how === 'done' ? `done: ${t || 'done'}` : a.how === 'wontdo' ? `won't do: ${t || 'not this time'}` : t && !/\?\s*$/.test(t) ? `${t}?` : t; changed(); };
  const input = h('input', { type: 'text', value: a.text, maxlength: '300', placeholder: a.how === 'question' ? 'Your question' : a.how === 'wontdo' ? 'Why not? (optional)' : 'A word on it (optional)', 'aria-label': 'Your answer', oninput: () => { a.text = input.value; put(); } });
  input.hidden = !a.how;
  const seg = h('div.seg', { role: 'group', 'aria-label': 'Answer this note' }, ANSWERS.map(([k, label]) => { const b = h('button', { type: 'button', 'aria-pressed': String(a.how === k), onclick: () => { a.how = a.how === k ? '' : k; $$('button', seg).forEach((x, i) => x.setAttribute('aria-pressed', String(a.how === ANSWERS[i][0]))); input.hidden = !a.how; input.placeholder = a.how === 'question' ? 'Your question' : a.how === 'wontdo' ? 'Why not? (optional)' : 'A word on it (optional)'; put(); if (a.how && a.how !== 'done') input.focus(); } }, label); return b; }));
  const words = n.parts ? n.parts.map((p) => h('p', p.who ? h('b', `${p.who}: `) : null, p.text)) : [h('p', h('i.no', { 'data-m': n.meaning }, String(n.n)), n.who ? h('b', `${n.who}: `) : null, n.text || `${MEANING[n.meaning] || 'A mark'} (no words)`, n.t != null ? h('small', ` at ${(+n.t).toFixed(1)} s`) : null)];
  return h('li', words, h('div.ans', seg, input));
}
function answersView() {
  const L = st.last, fb = L.fb, votes = votesOf(fb, L.spec.options), top = votes[0], n = L.fbs.length, all = (L.notes ||= notesOf(fb)), over = all[''] || [];
  const lead = fb.pick && n === 1 ? `${fb.reviewer || 'They'} picked ${votes.find((v) => v.id === fb.pick)?.label || 'a version of their own'}.` : top?.picks.length ? (votes[1]?.picks.length === top.picks.length ? `A tie between ${votes.filter((v) => v.picks.length === top.picks.length).map((v) => v.label).join(' and ')}.` : `${top.label} has the most votes: ${top.picks.length} of ${n}.`) : 'Nobody picked one yet.';
  const max = Math.max(1, ...votes.map((v) => v.picks.length));
  const m = h('textarea', { rows: 2, maxlength: '600', placeholder: 'Going with the owl. The eyes are rounder now.', oninput: () => { L.message = m.value; changed(); } }); m.value = L.message;
  return h('div.step.said',
    h('p.eyebrow', `Round ${L.spec.round || 1}, ${n === 1 ? (fb.reviewer || 'one person') : `${n} people`}`), h('h1', lead),
    h('ul.votes', votes.map((v) => h('li', h('span', v.label), h('div.bar', (() => { const b = h('i'); b.style.width = `${(v.picks.length / max) * 100}%`; return b; })()), h('small', [v.picks.join(', '), v.stars ? `${'★'.repeat(Math.round(v.stars))}` : ''].filter(Boolean).join(' · ') || 'no votes')))),
    over.length ? h('ul.notes', over.map(noteRow)) : null,
    h('div.row', btn('eye', 'See it all on the page', seeAnswers), dropZone('tiny', 'Add more feedback', '', { accept: '.json', icon: 'plus' })),
    h('h2', 'Make the next round'), h('p.hint', 'Put in the new versions, say what you did about each note, and send it again. Notes you answer come back as a checklist.'),
    field('A word to go with it (optional)', m));
}
async function seeAnswers() { // last round's page, with everyone's feedback already in it
  const w = open('', '_blank'), { source, fbs } = st.last;
  const html = specPage({ ...source.spec, others: fbs.map(colleague).map((x, i) => ({ ...x, reviewer: x.reviewer || `Reviewer ${i + 1}` })) }, { kitTag: `<script>\n${KIT}\n</script>`, pictures: source.files, generator: GENERATOR });
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  if (w) w.location = url; else location.href = url;
}
function choice(label, key, list) {
  const g = h('div.seg', { role: 'group', 'aria-label': label }, list.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(st[key] === k), onclick: (e) => { st[key] = k; $$('button', g).forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); changed(); } }, t)));
  return h('div.field', h('span.lab', label), g);
}
function settings() {
  const title = h('input', { type: 'text', value: st.title, maxlength: '80', placeholder: defaultTitle(st), oninput: () => { st.title = title.value; if (st.round === 1 && !st.again) delete st.id; changed(); } });
  const from = h('input', { type: 'text', value: st.from, maxlength: '40', placeholder: 'Mia', autocomplete: 'given-name', oninput: () => { st.from = from.value.trim(); tryLS(() => localStorage.setItem('bm:from', st.from)); changed(); } });
  const who = h('input', { type: 'text', value: st.reviewers.join(', '), maxlength: '300', placeholder: 'Sam, Lee, Ana', oninput: () => { st.reviewers = who.value.split(/[,;]/).map((x) => x.trim()).filter(Boolean).slice(0, 30); changed(); } });
  const blind = h('input', { type: 'checkbox', checked: st.blind, onchange: () => { st.blind = blind.checked; changed(); } });
  const kinds = kindsIn(st), n = st.options.length;
  return h('div.step', h('h2', 'About the page'), h('div.two', field('Title', title), field('Your name', from, 'They send their notes back to you.')),
    h('details.opt-more', { open: tryLS(() => sessionStorage.getItem('bm:more')) === '1', ontoggle: (e) => tryLS(() => sessionStorage.setItem('bm:more', e.target.open ? '1' : '')) }, h('summary', 'More choices'),
      field('Who will review it (optional)', who, 'The page then shows who has not answered yet.'),
      n > 1 ? choice('How it opens', 'view', [['auto', 'Best fit'], ['side', 'Side by side'], ['wipe', 'Wipe'], ['grid', 'All'], ['single', 'One at a time']]) : null,
      kinds.some((k) => ['picture', 'frames'].includes(k)) ? choice('Behind the pictures', 'behind', [['auto', 'Best fit'], ['white', 'White'], ['grey', 'Grey'], ['dark', 'Dark'], ['checker', 'Checker']]) : null,
      n > 1 ? h('label.check', blind, h('span', h('b', 'Hide the names until they pick'), h('small', 'So nobody is swayed by which one is yours or the current one.'))) : null));
}
function done(blob, name) {
  const msg = h('textarea', { rows: 6, readonly: true, 'aria-label': 'Message to send with the file' }); msg.value = message();
  const file = tryLS(() => new File([blob], name, { type: 'text/html' })), share = file && tryLS(() => navigator.canShare?.({ files: [file] }));
  const d = h('dialog.done', { onclose: () => d.remove(), onclick: (e) => { if (e.target === d) d.close(); } }, h('div',
    h('button.x', { type: 'button', 'aria-label': 'Close', html: ico('x'), onclick: () => d.close() }),
    h('span.ok', { html: ico('check') }), h('h2', st.last ? `Round ${st.round} is ready` : 'Your review page is ready'),
    h('p', h('b', name), ` (${size(blob.size)}) is in your downloads.`),
    h('ol', h('li', h('b', 'Send the file'), ' by email, chat or a shared drive.'), h('li', h('b', 'They open it in a browser,'), ' mark what they notice and press Send feedback. That saves a small file for you.'), h('li', h('b', 'Drop that file here'), ' with the page, and you see every answer and can make the next round.')),
    h('div.msg', h('span.lab', 'A message to go with it'), msg, h('div.row', btn('copy', 'Copy the message', async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(msg.value); } catch { msg.select(); document.execCommand('copy'); } $('span', b).textContent = 'Copied'; }), share ? btn('share', 'Share the file', () => navigator.share({ files: [file], text: msg.value }).catch(() => {})) : null, btn('save', 'Download again', () => saveAs(blob, name), 'quiet'))),
    h('p.hint', 'On an iPhone a page sent as a file opens without its buttons. For phones, ', h('a', { href: 'https://github.com/Youtouch/BetterArtifacts/blob/main/docs/SHARE.md', target: '_blank', rel: 'noopener' }, 'put it on a link'), ' instead.')));
  document.body.append(d); d.showModal();
}
async function reset() {
  if (st?.options.length && !st.made && !st.sample && !confirm('Start over? What you put together here will be gone.')) return;
  draft.drop(); clearTimeout(storeTimer); st = null; page = null; start = null; files = {}; errors.length = 0;
  document.body.classList.remove('pv-open');
  history.replaceState(null, '', location.href.split('#')[0]);
  render(); scrollTo(0, 0);
}
let toastTimer = 0;
function toast(t, bad = false) { const el = $('.toast'); el.textContent = t; el.classList.toggle('warn', bad); el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), Math.max(4000, t.length * 70)); }
function busy(t) { const el = $('.busy'); $('span', el).textContent = t; el.classList.toggle('on', !!t); }

/* ---------- dropping anywhere, pasting, leaving ---------- */
const lift = () => document.body.classList.remove('dragging');
let dragN = 0;
addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.includes('Files')) { dragN++; document.body.classList.add('dragging'); } });
addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; lift(); } });
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => { dragN = 0; lift(); if (!e.dataTransfer?.files.length) return; e.preventDefault(); addFiles([...e.dataTransfer.files]); });
addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])]; if (!f.length) return; e.preventDefault(); addFiles(f); });
addEventListener('beforeunload', (e) => { if (st?.options.length && !st.made && !st.sample) { e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('click', (e) => { for (const d of $$('details.menu[open]')) if (!d.contains(e.target) || e.target.closest('details.menu button')) d.open = false; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $$('details.menu[open]').forEach((d) => { d.open = false; $('summary', d).focus(); }); document.body.classList.remove('pv-open'); } });
$('.top .again').onclick = reset;
$('.top .brand').onclick = (e) => { if (st || page) { e.preventDefault(); reset(); } };
{ const s = STARTS.find((x) => x.id === location.hash.slice(1)); if (s) { begin(s); } }
if (location.hash === '#sample') sample(STARTS[0]); else render();

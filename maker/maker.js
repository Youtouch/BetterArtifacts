// The page maker's own page: drop files, name them, ask the question, get one HTML file to send; and drop that page with
// the feedback it got to make the next round. Everything happens in the browser; nothing is uploaded.
import { STARTS } from './starts.js';
import { KINDS, behindOf, byName, defaultQuestion, defaultTitle, fromPage, gather, kindsIn, kindOf, lastFileNumber, letterName, niceNames, notesOf, numbered, numbersIn, onPaper, pageHtml, pageName, readPage, reviewId, slug, filesNeeded, startRound, typedAnswer, votesOf } from './page.js';
import { VERDICTS, notedPages, addDoc, addPics, countOf, pairs, picsOf, saidLine, saidOn, sayName, sideOf, withoutRoot } from './set.js';
import { dataUrl, draft, dropped, isPage, isText, madeKey, pathOf, readItem, readPages, readSprites, shelf, size, sumOf, onePerPhoto, opened } from './files.js';
import { RASTER } from './raster.js';
import { ART } from './page.js';
import { headAt } from '../tools/web-page.mjs';
import { isPdf, pdfPages } from './pdf.js';
import { fitSaid, readSaid } from './said.js';
import { bitsFor, canShrink, fit, shrinkClip } from './video.js';
import { colleague, specPage } from '../tools/rounds.mjs';
import { PAPERS, canPrint, checksFrom, checksText, printFor } from './extra.js';
import { makeSay } from '../tools/words.mjs';
import { lockInBrowser, lockedIn, openLocked } from '../tools/lock-page.mjs';

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const text = (id) => document.getElementById(id)?.textContent || '';
const KIT = text('bm-kit').trim(), GENERATOR = document.querySelector('meta[name=generator]')?.content || 'BetterArtifacts', SAMPLES = JSON.parse(text('bm-samples') || '{}'), ICONS = JSON.parse(text('bm-icons') || '{}'), WORDS = JSON.parse(text('bm-words') || '{"names":{},"lines":{}}');
// the languages a page can speak, and what it needs for the one that was picked
const wordsOf = (l) => (WORDS.lines[l] ? { [l]: WORDS.lines[l] } : {}), inTheirs = (s) => (WORDS.lines[st?.lang] ? s.split('\n').map(makeSay(WORDS.lines[st.lang])).join('\n') : s);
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
const fresh = () => ({ round: 1, title: '', question: '', from: tryLS(() => localStorage.getItem('bm:from')) || '', reviewers: [], view: 'auto', blind: false, behind: 'auto', at: 'computer', options: [], slots: [], checks: [], paper: '' });
let pass = ''; // the passphrase, when the page is to be locked: kept in this tab only, never in the draft
const has = () => !!st && (st.options.length > 0 || (!!st.set && st.set.pics.length + st.set.old.length + (st.set.docs || []).length > 0));
// A sample nobody changed is not their work: it is not kept, and leaving it asks nothing.
const look = () => JSON.stringify([st.title, st.at, st.question, st.options.map((o) => [o.label, o.summary, o.items.map((x) => x.file || x.text)]), st.set && [st.set.limit, st.set.pics.map((x) => x.file), st.set.old.map((x) => x.file), (st.set.docs || []).map((d) => [d.label, d.pages.map((x) => x.file)])], st.last && [st.last.replies, st.last.message, st.last.decision]]);
const untouched = () => !!st.sample && st.sample === look();
const INSIDE = /function webInside\(\) \{[\s\S]*?\n\}(?=\n)/.exec(KIT)?.[0] || '()=>{}';
const errors = []; // files that could not be used, each with why
const later = []; // the same, from a step before the files are read

function fileName(kind, ext) { const n = ++seq; return kind === 'picture' ? `pictures/r${st.round}-${n}.${ext}` : kind === 'clip' ? `clips/r${st.round}-${n}.${ext}` : `${kind}s/r${st.round}-${n}.${ext}`; }
function keep(item, name) {
  const ext = item.ext || (/\.([a-z0-9]+)$/i.exec(name) || [])[1]?.toLowerCase() || 'png';
  const file = fileName(item.kind, ext);
  files[file] = { type: item.blob.type, blob: item.blob, ...(item.text ? { text: item.text } : {}), ...(item.url ? { url: item.url } : {}), ...(item.full ? { full: item.full } : {}), size: item.blob.size };
  const { kind, w, h: hh, dur, clear, audio, thumb, note, triangles, odd, paper } = item;
  return { kind, file, ...(paper ? { paper } : {}), ...(w ? { w, h: hh } : {}), ...(dur ? { dur } : {}), ...(clear ? { clear } : {}), ...(audio ? { audio } : {}), ...(odd ? { odd } : {}), thumb, ...(note ? { note } : {}), ...(triangles ? { triangles } : {}), from: name };
}
/** Reads dropped files into items: numbered pictures become one animation. */
async function take(list) {
  const all = [...list].filter((f) => f.size || f.name).sort(byName);
  if (!all.length) return [];
  errors.length = 0;
  const out = [], sets = numbered(all), inSet = new Set();
  const asSets = start?.id === 'one' ? [] : sets.filter((s) => start?.id === 'clip' || !CAMERA.test(s.name)); // a camera numbers its photos too
  asSets.forEach((s) => s.list.forEach((f) => inSet.add(f)));
  const used = new Set(), todo = all.filter((f) => !inSet.has(f)), models = todo.filter((f) => kindOf(f.name) === 'model');
  const total = todo.length + asSets.length; let done = 0;
  const step = () => { done++; if (total > 1) busy(`Reading ${done} of ${total}`); };
  busy(total > 1 ? `Reading ${total} files` : 'Reading your file');
  for (const f of [...models, ...todo.filter((x) => !models.includes(x))]) {
    if (used.has(f)) { step(); continue; }
    if (/\.bin$/i.test(f.name) && models.length) { step(); continue; }
    try {
      const moves = await readSprites(f, total === 1);
      if (moves.length) {
        const n = ++seq, names = moves[0].blobs.map((b, i) => { const k = `frames/r${st.round}-${n}_${String(i).padStart(3, '0')}.png`; files[k] = { type: b.type, blob: b, size: b.size }; return k; });
        for (const [i, m] of moves.entries()) out.push({ item: { kind: 'frames', file: `frames/r${st.round}-${n}-${i + 1}_###.png`, list: m.order.map((x) => names[x]), from: m.order.map((x) => `frame ${x + 1}`), fps: m.fps, w: m.w, h: m.h, clear: true, thumb: URL.createObjectURL(m.blobs[m.order[0]]) }, name: m.name || f.name });
        step(); continue;
      }
      const item = await readItem(f, todo); item.used?.forEach((x) => used.add(x)); out.push({ item: keep(item, f.name), name: f.name });
    } catch (e) { errors.push({ name: f.name, why: e.message }); }
    step();
  }
  for (const s of asSets) {
    try {
      const items = []; for (const f of s.list) items.push(await readItem(f));
      const n = ++seq, ext = items[0].ext || (/\.(\w+)$/.exec(s.list[0].name))[1].toLowerCase(), names = items.map((it, i) => { const k = `frames/r${st.round}-${n}_${String(i).padStart(3, '0')}.${ext}`; files[k] = { type: it.blob.type, blob: it.blob, size: it.blob.size }; return k; });
      out.push({ item: { kind: 'frames', file: `frames/r${st.round}-${n}_###.${ext}`, list: names, from: s.list.map((f) => f.name), fps: 24, w: items[0].w, h: items[0].h, clear: items[0].clear, thumb: items[0].thumb }, name: `${s.name}.${ext}` });
    } catch (e) { errors.push({ name: s.name, why: e.message }); }
    step();
  }
  busy('');
  return out.sort((a, b) => byName(a, b));
}
const loose = (list) => list.length >= 9 && list.every((f) => kindOf(f.name, f.type) === 'picture') && !numbered(list).some((s) => s.list.length > list.length / 2 && !CAMERA.test(s.name));
const CAMERA = /^(img|dsc|dscn|dscf|pxl|image|photo|picture|screenshot|scan)$/i;
async function addFiles(list, { option = null, slot = null, side = '' } = {}) {
  if ([...list].some((f) => /\.zip$/i.test(f.name))) { busy('Opening the .zip'); const r = await opened(list); busy(''); list = r.files; later.push(...r.no); if (!list.length) { errors.length = 0; errors.push(...later.splice(0)); return st ? changed(true) : render(); } }
  list = onePerPhoto([...list]);
  const htmls = [...list].filter((f) => isPage(f.name)), pages = []; // a review page made before, or a page to look at
  for (const f of htmls) { const t = await f.text(); if (/id="rk-config"/.test(t) || lockedIn(t)) pages.push(f); }
  const webs = htmls.filter((f) => !pages.includes(f)), said = webs.length ? [] : [...list].filter((f) => /\.json$/i.test(f.name));
  if (!webs.length) for (const f of list) if (/\.txt$/i.test(f.name)) { const t = await f.text(); if (/^\s*[[{]/.test(t) || readSaid(t).length) said.push(f); } // a phone's share sheet sends the feedback as .txt
  let pics = [...list].filter((f) => !htmls.includes(f) && !said.includes(f));
  if (pages.length || said.length) { await answers(pages, said); if (!st || !(pics.length + webs.length)) return; } // a review page or feedback goes its own way
  if (pics.some(isPdf) || (st?.set?.ask === 'pages' && pics.length)) { pics = await documents(pics, !!option || webs.length > 0, side); if (!pics.length && !webs.length) return; }
  if (st?.set && !has() && pics.some(isText)) begin(null); // a text is read and marked as a page of its own
  const had = !!st;
  if (st?.set && pics.length + webs.length) return addToSet([...pics, ...webs], side);
  // a whole folder of pictures is gone through one by one: nobody compares forty side by side
  if (!option && !webs.length && !st?.last && !st?.options.length && (!start || ['art', 'screen'].includes(start.id)) && loose(pics)) { const was = start; begin(null); start = was; st.set = { ask: 'choose', limit: '', pics: [], old: [] }; st.lots = true; return addToSet(pics); }
  if (!st) begin(start);
  let live = [];
  if (webs.length) { busy('Reading the pages'); const r = await readPages(webs, pics); live = r.out.map((x) => ({ item: keep(x.item, x.name), name: x.name })); pics = pics.filter((f) => !r.used.has(f)); busy(''); }
  const got = [...await take(pics), ...live];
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
  errors.push(...later.splice(0));
  changed(true);
}
/* Documents: a PDF, or a folder with a picture of each page. On their own they become pages to go through, version against
 * version; what is given back goes on as pictures. */
async function documents(list, beside, side) {
  const pdfs = list.filter(isPdf), rest = list.filter((f) => !isPdf(f)), docs = [], no = [];
  for (const f of pdfs) try {
    busy('Getting the PDF reader');
    const { files: pages, left } = await pdfPages(f, { onStep: (i, n) => busy(`Reading page ${i} of ${n}`) });
    docs.push({ f, name: f.name.replace(/\.(pdf|ai)$/i, ''), pages }); if (left) no.push({ name: f.name, why: `has ${left + pages.length} pages. The first ${pages.length} went in.` });
  } catch (e) { no.push({ name: f.name, why: e.message }); }
  busy('');
  const inPages = st?.set?.ask === 'pages', alone = !beside && !st?.last && !rest.length && !st?.options.length && (!st?.set || !has()) && start?.id !== 'one' && docs.some((d) => d.pages.length > 1);
  if (inPages || alone || (start?.id === 'one' && !st?.options.length && docs[0]?.pages.length > 1)) {
    if (!inPages) { const was = start; begin(null); start = was; st.set = { ask: 'pages', limit: '', pics: [], old: [], docs: [] }; }
    if (rest.length) { // pictures of pages: each folder is a version
      const by = new Map(), paths = withoutRoot(rest.map(pathOf));
      rest.forEach((f, i) => { const d = paths[i].split('/').slice(0, -1).join(' ') || ''; if (!by.has(d)) by.set(d, []); by.get(d).push(f); });
      for (const [d, l] of by) docs.push({ name: d || `Version ${st.set.docs.length + docs.length + 1}`, pages: l.sort(byName) });
    }
    errors.length = 0; errors.push(...no);
    const labels = docs.length > 1 ? niceNames(docs.map((d) => `${d.name}.pdf`)) : [], S = st.set, one = st.round > 1 && S.docs.length === 1 && docs.length === 1; // a new round's file takes the place of the one before
    for (const [i, d] of docs.entries()) {
      const pages = [];
      for (const [k, f] of d.pages.entries()) { busy(`Reading page ${k + 1} of ${d.pages.length}`); try { const it = keep({ ...await readItem(f, [], ''), full: null, note: '' }, f.name); pages.push({ name: `Page ${pages.length + 1}`, file: it.file, w: it.w, h: it.h, thumb: it.thumb }); } catch (e) { errors.push({ name: f.name, why: e.message }); } }
      if (st?.set !== S) { busy(''); return []; }
      if (one && pages.length) S.docs[0].pages = pages; else if (pages.length) addDoc(S, labels[i] || d.name.slice(0, 40), pages);
    }
    busy(''); if (!has()) st = null;
    changed(true);
    return [];
  }
  const out = [];
  for (const d of docs) {
    const many = d.pages.length > 1, each = st?.set ? d.pages : d.pages.slice(0, 1);
    each.forEach((p) => { const f = new File([p], many && st?.set ? p.name : `${d.name}${/\.\w+$/.exec(p.name)[0]}`, { type: p.type }); if (many && st?.set && !side) f.rel = `${d.name}/${p.name}`; out.push(f); });
    if (many && !st?.set) no.push({ name: d.f.name, why: 'went in with its first page only. To go through every page, start over and drop the PDF on its own.' });
  }
  later.push(...no); // told once the rest is read
  if (!out.length && !rest.length) { errors.length = 0; errors.push(...later.splice(0)); if (st) changed(true); else render(); }
  return [...rest, ...out];
}
/** Pictures for a review of many: read one after the other, with the name (and folder) each came with. */
async function addToSet(list, side = '') {
  const S = st.set, no = [], got = { old: [], pics: [] }, empty = !S.old.length; // dropped beside the two boxes: before first, then after
  let paths = list.map(pathOf);
  if (S.ask === 'choose' || side || !paths.some((x) => sideOf(x).side)) paths = withoutRoot(paths);
  errors.length = 0;
  for (const [i, f] of list.entries()) {
    busy(`Reading ${i + 1} of ${list.length}`);
    if (kindOf(f.name, f.type) !== 'picture') { no.push(f.name); continue; }
    try {
      const it = await readItem(f, [], S.ask), at = S.ask === 'changes' ? sideOf(paths[i]) : { name: paths[i] };
      const to = S.ask !== 'changes' ? 'pics' : side || (at.side ? { old: 'old', now: 'pics' }[at.side] : empty ? 'old' : 'pics'), kept = keep({ ...it, full: null, note: '' }, f.name);
      got[to].push({ name: at.side || S.ask !== 'changes' ? at.name : paths[i], file: kept.file, w: kept.w, h: kept.h, thumb: kept.thumb, ...(S.ask === 'changes' ? { sum: await sumOf(f) } : {}) });
      if (it.smaller) S.smaller = true;
    } catch (e) { errors.push({ name: f.name, why: e.message }); }
    if (i % 8 === 7) await new Promise((r) => setTimeout(r)); // lets the count show
  }
  if (no.length) errors.push({ name: no.length === 1 ? no[0] : `${no.length} files`, why: `${no.length === 1 ? 'is' : 'are'} not ${no.length === 1 ? 'a picture' : 'pictures'} a browser can show, so ${no.length === 1 ? 'it was' : 'they were'} left out.` });
  if (st?.set !== S) return busy(''); // started over meanwhile
  errors.push(...later.splice(0));
  S.old = addPics(S.old, got.old); S.pics = addPics(S.pics, got.pics);
  busy('');
  changed(true);
}
// The two ways to look at a pile of pictures, and back.
function asPile(it) {
  st.set = { ask: 'choose', limit: '', old: [], pics: it.list.map((f, i) => ({ name: it.from?.[i] || `${String(i + 1).padStart(3, '0')}${/\.\w+$/.exec(f)[0]}`, file: f, w: it.w, h: it.h, thumb: URL.createObjectURL(files[f].blob) })) };
  st.options = []; st.lots = true; changed(true);
}
function asOptions() {
  const pics = st.set.pics, names = niceNames(pics.map((x) => x.name));
  st.options = pics.map((x, i) => ({ label: names[i] || letterName(i), summary: '', items: [{ kind: 'picture', file: x.file, w: x.w, h: x.h, thumb: x.thumb, from: x.name }] }));
  delete st.set; delete st.lots; changed(true);
}
function nameBlanks() { st.options.forEach((o, i) => { if (!o.label) o.label = start?.now && i < 2 && st.options.length === 2 ? ['Before', 'After'][i] : letterName(i); }); }
function begin(s = null) { errors.length = 0;
  start = s; st = fresh(); files = {}; seq = 0; page = null; pass = '';
  if (s) Object.assign(st, { question: s.question || '', view: s.view || 'auto', blind: !!s.blind });
  if (s?.set) st.set = { ask: s.set, limit: '', pics: [], old: [], ...(s.set === 'pages' ? { docs: [] } : {}) };
  if (s?.words) st.options = [0, 1].map((i) => ({ label: letterName(i), summary: '', items: [{ kind: 'words', text: '' }] }));
}
async function sample(s) {
  begin(s);
  st.title = s.sample.title; if (s.sample.behind) st.behind = s.sample.behind;
  if (s.set) {
    const list = s.sample.files.map(([f, name, side]) => { const m = /^data:([^;,]+);base64,(.*)$/s.exec(SAMPLES[f]); return [new File([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], name, { type: m[1] }), side]; });
    st.set.limit = s.sample.limit || '';
    if (s.set === 'pages') { for (const v of new Set(list.map((x) => x[1]))) await documents(list.filter((x) => x[1] === v).map(([f]) => { f.rel = `${v}/${f.name}`; return f; }), false, ''); st.set.docs.forEach((d, i) => { d.label = [...new Set(list.map((x) => x[1]))][i]; }); }
    else for (const side of new Set(list.map((x) => x[1] || ''))) await addToSet(list.filter((x) => (x[1] || '') === side).map((x) => x[0]), side === 'now' ? 'pics' : side);
    st.sample = look(); changed(true);
    return scrollTo(0, 0);
  }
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
  st.sample = look();
  changed(true); scrollTo(0, 0);
}

/* ---------- a page and its feedback, coming back ---------- */
async function answers(pages, said) {
  if (pages.length && has() && !st.made && !untouched() && !confirm('Open this review page? What you put together here will be gone.')) return;
  try {
    if (pages.length) {
      const f = pages[0];
      busy('Reading the review page');
      const p = await openPage(await f.text(), f.name);
      if (!p) return busy('');
      page = p;
      if (!p.foreign) await shelf.put({ key: madeKey(p.spec.review, p.spec.round), title: p.spec.title, name: f.name, at: f.lastModified || Date.now() }, f);
    }
    const docs = [];
    for (const f of said) { let d; const text = await f.text(); try { d = JSON.parse(text); } catch { const l = readSaid(text); if (!l.length) throw new Error(`${f.name} is not a feedback file.`); docs.push(...l); continue; } docs.push(...(Array.isArray(d.pages) ? d.pages : [d])); }
    if (docs.length) {
      if (!page && st?.last && docs.some((d) => String(d.review) === String(st.last.spec.review))) page = { ...st.last.source, docs: st.last.submissions || st.last.fbs, foreign: false };
      const about = docs.find((d) => d?.review && d.options), fits = page && about && madeKey(page.spec.review, page.spec.round) === madeKey(about.review, about.round);
      if (!pages.length && about && !fits) { // a page made here before: it is still in this browser
        const mine = await shelved(madeKey(about.review, about.round));
        if (mine === false) return busy('');
        if (mine) page = mine;
      }
      if (!page) throw new Error('That is feedback. Drop the review page you sent as well (the .html file), so the two go together.');
      docs.forEach((d) => fitSaid(d, page.spec));
      gather(page.spec, docs);
      const unique = new Map([...page.docs, ...docs].map((d) => [JSON.stringify(d), d]));
      page.docs = [...unique.values()];
      if (!page.foreign) shelf.say(madeKey(page.spec.review, page.spec.round), page.docs);
    }
    if (page.docs.length && !page.foreign) await openRound(); else { st = null; render(); scrollTo(0, 0); }
  } catch (e) { toast(e.message, true); }
  busy('');
}
/** A review page as it is read back, or null when it is locked and stays that way. */
async function openPage(html, name) {
  const shut = lockedIn(html);
  if (shut) { busy(''); html = await unlock(shut, name); if (html == null) return null; busy('Reading the review page'); }
  const p = readPage(html);
  if (p.spec.maker?.v) fromPage(p); // says why, when it can't be read
  return { ...p, html, name, docs: [], foreign: !p.spec.maker?.v }; // foreign: an agent or another app made it, so its next round comes from there
}
/** A page made here before, with the feedback it already got: null when it isn't here, false when they'd rather not. */
async function shelved(key) {
  const about = (await shelf.list()).find((x) => x.key === key), got = about && await shelf.get(key);
  if (!got) return null;
  if (has() && !st.made && !untouched() && !confirm(`Open "${about.title}"? What you put together here will be gone.`)) return false;
  busy('Reading the review page');
  const p = await openPage(got.html, about.name);
  if (!p) return false;
  p.docs = got.docs;
  return p;
}
async function openShelved(key) {
  try {
    const p = await shelved(key);
    if (p) { page = p; if (p.docs.length) await openRound(); else { st = null; render(); scrollTo(0, 0); } } else if (p === null) toast('That page is not in this browser any more. Drop its .html file instead.', true);
  } catch (e) { toast(e.message, true); }
  busy('');
}
/** Asks for the passphrase of a locked page: its HTML, or null when they'd rather not. */
function unlock(shut, name) {
  return new Promise((ok) => {
    let html = null;
    const say = h('p.hint', { role: 'status' }), input = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, 'aria-label': 'Passphrase', placeholder: 'Passphrase' }), go = h('button.btn.main', { type: 'submit' }, h('span', 'Open it'));
    const d = h('dialog.done', { onclose: () => { d.remove(); ok(html); } }, h('form', { onsubmit: async (e) => { e.preventDefault(); go.disabled = true; say.textContent = 'Opening…'; await new Promise((r) => setTimeout(r, 30)); const got = await openLocked(shut, input.value).catch(() => null); go.disabled = false; if (got == null) { say.textContent = 'That passphrase doesn\'t open it.'; input.select(); return; } html = got; pass = input.value; d.close(); } },
      h('button.x', { type: 'button', 'aria-label': 'Close', html: ico('x'), onclick: () => d.close() }), h('span.ok', { html: ico('lock') }), h('h2', 'This page is locked'), h('p', `Type the passphrase you gave ${name}. It is opened here, in your browser.`), input, say, h('div.row', go)));
    document.body.append(d); d.showModal(); input.focus();
  });
}
/** An answer that came as a message ("the second one, but bigger"), typed in here so it counts with the others. */
function typeIn() {
  const spec = page?.spec || st.last.spec, set = spec.set?.ask === 'pages' ? null : spec.set, opts = set ? [] : spec.options || [];
  let pick = '';
  const who = h('input', { type: 'text', maxlength: '40', placeholder: 'Sam', autocomplete: 'off' }), said = h('textarea', { rows: 3, maxlength: '2000', placeholder: 'The second one, but bigger.' });
  const keep = h('input', { type: 'text', placeholder: '1, 4, 7-9', autocomplete: 'off' });
  const choose = (e, id) => { pick = id; $$('button', list).forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); };
  const list = h('div.picks', { role: 'group', 'aria-label': 'What they picked' }, [...opts.map((o, i) => [o.id, `${i + 1}. ${o.label}`]), ['', 'None, or not said']].map(([id, t]) => h('button', { type: 'button', 'aria-pressed': String(id === pick), onclick: (e) => choose(e, id) }, t)));
  const add = async (e) => {
    e.preventDefault();
    const nums = set ? numbersIn(keep.value, set.items.length) : [];
    if (!pick && !said.value.trim() && !nums.length) return toast('Type what they said, or choose what they picked.', true);
    const there = new Set((page?.docs || st.last.fbs).map((x) => String(x.reviewer || '').toLowerCase())); let name = who.value.trim() || 'Someone';
    if (!who.value.trim()) for (let k = 2; there.has(name.toLowerCase()); k++) name = `Someone ${k}`;
    const doc = typedAnswer(spec, { who: name, pick: pick || null, text: said.value, keep: nums });
    d.close(); await answers([], [new File([JSON.stringify(doc)], 'typed.json')]);
  };
  const what = set ? field('Numbers of the pictures they keep', keep) : opts.length > 1 ? h('div.field', h('span.lab', 'What did they pick?'), list) : null;
  const d = h('dialog.done.typed', { onclose: () => d.remove() }, h('form', { onsubmit: add }, h('button.x', { type: 'button', 'aria-label': 'Close', html: ico('x'), onclick: () => d.close() }),
    h('h2', 'Type in an answer'), h('p', 'For someone who told you in a message, on the phone or across the desk.'), field('Who was it?', who), what, field('What did they say?', said), h('div.row', h('button.btn.main', { type: 'submit' }, h('span', 'Add it')))));
  document.body.append(d); d.showModal(); who.focus();
}
const typeBtn = (spec, words = 'Type in an answer') => (spec.set?.ask === 'changes' ? null : btn('text', words, typeIn, 'quiet'));
async function blobOf(u) { return (await fetch(u)).blob(); }
async function hydrate(fs) { // data: URLs from a page, as blobs with a thumbnail
  for (const [n, f] of Object.entries(fs)) if (f.url && !f.blob) { try { f.blob = await blobOf(f.url); } catch { const m = /^data:([^;,]+)[^,]*;base64,(.*)$/s.exec(f.url); f.blob = m ? new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] }) : new Blob([]); } f.size = f.blob.size; } else if (f.text) { f.blob ||= new Blob([f.text]); f.size = f.blob.size; }
}
async function thumbs() {
  if (st.set) for (const p of [...st.set.pics, ...st.set.old, ...(st.set.docs || []).flatMap((d) => d.pages)]) if (!p.thumb && files[p.file]) p.thumb = URL.createObjectURL(files[p.file].blob);
  for (const o of st.options) for (const x of o.items) if (!x.thumb && !['words', 'page'].includes(x.kind)) {
    const f = files[x.kind === 'frames' ? x.list[0] : x.file];
    if (!f) continue;
    if (x.kind === 'picture' || x.kind === 'frames') x.thumb = URL.createObjectURL(f.blob);
    else if (x.kind === 'model') { try { x.thumb = (await readItem(new File([f.url ? await blobOf(f.url) : f.blob], f.url ? 'a.glb' : 'a.obj'))).thumb; } catch {} }
    else try { x.thumb = (await readItem(new File([f.blob], x.kind === 'clip' ? 'a.mp4' : 'a.mp3', { type: f.type }))).thumb; } catch {}
  }
}
async function openRound() {
  const r = startRound(page, page.docs);
  st = r.st; files = r.files; start = null; seq = lastFileNumber(st.round, files);
  st.last.source = { spec: page.spec, files: page.files, name: page.name, html: page.html, revisions: page.revisions, css: page.css };
  await hydrate(files); await thumbs();
  page = null;
  st.sample = look(); // nothing of theirs to lose until they change something
  changed(true);
  scrollTo(0, 0);
}
async function editPage() { // the page itself, to change it before (or instead of) asking again
  const r = fromPage(page);
  st = r.st; files = r.files; start = null; seq = lastFileNumber(st.round, files); st.id = page.spec.review; st.again = true;
  await hydrate(files); await thumbs();
  page = null;
  changed(true);
}

/* ---------- output ---------- */
function weight() {
  const counted = new Set();
  let bytes = KIT.length;
  for (const n of filesNeeded(st, files)) {
    const f = files[n];
    bytes += (f.size || 0) * 1.34;
    if (f.url) counted.add(f.url);
  }
  function count(v) {
    if (v && typeof v === 'object') { for (const x of Object.values(v)) count(x); return; }
    if (typeof v === 'string' && !counted.has(v)) { bytes += v.length; if (v.length >= 512) counted.add(v); }
  }
  count(st.revisions);
  if (st.last) count([st.last.spec, st.last.pictures, st.last.submissions || st.last.fbs]);
  return bytes;
}
async function filesFor(preview) {
  const out = {};
  for (const n of filesNeeded(st, files)) {
    const f = files[n], inPage = /^(sounds|models|pages)\//.test(n);
    out[n] = { type: f.type, ...(f.text ? { text: f.text } : {}), url: preview && !inPage && location.protocol !== 'file:' ? (f.view ||= URL.createObjectURL(f.blob)) : f.url || (f.url = await dataUrl(f.blob)) };
  }
  return out;
}
// Small plain pictures of the options, for places that show the page without running it: an iPhone's file preview, a mail app
async function smallPictures() {
  const out = {}, side = st.set?.docs ? (picsOf(st.set).length > 16 ? 600 : 900) : st.set ? 320 : 900, all = st.set ? picsOf(st.set).slice(0, 120) : st.options.map((o) => o.items.find((x) => x.thumb && x.kind !== 'words')).filter(Boolean);
  for (const x of all) try {
    const im = new Image(); im.src = x.thumb || files[x.file].view || (files[x.file].view = URL.createObjectURL(files[x.file].blob)); await im.decode();
    const k = Math.min(1, side / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, im.naturalWidth * k); c.height = Math.max(1, im.naturalHeight * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    out[x.file] = c.toDataURL('image/jpeg', 0.8);
  } catch {} // a preview without this one
  return out;
}
const build = async (preview = false) => pageHtml(preview ? { ...st, id: 'preview' } : st, await filesFor(preview), { kit: KIT, generator: GENERATOR, words: wordsOf(st.lang), ...(preview ? {} : { shown: await smallPictures() }) });
function ready() {
  if (st.set) return countOf(st.set) ? '' : st.set.ask === 'pages' ? 'Add a document first.' : st.set.ask === 'changes' ? (has() ? 'Nothing differs between the two yet. Add the other side.' : 'Add the pictures from before and after first.') : 'Add some pictures first.';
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
  if (pass && pass.length < 8) return toast('The passphrase needs 8 characters or more. See More choices.', true);
  busy(pass ? 'Making and locking the page' : 'Making the page');
  try {
    let html = await build();
    if (html.length > 400e6) throw new Error('The review with its history is over 400 MB. Reduce the size of the new files.');
    if (pass) { await new Promise((r) => setTimeout(r, 30)); html = await lockInBrowser(html, pass); }
    const blob = new Blob([html], { type: 'text/html' }), name = pageName(st);
    saveAs(blob, name);
    st.made = { name, size: blob.size, at: Date.now() };
    store();
    shelf.put({ key: madeKey(st.id, st.round), title: st.title || (st.set ? defaultQuestion(st) : defaultTitle(st)), name, at: Date.now(), round: st.round, ...(pass ? { locked: true } : {}) }, blob);
    done(blob, name);
  } catch (e) { toast(`The page could not be made: ${e.message}`, true); }
  busy('');
}
const message = () => {
  if (st.set?.ask === 'pages') {
    const n = countOf(st.set), v = st.set.docs.length;
    return `${st.round > 1 ? `Round ${st.round} is ready: your notes are in.` : v > 1 ? `Could you look at these ${v} versions?` : `Could you go through ${n === 1 ? 'this page' : `these ${n} pages`}?`} ${st.question || defaultQuestion(st)}\n\nOpen the attached file in a browser on a computer. Draw or write on the pages, ${v > 1 ? 'pick a version, ' : ''}and press Send feedback. That saves a small file: please send it back to me.${pass ? ' The page asks for a passphrase, which I\'ll send you separately.' : ''}`;
  }
  if (st.set) {
    const n = countOf(st.set), c = st.set.ask === 'changes';
    return `${st.round > 1 ? `Round ${st.round} is ready: only what is still open.` : c ? `Could you check ${n === 1 ? 'this change' : `these ${n} changes`}?` : n === 1 ? 'Could you look at this?' : `Could you go through these ${n} pictures?`} ${st.question || defaultQuestion(st)}\n\nOpen the attached file in a browser on a computer. ${c ? 'Accept or reject each one' : 'Say keep, maybe or no on each one'}${st.set.limit ? `, up to ${st.set.limit} to keep` : ''}. You can write and draw on them too. Then press Send feedback. That saves a small file: please send it back to me.${pass ? ' The page asks for a passphrase, which I\'ll send you separately.' : ''}`;
  }
  const q = st.question || defaultQuestion(st), n = st.options.length;
  return `${st.round > 1 ? `Round ${st.round} is ready: your notes are in.` : `Could you look at ${n > 1 ? `these ${n} versions` : 'this'}?`} ${q}\n\nOpen the attached file in a browser on a computer. Draw or write on it, ${n > 1 ? 'pick one, ' : ''}and press Send feedback. That saves a small file: please send it back to me.${!pass && n > 1 ? ' Only have a phone? Open it anyway and tell me the number you would pick.' : ''}${pass ? ' The page asks for a passphrase, which I\'ll send you separately.' : ''}${st.blind ? ' The names stay hidden until you pick.' : ''}`;
};

/* ---------- the preview: the real page, in a frame ---------- */
let pvTimer = 0, pvUrl = '', pvRun = 0;
const coarse = () => matchMedia('(pointer:coarse)').matches;
// Apps such as LinkedIn open links in a small browser of their own, which often can't keep or share a file.
const INAPP = /LinkedInApp/i.test(navigator.userAgent) ? 'LinkedIn' : /FBAN|FBAV/.test(navigator.userAgent) ? 'Facebook' : /Instagram/i.test(navigator.userAgent) ? 'Instagram' : /; wv\)/.test(navigator.userAgent) ? 'an app' : '';
function phoneNote() {
  if (!coarse() || innerWidth > 700) return null;
  const real = /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? 'Safari' : 'Chrome';
  return h('div.phone', INAPP ? [h('p', h('b', INAPP === 'an app' ? 'This is an app\'s own small browser. ' : `This is ${INAPP}'s own small browser. `), `The samples work here. To make a page and keep it, open this one in ${real}.`), btn('copy', 'Copy the link', async (e) => { const b = e.currentTarget, u = location.href.split('#')[0]; try { await navigator.clipboard.writeText(u); $('span', b).textContent = 'Copied'; } catch { prompt('Copy this address:', u); } })]
    : h('p', h('b', 'On a phone? '), 'Pictures, clips and sounds work well. For folders, web pages and 3D models, a computer is easier.'));
}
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
function store() { clearTimeout(storeTimer); storeTimer = setTimeout(() => { if (has() && !untouched()) draft.save({ st, files: Object.fromEntries(Object.entries(files).map(([k, { view, ...f }]) => [k, f])), start: start?.id || '', at: Date.now() }); }, 1200); }
function changed(structure = false) { if (st?.made && !structure) st.made = null; if (structure) render(); preview(structure); foot(); store(); }
function render() {
  const main = $('main');
  document.body.dataset.at = st ? (st.last ? 'round' : 'make') : page ? 'waiting' : 'start';
  main.replaceChildren(...(st ? workView() : page ? (page.foreign && page.docs.length ? readView() : waitingView()) : startView()));
  $('.top .again').hidden = !st && !page; $('.top .see').hidden = !!st || !!page;
  foot(); fitPreview();
}
function dropZone(cls, title, line, { accept = '', option = null, slot = null, side = '', multiple = true, icon = 'drop', folder = false } = {}) {
  const input = h('input', { type: 'file', multiple, accept: accept.replace('image/*', `image/*,${[...ART, ...RASTER, 'heic', 'heif'].map((x) => `.${x}`).join()},.pdf,.ai,.zip`) || null, tabindex: '-1', 'aria-hidden': 'true', onchange: () => { const f = [...input.files]; input.value = ''; addFiles(f, { option, slot, side }); } });
  const dir = folder && 'webkitdirectory' in HTMLInputElement.prototype ? h('input', { type: 'file', webkitdirectory: '', tabindex: '-1', 'aria-hidden': 'true', onchange: () => { const f = [...dir.files].filter((x) => !x.name.startsWith('.')); dir.value = ''; addFiles(f, { side }); } }) : null;
  const z = h(`div.drop.${cls}`, { ondragover: (e) => { e.preventDefault(); z.classList.add('over'); }, ondragleave: () => z.classList.remove('over'), ondrop: (e) => { e.preventDefault(); e.stopPropagation(); lift(); z.classList.remove('over'); dropped(e.dataTransfer).then((f) => addFiles(f, { option, slot, side })); } },
    h('button.dropb', { type: 'button', onclick: () => input.click() }, h('span.dropi', { html: ico(icon) }), h('b', title), line ? h('span', line) : null), input, dir, dir && !coarse() ? btn('', 'Choose a folder', () => dir.click(), 'quiet pickdir') : null);
  return z;
}
const badFiles = () => (errors.length ? h('div.bad', { role: 'alert' }, h('span', { html: ico('warn') }), h('ul', errors.map((e) => h('li', h('b', e.name), ' ', e.why))), h('button.x', { type: 'button', 'aria-label': 'Hide', html: ico('x'), onclick: () => { errors.length = 0; render(); } })) : null);
// Three samples to look at, right under the drop area: most people come with nothing at hand.
function trials() {
  const s = (id) => STARTS.find((x) => x.id === id), pic = (f, side) => h('img', { src: SAMPLES[f], alt: '', draggable: 'false', class: side || '' }), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tile = (x, words, inside) => h('button.trial', { type: 'button', onclick: () => sample(x) }, h(`span.tp.t-${x.id}`, inside), h('b', words));
  const art = s('art'), clip = s('clip'), doc = s('doc'), v = h('video', { src: SAMPLES[clip.sample.files[1][0]], muted: '', loop: '', playsinline: '', preload: 'auto', tabindex: '-1' }); v.muted = true;
  if (!calm) v.play()?.catch(() => {});
  return h('div.trials', h('p', 'Nothing at hand? See it work with a sample:'), h('div', tile(art, 'Pictures', art.sample.files.slice(0, 2).map(([f], i) => pic(f, i ? 'r' : 'l'))), tile(clip, 'Clips', v), tile(doc, 'A document', [doc.sample.files[0], doc.sample.files[3]].map(([f]) => pic(f)))));
}
function startView() {
  const saved = h('div.saved', { hidden: true });
  draft.load().then((d) => {
    if (!d?.st || !(d.st.options?.length || d.st.set) || st || page) return;
    saved.hidden = false;
    saved.append(h('span', { html: ico('back') }), h('p', h('b', d.st.title || defaultTitle(d.st)), ` ${/^\d+ .*s$/.test(d.st.title || defaultTitle(d.st)) ? 'are' : 'is'} still here from ${when(d.at)}.`), btn('', 'Go on with it', async () => { st = d.st; files = d.files; start = STARTS.find((s) => s.id === d.start) || null; seq = lastFileNumber(st.round, files); for (const o of st.options) for (const x of o.items) if (/^blob:/.test(x.thumb || '')) x.thumb = ''; if (st.set) for (const x of [...st.set.pics, ...st.set.old]) x.thumb = ''; await thumbs(); changed(true); }, 'main'), btn('', 'Forget it', () => { draft.drop(); saved.hidden = true; }));
  });
  const made = h('div.made', { hidden: true });
  shelf.list().then((all) => {
    if (!all.length) return;
    const row = (x) => { const n = +x.key.split('/').pop(), el = h('li', h('button.mk', { type: 'button', onclick: () => openShelved(x.key) }, h('span', { html: ico(x.locked ? 'lock' : 'inbox') }), h('b', x.title || x.name), h('span', [n > 1 ? `Round ${n}` : '', x.who ? plural(x.who, 'answer') : 'No answers yet', when(x.at)].filter(Boolean).join(', '))),
      h('button.x', { type: 'button', title: 'Take it off this list', 'aria-label': `Take ${x.title || x.name} off this list`, html: ico('x'), onclick: async () => { await shelf.drop(x.key); el.remove(); if (!$('li', made)) made.hidden = true; } })); return el; };
    const first = all.slice(0, 5), rest = all.slice(5), list = h('ul', first.map(row));
    made.append(h('h3', 'Pages you made'), list, rest.length ? btn('', `Show ${rest.length} more`, (e) => { e.currentTarget.remove(); list.append(...rest.map(row)); }, 'quiet') : '', h('p.hint', 'Kept in this browser only. The files you downloaded are not touched.'));
    made.hidden = false;
  });
  return [h('section.hero',
    h('h1', 'Show the options. Get a clear answer.'),
    h('p.lead', 'Drop your pictures, clips, sounds, 3D models, documents or web pages. You get one file to send. People open it in their browser, draw on it, pick one and send you their notes.'),
    saved,
    coarse() ? dropZone('big', 'Choose your files', 'Two or more versions of the same thing') : dropZone('big', 'Drop your files here', 'or press to choose them. You can also paste a picture.'),
    badFiles(), trials(), phoneNote(),
    h('p.safe', { html: `${ico('lock')}<span>Your files stay on this device. Nothing is uploaded, there is no account, and it works offline.</span>` })),
  h('section',
    h('h2', 'What do you want an answer on?'),
    h('div.starts', STARTS.map((s) => h('div.start', h('button.go', { type: 'button', onclick: () => { begin(s); history.replaceState(null, '', `#${s.id}`); changed(true); scrollTo(0, 0); } }, h('span.si', { html: ico(s.icon) }), h('b', s.title), h('span', s.line)), h('button.try', { type: 'button', onclick: () => sample(s), 'aria-label': `Try "${s.title}" with a sample` }, 'Try a sample'))))),
  h('section.back',
    h('div', h('h2', 'Got feedback back?'), h('p', 'Drop the feedback files you got, with the review page you sent. A page you made in this browser is found by itself. You see who picked what and every note in one place, and you can make the next round from there.')),
    dropZone('small', 'Drop the feedback', '.json files, or paste it if it came as text. Add the .html page if it was made elsewhere', { accept: '.html,.htm,.json,.txt', icon: 'inbox' }), made),
  h('section.also', h('p', 'Working with a coding agent or a game engine? ', h('a', { href: 'https://github.com/Youtouch/BetterArtifacts#readme' }, 'BetterArtifacts on GitHub'), ' makes the same pages live, with values to tweak. ', h('a', { href: 'https://youtouch.github.io/BetterArtifacts/' }, 'See what they look like'), '.'),
    btn('save', 'Keep this maker on your computer', () => saveAs(new Blob([SOURCE], { type: 'text/html' }), 'review-maker.html'), 'quiet', 'One file. Open it any time, with no internet.'))];
}
const SOURCE = '<!DOCTYPE html>\n' + document.documentElement.outerHTML; // as it was opened, before anything was drawn
function when(t) { const m = Math.round((Date.now() - t) / 60000); return m < 60 ? 'just now' : m < 60 * 20 ? 'earlier today' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }); }
function waitingView() {
  return [h('section.hero', h('h1', page.spec.title || 'Your review page'), h('p.lead', `This is round ${page.spec.round || 1}, with ${page.spec.set ? `${page.spec.set.items.length} ${page.spec.set.ask === 'pages' ? 'pages' : 'pictures'}` : (page.spec.options || []).length < 2 ? 'one thing to look at' : `${page.spec.options.length} options`}. Now drop the feedback you got back.`),
    dropZone('big', 'Drop the feedback files here', 'They end in .feedback.json. Several people? Drop them all. Got text in a chat? Copy it and paste it here.', { accept: '.json,.txt', icon: 'inbox' }),
    h('div.row', page.foreign ? null : btn('edit', 'Change the page instead', editPage), typeBtn(page.spec, 'Someone told you? Type it in'), btn('', 'Start over', reset, 'quiet')))];
}
function field(label, input, hint) { const id = input.id || (input.id = `f${Math.random().toString(36).slice(2, 7)}`); return h('div.field', h('label', { for: id }, label), input, hint ? h('small', hint) : null); }
const grow = (t) => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
/* Many pictures: the sheet of what goes in, or the pairs that differ. */
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function sheet(list, { x = null, tag = null } = {}) {
  const groups = new Map();
  for (const p of list) { const g = p.name.split('/').slice(0, -1).join(' / '); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(p); }
  return [...groups].map(([g, l]) => h('div.grp', g ? h('h3', g, h('small', String(l.length))) : null, h('ul.sheet', l.map((p) => h('li', { title: p.name }, h('div.th', p.thumb ? h('img', { src: p.thumb, alt: '', loading: 'lazy', draggable: 'false' }) : h('span', { html: ico('drop') }), tag?.(p)), h('span', sayName(p.name)), x ? h('button.x', { type: 'button', title: 'Take it out', 'aria-label': `Take out ${sayName(p.name)}`, html: ico('x'), onclick: () => x(p) }) : null)))));
}
function docsView() {
  const S = st.set, n = countOf(S), many = S.docs.length > 1;
  const q = h('textarea.q', { rows: 1, maxlength: '240', placeholder: defaultQuestion(st), oninput: () => { st.question = q.value.replace(/\n/g, ' '); grow(q); changed(); } });
  q.value = st.question; requestAnimationFrame(() => grow(q));
  const doc = (d, i) => {
    const name = h('input.name', { type: 'text', value: d.label, maxlength: '40', 'aria-label': many ? `Name of version ${i + 1}` : 'Name of the document', oninput: () => { d.label = name.value; changed(); } });
    return h('li.doc', h('div.on', name, h('small', plural(d.pages.length, 'page')), many || !st.last ? h('button.x', { type: 'button', title: 'Take it out', 'aria-label': `Take out ${d.label}`, html: ico('x'), onclick: () => { S.docs.splice(i, 1); changed(true); } }) : null),
      h('ul.sheet', d.pages.map((p, k) => h('li', h('div.th', p.thumb ? h('img', { src: p.thumb, alt: '', loading: 'lazy', draggable: 'false' }) : null), h('span', `Page ${k + 1}`)))));
  };
  return frame(h('div.form', st.last ? setAnswers() : null,
    h('div.step', field(st.last ? `The question for round ${st.round}` : 'Your question', q)),
    h('div.step', h('h2', st.last ? `Round ${st.round}` : S.docs.length ? (many ? `${S.docs.length} versions, ${plural(n, 'page')}` : plural(n, 'page')) : 'The document'), badFiles(),
      h('ol.docs', S.docs.map(doc)),
      h('div.add', dropZone(n ? 'more' : 'mid', !n ? start?.drop || 'Drop a PDF here' : st.last && !many ? 'Put in the new version' : 'Add another version', n ? '' : 'or press to choose it. A picture of each page works too.', { accept: '.pdf,application/pdf,image/*', icon: n ? 'plus' : 'drop', folder: !n })),
      !n && start?.sample ? h('p.hint', 'Nothing at hand? ', h('button.link', { type: 'button', onclick: () => sample(start) }, 'Try it with a sample')) : null,
      h('p.hint', 'PDFs are read here and not sent anywhere. The first one fetches Mozilla\'s PDF reader, so be online for it.')),
    n ? settings() : null));
}
function setView() {
  if (st.set.ask === 'pages') return docsView();
  const S = st.set, changes = S.ask === 'changes', { list, same } = changes ? pairs(S) : { list: S.pics, same: 0 }, n = list.length;
  const q = h('textarea.q', { rows: 1, maxlength: '240', placeholder: defaultQuestion(st), oninput: () => { st.question = q.value.replace(/\n/g, ' '); grow(q); changed(); } });
  q.value = st.question; requestAnimationFrame(() => grow(q));
  const limit = h('input.lim', { type: 'number', min: '1', max: '9999', inputmode: 'numeric', value: S.limit, placeholder: 'Any', oninput: () => { S.limit = limit.value && +limit.value > 0 ? String(Math.round(+limit.value)) : ''; q.placeholder = defaultQuestion(st); changed(); } });
  const gone = (key, p) => { S[key] = S[key].filter((y) => y !== p); changed(true); };
  const side = (key, title, line) => h('div.side', h('h3', title, S[key].length ? h('small', plural(S[key].length, 'picture')) : null), dropZone(S[key].length ? 'more' : 'mid', S[key].length ? 'Add or replace' : line, S[key].length ? '' : 'Pictures or a folder', { accept: 'image/*', side: key, icon: S[key].length ? 'plus' : 'drop', folder: !S[key].length }));
  const pair = (x) => h('li.pair', { title: x.name }, h('div.two-th', [x.old, x.now].map((p) => h('div.th', p ? h('img', { src: p.thumb, alt: '', loading: 'lazy' }) : h('p.no-pic', 'Not there')))), h('div.on', h('b', sayName(x.name)), x.old && x.now ? null : h('span.chip', x.old ? 'Gone' : 'New'), h('button.x', { type: 'button', title: 'Leave it out', 'aria-label': `Leave out ${sayName(x.name)}`, html: ico('x'), onclick: () => { S.old = S.old.filter((y) => y !== x.old); S.pics = S.pics.filter((y) => y !== x.now); changed(true); } })));
  const bad = errors.length ? h('div.bad', { role: 'alert' }, h('span', { html: ico('warn') }), h('ul', errors.slice(0, 6).map((e) => h('li', h('b', e.name), ' ', e.why)), errors.length > 6 ? h('li', `and ${errors.length - 6} more like these.`) : null), h('button.x', { type: 'button', 'aria-label': 'Hide', html: ico('x'), onclick: () => { errors.length = 0; render(); } })) : null;
  const left = h('div.form',
    st.last ? setAnswers() : null,
    h('div.step', field(st.last ? `The question for round ${st.round}` : 'Your question', q)),
    changes
      ? h('div.step', h('h2', st.last ? `Round ${st.round}: ${plural(n, 'change')}` : n ? plural(n, 'change') : 'The pictures'), bad,
        st.last ? h('p.hint', 'Drop the corrected pictures under After, with the same names. What was accepted is not here any more.') : null,
        h('div.sides', side('old', 'Before', 'Drop the old ones'), side('pics', 'After', 'Drop the new ones')),
        same ? h('p.hint', `${plural(same, 'more picture is', 'more pictures are')} the same before and after, so ${same === 1 ? 'it is' : 'they are'} left out.`) : null,
        n ? h('ul.pairs', list.map(pair)) : has() ? h('p.hint', S.old.length && S.pics.length ? 'Every picture is the same on both sides.' : 'Pictures are paired by their name.') : start?.sample ? h('p.hint', 'Nothing at hand? ', h('button.link', { type: 'button', onclick: () => sample(start) }, 'Try it with a sample')) : null)
      : h('div.step', h('h2', st.last ? `Round ${st.round}: ${plural(n, 'picture')}` : n ? plural(n, 'picture') : 'The pictures'), bad,
        st.lots ? h('p.note.lots', 'That is a lot to compare side by side, so people go through them one by one. ', h('button.link', { type: 'button', onclick: asOptions }, 'Compare them side by side instead')) : null,
        S.smaller ? h('p.hint', 'Large photos go in at 1800 pixels, so the page opens fast. Your own files stay as they are, and their names come back.') : null,
        h('div.add', dropZone(n ? 'more' : 'mid', n ? 'Add more' : 'Drop the pictures or their folder here', n ? '' : 'or press to choose them', { accept: 'image/*', icon: n ? 'plus' : 'drop', folder: !n })),
        !n && start?.sample ? h('p.hint', 'Nothing at hand? ', h('button.link', { type: 'button', onclick: () => sample(start) }, 'Try it with a sample')) : null,
        n ? [h('div.field.limf', h('label', { for: (limit.id = 'lim') }, 'How many may they keep?'), limit, h('small', 'They see the count and can still go over it.')), sheet(S.pics, { x: (p) => gone('pics', p) })] : null),
    n ? settings() : null);
  return frame(left);
}
/** What everyone said about each picture, the names to copy, and the notes to answer. */
function setAnswers() {
  const L = st.last, fb = L.fb, ask = fb.set?.ask || st.set.ask, said = saidOn(fb, L.spec), who = fb.reviewers || [fb.reviewer || ''], shown = (f) => { const p = L.source.files[f]; return p && !p.startsWith('blob:') ? p : files[f] ? URL.createObjectURL(files[f].blob) : ''; };
  const thumbs = (L.thumbs ||= Object.fromEntries(said.map((x) => [x.id, shown(x.file)]))), all = (L.notes ||= notesOf(fb)), over = all[''] || [];
  const votes = ask === 'pages' ? votesOf(fb, L.spec.options || []) : [];
  const names = (l) => l.map((x) => x.name).join('\n');
  const block = (title, l, open, copy) => (l.length ? h('details.said-set', { open }, h('summary', h('b', title), h('span', String(l.length))), copy ? h('div.row', btn('copy', 'Copy the file names', async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(names(l)); $('span', b).textContent = 'Copied'; } catch { toast('This browser blocked copying. Save the list instead.', true); } }), btn('save', 'Save the list', () => saveAs(new Blob([names(l) + '\n'], { type: 'text/plain' }), `${slug(L.spec.title) || 'pictures'}-${slug(title)}.txt`), 'quiet')) : null,
    h('ul.sheet', l.map((x) => h('li', { title: x.name }, h('div.th', thumbs[x.id] ? h('img', { src: thumbs[x.id], alt: '', loading: 'lazy' }) : null), h('span', sayName(x.name)), x.split ? h('small', Object.entries(x.by).map(([v, w]) => `${w.join(', ')}: ${v}`).join(' · ')) : null)))) : null);
  const noted = ask === 'pages' ? notedPages(said, L.spec) : said.filter((x) => x.notes.length || x.marks.length);
  if (ask === 'pages') for (const x of noted) thumbs[x.id] ||= shown(x.file);
  return h('div.step.said',
    h('p.eyebrow', `Round ${L.spec.round || 1}, ${who.length === 1 ? who[0] || 'one person' : `${who.length} people`}`), h('h1', votes.length > 1 ? leadOf(fb, votes, L.fbs.length) : saidLine(said, ask, who)), votes.length > 1 ? votesList(votes) : null,
    h('div.blocks', block('Not agreed', said.filter((x) => x.split), true), ...VERDICTS[ask].map(([v, words], i) => block(words, said.filter((x) => x.verdict === v), i === 0 || v === 'reject', true)), ask === 'pages' ? null : block('Not decided', said.filter((x) => !x.verdict && !x.split), false, true)),
    noted.length ? [h('h2', ask === 'pages' ? 'Notes, page by page' : `Notes on ${plural(noted.length, 'picture')}`), h('ul.notes.on-pics', noted.map((x) => h('li', h('div.on', thumbs[x.id] ? h('img', { src: thumbs[x.id], alt: '' }) : null, h('b', sayName(x.name))), x.notes.map((n) => h('p', who.length > 1 && n.who ? h('b', `${n.who}: `) : null, n.text)), x.marks.length ? h('ul.notes', x.marks.map(noteRow)) : null)))] : null,
    ...(ask === 'pages' ? (L.spec.options || []).filter((o) => all[o.id]?.length).map((o) => [h('h2', votes.length > 1 ? `On ${o.label}` : 'On the whole document'), h('ul.notes', all[o.id].map(noteRow))]) : []),
    over.length ? h('ul.notes', over.map(noteRow)) : null,
    h('div.row', btn('eye', 'See it all on the page', () => seeAnswers(L.source, L.fbs)), toApps(L.fbs), dropZone('tiny', 'Add more feedback', '', { accept: '.json,.txt', icon: 'plus' }), typeBtn(L.spec)),
    countOf(st.set) ? [h('h2', 'Make the next round'), h('p.hint', ask === 'pages' ? 'Drop the corrected PDF below, say what you did about each note, and send it again.' : ask === 'changes' ? 'Only what was not accepted by everyone is asked about again.' : 'What everyone said no to stays behind. Take out more, or ask for fewer.')] : h('p.hint', ask === 'changes' ? 'Everything is accepted. There is nothing left to ask.' : 'Nothing is left to choose from.'));
}
function workView() {
  if (st.set) return setView();
  const q = h('textarea.q', { rows: 1, maxlength: '240', placeholder: defaultQuestion(st), oninput: () => { st.question = q.value.replace(/\n/g, ' '); grow(q); changed(); } });
  q.value = st.question; requestAnimationFrame(() => grow(q));
  const left = h('div.form',
    st.last ? answersView() : null,
    h('div.step', field(st.last ? `The question for round ${st.round}` : 'Your question', q)),
    h('div.step', h('h2', st.options.length ? (st.last ? `Round ${st.round}` : `The options (${st.options.length})`) : 'The options'),
      badFiles(),
      h('ol.opts', st.options.map(optionCard)),
      h('div.add', dropZone(st.options.length ? 'more' : 'mid', st.options.length ? (start?.words ? 'Add a file' : 'Add more') : start?.drop || 'Drop your files here', st.options.length ? '' : 'or press to choose them. You can also paste a picture.', { accept: st.options.length ? '' : start?.accept, icon: st.options.length ? 'plus' : 'drop', folder: start?.id === 'page' }),
        canRecord() && (!start || ['clip', 'change', 'one'].includes(start.id) || clipsIn().length) ? btn('rec', 'Record the screen', recordTake, 'quiet') : null,
        btn('text', 'Type words', () => { st.options.push({ label: letterName(st.options.length), summary: '', items: [{ kind: 'words', text: '' }], ...(st.round > 1 ? { isNew: true } : {}) }); changed(true); $$('.opt textarea.words').pop()?.focus(); }, 'quiet')),
      !st.options.length && start?.sample ? h('p.hint', 'Nothing at hand? ', h('button.link', { type: 'button', onclick: () => sample(start) }, 'Try it with a sample')) : null),
    st.options.length ? settings() : null);
  return frame(left);
}
function frame(left) {
  if (st.last || st.revisions?.length) left.prepend(h('p.hint', 'Everyone with this page can open earlier rounds, including removed options and submitted feedback.'));
  return [h('div.work', left, h('aside.pv', { 'aria-label': 'Preview' },
    h('div.pv-top', h('b', 'What they will see'), h('span', 'Go on, try it.'), btn('out', 'Open full size', openBig, 'quiet'), btn('x', '', () => { document.body.classList.remove('pv-open'); }, 'quiet pv-close', 'Close the preview')),
    h('div.pv-frame', h('p.pv-none', 'Your page shows here as soon as there is something in it.')))),
  h('footer.foot', h('div.foot-in', h('p.size', { role: 'status' }), btn('eye', 'Preview', () => { document.body.classList.add('pv-open'); fitPreview(); preview(true); }, 'pv-btn'), btn('save', st.last ? `Get round ${st.round}` : 'Get the review page', getPage, 'main big')))];
}
function foot() {
  const el = $('.size'); if (!el || !st) return;
  const no = ready(), w = no ? 0 : weight();
  el.replaceChildren(...(no ? [] : [h('span.w', 'One file, about '), size(w), h('span.w', '.'), ...(w > 20e6 ? [h('span', ' Too big for most email: share it from a drive or a chat.'), bigClips().length && canShrink() ? h('button.link', { type: 'button', onclick: shrinkAll }, bigClips().length > 1 ? 'Make the clips smaller' : 'Make the clip smaller') : ''] : [])]));
  $('.foot').classList.toggle('off', !!no && !has());
}
function thumb(x, notes = []) {
  const k = x?.kind;
  const el = h(`div.th.${k || 'none'}`, k === 'words' ? h('p', x.text || '…') : x?.thumb ? h('img', { src: x.thumb, alt: '', draggable: 'false' }) : k === 'page' ? mini(x, x.paper) : h('span', { html: ico(k === 'model' ? 'cube' : 'drop') }));
  if (k === 'clip' || k === 'sound') el.append(h('i.tag', `${x.dur ? x.dur.toFixed(1) : '?'} s`)); else if (k === 'frames') el.append(h('i.tag', `${x.list.length} pictures`)); else if (k === 'model') el.append(h('i.tag', '3D')); else if (k === 'page') el.append(h('i.tag', x.paper ? 'Text' : 'Live'));
  if (notes.length && x?.w) { // where last round's notes are, on the picture itself
    const pins = h('div.pins'); pins.style.aspectRatio = `${x.w}/${x.h}`; pins.classList.toggle('tall', x.h > x.w * 0.6);
    for (const n of notes) if (n.at) { const p = h('i', String(n.n)); p.style.left = `${n.at[0] * 100}%`; p.style.top = `${n.at[1] * 100}%`; p.dataset.m = n.meaning; pins.append(p); }
    el.append(pins);
  }
  return el;
}
function mini(x, sheet) { // the page itself, small: it can't be pressed and can't reach anything
  const f = h(sheet ? 'iframe.sheet' : 'iframe', { sandbox: 'allow-scripts', tabindex: '-1', 'aria-hidden': 'true', title: '', loading: 'lazy' });
  files[x.file]?.blob?.text().then((t) => { const at = headAt(t); f.srcdoc = `${t.slice(0, at)}<script>(${INSIDE})()</script>${t.slice(at)}`; }); // with what the review page puts in, so a game finds its levels
  return f;
}
/* Clips that are too big to send: cut to the part that matters, at a size that is enough. The file they dropped stays as it is. */
const clipsIn = () => (st?.options || []).flatMap((o) => o.items).filter((x) => x.kind === 'clip');
const bigClips = () => clipsIn().filter((x) => files[x.file]?.size > 4e6 && !files[x.file].full);
async function putClip(x, opts) { // the new clip in the old one's place, which can come back
  const f = files[x.file], was = f.full || { blob: f.blob, w: x.w, h: x.h, dur: x.dur, thumb: x.thumb, audio: x.audio }, r = await shrinkClip(was.blob, opts);
  if (!r) return false;
  if (r.blob.size >= was.blob.size && !opts.any) return null; // it was small already
  const it = await readItem(new File([r.blob], 'clip.mp4', { type: 'video/mp4' }));
  Object.assign(f, { blob: it.blob, type: it.blob.type, size: it.blob.size, url: '', view: '', full: was });
  delete x.odd;
  Object.assign(x, { w: it.w, h: it.h, dur: it.dur, thumb: it.thumb, audio: it.audio, note: `${size(was.blob.size)} is now ${size(it.blob.size)}${r.silent ? ', without its sound, which is of a kind that can\'t be kept' : ''}.` });
  return true;
}
async function playable(x) {
  try { await putClip(x, { side: Math.max(x.w, x.h), any: true, onStep: (k) => busy(`Converting the clip, ${Math.round(k * 100)}%`) }); } catch (e) { toast(e.message, true); }
  busy(''); changed(true);
}
async function shrinkAll() {
  const list = bigClips(), say = (i, k) => busy(`Making ${list.length > 1 ? `clip ${i + 1} of ${list.length}` : 'the clip'} smaller, ${Math.round(k * 100)}%`);
  let small = 0;
  for (const [i, x] of list.entries()) { say(i, 0); try { if (await putClip(x, { side: 1280, onStep: (k) => say(i, k) }) === null) small++; } catch (e) { errors.push({ name: `Clip ${i + 1}`, why: e.message }); } }
  busy(''); if (small) toast(`${small > 1 ? `${small} clips were` : 'One clip was'} about as small as it gets already. Cut it shorter instead.`, true);
  changed(true);
}
/* A take straight from the screen: for whoever has no capture tool at hand. It stays in this browser like any dropped file. */
const canRecord = () => !!navigator.mediaDevices?.getDisplayMedia && typeof MediaRecorder === 'function' && !coarse();
async function recordTake() {
  let cam;
  try { cam = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 60 }, audio: true }); } catch (e) { if (e.name !== 'NotAllowedError') toast('This browser could not record the screen.', true); return; }
  const type = ['video/mp4;codecs=avc1.42E02A,mp4a.40.2', 'video/mp4;codecs=avc1.64002A,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) || '', rec = new MediaRecorder(cam, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 1e7 }), got = [], t0 = Date.now();
  const clock = h('b', '0:00'), bar = h('div.recbar', { role: 'status' }, h('i.dot'), h('span', 'Recording'), clock, h('button.btn.main', { type: 'button', onclick: () => rec.stop() }, h('span', 'Stop')));
  const tick = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (s >= 600) rec.stop(); }, 250);
  rec.ondataavailable = (e) => { if (e.data.size) got.push(e.data); };
  rec.onstop = async () => {
    clearInterval(tick); bar.remove(); cam.getTracks().forEach((t) => t.stop());
    const mp4 = /mp4/.test(rec.mimeType || type), blob = new Blob(got, { type: mp4 ? 'video/mp4' : 'video/webm' }), had = new Set(clipsIn());
    const n = 1 + Math.max(0, ...(st?.options || []).map((o) => +(/^Take (\d+)$/.exec(o.label) || [])[1] || 0));
    if (!blob.size) return toast('Nothing was recorded.', true);
    await addFiles([new File([blob], `Take ${n}.${mp4 ? 'mp4' : 'webm'}`, { type: blob.type })]);
    const x = clipsIn().find((y) => !had.has(y)), o = st?.options.find((y) => y.items.includes(x));
    if (o) { o.label = `Take ${n}`; changed(true); if (mp4 && canShrink()) cutClip(x); } // the start is mostly someone finding their window
  };
  cam.getVideoTracks()[0].addEventListener('ended', () => { if (rec.state !== 'inactive') rec.stop(); });
  document.body.append(bar); rec.start(1000);
}
function cutClip(x) {
  const f = files[x.file], src = f.full?.blob || f.blob, W = f.full?.w || x.w, H = f.full?.h || x.h, long = f.full?.dur || x.dur, url = URL.createObjectURL(src), part = { from: 0, to: long, side: Math.min(1280, Math.max(W, H)) };
  let run = 0;
  // WebKit may stop at metadata for a paused clip. The cutter needs a frame before the first scrub.
  const v = h('video', { preload: 'auto', muted: true, playsInline: true, controls: false, src: url }), about = h('p.hint', { role: 'status' }), t1 = (n) => `${n.toFixed(1)} s`;
  const bar = (key, label) => { const out = h('output'), r = h('input', { type: 'range', min: '0', max: String(long), step: '0.05', value: String(part[key]), 'aria-label': label, oninput: () => {
    part[key] = +r.value; if (key === 'from' && part.from > part.to - 0.2) part.from = Math.max(0, part.to - 0.2); if (key === 'to' && part.to < part.from + 0.2) part.to = Math.min(long, part.from + 0.2);
    r.value = part[key]; v.pause(); v.currentTime = part[key]; tell();
  } }); return h('label.cutbar', h('span', label), r, out); };
  const a = bar('from', 'Start'), b = bar('to', 'End');
  const sides = [...new Set([Math.max(W, H), 1920, 1280, 854].filter((s) => s <= Math.max(W, H)))].slice(0, 4), seg = h('div.seg', { role: 'group', 'aria-label': 'Size' }, sides.map((s) => { const [w, hh] = fit(W, H, s); return h('button', { type: 'button', 'aria-pressed': String(part.side === s), onclick: (e) => { part.side = s; $$('button', seg).forEach((y) => y.setAttribute('aria-pressed', String(y === e.currentTarget))); tell(); } }, `${w} × ${hh}`); }));
  const tell = () => { $('output', a).textContent = t1(part.from); $('output', b).textContent = t1(part.to); const [w, hh] = fit(W, H, part.side), n = ((bitsFor(w, hh) + 130e3) * (part.to - part.from)) / 8; about.textContent = `${t1(part.to - part.from)}, up to about ${size(Math.min(n, src.size))}. The whole clip is ${size(src.size)}.`; };
  v.addEventListener('timeupdate', () => { if (!v.paused && v.currentTime >= part.to) { v.currentTime = part.from; } });
  const play = btn('film', 'Play this part', () => { if (v.paused) { if (v.currentTime < part.from || v.currentTime >= part.to - 0.05) v.currentTime = part.from; v.play().catch(() => {}); } else v.pause(); });
  const go = h('button.btn.main', { type: 'submit' }, h('span', 'Use this part'));
  const d = h('dialog.done.cutter', { onclose: () => { run++; d.remove(); URL.revokeObjectURL(url); } }, h('form', { onsubmit: async (e) => {
    e.preventDefault(); const me = ++run; go.disabled = true; v.pause();
    try {
      const ok = await putClip(x, { ...part, onStep: (k) => { about.textContent = `Working, ${Math.round(k * 100)}%`; }, stopped: () => run !== me });
      if (ok === null) toast('That would not be any smaller, so the clip stays as it is.', true);
      if (ok !== false) { d.close(); changed(true); }
    } catch (err) { toast(err.message, true); go.disabled = false; tell(); }
  } }, h('button.x', { type: 'button', 'aria-label': 'Close', html: ico('x'), onclick: () => d.close() }), h('h2', 'Shorten or shrink the clip'), v, a, b, sides.length > 1 ? h('div.field', h('span.lab', 'Size'), seg) : null, about, h('div.row', go, play)));
  document.body.append(d); d.showModal(); tell();
}
function optionCard(o, i) {
  const notes = st.last ? st.last.notes?.[o.id] || (st.last.notes = notesOf(st.last.fb))[o.id] || [] : [], many = st.options.length;
  const swap = h('input', { type: 'file', hidden: true, onchange: () => { const f = [...swap.files]; swap.value = ''; addFiles(f, { option: o, slot: swap.slotNo || 0 }); } });
  const replace = (n) => { swap.slotNo = n; swap.click(); };
  const name = h('input.name', { type: 'text', value: o.label, maxlength: '40', 'aria-label': `Name of option ${i + 1}`, oninput: () => { o.label = name.value; changed(); } });
  const sum = h('textarea.sum', { rows: 1, maxlength: '200', placeholder: st.last ? 'What is different now? (optional)' : 'The idea in a few words (optional)', 'aria-label': `About ${o.label}`, oninput: () => { o.summary = sum.value.replace(/\n/g, ' '); grow(sum); changed(); } });
  sum.value = o.summary; requestAnimationFrame(() => grow(sum));
  const move = (d) => { const j = i + d; [st.options[i], st.options[j]] = [st.options[j], st.options[i]]; changed(true); $$('.opt')[j]?.querySelector(d < 0 ? '.up' : '.down')?.focus(); };
  const menu = h('details.menu', h('summary', { 'aria-label': `More for ${o.label}`, title: 'More', html: ico('dots') }), h('div',
    btn('up', 'Move up', () => move(-1), 'up'), btn('down', 'Move down', () => move(1), 'down'),
    o.items[0]?.kind !== 'words' ? btn('swap', 'Replace the file', () => replace(0)) : null,
    o.items[0]?.kind === 'clip' && canShrink() ? btn('cut', 'Shorten or shrink the clip', () => cutClip(o.items[0])) : null,
    btn('plus', 'Add a second file to it', () => replace(o.items.length)),
    st.round === 1 && !st.again && many > 1 ? btn(o.now ? 'check' : 'flag', o.now ? 'Not what we have now' : 'This is what we have now', () => { const on = !o.now; st.options.forEach((x) => delete x.now); if (on) { o.now = true; st.options = [o, ...st.options.filter((x) => x !== o)]; } changed(true); }) : null,
    btn('bin', st.last ? `Leave it out of round ${st.round}` : 'Remove it', () => { st.options.splice(i, 1); changed(true); }, 'danger')));
  $('.up', menu).disabled = i === 0; $('.down', menu).disabled = i === many - 1;
  const card = h('li.opt', { ondragover: (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); card.classList.add('over'); } }, ondragleave: () => card.classList.remove('over'),
    ondrop: (e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); lift(); card.classList.remove('over'); dropped(e.dataTransfer).then((f) => addFiles(f, { option: o, slot: 0 })); } },
  h('div.ths', o.items.map((x, n) => { const b = h('button.thb', { type: 'button', title: x.kind === 'words' ? null : 'Replace the file', disabled: x.kind === 'words', onclick: () => replace(n) }, thumb(x, n ? [] : notes)); return h('div.thw', b, n ? h('button.x', { type: 'button', title: 'Take this file out', 'aria-label': 'Take this file out', html: ico('x'), onclick: () => { o.items.splice(n, 1); changed(true); } }) : null); })),
  h('div.ob', h('div.on', name, o.now ? h('span.chip', 'What we have now') : null, o.isNew ? h('span.chip.new', 'New') : o.touched ? h('span.chip.new', 'New file') : null, menu), sum,
    o.items.map((x) => (x.kind === 'words' ? (() => { const t = h('textarea.words', { rows: 2, maxlength: '600', placeholder: 'Type the words here', 'aria-label': `Words of ${o.label}`, oninput: () => { x.text = t.value; $('.th.words p', card).textContent = t.value || '…'; changed(); } }); t.value = x.text; return t; })() : null)),
    o.items.filter((x) => x.odd).map((x) => h('p.note', `This clip is ${x.odd}, which some browsers can't play. `, canShrink() ? h('button.link', { type: 'button', onclick: () => playable(x) }, 'Make it play everywhere') : 'Export it as MP4 (H.264) to be sure.')),
    o.items.filter((x) => x.kind === 'clip' && !x.note && !x.odd && canShrink() && files[x.file]?.size > 8e6).map((x) => h('p.note', `This clip is ${size(files[x.file].size)}. `, h('button.link', { type: 'button', onclick: () => cutClip(x) }, 'Shorten or shrink it'))),
    o.items.filter((x) => x.note).map((x) => h('p.note', x.note, files[x.file]?.full ? h('button.link', { type: 'button', onclick: () => { const f = files[x.file]; Object.assign(f, { blob: f.full.blob, type: f.full.blob.type, size: f.full.blob.size, url: '', view: '' }); Object.assign(x, { w: f.full.w, h: f.full.h, note: '', ...(f.full.dur ? { dur: f.full.dur, thumb: f.full.thumb, audio: f.full.audio } : {}) }); delete f.full; changed(true); } }, 'Use the original') : null)),
    o.items[0]?.kind === 'frames' && st.round === 1 ? h('p.note', `${o.items[0].list.length} numbered pictures, played as one animation. `, h('button.link', { type: 'button', onclick: () => { if (many === 1 && o.items[0].list.length >= 9 && o.items.length === 1) return asPile(o.items[0]); st.options.splice(i, 1, ...o.items[0].list.map((f, n) => ({ label: `${o.label} ${n + 1}`.slice(0, 40), summary: '', items: [{ kind: 'picture', file: f, w: o.items[0].w, h: o.items[0].h, clear: o.items[0].clear, thumb: URL.createObjectURL(files[f].blob) }] }))); changed(true); } }, 'Show them separately')) : null,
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
const leadOf = (fb, votes, n) => { const top = votes[0]; return fb.pick && n === 1 ? `${fb.reviewer || 'They'} picked ${votes.find((v) => v.id === fb.pick)?.label || 'a version of their own'}.` : top?.picks.length ? (votes[1]?.picks.length === top.picks.length ? `A tie between ${votes.filter((v) => v.picks.length === top.picks.length).map((v) => v.label).join(' and ')}.` : `${top.label} has the most votes: ${top.picks.length} of ${n}.`) : 'Nobody picked one yet.'; };
const votesList = (votes) => { const max = Math.max(1, ...votes.map((v) => v.picks.length)); return h('ul.votes', votes.map((v) => h('li', h('span', v.label), h('div.bar', (() => { const b = h('i'); b.style.width = `${(v.picks.length / max) * 100}%`; return b; })()), h('small', [v.picks.join(', '), v.stars ? `${'★'.repeat(Math.round(v.stars))}` : ''].filter(Boolean).join(' · ') || 'no votes')))); };
function answersView() {
  const L = st.last, fb = L.fb, votes = votesOf(fb, L.spec.options), n = L.fbs.length, all = (L.notes ||= notesOf(fb)), over = all[''] || [];
  const m = h('textarea', { rows: 2, maxlength: '600', placeholder: 'Going with the owl. The eyes are rounder now.', oninput: () => { L.message = m.value; changed(); } }); m.value = L.message;
  return h('div.step.said',
    h('p.eyebrow', `Round ${L.spec.round || 1}, ${n === 1 ? (fb.reviewer || 'one person') : `${n} people`}`), h('h1', leadOf(fb, votes, n)),
    votesList(votes),
    over.length ? h('ul.notes', over.map(noteRow)) : null,
    h('div.row', btn('eye', 'See it all on the page', () => seeAnswers(L.source, L.fbs)), toApps(L.fbs), dropZone('tiny', 'Add more feedback', '', { accept: '.json,.txt', icon: 'plus' }), typeBtn(L.spec)),
    h('h2', 'Make the next round'), h('p.hint', 'Put in the new versions, say what you did about each note, and send it again. Notes you answer come back as a checklist.'),
    field('A word to go with it (optional)', m));
}
/** The page as it was sent, with everyone's feedback already in it, in a tab of its own. */
function seeAnswers({ html, spec }, fbs) {
  const others = JSON.stringify({ ...spec, others: fbs.map(colleague).map((x, i) => ({ ...x, reviewer: x.reviewer || `Reviewer ${i + 1}` })) }).replace(/<\//g, '<\\/');
  const out = html.replace(/(<script type="application\/json" id="rk-config">)[\s\S]*?(<\/script>)/, (_, a, b) => a + others + b), url = URL.createObjectURL(new Blob([out], { type: 'text/html' })), w = open(url, '_blank');
  if (!w) location.href = url;
}
/** The feedback on a page an agent or a script made: who picked what and every note, to read here and to hand on in one file. */
function readView() {
  const { fb, fbs } = gather(page.spec, page.docs), n = fbs.length, set = fb.set && page.spec.set, all = notesOf(fb), docs = set && fb.set.ask === 'pages', votes = set && !(docs && (page.spec.options || []).length > 1) ? [] : votesOf(fb, page.spec.options || Object.entries(fb.options).map(([id, o]) => ({ id, label: o.label || id })));
  const who = fb.reviewers || [fb.reviewer || ''], label = (id) => votes.find((v) => v.id === id)?.label || fb.options?.[id]?.label || '';
  const line = (x) => h('li', x.parts ? x.parts.map((p) => h('p', n > 1 && p.who ? h('b', `${p.who}: `) : null, p.text)) : h('p', h('i.no', { 'data-m': x.meaning }, String(x.n)), n > 1 && x.who ? h('b', `${x.who}: `) : null, x.text || `${MEANING[x.meaning] || 'A mark'} (no words)`, x.t != null ? h('small', ` at ${(+x.t).toFixed(1)} s`) : null));
  const said = set ? saidOn(fb, page.spec) : [], text = fb.digest || '';
  return [h('section.read', h('div.step.said',
    h('p.eyebrow', `${page.spec.title || 'Review'}, round ${page.spec.round || 1}, ${n === 1 ? who[0] || 'one person' : `${n} people`}`),
    h('h1', set && !votes.length ? saidLine(said, fb.set.ask, who) : leadOf(fb, votes, n)),
    votes.length ? votesList(votes) : null,
    ...(set ? VERDICTS[fb.set.ask].map(([v, words], i) => { const l = said.filter((x) => x.verdict === v); return l.length ? h('details.said-set', { open: i === 0 }, h('summary', h('b', words), h('span', String(l.length))), h('ul.names', l.map((x) => h('li', x.name)))) : null; }) : []),
    ...(docs ? notedPages(said, page.spec) : said.filter((x) => x.notes.length || x.marks.length)).map((x) => h('div.on-opt', h('h2', x.name), h('ul.notes', x.notes.map((p) => line({ parts: [p] })), x.marks.map(line)))),
    ...Object.entries(all).filter(([id, l]) => id && l.length).map(([id, l]) => h('div.on-opt', h('h2', label(id)), h('ul.notes', l.map(line)))),
    all['']?.length ? h('div.on-opt', h('h2', 'Overall'), h('ul.notes', all[''].map(line))) : null,
    h('div.row.acts', btn('eye', 'See it all on the page', () => seeAnswers(page, fbs), 'main'), toApps(fbs),
      text ? btn('copy', 'Copy it as text', async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(text); $('span', b).textContent = 'Copied'; } catch { toast('This browser blocked copying. Save the file instead.', true); } }) : null,
      n > 1 ? btn('save', 'Save it as one file', () => saveAs(new Blob([JSON.stringify(fb, null, 1)], { type: 'application/json' }), `${slug(String(page.spec.review))}-r${page.spec.round || 1}.merged.json`)) : null,
      dropZone('tiny', 'Add more feedback', '', { accept: '.json,.txt', icon: 'plus' }), typeBtn(page.spec)),
    h('p.hint', `An agent or another app made this page, so its next round comes from there. Give it ${n > 1 ? 'the one file' : 'the feedback file'}, or paste the text.`)))];
}
// The notes as markers, layers or tickets: the connections page opens beside this one and is handed the feedback in the browser
const APPS = /\/make\/(index\.html)?$/.test(location.pathname) && /^http/.test(location.protocol) ? new URL('../connect/', location.href).href : 'https://youtouch.github.io/BetterArtifacts/connect/';
const toApps = (fbs) => btn('out', 'Take the notes to your app', () => {
  const w = window.open(APPS, '_blank'); if (!w) return toast('This browser blocked the new tab. Allow it, then press again.', true);
  const on = (e) => { if (e.source === w && e.data === 'connect: ready') { removeEventListener('message', on); w.postMessage({ feedback: JSON.parse(JSON.stringify(fbs)) }, new URL(APPS).origin); } };
  addEventListener('message', on);
}, '', 'Premiere, Photoshop, Jira, GitHub and others, as markers, layers or tickets');
function choice(label, key, list) {
  const g = h('div.seg', { role: 'group', 'aria-label': label }, list.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(st[key] === k), onclick: (e) => { st[key] = k; $$('button', g).forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); changed(); } }, t)));
  return h('div.field', h('span.lab', label), g);
}
function settings() {
  const set = !!st.set;
  const title = h('input', { type: 'text', value: st.title, maxlength: '80', placeholder: defaultTitle(st), oninput: () => { st.title = title.value; if (st.round === 1 && !st.again) delete st.id; changed(); } });
  const from = h('input', { type: 'text', value: st.from, maxlength: '40', placeholder: 'Mia', autocomplete: 'given-name', oninput: () => { st.from = from.value.trim(); tryLS(() => localStorage.setItem('bm:from', st.from)); changed(); } });
  const who = h('input', { type: 'text', value: st.reviewers.join(', '), maxlength: '300', placeholder: 'Sam, Lee, Ana', oninput: () => { st.reviewers = who.value.split(/[,;]/).map((x) => x.trim()).filter(Boolean).slice(0, 30); changed(); } });
  const lang = h('select', { onchange: () => { st.lang = lang.value; changed(); } }, h('option', { value: '' }, 'English'), Object.entries(WORDS.names).map(([k, v]) => h('option', { value: k }, v))); lang.value = st.lang || '';
  const checks = h('textarea', { rows: 3, maxlength: '4000', placeholder: 'The logo is the new one\nThe date is right', oninput: () => { st.checks = checksFrom(checks.value, st.checks); must.hidden = !st.checks.length; grow(checks); changed(); } }); checks.value = checksText(st); requestAnimationFrame(() => grow(checks));
  const ask = h('input', { type: 'checkbox', checked: !!st.mustCheck, onchange: () => { st.mustCheck = ask.checked; changed(); } }), must = h('label.check', { hidden: !st.checks?.length }, ask, h('span', h('b', 'Ask again when one is left open'), h('small', 'They can still send without it.')));
  const fits = h('small', { role: 'status' }), sayFit = () => { const p = printFor(st); fits.textContent = !p ? 'Draws the cut, the bleed and the safe margin, and shows it at its real size.' : !p.fits ? 'Your pictures have another shape than this, so nothing would be drawn. Pick another size, or export them again.' : p.bleed ? 'The pictures have the shape of this size with its bleed.' : `The pictures have no bleed. Most printers ask for ${p.print.bleed} ${p.print.unit} on each side.`; fits.classList.toggle('warn', !!p && !p.fits); };
  const paper = h('select', { onchange: () => { st.paper = paper.value; sayFit(); changed(); } }, h('option', { value: '' }, 'It stays on screens'), PAPERS.map(([k, name]) => h('option', { value: k }, name))); paper.value = st.paper || ''; sayFit();
  const blind = h('input', { type: 'checkbox', checked: st.blind, onchange: () => { st.blind = blind.checked; changed(); } });
  // made of syllables, so it can be read out on the phone: about 50 bits
  const words = () => { const c = 'bdfgklmnprstvzjh', v = 'aeiou', r = crypto.getRandomValues(new Uint32Array(16)); let i = 0; return [0, 1, 2, 3].map(() => [0, 1].map(() => c[r[i++] % 16] + v[r[i++] % 5]).join('')).join('-'); };
  const lock = h('input', { type: 'text', value: pass, maxlength: '100', placeholder: 'No passphrase', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, oninput: () => { pass = lock.value.trim(); foot(); } });
  const kinds = set ? ['picture'] : kindsIn(st), n = st.set?.docs ? st.set.docs.length : set ? 1 : st.options.length;
  const deep = Math.max(0, ...st.options.map((o) => o.items.length)); // options of several files: what each file shows
  const parts = deep > 1 ? h('div.field', h('span.lab', 'What each file shows (optional)'), h('div.parts', Array.from({ length: deep }, (_, i) => { const x = h('input', { type: 'text', value: st.slots[i] || '', maxlength: '30', placeholder: ['Computer', 'Phone', 'Tablet'][i] || `File ${i + 1}`, 'aria-label': `What file ${i + 1} of each option shows`, oninput: () => { while (st.slots.length < i) st.slots.push(''); st.slots[i] = x.value.trim(); changed(); } }); return x; })), h('small', 'Each name goes over that file on the page.')) : null;
  return h('div.step', h('h2', 'About the page'), h('div.two', field('Title', title), field('Your name', from, 'They send their notes back to you.')), parts,
    h('div.field.lang', h('label', { for: (lang.id = 'lang') }, 'Language of the buttons and hints'), lang),
    kinds.includes('page') && !onPaper(st) ? choice('Show the pages at', 'at', [['computer', 'Computer size'], ['phone', 'Phone size'], ['both', 'Both'], ...(deep === 1 ? [['every', 'Every width']] : [])]) : null,
    h('details.opt-more', { open: tryLS(() => sessionStorage.getItem('bm:more')) === '1', ontoggle: (e) => tryLS(() => sessionStorage.setItem('bm:more', e.target.open ? '1' : '')) }, h('summary', 'More choices'),
      field('Things to check (optional)', checks, 'One to a line. They answer yes, no or doesn\'t apply to each.'), must,
      canPrint(st) ? h('div.field', h('label', { for: (paper.id = 'paper') }, 'Will it be printed?'), paper, fits) : null,
      field('Who will review it (optional)', who, 'The page then shows who has not answered yet.'),
      h('div.field.lockf', h('label', { for: (lock.id = 'lock') }, 'Lock it with a passphrase (optional)'), h('div.row', lock, btn('', 'Make one up', () => { lock.value = pass = words(); foot(); })), h('small', 'The page is encrypted and opens only with it. Send it another way than the page, and keep it: nobody can bring it back.')),
      n > 1 && !set ? choice('How it opens', 'view', [['auto', 'Best fit'], ['side', 'Side by side'], ['wipe', 'Wipe'], ['grid', 'All'], ['single', 'One at a time']]) : null,
      kinds.some((k) => ['picture', 'frames'].includes(k)) ? choice('Behind the pictures', 'behind', [['auto', 'Best fit'], ['white', 'White'], ['grey', 'Grey'], ['dark', 'Dark'], ['checker', 'Checker']]) : null,
      n > 1 ? h('label.check', blind, h('span', h('b', 'Hide the names until they pick'), h('small', 'So nobody is swayed by which one is yours or the current one.'))) : null));
}
function done(blob, name) {
  const msg = h('textarea', { rows: 6, readonly: true, 'aria-label': 'Message to send with the file' }); msg.value = inTheirs(message());
  const file = tryLS(() => new File([blob], name, { type: 'text/html' })), share = file && tryLS(() => navigator.canShare?.({ files: [file] }));
  const d = h('dialog.done', { onclose: () => d.remove(), onclick: (e) => { if (e.target === d) d.close(); } }, h('div',
    h('button.x', { type: 'button', 'aria-label': 'Close', html: ico('x'), onclick: () => d.close() }),
    h('span.ok', { html: ico('check') }), h('h2', st.last ? `Round ${st.round} is ready` : 'Your review page is ready'),
    share && coarse() ? [h('p', h('b', name), ` (${size(blob.size)}) is ready to send.`), btn('share', 'Send it with an app', () => navigator.share({ files: [file], text: msg.value }).catch(() => {}), 'main big')] : INAPP ? h('p', h('b', name), ` (${size(blob.size)}) is ready, but ${INAPP === 'an app' ? 'this app' : INAPP}'s small browser may not keep files. Copy the link at the start, open it in your own browser and make it there.`) : h('p', h('b', name), ` (${size(blob.size)}) is in your downloads.`),
    h('ol', h('li', h('b', 'Send the file'), ' by email, chat or a shared drive.'), h('li', h('b', 'They open it in a browser,'), ' mark what they notice and press Send feedback. That saves a small file for you.'), h('li', h('b', 'Drop that file here'), ' when you get it. This browser remembers the page, and you see every answer and can make the next round.')),
    pass ? h('div.msg.passm', h('span.lab', 'The passphrase'), h('code', pass), h('div.row', btn('copy', 'Copy the passphrase', async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(pass); $('span', b).textContent = 'Copied'; } catch { toast('This browser blocked copying. Select it and copy it by hand.', true); } })), h('small', 'Send it another way than the page, by phone for example. Without it nobody can open the page, not even you.')) : null,
    h('div.msg', h('span.lab', 'A message to go with it'), msg, h('div.row', btn('copy', 'Copy the message', async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(msg.value); } catch { msg.select(); document.execCommand('copy'); } $('span', b).textContent = 'Copied'; }), share && !coarse() ? btn('share', 'Share the file', () => navigator.share({ files: [file], text: msg.value }).catch(() => {})) : null, btn('save', 'Download again', () => saveAs(blob, name), 'quiet'))),
    h('p.hint', 'On an iPhone a page sent as a file can be looked at, but not drawn on. For phones, ', h('a', { href: 'https://github.com/Youtouch/BetterArtifacts/blob/main/docs/SHARE.md', target: '_blank', rel: 'noopener' }, 'put it on a link'), ' instead.')));
  document.body.append(d); d.showModal();
}
async function reset() {
  if (has() && !st.made && !untouched() && !confirm('Start over? What you put together here will be gone.')) return;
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
addEventListener('drop', (e) => { dragN = 0; lift(); if (!e.dataTransfer?.files.length) return; e.preventDefault(); dropped(e.dataTransfer).then((f) => addFiles(f)); });
addEventListener('paste', (e) => {
  const f = [...(e.clipboardData?.files || [])], text = f.length ? '' : e.clipboardData?.getData('text/plain') || '';
  if (readSaid(text).length) { e.preventDefault(); $('dialog')?.close(); return answers([], [new File([text], 'What you pasted')]); } // an answer that came as text
  if (!f.length) return;
  e.preventDefault(); addFiles(f);
});
addEventListener('beforeunload', (e) => { if (has() && !st.made && !untouched()) { e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('click', (e) => { for (const d of $$('details.menu[open]')) if (!d.contains(e.target) || e.target.closest('details.menu button')) d.open = false; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $$('details.menu[open]').forEach((d) => { d.open = false; $('summary', d).focus(); }); document.body.classList.remove('pv-open'); } });
$('.top .again').onclick = reset;
$('.top .brand').onclick = (e) => { if (st || page) { e.preventDefault(); reset(); } };
// make/#clip opens that starting point, make/#clip-sample the same with its sample, make/#sample the first one's
const [, at, trial] = /^#(.*?)(-?sample)?$/.exec(location.hash) || [], from = STARTS.find((x) => x.id === at) || (trial ? STARTS[0] : null);
if (from && trial) sample(from); else if (from) { begin(from); changed(true); } else render();
if (at === 'dropped') { // files dropped on the front page, handed over in this browser
  history.replaceState(null, '', location.href.split('#')[0]);
  const open = indexedDB.open('betterartifacts-front', 1); open.onupgradeneeded = () => open.result.createObjectStore('drop');
  open.onsuccess = () => { try { const t = open.result.transaction('drop', 'readwrite').objectStore('drop'), got = t.get('files'); got.onsuccess = () => { t.delete('files'); if (got.result && Date.now() - got.result.at < 600000) addFiles(got.result.files.map((f) => (f.inside ? new File([f.inside], f.name, { type: f.type }) : f))); }; } catch {} };
}
if (at === 'again') { history.replaceState(null, '', location.href.split('#')[0]); toast('This browser could not carry your files over. Choose them once more, here.'); }
if (at === 'folder') toast('Drop the folder here, on this page.');

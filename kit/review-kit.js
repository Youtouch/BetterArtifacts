/*! BetterArtifacts review kit v0.1.0 | Apache-2.0 | https://github.com/youtouch/betterartifacts
 *
 * A review page for game dev questions. The agent writes only:
 *   1. <script type="application/json" id="rk-config"> with tokens and options
 *   2. one <template data-template="..."> per option (or media files)
 *   3. optional ReviewKit.mount("name", fn) for live canvas, VFX or audio
 * The kit adds: option tabs, side by side and grid compare, hold Space to flash
 * the baseline, a token tweak panel, layout edits (move, scale, hide, reorder),
 * pins, pen, circle, arrow and cross marks, ratings, a pick, notes with dictation,
 * "my version" duplicates, Claude-made variants, and feedback that goes back to
 * the agent through the artifact database and as a copyable text digest.
 * See docs/AUTHORING.md for the format.
 */
(() => {
'use strict';
const VERSION = '0.1.0';
const mounts = {};
const RK = (window.ReviewKit = {
  version: VERSION,
  mount(name, factory) { mounts[name] = factory; },
  // One shared AudioContext for mounts. It starts suspended and resumes on the first click or key.
  audio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
      const wake = () => audioCtx.state === 'suspended' && audioCtx.resume().catch(() => {});
      addEventListener('pointerdown', wake, true);
      addEventListener('keydown', wake, true);
    }
    return audioCtx;
  },
});
let audioCtx = null;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else setTimeout(boot);

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r2 = (n) => Math.round(n * 100) / 100;
const humanize = (k) => k.replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const cssEsc = (v) => (window.CSS && CSS.escape ? CSS.escape(String(v)) : String(v).replace(/["\\\]]/g, '\\$&'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const tryLS = (f) => { try { return f(); } catch { return null; } };
const ICONS = {
  look: 'M5 3l13 8-6 1.5L9.5 19z',
  move: 'M12 3v18M3 12h18M12 3 9.5 5.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5',
  pin: 'M12 21s-6-5.6-6-10.5a6 6 0 0 1 12 0C18 15.4 12 21 12 21zM12 8.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  pen: 'M4 20l4-1L19 8l-3-3L5 16zM14 6l3 3',
  circle: 'M12 4.5c5 0 9 3.4 9 7.5s-4 7.5-9 7.5-9-3.4-9-7.5 4-7.5 9-7.5z',
  arrow: 'M5 19 19 5M19 5h-8M19 5v8',
  cross: 'M6 6l12 12M18 6 6 18',
  erase: 'M15 4l5 5-10 10H6l-3-3zM9 10l5 5',
  undo: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 8.5h.01',
  play: 'M7 5l12 7-12 7z',
  pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
  restart: 'M4 12a8 8 0 1 0 2.6-5.9M4 4v4h4',
  sound: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11',
  mute: 'M4 9h4l5-4v14l-5-4H4zM16 9l5 6M21 9l-5 6',
  loop: 'M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
  send: 'M3 11 21 3l-8 18-2-8z',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  single: 'M3 5h18v14H3z',
  side: 'M3 5h8v14H3zM13 5h8v14h-8z',
  grid: 'M3 4h8v7H3zM13 4h8v7h-8zM3 13h8v7H3zM13 13h8v7h-8z',
  plus: 'M12 5v14M5 12h14',
  spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
};
const ico = (n) => `<svg class="rk-i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
const MARK_COLORS = [
  { c: '#ff3b30', word: 'dislike', label: 'Red: problem or dislike' },
  { c: '#ffb020', word: 'change', label: 'Amber: change this' },
  { c: '#34c759', word: 'like', label: 'Green: keep or like' },
  { c: '#2d9cff', word: 'idea', label: 'Blue: idea' },
];
const colorWord = (c) => MARK_COLORS.find((m) => m.c === c)?.word || c;
const TOOLS = [
  ['look', 'Look and play (H)', 'h'],
  ['move', 'Move, scale or hide parts (V)', 'v'],
  ['pin', 'Pin a comment (P)', 'p'],
  ['pen', 'Draw freehand (D)', 'd'],
  ['circle', 'Circle something (O)', 'o'],
  ['arrow', 'Draw an arrow (A)', 'a'],
  ['cross', 'Cross something out (X)', 'x'],
  ['erase', 'Erase a mark (E)', 'e'],
];

/* ---------- state ---------- */
let cfg, W, H, KEY;
const S = {
  opts: [], cur: null, cmp: null, view: 'single', tool: 'look', color: MARK_COLORS[0].c,
  marks: [], ratings: {}, pick: null, notes: {}, overall: '', sel: null, panel: 'tweak',
  showMarks: true, flash: false, loop: true, playing: true, muted: false, backdrop: null, seq: 0,
};
const undoStack = [], redoStack = [];
const live = []; // mounted instances {opt, inst}
const els = {};
const caps = { db: null, user: null, dictation: null, sample: null, uid: null };
let dirty = false, dbTimer = 0, dbBusy = false, dbAgain = false, lastSent = null;

const opt = (id) => S.opts.find((o) => o.id === id);
const baseline = () => S.opts[0];
const tokDefs = () => Object.entries(cfg.tokens);

function boot() {
  try { cfg = loadConfig(); } catch (e) { return fatal(e.message); }
  W = cfg.stage.width; H = cfg.stage.height;
  KEY = `rk:${cfg.review}:r${cfg.round}`;
  S.opts = cfg.options.map((o) => ({
    id: String(o.id), label: o.label || String(o.id), summary: o.summary || '', template: o.template || String(o.id),
    media: o.media || null, base: fullTokens(o.tokens), tokens: fullTokens(o.tokens), layout: {}, from: null, mine: false,
  }));
  S.cur = S.opts[Math.min(1, S.opts.length - 1)].id;
  S.cmp = S.opts[0].id;
  S.view = ['single', 'side', 'grid'].includes(cfg.view) ? cfg.view : S.opts.length <= 4 ? 'grid' : 'single';
  const saved = tryLS(() => JSON.parse(localStorage.getItem(KEY)));
  if (saved) restore(saved);
  injectCSS();
  buildShell();
  renderAll();
  bindKeys();
  connect();
  RK.state = S;
  RK.digest = () => digest();
  RK.feedback = () => feedback('draft');
}

function fatal(msg) {
  document.body.insertAdjacentHTML('afterbegin', `<pre style="color:#b00;padding:16px;white-space:pre-wrap">Review kit: ${esc(msg)}</pre>`);
}

function loadConfig() {
  const el = document.getElementById('rk-config');
  if (!el) throw new Error('missing <script type="application/json" id="rk-config">');
  let c;
  try { c = JSON.parse(el.textContent); } catch (e) { throw new Error('rk-config is not valid JSON: ' + e.message); }
  c.review = String(c.review || 'review').replace(/[^\w-]/g, '-');
  c.round = c.round || 1;
  c.title = c.title || document.title || 'Review';
  c.stage = Object.assign({ width: 1920, height: 1080 }, c.stage);
  c.tokens = c.tokens || {};
  for (const [k, d] of Object.entries(c.tokens)) {
    d.type = d.type || (/^#/.test(d.default) ? 'color' : typeof d.default === 'number' ? 'number' : 'text');
    d.label = d.label || humanize(k);
    d.group = d.group || ({ color: 'Colors', px: 'Sizes', number: 'Values' }[d.type] || 'Other');
  }
  if (!Array.isArray(c.options) || !c.options.length) throw new Error('rk-config needs an options array');
  return c;
}

function fullTokens(t) {
  const out = {};
  for (const [k, d] of tokDefsOf()) out[k] = t && k in t ? t[k] : d.default ?? (d.type === 'color' ? '#888888' : d.type === 'bool' ? false : d.min ?? 0);
  return out;
}
const tokDefsOf = () => Object.entries(cfg.tokens);

/* ---------- persistence ---------- */
function snapshot() {
  return {
    v: 1, cur: S.cur, cmp: S.cmp, view: S.view, marks: S.marks, ratings: S.ratings, pick: S.pick, notes: S.notes, overall: S.overall, seq: S.seq,
    opts: S.opts.map((o) => (o.mine ? { ...o } : { id: o.id, tokens: o.tokens, layout: o.layout })),
    at: Date.now(),
  };
}
function restore(s) {
  if (!s || s.v !== 1) return;
  for (const so of s.opts || []) {
    const o = opt(so.id);
    if (o) { Object.assign(o.tokens, so.tokens || {}); o.layout = so.layout || {}; }
    else if (so.mine) S.opts.push({ ...so, tokens: { ...fullTokens(), ...so.tokens }, base: { ...fullTokens(), ...so.base } });
  }
  for (const k of ['marks', 'ratings', 'pick', 'notes', 'overall', 'view', 'seq']) if (s[k] !== undefined) S[k] = s[k];
  S.marks = (S.marks || []).filter((m) => opt(m.opt));
  if (opt(s.cur)) S.cur = s.cur;
  if (opt(s.cmp)) S.cmp = s.cmp;
}
function changed() {
  dirty = true;
  tryLS(() => localStorage.setItem(KEY, JSON.stringify(snapshot())));
  clearTimeout(dbTimer);
  dbTimer = setTimeout(() => saveDb('draft'), 4000);
  renderSendState();
}
function pushUndo() {
  undoStack.push(JSON.stringify(editable()));
  if (undoStack.length > 80) undoStack.shift();
  redoStack.length = 0;
}
const editable = () => ({ opts: S.opts.map((o) => ({ ...o })), marks: S.marks });
function applyEditable(json) {
  const e = JSON.parse(json);
  S.opts = e.opts; S.marks = e.marks;
  if (!opt(S.cur)) S.cur = S.opts[0].id;
  if (!opt(S.cmp)) S.cmp = S.opts[0].id;
}
function undo(redo) {
  const from = redo ? redoStack : undoStack, to = redo ? undoStack : redoStack;
  if (!from.length) return toast(redo ? 'Nothing to redo' : 'Nothing to undo');
  to.push(JSON.stringify(editable()));
  applyEditable(from.pop());
  renderAll(); changed();
}

/* ---------- shell ---------- */
function buildShell() {
  const root = document.createElement('div');
  root.className = 'rk';
  root.innerHTML = `
  <claude-header class="rk-top">
    <div class="rk-title"><b></b><span></span></div>
    <div class="rk-tabs" role="tablist" aria-label="Options"></div>
    <div class="rk-seg rk-views" role="group" aria-label="View">
      <button data-view="single" title="One at a time (hold Space to flash ${esc(baseline().label)})">${ico('single')}</button>
      <button data-view="side" title="Side by side">${ico('side')}</button>
      <button data-view="grid" title="All options (G)">${ico('grid')}</button>
    </div>
    <label class="rk-cmp" title="Compare with"><span>vs</span><select></select></label>
    <div class="rk-seg rk-media" hidden>
      <button data-act="play" title="Play or pause everything">${ico('play')}</button>
      <button data-act="restart" title="Restart everything together (R)">${ico('restart')}</button>
      <button data-act="loop" title="Loop">${ico('loop')}</button>
      <button data-act="mute" title="Sound on or off (only the option in focus plays sound)">${ico('sound')}</button>
    </div>
    <button class="rk-btn rk-primary rk-send" data-act="send">${ico('send')}<span>Send to agent</span></button>
  </claude-header>
  <div class="rk-body">
    <div class="rk-tools" role="toolbar" aria-label="Tools">
      ${TOOLS.map(([t, tip]) => `<button data-tool="${t}" title="${tip}" aria-label="${tip}">${ico(t)}</button>`).join('')}
      <hr>
      ${MARK_COLORS.map((m) => `<button class="rk-sw" data-color="${m.c}" title="${m.label}" aria-label="${m.label}" style="--c:${m.c}"></button>`).join('')}
      <hr>
      <button data-act="undo" title="Undo (Ctrl+Z)" aria-label="Undo">${ico('undo')}</button>
      <button data-act="redo" title="Redo (Ctrl+Shift+Z)" aria-label="Redo">${ico('redo')}</button>
      <button data-act="marks" title="Show or hide marks (M)" aria-label="Show or hide marks">${ico('eye')}</button>
      <button data-act="backdrop" title="Put your own screenshot behind the options" aria-label="Backdrop image">${ico('image')}</button>
      <input type="file" accept="image/*,video/*" hidden class="rk-file">
    </div>
    <main class="rk-stages"></main>
    <aside class="rk-panel">
      <div class="rk-seg rk-ptabs" role="tablist">
        <button data-panel="tweak">Tweak</button><button data-panel="feedback">Feedback<span class="rk-count"></span></button>
      </div>
      <div class="rk-pbody"></div>
    </aside>
  </div>
  <div class="rk-banner" hidden></div>
  <div class="rk-toast" role="status" aria-live="polite"></div>
  <form class="rk-pop" hidden><input maxlength="300" placeholder="What do you mean? Enter to save"><button type="button" class="rk-mic" hidden>${ico('mic')}</button><button class="rk-btn">Add</button></form>
  <div class="rk-measure" aria-hidden="true"></div>`;
  document.body.append(root);
  Object.assign(els, {
    root, title: $('.rk-title b', root), q: $('.rk-title span', root), tabs: $('.rk-tabs', root), cmp: $('.rk-cmp select', root),
    cmpWrap: $('.rk-cmp', root), media: $('.rk-media', root), stages: $('.rk-stages', root), tools: $('.rk-tools', root),
    pbody: $('.rk-pbody', root), panel: $('.rk-panel', root), toast: $('.rk-toast', root), pop: $('.rk-pop', root),
    measure: $('.rk-measure', root), banner: $('.rk-banner', root), send: $('.rk-send', root), file: $('.rk-file', root),
  });
  els.title.textContent = cfg.title;
  els.q.textContent = cfg.question || '';
  root.addEventListener('click', onClick);
  els.cmp.addEventListener('change', () => { S.cmp = els.cmp.value; renderStages(); changed(); });
  els.pbody.addEventListener('input', onPanelInput);
  els.pbody.addEventListener('change', onPanelChange);
  els.file.addEventListener('change', () => {
    const f = els.file.files[0];
    if (!f) return;
    if (S.backdrop) URL.revokeObjectURL(S.backdrop.url);
    S.backdrop = { url: URL.createObjectURL(f), video: f.type.startsWith('video') };
    els.file.value = '';
    renderStages();
    toast('Backdrop set for this visit. Click the image button again to clear it.');
  });
  els.pop.addEventListener('submit', (e) => { e.preventDefault(); popCommit(); });
  els.pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); popClose(true); } });
  window.addEventListener('resize', () => fitAll());
}

function renderAll() {
  renderTop();
  renderTools();
  renderStages();
  renderPanel();
  renderSendState();
}

function renderTop() {
  els.tabs.innerHTML = S.opts.map((o, i) => {
    const r = S.ratings[o.id];
    return `<button role="tab" data-opt="${esc(o.id)}" aria-selected="${o.id === S.cur}" title="${esc(o.summary || o.label)} (${i + 1})">
      <kbd>${i + 1}</kbd><span>${esc(o.label)}</span>${S.pick === o.id ? '<i class="rk-pickdot" title="Your pick"></i>' : ''}${r ? `<small>${'★'.repeat(r)}</small>` : ''}</button>`;
  }).join('');
  $$('[data-view]', els.root).forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === S.view));
  els.cmpWrap.hidden = S.view !== 'side';
  els.cmp.innerHTML = S.opts.filter((o) => o.id !== S.cur).map((o) => `<option value="${esc(o.id)}" ${o.id === S.cmp ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
  if (S.cmp === S.cur) { S.cmp = els.cmp.value; }
  const hasMedia = S.opts.some((o) => o.media) || Object.keys(mounts).length > 0 || S.backdrop?.video;
  els.media.hidden = !hasMedia;
  const play = $('[data-act="play"]', els.media);
  if (play) play.innerHTML = ico(S.playing ? 'pause' : 'play');
  $('[data-act="loop"]', els.media)?.setAttribute('aria-pressed', S.loop);
  const mute = $('[data-act="mute"]', els.media);
  if (mute) { mute.innerHTML = ico(S.muted ? 'mute' : 'sound'); mute.setAttribute('aria-pressed', !S.muted); }
}

function renderTools() {
  els.root.dataset.tool = S.tool;
  $$('[data-tool]', els.tools).forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === S.tool));
  $$('[data-color]', els.tools).forEach((b) => b.setAttribute('aria-pressed', b.dataset.color === S.color));
  $('[data-act="marks"]', els.tools).setAttribute('aria-pressed', S.showMarks);
  $('[data-act="backdrop"]', els.tools).setAttribute('aria-pressed', !!S.backdrop);
}

function renderSendState() {
  const n = S.marks.length + Object.values(S.notes).filter(Boolean).length + (S.overall ? 1 : 0) + Object.keys(S.ratings).length + (S.pick ? 1 : 0);
  const c = $('.rk-count', els.root);
  if (c) c.textContent = n ? ` ${n}` : '';
  els.send.classList.toggle('rk-ready', n > 0 || S.opts.some(isEdited));
}

/* ---------- stages ---------- */
function shownIds() {
  if (S.view === 'single') return [S.flash ? baseline().id : S.cur];
  if (S.view === 'side') return [S.cmp && S.cmp !== S.cur ? S.cmp : S.opts.find((o) => o.id !== S.cur)?.id, S.cur].filter(Boolean);
  return S.opts.map((o) => o.id);
}

let ro;
function renderStages() {
  const media = captureMedia();
  destroyMounts();
  els.stages.className = `rk-stages rk-v-${S.view}`;
  els.stages.style.setProperty('--n', S.opts.length);
  els.stages.innerHTML = '';
  ro?.disconnect();
  ro = new ResizeObserver((ents) => ents.forEach((e) => fit(e.target)));
  for (const id of shownIds()) {
    const o = opt(id);
    const f = document.createElement('section');
    f.className = 'rk-frame' + (id === S.cur ? ' rk-on' : '');
    f.dataset.opt = id;
    const note = S.view === 'single' && o.summary ? `<span>${esc(o.summary)}</span>` : '';
    f.innerHTML = `<header class="rk-fhead"><b>${esc(o.label)}</b>${o.from ? `<em>from ${esc(opt(o.from)?.label || o.from)}</em>` : ''}${S.flash ? '<em class="rk-flash">holding Space</em>' : ''}${note}</header><div class="rk-vp"></div>`;
    const vp = $('.rk-vp', f);
    vp.append(buildStage(o, false));
    els.stages.append(f);
    ro.observe(vp);
  }
  restoreMedia(media);
  requestAnimationFrame(() => fitAll());
}

function buildStage(o, measuring) {
  const st = document.createElement('div');
  st.className = 'rk-stage';
  st.style.width = W + 'px';
  st.style.height = H + 'px';
  const bd = document.createElement('div');
  bd.className = 'rk-backdrop';
  if (S.backdrop && !measuring) {
    if (S.backdrop.video) bd.innerHTML = `<video src="${S.backdrop.url}" muted playsinline ${S.loop ? 'loop' : ''}></video>`;
    else bd.style.backgroundImage = `url("${S.backdrop.url}")`;
  } else if (cfg.stage.backdrop) {
    const t = findTemplate(cfg.stage.backdrop);
    if (t) bd.append(t.content.cloneNode(true));
    else bd.style.background = cfg.stage.backdrop;
  }
  const sc = document.createElement('div');
  sc.className = 'rk-screen';
  sc.dataset.option = o.id;
  sc.dataset.template = o.template;
  const t = findTemplate(o.template);
  if (o.media) sc.append(mediaEl(o.media, measuring)); // a template, if any, sits on top of the media
  if (t) sc.append(t.content.cloneNode(true));
  else if (!o.media) sc.innerHTML = `<p class="rk-missing">No template "${esc(o.template)}" for option ${esc(o.id)}</p>`;
  applyTokens(sc, o);
  applyLayout(sc, o);
  st.append(bd, sc);
  if (!measuring) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'rk-marks');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    st.append(svg);
    bindStage(st, o);
    for (const m of $$('[data-mount]', sc)) {
      const fn = mounts[m.dataset.mount];
      if (!fn) { m.textContent = `No mount "${m.dataset.mount}"`; continue; }
      try {
        const inst = fn(m, { ...o.tokens }, { option: o.id, label: o.label, stage: { width: W, height: H }, loop: S.loop, playing: S.playing, active: () => S.cur === o.id, sound: () => S.cur === o.id && !S.muted }) || {};
        live.push({ opt: o.id, inst, el: m });
      } catch (e) { m.textContent = 'Mount failed: ' + e.message; console.error(e); }
    }
  }
  return st;
}

function findTemplate(id) {
  return document.querySelector(`template[data-template="${cssEsc(String(id))}"]`)
    || document.querySelector(`template[data-option="${cssEsc(String(id))}"]`);
}

function mediaEl(m, measuring) {
  const wrap = document.createElement('div');
  wrap.className = 'rk-media-wrap rk-media-' + m.type;
  if (m.type === 'image') wrap.innerHTML = `<img src="${esc(m.src)}" alt="">`;
  else if (m.type === 'video') wrap.innerHTML = measuring ? '' : `<video src="${esc(m.src)}" playsinline muted ${S.loop ? 'loop' : ''} preload="auto"></video>`;
  else if (m.type === 'audio') wrap.innerHTML = `<div class="rk-audio"><b>${esc(m.title || '')}</b>${measuring ? '' : `<audio src="${esc(m.src)}" controls preload="auto" ${S.loop ? 'loop' : ''}></audio>`}</div>`;
  return wrap;
}

function tokenCss(d, v) {
  if (d.type === 'px') return v + 'px';
  if (d.type === 'bool') return v ? '1' : '0';
  if (d.type === 'text') return JSON.stringify(String(v));
  return String(v);
}
function applyTokens(sc, o) {
  for (const [k, d] of tokDefs()) sc.style.setProperty('--' + k, tokenCss(d, o.tokens[k]));
  for (const [k, d] of tokDefs()) if (d.type === 'bool') sc.classList.toggle('is-' + k, !!o.tokens[k]);
  // media bindings: data-rk-rate / data-rk-volume name a number token
  for (const el of $$('video,audio', sc)) {
    const rate = el.dataset.rkRate || o.media?.rate, vol = el.dataset.rkVolume || o.media?.volume;
    if (rate && rate in o.tokens) el.playbackRate = clamp(+o.tokens[rate], 0.1, 4);
    if (vol && vol in o.tokens) el.volume = clamp(+o.tokens[vol], 0, 1);
  }
}
function applyLayout(sc, o) {
  const L = o.layout || {};
  const order = Object.entries(L).filter(([, v]) => v.idx != null);
  for (const [part, v] of order) {
    const el = partEl(sc, part);
    if (!el?.parentElement) continue;
    const sibs = [...el.parentElement.children].filter((c) => c.dataset.part && c !== el);
    const at = clamp(v.idx, 0, sibs.length);
    if (at >= sibs.length) sibs[sibs.length - 1]?.after(el);
    else sibs[at].before(el);
  }
  for (const [part, v] of Object.entries(L)) {
    const el = partEl(sc, part);
    if (el) styleLayout(el, v);
  }
}
// Moves compose with the part's own translate and scale (e.g. translate:-50% for centering).
function splitTop(s) {
  const out = []; let depth = 0, cur = '';
  for (const ch of s.trim()) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (/\s/.test(ch) && !depth) { if (cur) out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
function styleLayout(el, v) {
  if (el.dataset.rkT0 === undefined) {
    const cs = getComputedStyle(el);
    el.dataset.rkT0 = cs.translate && cs.translate !== 'none' ? cs.translate : '';
    el.dataset.rkS0 = cs.scale && cs.scale !== 'none' ? cs.scale : '';
  }
  const t0 = splitTop(el.dataset.rkT0), x0 = t0[0] || '0px', y0 = t0[1] || '0px';
  el.style.translate = v.dx || v.dy ? `calc(${x0} + ${v.dx || 0}px) calc(${y0} + ${v.dy || 0}px)` : el.dataset.rkT0;
  const s0 = parseFloat(el.dataset.rkS0) || 1;
  el.style.scale = v.s && v.s !== 1 ? String(r2(s0 * v.s)) : el.dataset.rkS0;
  el.classList.toggle('rk-hide', !!v.hide);
}
const partEl = (sc, part) => sc.querySelector(`[data-part="${cssEsc(part)}"]`);

function fitAll() { $$('.rk-vp', els.stages).forEach(fit); }
function fit(vp) {
  const st = vp.firstElementChild;
  if (!st) return;
  const w = vp.clientWidth, h = vp.clientHeight;
  if (!w || !h) return;
  const s = Math.min(w / W, h / H);
  st.style.transform = `translate(${(w - W * s) / 2}px, ${(h - H * s) / 2}px) scale(${s})`;
  st.dataset.scale = s;
  drawMarks(st);
}

/* ---------- media and mounts ---------- */
function captureMedia() {
  const m = $('video,audio', els.stages);
  return m ? { t: m.currentTime, playing: !m.paused } : null;
}
function restoreMedia(state) {
  for (const m of $$('video,audio', els.stages)) {
    m.loop = S.loop;
    const go = () => {
      if (state) try { m.currentTime = Math.min(state.t, (m.duration || state.t + 1) - 0.01); } catch {}
      if (state ? state.playing : S.playing) m.play().catch(() => {});
    };
    if (m.readyState >= 1) go(); else m.addEventListener('loadedmetadata', go, { once: true });
  }
}
function destroyMounts() {
  while (live.length) { const l = live.pop(); try { l.inst.destroy?.(); } catch (e) { console.error(e); } }
}
function mediaAct(act) {
  const ms = $$('video,audio', els.stages);
  if (act === 'play') {
    S.playing = !S.playing;
    for (const m of ms) S.playing ? m.play().catch(() => {}) : m.pause();
    for (const l of live) try { S.playing ? l.inst.play?.() : l.inst.pause?.(); } catch {}
  } else if (act === 'restart') {
    S.playing = true;
    for (const m of ms) { m.currentTime = 0; m.play().catch(() => {}); }
    for (const l of live) try { l.inst.replay?.(); } catch (e) { console.error(e); }
  } else if (act === 'loop') {
    S.loop = !S.loop;
    for (const m of ms) m.loop = S.loop;
    for (const l of live) try { l.inst.loop?.(S.loop); } catch {}
  } else if (act === 'mute') {
    S.muted = !S.muted;
    for (const m of $$('audio', els.stages)) m.muted = S.muted;
  }
  renderTop();
}
const mediaTime = (st) => {
  const m = $('.rk-screen video,.rk-screen audio', st);
  if (m) return r2(m.currentTime);
  const l = live.find((x) => st.contains(x.el) && typeof x.inst.time === 'function');
  if (l) { const t = Number(l.inst.time()); return Number.isFinite(t) ? r2(t) : null; }
  return null;
};

/* ---------- pointer: move, marks ---------- */
function toStage(st, e) {
  const r = st.getBoundingClientRect(), s = +st.dataset.scale || 1;
  return { x: (e.clientX - r.left) / s, y: (e.clientY - r.top) / s };
}
function partsIn(sc) {
  const base = sc.getBoundingClientRect(), st = sc.closest('.rk-stage'), s = +(st?.dataset.scale) || 1;
  return $$('[data-part]', sc).map((el) => {
    const r = el.getBoundingClientRect();
    return { name: el.dataset.part, label: el.dataset.label || '', el, x: (r.left - base.left) / s, y: (r.top - base.top) / s, w: r.width / s, h: r.height / s };
  });
}
function partAt(parts, x, y) {
  let best = null;
  for (const p of parts) if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h && (!best || p.w * p.h < best.w * best.h)) best = p;
  return best;
}

function bindStage(st, o) {
  const svg = $('.rk-marks', st);
  let drag = null;
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || S.tool === 'look') return;
    e.preventDefault();
    popClose();
    if (o.id !== S.cur) { S.cur = o.id; renderTop(); renderPanel(); $$('.rk-frame', els.stages).forEach((f) => f.classList.toggle('rk-on', f.dataset.opt === o.id)); }
    const p = toStage(st, e), sc = $('.rk-screen', st);
    if (S.tool === 'move') {
      const all = partsIn(sc);
      let hit = partAt(all, p.x, p.y);
      if (hit && S.sel?.opt === o.id && S.sel.part === hit.name && !e.shiftKey) {
        const up = hit.el.parentElement?.closest('[data-part]');
        if (up && sc.contains(up)) hit = all.find((x) => x.el === up) || hit;
      }
      S.sel = hit ? { opt: o.id, part: hit.name } : null;
      renderPanel(); drawMarks(st);
      if (!hit) return;
      const L = (o.layout[hit.name] ||= {});
      drag = { kind: 'move', p0: p, dx: L.dx || 0, dy: L.dy || 0, el: hit.el, L, moved: false };
    } else if (S.tool === 'erase') {
      const m = nearestMark(o.id, p, 24 / (+st.dataset.scale || 1));
      if (m) { pushUndo(); S.marks = S.marks.filter((x) => x !== m); drawMarks(st); renderPanel(); changed(); }
      return;
    } else if (S.tool === 'pin') {
      addMark(o, st, { kind: 'pin', x: p.x, y: p.y }, e);
      return;
    } else {
      drag = { kind: S.tool, p0: p, pts: [[Math.round(p.x), Math.round(p.y)]], p1: p };
    }
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) {
      if (S.tool === 'move') hoverPart(st, toStage(st, e));
      return;
    }
    const p = toStage(st, e);
    if (drag.kind === 'move') {
      if (!drag.moved) { pushUndo(); drag.moved = true; }
      let dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      drag.L.dx = Math.round(drag.dx + dx); drag.L.dy = Math.round(drag.dy + dy);
      styleLayout(drag.el, drag.L);
      drawMarks(st);
    } else {
      drag.p1 = p;
      if (drag.kind === 'pen') {
        const l = drag.pts[drag.pts.length - 1];
        if (Math.hypot(p.x - l[0], p.y - l[1]) > 4 / (+st.dataset.scale || 1)) drag.pts.push([Math.round(p.x), Math.round(p.y)]);
      }
      drawMarks(st, drag);
    }
  });
  const end = (e) => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.kind === 'move') {
      if (d.moved) { cleanLayout(o); changed(); renderPanel(); }
      drawMarks(st);
      return;
    }
    const a = d.p0, b = d.p1, dist = Math.hypot(b.x - a.x, b.y - a.y);
    let m;
    if (d.kind === 'pen') { if (d.pts.length < 2) return drawMarks(st); m = { kind: 'pen', pts: simplify(d.pts, 2) }; }
    else if (d.kind === 'arrow') { if (dist < 12) return drawMarks(st); m = { kind: 'arrow', x1: a.x, y1: a.y, x2: b.x, y2: b.y }; }
    else {
      const sz = 60;
      m = dist < 10
        ? { kind: d.kind, x: a.x - sz, y: a.y - sz, w: sz * 2, h: sz * 2 }
        : { kind: d.kind, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
    }
    addMark(o, st, m, e);
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', () => { drag = null; drawMarks(st); });
}

function hoverPart(st, p) {
  const hit = partAt(partsIn($('.rk-screen', st)), p.x, p.y);
  const name = hit?.name || null;
  if (st._hover !== name) { st._hover = name; drawMarks(st); }
}

function addMark(o, st, m, e) {
  pushUndo();
  for (const k of ['x', 'y', 'w', 'h', 'x1', 'y1', 'x2', 'y2']) if (m[k] != null) m[k] = Math.round(m[k]);
  Object.assign(m, { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), opt: o.id, color: S.color, label: '', t: mediaTime(st) });
  S.marks.push(m);
  drawMarks(st);
  renderPanel();
  changed();
  if (m.kind !== 'pen') popOpen(m, e.clientX, e.clientY);
}

function nearestMark(optId, p, tol) {
  let best = null, bd = tol;
  for (const m of S.marks) {
    if (m.opt !== optId) continue;
    const d = markDist(m, p);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1;
  const t = clamp(((p.x - a[0]) * dx + (p.y - a[1]) * dy) / l, 0, 1);
  return Math.hypot(p.x - (a[0] + t * dx), p.y - (a[1] + t * dy));
}
function markDist(m, p) {
  if (m.kind === 'pin') return Math.hypot(p.x - m.x, p.y - m.y);
  if (m.kind === 'pen') { let d = 1e9; for (let i = 1; i < m.pts.length; i++) d = Math.min(d, segDist(p, m.pts[i - 1], m.pts[i])); return d; }
  if (m.kind === 'arrow') return segDist(p, [m.x1, m.y1], [m.x2, m.y2]);
  const cx = m.x + m.w / 2, cy = m.y + m.h / 2;
  if (m.kind === 'circle') { const k = Math.hypot((p.x - cx) / (m.w / 2 || 1), (p.y - cy) / (m.h / 2 || 1)); return Math.abs(k - 1) * Math.min(m.w, m.h) / 2; }
  return Math.min(segDist(p, [m.x, m.y], [m.x + m.w, m.y + m.h]), segDist(p, [m.x + m.w, m.y], [m.x, m.y + m.h]));
}
function simplify(pts, tol) { // Ramer-Douglas-Peucker
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let idx = -1, md = tol;
    for (let i = a + 1; i < b; i++) { const d = segDist({ x: pts[i][0], y: pts[i][1] }, pts[a], pts[b]); if (d > md) { md = d; idx = i; } }
    if (idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const markNo = (m) => S.marks.filter((x) => x.opt === m.opt).indexOf(m) + 1;
function drawMarks(st, temp) {
  const svg = $('.rk-marks', st);
  if (!svg) return;
  const optId = $('.rk-screen', st).dataset.option;
  const s = +st.dataset.scale || 1, k = 1 / s;
  let out = '';
  if (S.tool === 'move') {
    const sc = $('.rk-screen', st);
    for (const p of partsIn(sc)) {
      const sel = S.sel?.opt === optId && S.sel.part === p.name, hov = st._hover === p.name;
      out += `<rect class="rk-part${sel ? ' rk-sel' : ''}${hov ? ' rk-hov' : ''}" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}"/>`;
      if (sel || hov) out += `<text class="rk-plabel" x="${p.x}" y="${p.y - 6 * k}" font-size="${12 * k}">${esc(p.label || p.name)}</text>`;
    }
  }
  if (S.showMarks) for (const m of S.marks) if (m.opt === optId) out += markSvg(m, k, markNo(m));
  if (temp) out += markSvg({ ...tempMark(temp), color: S.color }, k, 0);
  svg.innerHTML = out;
}
function tempMark(d) {
  const a = d.p0, b = d.p1;
  if (d.kind === 'pen') return { kind: 'pen', pts: d.pts };
  if (d.kind === 'arrow') return { kind: 'arrow', x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  return { kind: d.kind, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}
function markSvg(m, k, n) {
  const c = esc(m.color), sw = `stroke="${c}" stroke-width="${4 * k}"`;
  let shape = '', lx = 0, ly = 0;
  if (m.kind === 'pin') {
    const r = 13 * k;
    shape = `<path d="M${m.x} ${m.y} l${-r * 0.6} ${-r * 1.3} a${r} ${r} 0 1 1 ${r * 1.2} 0 z" fill="${c}" stroke="#fff" stroke-width="${1.5 * k}"/>`;
    if (n) shape += `<text x="${m.x}" y="${m.y - r * 1.75}" font-size="${12 * k}" class="rk-num">${n}</text>`;
    lx = m.x + r; ly = m.y - r * 2.2;
  } else if (m.kind === 'pen') {
    shape = `<polyline points="${m.pts.map((p) => p.join(',')).join(' ')}" fill="none" ${sw}/>`;
    lx = m.pts[0][0]; ly = m.pts[0][1];
  } else if (m.kind === 'arrow') {
    const ang = Math.atan2(m.y2 - m.y1, m.x2 - m.x1), L = 22 * k;
    const h1 = [m.x2 - L * Math.cos(ang - 0.45), m.y2 - L * Math.sin(ang - 0.45)], h2 = [m.x2 - L * Math.cos(ang + 0.45), m.y2 - L * Math.sin(ang + 0.45)];
    shape = `<path d="M${m.x1} ${m.y1}L${m.x2} ${m.y2}M${h1}L${m.x2} ${m.y2}L${h2}" fill="none" ${sw}/>`;
    lx = m.x1; ly = m.y1;
  } else if (m.kind === 'circle') {
    shape = `<ellipse cx="${m.x + m.w / 2}" cy="${m.y + m.h / 2}" rx="${m.w / 2}" ry="${m.h / 2}" fill="none" ${sw}/>`;
    lx = m.x + m.w * 0.85; ly = m.y + m.h * 0.1;
  } else if (m.kind === 'cross') {
    shape = `<path d="M${m.x} ${m.y}L${m.x + m.w} ${m.y + m.h}M${m.x + m.w} ${m.y}L${m.x} ${m.y + m.h}" fill="none" ${sw}/>`;
    lx = m.x + m.w; ly = m.y;
  }
  let tag = '';
  if (n && m.kind !== 'pin') tag = `<circle cx="${lx}" cy="${ly}" r="${11 * k}" fill="${c}"/><text x="${lx}" y="${ly}" font-size="${12 * k}" class="rk-num">${n}</text>`;
  const lab = m.label ? `<text x="${lx + 16 * k}" y="${ly + 4 * k}" font-size="${14 * k}" class="rk-mlabel" stroke-width="${4 * k}">${esc(m.label.length > 60 ? m.label.slice(0, 58) + '…' : m.label)}</text>` : '';
  return `<g class="rk-mark" data-id="${esc(m.id || '')}">${shape}${tag}${lab}</g>`;
}

/* ---------- label popover ---------- */
let popMark = null;
function popOpen(m, x, y) {
  popMark = m;
  const f = els.pop, inp = $('input', f);
  inp.value = m.label || '';
  inp.placeholder = m.kind === 'pin' ? 'Your comment, Enter to save' : 'Optional note, Enter to save';
  f.hidden = false;
  const r = f.getBoundingClientRect();
  f.style.left = clamp(x + 12, 8, innerWidth - r.width - 8) + 'px';
  f.style.top = clamp(y + 12, 8, innerHeight - r.height - 8) + 'px';
  setTimeout(() => inp.focus(), 0);
}
function popCommit() {
  if (!popMark) return popClose();
  const v = $('input', els.pop).value.trim();
  if (v !== popMark.label) { popMark.label = v; changed(); }
  popClose();
  redrawAll(); renderPanel();
}
function popClose(discard) {
  const v = $('input', els.pop).value.trim();
  if (popMark && !discard && v && v !== popMark.label) { popMark.label = v; changed(); redrawAll(); renderPanel(); }
  els.pop.hidden = true; popMark = null;
}
const redrawAll = () => $$('.rk-stage', els.stages).forEach((st) => drawMarks(st));

/* ---------- panel ---------- */
function renderPanel() {
  $$('[data-panel]', els.panel).forEach((b) => b.setAttribute('aria-selected', b.dataset.panel === S.panel));
  const o = opt(S.cur);
  const active = document.activeElement;
  const keep = active && els.pbody.contains(active) ? { id: active.dataset.k || active.dataset.note, s: active.selectionStart } : null;
  els.pbody.innerHTML = S.panel === 'tweak' ? tweakPanel(o) : feedbackPanel(o);
  if (keep?.id) {
    const el = els.pbody.querySelector(`[data-k="${cssEsc(keep.id)}"],[data-note="${cssEsc(keep.id)}"]`);
    if (el && el.tagName !== 'SELECT' && el.type !== 'range' && el.type !== 'color') { el.focus(); try { el.setSelectionRange(keep.s, keep.s); } catch {} }
  }
  renderSendState();
}

function tweakPanel(o) {
  const groups = {};
  for (const [k, d] of tokDefs()) (groups[d.group] ||= []).push([k, d]);
  let html = `<div class="rk-sec rk-about"><h3>${esc(o.label)}${o.from ? ` <small>from ${esc(opt(o.from)?.label || o.from)}</small>` : ''}</h3>`;
  if (o.mine) html += `<label class="rk-row"><span>Name</span><input data-act-input="rename" value="${esc(o.label)}" maxlength="40"></label>`;
  if (o.summary) html += `<p>${esc(o.summary)}</p>`;
  html += `</div>`;
  for (const [g, list] of Object.entries(groups)) {
    const others = S.opts.filter((x) => x.id !== o.id);
    html += `<div class="rk-sec"><h4>${esc(g)}</h4>`;
    for (const [k, d] of list) html += tokenRow(o, k, d);
    if (others.length) html += `<div class="rk-borrow"><span>Use ${esc(g.toLowerCase())} from</span>${others.map((x) => `<button class="rk-chip" data-borrow="${esc(x.id)}" data-group="${esc(g)}">${esc(x.label)}</button>`).join('')}</div>`;
    html += `</div>`;
  }
  const parts = templateParts(o);
  if (parts.length) {
    html += `<div class="rk-sec"><h4>Layout</h4>`;
    const sel = S.sel?.opt === o.id ? S.sel.part : null;
    if (!sel) html += `<p class="rk-hint">Pick the move tool (V), then drag any outlined part. Shift locks the direction, arrow keys nudge.</p>`;
    else {
      const L = o.layout[sel] || {};
      html += `<p class="rk-selname">${esc(parts.find((p) => p.name === sel)?.label || sel)} <small class="rk-hint">click again to select its group</small></p>
      <label class="rk-row"><span>Left / right</span><input type="number" data-lay="dx" value="${L.dx || 0}" step="1"></label>
      <label class="rk-row"><span>Up / down</span><input type="number" data-lay="dy" value="${L.dy || 0}" step="1"></label>
      <label class="rk-row"><span>Scale</span><input type="range" data-lay="s" min="0.3" max="2.5" step="0.05" value="${L.s || 1}"><output>${r2(L.s || 1)}</output></label>
      <div class="rk-btns"><button class="rk-btn" data-lay-act="hide">${L.hide ? 'Show' : 'Hide'}</button><button class="rk-btn" data-lay-act="earlier" title="Move before the previous sibling">Earlier</button><button class="rk-btn" data-lay-act="later" title="Move after the next sibling">Later</button><button class="rk-btn" data-lay-act="reset">Reset</button></div>`;
    }
    const edited = Object.keys(o.layout);
    if (edited.length) html += `<ul class="rk-list">${edited.map((p) => `<li><button class="rk-link" data-selpart="${esc(p)}">${esc(parts.find((x) => x.name === p)?.label || p)}</button><span>${esc(layoutWords(o.layout[p]))}</span></li>`).join('')}</ul>`;
    html += `</div>`;
  }
  html += `<div class="rk-sec"><h4>Versions</h4><div class="rk-btns">
    <button class="rk-btn" data-act="dup">${ico('plus')}Make my version</button>
    ${isEdited(o) ? `<button class="rk-btn" data-act="reset-opt">Reset ${esc(o.label)}</button>` : ''}
    ${o.mine ? `<button class="rk-btn rk-danger" data-act="del-opt">Delete</button>` : ''}</div>
    <p class="rk-hint">Your version starts as a copy of ${esc(o.label)} with your tweaks, so you can compare it against the others.</p></div>`;
  if (caps.sample) html += `<div class="rk-sec"><h4>Ask Claude for a variant</h4><form class="rk-ask" data-form="ask"><input placeholder="Warmer, higher contrast, less clutter…" maxlength="300" data-ask><button class="rk-btn">${ico('spark')}Make it</button></form><p class="rk-hint">Starts from ${esc(o.label)} and only changes the values above.</p></div>`;
  return html;
}

function tokenRow(o, k, d) {
  const v = o.tokens[k], ch = !same(v, o.base[k]);
  const reset = ch ? `<button class="rk-reset" data-reset="${esc(k)}" title="Back to ${esc(String(o.base[k]))}">↺</button>` : '<i></i>';
  let ctl = '';
  if (d.type === 'color') {
    const hex = String(v).slice(0, 7), a = alphaOf(v);
    ctl = `<input type="color" data-k="${esc(k)}" value="${esc(hex)}"><input class="rk-hex" data-k="${esc(k)}" data-hex value="${esc(v)}" maxlength="9" spellcheck="false">`
      + (d.alpha ? `<input type="range" data-k="${esc(k)}" data-alpha min="0" max="255" value="${a}" title="Opacity">` : '');
  } else if (d.type === 'px' || d.type === 'number') {
    const min = d.min ?? 0, max = d.max ?? (d.type === 'px' ? 100 : 2), step = d.step ?? (d.type === 'px' ? 1 : 0.05);
    ctl = `<input type="range" data-k="${esc(k)}" min="${min}" max="${max}" step="${step}" value="${esc(v)}"><input type="number" class="rk-num-in" data-k="${esc(k)}" min="${min}" max="${max}" step="${step}" value="${esc(v)}">`;
  } else if (d.type === 'select') {
    ctl = `<select data-k="${esc(k)}">${(d.options || []).map((x) => { const val = typeof x === 'object' ? x.value : x, lab = typeof x === 'object' ? x.label : x; return `<option value="${esc(val)}" ${same(val, v) ? 'selected' : ''}>${esc(lab)}</option>`; }).join('')}</select>`;
  } else if (d.type === 'bool') {
    ctl = `<input type="checkbox" data-k="${esc(k)}" ${v ? 'checked' : ''}>`;
  } else {
    ctl = `<input data-k="${esc(k)}" value="${esc(v)}">`;
  }
  return `<div class="rk-row rk-tok${ch ? ' rk-changed' : ''}" title="${esc(d.hint || k)}"><span>${esc(d.label)}</span><div class="rk-ctl">${ctl}</div>${reset}</div>`;
}
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const alphaOf = (v) => (/^#[0-9a-f]{8}$/i.test(v) ? parseInt(v.slice(7), 16) : 255);

function feedbackPanel(o) {
  const stars = (id) => [1, 2, 3, 4, 5].map((n) => `<button class="rk-star" data-rate="${esc(id)}" data-n="${n}" aria-label="${n} stars" aria-pressed="${(S.ratings[id] || 0) >= n}">★</button>`).join('');
  let html = `<div class="rk-sec"><h4>Which way should we go?</h4><ul class="rk-rate">`;
  for (const x of S.opts) html += `<li${x.id === S.cur ? ' class="rk-cur"' : ''}><label><input type="radio" name="rk-pick" data-pick="${esc(x.id)}" ${S.pick === x.id ? 'checked' : ''}><span>${esc(x.label)}</span></label><span class="rk-stars">${stars(x.id)}</span></li>`;
  html += `</ul><p class="rk-hint">Stars say how close each one is. The pick is the one to build on.</p></div>`;
  const micBtn = (t) => (caps.dictation ? `<button class="rk-mic" data-mic="${t}" title="Dictate" aria-label="Dictate">${ico('mic')}</button>` : '');
  html += `<div class="rk-sec"><h4>Notes on ${esc(o.label)}</h4><div class="rk-ta"><textarea data-note="${esc(o.id)}" rows="3" placeholder="What works, what doesn't, what to try">${esc(S.notes[o.id] || '')}</textarea>${micBtn(o.id)}</div></div>`;
  const ms = S.marks.filter((m) => m.opt === o.id);
  html += `<div class="rk-sec"><h4>Marks on ${esc(o.label)}</h4>`;
  html += ms.length
    ? `<ol class="rk-marklist">${ms.map((m, i) => `<li><i style="background:${esc(m.color)}"></i><b>${i + 1}</b><span>${esc(m.kind)}${m.t != null ? ` at ${m.t}s` : ''}</span><input data-mlabel="${esc(m.id)}" value="${esc(m.label)}" placeholder="Add a note" maxlength="300"><button class="rk-x" data-mdel="${esc(m.id)}" aria-label="Delete mark">×</button></li>`).join('')}</ol>`
    : `<p class="rk-hint">Use the pin, pen, circle, arrow or cross on the left. Red means a problem, amber a change, green keep, blue an idea.</p>`;
  html += `</div><div class="rk-sec"><h4>Overall</h4><div class="rk-ta"><textarea data-note="*" rows="3" placeholder="Anything about the whole question">${esc(S.overall)}</textarea>${micBtn('*')}</div></div>`;
  html += `<div class="rk-sec rk-out"><div class="rk-btns"><button class="rk-btn rk-primary" data-act="send">${ico('send')}Send to agent</button><button class="rk-btn" data-act="copy">${ico('copy')}Copy feedback</button></div>
    <p class="rk-hint">Send saves it where Claude can read it. Copy gives a short text to paste into any agent's chat.</p>
    <details><summary>Preview what the agent gets</summary><pre class="rk-digest"></pre></details></div>`;
  queueMicrotask(() => {
    const det = $('.rk-out details', els.pbody);
    if (!det) return;
    const fill = () => { S.digestOpen = det.open; if (det.open) $('.rk-digest', det).textContent = digest(); };
    det.open = !!S.digestOpen; fill();
    det.addEventListener('toggle', fill);
  });
  return html;
}

function templateParts(o) {
  const t = findTemplate(o.template);
  return t ? $$('[data-part]', t.content).map((el) => ({ name: el.dataset.part, label: el.dataset.label || '' })) : [];
}
function isEdited(o) {
  return Object.keys(o.layout || {}).length > 0 || tokDefs().some(([k]) => !same(o.tokens[k], o.base[k]));
}
function cleanLayout(o) {
  for (const [p, v] of Object.entries(o.layout)) if (!v.dx && !v.dy && (!v.s || v.s === 1) && !v.hide && v.idx == null) delete o.layout[p];
}
function layoutWords(v) {
  const w = [];
  if (v.dx || v.dy) w.push(`moved ${v.dx >= 0 ? '+' : ''}${v.dx || 0}, ${v.dy >= 0 ? '+' : ''}${v.dy || 0}`);
  if (v.s && v.s !== 1) w.push(`scale ${r2(v.s)}`);
  if (v.hide) w.push('hidden');
  if (v.idx != null) w.push(`order ${v.idx + 1}`);
  return w.join(', ');
}

/* ---------- panel events ---------- */
let tokEditing = null;
function setToken(o, k, v) {
  const d = cfg.tokens[k];
  if (tokEditing !== k) { pushUndo(); tokEditing = k; }
  if (d.type === 'px' || d.type === 'number') v = clamp(+v, d.min ?? -1e9, d.max ?? 1e9);
  if (d.type === 'bool') v = !!v;
  o.tokens[k] = v;
  updateTokensLive(o);
  changed();
}
function updateTokensLive(o) {
  for (const sc of $$(`.rk-screen[data-option="${cssEsc(o.id)}"]`, els.stages)) applyTokens(sc, o);
  for (const l of live) if (l.opt === o.id) try { l.inst.update?.({ ...o.tokens }); } catch (e) { console.error(e); }
  requestAnimationFrame(redrawAll);
}
function onPanelInput(e) {
  const t = e.target, o = opt(S.cur);
  if (t.dataset.k) {
    const k = t.dataset.k, d = cfg.tokens[k];
    let v = t.type === 'checkbox' ? t.checked : t.value;
    if (d.type === 'color') {
      const cur = String(o.tokens[k]);
      if (t.dataset.alpha != null) v = cur.slice(0, 7) + (+v).toString(16).padStart(2, '0');
      else if (t.type === 'color') v = v + (cur.length === 9 ? cur.slice(7) : '');
      else if (!/^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) return;
    }
    setToken(o, k, v);
    // sync sibling controls without a re-render
    for (const s of $$(`[data-k="${cssEsc(k)}"]`, els.pbody)) {
      if (s === t) continue;
      if (d.type === 'color') s.value = s.dataset.alpha != null ? alphaOf(o.tokens[k]) : s.type === 'color' ? String(o.tokens[k]).slice(0, 7) : o.tokens[k];
      else if (s.type !== 'checkbox') s.value = o.tokens[k];
    }
    t.closest('.rk-tok')?.classList.toggle('rk-changed', !same(o.tokens[k], o.base[k]));
  } else if (t.dataset.lay) {
    const sel = S.sel; if (!sel) return;
    if (tokEditing !== 'lay:' + t.dataset.lay) { pushUndo(); tokEditing = 'lay:' + t.dataset.lay; }
    const L = (o.layout[sel.part] ||= {});
    L[t.dataset.lay] = +t.value;
    if (t.nextElementSibling?.tagName === 'OUTPUT') t.nextElementSibling.textContent = r2(+t.value);
    for (const sc of $$(`.rk-screen[data-option="${cssEsc(o.id)}"]`, els.stages)) { const el = partEl(sc, sel.part); if (el) styleLayout(el, L); }
    redrawAll(); changed();
  } else if (t.dataset.note != null) {
    if (t.dataset.note === '*') S.overall = t.value; else S.notes[t.dataset.note] = t.value;
    changed();
  } else if (t.dataset.mlabel) {
    const m = S.marks.find((x) => x.id === t.dataset.mlabel);
    if (m) { m.label = t.value; redrawAll(); changed(); }
  } else if (t.dataset.actInput === 'rename') {
    o.label = t.value.trim() || o.label; renderTop(); changed();
  }
}
function onPanelChange(e) {
  const t = e.target;
  tokEditing = null;
  if (t.dataset.pick) { S.pick = t.dataset.pick; renderTop(); changed(); }
  if (t.dataset.k || t.dataset.lay) { if (t.dataset.lay) cleanLayout(opt(S.cur)); renderPanel(); }
  if (t.dataset.actInput === 'rename') renderStages();
}

function onClick(e) {
  const fh = e.target.closest('.rk-fhead');
  if (fh) return selectOpt(fh.parentElement.dataset.opt);
  const b = e.target.closest('button');
  if (!b || !els.root.contains(b)) return;
  const d = b.dataset, o = opt(S.cur);
  if (d.opt && b.closest('.rk-tabs')) return selectOpt(d.opt);
  if (d.view) { S.view = d.view; renderTop(); renderStages(); changed(); return; }
  if (d.tool) return setTool(d.tool);
  if (d.color) { S.color = d.color; if (['look', 'move', 'erase'].includes(S.tool)) S.tool = 'pen'; renderTools(); redrawAll(); return; }
  if (d.panel) { S.panel = d.panel; renderPanel(); return; }
  if (d.reset) { pushUndo(); o.tokens[d.reset] = o.base[d.reset]; updateTokensLive(o); renderPanel(); changed(); return; }
  if (d.borrow) {
    const src = opt(d.borrow); pushUndo();
    for (const [k, def] of tokDefs()) if (def.group === d.group) o.tokens[k] = src.tokens[k];
    updateTokensLive(o); renderPanel(); changed(); toast(`${d.group} from ${src.label} applied to ${o.label}`); return;
  }
  if (d.layAct && S.sel) return layoutAct(o, S.sel.part, d.layAct);
  if (d.selpart) { S.sel = { opt: o.id, part: d.selpart }; setTool('move'); return; }
  if (d.rate) { const n = +d.n; S.ratings[d.rate] = S.ratings[d.rate] === n ? n - 1 : n; if (!S.ratings[d.rate]) delete S.ratings[d.rate]; renderPanel(); renderTop(); changed(); return; }
  if (d.mdel) { pushUndo(); S.marks = S.marks.filter((m) => m.id !== d.mdel); redrawAll(); renderPanel(); changed(); return; }
  if (d.mic) return dictate(b, d.mic);
  if (b.classList.contains('rk-mic') && b.closest('.rk-pop')) return dictate(b, 'pop');
  const act = d.act;
  if (!act) return;
  if (act === 'undo' || act === 'redo') return undo(act === 'redo');
  if (act === 'marks') { S.showMarks = !S.showMarks; renderTools(); redrawAll(); return; }
  if (act === 'backdrop') {
    if (S.backdrop) { URL.revokeObjectURL(S.backdrop.url); S.backdrop = null; renderTools(); renderStages(); return; }
    return els.file.click();
  }
  if (['play', 'restart', 'loop', 'mute'].includes(act)) return mediaAct(act);
  if (act === 'send') return send();
  if (act === 'copy') return copyDigest();
  if (act === 'dup') return duplicate(o);
  if (act === 'reset-opt') { pushUndo(); o.tokens = { ...o.base }; o.layout = {}; renderAll(); changed(); return; }
  if (act === 'del-opt') { pushUndo(); S.opts = S.opts.filter((x) => x !== o); S.marks = S.marks.filter((m) => m.opt !== o.id); if (S.pick === o.id) S.pick = null; S.cur = S.opts[0].id; renderAll(); changed(); }
}

function selectOpt(id) {
  if (!opt(id)) return;
  S.cur = id;
  if (S.cmp === id) S.cmp = S.opts.find((x) => x.id !== id)?.id;
  renderTop();
  if (S.view === 'grid') $$('.rk-frame', els.stages).forEach((f) => f.classList.toggle('rk-on', f.dataset.opt === id));
  else renderStages();
  renderPanel();
}
function setTool(t) {
  S.tool = t;
  if (t !== 'move') S.sel = null;
  renderTools(); redrawAll(); renderPanel();
}
function layoutAct(o, part, act) {
  pushUndo();
  const L = (o.layout[part] ||= {});
  if (act === 'hide') L.hide = !L.hide;
  else if (act === 'reset') delete o.layout[part];
  else {
    const sc = $(`.rk-screen[data-option="${cssEsc(o.id)}"]`, els.stages);
    const el = sc && partEl(sc, part);
    if (el?.parentElement) {
      const sibs = [...el.parentElement.children].filter((c) => c.dataset.part);
      const i = sibs.indexOf(el);
      L.idx = clamp(i + (act === 'earlier' ? -1 : 1), 0, sibs.length - 1);
    }
  }
  cleanLayout(o);
  renderStages(); renderPanel(); changed();
}
function duplicate(src) {
  pushUndo();
  S.seq = (S.seq || 0) + 1;
  const o = { ...clone(src), id: `mine-${S.seq}`, label: `My version ${S.seq}`, mine: true, from: src.from || src.id, summary: '' };
  if (!src.mine) o.base = { ...src.base };
  S.opts.push(o);
  S.cur = o.id;
  renderAll(); changed();
  toast(`${o.label} starts from ${src.label}. Tweak away.`);
}

/* ---------- keyboard ---------- */
function bindKeys() {
  const typing = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  addEventListener('keydown', (e) => {
    if (typing(e.target)) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); return undo(e.shiftKey); }
    if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); return undo(true); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[1-9]$/.test(e.key) && S.opts[+e.key - 1]) return selectOpt(S.opts[+e.key - 1].id);
    if (e.key === ' ' && S.view === 'single' && S.cur !== baseline().id) {
      e.preventDefault();
      if (!S.flash) { S.flash = true; renderStages(); }
      return;
    }
    const tool = TOOLS.find((t) => t[2] === k);
    if (tool) return setTool(tool[0]);
    if (k === 'g') { S.view = S.view === 'grid' ? 'single' : 'grid'; renderTop(); renderStages(); return; }
    if (k === 's') { S.view = S.view === 'side' ? 'single' : 'side'; renderTop(); renderStages(); return; }
    if (k === 'm') { S.showMarks = !S.showMarks; renderTools(); redrawAll(); return; }
    if (k === 'r') return mediaAct('restart');
    if (k === 'escape') { S.sel = null; redrawAll(); renderPanel(); return; }
    if (S.tool === 'move' && S.sel && e.key.startsWith('Arrow')) {
      e.preventDefault();
      const o = opt(S.sel.opt), L = (o.layout[S.sel.part] ||= {}), n = e.shiftKey ? 10 : 1;
      if (tokEditing !== 'nudge') { pushUndo(); tokEditing = 'nudge'; }
      if (e.key === 'ArrowLeft') L.dx = (L.dx || 0) - n;
      if (e.key === 'ArrowRight') L.dx = (L.dx || 0) + n;
      if (e.key === 'ArrowUp') L.dy = (L.dy || 0) - n;
      if (e.key === 'ArrowDown') L.dy = (L.dy || 0) + n;
      for (const sc of $$(`.rk-screen[data-option="${cssEsc(o.id)}"]`, els.stages)) { const el = partEl(sc, S.sel.part); if (el) styleLayout(el, L); }
      cleanLayout(o); redrawAll(); changed();
    }
  });
  addEventListener('keyup', (e) => {
    if (e.key === ' ' && S.flash) { S.flash = false; renderStages(); }
    if (e.key.startsWith('Arrow') && tokEditing === 'nudge') { tokEditing = null; renderPanel(); }
  });
  addEventListener('blur', () => { if (S.flash) { S.flash = false; renderStages(); } });
}

/* ---------- capabilities ---------- */
async function connect() {
  if (!window.claude?.use) return;
  const use = (n) => window.claude.use(n).catch(() => null);
  use('dictation').then((d) => { caps.dictation = d; if (d) { setupDictation(d); renderPanel(); $('.rk-pop .rk-mic', els.root).hidden = false; } });
  use('sample').then((s) => { caps.sample = s; if (s) { renderPanel(); bindAsk(); } });
  const [db, user] = await Promise.all([use('db'), use('user')]);
  caps.user = user;
  caps.uid = user ? await user.id().catch(() => null) : null;
  caps.db = db;
  if (!db) return;
  try {
    const snap = await withTimeout(db.doc(docPath()).get(), 10000);
    if (snap?.exists) {
      const data = snap.data();
      const local = tryLS(() => JSON.parse(localStorage.getItem(KEY)));
      if (data.state && (!local || (data.state.at || 0) > (local.at || 0))) { restore(clone(data.state)); renderAll(); }
      lastSent = data.status === 'sent' ? data.sentAt : null;
    }
  } catch (e) { console.warn('review kit: could not read saved feedback', e); }
  try {
    db.doc(`agent/${cfg.review}`).onSnapshot((snap) => {
      if (!snap.exists) return;
      const m = snap.data();
      if (!m || !m.message) return;
      els.banner.hidden = false;
      els.banner.textContent = '';
      const b = document.createElement('b'); b.textContent = 'From your agent: ';
      const sp = document.createElement('span'); sp.textContent = String(m.message);
      const x = document.createElement('button'); x.textContent = '×'; x.className = 'rk-x'; x.setAttribute('aria-label', 'Hide');
      x.onclick = () => { els.banner.hidden = true; };
      els.banner.append(b, sp, x);
    }, () => {});
  } catch {}
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const docPath = () => `feedback/${cfg.review}-r${cfg.round}-${(caps.uid || 'anon').replace(/[^\w-]/g, '').slice(0, 24) || 'anon'}`;

async function saveDb(status) {
  if (!caps.db) return false;
  if (status === 'draft' && !dirty) return true;
  if (dbBusy) { dbAgain = status; return true; }
  dbBusy = true;
  try {
    const doc = feedback(status);
    if (status === 'draft' && lastSent) { doc.status = 'sent-then-edited'; doc.sentAt = lastSent; }
    await withTimeout(caps.db.doc(docPath()).set(doc), 15000);
    dirty = false;
    return true;
  } catch (e) {
    console.warn('review kit: save failed', e);
    return false;
  } finally {
    dbBusy = false;
    if (dbAgain) { const s = dbAgain; dbAgain = false; saveDb(s); }
  }
}

async function send() {
  if (!caps.db) {
    await copyDigest(true);
    return;
  }
  els.send.disabled = true;
  toast('Sending…');
  dirty = true;
  const sentAt = new Date().toISOString();
  lastSent = null;
  const ok = await saveDbSent(sentAt);
  els.send.disabled = false;
  if (ok) { lastSent = sentAt; toast(`Sent. Tell your agent "feedback is in" (review ${cfg.review}, round ${cfg.round}).`, 6000); }
  else { toast('Could not save it for the agent. Use Copy feedback and paste it in your chat instead.', 7000); }
}
async function saveDbSent(sentAt) {
  try {
    const doc = feedback('sent');
    doc.sentAt = sentAt;
    await withTimeout(caps.db.doc(docPath()).set(doc), 15000);
    dirty = false;
    return true;
  } catch (e) { console.warn(e); return false; }
}

async function copyDigest(fromSend) {
  const text = digest();
  try {
    await navigator.clipboard.writeText(text);
    toast(fromSend ? 'This page cannot reach the agent here, so the feedback is copied. Paste it in your chat.' : 'Feedback copied. Paste it in any agent chat.', 6000);
  } catch {
    S.panel = 'feedback'; renderPanel();
    S.digestOpen = true; renderPanel();
    const pre = $('.rk-digest', els.pbody);
    if (pre) pre.textContent = text;
    if (pre) { const r = document.createRange(); r.selectNodeContents(pre); getSelection().removeAllRanges(); getSelection().addRange(r); }
    toast('Copy was blocked. The text is selected below: press Ctrl+C or Cmd+C.', 6000);
  }
}

/* ---------- dictation ---------- */
let dictTarget = null;
function setupDictation(d) {
  d.onFinal?.(({ text }) => {
    if (!dictTarget || !text) return;
    if (dictTarget === 'pop') { const i = $('input', els.pop); i.value = (i.value ? i.value + ' ' : '') + text; return; }
    const ta = $(`[data-note="${cssEsc(dictTarget)}"]`, els.pbody);
    const cur = dictTarget === '*' ? S.overall : S.notes[dictTarget] || '';
    const v = (cur ? cur.replace(/\s*$/, ' ') : '') + text;
    if (dictTarget === '*') S.overall = v; else S.notes[dictTarget] = v;
    if (ta) ta.value = v;
    changed();
  });
  d.onState?.(({ state }) => {
    $$('.rk-mic', els.root).forEach((b) => b.classList.toggle('rk-live', state === 'listening' && (b.dataset.mic || 'pop') === dictTarget));
    if (state !== 'listening') dictTarget = null;
  });
}
function dictate(btn, target) {
  const d = caps.dictation;
  if (!d) return;
  if (dictTarget === target) { d.stop().catch(() => {}); return; }
  dictTarget = target;
  d.start().catch((err) => { dictTarget = null; if (err?.code === 'not_granted') { caps.dictation = null; renderPanel(); } });
}

/* ---------- Claude variants ---------- */
function bindAsk() {
  els.pbody.addEventListener('submit', async (e) => {
    if (e.target.dataset.form !== 'ask') return;
    e.preventDefault();
    const inp = $('[data-ask]', e.target), want = inp.value.trim(), src = opt(S.cur);
    if (!want || !caps.sample) return;
    const btn = $('button', e.target);
    btn.disabled = true; btn.textContent = 'Thinking…';
    const defs = Object.fromEntries(tokDefs().map(([k, d]) => [k, { type: d.type, label: d.label, min: d.min, max: d.max, options: d.options, hint: d.hint }]));
    const prompt = `You adjust design tokens for one option in a game dev review.\nQuestion: ${cfg.question || cfg.title}\nOption: ${src.label}. ${src.summary || ''}\nToken definitions: ${JSON.stringify(defs)}\nCurrent values: ${JSON.stringify(src.tokens)}\nRequest: ${want}\nReply with JSON only: {"label": "2 to 4 word name", "why": "one sentence", "tokens": {name: value}}. Use only the defined token names and change only what the request needs. Colors are #rrggbb or #rrggbbaa. Numbers stay within min and max. Select values come from options.`;
    try {
      const res = await caps.sample.json(prompt, { modelTier: 'quick' });
      const t = (res && res.tokens) || {};
      pushUndo();
      S.seq = (S.seq || 0) + 1;
      const o = { ...clone(src), id: `mine-${S.seq}`, label: String(res.label || 'Claude variant').slice(0, 40), mine: true, from: src.from || src.id, summary: String(res.why || want).slice(0, 200), byClaude: want };
      if (!src.mine) o.base = { ...src.base };
      for (const [k, v] of Object.entries(t)) {
        const d = cfg.tokens[k];
        if (!d) continue;
        if (d.type === 'color' && !/^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) continue;
        if ((d.type === 'px' || d.type === 'number') && !Number.isFinite(+v)) continue;
        if (d.type === 'select' && !(d.options || []).some((x) => same(typeof x === 'object' ? x.value : x, v))) continue;
        o.tokens[k] = d.type === 'px' || d.type === 'number' ? clamp(+v, d.min ?? -1e9, d.max ?? 1e9) : d.type === 'bool' ? !!v : v;
      }
      S.opts.push(o); S.cur = o.id; inp.value = '';
      renderAll(); changed();
      toast(`${o.label} added. Compare it with the others.`);
    } catch (err) {
      if (err?.code === 'not_granted') { caps.sample = null; renderPanel(); }
      toast(err?.code === 'rate_limited' ? 'Claude is busy. Try again in a minute.' : 'Could not make a variant just now.');
    } finally { btn.disabled = false; btn.innerHTML = ico('spark') + 'Make it'; }
  });
}

/* ---------- feedback output ---------- */
function measure(o) {
  const st = buildStage(o, true);
  els.measure.innerHTML = '';
  els.measure.append(st);
  const sc = $('.rk-screen', st);
  st.dataset.scale = 1;
  const parts = partsIn(sc).map(({ el, ...p }) => p);
  els.measure.innerHTML = '';
  return parts;
}
function region(x, y) {
  const fx = x / W, fy = y / H;
  const v = fy < 0.34 ? 'top' : fy > 0.66 ? 'bottom' : 'middle', h = fx < 0.34 ? 'left' : fx > 0.66 ? 'right' : 'center';
  return v === 'middle' && h === 'center' ? 'center' : `${v}-${h}`;
}
const pos = (x, y) => [r2(x / W), r2(y / H)];
function markMeaning(m, parts) {
  const names = (list) => [...new Set(list.filter(Boolean).map((p) => p.name))];
  let on = [], at, to;
  if (m.kind === 'pin') { on = names([partAt(parts, m.x, m.y)]); at = [m.x, m.y]; }
  else if (m.kind === 'arrow') {
    on = names([partAt(parts, m.x1, m.y1)]);
    const end = partAt(parts, m.x2, m.y2);
    to = end ? { part: end.name } : { region: region(m.x2, m.y2), at: pos(m.x2, m.y2) };
    at = [m.x1, m.y1];
  } else if (m.kind === 'pen') {
    const xs = m.pts.map((p) => p[0]), ys = m.pts.map((p) => p[1]);
    const bx = Math.min(...xs), by = Math.min(...ys), bw = Math.max(...xs) - bx, bh = Math.max(...ys) - by;
    const a = m.pts[0], z = m.pts[m.pts.length - 1];
    const closed = m.pts.length > 4 && Math.hypot(z[0] - a[0], z[1] - a[1]) < 0.25 * Math.hypot(bw, bh);
    on = closed ? names(parts.filter((p) => inBox(p, bx, by, bw, bh))) : names(m.pts.map((p) => partAt(parts, p[0], p[1])));
    if (closed && !on.length) on = names([partAt(parts, bx + bw / 2, by + bh / 2)]);
    at = [bx + bw / 2, by + bh / 2];
    if (closed) m = { ...m, loop: true };
  } else {
    const cx = m.x + m.w / 2, cy = m.y + m.h / 2;
    on = names(parts.filter((p) => inBox(p, m.x, m.y, m.w, m.h, m.kind === 'circle')));
    if (!on.length) on = names([partAt(parts, cx, cy)]);
    at = [cx, cy];
  }
  return { kind: m.loop ? 'loop' : m.kind, on: minimalParts(on, parts), region: region(at[0], at[1]), at: pos(at[0], at[1]), to, meaning: colorWord(m.color), label: m.label || '', t: m.t };
}
function inBox(p, x, y, w, h, ellipse) {
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
  if (p.w > w * 1.15 || p.h > h * 1.15) return false;
  if (ellipse) return ((cx - x - w / 2) / (w / 2 || 1)) ** 2 + ((cy - y - h / 2) / (h / 2 || 1)) ** 2 <= 1.05;
  return cx >= x && cx <= x + w && cy >= y && cy <= y + h;
}
function minimalParts(names, parts) { // drop children whose parent is also listed
  const byName = Object.fromEntries(parts.map((p) => [p.name, p]));
  return names.filter((n) => !names.some((o) => o !== n && contains(byName[o], byName[n])));
}
const contains = (a, b) => a && b && a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h && a.w * a.h > b.w * b.h;

function optionFeedback(o) {
  const tokens = {};
  for (const [k] of tokDefs()) if (!same(o.tokens[k], o.base[k])) tokens[k] = [o.base[k], o.tokens[k]];
  const needParts = Object.keys(o.layout).length || S.marks.some((m) => m.opt === o.id);
  const parts = needParts ? measure(o) : [];
  const byName = Object.fromEntries(parts.map((p) => [p.name, p]));
  const layout = {};
  for (const [p, v] of Object.entries(o.layout)) {
    const r = byName[p], e = {};
    if (v.dx || v.dy) e.moved = [v.dx || 0, v.dy || 0];
    if (v.s && v.s !== 1) e.scale = r2(v.s);
    if (v.hide) e.hidden = true;
    if (v.idx != null) e.order = v.idx + 1;
    if (r && !v.hide) { e.now = region(r.x + r.w / 2, r.y + r.h / 2); e.at = pos(r.x + r.w / 2, r.y + r.h / 2); e.box = [Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h)]; }
    layout[p] = e;
  }
  const marks = S.marks.filter((m) => m.opt === o.id).map((m, i) => ({ n: i + 1, ...markMeaning(m, parts) }));
  const f = { label: o.label };
  if (o.mine) f.from = o.from;
  if (o.byClaude) f.askedClaude = o.byClaude;
  if (S.ratings[o.id]) f.rating = S.ratings[o.id];
  if (S.notes[o.id]) f.note = S.notes[o.id];
  if (Object.keys(tokens).length) f.tokens = tokens;
  if (Object.keys(layout).length) f.layout = layout;
  if (marks.length) f.marks = marks;
  if (o.mine) f.values = { ...o.tokens };
  return f;
}
function feedback(status) {
  const options = {};
  for (const o of S.opts) {
    const f = optionFeedback(o);
    if (Object.keys(f).length > 1 || o.mine) options[o.id] = f;
  }
  const doc = {
    kit: 'betterartifacts/review-kit@' + VERSION, review: cfg.review, round: cfg.round, title: cfg.title, question: cfg.question || '',
    status, updatedAt: new Date().toISOString(), stage: [W, H], pick: S.pick, overall: S.overall, options,
  };
  doc.digest = digest(doc);
  doc.state = snapshot();
  return doc;
}

function digest(doc) {
  doc = doc || feedback('draft');
  const L = [];
  const lab = (id) => opt(id)?.label || id;
  L.push(`REVIEW ${doc.review} r${doc.round}: ${doc.title}`);
  if (doc.question) L.push(`Q: ${doc.question}`);
  const rates = S.opts.filter((o) => S.ratings[o.id]).map((o) => `${o.id}=${S.ratings[o.id]}`).join(' ');
  if (doc.pick || rates) L.push(`PICK ${doc.pick ? `${doc.pick} "${lab(doc.pick)}"` : 'none'}${rates ? ` | stars ${rates}/5` : ''}`);
  if (doc.overall) L.push(`OVERALL "${oneLine(doc.overall)}"`);
  for (const [id, f] of Object.entries(doc.options)) {
    if (!f.from && Object.keys(f).every((k) => k === 'label' || k === 'rating')) continue;
    L.push(`[${id}] "${f.label}"${f.from ? ` (my version, from ${f.from})` : ''}${f.askedClaude ? ` (Claude variant for "${oneLine(f.askedClaude)}")` : ''}`);
    if (f.note) L.push(`  note: "${oneLine(f.note)}"`);
    if (f.tokens) L.push(`  values: ${Object.entries(f.tokens).map(([k, [a, b]]) => `${k} ${fmtVal(a)}→${fmtVal(b)}`).join('; ')}`);
    if (f.layout) L.push(`  layout: ${Object.entries(f.layout).map(([p, e]) => `${p} ${[e.moved && `moved ${sgn(e.moved[0])},${sgn(e.moved[1])}px`, e.scale && `scale ${e.scale}`, e.hidden && 'hidden', e.order && `order ${e.order}`].filter(Boolean).join(' ')}${e.now ? ` → ${e.now} (${e.at})` : ''}`).join('; ')}`);
    for (const m of f.marks || []) {
      const what = { pin: 'pin', pen: 'stroke', loop: 'loop around', circle: 'circle', cross: 'cross out', arrow: 'arrow' }[m.kind] || m.kind;
      const on = m.on.length ? `[${m.on.join(', ')}]` : `${m.region} (${m.at})`;
      const to = m.to ? ` → ${m.to.part ? `[${m.to.part}]` : `${m.to.region} (${m.to.at})`}` : '';
      L.push(`  ${m.n}. ${m.meaning} ${what} ${on}${to}${m.label ? ` "${oneLine(m.label)}"` : ''}${m.t != null ? ` @${m.t}s` : ''}`);
    }
  }
  if (L.length <= 2) L.push('(no feedback yet)');
  return L.join('\n');
}
const oneLine = (s) => String(s).replace(/\s+/g, ' ').trim().slice(0, 600);
const fmtVal = (v) => (typeof v === 'number' ? r2(v) : String(v));
const sgn = (n) => (n >= 0 ? '+' : '') + n;

/* ---------- toast ---------- */
let toastT = 0;
function toast(msg, ms = 3000) {
  els.toast.textContent = msg;
  els.toast.classList.add('rk-show');
  clearTimeout(toastT);
  toastT = setTimeout(() => els.toast.classList.remove('rk-show'), ms);
}

/* ---------- styles ---------- */
function injectCSS() {
  const css = document.createElement('style');
  css.textContent = `
:root{color-scheme:light dark;--rk-bg:light-dark(#eef0f3,#111317);--rk-panel:light-dark(#fff,#1a1d23);--rk-ink:light-dark(#14171c,#e9ecf1);--rk-mute:light-dark(#5d6573,#9aa3b2);--rk-line:light-dark(#d9dde4,#2b3039);--rk-soft:light-dark(#f2f4f7,#22262e);--rk-acc:#5b5bf0;--rk-acc-ink:#fff;--rk-stage:light-dark(#d5d9e0,#08090b)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
html,body{margin:0;height:100%}
body{background:var(--rk-bg);color:var(--rk-ink);font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;overflow:hidden}
template{display:none}
.rk{display:grid;grid-template-rows:auto 1fr;height:100dvh}
.rk *{box-sizing:border-box;min-width:0}
.rk button{font:inherit;color:inherit}
.rk-i{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex:none}
claude-header.rk-top,.rk-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 12px;background:var(--rk-panel);border-bottom:1px solid var(--rk-line)}
.rk-title{display:grid;flex:1 1 200px;line-height:1.25}
.rk-title b{font-size:16px}.rk-title span{color:var(--rk-mute);font-size:13px}
.rk-tabs{display:flex;gap:4px;overflow-x:auto;flex:0 1 auto;scrollbar-width:thin}
.rk-tabs button{display:flex;align-items:center;gap:6px;padding:7px 11px;border:1px solid var(--rk-line);border-radius:9px;background:var(--rk-soft);cursor:pointer;white-space:nowrap;min-height:38px}
.rk-tabs button[aria-selected=true]{background:var(--rk-acc);color:var(--rk-acc-ink);border-color:var(--rk-acc)}
.rk-tabs kbd{font:11px/1 ui-monospace,monospace;opacity:.6}
.rk-tabs small{font-size:10px;letter-spacing:-1px;color:#f5b400}
.rk-tabs [aria-selected=true] small{color:#ffe08a}
.rk-pickdot{width:8px;height:8px;border-radius:50%;background:#34c759;box-shadow:0 0 0 2px var(--rk-panel)}
.rk-seg{display:flex;border:1px solid var(--rk-line);border-radius:9px;overflow:hidden;background:var(--rk-soft)}
.rk-seg button{border:0;background:none;padding:8px 10px;cursor:pointer;min-height:38px;display:flex;align-items:center;gap:6px}
.rk-seg button[aria-pressed=true],.rk-seg button[aria-selected=true]{background:var(--rk-panel);color:var(--rk-acc);box-shadow:inset 0 -2px 0 var(--rk-acc)}
.rk-cmp{display:flex;align-items:center;gap:6px;color:var(--rk-mute)}
.rk-cmp select,.rk select,.rk input,.rk textarea{font:inherit;color:var(--rk-ink);background:var(--rk-soft);border:1px solid var(--rk-line);border-radius:7px;padding:6px 8px}
.rk-btn{display:inline-flex;align-items:center;gap:6px;padding:8px 12px;min-height:36px;border-radius:9px;border:1px solid var(--rk-line);background:var(--rk-soft);cursor:pointer}
.rk-btn:hover{border-color:var(--rk-acc)}
.rk-primary{background:var(--rk-acc);border-color:var(--rk-acc);color:var(--rk-acc-ink)!important}
.rk-send{opacity:.75}.rk-send.rk-ready{opacity:1;box-shadow:0 0 0 3px color-mix(in srgb,var(--rk-acc) 25%,transparent)}
.rk-danger{color:#d93025!important}
.rk :focus-visible{outline:2px solid var(--rk-acc);outline-offset:2px}
.rk-body{display:grid;grid-template-columns:auto minmax(0,1fr) 320px;grid-template-rows:minmax(0,1fr);min-height:0}
.rk-tools{display:flex;flex-direction:column;gap:3px;padding:8px 6px;background:var(--rk-panel);border-right:1px solid var(--rk-line);overflow-y:auto}
.rk-tools button{width:40px;height:40px;display:grid;place-items:center;border:0;border-radius:9px;background:none;cursor:pointer}
.rk-tools button:hover{background:var(--rk-soft)}
.rk-tools button[aria-pressed=true]{background:var(--rk-acc);color:var(--rk-acc-ink)}
.rk-tools hr{width:70%;border:0;border-top:1px solid var(--rk-line);margin:4px auto}
.rk-tools .rk-sw::before{content:"";width:18px;height:18px;border-radius:50%;background:var(--c);box-shadow:0 0 0 2px var(--rk-panel)}
.rk-tools .rk-sw[aria-pressed=true]{background:var(--rk-soft)!important}
.rk-tools .rk-sw[aria-pressed=true]::before{box-shadow:0 0 0 2px var(--rk-panel),0 0 0 4px var(--c)}
.rk-stages{display:grid;gap:10px;padding:10px;min-height:0;overflow:auto;background:var(--rk-bg)}
.rk-v-single{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr)}
.rk-v-side{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:minmax(0,1fr)}
.rk-v-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));align-content:start}
.rk-frame{display:grid;grid-template-rows:auto minmax(0,1fr);min-height:0;border-radius:12px;background:var(--rk-panel);border:1px solid var(--rk-line);overflow:hidden}
.rk-frame.rk-on{border-color:var(--rk-acc);box-shadow:0 0 0 1px var(--rk-acc)}
.rk-fhead{display:flex;gap:8px;align-items:baseline;padding:6px 10px;font-size:13px;flex-wrap:wrap}
.rk-fhead span{color:var(--rk-mute);flex:1 1 300px}
.rk-fhead em{font-style:normal;color:var(--rk-mute);font-size:12px}
.rk-fhead .rk-flash{color:var(--rk-acc)}
.rk-v-grid .rk-fhead{cursor:pointer}
.rk-vp{position:relative;overflow:hidden;background:var(--rk-stage);min-height:120px}
.rk-v-grid .rk-vp{aspect-ratio:${W}/${H}}
.rk-stage{position:absolute;left:0;top:0;transform-origin:0 0;overflow:hidden;isolation:isolate}
.rk-backdrop{position:absolute;inset:0;background-size:cover;background-position:center}
.rk-backdrop>video{width:100%;height:100%;object-fit:cover}
.rk-screen{position:absolute;inset:0}
.rk-media-wrap{position:absolute;inset:0;display:grid;place-items:center}
.rk-media-wrap img,.rk-media-wrap video{width:100%;height:100%;object-fit:contain}
.rk-audio{display:grid;gap:16px;justify-items:center;font-size:28px;color:#fff}
.rk-audio audio{width:70%;min-width:300px;transform:scale(1.6)}
.rk-missing{color:#fff;font-size:28px;padding:40px}
.rk-marks{position:absolute;inset:0;width:100%;height:100%;overflow:visible;z-index:10}
.rk[data-tool=look] .rk-marks{pointer-events:none}
.rk[data-tool=pen] .rk-marks,.rk[data-tool=circle] .rk-marks,.rk[data-tool=arrow] .rk-marks,.rk[data-tool=cross] .rk-marks{cursor:crosshair}
.rk[data-tool=pin] .rk-marks{cursor:copy}.rk[data-tool=erase] .rk-marks{cursor:not-allowed}.rk[data-tool=move] .rk-marks{cursor:move}
.rk-marks polyline,.rk-marks path,.rk-marks ellipse{stroke-linecap:round;stroke-linejoin:round}
.rk-num{fill:#fff;font-weight:700;text-anchor:middle;dominant-baseline:central;font-family:system-ui,sans-serif}
.rk-mlabel{fill:#fff;paint-order:stroke;stroke:#000c;font-weight:600;font-family:system-ui,sans-serif}
.rk-part{fill:none;stroke:#5b5bf0aa;stroke-dasharray:6 6;vector-effect:non-scaling-stroke;stroke-width:1}
.rk-part.rk-hov{stroke:#8f8ff5;stroke-dasharray:none;stroke-width:1.5}
.rk-part.rk-sel{stroke:#5b5bf0;stroke-dasharray:none;stroke-width:2.5;fill:#5b5bf022}
.rk-plabel{fill:#fff;paint-order:stroke;stroke:#5b5bf0;stroke-width:4px;font-weight:600;font-family:system-ui,sans-serif}
.rk-hide{visibility:hidden}
.rk[data-tool=move] .rk-hide{visibility:visible;opacity:.25}
.rk-panel{display:grid;grid-template-rows:auto 1fr;background:var(--rk-panel);border-left:1px solid var(--rk-line);min-height:0}
.rk-ptabs{margin:8px;border-radius:9px}.rk-ptabs button{flex:1;justify-content:center}
.rk-count{color:var(--rk-acc);font-weight:700}
.rk-pbody{overflow-y:auto;padding:0 12px 20px;min-height:0}
.rk-sec{padding:10px 0;border-bottom:1px solid var(--rk-line)}
.rk-sec:last-child{border:0}
.rk-sec h3{margin:4px 0;font-size:16px}.rk-sec h3 small{font-weight:400;color:var(--rk-mute);font-size:12px}
.rk-sec h4{margin:0 0 8px;font-size:12px;color:var(--rk-mute);font-weight:600}
.rk-sec p{margin:4px 0}
.rk-hint{color:var(--rk-mute);font-size:12px}
.rk-row{display:grid;grid-template-columns:96px minmax(0,1fr) 20px;align-items:center;gap:8px;margin:4px 0}
.rk-row>span{font-size:13px}
label.rk-row{grid-template-columns:96px minmax(0,1fr) auto}
.rk-tok.rk-changed>span{font-weight:650}.rk-tok.rk-changed>span::after{content:" •";color:var(--rk-acc)}
.rk-ctl{display:flex;align-items:center;gap:6px}
.rk-ctl input[type=range]{flex:1;padding:0;accent-color:var(--rk-acc);min-height:28px}
.rk-ctl input[type=color]{width:34px;height:30px;padding:2px;flex:none}
.rk-hex{width:84px;font-family:ui-monospace,monospace!important;font-size:12px!important}
.rk-num-in{width:64px}
.rk-ctl select{flex:1}
.rk-reset{border:0;background:none;cursor:pointer;color:var(--rk-acc);font-size:15px;padding:0}
.rk-borrow{display:flex;gap:4px;flex-wrap:wrap;align-items:center;margin-top:8px;font-size:12px;color:var(--rk-mute)}
.rk-chip{border:1px solid var(--rk-line);background:var(--rk-soft);border-radius:99px;padding:3px 9px;cursor:pointer;font-size:12px!important}
.rk-chip:hover{border-color:var(--rk-acc)}
.rk-btns{display:flex;gap:6px;flex-wrap:wrap}
.rk-selname{font-weight:650}
.rk-list{list-style:none;padding:0;margin:8px 0 0;font-size:12px}
.rk-list li{display:flex;gap:8px;justify-content:space-between;padding:3px 0}
.rk-list span{color:var(--rk-mute)}
.rk-link{border:0;background:none;color:var(--rk-acc);cursor:pointer;padding:0;text-align:start}
.rk-rate{list-style:none;padding:0;margin:0}
.rk-rate li{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 6px;border-radius:8px}
.rk-rate li.rk-cur{background:var(--rk-soft)}
.rk-rate label{display:flex;gap:8px;align-items:center;cursor:pointer}
.rk-rate input{accent-color:#34c759;width:18px;height:18px}
.rk-star{border:0;background:none;cursor:pointer;font-size:18px;color:var(--rk-line);padding:0 1px;line-height:1}
.rk-star[aria-pressed=true]{color:#f5b400}
.rk-ta{position:relative}
.rk-ta textarea{width:100%;resize:vertical;font-size:14px;padding-right:36px}
.rk-mic{position:absolute;right:4px;top:4px;border:0;background:none;cursor:pointer;width:30px;height:30px;display:grid;place-items:center;border-radius:7px;color:var(--rk-mute)}
.rk-mic.rk-live{color:#fff;background:#d93025}
.rk-marklist{list-style:none;padding:0;margin:0;display:grid;gap:6px}
.rk-marklist li{display:grid;grid-template-columns:10px 16px 64px minmax(0,1fr) 22px;gap:6px;align-items:center;font-size:12px}
.rk-marklist i{width:10px;height:10px;border-radius:50%}
.rk-marklist input{font-size:13px!important;padding:4px 6px!important}
.rk-x{border:0;background:none;cursor:pointer;font-size:18px;color:var(--rk-mute);line-height:1}
.rk-out details{margin-top:10px}.rk-out summary{cursor:pointer;color:var(--rk-mute);font-size:12px}
.rk-digest{white-space:pre-wrap;font:12px/1.5 ui-monospace,monospace;background:var(--rk-soft);padding:8px;border-radius:8px;max-height:320px;overflow:auto;user-select:text}
.rk-ask{display:flex;gap:6px}.rk-ask input{flex:1}
.rk-pop{position:fixed;z-index:50;display:flex;gap:6px;padding:8px;background:var(--rk-panel);border:1px solid var(--rk-line);border-radius:10px;box-shadow:0 8px 30px #0005;width:min(380px,90vw)}
.rk-pop[hidden]{display:none}
.rk-pop input{flex:1;font-size:16px!important}
.rk-pop .rk-mic{position:static}
.rk-toast{position:fixed;left:50%;bottom:18px;transform:translate(-50%,20px);background:#14171c;color:#fff;padding:10px 16px;border-radius:10px;opacity:0;pointer-events:none;transition:.2s;max-width:min(560px,92vw);z-index:60;font-size:14px}
.rk-toast.rk-show{opacity:1;transform:translate(-50%,0)}
.rk-banner{position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:40;background:var(--rk-acc);color:#fff;padding:8px 12px;border-radius:10px;display:flex;gap:8px;align-items:center;max-width:min(640px,92vw)}
.rk-banner[hidden]{display:none}.rk-banner .rk-x{color:#fff}
.rk-measure{position:fixed;left:-200000px;top:0;visibility:hidden;pointer-events:none}
.rk-measure .rk-stage{position:relative}
@media (max-width:900px){
  body{overflow:auto}
  .rk{height:auto;min-height:100dvh}
  .rk-body{grid-template-columns:auto minmax(0,1fr);grid-template-rows:minmax(56vh,auto) auto}
  .rk-panel{grid-column:1/-1;border-left:0;border-top:1px solid var(--rk-line)}
  .rk-v-side{grid-template-columns:minmax(0,1fr)}
  .rk-v-single .rk-vp,.rk-v-side .rk-vp{aspect-ratio:${W}/${H}}
  .rk-title{flex-basis:100%}
}
@media (prefers-reduced-motion:reduce){.rk-toast{transition:none}}
`;
  document.head.prepend(css);
}
})();

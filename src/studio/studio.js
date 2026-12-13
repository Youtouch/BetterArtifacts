// BetterArtifacts Studio: play variants, tweak knobs, rate, and send a compact verdict to the agent.

const MEDIA = new Set(['image', 'audio', 'video']);
const SANDBOX = '_sandbox';

const S = {
  server: { tuning: {}, registry: { knobs: {} }, proposals: [], feedback: [] },
  knobs: {},
  sel: SANDBOX,
  drafts: loadDrafts(),
  frames: [], // { el: iframe, vid }
  media: [], // audio/video elements in the gallery
};

// ---------------------------------------------------------------- helpers
const $ = (s) => document.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value' || (k in el && typeof v !== 'string')) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
  return el;
}
function loadDrafts() {
  try { return JSON.parse(localStorage.getItem('ba.drafts') || '{}'); } catch { return {}; }
}
let saveTimer;
function saveDrafts() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => localStorage.setItem('ba.drafts', JSON.stringify(S.drafts)), 200);
}
function toast(text, ms = 3500) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), ms);
}
function shuffle(a) {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}
async function post(route, data) {
  const res = await fetch(`/__ba/api/${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.errors || [json.error || res.statusText]).join('; '));
  return json;
}
function guessType(value) {
  const m = /\.(\w+)(\?.*)?$/.exec(String(value));
  const ext = m ? m[1].toLowerCase() : '';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return 'image';
  if (['wav', 'mp3', 'ogg', 'm4a', 'flac'].includes(ext)) return 'audio';
  if (['mp4', 'webm', 'mov'].includes(ext)) return 'video';
  return null;
}
function knobType(id, value) {
  return S.knobs[id]?.type || guessType(value);
}

// ---------------------------------------------------------------- model
function proposal(pid = S.sel) {
  return S.server.proposals.find((p) => p.id === pid) || null;
}
function variants(pid = S.sel) {
  if (pid === SANDBOX) return [{ id: '_', label: 'Sandbox', set: {} }];
  const p = proposal(pid);
  if (!p) return [];
  const d = draft(pid);
  const byId = Object.fromEntries(p.variants.map((v) => [v.id, v]));
  const order = d.order.filter((id) => byId[id]);
  for (const v of p.variants) if (!order.includes(v.id)) order.push(v.id);
  d.order = order;
  return order.map((id) => byId[id]);
}
function draft(pid = S.sel) {
  let d = S.drafts[pid];
  const p = proposal(pid);
  const stamp = p?.createdAt || '';
  if (!d || d.stamp !== stamp) {
    const ids = pid === SANDBOX ? ['_'] : p ? p.variants.map((v) => v.id) : [];
    d = S.drafts[pid] = {
      stamp,
      order: p?.blind ? shuffle(ids) : ids,
      active: null,
      tweaks: {},
      ratings: {},
      notes: {},
      note: '',
      pick: null,
      counters: {},
      sent: null,
    };
    d.active = d.order[0] || '_';
  }
  return d;
}
function variantName(v, i) {
  const p = proposal();
  if (S.sel === SANDBOX) return 'Sandbox';
  if (p?.blind) return `Option ${i + 1}`;
  return v.label ? `${v.id} · ${v.label}` : v.id;
}
function overridesFor(vid) {
  const v = variants().find((x) => x.id === vid);
  return { ...(v?.set || {}), ...(draft().tweaks[vid] || {}) };
}
function baseValue(id) {
  const t = S.server.tuning;
  return id in t ? t[id] : S.knobs[id]?.default;
}
function effective(id, vid) {
  const o = overridesFor(vid);
  return id in o ? o[id] : baseValue(id);
}

// ---------------------------------------------------------------- frames
function frameVid(win) {
  const f = S.frames.find((x) => x.el.contentWindow === win);
  return f ? f.vid ?? draft().active : null;
}
function pushOverrides() {
  for (const f of S.frames) {
    const vid = f.vid ?? draft().active;
    f.el.contentWindow?.postMessage({ ba: 'overrides', overrides: overridesFor(vid) }, '*');
  }
}
function makeFrame(vid, fixed) {
  const q = S.sel === SANDBOX ? '' : `?ba=${encodeURIComponent(`${S.sel}:${vid}`)}${S.frames.length ? '&ba_noreport' : ''}`;
  const el = h('iframe', { src: `/${q}`, allow: 'autoplay; fullscreen; gamepad', title: 'game' });
  S.frames.push({ el, vid: fixed ? vid : null });
  return el;
}

window.addEventListener('message', (e) => {
  const m = e.data;
  if (!m || typeof m !== 'object' || !m.ba) return;
  const vid = frameVid(e.source);
  if (vid === null) return;
  if (m.ba === 'hello') {
    e.source.postMessage({ ba: 'overrides', overrides: overridesFor(vid) }, '*');
  } else if (m.ba === 'registry') {
    const before = JSON.stringify(S.knobs);
    S.knobs = { ...S.knobs, ...m.knobs };
    e.source.postMessage({ ba: 'overrides', overrides: overridesFor(vid) }, '*');
    if (JSON.stringify(S.knobs) !== before) renderKnobs();
  } else if (m.ba === 'track') {
    const c = (draft().counters[vid] ||= {});
    c[m.name] = (c[m.name] || 0) + (Number(m.n) || 1);
    saveDrafts();
    renderCounters();
  } else if (m.ba === 'key') {
    onDigit(m.digit);
  }
});

// ---------------------------------------------------------------- actions
function select(pid) {
  S.sel = pid;
  history.replaceState(null, '', pid === SANDBOX ? '#' : `#p=${encodeURIComponent(pid)}`);
  render();
}
function setActive(vid) {
  const d = draft();
  if (d.active === vid) return;
  d.active = vid;
  saveDrafts();
  const p = proposal();
  if (p?.mode === 'gallery') syncMediaSwitch(vid);
  pushOverrides();
  renderStrip();
  renderPanel();
  for (const c of document.querySelectorAll('[data-vid]')) c.classList.toggle('on', c.dataset.vid === vid);
}
function onDigit(n) {
  const list = variants();
  const v = list[n - 1];
  if (v) setActive(v.id);
}
function setTweak(id, value) {
  const d = draft();
  const vid = d.active;
  const t = (d.tweaks[vid] ||= {});
  const v = variants().find((x) => x.id === vid);
  const variantValue = v && id in v.set ? v.set[id] : baseValue(id);
  if (value === variantValue) delete t[id];
  else t[id] = value;
  if (!Object.keys(t).length) delete d.tweaks[vid];
  saveDrafts();
  pushOverrides();
}

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, select')) return;
  if (/^Digit[1-9]$/.test(e.code)) onDigit(Number(e.code.slice(5)));
});

// ---------------------------------------------------------------- sidebar
function renderSide() {
  const side = $('#side');
  const answered = new Map(S.server.feedback.filter((f) => f.proposal).map((f) => [f.proposal, f]));
  const item = (pid, title, sub, badge) =>
    h('button', { class: `item${S.sel === pid ? ' sel' : ''}`, onclick: () => select(pid) }, title, badge, sub && h('span', { class: 'sub' }, sub));
  side.replaceChildren(
    item(SANDBOX, 'Sandbox', 'Tweak any knob freely'),
    h('h3', {}, `Proposals (${S.server.proposals.length})`),
    ...S.server.proposals
      .slice()
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map((p) => {
        const fb = answered.get(p.id);
        const fresh = fb && fb.at >= (p.createdAt || '');
        return item(
          p.id,
          p.title || p.id,
          `${p.variants.length} ${p.mode}${p.blind ? ' · blind' : ''}`,
          h('span', { class: `badge ${fresh ? 'done' : 'new'}` }, fresh ? 'sent' : 'open'),
        );
      }),
    !S.server.proposals.length &&
      h('p', { class: 'muted small', style: 'padding:0 6px' }, 'No proposals yet. Agents add them with ', h('code', {}, 'ba propose'), '.'),
  );
}

// ---------------------------------------------------------------- stage
function renderStage() {
  const stage = $('#stage');
  S.frames = [];
  S.media = [];
  const p = proposal();
  $('#title').textContent = S.sel === SANDBOX ? 'Sandbox' : p ? p.title : '';
  if (S.sel !== SANDBOX && !p) {
    stage.replaceChildren(h('div', { class: 'empty' }, 'This proposal is gone.'));
    return;
  }
  const strip = h('div', { class: 'strip', id: 'strip' });
  if (S.sel === SANDBOX || p.mode === 'swap') {
    stage.replaceChildren(strip, h('div', { class: 'frames one' }, h('div', { class: 'frame' }, makeFrame(draft().active, false))));
  } else if (p.mode === 'grid') {
    const list = variants();
    const cols = list.length <= 2 ? list.length : list.length <= 4 ? 2 : 3;
    const grid = h('div', { class: 'frames', style: `grid-template-columns: repeat(${cols}, 1fr)` });
    list.forEach((v, i) => {
      grid.append(
        h('div', { class: `frame${draft().active === v.id ? ' on' : ''}`, 'data-vid': v.id },
          makeFrame(v.id, true),
          h('span', { class: 'label', onclick: () => setActive(v.id) }, `${i + 1} · ${variantName(v, i)}`)),
      );
    });
    stage.replaceChildren(strip, grid);
  } else {
    stage.replaceChildren(strip, renderGallery(), h('div', { class: 'frame mini' }, makeFrame(draft().active, false)));
  }
  renderStrip();
}

function renderStrip() {
  const strip = $('#strip');
  if (!strip) return;
  const p = proposal();
  if (S.sel === SANDBOX) {
    strip.replaceChildren(h('span', { class: 'q' }, 'Sandbox'), h('span', { class: 'muted small' }, 'Changes here stay local until you save or send them.'));
    return;
  }
  const d = draft();
  strip.replaceChildren(
    h('span', { class: 'q' }, p.question),
    ...variants().map((v, i) =>
      h('button', { class: `vbtn${d.active === v.id ? ' on' : ''}`, onclick: () => setActive(v.id) }, h('kbd', {}, i + 1), variantName(v, i)),
    ),
  );
}

function renderGallery() {
  const wrap = h('div', { class: 'gallery' });
  const d = draft();
  variants().forEach((v, i) => {
    const media = Object.entries(v.set).filter(([id, val]) => MEDIA.has(knobType(id, val)));
    const card = h('div', { class: `card${d.active === v.id ? ' on' : ''}`, 'data-vid': v.id, onclick: () => setActive(v.id) },
      h('h4', {}, h('span', {}, `${i + 1} · ${variantName(v, i)}`)));
    if (!media.length) card.append(h('div', { class: 'muted small' }, 'No media in this variant (current asset).'));
    for (const [id, val] of media) {
      const type = knobType(id, val);
      card.append(h('div', { class: 'k' }, id));
      if (type === 'image') card.append(h('img', { src: val, alt: id, loading: 'lazy' }));
      if (type === 'audio' || type === 'video') {
        const el = h(type, { src: val, controls: true, preload: 'auto', 'data-vid': v.id, 'data-knob': id });
        if (type === 'video') { el.muted = true; el.loop = true; }
        S.media.push(el);
        card.append(el);
      }
    }
    if (v.why && !proposal()?.blind) card.append(h('div', { class: 'why' }, v.why));
    wrap.append(card);
  });
  return wrap;
}

// A/B listening: switching variant moves playback to the same knob in the new variant, at the same time.
function syncMediaSwitch(vid) {
  const playing = S.media.find((m) => !m.paused);
  const t = playing ? playing.currentTime : 0;
  const knob = playing?.dataset.knob;
  for (const m of S.media) m.pause();
  const target = S.media.find((m) => m.dataset.vid === vid && (!knob || m.dataset.knob === knob)) ||
    S.media.find((m) => m.dataset.vid === vid);
  if (target && (playing || target.tagName === 'AUDIO')) {
    try { target.currentTime = t < (target.duration || Infinity) ? t : 0; } catch {}
    target.play().catch(() => {});
  }
}

// ---------------------------------------------------------------- panel
function renderPanel() {
  const panel = $('#panel');
  if (S.sel === SANDBOX) {
    const d = draft();
    panel.replaceChildren(
      h('h3', {}, 'Knobs'),
      h('div', { id: 'knobs' }),
      h('h3', {}, 'Note for the agent'),
      h('textarea', { class: 'note', placeholder: 'What should change, and why?', value: d.note, oninput: (e) => { d.note = e.target.value; saveDrafts(); } }),
      h('div', { class: 'btns' },
        h('button', { class: 'btn primary', onclick: sendSandbox }, 'Send to agent'),
        h('button', { class: 'btn', onclick: saveTuning, title: 'Write these values into ba.tuning.json' }, 'Save tuning'),
        h('button', { class: 'btn', onclick: saveAsProposal, title: 'Compare current vs your tweak later' }, 'Make A/B'),
        h('button', { class: 'btn ghost', onclick: () => { d.tweaks = {}; saveDrafts(); pushOverrides(); renderPanel(); } }, 'Reset')),
      d.sent && h('p', { class: 'muted small' }, 'Last sent: ', h('code', {}, d.sent)),
    );
    renderKnobs();
    return;
  }
  const p = proposal();
  if (!p) return panel.replaceChildren();
  const d = draft();
  const rows = variants().map((v, i) => {
    const stars = h('div', { class: 'stars' },
      ...[1, 2, 3, 4, 5].map((n) => h('button', {
        class: (d.ratings[v.id] || 0) >= n ? 'on' : '',
        title: `${n}/5`,
        onclick: (e) => { e.stopPropagation(); d.ratings[v.id] = d.ratings[v.id] === n ? 0 : n; if (!d.ratings[v.id]) delete d.ratings[v.id]; saveDrafts(); renderPanel(); },
      }, '★')));
    const tw = Object.keys(d.tweaks[v.id] || {}).length;
    return h('div', { class: `vrow${d.active === v.id ? ' on' : ''}` },
      h('div', { class: 'head' },
        h('span', { class: 'name', onclick: () => setActive(v.id) }, `${i + 1} · ${variantName(v, i)}`),
        stars,
        h('button', { class: `pick${d.pick === v.id ? ' on' : ''}`, onclick: () => { d.pick = d.pick === v.id ? null : v.id; saveDrafts(); renderPanel(); } }, d.pick === v.id ? 'Picked' : 'Pick')),
      !p.blind && v.why && h('div', { class: 'why' }, v.why),
      h('div', { class: 'counters', 'data-counters': v.id }),
      tw ? h('div', { class: 'counters' }, `${tw} tweak${tw > 1 ? 's' : ''} on this variant`) : null,
      h('textarea', { placeholder: 'Note (optional)', value: d.notes[v.id] || '', oninput: (e) => { d.notes[v.id] = e.target.value; saveDrafts(); } }),
    );
  });
  const active = variants().findIndex((v) => v.id === d.active);
  panel.replaceChildren(
    h('h3', {}, 'Variants', h('span', { class: 'muted' }, 'keys 1-9')),
    ...rows,
    h('h3', {}, `Tweak ${active >= 0 ? variantName(variants()[active], active) : ''}`),
    h('div', { id: 'knobs' }),
    h('h3', {}, 'Overall note'),
    h('textarea', { class: 'note', placeholder: 'Anything else for the agent?', value: d.note, oninput: (e) => { d.note = e.target.value; saveDrafts(); } }),
    h('div', { class: 'btns' },
      h('button', { class: 'btn primary', onclick: () => sendProposal(false) }, 'Send to agent'),
      h('button', { class: 'btn', onclick: () => sendProposal(true), title: 'Also write the pick into ba.tuning.json' }, 'Send & apply')),
    d.sent && h('p', { class: 'muted small' }, 'Sent: ', h('code', {}, d.sent)),
  );
  renderKnobs();
  renderCounters();
}

function renderCounters() {
  const d = draft();
  for (const el of document.querySelectorAll('[data-counters]')) {
    const c = d.counters[el.dataset.counters] || {};
    const txt = Object.entries(c).map(([k, n]) => `${k} ${n}`).join(' · ');
    el.textContent = txt ? `Played: ${txt}` : '';
  }
}

function renderKnobs() {
  const box = $('#knobs');
  if (!box) return;
  const ids = Object.keys(S.knobs);
  if (!ids.length) {
    box.replaceChildren(h('p', { class: 'muted small' }, 'No knobs reported yet. Declare them in the game with ba.knob(...).'));
    return;
  }
  const d = draft();
  const vid = d.active;
  const groups = {};
  for (const id of ids.sort()) (groups[S.knobs[id].group || 'general'] ||= []).push(id);
  const seen = {};
  for (const p of S.server.proposals) for (const v of p.variants) for (const [k, val] of Object.entries(v.set)) (seen[k] ||= new Set()).add(val);
  box.replaceChildren(
    ...Object.entries(groups).flatMap(([g, list]) => [
      h('div', { class: 'grp' }, g),
      ...list.map((id) => knobControl(id, S.knobs[id], vid, d, seen[id])),
    ]),
  );
}

function knobControl(id, k, vid, d, seen) {
  const val = effective(id, vid);
  const changed = d.tweaks[vid] && id in d.tweaks[vid];
  const row = h('div', { class: `knob${changed ? ' changed' : ''}` });
  const mark = () => row.classList.toggle('changed', !!(d.tweaks[vid] && id in d.tweaks[vid]));
  const update = (v) => { setTweak(id, v); mark(); };
  let ctl;
  if (k.type === 'number') {
    const step = k.step ?? (Number.isInteger(k.default) && (k.max ?? 100) - (k.min ?? 0) > 10 ? 1 : 0.01);
    const num = h('input', { type: 'number', value: val, step });
    const parts = [];
    if (k.min != null && k.max != null) {
      const range = h('input', { type: 'range', min: k.min, max: k.max, step, value: val, oninput: (e) => { num.value = e.target.value; update(Number(e.target.value)); } });
      num.addEventListener('input', (e) => { if (e.target.value !== '') { range.value = e.target.value; update(Number(e.target.value)); } });
      parts.push(range);
    } else num.addEventListener('input', (e) => e.target.value !== '' && update(Number(e.target.value)));
    parts.push(num);
    ctl = parts;
  } else if (k.type === 'bool') {
    ctl = [h('input', { type: 'checkbox', checked: !!val, onchange: (e) => update(e.target.checked) })];
  } else if (k.type === 'color') {
    const txt = h('input', { type: 'text', value: val, onchange: (e) => { col.value = e.target.value; update(e.target.value); } });
    const col = h('input', { type: 'color', value: String(val).slice(0, 7), oninput: (e) => { txt.value = e.target.value; update(e.target.value); } });
    ctl = [col, txt];
  } else if (k.type === 'choice') {
    ctl = [h('select', { onchange: (e) => update(JSON.parse(e.target.value)) },
      ...(k.options || []).map((o) => h('option', { value: JSON.stringify(o), selected: o === val }, String(o))))];
  } else {
    const listId = `dl-${id.replace(/\W/g, '_')}`;
    const options = new Set([k.default, ...(seen || [])]);
    ctl = [
      h('input', { type: 'text', value: val ?? '', list: listId, onchange: (e) => update(e.target.value) }),
      h('datalist', { id: listId }, ...[...options].filter((o) => typeof o === 'string').map((o) => h('option', { value: o }))),
    ];
  }
  row.append(
    h('label', { title: id }, k.label || id),
    h('button', { class: 'reset', title: 'Back to variant value', onclick: () => { if (d.tweaks[vid]) delete d.tweaks[vid][id]; saveDrafts(); pushOverrides(); renderPanel(); } }, 'reset'),
    h('div', { class: 'ctl' }, ...ctl),
    k.note && h('div', { class: 'note' }, k.note),
  );
  return row;
}

// ---------------------------------------------------------------- send
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

async function sendProposal(apply) {
  const p = proposal();
  const d = draft();
  const tweaks = Object.fromEntries(Object.entries(d.tweaks).filter(([, t]) => Object.keys(t).length));
  const notes = Object.fromEntries(Object.entries(d.notes).filter(([, n]) => n && n.trim()));
  const counters = Object.fromEntries(Object.entries(d.counters).filter(([, c]) => Object.keys(c).length));
  if (!d.pick && !Object.keys(d.ratings).length && !Object.keys(notes).length && !d.note.trim()) {
    return toast('Pick, rate or write a note first.');
  }
  try {
    const res = await post('feedback', {
      feedback: { kind: 'proposal', proposal: p.id, pick: d.pick, ratings: d.ratings, notes, note: d.note.trim(), tweaks, counters, blind: !!p.blind, order: d.order },
      apply,
    });
    d.sent = res.digest;
    saveDrafts();
    const copied = await copy(res.digest);
    toast(`${apply ? 'Sent and applied' : 'Sent'}${copied ? ' (copied for chat)' : ''}: ${res.digest}`, 6000);
    renderPanel();
  } catch (err) {
    toast(`Not sent: ${err.message}`);
  }
}

async function sendSandbox() {
  const d = draft();
  const t = d.tweaks._ || {};
  if (!Object.keys(t).length && !d.note.trim()) return toast('Tweak a knob or write a note first.');
  try {
    const res = await post('feedback', { feedback: { kind: 'session', tweaks: { _: t }, note: d.note.trim() } });
    d.sent = res.digest;
    saveDrafts();
    const copied = await copy(res.digest);
    toast(`Sent${copied ? ' (copied for chat)' : ''}: ${res.digest}`, 6000);
    renderPanel();
  } catch (err) {
    toast(`Not sent: ${err.message}`);
  }
}

async function saveTuning() {
  const d = draft();
  const t = d.tweaks._ || {};
  if (!Object.keys(t).length) return toast('Nothing to save.');
  try {
    await post('tuning', { values: t });
    S.server.tuning = { ...S.server.tuning, ...t };
    d.tweaks = {};
    saveDrafts();
    pushOverrides();
    for (const f of S.frames) f.el.contentWindow?.postMessage({ ba: 'tuning', tuning: S.server.tuning }, '*');
    renderPanel();
    toast(`Saved ${Object.keys(t).length} value(s) to ba.tuning.json`);
  } catch (err) {
    toast(`Not saved: ${err.message}`);
  }
}

async function saveAsProposal() {
  const d = draft();
  const t = d.tweaks._ || {};
  if (!Object.keys(t).length) return toast('Tweak something first, then compare it with the current game.');
  const id = (prompt('Name for this comparison (lowercase, dashes):', 'my-tweak') || '').trim();
  if (!id) return;
  try {
    const res = await post('proposals', {
      proposal: { id, title: id, question: 'Current or my tweak?', variants: [{ id: 'A', label: 'Current', set: {} }, { id: 'B', label: 'My tweak', set: t }] },
    });
    toast(`Created ${res.proposal.id}`);
    select(res.proposal.id);
  } catch (err) {
    toast(`Not created: ${err.message}`);
  }
}

// ---------------------------------------------------------------- render + sync
function render() {
  renderSide();
  renderStage();
  renderPanel();
}

function connect() {
  const es = new EventSource('/__ba/api/events');
  es.onopen = () => $('#conn').classList.add('on');
  es.onerror = () => $('#conn').classList.remove('on');
  es.addEventListener('state', (e) => {
    const next = JSON.parse(e.data);
    const before = JSON.stringify(proposal());
    S.server = next;
    S.knobs = { ...next.registry.knobs, ...S.knobs };
    renderSide();
    if (JSON.stringify(proposal()) !== before) { renderStage(); renderPanel(); }
  });
  es.addEventListener('tuning', (e) => {
    S.server.tuning = JSON.parse(e.data);
    for (const f of S.frames) f.el.contentWindow?.postMessage({ ba: 'tuning', tuning: S.server.tuning }, '*');
    renderKnobs();
  });
  es.addEventListener('reload', () => {
    for (const f of S.frames) {
      const vid = f.vid ?? draft().active;
      const url = new URL(f.el.src);
      if (S.sel !== SANDBOX) url.searchParams.set('ba', `${S.sel}:${vid}`);
      f.el.src = url.toString();
    }
  });
}

async function init() {
  S.server = await fetch('/__ba/api/state').then((r) => r.json());
  S.knobs = { ...(S.server.registry.knobs || {}) };
  const m = /#p=([^&]+)/.exec(location.hash);
  if (m && proposal(decodeURIComponent(m[1]))) S.sel = decodeURIComponent(m[1]);
  render();
  connect();
}
init();

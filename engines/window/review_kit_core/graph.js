/* The logic of an asset in the review's page: its graphs of nodes, each page of them a view of its own, with what is different since an
   earlier one. Every node is a part of the page, so a note on one comes back with its name. The data comes from graphs.py.
   Written for the browser built into an editor: no newer syntax here. */
(function () {
  'use strict';
  const U = window.RK_WINDOW || {}, LIVE = !!U.live; let G = U.graphs, which = 0;
  if (!G || !window.ReviewKit || !window.ReviewKit.mount) return;
  const HEAD = 30, ROW = 24, PAD = 70, hosts = new Set();
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const said = (t) => (window.rkSay ? window.rkSay(t) : t), fill = (w) => w[0].replace(/\{(\d)\}/g, (_, n) => w[+n + 1]);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const since = () => G.since[Math.min(which, G.since.length - 1)] || null;
  const COLORS = { exec: '#f4f7fb', bool: '#e0554a', int: '#2fe0b4', float: '#a6f25c', string: '#ff5ad9', text: '#f09ab2', name: '#cda6ff', object: '#35b6ff', struct: '#5b8dff', enum: '#21b8ae', delegate: '#ff6a6a' };
  const STRUCTS = { Vector: '#ffcf3a', Rotator: '#aabaff', Transform: '#ff9440' };
  const colorOf = (p) => STRUCTS[p.t] || COLORS[p.g] || '#9aa8ba';

  /* ---------- which node is where ---------- */
  let parts = null; // a node's id -> its name as a part of the page
  const nameOf = (n) => (n.k === 'op' ? n.s || n.t : n.t), headOf = (n) => (n.k === 'op' ? 4 : HEAD + (n.s ? 14 : 0));
  function partOf(n) {
    if (!parts) parts = { used: new Set(), of: new Map() };
    if (!parts.of.has(n.id)) {
      const base = ((nameOf(n) || n.k).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'node') + '-' + n.id.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4);
      let id = base, k = 2; while (parts.used.has(id)) id = base + '-' + k++;
      parts.used.add(id); parts.of.set(n.id, id);
    }
    return parts.of.get(n.id);
  }
  const rowOf = (n, id) => { for (const side of ['in', 'out']) { const i = (n[side] || []).findIndex((p) => p.id === id); if (i >= 0) return i; } return 0; };
  const spot = (n, id, out) => (n.k === 'knot' ? [n.x + 9, n.y + 9] : [n.x + (out ? n.w : 0), n.y + (n.k === 'get' ? 16 : headOf(n) + rowOf(n, id) * ROW + ROW / 2)]);
  const boxOf = (nodes) => nodes.reduce((b, n) => [Math.min(b[0], n.x), Math.min(b[1], n.y), Math.max(b[2], n.x + n.w), Math.max(b[3], n.y + n.h)], [1e9, 1e9, -1e9, -1e9]);
  const sized = (n) => { const ins = (n.in || []).length, outs = (n.out || []).length; return Object.assign({ w: Math.min(440, Math.max(150, 7.2 * n.t.length + 40)), h: n.k === 'get' ? 32 : headOf(n) + ROW * Math.max(ins, outs, 1) + (n.k === 'op' ? 4 : 6) }, n); };

  /** What one page shows: its nodes, the ones that are gone and stood there, and the links between them. */
  function content(page) {
    const g = G.graphs[page.graph], mine = new Set(page.nodes), nodes = g.nodes.filter((n) => mine.has(n.id)), marks = since() && since().marks, here = new Map(nodes.map((n) => [n.id, n])), ghosts = [];
    if (marks) {
      const pages = G.pages.filter((p) => p.graph === page.graph), boxes = pages.map((p) => { const set = new Set(p.nodes); return boxOf(g.nodes.filter((n) => set.has(n.id))); });
      const far = (b, n) => Math.hypot(Math.max(b[0] - n.x, 0, n.x - b[2]), Math.max(b[1] - n.y, 0, n.y - b[3]));
      for (const x of marks.gone) if (x[0] === page.graph) {
        const n = sized(x[1]), best = boxes.reduce((m, b, i) => (far(b, n) < far(boxes[m], n) ? i : m), 0);
        if (pages[best] === page) { ghosts.push(n); here.set(n.id, n); }
      }
    }
    return { g, nodes, ghosts, here, marks };
  }
  const stateOf = (marks, n) => (!marks ? '' : marks.new.indexOf(n.id) >= 0 ? 'new' : Object.prototype.hasOwnProperty.call(marks.changed, n.id) ? 'changed' : '');

  /* ---------- drawing ---------- */
  function wire(a, pa, b, pb, cls, color) {
    const p = spot(a, pa, true), q = spot(b, pb, false), d = Math.max(30, Math.min(220, Math.abs(q[0] - p[0]) / 2 + (q[0] < p[0] ? 60 : 0)));
    return '<path class="' + cls + '" d="M' + p[0] + ' ' + p[1] + 'C' + (p[0] + d) + ' ' + p[1] + ' ' + (q[0] - d) + ' ' + q[1] + ' ' + q[0] + ' ' + q[1] + '"' + (color ? ' stroke="' + color + '"' : '') + '/>';
  }
  let flash = null; // the node that somebody just went to: it blinks, also where the page is drawn anew meanwhile
  function blink(e) { e.classList.add('ue-gflash'); setTimeout(() => e.classList.remove('ue-gflash'), Math.max(0, flash.until - Date.now())); }
  function drawNode(n, state) {
    const e = el('div', 'ue-gnode ue-g-' + n.k + (state ? ' ue-g' + state : '') + (n.off ? ' ue-goff' : '') + (n.s && n.k !== 'get' && n.k !== 'op' ? ' ue-gtwo' : ''));
    e.style.cssText = 'left:' + n.x + 'px;top:' + n.y + 'px;width:' + n.w + 'px;height:' + n.h + 'px';
    if (n.k !== 'knot') { e.dataset.part = partOf(n); e.dataset.label = nameOf(n); }
    if (n.k === 'knot') return e;
    if (n.k === 'comment') { if (n.color) { e.style.background = n.color + '2e'; e.style.borderColor = n.color; } const t = el('b', '', n.t); if (n.color) t.style.background = n.color + 'aa'; e.append(t); }
    else {
      const t = el('b', '', n.t); e.append(t); if (n.k === 'op') t.title = n.s || ''; else if (n.s) t.append(el('i', '', n.s));
      if (n.k !== 'get') {
        const top = headOf(n);
        for (const side of ['in', 'out']) (n[side] || []).forEach((p, i) => {
          const r = el('span', 'ue-gpin ue-g' + side); r.style.top = top + i * ROW + 'px';
          const dot = el('u', p.g === 'exec' ? 'ue-gexec' : ''); dot.style.color = colorOf(p); const name = el('em', '', n.k === 'op' ? '' : p.n || ''); if (p.t && p.t !== 'exec') r.title = p.t;
          if (side === 'in') { r.append(dot, name); if (p.v) r.append(el('q', '', p.v)); } else r.append(name, dot);
          e.append(r);
        });
      }
    }
    if (n.c) e.append(el('s', '', n.c));
    if (state) e.append(el('strong', '', said(state)));
    if (flash && flash.id === n.id && Date.now() < flash.until) blink(e);
    return e;
  }
  function draw(h) {
    const page = G.pages.find((p) => p.id === h.cam); h.host.textContent = '';
    if (!page) return;
    const c = content(page), b = boxOf(c.nodes.concat(c.ghosts)), wide = b[2] - b[0] + 2 * PAD, high = b[3] - b[1] + 2 * PAD + 30, k = Math.min(G.stage[0] / wide, G.stage[1] / high, 1.5);
    const sheet = el('div', 'ue-gsheet'); sheet.dataset.verbatim = '';
    const x = (G.stage[0] - wide * k) / 2 - (b[0] - PAD) * k, y = (G.stage[1] - high * k) / 2 - (b[1] - PAD - 30) * k;
    sheet.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + k + ')';
    const fresh = new Set(), starts = new Set(), ends = new Set(), marks = c.marks;
    if (marks) for (const m of marks.fresh) if (m[0] === page.graph) { const l = m[1]; fresh.add(l.join('|')); starts.add(l[0] + '|' + l[1]); ends.add(l[2] + '|' + l[3]); }
    let paths = '';
    for (const l of c.g.links) {
      const a = c.here.get(l[0]), z = c.here.get(l[2]); if (!a || !z || page.nodes.indexOf(l[0]) < 0) continue;
      const pin = (a.out || []).find((p) => p.id === l[1]) || { g: '', t: '' }, isNew = fresh.has(l.join('|')) || (z.k === 'knot' && starts.has(l[0] + '|' + l[1])) || (a.k === 'knot' && ends.has(l[2] + '|' + l[3]));
      paths += wire(a, l[1], z, l[3], (pin.g === 'exec' ? 'ue-gorder' : '') + (isNew ? ' ue-gfresh' : ''), colorOf(pin));
    }
    if (marks) for (const m of marks.cut) { const l = m[1], a = c.here.get(l[0]), z = c.here.get(l[2]); if (m[0] === page.graph && a && z) paths += wire(a, l[1], z, l[3], 'ue-gcut'); }
    const lines = el('div'); lines.innerHTML = '<svg class="ue-gwires" width="1" height="1">' + paths + '</svg>';
    const back = c.nodes.filter((n) => n.k === 'comment'), front = c.nodes.filter((n) => n.k !== 'comment');
    for (const n of back.sort((p, q) => q.w * q.h - p.w * p.h)) sheet.append(drawNode(n, stateOf(marks, n)));
    for (const n of c.ghosts.filter((n) => n.k === 'comment')) sheet.append(drawNode(n, 'gone'));
    sheet.append(lines.firstChild);
    for (const n of c.ghosts.filter((n) => n.k !== 'comment')) sheet.append(drawNode(n, 'gone'));
    for (const n of front) sheet.append(drawNode(n, stateOf(marks, n)));
    const tag = el('span', 'ue-tag'), count = page_changes(page).length, s = since();
    tag.textContent = page.name; tag.dataset.verbatim = '';
    if (s) tag.append(el('small', '', said(count ? (count === 1 ? '1 difference since ' : count + ' differences since ') + s.name : 'As it was in ' + s.name)));
    h.host.append(sheet, tag);
    h.scale = k;
  }
  if (G.pages.length) window.ReviewKit.mount('graph', (host, tokens, ctx) => {
    const h = { host, ctx, cam: host.dataset.cam }; hosts.add(h); draw(h);
    return { update() {}, destroy() { hosts.delete(h); } };
  });
  function again() { parts = list_ = null; for (const h of hosts) draw(h); }

  /* ---------- what is different, as a list ---------- */
  function page_of(graph, id, n) { const own = G.pages.find((p) => p.graph === graph && p.nodes.indexOf(id) >= 0); return own || (n && G.pages.find((p) => p.graph === graph && content(p).ghosts.some((g) => g.id === id))) || null; }
  let list_ = null;
  const changes = () => list_ || (list_ = count());
  function count() {
    const s = since(), out = []; if (!s) return out;
    const m = s.marks, all = new Map(), name = (id) => { const x = all.get(id); return x ? nameOf(x.n) || x.n.k : '?'; };
    G.graphs.forEach((g, i) => g.nodes.forEach((n) => all.set(n.id, { n, graph: i }))); m.gone.forEach((x) => all.set(x[1].id, { n: x[1], graph: x[0], gone: true }));
    for (const x of m.graphs) out.push({ kind: x[1], name: x[0], words: [x[1] === 'new' ? 'The whole graph is new' : 'The whole graph is gone'], page: x[1] === 'new' ? G.pages.find((p) => G.graphs[p.graph].name === x[0]) : null });
    const whole = new Set(m.graphs.filter((x) => x[1] === 'new').map((x) => x[0]));
    for (const id of Object.keys(m.changed)) if (all.has(id)) out.push({ kind: 'changed', name: name(id), words: m.changed[id].map(fill), id, page: page_of(all.get(id).graph, id) });
    for (const id of m.new) if (all.has(id) && !whole.has(G.graphs[all.get(id).graph].name)) out.push({ kind: 'new', name: name(id), words: all.get(id).n.has || [], own: true, id, page: page_of(all.get(id).graph, id) });
    for (const x of m.gone) out.push({ kind: 'gone', name: name(x[1].id), words: [], id: x[1].id, page: page_of(x[0], x[1].id, true) });
    const fixed = (id) => all.has(id) && !all.get(id).gone && m.new.indexOf(id) < 0; // what hangs on a new node, or on one that is gone, is said by that
    for (const k of ['fresh', 'cut']) for (const x of m[k]) if (fixed(x[1][0]) && fixed(x[1][2])) out.push({ kind: k === 'cut' ? 'gone' : 'new', link: true, name: name(x[1][0]) + ' → ' + name(x[1][2]), words: [k === 'cut' ? 'This link is gone' : 'This link is new'], id: x[1][0], page: page_of(x[0], x[1][0]) });
    return out;
  }
  const page_changes = (page) => changes().filter((x) => x.page === page);
  function go(x) {
    if (!x.page) return;
    const all = window.ReviewKit.versions(), v = all.find((o) => o.shown) || all[0];
    window.ReviewKit.show(v.id, { screen: x.page.id });
    flash = { id: x.id, until: Date.now() + 1900 }; setTimeout(() => { for (const h of hosts) if (h.cam === x.page.id) { const n = x.id && h.host.querySelector('[data-part="' + partOf({ id: x.id, t: '' }) + '"]'); if (n) blink(n); } }, 60);
  }
  let open_ = null;
  window.RKGraphs = {
    count: () => changes().length,
    asks: () => !!G.asks,
    set(g, show) { G = U.graphs = g || { stage: G.stage, pages: [], graphs: [], since: [], left: [] }; const at = G.since.findIndex((x) => x.id === show); if (at >= 0) which = at; again(); if (open_ && open_.body.isConnected) open_.body.replaceWith(window.RKGraphs.list(open_.close)); },
    list(close) {
      const body = el('div'), p = el('p'), s = since(); body.append(p); open_ = { body, close };
      const row = el('p', 'ue-row'), b = el('button', '', 'Close'); b.type = 'button'; b.onclick = close; row.append(b);
      if (!s) {
        if (!G.told || G.told === 'asking') p.textContent = 'Asking what was submitted before…';
        else if (G.told === 'nothing') p.textContent = 'There is nothing before it to compare with.';
        else { p.dataset.verbatim = ''; p.textContent = said('As it was in ' + G.told); }
        body.append(row); return body;
      }
      if (G.since.length > 1) {
        const pick = el('select'); G.since.forEach((x, i) => { const o = el('option', '', x.name); o.value = i; o.selected = x === s; pick.append(o); });
        pick.onchange = () => { which = +pick.value; again(); const next = window.RKGraphs.list(close); body.replaceWith(next); };
        const l = el('label', 'ue-wide', 'Since'); l.append(pick); body.append(l);
      }
      p.textContent = s.words ? s.name + ': ' + s.words : s.name; p.dataset.verbatim = '';
      const ul = el('ul', 'ue-changed'); body.append(ul);
      for (const x of changes().slice(0, 300)) {
<<<<<<< HEAD
        const li = el('li'), kind = el('b', 'ue-gword ue-gw-' + x.kind, x.kind), name = el('button', 'ue-kind', x.name), w = el('span'); name.type = 'button'; name.dataset.verbatim = '';
        x.words.forEach((t) => w.append(el('div', '', t)));
        if (x.page) { name.title = 'Go to it'; name.onclick = () => { close(); go(x); }; } else { name.disabled = true; name.className += ' ue-gpart'; }
=======
        const li = el('li'), kind = el('b', 'ue-gword ue-gw-' + x.kind, x.kind), name = el(x.page ? 'button' : 'b', x.page ? 'ue-kind' : 'ue-gpart', x.name), w = el('span'); name.dataset.verbatim = '';
        if (x.own) w.dataset.verbatim = ''; x.words.forEach((t) => w.append(el('div', '', t)));
        if (x.page) { name.type = 'button'; name.title = 'Go to it'; name.onclick = () => { close(); go(x); }; }
>>>>>>> origin/main
        li.append(kind, name, w); if (x.page) { const g = el('small', '', x.page.name); g.dataset.verbatim = ''; li.append(g); } ul.append(li);
      }
      if (G.left.length) { const more = el('p', 'ue-hint', 'Too much for one review: these graphs are not drawn.'); body.append(more); const names = el('p', 'ue-hint', G.left.join(', ')); names.dataset.verbatim = ''; body.append(names); }
      body.append(row);
      return body;
    },
  };
  if (LIVE) {
    let on = '';
    let told = null;
    setInterval(() => { // the editor hears which one is in sight: somebody may have worked on it since
      let now = ''; for (const h of hosts) if (h.ctx.active() && h.host.offsetParent) now = h.cam;
      const b = document.querySelector('[data-ue="logic"]'), n = G.since.length ? changes().length : G.asks || G.told ? -2 : -1;
      if (b && n !== told) { told = n; b.hidden = n === -1; b.textContent = n === -2 ? 'What changed' : n < 1 ? 'No difference' : n + (n === 1 ? ' difference' : ' differences'); }
      if (now !== on) { on = now; window.RKLink.tell('graphs', { id: on }); }
    }, 250);
  }
})();

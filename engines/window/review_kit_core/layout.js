/* How a model lies in its texture, as a view of the review: each part in a color of its own, brighter where parts lie over each other, with how
   many points of the texture there are on a centimetre. The data comes from layout.py. Written for the browser built into an editor: no newer syntax here. */
(function () {
  'use strict';
  const L = (window.RK_WINDOW || {}).layout;
  if (!L || !window.ReviewKit || !window.ReviewKit.mount) return;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const COLORS = ['#4aa3ff', '#ffb43a', '#4fd08a', '#ff6f91', '#b18cff', '#35d0d0', '#e8d34a', '#ff8a4a'];
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
  const pieces = L.pieces.map((p, i) => ({ about: p, uv: new Float32Array(bytes(p.uv)), at: new (p.wide ? Uint32Array : Uint16Array)(bytes(p.at)), color: COLORS[i % COLORS.length], on: true, group: p.texture && p.texture[2] ? p.texture[2] : 'own-' + i }));
  let group = pieces[0].group; // parts on another texture lie elsewhere: only the ones on the same are shown together
  const seen = (p) => p.on && p.group === group;
  const shown = (v) => (v >= 100 ? Math.round(v) : v >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100).toLocaleString();
  let dense = false; // colored by how dense it is, not by part
  const hosts = new Set();
  // the part of the texture's plane that all of it is on: at least the texture itself, and at most eight of them beside each other
  const box = (() => {
    let a = 0, b = 0, c = 1, d = 1;
    for (const p of pieces) for (let i = 0; i < p.at.length; i++) { const u = p.uv[2 * p.at[i]], v = p.uv[2 * p.at[i] + 1]; if (u < a) a = u; if (u > c) c = u; if (v < b) b = v; if (v > d) d = v; }
    const cut = (x) => Math.max(-4, Math.min(5, x)), snug = (x, up) => (up ? Math.ceil(x - 0.002) : Math.floor(x + 0.002));
    return { a: cut(snug(a)), b: cut(snug(b)), c: cut(snug(c, true)), d: cut(snug(d, true)), over: a < -4 || b < -4 || c > 5 || d > 5 };
  })();
  const middle = (() => { const all = pieces.map((p) => p.about.density && p.about.density[0]).filter((x) => x).sort((x, y) => x - y); return all.length ? all[all.length >> 1] : 0; })();
  // a part that has as much as most is green, half of it blue, twice as much red
  const heat = (d) => { const k = Math.max(-1, Math.min(1, Math.log(d / middle) / Math.LN2)); return 'hsl(' + Math.round(k < 0 ? 130 - 90 * k : 130 - 130 * k) + ',75%,58%)'; };
  function draw(h) {
    const cv = h.canvas, g = cv.getContext && cv.getContext('2d'), W = cv.width = h.host.offsetWidth || 1600, H = cv.height = h.host.offsetHeight || 900;
    if (!g) return;
    const room = W * 0.3, k = Math.min((W - room - 60) / (box.c - box.a), (H - 60) / (box.d - box.b)), x0 = 30 - box.a * k, y0 = 30 - box.b * k;
    g.clearRect(0, 0, W, H);
    for (let u = box.a; u < box.c; u++) for (let v = box.b; v < box.d; v++) {
      const own = u === 0 && v === 0, n = 8; g.globalAlpha = own ? 1 : 0.45;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? '#22262d' : '#2b3038'; g.fillRect(x0 + (u + i / n) * k, y0 + (v + j / n) * k, k / n + 0.5, k / n + 0.5); }
    }
    g.globalAlpha = 1;
    for (const p of pieces) {
      if (!seen(p)) continue;
      const color = dense ? (p.about.density && middle ? heat(p.about.density[0]) : '#8a93a3') : p.color, many = p.at.length > 30000;
      g.fillStyle = color; g.strokeStyle = color; g.lineWidth = many ? 0.5 : 1;
      for (let i = 0; i + 2 < p.at.length; i += 3) {
        g.beginPath();
        for (let j = 0; j < 3; j++) { const n = 2 * p.at[i + j]; g[j ? 'lineTo' : 'moveTo'](x0 + p.uv[n] * k, y0 + p.uv[n + 1] * k); }
        g.closePath(); g.globalAlpha = 0.28; g.fill(); g.globalAlpha = many ? 0.35 : 0.7; g.stroke();
      }
    }
    g.globalAlpha = 1; g.strokeStyle = '#f4f7fb'; g.lineWidth = 2; g.strokeRect(x0, y0, k, k); // the texture itself
  }
  function legend(h) {
    const side = h.side; side.textContent = '';
    const row = el('div', 'ue-lrow'); side.append(row);
    for (const [on, text] of [[false, 'By part'], [true, 'By density']]) { const b = el('button', dense === on ? 'ue-lon' : '', text); b.type = 'button'; b.setAttribute('aria-pressed', dense === on); b.onclick = () => { dense = on; all(); }; row.append(b); }
    const ul = el('ul'); side.append(ul);
    for (const p of pieces.slice(0, 12)) {
      const li = el('li', seen(p) ? '' : 'ue-loff'), b = el('button'), dot = el('i'), name = el('b', '', p.about.name || '?'), d = p.about.density, w = el('span');
      dot.style.background = dense ? (d && middle ? heat(d[0]) : '#8a93a3') : p.color; name.dataset.verbatim = '';
      b.type = 'button'; b.title = p.group === group ? 'Show or hide it' : 'Show the texture that it lies on'; b.setAttribute('aria-pressed', seen(p)); b.onclick = () => { if (p.group === group) p.on = !p.on; else { group = p.group; p.on = true; } all(); }; b.append(dot, name);
      if (d) { const x = el('strong', '', shown(d[0]) + ' px/cm'); x.dataset.verbatim = ''; w.append(x); if (d[2] > d[1] * 1.3) w.append(el('small', '', 'from ' + shown(d[1]) + ' to ' + shown(d[2]))); } else w.append(el('small', '', 'No texture'));
      if (p.about.texture) { const t = el('small', '', (p.about.texture[2] ? p.about.texture[2] + ', ' : '') + p.about.texture[0] + ' × ' + p.about.texture[1]); t.dataset.verbatim = ''; w.append(t); }
      w.append(el('small', '', p.about.triangles.toLocaleString() + ' triangles'));
      li.append(b, w); ul.append(li);
    }
    if (pieces.length > 12) side.append(el('p', '', 'and ' + (pieces.length - 12) + ' more'));
    if (L.each > 1) side.append(el('p', '', 'One of ' + L.each + ' triangles is drawn'));
    if (box.over) side.append(el('p', '', 'The texture repeats further than this shows'));
  }
  const all = () => { for (const h of hosts) { draw(h); legend(h); } };
  window.ReviewKit.mount('layout', (host) => {
    const h = { host, canvas: el('canvas'), side: el('div', 'ue-lside'), wide: 0 }; host.append(h.canvas, h.side); hosts.add(h); draw(h); legend(h);
    const fit = () => { const w = host.getBoundingClientRect().width; if (w && Math.abs(w - h.wide) > 2) { h.wide = w; host.style.setProperty('--ue-s', (host.offsetWidth / w).toFixed(2)); if (h.canvas.width !== host.offsetWidth) draw(h); } }; // it is shown smaller than it is: its words are not
    let on = false; const see = () => { const now = !!host.offsetParent; if (window.RK_WINDOW.live && window.RKLink && now !== on) { on = now; window.RKLink.tell('layout', { on }); } };
    fit(); const timer = setInterval(() => { fit(); see(); }, 400);
    return { update() {}, destroy() { clearInterval(timer); hosts.delete(h); if (on) window.RKLink.tell('layout', { on: false }); } };
  });
})();

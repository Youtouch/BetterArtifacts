/* The bullet trail page: four cameras on one shot, frame by frame.
   Two kinds of picture, never mixed up. A CAPTURE is a frame rendered beforehand (shots.js: in this example by Blender,
   standing in for the engine). It exists for the values each option came with. As soon as a value is anything else, the
   page draws a SKETCH: the same path, speed, length and width through the same cameras over the empty yard, in plain 2D.
   A sketch shows timing and size truly, and light and texture only roughly, so it always says that it is one. */
(() => {
  const FPS = 60, SHOT = 4, FRAMES = 33, W = 1280, H = 720;
  const MUZZLE = [0, 0, 1.45], HIT = [40, 0, 1.35], RANGE = Math.hypot(40, 0.1);
  const CAMS = {
    shooter: { at: [-0.80, 0.105, 1.565], to: [40, 0, 1.35], fov: 66, name: 'Shooter' },
    side: { at: [20, -21.5, 3], to: [20, 0, 0.7], fov: 90, name: 'Side' },
    target: { at: [41.6, -1.15, 1.72], to: [0, 0.25, 1.5], fov: 66, name: 'Target' },
    muzzle: { at: [0.72, -2, 1.6], to: [0.72, 0, 1.43], fov: 62, name: 'Muzzle' },
  };
  const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (const c of Object.values(CAMS)) { c.f = norm(sub(c.to, c.at)); c.r = norm(cross(c.f, [0, 0, 1])); c.u = cross(c.r, c.f); c.k = W / 2 / Math.tan(c.fov * Math.PI / 360); }
  // a point in the yard, in metres, as pixels in a 1280 by 720 picture; k is how many pixels a metre is there
  const project = (c, p) => { const d = sub(p, c.at), z = dot(d, c.f); return z < 0.05 ? null : { x: W / 2 + dot(d, c.r) * c.k / z, y: H / 2 - dot(d, c.u) * c.k / z, k: c.k / z }; };
  const along = (s) => MUZZLE.map((x, i) => x + (HIT[i] - x) * s / RANGE);
  const FLASH = [[0.19,0.075,0.0],[0.193,-0.052,0.052],[0.137,0.006,-0.08],[0.259,0.023,0.043],[0.118,-0.093,-0.015],[0.108,0.092,-0.058],[0.231,-0.021,0.041],[0.103,-0.033,-0.031],[0.138,0.046,0.011]]; // the tips of its nine flames, in metres from the barrel
  const rnd = (n) => { const x = Math.sin(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };
  const smooth = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return rnd(i) * (1 - u) + rnd(i + 1) * u; };
  const mix = (hex, w, a) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return `rgba(${c.map((x) => Math.round(x + (255 - x) * w)).join(',')},${a})`; };

  const VALUES = ['speed', 'length', 'width', 'lead', 'fade', 'color', 'bright', 'smoke', 'smoke-life'];
  const read = (t) => ({ speed: +t['speed'], length: +t['length'], width: +t['width'], lead: +t['lead'], fade: +t['fade'], color: String(t['color']), bright: +t['bright'], smoke: +t['smoke'], life: +t['smoke-life'] });
  // Where the trail is `n` frames after the shot: from tail to head, in metres from the barrel; null when nothing shows
  const segment = (v, n) => { if (n < 0) return null; const head = v.lead + v.speed * n / FPS, tail = Math.max(0, head - v.length), end = Math.min(head, RANGE); return end - tail > 0.01 ? [tail, end] : null; };
  const segments = (v) => { const out = []; for (let n = 0; n < FRAMES - SHOT; n++) { const s = segment(v, n); if (s) out.push([n, ...s]); else if (v.lead + v.speed * n / FPS > RANGE) break; } return out; };
  const hitAt = (v) => Math.max(0, Math.ceil(Math.max(0, RANGE - v.lead) / v.speed * FPS) - 1) / FPS; // a game shows the hit on the first frame after it

  const cfg = JSON.parse(document.getElementById('rk-config').textContent);
  const today = Object.fromEntries(Object.entries(cfg.tokens).map(([k, spec]) => [k, /(?:^|\s)=(\S+)/.exec(spec)[1]])); // the "=" of each value is what the project has now
  const full = (o) => ({ ...today, ...o.tokens });
  const captured = (t) => cfg.options.find((o) => VALUES.every((k) => String(full(o)[k]) === String(t[k])))?.id || null;
  const pictures = {};
  const picture = (key, src) => { if (!src) return null; const p = pictures[key] ||= Object.assign(new Image(), { src, decoding: 'async' }); return p; };
  const plate = (cam) => picture(cam, SHOTS.plates[cam]);
  const sketching = new Set(); // options whose capture the reviewer has put aside to look at the sketch

  function drawCapture(g, cam, id, f) {
    const s = SHOTS.frames[`${cam}-${id}-${String(f).padStart(2, '0')}`], base = plate(cam), top = s && picture(s[2], SHOTS.pictures[s[2]]);
    if (!base.complete || !base.naturalWidth || (top && !top.naturalWidth)) return false;
    g.drawImage(base, 0, 0, W, H); if (top) g.drawImage(top, s[0], s[1]);
    return true;
  }

  function ribbon(g, pts, scale, fill) { // a band through points { x, y, w }, w its half width
    if (pts.length < 2) return;
    g.beginPath();
    const side = (i, s) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, p = pts[i]; return [p.x - (b.y - a.y) / l * p.w * scale * s, p.y + (b.x - a.x) / l * p.w * scale * s]; };
    for (let i = 0; i < pts.length; i++) g.lineTo(...side(i, 1));
    for (let i = pts.length - 1; i >= 0; i--) g.lineTo(...side(i, -1));
    g.closePath(); g.fillStyle = fill; g.fill();
  }

  function drawSketch(g, cam, v, f) {
    const c = CAMS[cam], base = plate(cam), n = f - SHOT;
    if (!base.complete || !base.naturalWidth) return false;
    g.globalCompositeOperation = 'source-over'; g.drawImage(base, 0, 0, W, H);
    if (n < 0) return true;
    const age = n / FPS, seg = segment(v, n), hit = age - hitAt(v);
    g.save(); g.globalCompositeOperation = 'lighter';
    const dot2 = (p, r, stops) => { if (!p || r <= 0) return; const q = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); for (const [at, col] of stops) q.addColorStop(at, col); g.fillStyle = q; g.fillRect(p.x - r, p.y - r, 2 * r, 2 * r); };
    if (v.smoke > 0) { // a patchy band that drifts up and widens, older nearer the barrel
      const end = Math.min(v.lead + v.speed * age, RANGE), N = 160, pts = [];
      for (let i = 0; i <= N; i++) {
        const s = end * Math.pow(i / N, cam === 'side' ? 1 : 2.2), since = Math.max(0, age - Math.max(0, (s - v.lead) / v.speed)), p = along(s), w = 0.018 + 0.1 * Math.pow(since / 0.35, 0.6), up = Math.min(1, since * 5);
        const q = project(c, [p[0], p[1] + 0.05 * Math.sin(s * 1.3) * up, p[2] + (0.1 * since + 0.035 * Math.sin(s * 0.9 + 1)) * up]);
        const patch = smooth(s * 5) * 0.65 + smooth(s * 13 + 9) * 0.35;
        if (q) pts.push({ x: q.x, y: q.y, w: Math.max(0.6, q.k * w), a: Math.max(0, 1 - since / v.life) * v.smoke * Math.max(0, Math.min(1, (patch - 0.3) * 2.4)) });
      }
      for (const [grow, al] of [[0.95, 0.1], [0.6, 0.16], [0.3, 0.22]]) for (let i = 1; i < pts.length; i++) if (pts[i].a > 0.02) ribbon(g, [pts[i - 1], pts[i]], grow, `rgba(165,178,200,${(al * pts[i].a).toFixed(3)})`);
    }
    if (seg) {
      const [tail, head] = seg, whole = v.lead + v.speed * age, pts = [], low = [];
      for (let i = 0; i <= 40; i++) {
        const u = i / 40, s = tail + (head - tail) * u, k = Math.max(0, Math.min(1, 1 - (whole - s) / Math.max(v.length, 0.01))), p = along(s), q = project(c, p), m = project(c, [p[0], p[1], -p[2]]);
        const r = v.width / 200 * Math.min(1, Math.pow(k * 1.6, 0.7) + 0.02);
        if (q) pts.push({ x: q.x, y: q.y, w: Math.min(q.k * r, 26), k });
        if (m) low.push({ x: m.x, y: m.y, w: Math.min(m.k * r, 20) });
      }
      if (pts.length > 1) {
        const a = pts[0], b = pts[pts.length - 1], line = (w, al) => { const q = g.createLinearGradient(a.x, a.y, b.x + 0.01, b.y); for (let i = 0; i <= 6; i++) { const p = pts[Math.round(i / 6 * (pts.length - 1))]; q.addColorStop(i / 6, mix(v.color, w, Math.min(1, al * v.bright * Math.pow(p.k, v.fade * 0.6)))); } return q; };
        for (const [grow, extra, white, al] of [[4, 22, 0, 0.07], [2.6, 9, 0, 0.16], [1.8, 3, 0.2, 0.55], [1.2, 0.9, 0.8, 1.3]]) ribbon(g, pts.map((p) => ({ ...p, w: p.w * grow + extra * (0.3 + 0.7 * p.k) })), 1, line(white, al));
        ribbon(g, low.map((p) => ({ ...p, w: p.w * 2 + 5 })), 1, mix(v.color, 0, 0.05 * v.bright)); // its reflection in the wet ground
      }
    }
    if (age < 2.5 / FPS) { // the muzzle flash, the same for every version
      const k = 1 - n / 3, size = 0.5 + 0.5 * k, mid = project(c, [0.1, 0, 1.45]);
      if (mid) dot2(mid, Math.min(120, mid.k * 0.2 * size), [[0, `rgba(255,150,60,${0.5 * k})`], [1, 'rgba(255,110,30,0)']]);
      for (const [x, y, z] of FLASH) {
        const pts = []; for (let i = 0; i <= 10; i++) { const u = i / 10, q = project(c, [x * size * (1 - 0.92 * u), y * size * (1 - 0.92 * u), 1.45 + z * size * (1 - 0.92 * u)]); if (q) pts.push({ x: q.x, y: q.y, w: Math.min(40, q.k * (0.016 * k + 0.004) * Math.min(1, Math.pow(u * 1.6, 0.7) + 0.05)) }); }
        ribbon(g, pts, 1.7, `rgba(255,140,50,${0.35 * k})`); ribbon(g, pts, 1, `rgba(255,225,170,${0.4 + 0.6 * k})`);
      }
    }
    if (hit > 0.001 && hit < 0.16) { // and the sparks where it lands
      const k = 1 - hit / 0.16; g.lineCap = 'round';
      for (let i = 0; i < 26; i++) {
        const s = [-(1.5 + 7.5 * rnd(i)), (rnd(i + 40) + rnd(i + 80) - 1) * 6, 1.4 + (rnd(i + 120) + rnd(i + 160) - 1) * 5], at = (t) => project(c, [HIT[0] - 0.02 + s[0] * t, s[1] * t, HIT[2] + s[2] * t - 4.9 * t * t]), a = at(hit), b = at(Math.max(0, hit - 0.018));
        if (a && b) { g.strokeStyle = `rgba(255,200,130,${0.35 + 0.65 * k})`; g.lineWidth = Math.min(8, Math.max(1.5, a.k * 0.014)); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
      }
      if (hit < 1.5 / FPS) { const p = project(c, HIT); if (p) dot2(p, Math.min(150, p.k * 0.35), [[0, 'rgba(255,220,160,.9)'], [1, 'rgba(255,140,50,0)']]); }
    }
    g.restore();
    return true;
  }

  const frameNow = (ctx) => Math.max(0, Math.min(FRAMES - 1, Math.floor(ctx.time() * FPS + 1e-4)));

  ReviewKit.mount('camera', (el, tokens, ctx) => {
    const cam = el.dataset.cam, cv = document.createElement('canvas'), tag = document.createElement('span'), g = cv.getContext?.('2d');
    cv.width = W; cv.height = H; tag.className = 'tag'; el.append(cv, tag);
    let t = tokens, raf = 0, was = '';
    const id0 = captured(t); // have the frames ready before they are asked for
    if (id0 && window.SHOTS) for (let f = SHOT; f < FRAMES; f++) { const k = `${cam}-${id0}-${String(f).padStart(2, '0')}`; if (SHOTS.frames[k]) picture(SHOTS.frames[k][2], SHOTS.pictures[SHOTS.frames[k][2]])?.decode?.().catch(() => {}); }
    const frame = () => {
      raf = requestAnimationFrame(frame);
      if (!g || !el.offsetParent) return;
      const f = frameNow(ctx), id = captured(t), cap = id && !sketching.has(ctx.option), key = `${f}|${cap ? id : JSON.stringify(read(t))}`;
      if (key === was) return;
      if (cap ? drawCapture(g, cam, id, f) : drawSketch(g, cam, read(t), f)) { was = key; tag.textContent = cap ? CAMS[cam].name : `${CAMS[cam].name} · sketch`; tag.classList.toggle('sk', !cap); }
    };
    raf = requestAnimationFrame(frame);
    return { update(n) { t = n; }, destroy() { cancelAnimationFrame(raf); } };
  });

  // The line under the pictures: which kind of picture this is, the frame, and the path with one block for each frame
  ReviewKit.mount('facts', (el, tokens, ctx) => {
    el.innerHTML = '<div class="kind"><b></b><button type="button" data-control="sketch"></button></div><div class="path"><svg viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true"></svg><p></p></div>';
    const [kind, btn, svg, p] = ['b', 'button', 'svg', 'p'].map((s) => el.querySelector(s));
    let t = tokens, raf = 0, was = '';
    btn.addEventListener('click', () => { sketching.has(ctx.option) ? sketching.delete(ctx.option) : sketching.add(ctx.option); was = ''; });
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const f = frameNow(ctx), v = read(t), id = captured(t), cap = id && !sketching.has(ctx.option), key = `${f}|${cap}|${id}|${JSON.stringify(v)}`;
      if (key === was) return; was = key;
      const n = f - SHOT, all = segments(v), step = v.speed / FPS, gap = step - v.length, first = all[0], x = (m) => (m / RANGE * 1000).toFixed(1);
      el.dataset.kind = cap ? 'capture' : 'sketch';
      kind.textContent = cap ? 'Captured frames' : 'Sketch, drawn by this page';
      btn.hidden = !id; btn.textContent = cap ? 'See the sketch instead' : 'Back to the capture';
      svg.innerHTML = `<rect x="0" y="28" width="1000" height="4" class="line"/>` + all.map(([k, a, b]) => `<rect x="${x(a)}" y="${k % 2 ? 32 : 10}" width="${Math.max(2, x(b) - x(a)).toFixed(1)}" height="18" class="${k === n ? 'now' : k < n ? 'past' : ''}"/>`).join('');
      p.textContent = `Frame ${f}. Moves ${step.toFixed(1)} m a frame, ${gap > 0.05 ? `trail ${v.length.toFixed(1)} m: ${gap.toFixed(1)} m gap` : 'no gap between frames'}. Seen for ${all.length} frame${all.length === 1 ? '' : 's'}${first && first[1] > 0.05 ? `, first ${first[1].toFixed(1)} m from the barrel` : ''}.`;
    };
    raf = requestAnimationFrame(frame);
    return { update(n) { t = n; }, destroy() { cancelAnimationFrame(raf); } };
  });
})();

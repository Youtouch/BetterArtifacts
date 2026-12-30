/* What the stand-in for Unreal shows besides what is in the level: an interface screen with two animations, and the sound of
   a rifle that is made from four numbers. Both drawn and made here, from formulas. */
const RKScreens = (() => {
  'use strict';
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ease = (x) => 1 - (1 - clamp(x)) ** 3;
  const BACK = { dark: ['#10151f', '#05070b'], gray: ['#8d8d8d', '#7a7a7a'], light: ['#f1efe9', '#d8d4ca'] };
  const BOSS = 45, HIT = 24; // frames of the two animations

  /** A canvas of the screen: size is how many units wide and high it is laid out, as Unreal's own scale rule has it. */
  function see(size, frame, t) {
    const [w, h] = size, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'), back = BACK[t.behind] || BACK.dark, sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, back[0]); sky.addColorStop(1, back[1]); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const boss = t.animation === 'BossIntro' ? frame / 60 : 9, hit = t.animation === 'TakeDamage' ? frame / HIT : 9;
    const text = (s, x, y, px, weight, color, align = 'left', space = 0) => { g.font = `${weight} ${px}px system-ui,"Segoe UI",sans-serif`; g.textAlign = align; g.fillStyle = color; if ('letterSpacing' in g) g.letterSpacing = space + 'px'; g.fillText(s, x, y); if ('letterSpacing' in g) g.letterSpacing = '0px'; };
    const plate = (x, y, pw, ph, r = 6) => { g.fillStyle = 'rgba(8,12,20,.72)'; g.beginPath(); g.moveTo(x + r * 2, y); g.lineTo(x + pw, y); g.lineTo(x + pw, y + ph - r * 2); g.lineTo(x + pw - r * 2, y + ph); g.lineTo(x, y + ph); g.lineTo(x, y + r * 2); g.closePath(); g.fill(); };
    const bar = (x, y, bw, bh, part, color, ghost) => { g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(x, y, bw, bh); if (ghost) { g.fillStyle = 'rgba(255,240,220,.75)'; g.fillRect(x, y, bw * clamp(ghost), bh); } g.fillStyle = color; g.fillRect(x, y, bw * clamp(part), bh); g.fillStyle = 'rgba(5,7,11,.85)'; for (let i = 1; i < 10; i++) g.fillRect(x + bw * i / 10 - 1, y, 2, bh); };
    const shake = hit < 1 ? Math.sin(hit * 38) * 14 * (1 - hit) : 0;
    g.save(); g.translate(shake, shake * 0.4);
    // the sight
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 3; const cx = w / 2, cy = h / 2;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.beginPath(); g.moveTo(cx + dx * 12, cy + dy * 12); g.lineTo(cx + dx * 28, cy + dy * 28); g.stroke(); }
    // what to do, top left
    g.font = '500 26px system-ui,"Segoe UI",sans-serif'; const goal = String(t['objective-text'] ?? ''), wide = Math.max(250, g.measureText(goal).width + 56);
    plate(48, 48, wide, 96); text('OBJECTIVE', 76, 84, 18, 700, '#ffb454', 'left', 3); text(goal, 76, 122, 26, 500, '#eef3fb');
    // the boss, on top: drops in, then its bar fills
    const drop = ease(boss / 0.35), fill = ease((boss - 0.3) / 0.4), bw = 720, by = 60 - (1 - drop) * 170;
    if (drop > 0) {
      g.globalAlpha = clamp(drop * 1.2); plate(cx - bw / 2 - 28, by, bw + 56, 104, 9);
      text(String(t['boss-name-text'] ?? ''), cx, by + 46, 34, 800, '#fff', 'center', 6 + (1 - drop) * 26); bar(cx - bw / 2, by + 66, bw, 16, (t['boss-health-percent'] ?? 0.82) * fill, t['boss-health-fill-color'] || '#d8432f'); g.globalAlpha = 1;
    }
    // health, bottom left; ammo, bottom right
    const life = +(t['health-percent'] ?? 0.64), lost = hit < 1 ? 0.18 * (1 - ease(hit * 1.4)) : 0;
    plate(48, h - 148, 470, 100); text('+', 74, h - 82, 52, 800, '#6fe0a2'); bar(130, h - 108, 356, 22, life, life < 0.3 ? '#ff5a4f' : '#6fe0a2', hit < 1 ? life + lost : 0);
    plate(w - 330, h - 172, 282, 124); text(String(t.ammo ?? 24), w - 180, h - 82, 84, 800, (t.ammo ?? 24) < 8 ? '#ff5a4f' : '#fff', 'right'); text('/ 120', w - 166, h - 84, 34, 500, 'rgba(255,255,255,.72)'); text('RIFLE', w - 76, h - 138, 18, 700, '#ffb454', 'right', 3);
    g.restore();
    if (hit < 1) { const v = g.createRadialGradient(cx, cy, h * 0.35, cx, cy, w * 0.62); v.addColorStop(0, 'rgba(200,20,10,0)'); v.addColorStop(1, `rgba(200,20,10,${0.75 * (1 - ease(hit))})`); g.fillStyle = v; g.fillRect(0, 0, w, h); }
    return cv;
  }

  /** The sound as the bytes of a .wav file: a crack, a thump under it, and the yard that answers. */
  function sound(t) {
    const rate = 24000, punch = +(t.punch ?? 0.6), tail = +(t.tail ?? 0.35), n = Math.round(rate * (0.35 + tail * 1.3)), out = new Float32Array(n);
    let seed = 7, low = 0, deep = 0; const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
    for (let i = 0; i < n; i++) {
      const s = i / rate, x = noise(); low += (x - low) * 0.22; deep += (x - deep) * 0.05;
      out[i] = x * Math.exp(-s * 95) * 0.75 + low * Math.exp(-s * 26) * 0.6 + Math.sin(2 * Math.PI * (52 * s + 3.2 * (1 - Math.exp(-s * 24)))) * Math.exp(-s * 13) * punch * 0.9 + deep * Math.exp(-s * (9 - tail * 6)) * tail * 1.6;
    }
    for (const [late, by] of [[0.093, 0.3], [0.171, 0.2], [0.262, 0.13]]) for (let i = n - 1, d = Math.round(late * rate); i >= d; i--) out[i] += out[i - d] * by * tail * 1.4;
    const peak = out.reduce((m, x) => Math.max(m, Math.abs(x)), 0.01), b = new DataView(new ArrayBuffer(44 + n * 2)), put = (at, s) => { for (let i = 0; i < s.length; i++) b.setUint8(at + i, s.charCodeAt(i)); };
    put(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); put(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); put(36, 'data'); b.setUint32(40, n * 2, true);
    const loud = Math.min(1, 0.55 + punch * 0.45); for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, out[i] / peak * loud * 32000 * Math.min(1, (n - i) / 400), true);
    return new Uint8Array(b.buffer);
  }
  const url = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return 'data:audio/wav;base64,' + btoa(s); };
  return { see, sound, url, BOSS, HIT };
})();
if (typeof module !== 'undefined') module.exports = RKScreens;

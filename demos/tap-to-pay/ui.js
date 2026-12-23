// Everything flat in the Pocketfern app, drawn once at twice its size: words, rows, icons, the card's print, the receipt.
// Moving parts of the screen (ring, check, sheet) are not here: the glass shader draws those, so nothing is redrawn while it plays.
export const UW = 390, UH = 836, INK = '#17211c', PAPER = '#fbf9f4', MUTE = '#6f7a72';
export const FONT = 'Figtree, "Avenir Next", "Segoe UI", system-ui, sans-serif';
export const AMOUNT = '$18.50', SHOP = 'Harbor Coffee';
export function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

export function text(c, s, x, y, size, { w = 500, color = INK, align = 'left', track = 0 } = {}) {
  c.font = `${w} ${size}px ${FONT}`; c.fillStyle = color; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  const tr = track * size, len = c.measureText(s).width + tr * (s.length - 1);
  let at = align === 'center' ? x - len / 2 : align === 'right' ? x - len : x;
  if (!tr) { c.fillText(s, at, y); return len; }
  for (let i = 0; i < s.length; i++) { c.fillText(s[i], at, y); at += c.measureText(s.slice(i, i + 2)).width - (s[i + 1] ? c.measureText(s[i + 1]).width : 0) + tr; }
  return len;
}
export function box(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

/** One fern frond: a bending stem with paired leaflets, each one toothed. From (0,0) up to length L. */
export function frond(c, L, bend = .5, wide = .36, teeth = true, n = 21, fat = 1) {
  let x = 0, y = 0, a = -Math.PI / 2; const ds = L / n; c.lineWidth = L * .009;
  for (let i = 0; i < n; i++) {
    const s = i / n; a += bend / n * (1 + s); const nx = x + Math.cos(a) * ds, ny = y + Math.sin(a) * ds;
    c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke(); x = nx; y = ny;
    if (s < .1) continue;
    const len = L * wide * Math.pow(Math.sin(Math.PI * Math.min(1, .16 + s * .84)), .75) * (1 - s * .35);
    for (const side of [-1, 1]) {
      c.save(); c.translate(x, y); c.rotate(a + side * (1.12 - s * .35)); c.beginPath(); c.moveTo(0, 0);
      const k = teeth ? 7 : 1, h = L * .021 * fat * (1 - s * .55);
      if (teeth) { for (let j = 1; j <= k; j++) { const u = j / k, hh = h * Math.sin(Math.PI * Math.min(1, u * .8 + .18)); c.lineTo(len * (u - .5 / k), -hh * 1.15); c.lineTo(len * u, -hh * .45); } for (let j = k; j > 0; j--) { const u = j / k, hh = h * Math.sin(Math.PI * Math.min(1, u * .8 + .18)); c.lineTo(len * u, hh * .45); c.lineTo(len * (u - .5 / k), hh * 1.15); } }
      else { c.quadraticCurveTo(len * .45, -h * 1.5, len, 0); c.quadraticCurveTo(len * .45, h * 1.5, 0, 0); }
      c.fill(); c.restore();
    }
  }
}
export function logo(c, x, y, s, color) { c.save(); c.translate(x, y + s * .5); c.fillStyle = c.strokeStyle = color; c.rotate(.18);
  c.lineWidth = s * .07; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(0, -s * .6, s * .16, -s); c.stroke();
  for (let i = 0; i < 4; i++) for (const d of [-1, 1]) { const v = .2 + i * .2, l = s * (.46 - i * .08); c.save(); c.translate(s * .16 * v * v, -s * v); c.rotate(-Math.PI / 2 + d * 1.02); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * .5, -s * .13, l, 0); c.quadraticCurveTo(l * .5, s * .13, 0, 0); c.fill(); c.restore(); }
  c.restore(); }

const ICON = {
  cup(c) { c.beginPath(); c.moveTo(-8, -5); c.lineTo(-6.4, 6); c.quadraticCurveTo(-6, 8, -4, 8); c.lineTo(3, 8); c.quadraticCurveTo(5, 8, 5.4, 6); c.lineTo(7, -5); c.closePath(); c.stroke(); c.beginPath(); c.arc(7.4, -.4, 3.6, -1.3, 1.6); c.stroke(); c.beginPath(); c.moveTo(-3, -12); c.quadraticCurveTo(-5, -10, -3, -8); c.moveTo(2, -12); c.quadraticCurveTo(0, -10, 2, -8); c.stroke(); },
  person(c) { c.beginPath(); c.arc(0, -4.4, 4.2, 0, 7); c.stroke(); c.beginPath(); c.arc(0, 10, 8.4, Math.PI * 1.12, Math.PI * 1.88); c.stroke(); },
  rail(c) { box(c, -7, -9, 14, 14, 4); c.stroke(); c.beginPath(); c.moveTo(-7, -1.5); c.lineTo(7, -1.5); c.moveTo(-4, 5); c.lineTo(-7, 9.5); c.moveTo(4, 5); c.lineTo(7, 9.5); c.stroke(); c.beginPath(); c.arc(-3, 1.8, .7, 0, 7); c.arc(3, 1.8, .7, 0, 7); c.stroke(); },
  send(c) { c.beginPath(); c.moveTo(-6, 6); c.lineTo(6, -6); c.moveTo(-3, -6); c.lineTo(6, -6); c.lineTo(6, 3); c.stroke(); },
  ask(c) { c.beginPath(); c.moveTo(6, -6); c.lineTo(-6, 6); c.moveTo(3, 6); c.lineTo(-6, 6); c.lineTo(-6, -3); c.stroke(); },
  split(c) { c.beginPath(); c.moveTo(0, 8); c.lineTo(0, 1); c.quadraticCurveTo(0, -3, -6, -7); c.moveTo(0, 1); c.quadraticCurveTo(0, -3, 6, -7); c.moveTo(-6.4, -2.4); c.lineTo(-6.4, -7.4); c.lineTo(-1.6, -7.4); c.moveTo(6.4, -2.4); c.lineTo(6.4, -7.4); c.lineTo(1.6, -7.4); c.stroke(); },
  wave(c) { for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(-9, 0, 6 + i * 5.4, -.72, .72); c.stroke(); } },
};
function icon(c, name, x, y, k, color, lw = 1.9) { c.save(); c.translate(x, y); c.scale(k, k); c.strokeStyle = color; c.lineWidth = lw; c.lineCap = c.lineJoin = 'round'; ICON[name](c); c.restore(); }
function mix(a, b, k) { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), x = p(a), y = p(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join()})`; }

function layer(h, k = 2) { const cv = canvas(UW * k, h * k), c = cv.getContext('2d'); c.scale(k, k); c.fillStyle = PAPER; c.fillRect(0, 0, UW, h); return [cv, c]; }
function merchant(c, y, accent, round) {
  box(c, 24, y, 342, 72, round); c.fillStyle = '#f0ede4'; c.fill();
  box(c, 36, y + 12, 48, 48, Math.min(24, round * .72)); c.fillStyle = mix('#ffffff', accent, .16); c.fill(); icon(c, 'cup', 60, y + 37.5, 1.12, accent, 2);
  text(c, SHOP, 98, y + 33, 19, { w: 600 }); text(c, 'Pier 4, Table 6', 98, y + 53, 14.5, { color: MUTE });
}
/** The part under the card, from y 336: `kind` pay, wait, done, check. */
export function lower(kind, accent, round) {
  const [cv, c] = layer(500), cx = UW / 2;
  if (kind !== 'check') {
    text(c, kind === 'done' ? 'Approved' : 'Paying', cx, 122, 17, { w: 600, color: kind === 'done' ? accent : MUTE, align: 'center' });
    text(c, AMOUNT, cx, 180, 56, { w: 700, align: 'center', track: -.035 });
    text(c, 'Card ending 4471', cx, 209, 14.5, { color: MUTE, align: 'center' });
    merchant(c, 300, accent, round);
    const hint = { pay: 'Hold near the reader', wait: 'Talking to the bank', done: 'You can put your phone away' }[kind];
    if (kind === 'pay') { const w = 172; icon(c, 'wave', cx - w / 2 - 4, 412, .8, accent, 2.6); text(c, hint, cx - w / 2 + 14, 418, 17, { w: 600 }); } else text(c, hint, cx, 418, 17, { w: 600, color: MUTE, align: 'center' });
  } else {
    text(c, 'Payment complete', cx, 246, 31, { w: 700, align: 'center', track: -.02 });
    text(c, `${AMOUNT} to ${SHOP}`, cx, 277, 18, { color: MUTE, align: 'center' });
    box(c, 24, 308, 342, 60, round); c.fillStyle = accent; c.fill(); text(c, 'Done', cx, 345, 19, { w: 600, color: '#fff', align: 'center' });
  }
  return cv;
}
function bud(c, x, y, r) { c.save(); c.translate(x, y); for (const [n, k, col] of [[7, 1, '#ffd9cc'], [6, .62, '#fff1ea']]) for (let i = 0; i < n; i++) { c.save(); c.rotate((i + (k < 1 ? .5 : 0)) / n * Math.PI * 2); c.fillStyle = col; c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(r * .55 * k, -r * .35 * k, r * .42 * k, -r * k, 0, -r * k); c.bezierCurveTo(-r * .42 * k, -r * k, -r * .55 * k, -r * .35 * k, 0, 0); c.fill(); c.strokeStyle = '#e59a86'; c.lineWidth = .7; c.stroke(); c.restore(); } c.fillStyle = '#f0a83c'; c.beginPath(); c.arc(0, 0, r * .17, 0, 7); c.fill(); c.restore(); }
/** The wallet sheet that comes back up when it is over: balance, actions, history. */
export function sheet(accent, round, kind) {
  const [cv, c] = layer(512); c.fillStyle = '#ffffff'; c.fillRect(0, 0, UW, 512);
  box(c, UW / 2 - 20, 10, 40, 5, 3); c.fillStyle = '#d9d8d1'; c.fill();
  text(c, 'Balance', 26, 50, 16, { w: 600, color: MUTE }); text(c, '$1,284.10', 24, 97, 46, { w: 700, track: -.035 });
  box(c, 268, 68, 98, 34, 17); c.fillStyle = mix('#ffffff', accent, .14); c.fill(); text(c, `\u2212${AMOUNT}`, 317, 91, 17, { w: 700, color: accent, align: 'center' });
  [['send', 'Send'], ['ask', 'Request'], ['split', 'Split']].forEach(([i, l], n) => { const w = 107, x = 24 + n * (w + 10.5); box(c, x, 122, w, 50, Math.min(25, round)); c.fillStyle = n ? '#f0ede4' : INK; c.fill(); icon(c, i, x + 20, 147, .8, n ? INK : '#fff', 2.4); text(c, l, x + 35, 152.6, 15.5, { w: 600, color: n ? INK : '#fff' }); });
  box(c, 16, 192, 358, 70, Math.min(24, round)); c.fillStyle = kind === 'check' ? accent : mix('#ffffff', accent, .1); c.fill();
  if (kind === 'receipt') { c.fillStyle = '#fffdf4'; c.strokeStyle = '#d8d2bf'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(16, 188); c.lineTo(374, 188); for (let x = 374, i = 0; x > 16.1; x -= 358 / 40, i++) c.lineTo(x, i % 2 ? 268 : 262); c.lineTo(16, 262); c.closePath(); c.fill(); c.stroke(); }
  const first = { check: 'Paid', card: 'Just now', receipt: 'Receipt kept, 3 items' }[kind] || 'Just now';
  [['cup', SHOP, first, `\u2212${AMOUNT}`, accent], ['person', 'Theo Lindqvist', 'Paid you back', '+$42.00', '#e0703f'], ['rail', 'Northline Rail', 'This morning', '\u2212$3.20', '#5b6fd6'], ['person', 'Ines Aldana', 'Yesterday', '\u2212$27.00', '#b3539a']].forEach(([i, a, b, m, col], n) => {
    const y = 227 + n * 70; c.beginPath(); c.arc(50, y, 23, 0, 7); const solid = !n && kind === 'check'; c.fillStyle = solid ? '#fff' : n ? mix('#ffffff', col, .14) : col; c.fill(); if (solid) { c.strokeStyle = accent; c.lineWidth = 5; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(40, y + 1); c.lineTo(47, y + 8); c.lineTo(60, y - 7); c.stroke(); } else if (!n && kind === 'bloom') bud(c, 50, y, 19); else icon(c, i, 49.5, y + 1, .95, n ? col : '#fff', 2.1);
    text(c, a, 86, y - 2, 18, { w: 600, color: solid ? '#fff' : INK }); text(c, b, 86, y + 18, 14.5, { color: solid ? '#fff' : MUTE }); text(c, m, 362, y + 6, 18, { w: 700, align: 'right', color: solid ? '#fff' : m[0] === '+' ? accent : INK }); });
  return cv;
}
export function top(accent) {
  const cv = canvas(780, 208), c = cv.getContext('2d'); c.scale(2, 2); c.fillStyle = PAPER; c.fillRect(0, 0, UW, 104);
  text(c, '8:24', 34, 37, 16.5, { w: 700 });
  c.fillStyle = INK; for (let i = 0; i < 4; i++) { box(c, 297 + i * 5.4, 36 - (4 + i * 2.7), 3.6, 4 + i * 2.7, 1.2); c.fill(); }
  c.strokeStyle = INK; c.lineWidth = 1.5; box(c, 327, 25, 24, 12, 4); c.stroke(); box(c, 329.4, 27.4, 15, 7.2, 2); c.fill(); box(c, 352.6, 29, 2, 4.4, 1); c.fill();
  logo(c, 34, 79, 21, accent); text(c, 'Pocketfern', 50, 86, 21, { w: 700, track: -.02 });
  c.beginPath(); c.arc(349, 78, 16, 0, 7); c.fillStyle = mix('#ffffff', accent, .2); c.fill(); text(c, 'MI', 349, 83, 13, { w: 700, color: accent, align: 'center' });
  return cv;
}
/** The card's print as a mask: red words, green raised fern, blue the stamp. */
export function cardPrint(back) {
  const cv = canvas(1024, 641), c = cv.getContext('2d'), k = 1024 / 342; c.fillStyle = '#000'; c.fillRect(0, 0, 1024, 641); c.scale(k, k); c.globalCompositeOperation = 'lighter';
  c.fillStyle = c.strokeStyle = '#0f0';
  const fern = (x, y, r, L, b) => { c.save(); c.translate(x, y); c.rotate(r); c.lineCap = 'round'; c.globalAlpha = .8; frond(c, L, b, .36, false, 13, 2.1); c.restore(); }, calm = (x, y, rx, ry) => { c.save(); c.globalCompositeOperation = 'destination-out'; c.translate(x, y); c.scale(rx, ry); const g = c.createRadialGradient(0, 0, .55, 0, 0, 1); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore(); c.save(); c.globalCompositeOperation = 'destination-over'; c.fillStyle = '#000'; c.fillRect(0, 0, 342, 215); c.restore(); };
  if (!back) {
    fern(214, 236, .3, 250, -.7); fern(300, 230, .55, 190, -.9);
    const R = '#f00'; logo(c, 32, 36, 24, R); text(c, 'Pocketfern', 50, 43, 22, { w: 700, color: R, track: -.02 });
    text(c, 'MARA IVES', 24, 190, 13.5, { w: 600, color: R, track: .06 }); text(c, '\u2022\u2022 4471', 318, 190, 16, { w: 600, color: R, align: 'right', track: .04 });
    // chip
    c.strokeStyle = R; c.lineWidth = 1.3; box(c, 24, 84, 42, 32, 7); c.stroke(); c.beginPath(); c.moveTo(24, 95); c.lineTo(37, 95); c.lineTo(37, 105); c.lineTo(24, 105); c.moveTo(66, 95); c.lineTo(53, 95); c.lineTo(53, 105); c.lineTo(66, 105); c.moveTo(37, 95); c.lineTo(41, 84); c.moveTo(53, 95); c.lineTo(49, 84); c.moveTo(37, 105); c.lineTo(41, 116); c.moveTo(53, 105); c.lineTo(49, 116); c.stroke();
    icon(c, 'wave', 86, 100, .72, R, 2.6);
    c.save(); c.translate(252, 62); c.rotate(-.13); const B = '#00f'; c.strokeStyle = B; c.lineWidth = 2.4; box(c, -62, -27, 124, 54, 11); c.stroke(); text(c, AMOUNT, 0, 5, 27, { w: 700, color: B, align: 'center', track: -.02 }); text(c, 'PAID 8:24', 0, 20, 10.5, { w: 700, color: B, align: 'center', track: .12 }); c.restore();
  } else {
    fern(40, 240, .25, 260, .5); fern(330, 236, -.35, 240, -.6); calm(171, 112, 150, 92);
    const R = '#f00'; text(c, 'Approved', 171, 66, 19, { w: 600, color: R, align: 'center' }); text(c, AMOUNT, 171, 134, 76, { w: 700, color: R, align: 'center', track: -.04 }); text(c, SHOP, 171, 168, 19, { w: 600, color: R, align: 'center' });
  }
  return cv;
}
/** Three lines and a total, in type that reads from across the room. */
export const RECEIPT = [800, 880];
export function receipt() {
  const [W, H] = RECEIPT, cv = canvas(W, H), c = cv.getContext('2d'), I = '#1c2923', L = 58, R = W - L; c.fillStyle = '#fdfcf8'; c.fillRect(0, 0, W, H);
  logo(c, L + 26, 92, 74, '#12805f'); text(c, SHOP, L + 76, 142, 74, { w: 700, color: I, track: -.03 });
  const dash = (y) => { c.fillStyle = '#b3b8ad'; for (let x = L; x < R - 8; x += 24) c.fillRect(x, y, 14, 5); };
  dash(214); [['2 flat whites', '9.40'], ['Cardamom bun', '5.10'], ['Tip', '4.00']].forEach(([a, b], i) => { text(c, a, L, 304 + i * 84, 56, { color: I }); text(c, b, R, 304 + i * 84, 56, { w: 600, color: I, align: 'right' }); });
  dash(530); text(c, 'Total', L, 672, 70, { w: 700, color: I }); text(c, AMOUNT, R, 682, 128, { w: 700, color: I, align: 'right', track: -.04 });
  let x = L, s = 7; c.fillStyle = I; while (x < R - 8) { s = (s * 37 + 11) % 101; const w = 5 + s % 4 * 4; c.fillRect(x, 748, Math.min(w, R - x), 78); x += w + 6 + s % 3 * 4; }
  return cv;
}
/** Fern shadows for the wall: soft copies come from the smaller sizes of this picture. */
export function gobo() {
  const cv = canvas(512, 512), c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, 512, 512); c.fillStyle = c.strokeStyle = '#fff'; c.lineCap = 'round';
  c.save(); c.translate(256, 505); frond(c, 470, .45, .44, false, 17, 1.55); c.restore(); return cv;
}

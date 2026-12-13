// Jumper: a tiny platformer that shows how a game exposes knobs to BetterArtifacts.
// Every value worth tuning is a knob; the code never needs editing to try a new feel.

const P = ba.knobs('player', {
  speed: { default: 4.2, min: 1, max: 10, step: 0.1, note: 'max run speed, px/frame' },
  accel: { default: 0.6, min: 0.05, max: 2, step: 0.05 },
  jump: { default: 11, min: 4, max: 20, step: 0.25, note: 'jump impulse' },
  size: { default: 30, min: 14, max: 60, step: 1 },
});
const W = ba.knobs('world', {
  gravity: { default: 0.6, min: 0.1, max: 1.5, step: 0.01 },
  friction: { default: 0.8, min: 0, max: 1, step: 0.01, note: 'ground slowdown when no input' },
  coyote: { default: 6, min: 0, max: 15, step: 1, note: 'frames you can still jump after leaving a ledge' },
  jumpCut: { default: true, note: 'release jump early for a shorter hop' },
});
const UI = ba.knobs('ui', {
  bg: '#1b2030',
  accent: '#7aa2ff',
  platform: '#3a4357',
  hud: { default: 'top-left', options: ['top-left', 'top-right', 'bottom'] },
  font: { default: 'monospace', options: ['monospace', 'system-ui', 'serif'] },
  shake: { default: true, note: 'screen shake on death' },
});
const hero = ba.image('sprite.hero', 'assets/hero.svg', { group: 'sprite' });
const sfxJump = ba.sound('sfx.jump', 'assets/jump.wav', { group: 'sfx', volume: 0.5 });
const sfxCoin = ba.sound('sfx.coin', 'assets/coin.wav', { group: 'sfx', volume: 0.5 });

const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
function resize() {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
}
addEventListener('resize', resize);
resize();

// Fixed, seeded level so every variant is judged on the same layout.
function rng(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}
const level = (() => {
  const r = rng(7);
  const plats = [{ x: -200, y: 400, w: 700, h: 40 }];
  const coins = [];
  const spikes = [];
  let x = 560;
  for (let i = 0; i < 40; i++) {
    const w = 120 + r() * 180;
    const y = 260 + r() * 200;
    plats.push({ x, y, w, h: 24 });
    if (r() < 0.7) coins.push({ x: x + w / 2, y: y - 50, got: false });
    if (i > 2 && r() < 0.25) spikes.push({ x: x + w * (0.2 + r() * 0.5), y, w: 28 });
    x += w + 70 + r() * 110;
  }
  return { plats, coins, spikes, end: x };
})();

const keys = new Set();
addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space', 'KeyA', 'KeyD', 'KeyW', 'KeyZ'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
const left = () => keys.has('ArrowLeft') || keys.has('KeyA');
const right = () => keys.has('ArrowRight') || keys.has('KeyD');
const jumpKey = () => keys.has('ArrowUp') || keys.has('Space') || keys.has('KeyW') || keys.has('KeyZ');

const p = { x: 0, y: 300, vx: 0, vy: 0, ground: false, sinceGround: 99, jumpHeld: false };
let score = 0;
let deaths = 0;
let shake = 0;
let camX = 0;

function respawn() {
  p.x = 0; p.y = 300; p.vx = 0; p.vy = 0;
  deaths++;
  ba.track('death');
  if (UI.shake.v) shake = 12;
}

function step() {
  const s = P.size.v;
  const dir = (right() ? 1 : 0) - (left() ? 1 : 0);
  if (dir) p.vx += dir * P.accel.v;
  else if (p.ground) p.vx *= W.friction.v;
  p.vx = Math.max(-P.speed.v, Math.min(P.speed.v, p.vx));

  const wantJump = jumpKey();
  if (wantJump && !p.jumpHeld && p.sinceGround <= W.coyote.v) {
    p.vy = -P.jump.v;
    p.sinceGround = 99;
    sfxJump.play();
    ba.track('jump');
  }
  if (!wantJump && p.vy < -2 && W.jumpCut.v) p.vy *= 0.6;
  p.jumpHeld = wantJump;

  p.vy += W.gravity.v;
  p.x += p.vx;
  p.y += p.vy;
  p.ground = false;
  for (const pl of level.plats) {
    if (p.x + s > pl.x && p.x < pl.x + pl.w && p.y + s > pl.y && p.y + s - p.vy <= pl.y + 1 && p.vy >= 0) {
      p.y = pl.y - s;
      p.vy = 0;
      p.ground = true;
    }
  }
  p.sinceGround = p.ground ? 0 : p.sinceGround + 1;

  for (const c of level.coins) {
    if (!c.got && Math.abs(p.x + s / 2 - c.x) < s / 2 + 8 && Math.abs(p.y + s / 2 - c.y) < s / 2 + 8) {
      c.got = true;
      score++;
      sfxCoin.play();
      ba.track('coin');
    }
  }
  for (const sp of level.spikes) {
    if (p.x + s > sp.x && p.x < sp.x + sp.w && p.y + s > sp.y - 16 && p.y + s <= sp.y + 2) respawn();
  }
  if (p.y > 900) respawn();
  if (p.x > level.end) {
    ba.track('finish');
    p.x = 0; p.y = 300;
    for (const c of level.coins) c.got = false;
  }
  camX += (p.x - camX - 200) * 0.12;
  if (shake > 0) shake--;
}

function draw() {
  const scale = canvas.height / 600;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = UI.bg.v;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const sx = shake ? (Math.random() - 0.5) * shake : 0;
  const sy = shake ? (Math.random() - 0.5) * shake : 0;
  ctx.setTransform(scale, 0, 0, scale, -camX * scale + sx, sy);

  ctx.fillStyle = UI.platform.v;
  for (const pl of level.plats) ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
  ctx.fillStyle = '#ff5c7a';
  for (const sp of level.spikes) {
    for (let i = 0; i < sp.w; i += 14) {
      ctx.beginPath();
      ctx.moveTo(sp.x + i, sp.y);
      ctx.lineTo(sp.x + i + 7, sp.y - 16);
      ctx.lineTo(sp.x + i + 14, sp.y);
      ctx.fill();
    }
  }
  ctx.fillStyle = UI.accent.v;
  for (const c of level.coins) {
    if (c.got) continue;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  const s = P.size.v;
  if (hero.img.complete && hero.img.naturalWidth) ctx.drawImage(hero.img, p.x, p.y, s, s);
  else {
    ctx.fillStyle = UI.accent.v;
    ctx.fillRect(p.x, p.y, s, s);
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const fs = 18 * scale;
  ctx.font = `${fs}px ${UI.font.v}`;
  ctx.fillStyle = '#fff';
  const text = `coins ${score}   deaths ${deaths}`;
  const tw = ctx.measureText(text).width;
  const pos = UI.hud.v;
  const x = pos === 'top-right' ? canvas.width - tw - 16 * scale : pos === 'bottom' ? (canvas.width - tw) / 2 : 16 * scale;
  const y = pos === 'bottom' ? canvas.height - 20 * scale : 32 * scale;
  ctx.fillText(text, x, y);
  if (score === 0 && deaths === 0 && p.x < 300) {
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    ctx.fillText('arrows or WASD to move, space to jump', x, y + 28 * scale);
  }
}

function loop() {
  step();
  draw();
  requestAnimationFrame(loop);
}
loop();

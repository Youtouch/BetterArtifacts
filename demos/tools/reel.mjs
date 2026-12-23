#!/usr/bin/env node
// The launch clip: the four showpieces in use in a real Chrome, frame by frame on a clock of our own.
//   node demos/tools/reel.mjs <scene> <out dir>     (scenes below; run several at once, join them with ffmpeg)
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
const FPS = 30, W = 1280, H = 720, [, , name, OUT = 'out'] = process.argv;
const at = (sel, fx = .5, fy = .5) => ({ sel, fx, fy }), pic = (o) => `.rk-stage[data-opt="${o}"], .rk-frame[data-opt="${o}"] .rk-stage`;
// each act: { t, to: a place, dur } moves the pointer; { t, click } presses there; { t, down|up } holds the button; { t, key }, { t, type }, { t, say }
const SCENES = {
  one: { page: 'emberwing', secs: 5.2, start: .05, acts: [
    { t: 0, say: 'Four ideas, side by side, live' }, { t: 1.75, to: at('[data-view="wipe"]'), dur: .6 }, { t: 2.4, click: 1, say: 'Slide between them' },
    { t: 2.5, wipeTo: .5, dur: .3 }, { t: 2.85, down: 1 }, { t: 2.87, wipeTo: .24, dur: .8 }, { t: 3.75, wipeTo: .8, dur: 1.1 }, { t: 5.0, up: 1 } ] },
  draw: { page: 'emberwing', secs: 3.6, start: 1.7, acts: [
    { t: 0, js: "document.querySelector('[data-view=\"single\"]').click()" }, { t: 0, say: 'Draw on it. Say what you mean.' },
    { t: .3, js: "document.querySelector('button[aria-label=\"Pause\"]').click()" }, { t: .32, key: 'o' },
    { t: .1, stage: [.42, .03], dur: .5 }, { t: .75, down: 1 }, { t: .77, stage: [.61, .34], dur: .6 }, { t: 1.45, up: 1 }, { t: 1.75, type: 'This one. Chills.', every: .055 }, { t: 2.95, key: 'Enter' } ] },
  two: { page: 'sunward', secs: 6.6, start: .55, acts: [
    { t: 0, say: 'Play every version before you pick' }, { t: 1.2, to: at('.rk-screen[data-option="a"] [data-control="play"]'), dur: .8 }, { t: 2.1, click: 1 }, { t: 2.3, hide: 1 }, { t: 2.75, keydown: 'ArrowLeft' }, { t: 3.05, keyup: 'ArrowLeft' }, { t: 3.0, keydown: ' ' }, { t: 3.9, keydown: 'ArrowRight' }, { t: 4.2, keyup: 'ArrowRight' }, { t: 5.0, keydown: 'ArrowRight' }, { t: 5.25, keyup: 'ArrowRight' } ] },
  three: { page: 'tap-to-pay', secs: 5.4, start: .1, acts: [
    { t: 0, say: 'Not only for games' }, { t: 2.3, to: at('.rk-pbody [type="radio"], .rk-panel [type="radio"]', .5, .5), nth: 3, dur: .8 }, { t: 3.15, click: 1, say: 'Pick one, say why' }, { t: 3.35, to: at('textarea[data-note], .rk-pbody textarea', .3, .4), dur: .4 }, { t: 3.8, click: 1 }, { t: 3.9, type: 'Lovely. Twice as fast?', every: .045 } ] },
  four: { page: 'lowlight', secs: 3.4, start: 5.5, acts: [
    { t: 0, say: 'Posters, sound, film, apps' }, { t: .9, js: "document.querySelector('[data-view=\"single\"]').click()" }, { t: 0, hide: 1 } ] },
};
const S = SCENES[name], dir = `/tmp/reel-${name}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); mkdirSync(OUT, { recursive: true });
execFileSync(process.execPath, ['tools/build.mjs', `examples/${S.page}/index.html`, `/tmp/reel-page-${name}`], { stdio: 'inherit' });
const exe = execFileSync('bash', ['-c', 'command -v google-chrome || command -v chromium']).toString().trim();
const b = await chromium.launch({ headless: true, executablePath: exe, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5, colorScheme: 'dark' }), p = await ctx.newPage();
p.on('pageerror', (e) => console.log(name, 'ERROR', e.message));
await p.addInitScript(() => {
  try { localStorage.setItem('rk:coach:1', '1'); } catch {}
  let now = 0, q = [], id = 1; const d0 = Date.now(); performance.now = () => now; Date.now = () => d0 + now;
  window.requestAnimationFrame = (f) => { q.push([id, f]); return id++; }; window.cancelAnimationFrame = (n) => { q = q.filter((x) => x[0] !== n); };
  window.__tick = (ms) => { now += ms; const run = q; q = []; for (const [, f] of run) try { f(now); } catch (e) { console.error(e); } };
  addEventListener('DOMContentLoaded', () => {
    const l = document.createElement('div'); l.id = 'reel'; l.setAttribute('aria-hidden', 'true');
    l.innerHTML = `<div class="cap"></div><svg class="cur" width="30" height="38" viewBox="0 0 15 19"><path d="M1 1v14.2l3.6-3.3 2.4 5.6 2.6-1.1-2.4-5.5h5z" fill="#fff" stroke="#111" stroke-width="1.1" stroke-linejoin="round"/></svg><i class="tap"></i>`;
    const s = document.createElement('style'); s.textContent = `#reel{position:fixed;inset:0;z-index:2147483647;pointer-events:none}#reel .cur{position:absolute;left:0;top:0;filter:drop-shadow(0 2px 4px #0008)}#reel .tap{position:absolute;width:44px;height:44px;margin:-22px;border-radius:50%;background:#ffffff55;border:2px solid #fff;opacity:0}#reel .cap{position:absolute;left:44%;bottom:84px;transform:translateX(-50%);padding:13px 26px;border-radius:40px;background:#fff;color:#0b0d13;font:700 27px/1.1 Figtree,Inter,system-ui,sans-serif;letter-spacing:-.01em;box-shadow:0 10px 40px #000a;white-space:nowrap;opacity:0}`;
    document.head.append(s); document.body.append(l);
  });
});
await p.goto(pathToFileURL(`/tmp/reel-page-${name}/index.html`).href, { waitUntil: 'load' });
const tick = (ms) => p.evaluate((m) => window.__tick(m), ms), rest = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 5; i++) { await tick(0); await rest(80); }
if (S.start) { await tick(S.start * 1000); await tick(0); }
let cur = [W * .62, H * .86], from = cur, goal = null, cap = '', capT = -9, tap = -9, hidden = false, wipe = .5; const acts = S.acts.map((a) => ({ ...a }));
const place = async (sel, fx, fy, nth = 0) => { const r = await p.evaluate(([s, n]) => { const e = [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length)[n]; if (!e) return null; const q = e.getBoundingClientRect(); return [q.left, q.top, q.width, q.height]; }, [sel, nth]); if (!r) { console.log(name, 'not found', sel); return cur; } return [r[0] + r[2] * fx, r[1] + r[3] * fy]; };
const ease = (k) => (k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
for (let f = 0; f < S.secs * FPS; f++) {
  const t = f / FPS;
  for (const a of acts) if (!a.done && t >= a.t) { a.done = true;
    if (a.say !== undefined) { cap = a.say; capT = t; }
    if (a.hide) hidden = true;
    if (a.to) { from = cur; goal = { at: t, dur: a.dur, p: a.wipe ? await place('.rk-stages .rk-vp, .rk-vp', a.wipe, .56) : await place(a.to.sel, a.to.fx, a.to.fy, a.nth || 0) }; }
    if (a.wipeTo) { from = cur; goal = { at: t, dur: a.dur, p: await place('.rk-stages .rk-vp, .rk-vp', a.wipeTo, .56) }; }
    if (a.stage) { from = cur; goal = { at: t, dur: a.dur, p: await place('.rk-stage', a.stage[0], a.stage[1]) }; }
    if (a.click) { tap = t; await p.mouse.move(...cur); await p.mouse.down(); await p.mouse.up(); await rest(160); await tick(0); }
    if (a.down) { tap = t; await p.mouse.move(...cur); await p.mouse.down(); } if (a.up) await p.mouse.up();
    if (a.key) await p.keyboard.press(a.key); if (a.keydown) await p.keyboard.down(a.keydown); if (a.keyup) await p.keyboard.up(a.keyup);
    if (a.js) { await p.evaluate(a.js); await rest(120); }
    if (a.seek != null) { const q = await place('.rk-tl, [role="slider"][aria-label*="Time"]', 0, .5), e = await p.evaluate(() => { const r = document.querySelector('[role="slider"][aria-label*="Time"], .rk-tl').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }); const L = await p.evaluate(() => { const s = document.querySelector('[aria-label*="Time in"]'); return +(s?.getAttribute('aria-valuemax') || s?.max || 0); }) || 6.4; void q; await p.mouse.click(e[0] + e[2] * a.seek / L, e[1] + e[3] / 2); await p.evaluate(() => [...document.querySelectorAll('button')].find((x) => /^Pause/.test(x.getAttribute('aria-label') || x.title || ''))?.click()); await rest(120); }
    if (a.type) a.typing = [...a.type]; }
  for (const a of acts) while (a.typing?.length && t >= a.t + (a.type.length - a.typing.length) * a.every) await p.keyboard.type(a.typing.shift());
  if (goal) { const k = Math.min(1, (t - goal.at + 1 / FPS) / goal.dur), e = ease(k), dx = goal.p[0] - from[0], dy = goal.p[1] - from[1], bow = Math.sin(Math.PI * e) * Math.min(26, Math.hypot(dx, dy) * .06); cur = [from[0] + dx * e, from[1] + dy * e - bow * (goal.p && !acts.some((a) => a.down && a.done && !acts.some((b2) => b2.up && b2.done && b2.t > a.t)) ? 1 : 0)]; await p.mouse.move(...cur); if (k >= 1) goal = null; }
  await tick(1000 / FPS); await tick(0);
  await p.evaluate(([x, y, c, ca, ta, hid]) => { const r = document.getElementById('reel'), k = r.querySelector('.cur'), g = r.querySelector('.cap'), z = r.querySelector('.tap'); k.style.transform = `translate(${x - 2}px,${y - 2}px)`; k.style.opacity = hid ? 0 : 1; if (g.textContent !== c) g.textContent = c; const o = Math.max(0, Math.min(1, ca / .25)); g.style.opacity = o; g.style.transform = `translateX(-50%) translateY(${(1 - o) * 14}px)`; z.style.left = x + 'px'; z.style.top = y + 'px'; z.style.opacity = ta >= 0 && ta < .4 ? 1 - ta / .4 : 0; z.style.transform = `scale(${.4 + Math.max(0, ta) * 2.2})`; }, [...cur, cap, t - capT, t - tap, hidden]);
  await p.screenshot({ path: join(dir, `${String(f).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 93 });
}
await b.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${dir}/%04d.jpg`, '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', '-pix_fmt', 'yuv420p', join(OUT, `reel-${name}.mp4`)]);
console.log(name, 'done');

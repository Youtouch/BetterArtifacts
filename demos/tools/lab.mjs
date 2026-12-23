#!/usr/bin/env node
// Pictures and clips of built pages in a real Chrome, frame by frame on a clock of our own, so a slow machine still gives
// smooth clips. Reads demos/tools/lab.json: [{ page, name, w, h, dpr, touch, dark, coach, at: [seconds], keys: ["3", …],
// clicks: [css…], js: "code run in the page", wait: ms, clip: { from, to, fps }, still: false }]
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
const jobs = JSON.parse(readFileSync('demos/tools/lab.json', 'utf8')), OUT = 'out', built = {};
mkdirSync(OUT, { recursive: true });
const pageOf = (p) => /^https:/.test(p) ? p : (built[p] ||= (() => { const d = join('/tmp/lab', p); const json = p.endsWith('.json'); execFileSync(process.execPath, [json ? 'tools/review.mjs' : 'tools/build.mjs', json ? p : `examples/${p}/index.html`, d], { stdio: 'inherit' }); return pathToFileURL(join(d, 'index.html')).href; })());
const exe = execFileSync('bash', ['-c', 'command -v google-chrome || command -v chromium']).toString().trim();
const b = await chromium.launch({ headless: true, executablePath: exe, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
// our own clock: performance.now, Date.now, timers of requestAnimationFrame all follow __tick(ms)
const CLOCK = () => { let now = 0, q = [], id = 1; const real = performance.now.bind(performance), d0 = Date.now(); window.__real = real;
  performance.now = () => now; Date.now = () => d0 + now; window.requestAnimationFrame = (f) => { q.push([id, f]); return id++; }; window.cancelAnimationFrame = (n) => { q = q.filter((x) => x[0] !== n); };
  window.__tick = (ms) => { now += ms; const run = q; q = []; for (const [, f] of run) try { f(now); } catch (e) { console.error(e); } document.getAnimations().forEach((a) => { if (a.playState === 'running' || a.__ours) { a.__ours = true; a.pause(); a.currentTime = (a.currentTime || 0) + ms; } }); }; };
await Promise.all([0, 1, 2].map(async (k) => { for (let i = k; i < jobs.length; i += 3) {
  const j = jobs[i], t0 = Date.now(), errors = [];
  try {
    const ctx = await b.newContext({ viewport: { width: j.w || 1440, height: j.h || 900 }, deviceScaleFactor: j.dpr || 1, isMobile: !!j.touch, hasTouch: !!j.touch, colorScheme: j.dark ? 'dark' : 'light' }), p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push('ERROR ' + e.message + ' ' + String(e.stack).split('\n')[1])); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.type() + ' ' + m.text().slice(0, 400)); });
    await p.addInitScript(CLOCK);
    if (!j.coach) await p.addInitScript(() => { try { localStorage.setItem('rk:coach:1', '1'); } catch {} });
    await p.goto(pageOf(j.page) + (j.hash || ''), { waitUntil: 'load' });
    const tick = (ms) => p.evaluate((m) => { window.__tick(m); }, ms), settle = async () => { for (let n = 0; n < 4; n++) { await tick(0); await p.waitForTimeout(60); } };
    await settle(); let t = 0; const go = async (s) => { await tick((s - t) * 1000); t = s; await tick(0); };
    for (const c of j.clicks || []) { await p.click(c, { timeout: 4000 }).catch((e) => errors.push('click ' + c + ': ' + e.message.split('\n')[0])); await settle(); }
    for (const c of j.keys || []) { await p.keyboard.press(c); await settle(); }
    if (j.js) { const v = await p.evaluate(j.js); if (v !== undefined) console.log(j.name, 'js:', JSON.stringify(v)); await settle(); }
    if (j.wait) await p.waitForTimeout(j.wait);
    for (const s of j.at || (j.clip ? [] : [1])) { await go(s); await p.screenshot({ path: join(OUT, `${j.name}${(j.at || []).length > 1 ? '-' + s : ''}.jpg`), type: 'jpeg', quality: 88 }); }
    if (j.clip) { const dir = `/tmp/clip-${j.name}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); const fps = j.clip.fps || 30, n = Math.round((j.clip.to - j.clip.from) * fps);
      const acts = j.clip.acts || []; for (let f = 0; f < n; f++) { const s = j.clip.from + f / fps; for (const a of acts) if (!a.done && s >= a.at) { a.done = 1; if (a.key) await p.keyboard.press(a.key); if (a.down) await p.keyboard.down(a.down); if (a.up) await p.keyboard.up(a.up); if (a.click) await p.click(a.click).catch((e) => errors.push(e.message)); if (a.js) await p.evaluate(a.js); if (a.move) await p.mouse.move(...a.move); } await tick(1000 / fps); await tick(0); await p.screenshot({ path: join(dir, `${String(f).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 }); }
      execFileSync('bash', ['-c', `command -v ffmpeg >/dev/null || (sudo apt-get install -y ffmpeg >/dev/null 2>&1); ffmpeg -y -loglevel error -framerate ${fps} -i ${dir}/%05d.jpg -c:v libx264 -crf 17 -preset slow -pix_fmt yuv420p -vf "pad=ceil(iw/2)*2:ceil(ih/2)*2" ${OUT}/${j.name}.mp4`]); }
    const a = await p.evaluate(() => window.ReviewKit?.audit?.().map(({ el, ...r }) => r)).catch(() => null); if (a?.length) console.log(j.name, 'audit', JSON.stringify(a).slice(0, 900));
    await ctx.close();
  } catch (e) { errors.push('FAILED ' + e.message); }
  console.log(j.name, `${Date.now() - t0} ms`, errors.length ? [...new Set(errors)].join('\n   ') : 'no errors');
} }));
await b.close();

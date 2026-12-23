#!/usr/bin/env node
// Plays with the built examples at random, in a real browser: clicks, keys, drawings, typed words, window sizes. Says every
// script error with the steps before it, and checks that a reload keeps what was said. Not part of the pull request checks:
// run it after a large change to the kit.
//   node tools/site.mjs dist && node test/browser/random.mjs --site dist --browser chrome --minutes 5 [--only unity-hud,dash-clips] [--seed 1]
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { extname, join, resolve } from 'node:path';
import * as pw from 'playwright-core';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const dir = resolve(arg('site', 'dist')), name = arg('browser', 'chrome'), minutes = +arg('minutes', 5), first = +arg('seed', 1);
if (!existsSync(join(dir, 'examples'))) { console.error(`error: no built examples in ${dir}: node tools/site.mjs ${dir}`); process.exit(2); }
const pages = arg('only', '') ? arg('only').split(',') : readdirSync(join(dir, 'examples')).filter((e) => existsSync(join(dir, 'examples', e, 'index.html')) && !/^locked|session/.test(e));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4', '.json': 'application/json' };
const server = createServer((q, r) => {
  let f = join(dir, decodeURIComponent(q.url.split('?')[0])); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!f.startsWith(dir) || !existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }); r.end(readFileSync(f));
});
await new Promise((k) => server.listen(0, '127.0.0.1', k));
const base = `http://127.0.0.1:${server.address().port}/examples/`, wait = (ms) => new Promise((k) => setTimeout(k, ms));
const exe = name === 'chrome' ? arg('exe', '') || execFileSync('sh', ['-c', 'command -v google-chrome || command -v chromium']).toString().trim() : undefined;
const browser = await (name === 'chrome' ? pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] }) : pw[name].launch());

const KEYS = [...'123456789hvzpdoaxqetrkmlwnjybgcsfiu0,.<>[]+-=/?\\', 'Escape', 'Enter', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Delete', 'Backspace', ' ', 'Home', 'End', 'Control+z', 'Control+Shift+z', 'Control+a', 'Control+c', 'Control+v', 'Shift+ArrowRight', 'Shift+ '];
const WORDS = ['ok', 'too dark', '<b>x</b>', 'é 日本 🙂'];
const dice = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const found = new Map();

async function play(e, seed) {
  const r = dice(seed), one = (l) => l[Math.floor(r() * l.length)], phone = seed % 4 === 3, size = phone ? { width: 390, height: 760 } : { width: 1280, height: 800 }, steps = [];
  const ctx = await browser.newContext({ viewport: size, hasTouch: phone, acceptDownloads: true }), p = await ctx.newPage();
  const say = (m) => { const k = m.slice(0, 160), n = found.get(k) || 0; found.set(k, n + 1); if (!n) console.log(`FAIL ${e}, seed ${seed}: ${m.slice(0, 500)}\n     after: ${steps.slice(-9).join(' > ')}`); };
  p.on('pageerror', (x) => say(x.message + ' ' + String(x.stack).split('\n').slice(1, 4).map((l) => l.trim().replace(/http\S*index.html/, '')).join(' < ')));
  p.on('dialog', (d) => d.dismiss().catch(() => {})); p.on('filechooser', () => {}); ctx.on('page', (q) => { if (q !== p) q.close().catch(() => {}); });
  const open = async () => { await p.waitForSelector('.rk .rk-top', { timeout: 20000 }); await wait(300); };
  // what was said: the pick, and for each option its note, its stars and its marks
  const said = () => p.evaluate(() => { const f = window.ReviewKit.feedback(); return { pick: f.pick, options: Object.entries(f.options || {}).map(([k, o]) => [k, o.note || '', o.rating || 0, (o.marks || []).length]), labels: Object.values(f.options || {}).flatMap((o) => (o.marks || []).map((m) => m.label || '')) }; });
  try {
    await p.goto(`${base}${e}/index.html`); await open();
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 70; i++) {
        const x = r();
        if (x < 0.42) {
          const t = await p.evaluate((q) => {
            const l = [...document.querySelectorAll('.rk button, .rk label, .rk summary, .rk select, .rk input')].filter((n) => { const b = n.getBoundingClientRect(); return b.width > 2 && b.height > 2 && b.top < innerHeight && b.bottom > 0 && !n.disabled && !/print|record|voice|screen|live|camera/i.test((n.title || '') + n.textContent + (n.dataset.act || '')); });
            const n = l[Math.floor(q * l.length)]; if (!n) return null; const b = n.getBoundingClientRect();
            return { x: b.x + b.width / 2, y: b.y + b.height / 2, name: (n.dataset.act || n.getAttribute('aria-label') || n.title || n.textContent).trim().slice(0, 28) };
          }, r());
          if (t) { steps.push('click ' + t.name); await p.mouse.click(t.x, t.y); }
        } else if (x < 0.70) { const k = one(KEYS); steps.push(k); await p.keyboard.press(k); }
        else if (x < 0.86) { const X = 80 + r() * (phone ? 280 : 900), Y = 110 + r() * 500; steps.push(`drag ${Math.round(X)},${Math.round(Y)}`); await p.mouse.move(X, Y); await p.mouse.down(); await p.mouse.move(X + r() * 200 - 100, Y + r() * 160 - 80, { steps: 3 }); await p.mouse.up(); }
        else if (x < 0.93) { const w = one(WORDS); steps.push(`type "${w}"`); await p.keyboard.type(w); }
        else if (x < 0.97) { steps.push('wheel'); await p.mouse.wheel(r() * 200 - 100, r() * 400 - 200); }
        else { steps.push('another size'); await p.setViewportSize(r() < 0.5 ? { width: 700, height: 500 } : size); }
      }
      await p.evaluate(() => document.activeElement?.blur()); await wait(500);
      const a = await said(); steps.push('reload'); await p.reload(); await open(); const b = await said();
      // words still being typed are kept by the reload, so an empty label may come back filled; nothing else may change
      if (a.pick !== b.pick || JSON.stringify(a.options) !== JSON.stringify(b.options) || a.labels.some((l, i) => l && l !== b.labels[i])) say(`a reload changed what was said: ${JSON.stringify(a).slice(0, 200)} -> ${JSON.stringify(b).slice(0, 200)}`);
    }
  } catch (x) { say('stopped: ' + x.message.split('\n')[0]); }
  await ctx.close().catch(() => {});
}
const end = Date.now() + minutes * 60000; let runs = 0;
await Promise.all([0, 1].map(async (lane) => { for (let i = lane; Date.now() < end; i += 2) { await play(pages[i % pages.length], first + i); runs++; } }));
console.log(`${runs} runs of 210 steps in ${name}: ${found.size ? `${found.size} kinds of problem` : 'no problems'}`);
await browser.close(); server.close(); process.exit(found.size ? 1 : 0);

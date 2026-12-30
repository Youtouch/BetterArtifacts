#!/usr/bin/env node
// The Unreal review window in a real browser, on the stand-in page people can try (tools/unreal-try.mjs): review the
// selected effect, step it, change a value, catch a shot from the "game" with two players, shoot another version, apply,
// and look at one effect together from two windows.
//   node test/browser/unreal.mjs --browser chrome --exe /usr/bin/google-chrome --out shots/unreal
import { mkdirSync, appendFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tryPage } from '../../tools/unreal-try.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : dflt; };
const name = arg('browser', 'chrome'), exe = arg('exe', process.env.BROWSER_EXE), out = arg('out', fileURLToPath(new URL('../../shots/unreal', import.meta.url)));
mkdirSync(out, { recursive: true });
const html = tryPage(), web = createServer((q, a) => { a.writeHead(q.url === '/' ? 200 : 204, { 'content-type': 'text/html; charset=utf-8' }); a.end(q.url === '/' ? html : ''); }); // two windows of one site can talk
await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${web.address().port}/`;
const browser = await (await import('puppeteer-core')).default.launch({ browser: name === 'firefox' ? 'firefox' : 'chrome', executablePath: exe, headless: true, protocolTimeout: 120000, args: name === 'firefox' ? [] : ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage(), errors = [], done = [];
await page.setViewport({ width: 1600, height: 900 });
page.on('pageerror', (e) => errors.push('script error: ' + (e?.message || e)));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon/i.test(m.text())) errors.push('console: ' + m.text()); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), shot = (n) => cur.screenshot({ path: join(out, `unreal-${n}.jpg`), type: 'jpeg', quality: 82 });
// The window is a page inside the page: its document, asked from outside
let cur = page; // which of the two windows is asked
const inside = (f, a) => cur.evaluate(new Function('a', `const d = document.getElementById('window').contentDocument, w = document.getElementById('window').contentWindow; const got = (${f})(d, w, a); return got && got.nodeType ? true : got;`), a); // an element can't leave the page: Firefox answers nothing for one
const until = async (f, what, a, ms = 30000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(150)) { const got = await inside(f, a).catch(() => null); if (got) return got; } throw new Error('never: ' + what + '; the window says ' + JSON.stringify(await inside((d) => d.body?.innerText.slice(0, 300)).catch(String))); };
const click = (sel) => inside((d, w, s) => { const e = d.querySelector(s); if (!e) throw new Error('no ' + s); e.click(); return true; }, sel);
const live = (d) => d.querySelector('.ue-status[data-kind=on]')?.textContent;
const seen = (d, w, cam) => { const c = [...d.querySelectorAll(`.ue-cam[data-cam="${cam}"]`)].find((x) => x.offsetParent); return !!c && !c.classList.contains('ue-old') && c.querySelector('canvas').width === 1280; };
const step = async (what, f) => { await f(); done.push(what); console.log('ok   ' + what); };
try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await step('the first page names what is selected', async () => { await until((d) => /Review NS_BulletTrail/.test(d.getElementById('sel-name')?.textContent), 'the selected effect'); await wait(1200); await shot('home'); });
  await step('the selected effect opens as a review', async () => { await click('#sel'); await until(live, 'the review'); await until((d) => d.querySelector('.rk-time'), 'its clock'); });
  await step('it stops on a frame and gets a picture of it', async () => {
    for (let i = 0; i < 3 && await inside((d) => !!d.querySelector('.rk-coach:not([hidden]) .rk-primary')); i++) { await click('.rk-coach:not([hidden]) .rk-primary'); await wait(200); }
    if (await inside((d, w) => w.ReviewKit.playing())) await click('[data-act="play"]');
    const frame = () => inside((d) => +/frame (\d+)/.exec(d.querySelector('.rk-time').textContent)[1]);
    for (let i = 0; i < 40 && await frame() !== 7; i++) await click(`[data-act="step${await frame() > 7 ? '-' : '+'}"]`);
    await click('[data-screenpick="side"]'); await until(seen, 'the picture', 'side'); await wait(300); await shot('effect');
  });
  await step('a slider changes the effect in the viewport', async () => {
    await click('[data-panel="tweak"]');
    await inside((d, w) => { const r = d.querySelector('.rk-range[data-k="width"]'); r.value = 9; for (const t of ['input', 'change']) r.dispatchEvent(new w.Event(t, { bubbles: true })); return true; });
    await wait(300); await until(seen, 'the picture with the new width', 'side'); await shot('effect-tweak');
  });
  await step('the set up form', async () => { await click('[data-ue="settings"]'); await until((d) => d.querySelectorAll('.ue-val').length === 9, 'the values'); await shot('setup'); await click('.ue-cancel'); });
  await step('a shot is caught from the game', async () => {
    await click('[data-ue="home"]'); await until((d) => d.getElementById('catch'), 'the first page'); await wait(300); await click('#catch');
    await until((d) => /Fire/.test(d.getElementById('game-text')?.textContent), 'waiting for a shot'); await wait(500); await shot('waiting'); await page.click('#fire'); await wait(1500); await shot('catching');
    await until(live, 'the review of the shot', null, 90000); await until((d) => d.querySelector('[data-screenpick="all"]'), 'its views');
    if (await inside((d, w) => w.ReviewKit.playing())) await click('[data-act="play"]');
    const frame = () => inside((d) => +/frame (\d+)/.exec(d.querySelector('.rk-time').textContent)[1]);
    for (let i = 0; i < 40 && await frame() !== 8; i++) await click(`[data-act="step${await frame() > 8 ? '-' : '+'}"]`);
    await click('[data-screenpick="all"]'); await until(seen, 'its pictures', 'client-2'); await wait(300); await shot('game');
  });
  await step('another version is caught with its own values', async () => {
    await click('[data-panel="tweak"]');
    await inside((d, w) => { const r = d.querySelector('.rk-range[data-k="length"]'); r.value = 9; for (const t of ['input', 'change']) r.dispatchEvent(new w.Event(t, { bubbles: true })); return true; });
    await until((d) => d.querySelector('.ue-bar.ue-need'), 'Shoot this version'); await wait(500); await shot('needs-shot'); await click('[data-ue="catch"]'); await wait(300); await page.click('#fire');
    await until((d, w) => d.querySelector('.ue-status[data-kind=on]') && w.ReviewKit?.versions().filter((v) => !v.mine).length === 2, 'the second shot', null, 90000); await wait(800); await shot('two-shots');
  });
  await step('Apply says what changes first', async () => {
    await inside((d, w) => { d.querySelector('[data-opt="shot-2"],[data-option="shot-2"]')?.click(); return true; }); await wait(300);
    await click('[data-ue="apply"]'); await page.waitForSelector('#ask[open]', { timeout: 5000 }); await shot('apply'); await page.click('#ask button[value="yes"]');
    await until((d) => /one undo step/.test(d.querySelector('.rk-toast')?.textContent), 'the answer');
  });
  await step('a colleague joins with a code and sees the same frame', async () => {
    await click('[data-ue="home"]'); await until((d) => d.querySelector('#list li button'), 'the list');
    await inside((d) => { [...d.querySelectorAll('#list button')].find((b) => /Effect by itself/.test(b.textContent)).click(); return true; }); await until(live, 'the effect again');
    await click('[data-ue="live"]'); await inside((d, w) => { const f = d.querySelector('.ue-sheet form'); f.elements.me.value = 'Alex'; f.requestSubmit(); return true; });
    const code = await until((d) => d.querySelector('.ue-sheet textarea')?.value, 'the code'); await wait(300); await shot('invite');
    const second = await browser.newPage(); await second.setViewport({ width: 1600, height: 900 }); second.on('pageerror', (e) => errors.push('script error in the second window: ' + (e?.message || e)));
    await second.goto(url, { waitUntil: 'load' }); cur = second;
    await until((d) => d.getElementById('join'), 'the first page of the second window'); await wait(800);
    await inside((d, w, c) => { d.getElementById('code').value = c; d.getElementById('me').value = 'Kim'; d.getElementById('join').requestSubmit(); return true; }, code);
    await until((d, w) => w.ReviewKit?.live?.().on, 'the second window in the review');
    cur = page; await page.bringToFront(); await until((d, w) => w.ReviewKit.live().on, 'the first window in it too');
    if (await inside((d, w) => w.ReviewKit.playing())) await click('[data-act="play"]');
    const frame = () => inside((d) => +/frame (\d+)/.exec(d.querySelector('.rk-time').textContent)[1]);
    for (let i = 0; i < 40 && await frame() !== 11; i++) await click(`[data-act="step${await frame() > 11 ? '-' : '+'}"]`);
    await click('[data-screenpick="muzzle"]'); await wait(500); await shot('together-1');
    cur = second; await second.bringToFront();
    await until((d) => /frame 11\b/.test(d.querySelector('.rk-time').textContent), 'the same frame'); await until(seen, 'its picture', 'muzzle'); await wait(500); await shot('together-2');
    cur = page; await page.bringToFront(); await click('[data-ue="live"]'); await wait(400); await shot('together-people'); await click('[data-live="leave"]');
    cur = second; await second.bringToFront(); await until((d, w) => !w.ReviewKit.live().on, 'the end of it'); cur = page;
  });
} catch (e) { errors.push(String(e?.message || e)); await shot('stopped').catch(() => {}); }
await browser.close(); web.close();
for (const e of errors) console.log('FAIL ' + e);
appendFileSync(join(out, 'report.md'), `\n### Unreal review window\n\n${done.map((x) => `- ${x}`).join('\n')}\n${errors.map((x) => `- **failed:** ${x}`).join('\n')}\n`);
process.exit(errors.length ? 1 : 0);

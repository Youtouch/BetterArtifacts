#!/usr/bin/env node
// The Unreal review window in a real browser, on the stand-in page people can try (tools/unreal-try.mjs): review the
// selected effect, step it, change a value, catch a shot from the "game" with two players, shoot another version, apply,
// review an animation, a model and a material,
// look at one effect together from two windows, and from a browser that has no Unreal, also through the door that the
// window's own Python opens.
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
const browser = await (await import('puppeteer-core')).default.launch({ browser: name === 'firefox' ? 'firefox' : 'chrome', executablePath: exe, headless: true, protocolTimeout: 120000, args: name === 'firefox' ? [] : ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader' /* WebGL with no graphics card */], extraPrefsFirefox: { 'webgl.force-enabled': true } });
const page = await browser.newPage(), errors = [], done = [];
await page.setViewport({ width: 1600, height: 900 });
page.on('pageerror', (e) => errors.push('script error: ' + (e?.message || e) + ' ' + String(e?.stack || '').split('\n').slice(1, 4).map((l) => l.trim()).join(' ')));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon/i.test(m.text())) errors.push('console: ' + m.text()); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), shot = (n) => cur.screenshot({ path: join(out, `unreal-${n}.jpg`), type: 'jpeg', quality: 82 });
// The window is a page inside the page: its document, asked from outside
let cur = page; // which of the two windows is asked
const inside = (f, a) => cur.evaluate(new Function('a', `const d = document.getElementById(document.getElementById('window') ? 'window' : 'page').contentDocument, w = document.getElementById(document.getElementById('window') ? 'window' : 'page').contentWindow; const got = (${f})(d, w, a); return got && got.nodeType ? true : got;`), a); // an element can't leave the page: Firefox answers nothing for one
const until = async (f, what, a, ms = 30000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(150)) { const got = await inside(f, a).catch(() => null); if (got) return got; } throw new Error('never: ' + what + '; the page plays: ' + await inside((d, w) => w.ReviewKit?.playing() + ', ' + d.querySelector('.ue-status')?.textContent).catch(String) + '; the window says ' + JSON.stringify(await inside((d) => d.body?.innerText.slice(0, 300)).catch(String))); };
const click = (sel) => inside((d, w, s) => { const e = d.querySelector(s); if (!e) throw new Error('no ' + s); e.click(); return true; }, sel);
const live = (d) => d.querySelector('.ue-status[data-kind=on]')?.textContent;
const seen = (d, w, cam) => { const c = [...d.querySelectorAll(`.ue-cam[data-cam="${cam}"]`)].find((x) => x.offsetParent); return !!c && !c.classList.contains('ue-old') && c.querySelector('canvas').width === 1280; };
const only = new RegExp(arg('only', ''));
const step = async (what, f) => { if (!only.test(what)) return; await f(); done.push(what); console.log('ok   ' + what); };
try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await step('the first page names what is selected', async () => { await until((d) => /Review NS_BulletTrail/.test(d.getElementById('sel-name')?.textContent), 'the selected effect'); await wait(1200); await shot('home'); });
  await step('the selected effect opens as a review', async () => { await click('#sel'); await until(live, 'the review'); await until((d) => d.querySelector('.rk-time'), 'its clock'); });
  await step('what changed in it since it was submitted, in words', async () => {
    for (let i = 0; i < 3 && await inside((d) => !!d.querySelector('.rk-coach:not([hidden]) .rk-primary')); i++) { await click('.rk-coach:not([hidden]) .rk-primary'); await wait(200); }
    await until((d) => /difference/.test(d.querySelector('[data-ue="logic"]:not([hidden])')?.textContent), 'the button'); await click('[data-ue="logic"]');
    await until((d) => /Spawn Rate: 120, was 90/.test(d.querySelector('.ue-sheet .ue-changed')?.textContent), 'the list'); await wait(200); await shot('facts'); await click('.ue-sheet .ue-row button');
  });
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
  await step('an animation, a model and a material, each by itself', async () => {
    await page.evaluate(() => { const b = document.getElementById('play'); if (b.getAttribute('aria-pressed') === 'true') b.click(); });
    for (const [source, what, cam, to, tweak] of [['animation', 'A_SoldierRun', 'side', 6], ['model', 'SM_AmmoCrate', 'front', 33, ['lod', 3]], ['material', 'MI_PaintedMetal', 'ball', 4, ['wear', 0.8]]]) {
      await click('[data-ue="home"]'); await until((d) => d.getElementById('sel'), 'the first page'); await page.click(`.asset[data-source=${source}]`);
      await until((d, w, n) => d.getElementById('sel-name')?.textContent === 'Review ' + n, 'what is selected', what); await click('#sel'); await until(live, 'the review of ' + what); await until((d) => d.querySelector('.rk-time'), 'its clock');
      if (await inside((d, w) => w.ReviewKit.playing())) await click('[data-act="play"]');
      const frame = () => inside((d) => +/frame (\d+)/.exec(d.querySelector('.rk-time').textContent)[1]);
      for (let i = 0; i < 60 && await frame() !== to; i++) await click(`[data-act="step${await frame() > to ? '-' : '+'}"]`);
      await click(`[data-screenpick="${cam}"]`); await until(seen, 'its picture', cam); await wait(300); await shot(source);
      const look = () => inside((d, w, c) => { const cv = [...d.querySelectorAll(`.ue-cam[data-cam="${c}"]`)].find((x) => x.offsetParent).querySelector('canvas'), g = cv.getContext('2d').getImageData(0, 0, 1280, 720).data; let n = 0; for (let i = 0; i < g.length; i += 4) n = (n * 31 + g[i] + g[i + 1] * 7) >>> 0; return String(n); }, cam);
      const drawn = await page.evaluate('RKThings.drawn'); if (!drawn) { if (name === 'firefox') { console.log('     (no WebGL here: ' + what + ' says so in words)'); continue; } throw new Error('Chrome has no WebGL'); }
      const was = await look(); if (!tweak) { await click('[data-act="step+"]'); } else {
        await click('[data-panel="tweak"]'); await inside((d, w, [k, v]) => { const r = d.querySelector(`.rk-range[data-k="${k}"]`); r.value = v; for (const t of ['input', 'change']) r.dispatchEvent(new w.Event(t, { bubbles: true })); return true; }, tweak);
      }
      await wait(300); await until(seen, 'the next picture', cam); if (await look() === was) throw new Error(`${what} looks the same after ${tweak ? tweak.join(' ') : 'one step'}`);
      await wait(300); await shot(source + '-next');
    }
  });
  const opened = async (source, what) => {
    await click('[data-ue="home"]'); await until((d) => d.getElementById('sel'), 'the first page'); // a click on what is selected already would take it out of the selection
    if (!await inside((d, w, n) => d.getElementById('sel-name')?.textContent === 'Review ' + n, what)) await page.click(`.asset[data-source=${source}]`);
    await until((d, w, n) => d.getElementById('sel-name')?.textContent === 'Review ' + n, 'what is selected', what); await click('#sel'); await until(live, 'the review of ' + what);
  };
  const set = (k, v) => inside((d, w, [k, v]) => { const r = d.querySelector(`select[data-k="${k}"], .rk-range[data-k="${k}"], input[data-k="${k}"], textarea[data-k="${k}"]`); r.value = v; for (const t of ['input', 'change']) r.dispatchEvent(new w.Event(t, { bubbles: true })); return true; }, [k, v]);
  await step('a model in its texture: its parts, and how dense the texture is on them', async () => {
    await opened('model', 'SM_AmmoCrate'); await click('[data-screenpick="texture-layout"]'); await until((d) => [...d.querySelectorAll('.ue-lside li')].filter((x) => x.offsetParent).length === 5, 'its parts'); await wait(500); await shot('layout');
    await inside((d) => { [...d.querySelectorAll('.ue-lrow button')].find((b) => b.textContent === 'By density').click(); return true; }); await wait(300); await shot('layout-density');
  });
  await step('an interface screen on two sizes, with another text, and its animation', async () => {
    await opened('screen', 'WBP_CombatHUD');
    const wide = (d, w, [cam, px]) => { const c = [...d.querySelectorAll(`.ue-cam[data-cam="${cam}"]`)].find((x) => x.offsetParent); return !!c && !c.classList.contains('ue-old') && c.querySelector('canvas').width === px; };
    await until(wide, 'the screen', ['Full-HD', 1920]); await wait(400); await shot('screen');
    await click('[data-screenpick="handheld"]'); await until(wide, 'the screen on a handheld', ['handheld', 1729]);
    await click('[data-panel="tweak"]'); await set('objective-text', 'Den Hof halten, bis der Kran eintrifft und alle an Bord sind'); await wait(700); await until(wide, 'the longer text', ['handheld', 1729]); await wait(400); await shot('screen-text');
    await click('[data-screenpick="all"]'); await wait(1200); await shot('screen-all'); await click('[data-screenpick="ultrawide"]');
    await set('animation', 'BossIntro'); if (!await inside((d, w) => w.ReviewKit.playing()) && await inside((d) => !/Getting every frame/.test(d.querySelector('.ue-status').textContent))) await click('[data-act="play"]');
    await until((d) => /Getting every frame/.test(d.querySelector('.ue-status').textContent), 'that it gets the frames'); await wait(300); await shot('screen-film');
    await until((d, w) => w.ReviewKit.playing(), 'that it plays by itself then', null, 60000); await click('[data-act="play"]');
    const frame = () => inside((d) => +/frame (\d+)/.exec(d.querySelector('.rk-time').textContent)[1]);
    for (let i = 0; i < 60 && await frame() !== 10; i++) await click(`[data-act="step${await frame() > 10 ? '-' : '+'}"]`);
    await until(wide, 'frame 10', ['ultrawide', 2578]); await wait(400); await shot('screen-frame');
  });
  await step('a sound, and again with another value', async () => {
    await opened('sound', 'MS_RifleShot'); await wait(1200); await shot('sound'); await click('[data-panel="tweak"]'); await set('tail', 0.9);
    await until((d) => /Not recorded/.test(d.querySelector('.ue-status').textContent), 'that it has to be recorded'); await until(live, 'the recording'); await wait(600); await shot('sound-next');
  });
  await step('gameplay values: the running game follows a slider', async () => {
    await opened('data', 'BP_SoldierMovement'); await until(seen, 'a picture of the level', 'view'); await wait(400); await shot('data');
    await page.click('#play'); await click('[data-panel="tweak"]'); await set('jump-speed', 760); await wait(2500); await shot('data-game');
    const at = () => page.evaluate(() => RKThings.run.x), a = await at(); await wait(400); if (await at() === a) throw new Error('the game stands still');
    await click('[data-ue="settings"]'); await until((d) => d.querySelectorAll('.ue-val').length === 5, 'the values'); await shot('data-setup'); await click('.ue-cancel');
    await page.click('#play'); await wait(600);
  });
  await step('the graph of a Blueprint: what is different since it was submitted, and the list of it', async () => {
    await click('[data-screenpick="event-graph"]'); await until((d) => d.querySelectorAll('.ue-graph[data-cam="event-graph"] .ue-gnode').length > 12, 'its nodes'); await wait(400); await shot('graph');
    const apart = await inside((d) => { const on = (e) => e.offsetParent && e.getBoundingClientRect(), all = [...d.querySelectorAll('.ue-graph[data-cam="event-graph"] .ue-gnode')].map(on).filter((r) => r && r.width), host = on(d.querySelector('.ue-graph[data-cam="event-graph"]')); return all.every((r) => r.left >= host.left - 1 && r.right <= host.right + 1 && r.top >= host.top - 1 && r.bottom <= host.bottom + 1); });
    if (!apart) throw new Error('a node is out of sight');
    await click('[data-ue="logic"]'); await until((d) => d.querySelectorAll('.ue-sheet .ue-changed li').length > 5, 'the list'); await wait(200); await shot('graph-list'); await click('.ue-sheet .ue-row button');
    await click('[data-screenpick="view"]');
  });
  await step('any moment of the game: a count, then every frame of it from three places', async () => {
    await click('[data-ue="home"]'); await until((d) => d.getElementById('moment'), 'the first page'); await click('#moment'); await until((d) => d.getElementById('moment').textContent === 'Catch it now', 'that you say when'); await wait(600); await shot('moment-wait');
    await click('#moment'); await until((d) => /caught in 2/.test(d.getElementById('game-text').textContent), 'the count'); await shot('moment-count');
    await until((d, w) => d.querySelector('.ue-status[data-kind=on]') && w.ReviewKit?.versions().length === 1 && /L_Yard/.test(d.body.textContent), 'the review of it', null, 90000); if (await inside((d, w) => w.ReviewKit.playing())) await click('[data-act="play"]');
    await click('[data-screenpick="all"]'); await until(seen, 'its pictures', 'side'); await wait(400); await shot('moment'); await page.click('#play'); await wait(600);
  });
  await step('before and after: a paint is kept, changes, and both are there', async () => {
    await opened('material', 'MI_PaintedMetal'); if (await inside((d, w) => w.ReviewKit.playing())) await click('[data-act="play"]');
    const reopen = async (f, what, ok) => { await inside((d, w) => { w.OLD = 1; return true; }); await f(); await until((d, w) => !w.OLD && !!d.querySelector('.ue-status[data-kind=on]') && w.ReviewKit.versions().length > 1, what, null, 90000); };
    await reopen(async () => { await click('[data-ue="look"]'); await until((d) => /Picture \d+ of/.test(d.querySelector('.ue-sheet')?.textContent), 'the pictures being taken'); await shot('keep-taking'); }, 'the kept one');
    await reopen(() => page.click('#rework'), 'the paint after it changed'); await until((d) => d.documentElement.classList.contains('ue-dirty'), 'that nobody saved it');
    await click('[data-screenpick="ball"]'); await until(seen, 'how it is now', 'ball'); await wait(400); await shot('keep-now');
    const id = await inside((d, w) => w.ReviewKit.versions()[1].id); await inside((d, w, id) => { w.ReviewKit.show(id); return true; }, id); await until(seen, 'how it was', 'ball'); await wait(400); await shot('keep-was');
    await click('[data-ue="settings"]'); await until((d) => d.querySelector('.ue-looks:not([hidden])'), 'the kept ones under Set up'); await inside((d) => { d.querySelector('.ue-looks').scrollIntoView(); return true; }); await wait(200); await shot('keep-setup'); await click('.ue-cancel');
    await click('[data-ue="hand"]'); await until((d) => d.querySelector('.ue-sheet [name="along"]')?.checked, 'that pictures go along'); await wait(200); await shot('keep-hand'); await click('.ue-cancel');
  });
  await step('a reference: three pictures as one clip, and a clip that the browser recorded', async () => {
    const more = async (f, n) => { await inside((d, w) => { w.OLD = 1; return true; }); await f(); await until((d, w, n) => !w.OLD && !!d.querySelector('.ue-status[data-kind=on]') && w.ReviewKit.versions().length === n, 'the version with it', n, 90000); };
    const color = (at) => inside((d, w, at) => { const all = w.ReviewKit.versions(), id = all[all.length - 1].id; if (!all[all.length - 1].shown) w.ReviewKit.show(id); const c = [...d.querySelectorAll(`.rk-frame[data-opt="${id}"] .ue-cam canvas`)].find((x) => x.offsetParent && !x.parentNode.classList.contains('ue-old')); if (!c || c.width !== at) return null; const p = c.getContext('2d').getImageData(20, 20, 1, 1).data; return [...p].slice(0, 3); }, at);
    const n = await inside((d, w) => w.ReviewKit.versions().length);
    await click('[data-ue="compare"]'); await until((d) => d.querySelector('[data-ue="compare"] + .ue-menu:not([hidden])'), 'the menu'); await wait(200); await shot('compare');
    await click('[data-ue="reference"]'); await until((d) => d.querySelector('.ue-sheet [name="file"]'), 'the form'); await wait(200); await shot('reference-form');
    await more(() => inside(async (d, w) => {
      const files = new w.DataTransfer();
      for (const [i, c] of ['#f00', '#0f0', '#00f'].entries()) { const cv = d.createElement('canvas'); cv.width = 640; cv.height = 360; const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 640, 360); files.items.add(new w.File([await new Promise((r) => cv.toBlob(r, 'image/png'))], 'flash.' + (i + 8) + '.png', { type: 'image/png' })); }
      const f = d.querySelector('.ue-sheet form'); f.elements.file.files = files.files; f.elements.file.dispatchEvent(new w.Event('change', { bubbles: true })); f.querySelector('.ue-main').click(); return true;
    }), n + 1);
    let got; for (let i = 0; i < 60 && !(got = await color(640)); i++) await wait(200);
    if (!got || Math.max(...got) < 200) throw new Error('the picture is ' + got); await shot('reference');
    // a clip: red for a third of a second, then blue, recorded by the browser itself. Firefox 162 plays all of what it recorded, but finds no moment in it after the first second
    const can = await inside((d, w) => !!(w.MediaRecorder && w.MediaRecorder.isTypeSupported('video/webm') && d.createElement('video').canPlayType('video/webm')));
    if (can) {
      await click('[data-ue="reference"]'); await until((d) => d.querySelector('.ue-sheet [name="file"]'), 'the form again');
      await more(() => inside(async (d, w) => {
        const cv = d.createElement('canvas'); cv.width = 320; cv.height = 180; const g = cv.getContext('2d'), rec = new w.MediaRecorder(cv.captureStream(30), { mimeType: 'video/webm' }), parts = []; rec.ondataavailable = (e) => parts.push(e.data);
        const over = new Promise((r) => { rec.onstop = r; }); rec.start(); const t0 = w.performance.now(); for (let i = 0; i < 40 || w.performance.now() - t0 < 2000; i++) { g.fillStyle = w.performance.now() - t0 < 350 ? '#f00' : '#00f'; /* by the clock: a slow computer draws fewer of them */ g.fillRect(0, 0, 320, 180); g.fillStyle = '#fff'; g.fillRect(200 + i % 100, 100, 9, 9); await new Promise((r) => setTimeout(r, 40)); } rec.stop(); await over;
        const files = new w.DataTransfer(); files.items.add(new w.File(parts, 'range.webm', { type: 'video/webm' })); const f = d.querySelector('.ue-sheet form'); f.elements.file.files = files.files; f.elements.file.dispatchEvent(new w.Event('change', { bubbles: true }));
        if (f.querySelector('.ue-begins').hidden) throw new Error('a clip can begin later'); f.elements.from.value = '0.7'; f.querySelector('.ue-main').click(); return true;
      }), n + 2);
      got = null; for (let i = 0; i < 60 && !(got = await color(320)); i++) await wait(200); if (!got || got[2] < 150 || got[0] > 100) throw new Error('from 0.7 seconds on it is blue, and the picture is ' + got); await shot('reference-clip');
    } else console.log('     this browser records no .webm, so no clip was tried');
  });
  await step('an earlier one: what Perforce has of it, and one of them beside today\'s', async () => {
    await click('[data-ue="earlier"]'); await until((d) => d.querySelector('.ue-sheet .ue-file'), 'the list'); await wait(200); await shot('earlier-list');
    const n = await inside((d, w) => { w.OLD = 1; return w.ReviewKit.versions().length; }); await click('.ue-sheet .ue-file');
    await until((d, w, n) => !w.OLD && !!d.querySelector('.ue-status[data-kind=on]') && w.ReviewKit.versions().length > n, 'the one of then', n, 90000);
    const v = await inside((d, w) => { const v = w.ReviewKit.versions(), x = v[v.length - 1]; w.ReviewKit.show(x.id); return { label: x.label, wear: x.tokens.wear }; }); if (v.label !== '#4 by Sam' || Number(v.wear) !== 0.05) throw new Error('it is ' + JSON.stringify(v));
    await until(seen, 'a picture of it', 'ball'); await wait(400); await shot('earlier');
  });
  await step('a text: strike some words, and Apply asks before it writes', async () => {
    await click('[data-ue="home"]'); await until((d) => d.getElementById('path'), 'the first page'); await inside((d) => { d.getElementById('path').focus(); return true; }); await until((d) => d.querySelector('#texts button'), 'the texts'); await shot('texts');
    await click('#texts button'); await until(live, 'the text'); await until((d) => d.querySelector('.rk-doc'), 'its words');
    await inside((d, w) => { const walk = d.createTreeWalker(d.querySelector('.rk-doc'), 4); let t, i = -1; while ((t = walk.nextNode()) && (i = t.data.indexOf('should probably never')) < 0); const r = d.createRange(); r.setStart(t, i + 7); r.setEnd(t, i + 16); const s = w.getSelection(); s.removeAllRanges(); s.addRange(r); return true; });
    await until((d) => d.querySelector('[data-tact="strike"]'), 'the bar over the words'); await click('[data-tact="strike"]'); await until((d, w) => w.ReviewKit.texts()[0].edits === 1, 'the edit'); await wait(400); await shot('text');
    await click('[data-ue="apply"]'); await page.waitForSelector('#ask[open]', { timeout: 5000 }); await page.click('#ask button[value="yes"]'); await until((d) => /in bullet-trail\.md/.test(d.querySelector('.rk-toast')?.textContent), 'the answer');
  });
  await step('two materials side by side, on the same frame', async () => {
    await click('[data-ue="home"]'); await until((d) => d.getElementById('sel'), 'the first page'); await page.click('.asset[data-source=effect]'); await page.click('.asset[data-source=material]');
    await page.keyboard.down('Control'); await page.click('.asset[data-source=material-b]'); await page.keyboard.up('Control');
    await until((d) => /MI_PaintedMetal and MI_PaintedMetal_B/.test(d.getElementById('sel-name')?.textContent), 'both'); await shot('pair-home'); await click('#sel'); await until(live, 'their review');
    if (await inside((d, w) => w.ReviewKit.playing())) await click('[data-act="play"]');
    if (await inside((d, w) => w.ReviewKit.versions().map((v) => v.label).join()) !== 'MI_PaintedMetal,MI_PaintedMetal_B') throw new Error('not both of them'); await inside((d, w) => { w.ReviewKit.show('second'); return true; });
    await click('[data-screenpick="ball"]'); await until(seen, 'its picture', 'ball'); await wait(300); await shot('pair');
    await page.click('.asset[data-source=effect]');
  });
  await step('a review that a colleague handed over: it waits, opens, and gets an answer', async () => {
    await click('[data-ue="home"]'); await until((d) => d.querySelector('#todo button'), 'what waits'); await wait(300); await shot('team-home'); await click('#todo button');
    await until((d) => /From Kim/.test(d.querySelector('.ue-team')?.textContent), 'whose it is'); await until(live, 'the review'); await wait(500); await shot('team-review');
    await click('[data-ue="answer"]'); await until((d) => d.querySelector('.ue-say'), 'the four answers'); await inside((d) => { d.querySelector('.ue-say input[value="approved"]').click(); return true; }); await wait(200); await shot('team-answer');
    await inside((d) => { d.querySelector('.ue-sheet form').requestSubmit(); return true; }); await until((d) => /You approved it/.test(d.querySelector('.ue-team').textContent), 'that it went out');
  });
  await step('two that belong together: answered one after the other', async () => {
    await click('[data-ue="home"]'); await until((d) => /2 for you/.test(d.querySelector('#todo .batch')?.textContent), 'one line for the two'); await click('#todo .batch .open'); await wait(200); await shot('batch-home'); await click('#todo .batch button');
    await until((d) => d.querySelector('.ue-beside span')?.textContent === '1 of 2', 'where it stands'); await until(live, 'the first one'); await shot('batch-first');
    await click('[data-ue="answer"]'); await inside((d) => { const f = d.querySelector('.ue-sheet form'); f.querySelector('input[value="approved"]').click(); return true; }); await wait(200); await shot('batch-answer'); await inside((d) => { d.querySelector('.ue-sheet form').requestSubmit(); return true; });
    await until((d) => /^Next: /.test(d.querySelector('.ue-sheet .ue-main')?.textContent), 'the way on'); await shot('batch-next'); await click('.ue-sheet .ue-main');
    await until((d) => d.querySelector('.ue-beside span')?.textContent === '2 of 2', 'the second one'); await until(live, 'its review');
    await click('[data-ue="answer"]'); await inside((d) => { const f = d.querySelector('.ue-sheet form'); f.querySelector('input[value="approved"]').click(); f.requestSubmit(); return true; }); await until((d) => /You approved it/.test(d.querySelector('.ue-team').textContent), 'the answer');
  });
  await step('one is handed over, and the answer comes back with a note', async () => {
    await opened('model', 'SM_AmmoCrate'); await click('[data-ue="menu"]'); await until((d) => !d.querySelector('[data-ue="menu"] + .ue-menu').hidden, 'the ways to share'); await wait(200); await shot('team-menu');
    await click('[data-ue="hand"]'); await until((d) => d.querySelector('.ue-sheet [name="to"]'), 'the form'); await click('.ue-names button'); await inside((d) => { d.querySelector('.ue-sheet [name="note"]').value = 'Are the straps too clean?'; return true; }); await wait(200); await shot('team-hand');
    await inside((d) => { d.querySelector('.ue-sheet form').requestSubmit(); return true; }); await until((d) => /Waiting for Kim/.test(d.querySelector('.ue-team')?.textContent), 'that it waits');
    await until((d, w) => /Kim asks for changes/.test(d.querySelector('.ue-team').textContent) && w.ReviewKit.others().some((o) => o.name === 'Kim'), 'the answer'); await wait(500); await shot('team-answered');
    await click('[data-ue="home"]'); await until((d) => /SM_AmmoCrate/.test(d.getElementById('todo')?.textContent), 'that it is your turn'); await wait(200); await shot('team-turn');
    await page.click('.asset[data-source=effect]'); await click('#todo button'); await until(live, 'the review again');
    await click('[data-ue="menu"]'); await click('[data-ue="line"]'); await until((d) => /submitted to Perforce by/.test(d.querySelector('.ue-sent')?.textContent), 'who submitted the answer'); await wait(200); await shot('team-line'); await click('.ue-cancel');
  });
  await step('all of a changelist is handed over at once', async () => {
    await click('[data-ue="home"]'); await until((d) => d.getElementById('changed') && !d.getElementById('changed').hidden, 'the way to it'); await click('#changed'); await until((d) => d.querySelectorAll('#s-list input').length === 3, 'what was changed'); await wait(300); await shot('several');
    await inside((d) => { d.getElementById('several').requestSubmit(); return true; }); await until((d) => d.getElementById('several').hidden && [...d.querySelectorAll('.batch')].some((x) => /Changelist 4812/.test(x.textContent)), 'one line for it'); await until((d) => /1 to change/.test(d.querySelector('#todo .batch')?.textContent), 'the one that came back', null, 60000); await wait(300); await shot('several-back');
  });
  await step('round 2 lists what changed since', async () => { // the painted metal is in the changelist, and somebody goes on working on it
    await inside((d) => { [...d.querySelectorAll('#todo .batch ul button, #todo .batch button')].find((b) => /to change|asks for/.test(b.textContent)).click(); return true; }); await until((d) => /Kim/.test(d.querySelector('.ue-team:not([hidden])')?.textContent) && /MI_PaintedMetal/.test(d.body.textContent), 'the review of it'); await wait(1200);
    const changed = (d) => /changed/.test(d.querySelector('.ue-since:not([hidden])')?.textContent); // the step before went on with it already, or it is done now
    if (!await inside(changed)) await page.click('#rework'); await until(changed, 'how much changed'); await click('[data-ue="since"]'); await until((d) => d.querySelectorAll('.ue-changed li').length > 2, 'the list'); await shot('since'); await click('.ue-sheet .ue-cancel');
  });
  await step('what an effect costs: by part, and a press goes to the frame with the most', async () => {
    await opened('effect', 'NS_BulletTrail'); await click('[data-act="step+"]'); await until((d) => /particle/.test(d.querySelector('.ue-cost:not([hidden])')?.textContent), 'how many there are');
    await click('[data-ue="cost"]'); await until((d) => d.querySelectorAll('.ue-costs tbody tr').length === 4, 'its parts'); await inside((d) => { const b = d.querySelector('.ue-all'); if (!b.hidden) b.click(); return true; });
    await until((d) => /Counted on every frame/.test(d.querySelector('.ue-sheet .ue-hint')?.textContent), 'every frame'); await wait(200); await shot('cost');
    const most = await inside((d) => { const r = d.querySelector('.ue-costs .ue-sum'), t = r.children[2].textContent; r.querySelector('button').click(); return t; });
    await until((d, w, t) => d.querySelector('.ue-cost').textContent.startsWith(t + ' '), 'the frame with the most', most); await click('[data-ue="home"]'); await until((d) => d.getElementById('sel'), 'the first page');
  });
  await step('the window in the editor\'s language, with nothing cut off', async () => {
    for (const [lang, title] of [['de', 'Reviews'], ['ja', 'レビュー']]) {
      await page.select('#lang', lang); await until((d, w, t) => d.documentElement.lang === t[0] && d.querySelector('h1')?.textContent === t[1], 'the first page in ' + lang, [lang, title]); await wait(300); await shot('lang-home-' + lang);
      await click('#sel'); await until(live, 'the review'); await wait(400); await shot('lang-review-' + lang);
      const wide = await inside((d) => [...d.querySelectorAll('.ue-bar button,.ue-bar .ue-status')].filter((b) => b.offsetParent && b.getBoundingClientRect().right > d.documentElement.clientWidth + 1).map((b) => b.textContent));
      if (wide.length) throw new Error(`cut off in ${lang}: ${wide.join(', ')}`);
      await click('[data-ue="settings"]'); await until((d) => d.querySelector('.ue-sheet form'), 'Set up'); await wait(200); await shot('lang-setup-' + lang); await click('.ue-cancel');
    }
    await page.select('#lang', ''); await until((d) => d.querySelector('h1')?.textContent === 'Reviews' && d.documentElement.lang === 'en', 'English again');
    await click('#sel'); await until(live, 'the review again');
  });
  await step('a colleague joins with a code and sees the same frame', async () => {
    await click('[data-ue="home"]'); await until((d) => d.querySelector('#list li button'), 'the list');
    await inside((d) => { [...d.querySelectorAll('#list button')].find((b) => /Effect by itself/.test(b.textContent)).click(); return true; }); await until(live, 'the effect again');
    await click('[data-ue="live"]'); await inside((d, w) => { const f = d.querySelector('.ue-sheet form'); f.elements.me.value = 'Ada'; f.requestSubmit(); return true; });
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
    cur = second; await second.bringToFront(); await until((d, w) => !w.ReviewKit.live().on, 'the end of it'); await second.close(); cur = page;
  });
  await step('someone without Unreal opens the link, sees the same frame, and gets every frame', async () => {
    await page.bringToFront(); await click('[data-ue="live"]'); await until((d) => d.querySelector('.ue-sheet form'), 'the form');
    if (await inside((d) => !d.querySelector('.ue-sheet textarea'))) await inside((d) => { d.querySelector('.ue-sheet form').requestSubmit(); return true; });
    const link = await until((d) => d.querySelectorAll('.ue-sheet textarea')[1]?.value, 'the link');
    const third = await browser.newPage(); await third.setViewport({ width: 1366, height: 768 }); third.on('pageerror', (e) => errors.push('script error in the browser of someone without Unreal: ' + (e?.message || e)));
    await third.goto(link, { waitUntil: 'load' }); await third.waitForSelector('#name', { timeout: 15000 }); await third.screenshot({ path: join(out, 'unreal-door.jpg'), type: 'jpeg', quality: 82 });
    await third.type('#name', 'Robin'); await third.click('#go');
    cur = third; await until((d, w) => w.ReviewKit?.live?.().on, 'the review in the browser');
    cur = page; await page.bringToFront(); if (await inside((d, w) => w.ReviewKit.playing())) await click('[data-act="play"]');
    await click('[data-screenpick="side"]');
    const frame = () => inside((d) => +/frame (\d+)/.exec(d.querySelector('.rk-time').textContent)[1]);
    for (let i = 0; i < 40 && await frame() !== 5; i++) await click(`[data-act="step${await frame() > 5 ? '-' : '+'}"]`);
    cur = third; await third.bringToFront(); await until((d) => /frame 5\b/.test(d.querySelector('.rk-time').textContent), 'the same frame'); await wait(800);
    cur = page; await page.bringToFront(); await wait(1500); cur = third; await third.bringToFront(); // a window at the back draws nothing
    await until(seen, 'its picture', 'side'); await wait(400); await shot('browser');
    await click('[data-ue="film"]'); await wait(300); cur = page; await page.bringToFront();
    for (const t = Date.now(); Date.now() - t < 40000; await wait(500)) { cur = third; if (await inside((d) => /Every frame is here/.test(d.querySelector('.rk-toast')?.textContent))) break; }
    await third.bringToFront(); await until((d) => d.querySelector('[data-ue="film"]').textContent === 'Get every frame', 'every frame'); await click('[data-act="play"]'); await wait(700); await shot('browser-every-frame');
    await third.setViewport({ width: 390, height: 844 }); await wait(700); await shot('browser-phone');
    await third.close(); cur = page;
  });
  await step('the link of the window\'s own Python: door, lock, review and pictures', async () => { // the editor is the stand-in of test/unreal-together.test.mjs, the browser is real
    process.env.RK_PICTURES = '1';
    const { Editor, openEffect, setUp, tearDown, stopAt } = await import('../py/window/editor.mjs'); setUp();
    const e = new Editor('browser'), real = await browser.newPage(); await real.setViewport({ width: 1366, height: 768 }); real.on('pageerror', (x) => errors.push('script error behind the door: ' + (x?.message || x)));
    let go = true, broke = null; const pump = (async () => { try { while (go) { while (e.lines.length) await e.ask({ line: e.lines.shift() }); await e.ask({ tick: 2 }); await wait(10); } } catch (x) { broke = x; } });
    await openEffect(e); await stopAt(e, 7);
    e.click('[data-ue="live"]'); let form = e.d.querySelector('.ue-sheet form'); form.elements.me.value = 'Ada'; form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
    await e.until(() => e.d.querySelectorAll('.ue-sheet textarea')[1]?.value, 'the link');
    const link = e.d.querySelectorAll('.ue-sheet textarea')[1].value.replace(/\/\/[\d.]+/, '//127.0.0.1'), running = pump();
    await real.goto(link, { waitUntil: 'load' }); await real.type('#name', 'Robin'); await real.click('#go'); cur = real;
    await until((d, w) => w.ReviewKit?.live?.().on, 'the review'); await until((d) => /frame 7\b/.test(d.querySelector('.rk-time').textContent), 'the same frame'); await until((d) => { const c = [...d.querySelectorAll('.ue-cam[data-cam="shooter"]')].find((x) => x.offsetParent); return !!c && !c.classList.contains('ue-old') && c.querySelector('canvas').width === 64; }, 'the stand-in\'s picture').catch((x) => { throw broke || x; }); await wait(300); await shot('real-door');
    go = false; await running; await e.py('review_window.close_review()'); if (broke) throw broke;
    await real.waitForFunction(() => !document.getElementById('over').hidden, { timeout: 10000 }); await shot('real-door-over'); await real.close(); cur = page; tearDown();
  });
} catch (e) { errors.push(String(e?.message || e)); await shot('stopped').catch(() => {}); }
await browser.close(); web.close();
for (const e of errors) console.log('FAIL ' + e);
appendFileSync(join(out, 'report.md'), `\n### Unreal review window\n\n${done.map((x) => `- ${x}`).join('\n')}\n${errors.map((x) => `- **failed:** ${x}`).join('\n')}\n`);
process.exit(errors.length ? 1 : 0);

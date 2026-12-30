#!/usr/bin/env node
// Opens every example in a real browser, at desktop and phone size, and checks what jsdom can't:
//   - the page boots with no script error and no console error,
//   - the kit's own layout audit (ReviewKit.audit(): words cut off, overlapping, controls covered) on the first view
//     and after the tips card is closed,
//   - a few real clicks and keys (options, views, the Feedback tab) raise no error,
//   - one full review by hand on unity-hud: a tweak, a circle with a label, stars, a pick and a note end up in the
//     feedback document; one with the keyboard alone; and the same review on a phone by touch (Chrome and WebKit),
//   - every example, served over http with the Content Security Policy that docs/TRUST.md gives, boots and takes a
//     few keys with nothing blocked.
// It saves a picture of each page at each size, and a report (report.json, report.md).
//
//   node test/browser/check.mjs --browser chrome --exe /usr/bin/google-chrome --out shots/chrome [--only a,b]
//   node test/browser/check.mjs --browser webkit --out shots/webkit
// --only takes examples and set-choose, set-changes, set-outlines, set-pages (pages of many pictures), checklist, print and print-flyer: made for the check (pages.mjs), and
// measure-pictures, measure-layout, measure-beside: measuring lengths and colors (measure.mjs);
// widths-shop, widths-checkout, widths-live: live pages at phone, tablet and desktop width (widths.mjs); words: typing over the text on the page (words.mjs); text: a Markdown file marked up (text.mjs).
//
// Chrome and Firefox go through puppeteer-core (a dev dependency; it downloads no browser) and the installed browser.
// WebKit, the engine of Safari on iPhone and Mac, goes through playwright-core and the WebKit build that
// `npx playwright install webkit` puts on the machine. The Browsers workflow runs all three on GitHub's runners. Exit code 1 when any page has a script error or the
// hand review fails; audit findings are reported, and fail only with --strict.
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, extname, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { checklistPage, flyerPage, printPage, testPages } from './pages.mjs';
import { measurePages, measureReview } from './measure.mjs';
import { widthPages, widthReview } from './widths.mjs';
import { textPage, textReview } from './text.mjs';
import { wordsPage, wordsReview } from './words.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : dflt; };
const flag = (name) => process.argv.includes('--' + name);
const browserName = arg('browser', 'chrome');
const exe = arg('exe', process.env.BROWSER_EXE);
const out = arg('out', join(root, 'shots', browserName));
const only = arg('only', '').split(',').filter(Boolean);
const strict = flag('strict');
const isWebkit = browserName === 'webkit';
if (!exe && !isWebkit) { console.error('--exe <path to the browser> is needed'); process.exit(2); }

const SIZES = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844, mobile: true },
];
// Messages a browser prints that say nothing about the page: a missing favicon on file://, autoplay policy notes.
const NOISE = [/favicon/i, /AudioContext was not allowed to start/i, /The AudioContext was not allowed/i, /autoplay/i];

const site = mkdtempSync(join(tmpdir(), 'ba-browser-'));
execFileSync(process.execPath, [join(root, 'tools/site.mjs'), site], { stdio: 'pipe' });
const pages = readdirSync(join(site, 'examples')).filter((d) => existsSync(join(site, 'examples', d, 'index.html')))
  .filter((d) => !only.length || only.includes(d)).sort();
mkdirSync(out, { recursive: true });

const browser = isWebkit
  ? await (await import('playwright-core')).webkit.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) })
  : await (await import('puppeteer-core')).default.launch({
    browser: browserName === 'firefox' ? 'firefox' : 'chrome',
    executablePath: exe,
    headless: true,
    args: browserName === 'firefox' ? [] : ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--allow-file-access-from-files', '--enable-unsafe-swiftshader' /* WebGL with no graphics card */],
  });
const version = (isWebkit ? 'WebKit/' : '') + await browser.version();
console.log(`${browserName}: ${version}`);

// pictures as JPEG: small enough to keep every run's pictures on a branch
const shot = (page, name, fullPage = false) => page.screenshot({ path: join(out, name + '.jpg'), type: 'jpeg', quality: 80, fullPage });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { browser: browserName, version, pages: [] };

async function open(url, size) {
  // fresh storage: every page opens as for a first-time visitor. WebKit sets the size, phone and touch per context.
  const ctx = isWebkit
    ? await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1, isMobile: !!size.mobile, hasTouch: !!size.mobile })
    : await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('script error: ' + (e?.message || e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (!NOISE.some((r) => r.test(t))) errors.push('console: ' + t);
  });
  // pages hold their own pictures, so index.html sent on by itself still shows them; the gallery page uses files beside it
  if (/examples/.test(url)) page.on('request', (r) => { if (/^file:.*\.(png|jpe?g|gif|webp|svg)$/i.test(r.url())) errors.push('a picture is read from beside the page: ' + r.url().split('/').slice(-2).join('/')); });
  if (!isWebkit) try {
    await page.setViewport({ width: size.width, height: size.height, deviceScaleFactor: 1, isMobile: !!size.mobile, hasTouch: !!size.mobile });
  } catch { await page.setViewport({ width: size.width, height: size.height }); } // Firefox: no touch emulation
  await page.goto(url, { waitUntil: 'load', timeout: 30000 });
  return { ctx, page, errors };
}

// A review page is ready when the kit has drawn its top bar. A locked page (tools/lock.mjs) shows only its passphrase
// box, and a session (tools/session.mjs) its list of pages with each review in a frame: those are ready when they show.
const ready = (page) => page.waitForFunction(() => document.querySelector('.rk .rk-top, #ba-lock, #ba-pages'), { timeout: 15000 });
// Vault opens the editor. Its five decoded tracks and transport are the ready signal.
async function readyExample(page, d, row) {
  if (d !== 'vault-09') return ready(page);
  if (isWebkit && await page.evaluate(() => !window.AudioContext || !window.OfflineAudioContext)) {
    const fallback = await page.evaluate(() => document.querySelectorAll('#source-tracks audio[controls]').length === 5 &&
      !!document.querySelector('#source-tracks a[download][href^="blob:"]') && document.documentElement.scrollWidth <= innerWidth + 1);
    if (!fallback) row.errors.push('missing or overflowing source playback and session download without Web Audio');
    return;
  }
  await page.waitForFunction(() => document.querySelector('#play:enabled') &&
    document.querySelectorAll('#tracks canvas').length === 5 &&
    document.querySelector('#wave4').width > 300);
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1))
    row.errors.push('the mixer overflows the viewport');
  await tap(page, '#loop', row);
  await page.keyboard.press('3');
  await page.waitForFunction(() => document.querySelector('#presets button:nth-child(3)[aria-pressed=true]') &&
    document.querySelector('#duck').value === '14' && document.querySelector('#clock').textContent !== '00:00.00');
  // Loop seeks to the cue even while the audio device is starting. Require sustained forward
  // progress after that seek, rather than assuming playback has started at a fixed wall time.
  const playback = await page.evaluate(() => new Promise((resolve) => {
    const clock = document.querySelector('#clock'), play = document.querySelector('#play');
    const seconds = () => { const [m, s] = clock.textContent.split(':').map(Number); return m * 60 + s; };
    let start = seconds(), previous = start, advances = 0;
    const timer = setTimeout(() => {
      cancelAnimationFrame(frame);
      resolve(`the mixer clock did not advance during playback (${play.textContent} at ${clock.textContent}, ${advances} advances)`);
    }, 5000);
    function check() {
      const now = seconds();
      if (now < previous) { start = now; advances = 0; } // wrapped the loop or changed snapshot
      if (now > previous) advances++;
      previous = now;
      if (advances >= 2 && now - start >= 0.2 && play.textContent === 'Pause') {
        clearTimeout(timer);
        resolve(null);
      } else frame = requestAnimationFrame(check);
    }
    let frame = requestAnimationFrame(check);
  }));
  if (playback) row.errors.push(playback);
  await tap(page, '#play', row);
}
const audit = (page) => page.evaluate(() => (window.ReviewKit?.audit ? window.ReviewKit.audit().map(({ el, ...r }) => r) : null));
// A click the way a person makes it, at the middle of the control. When something else sits on top of that point,
// the person would hit that instead: the check says what covers it (a finding), then clicks the control directly.
async function tap(page, sel, row) {
  const el = await page.$(sel);
  if (!el) throw new Error(`no ${sel} on the page`);
  await el.evaluate((e) => e.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  const cover = await el.evaluate((e) => {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    if (!top || top === e || e.contains(top) || top.contains(e) && top.tagName === 'LABEL') return null;
    const name = (n) => n.tagName.toLowerCase() + (n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\s+/).join('.') : '');
    return name(top) + (top.parentElement ? ' in ' + name(top.parentElement) : '');
  });
  if (cover) {
    row?.covered.push(`${sel} is under ${cover}`);
    await el.evaluate((e) => e.click());
  } else await el.click();
}
const visible = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); return !!el && el.getClientRects().length > 0 && !el.closest('[hidden]'); }, sel);

async function checkPage(d, size) {
  const url = pathToFileURL(join(site, 'examples', d, 'index.html')).href;
  const row = { page: d, size: size.name, errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await open(url, size);
  try {
    await readyExample(page, d, row);
    await wait(1500); // first frames, clips and models
    row.audit = (await audit(page)) || [];
    await shot(page, `${d}-${size.name}`);
    // close the tips card the way a reader does, then look again
    const close = '.rk-coach:not([hidden]) .rk-primary';
    // a round 2 page shows a second card (what changed) once the first closes
    for (let n = 0; n < 3 && await page.$(close); n++) { await tap(page, close, row); await wait(300); }
    row.auditAfterTips = (await audit(page)) || [];
    // a few real keys and clicks: each option, the views, the Feedback tab, back to Tweak
    for (const k of ['2', '3', '4', '1']) { await page.keyboard.press(k); await wait(120); }
    for (const v of ['side', 'grid', 'single']) {
      if (await visible(page, `[data-view="${v}"]`)) {
        await tap(page, `[data-view="${v}"]`, row); await wait(200);
        // a note's words stay on its picture
        for (const x of await page.evaluate(() => [...document.querySelectorAll('.rk-stage .rk-mlabel, .rk-stage .rk-mreply, .rk-stage .rk-slabel')].filter((t) => { const a = t.getBoundingClientRect(), b = t.closest('.rk-stage').getBoundingClientRect(); return a.width && (a.left < b.left - 2 || a.right > b.right + 2); }).map((t) => t.textContent))) row.errors.push(`${v}: the note “${x}” runs off its picture`);
        if (v === 'grid' && !size.mobile) { row.auditAfterTips.push(...((await audit(page)) || [])); await shot(page, `${d}-${size.name}-grid`); }
      }
    }
    if (size.mobile && await visible(page, '[data-act="sheet"]')) { await tap(page, '[data-act="sheet"]', row); await wait(300); }
    if (await visible(page, '[data-panel="feedback"]')) { await tap(page, '[data-panel="feedback"]', row); await wait(200); }
    row.auditAfterTips.push(...((await audit(page)) || []));
    await shot(page, `${d}-${size.name}-feedback`);
    if (await visible(page, '[data-panel="tweak"]')) { await tap(page, '[data-panel="tweak"]', row); await wait(150); }
    if (await visible(page, '[data-act="play"]')) { await tap(page, '[data-act="play"]', row); await wait(400); await tap(page, '[data-act="play"]', row); }
    await wait(300);
  } catch (e) {
    row.errors.push('check stopped: ' + String(e?.message || e).split('\n')[0]);
  }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}

// One review done by hand, with real pointer and key events: what reaches the agent is what was done on the page.
async function handReview() {
  const d = 'unity-hud';
  const row = { page: d, size: 'desktop', flow: 'hand review', errors: [], audit: [], auditAfterTips: [], covered: [] };
  if (!pages.includes(d)) return null;
  const { ctx, page, errors } = await open(pathToFileURL(join(site, 'examples', d, 'index.html')).href, SIZES[0]);
  try {
    await page.waitForFunction(() => document.querySelector('.rk .rk-top'), { timeout: 15000 });
    await wait(800);
    const close = '.rk-coach:not([hidden]) .rk-primary';
    for (let n = 0; n < 3 && await page.$(close); n++) { await tap(page, close, row); await wait(200); }
    await tap(page, '[data-view="single"]', row);
    await page.keyboard.press('4'); // the fourth tab: option c
    await wait(200);
    // something far down the panel brought into sight: the panel scrolls, the page around it never does
    const slid = await page.evaluate(() => { const l = document.querySelector('.rk-pbody').querySelectorAll('input, textarea, button'); l[l.length - 1].scrollIntoView({ block: 'center' }); return document.scrollingElement.scrollTop; });
    if (slid) row.errors.push(`the whole page slid up by ${slid} px, the bar at the top is out of sight`);
    await tap(page, '[data-panel="tweak"]', row); // the page opens on Feedback
    await wait(150);
    // a tweak typed into the color box, like a person pasting a hex
    const hex = await page.$('.rk-pbody input.rk-hex[data-k="accent"]');
    await hex.click();
    await hex.evaluate((el) => el.select()); // what a double click or Ctrl A does
    await hex.type('#00ff88');
    await page.keyboard.press('Enter');
    await wait(150);
    // a circle drawn with the mouse, then its label
    await page.keyboard.press('o');
    const box = await (await page.$('.rk-marks')).boundingBox();
    const x = box.x + box.width * 0.3, y = box.y + box.height * 0.3;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + 80, y + 50, { steps: 8 }); await page.mouse.up();
    await page.waitForSelector('.rk-pop:not([hidden]) textarea', { timeout: 3000 });
    await page.type('.rk-pop:not([hidden]) textarea', 'too busy here');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    // the circle adjusted: dragged by its edge, then made bigger by a corner, and still the same note
    const circle = () => page.evaluate(() => { const m = window.ReviewKit.state.marks[0]; return { x: m.x, y: m.y, w: m.w, h: m.h, id: m.id, label: m.label }; });
    const c0 = await circle();
    await wait(120); // Chrome lets go of the closed label box on its next frame
    await page.keyboard.press('z');
    await page.mouse.move(x + 40, y); await page.mouse.down();
    await page.mouse.move(x + 70, y + 40, { steps: 6 }); await page.mouse.up();
    const c1 = await circle();
    const corner = await page.evaluate(() => { const r = document.querySelector('.rk-selh[data-how="se"]')?.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    if (corner) { await page.mouse.move(corner.x, corner.y); await page.mouse.down(); await page.mouse.move(corner.x + 40, corner.y + 30, { steps: 6 }); await page.mouse.up(); }
    const c2 = await circle();
    await shot(page, `${d}-desktop-adjust`);
    if (!(c1.x > c0.x && c1.y > c0.y && c1.w === c0.w && c1.h === c0.h)) row.errors.push(`adjust: the circle did not move (${JSON.stringify([c0, c1])})`);
    if (!(corner && c2.w > c1.w && c2.h > c1.h && c2.id === c0.id && c2.label === 'too busy here')) row.errors.push(`adjust: the circle did not grow, or is not the same note (${JSON.stringify([c1, c2])})`);
    await page.keyboard.press('h');
    await tap(page, '[data-panel="feedback"]', row);
    await wait(150);
    await tap(page, '[data-rate="c"][data-n="4"]', row);
    await tap(page, 'label:has([data-pick="c"])', row);
    await page.type('textarea[data-note="c"]', 'Love the corners');
    await wait(200);
    const fb = await page.evaluate(() => window.ReviewKit.feedback());
    const dg = await page.evaluate(() => window.ReviewKit.digest());
    const want = [
      [fb.pick === 'c', 'the pick is option c'],
      [fb.options?.c?.marks?.length === 1, 'one mark on option c'],
      [/too busy here/.test(dg), 'the mark label is in the digest'],
      [/accent #[0-9a-f]{6}→#00ff88/i.test(dg), 'the accent tweak is in the digest'],
      [/stars c=4\/5/.test(dg), 'the stars are in the digest'],
      [/Love the corners/.test(dg), 'the note is in the digest'],
    ];
    for (const [ok, what] of want) if (!ok) row.errors.push('hand review: missing ' + what);
    row.digest = dg;
    await shot(page, `${d}-desktop-hand-review`);
  } catch (e) {
    row.errors.push('hand review stopped: ' + String(e?.message || e).split('\n')[0]);
  }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}

// One review with the keyboard alone, from the first Tab to Send: the focus may never fall back to the top of the page.
async function keyReview() {
  const d = 'unity-hud', row = { page: d, size: 'desktop', flow: 'review by keyboard', errors: [], audit: [], auditAfterTips: [], covered: [] };
  if (!pages.includes(d)) return null;
  const { ctx, page, errors } = await open(pathToFileURL(join(site, 'examples', d, 'index.html')).href, SIZES[0]);
  const has = (sel) => page.evaluate((s) => !!document.activeElement?.matches(s), sel);
  const to = async (sel) => { for (let i = 0; i < 90; i++) { if (await has(sel)) return; await page.keyboard.press('Tab'); } throw new Error(`Tab never reached ${sel}`); };
  const at = async (sel, after) => { await wait(60); if (!(await has(sel))) row.errors.push(`keyboard: after ${after} the focus is on ${await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 90))}, not ${sel}`); };
  const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
  try {
    await page.waitForFunction(() => document.querySelector('.rk .rk-top'), { timeout: 15000 });
    await wait(500);
    await to('.rk-tabs [role="tab"]'); await press('ArrowRight'); await at('.rk-tabs [data-opt="b"]', 'an arrow on the options');
    await to('.rk-tools [data-tool="pin"]'); await press('Enter', 'ArrowRight', 'ArrowDown'); await at('.rk-frame[data-opt="b"] .rk-vp', 'the arrows with Note in hand');
    await shot(page, `${d}-desktop-crosshair`);
    await press('Enter'); await page.waitForFunction(() => document.activeElement?.matches('.rk-pop textarea'), { timeout: 3000 });
    await page.keyboard.type('Too crowded'); await press('Enter'); await at('.rk-vp', 'naming the note');
    await press('h'); await to('[data-pick]'); await press(' ', 'ArrowDown', 'ArrowDown'); await at('[data-pick="b"]', 'picking');
    await to('[data-rate="b"]'); await press('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight'); await at('[data-rate="b"][data-n="4"]', 'the stars');
    await to('textarea[data-note="b"]'); await page.keyboard.type('Keep the corners');
    await to('[data-mlabel]'); await to('.rk-out [data-act="send"]'); await press('Enter');
    await page.waitForFunction(() => document.querySelector('.rk-sent')?.contains(document.activeElement), { timeout: 5000 });
    await press('Escape'); await at('.rk-out [data-act="send"]', 'closing what Send says');
    const dg = await page.evaluate(() => window.ReviewKit.digest());
    for (const [re, what] of [[/PICK b /, 'the pick'], [/stars b=4\/5/, 'the stars'], [/Too crowded/, 'the note on the picture'], [/Keep the corners/, 'the note']]) if (!re.test(dg)) row.errors.push(`keyboard: ${what} is not in the digest`);
    row.digest = dg;
  } catch (e) { row.errors.push('keyboard review stopped: ' + String(e?.message || e).split('\n')[0]); }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}

// The same review on a phone, with the finger: taps for every control, a circle drawn by touch where the browser
// can (Chrome; WebKit here has taps only, so its circle is drawn with the pointer). Firefox has no touch emulation.
// One shot from four cameras: a step is one game frame, the other cameras show the same one, a value without captured
// frames turns the picture into a labelled sketch, and a note says its frame and its camera.
async function trailReview() {
  const d = 'bullet-trail', row = { page: d, size: 'desktop', flow: 'frames and views', errors: [], audit: [], auditAfterTips: [], covered: [] };
  if (!pages.includes(d)) return null;
  const { ctx, page, errors } = await open(pathToFileURL(join(site, 'examples', d, 'index.html')).href, SIZES[0]);
  const want = (ok, what) => { if (!ok) row.errors.push('frames and views: ' + what); };
  const clock = () => page.evaluate(() => document.querySelector('.rk-time').textContent), tags = () => page.evaluate(() => [...document.querySelectorAll('.rk-stage .tag')].filter((x) => x.offsetParent).map((x) => x.textContent).join());
  // how much of the picture is lit like a trail: bright pixels in the canvas on show
  const lit = () => page.evaluate(() => { const c = [...document.querySelectorAll('.rk-stage .cam canvas')].find((x) => x.offsetParent), a = c.getContext('2d').getImageData(0, 200, 1280, 260).data; let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] > 235 && a[i + 1] > 180) n++; return n; });
  try {
    await page.waitForFunction(() => document.querySelector('.rk .rk-top'), { timeout: 15000 });
    await wait(800);
    for (let n = 0; n < 3 && await page.$('.rk-coach:not([hidden]) .rk-primary'); n++) { await tap(page, '.rk-coach:not([hidden]) .rk-primary', row); await wait(200); }
    await page.keyboard.press('2');
    await page.keyboard.press('<'); await wait(200); // to the shot
    for (let n = 0; n < 40 && !/frame 7\b/.test(await clock()); n++) await page.keyboard.press(+/frame (\d+)/.exec(await clock())[1] > 7 ? ',' : '.');
    want(/frame 7\b/.test(await clock()), `the clock says ${await clock()}`);
    await wait(400); await shot(page, `${d}-desktop-all`);
    want((await tags()) === 'Shooter,Side,Target,Muzzle', `the cameras are named ${await tags()}`);
    await tap(page, '[data-screenpick="side"]', row); await wait(400);
    want(/frame 7\b/.test(await clock()), `after changing the camera the clock says ${await clock()}`);
    const at7 = await lit(); await shot(page, `${d}-desktop-side`);
    await page.keyboard.press('p'); const box = await page.evaluate(() => { const r = document.querySelector('.rk-stage').getBoundingClientRect(); return [r.x + r.width * 0.5, r.y + r.height * 0.4]; });
    await page.mouse.click(...box); await page.waitForSelector('.rk-pop:not([hidden]) textarea', { timeout: 3000 }); await page.type('.rk-pop:not([hidden]) textarea', 'Gap here'); await page.keyboard.press('Enter'); await wait(200);
    const said = await page.evaluate(() => window.ReviewKit.digest());
    want(/"Gap here" @0\.1[23]s, frame 7.*\[on the side view\]/.test(said), `the note does not say its frame and camera: ${said.split('\n').filter((l) => /Gap|OPTION|\*/.test(l)).join(' / ').slice(0, 300)}`);
    await page.keyboard.press('h');
    await tap(page, '.rk-stage:not(.rk-under) .facts button', row); await wait(300);
    want(/sketch/.test(await tags()), 'the sketch is not labelled'); const drawn = await lit(); await shot(page, `${d}-desktop-sketch`);
    want(drawn > 40 && at7 > 40, `the trail is lit in ${at7} pixels captured and ${drawn} sketched`);
    row.auditAfterTips = await page.evaluate(() => (window.ReviewKit.audit?.() || []).map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
  } catch (e) { row.errors.push('frames and views stopped: ' + String(e?.message || e).split('\n')[0]); }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}

// The timing tried on a page of recorded clips: a stretch cut and a frame held. The clip in front has to go with it:
// never inside the cut, and standing still in the hold.
async function timingReview() {
  const d = 'dash-clips', row = { page: d, size: 'desktop', flow: 'timing', errors: [], audit: [], auditAfterTips: [], covered: [] };
  if (!pages.includes(d)) return null;
  const { ctx, page, errors } = await open(pathToFileURL(join(site, 'examples', d, 'index.html')).href, SIZES[0]);
  try {
    await page.waitForFunction(() => document.querySelector('.rk .rk-top'), { timeout: 15000 });
    await wait(800);
    for (let n = 0; n < 3 && await page.$('.rk-coach:not([hidden]) .rk-primary'); n++) { await tap(page, '.rk-coach:not([hidden]) .rk-primary', row); await wait(200); }
    await tap(page, '[data-view="single"]', row);
    await page.keyboard.press('2');
    await page.keyboard.press('y');
    await page.evaluate(() => { window.ReviewKit.state.sect = { a: 0.6, b: 1.1 }; });
    await tap(page, '[data-rt="cut"]', row);
    await wait(900);
    const seen = await page.evaluate(() => new Promise((done) => {
      const out = [], t0 = performance.now(), go = () => {
        const v = document.querySelector('.rk-stage:not(.rk-under) .rk-screen video');
        out.push([window.ReviewKit.time(), v ? v.currentTime : null, v ? v.seeking : false]);
        if (performance.now() - t0 < 2600) requestAnimationFrame(go); else done(out);
      };
      go();
    }));
    const inside = seen.filter(([t]) => t > 0.62 && t < 1.08).length, clip = seen.filter(([t, v, busy]) => v != null && !busy && v > 0.72 && v < 1.0).length;
    if (inside) row.errors.push(`timing: ${inside} of ${seen.length} moments shown are inside the cut`);
    if (clip > seen.length * 0.1) row.errors.push(`timing: the clip shows the cut stretch in ${clip} of ${seen.length} moments`);
    if (new Set(seen.map(([t]) => t.toFixed(1))).size < 5) row.errors.push('timing: the clock is not running');
    await shot(page, `${d}-desktop-timing`);
    row.auditAfterTips = await page.evaluate(() => (window.ReviewKit.audit?.() || []).map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
    // backwards: the clock goes down and the clip follows it, frame by frame
    await page.keyboard.press('Escape');
    for (let i = 0; i < 4; i++) await tap(page, '[data-act="speed"]', row);
    await wait(400);
    const back = await page.evaluate(() => new Promise((done) => {
      const clock = [], frames = [], start = performance.now();
      let t0;
      const go = () => {
        const v = document.querySelector('.rk-stage:not(.rk-under) .rk-screen video');
        const t = window.ReviewKit.time(), now = performance.now();
        // A pending forward seek can finish after the speed change. Start at the first
        // aligned frame, with a deadline so a stalled clip still fails the check.
        if (!t0 && v && Math.abs(t - v.currentTime) > 0.05 && now - start < 1000) return requestAnimationFrame(go);
        t0 ??= now;
        clock.push(t);
        if (v) frames.push(v.currentTime);
        if (performance.now() - t0 < 900) return requestAnimationFrame(go);
        done({ clock, frames, noCodec: !!v && Number.isNaN(v.duration) });
      };
      go();
    }));
    const backwards = (name, times, min, jitter) => {
      let prev = times[0], falls = 0, wraps = 0;
      for (const t of times.slice(1)) {
        // WebKit reports the requested time, then rounds it to the decoded frame. Match
        // syncMedia's 20 ms tolerance. Keep the anchor so slow forward drift still counts.
        if (Math.abs(t - prev) <= jitter) continue;
        if (t < prev) falls++;
        else if (prev < 0.5 && t > 1.5) wraps++; // the two-second clip looped
        else row.errors.push(`backwards: ${name} advanced from ${prev} to ${t}`);
        prev = t;
      }
      if (falls < min || wraps > 1) row.errors.push(`backwards: ${name} fell ${falls} times and looped ${wraps} times in ${times.length} samples`);
    };
    backwards('clock', back.clock, 6, 0);
    if (browserName === 'firefox' && back.noCodec) row.skipped = 'backwards and timing: this Firefox has no codec for the clips, so only the clock was checked, not the clip';
    else backwards('clip', back.frames, 4, 0.02);
    const dg = await page.evaluate(() => window.ReviewKit.digest());
    if (!/timing they tried and want: cut 0\.60-1\.10 s/.test(dg)) row.errors.push('timing: not in the digest');
    row.digest = dg;
  } catch (e) { row.errors.push('timing stopped: ' + String(e?.message || e).split('\n')[0]); }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}
async function touchAt(page, sel, row) {
  const el = await page.$(sel);
  if (!el) throw new Error(`no ${sel} on the page`);
  await el.evaluate((e) => e.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  await wait(80);
  const b = await el.boundingBox();
  if (!b || !b.width) throw new Error(`${sel} is not shown`);
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  const cover = await page.evaluate(([px, py, s]) => {
    const e = document.querySelector(s), top = document.elementFromPoint(px, py);
    if (!top || top === e || e.contains(top) || (top.contains(e) && top.tagName === 'LABEL')) return null;
    return top.tagName.toLowerCase() + (typeof top.className === 'string' && top.className ? '.' + top.className.trim().split(/\s+/).join('.') : '');
  }, [x, y, sel]);
  if (cover) row.covered.push(`phone: ${sel} is under ${cover}`);
  await page.touchscreen.tap(x, y);
}
async function phoneReview() {
  const d = 'unity-hud';
  if (!pages.includes(d) || browserName === 'firefox') return null;
  const row = { page: d, size: 'phone', flow: 'hand review by touch', errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await open(pathToFileURL(join(site, 'examples', d, 'index.html')).href, SIZES[1]);
  try {
    await page.waitForFunction(() => document.querySelector('.rk .rk-top'), { timeout: 15000 });
    await wait(800);
    const close = '.rk-coach:not([hidden]) .rk-primary';
    for (let n = 0; n < 3 && await page.$(close); n++) { await touchAt(page, close, row); await wait(250); }
    await touchAt(page, '.rk-tabs [data-opt="c"]', row);
    await wait(250);
    if (!(await visible(page, '.rk-pbody input.rk-hex[data-k="accent"]'))) await touchAt(page, '[data-panel="tweak"]', row);
    await touchAt(page, '.rk-pbody input.rk-hex[data-k="accent"]', row);
    await page.evaluate(() => document.querySelector('.rk-pbody input.rk-hex[data-k="accent"]').select());
    await page.keyboard.type('#00ff88');
    await page.keyboard.press('Enter');
    await wait(150);
    await touchAt(page, '[data-act="draw"]', row); // the shapes and what a mark means show once Draw is on
    await wait(250);
    await touchAt(page, '[data-tool="circle"]', row);
    await shot(page, `${d}-phone-draw`);
    const box = await (await page.$('.rk-frame[data-opt="c"] .rk-marks, .rk-marks')).boundingBox();
    const x = box.x + box.width * 0.3, y = box.y + box.height * 0.3;
    if (!isWebkit) {
      const t = await page.touchscreen.touchStart(x, y);
      for (let i = 1; i <= 8; i++) await t.move(x + i * 8, y + i * 5);
      await t.end();
    } else {
      await page.mouse.move(x, y); await page.mouse.down();
      await page.mouse.move(x + 64, y + 40, { steps: 8 }); await page.mouse.up();
    }
    await page.waitForSelector('.rk-pop:not([hidden]) textarea', { timeout: 3000 });
    await page.focus('.rk-pop:not([hidden]) textarea');
    await page.keyboard.type('too busy here');
    await page.keyboard.press('Enter');
    await wait(200);
    await touchAt(page, '[data-tool="look"]', row); // done marking: the panel comes back
    await wait(250);
    await touchAt(page, '[data-panel="feedback"]', row);
    await wait(250);
    await touchAt(page, '[data-rate="c"][data-n="4"]', row);
    await touchAt(page, 'label:has([data-pick="c"])', row);
    await touchAt(page, 'textarea[data-note="c"]', row);
    await page.focus('textarea[data-note="c"]');
    await page.keyboard.type('Love the corners');
    await wait(200);
    const fb = await page.evaluate(() => window.ReviewKit.feedback());
    const dg = await page.evaluate(() => window.ReviewKit.digest());
    const want = [
      [fb.pick === 'c', 'the pick is option c'],
      [fb.options?.c?.marks?.length === 1, 'one mark on option c'],
      [/too busy here/.test(dg), 'the mark label is in the digest'],
      [/accent #[0-9a-f]{6}→#00ff88/i.test(dg), 'the accent tweak is in the digest'],
      [/stars c=4\/5/.test(dg), 'the stars are in the digest'],
      [/Love the corners/.test(dg), 'the note is in the digest'],
    ];
    for (const [ok, what] of want) if (!ok) row.errors.push('phone review: missing ' + what);
    row.digest = dg;
    await shot(page, `${d}-phone-hand-review`);
  } catch (e) {
    row.errors.push('phone review stopped: ' + String(e?.message || e).split('\n')[0]);
    try { await shot(page, `${d}-phone-hand-review-stopped`); } catch {}
  }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}

// the gallery page itself
// Pictures with the notes drawn in: made in the page from notes on a panel page, a 3D model, stills and a waveform. Each must be a
// real picture (many colors, not one flat fill) and is kept with the page pictures, to be looked at.
async function notePictures() {
  const row = { page: 'note pictures', size: 'desktop', flow: 'pictures with notes', errors: [], audit: [], auditAfterTips: [], covered: [] };
  for (const d of ['hero-walk', 'cutscene-timing', 'team-review', 'pickup-sound']) {
    if (only.length && !only.includes(d)) continue;
    const { ctx, page, errors } = await open(pathToFileURL(join(site, 'examples', d, 'index.html')).href, SIZES[0]);
    try {
      await ready(page);
      await wait(900);
      const got = await page.evaluate(async () => {
        const S = window.ReviewKit.state, o = S.opts[0], st = document.querySelector('.rk-stage'), W = st.offsetWidth, H = st.offsetHeight;
        S.marks.push({ id: 'p1', opt: o.id, kind: 'pin', x: W * 0.5, y: H * 0.45, color: '#ff3b30', label: 'Too much here, tone it down', t: 0.3 }, { id: 'p2', opt: o.id, kind: 'circle', x: W * 0.3, y: H * 0.3, w: W * 0.2, h: H * 0.25, color: '#34c759', label: 'Keep this', t: 0.3 });
        const { files, lost, failed } = await window.ReviewKit.pictures(), f = files.find((x) => x.name.includes('note-1-2')) || files[0];
        if (!f) return { n: 0, lost, failed };
        const bm = await createImageBitmap(f.blob), c = document.createElement('canvas'); c.width = 64; c.height = 64;
        const g = c.getContext('2d'); g.drawImage(bm, 0, 0, bm.width, bm.height * 0.8, 0, 0, 64, 64);
        const px = g.getImageData(0, 0, 64, 64).data, seen = new Set();
        for (let i = 0; i < px.length; i += 4) seen.add(`${px[i] >> 4},${px[i + 1] >> 4},${px[i + 2] >> 4}`);
        const url = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f.blob); });
        return { n: files.length, lost, failed, name: f.name, w: bm.width, h: bm.height, colors: seen.size, url };
      });
      console.log(`     note pictures ${d}: ${got.n} made, ${got.lost} with something missing, ${got.failed} failed, ${got.w}x${got.h}, ${got.colors} colors`);
      if (!got.n || got.failed || got.colors < 8) row.errors.push(`${d}: ${got.n} pictures, ${got.failed} failed, ${got.colors} colors`);
      if (got.url) writeFileSync(join(out, `note-picture-${d}.png`), Buffer.from(got.url.split(',')[1], 'base64'));
      row.errors.push(...errors.map((e) => `${d}: ${e}`));
    } catch (e) { row.errors.push(`${d}: ${String(e?.message || e).split('\n')[0]}`); }
    await ctx.close();
  }
  return row;
}

// Outlines on changed pictures, by hand: how many places changed, on to the next one, the same change on others in one press.
async function outlinesReview(url, size) {
  const row = { page: 'set-outlines', size: size.name, flow: 'what changed', errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await open(url, size), S = (f) => page.evaluate(f), want = (ok, what) => { if (!ok) row.errors.push(`set-outlines: ${what}`); };
  const pic = async (id) => { await S(() => window.ReviewKit.state.view === 'grid' || document.querySelector('[data-act="set-all"]').click()); await wait(200); await tap(page, `.rk-cell[data-cell="${id}"] .rk-cpic`, row); await wait(1500); };
  const lines = () => S(() => [...document.querySelectorAll('.rk-frame')].map((f) => ({ n: f.querySelectorAll('.rk-diffs .rk-dl').length, at: [...f.querySelectorAll('.rk-diffs .rk-dl')].map((r) => { const b = r.getBoundingClientRect(), v = f.querySelector('.rk-vp').getBoundingClientRect(); return [b.left - v.left, b.top - v.top, b.width, b.height].map(Math.round); }) })));
  try {
    await ready(page); await wait(900);
    for (let n = 0; n < 3 && await page.$('.rk-coach:not([hidden]) .rk-primary'); n++) { await tap(page, '.rk-coach:not([hidden]) .rk-primary', row); await wait(200); }
    await pic('news');
    const news = await S(() => ({ d: window.ReviewKit.changed(), say: document.querySelector('.rk-setdiff')?.textContent, view: window.ReviewKit.state.view }));
    want(news.d?.places?.length === 1 && news.d.moved?.by === 64, `the notice is one place and the rest moved 64 px: ${JSON.stringify(news)}`);
    want(/1 place changed/.test(news.say || ''), `the bar says "${news.say}"`);
    await shot(page, `set-outlines-${size.name}-moved`);
    await pic('account');
    const a = await lines();
    want(a.every((f) => f.n === 1 && f.at[0][2] > 100), `an outline on each side: ${JSON.stringify(a)}`);
    await tap(page, '[data-setdiff]', row); await wait(250);
    await shot(page, `set-outlines-${size.name}-next`);
    if (!size.mobile) { await page.keyboard.press('b'); await wait(100); want((await lines()).every((f) => f.n === 0), 'B did not take the outlines away'); await page.keyboard.press('b'); }
    await wait(1200);
    row.auditAfterTips.push(...((await audit(page)) || []));
    await tap(page, '.rk-setv[data-setv="reject"]', row); await wait(500);
    await shot(page, `set-outlines-${size.name}-offer`);
    want(/also on 2 more/.test(await S(() => document.querySelector('.rk-toast').textContent)), 'the same change on the two others is not offered');
    want(await S(() => { const t = document.querySelector('.rk-toast'), b = t.querySelector('button'); return b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= t.getBoundingClientRect().right; }), 'the button of the offer is cut');
    await tap(page, '.rk-toast.rk-show button', row); await wait(400);
    const said = await S(() => ({ v: window.ReviewKit.state.setv, at: window.ReviewKit.state.screen }));
    want(['account', 'cart', 'orders'].every((k) => said.v[k] === 'reject') && !said.v.news && said.at === 'news', `after "Reject them too": ${JSON.stringify(said)}`);
    row.digest = await S(() => window.ReviewKit.digest());
    want(/what changed on account\.png, cart\.png, orders\.png: 1 place, .* in px: 0,0 960x48/.test(row.digest), 'the digest does not say where they changed');
    await tap(page, '[data-act="undo"]', row); await wait(300);
    want(!/also on/.test(await S(() => document.querySelector('.rk-toast.rk-show')?.textContent || '')), 'undo brought the offer back');
    want((await S(() => Object.keys(window.ReviewKit.state.setv).length)) === 1, 'one undo did not take the two back');
    await shot(page, `set-outlines-${size.name}-end`);
  } catch (e) { row.errors.push('stopped: ' + String(e?.message || e).split('\n')[0]); try { await shot(page, `set-outlines-${size.name}-stopped`); } catch {} }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}
// A document in two versions, by hand: the sheet of pages, only the changed ones, a page side by side, a note on it, facing pages.
async function pagesReview(url, size) {
  const row = { page: 'set-pages', size: size.name, flow: 'pages of a document', errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await open(url, size), S = (f) => page.evaluate(f), want = (ok, what) => { if (!ok) row.errors.push(`set-pages: ${what}`); };
  try {
    await ready(page); await wait(2600);
    await shot(page, `set-pages-${size.name}-first`);
    for (let n = 0; n < 3 && await page.$('.rk-coach:not([hidden]) .rk-primary'); n++) { await tap(page, '.rk-coach:not([hidden]) .rk-primary', row); await wait(200); }
    const cells = await S(() => [...document.querySelectorAll('.rk-cell .rk-cname')].map((c) => c.textContent.trim()));
    want(cells.length === 5 && /no change/.test(cells[0]) && !/no change/.test(cells[2]) && /only in Brochure v2/.test(cells[4]), `the sheet says ${JSON.stringify(cells)}`);
    row.auditAfterTips.push(...((await audit(page)) || []));
    await tap(page, '[data-setf="diff"]', row); await wait(300);
    want((await S(() => document.querySelectorAll('.rk-cell').length)) === 2, 'Changed does not show the two pages that differ');
    await tap(page, '.rk-cell[data-cell="p3"] .rk-cpic', row); await wait(700);
    await shot(page, `set-pages-${size.name}-page`);
    want(/^Page 3\s+of 5/.test(await S(() => document.querySelector('.rk-setname').textContent.trim())), 'the bar does not say Page 3 of 5');
    want((await S(() => document.querySelectorAll('.rk-diffs .rk-dl').length)) === (size.mobile ? 1 : 2), 'the change on page 3 is not outlined');
    await tap(page, '[data-tool="pin"]', row); await wait(150);
    const box = await (await page.$('.rk-frame:last-child .rk-vp')).boundingBox();
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.4);
    await page.waitForSelector('.rk-pop:not([hidden]) textarea', { timeout: 3000 });
    await page.type('.rk-pop:not([hidden]) textarea', 'too small to read');
    await page.keyboard.press('Enter'); await wait(200);
    row.digest = await S(() => window.ReviewKit.digest());
    want(/"too small to read" \[on page 3\]/.test(row.digest), 'the note does not say its page');
    await S(() => document.querySelector('[data-act="set-all"]').click()); await wait(200);
    await S(() => document.querySelector('[data-act="spreads"]').click()); await wait(600);
    await shot(page, `set-pages-${size.name}-facing`);
    const f = await S(() => [...document.querySelectorAll('.rk-facing')].slice(0, 2).map((x) => [...x.querySelectorAll('.rk-cpic')].map((c) => { const r = c.getBoundingClientRect(); return [r.left, r.right, r.width, r.height].map(Math.round); })));
    want(f[0]?.length === 1 && f[1]?.length === 2 && Math.abs(f[1][0][1] - f[1][1][0]) < 3 && f[1][0][3] > f[1][0][2], `facing pages: ${JSON.stringify(f)}`);
    row.auditAfterTips.push(...((await audit(page)) || []));
  } catch (e) { row.errors.push('stopped: ' + String(e?.message || e).split('\n')[0]); try { await shot(page, `set-pages-${size.name}-stopped`); } catch {} }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}
// Pages of many pictures (tools/set.mjs), gone through by hand: the sheet, a verdict by key and by button, a long page
// that scrolls, a mark that belongs to its picture, and what comes back.
async function setReview(kind, url, size) {
  const row = { page: `set-${kind}`, size: size.name, flow: 'set of pictures', errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await open(url, size);
  const want = (ok, what) => { if (!ok) row.errors.push(`set-${kind}: ${what}`); };
  const S = (f) => page.evaluate(f);
  try {
    await ready(page);
    await wait(900);
    await shot(page, `set-${kind}-${size.name}-first`);
    row.audit = (await audit(page)) || [];
    for (let n = 0; n < 3 && await page.$('.rk-coach:not([hidden]) .rk-primary'); n++) { await tap(page, '.rk-coach:not([hidden]) .rk-primary', row); await wait(200); }
    const cells = await S(() => [...document.querySelectorAll('.rk-cell img')].map((i) => ({ ok: i.naturalWidth > 0, w: i.getBoundingClientRect().width })));
    want(cells.length === (kind === 'choose' ? 14 : 4), `${cells.length} pictures on the sheet`);
    want(cells.slice(0, 4).every((c) => c.ok && c.w > 60), 'the first pictures did not load');
    await tap(page, '.rk-cell:nth-of-type(2) .rk-cbar button', row); // the first verdict, on the sheet
    await wait(200);
    await shot(page, `set-${kind}-${size.name}-sheet`);
    row.auditAfterTips.push(...((await audit(page)) || []));
    await tap(page, '.rk-cell .rk-cpic', row);
    await wait(500);
    if (!size.mobile) { await page.keyboard.press('y'); await wait(400); await page.keyboard.press('n'); await wait(500); }
    await shot(page, `set-${kind}-${size.name}-one`);
    row.auditAfterTips.push(...((await audit(page)) || []));
    const st = await S(() => ({ said: Object.keys(window.ReviewKit.state.setv).length, view: window.ReviewKit.state.view, screen: window.ReviewKit.state.screen }));
    if (!size.mobile) want(st.said === 3 || st.said === 2, `${st.said} verdicts after three presses`);
    want(st.view !== 'grid', 'a press on a picture did not open it');
    if (kind === 'changes' && !size.mobile) { // the long page: as wide as fits, from its top, and the wheel goes down it on both sides
      await S(() => window.ReviewKit.state.screens && document.querySelector('[data-act="set-all"]').click()); await wait(300);
      await S(() => [...document.querySelectorAll('.rk-cell')].find((c) => /home/.test(c.dataset.cell)).querySelector('.rk-cpic').click()); await wait(600);
      const at = () => S(() => { const v = document.querySelector('.rk-vp').getBoundingClientRect(), s = [...document.querySelectorAll('.rk-setpic')].map((i) => i.getBoundingClientRect()); return { top: s.map((r) => Math.round(r.top - v.top)), h: Math.round(s[0].height), w: Math.round(s[0].width), vw: Math.round(v.width), vh: Math.round(v.height) }; });
      const a = await at();
      want(a.h > a.vh * 1.5 && a.top.every((t) => t >= 0 && t < 80), `the long page is not at its top, as wide as fits (${JSON.stringify(a)})`);
      const b0 = await (await page.$('.rk-vp')).boundingBox();
      await page.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2);
      if (isWebkit) await page.mouse.wheel(0, 400); else await page.mouse.wheel({ deltaY: 400 });
      await wait(300);
      const b = await at();
      want(b.top.every((t, i) => t < a.top[i] - 300), `the wheel did not scroll both sides (${JSON.stringify(b)})`);
      await shot(page, `set-${kind}-${size.name}-long`);
    }
    if (kind === 'choose') { // three beside each other; closer on one is closer on all
      await S(() => document.querySelector('[data-act="set-all"]').click()); await wait(250);
      await tap(page, '[data-act="beside"]', row); await wait(150);
      for (const n of [4, 5, 7]) { await tap(page, `.rk-cell:nth-of-type(${n}) .rk-cpic`, row); await wait(80); }
      await shot(page, `set-${kind}-${size.name}-picking`);
      await tap(page, '[data-act="beside-go"]', row); await wait(400);
      const see = () => S(() => [...document.querySelectorAll('.rk-beside .rk-cell')].map((c) => { const i = c.querySelector('img').getBoundingClientRect(), v = document.querySelector('.rk-stages').getBoundingClientRect(), r = c.getBoundingClientRect(); return { w: Math.round(i.width), h: Math.round(i.height), in: r.bottom <= v.bottom + 1 && r.right <= v.right + 1 }; }));
      const a = await see();
      want(a.length === 3 && a.every((c) => c.in && c.w > 120 && c.h > 70), `three beside each other: ${JSON.stringify(a)}`);
      row.auditAfterTips.push(...((await audit(page)) || []));
      await shot(page, `set-${kind}-${size.name}-beside`);
      const box = await (await page.$('.rk-beside .rk-cell:nth-child(2) .rk-cpic')).boundingBox();
      await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.4); await wait(200);
      const b = await see();
      want(b.every((c, i) => c.w > a[i].w * 2.5), `a click did not look closer at all of them: ${JSON.stringify(b)}`);
      await shot(page, `set-${kind}-${size.name}-closer`);
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5); await wait(100);
      const id = await S(() => document.querySelector('.rk-beside .rk-cell').dataset.cell);
      await tap(page, '.rk-beside .rk-cell:first-child [data-setv="maybe"]', row); await wait(150);
      const v = await S(() => ({ v: window.ReviewKit.state.setv, n: document.querySelectorAll('.rk-beside .rk-cell').length }));
      want(v.v[id] === 'maybe' && v.n === 3, `Maybe while comparing: ${JSON.stringify(v)}`);
      await tap(page, '[data-act="set-all"]', row); await wait(200);
      await tap(page, '.rk-cell:nth-of-type(1) .rk-cpic', row); await wait(400);
    }
    if (!size.mobile) { // a pin on this picture is about this picture, in its own pixels
      await page.keyboard.press('p');
      const box = await (await page.$('.rk-frame:last-child .rk-vp')).boundingBox();
      await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.5);
      await page.waitForSelector('.rk-pop:not([hidden]) textarea', { timeout: 3000 });
      await page.type('.rk-pop:not([hidden]) textarea', 'this corner');
      await page.keyboard.press('Enter');
      await wait(150);
      await page.keyboard.press('h');
      await shot(page, `set-${kind}-${size.name}-marked`);
      row.digest = await S(() => window.ReviewKit.digest());
      want(/SET \d+ .*(kept|accepted)/.test(row.digest), 'the verdicts are not in the digest');
      want(/at \d+,\d+ px "this corner" \[on .*\.png\]/.test(row.digest), 'the pin does not name its picture and pixel');
      const files = await S(async () => { const { files, failed } = await window.ReviewKit.pictures(); return { n: files.length, failed }; });
      want(files.n === 1 && !files.failed, `pictures with notes: ${JSON.stringify(files)}`);
    } else {
      await tap(page, '[data-panel="feedback"]', row); await wait(300);
      await shot(page, `set-${kind}-${size.name}-feedback`);
    }
  } catch (e) { row.errors.push('set stopped: ' + String(e?.message || e).split('\n')[0]); try { await shot(page, `set-${kind}-${size.name}-stopped`); } catch {} }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}

// A checklist, answered by hand: by key at a desk, by touch on a phone, with a note on what is wrong; Show me; and Send asks once.
async function checklistReview(url, size) {
  const row = { page: 'checklist', size: size.name, flow: 'checklist', errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await open(url, size);
  const want = (ok, what) => { if (!ok) row.errors.push(`checklist: ${what}`); };
  const S = (f) => page.evaluate(f), shell = () => S(() => Math.round(document.querySelector('.rk-top').getBoundingClientRect().top));
  try {
    await ready(page);
    await wait(600);
    for (let n = 0; n < 3 && await page.$('.rk-coach:not([hidden]) .rk-primary'); n++) { await tap(page, '.rk-coach:not([hidden]) .rk-primary', row); await wait(200); }
    if (size.mobile) {
      if (await S(() => document.querySelector('.rk').dataset.sheet) === 'peek') { await tap(page, '[data-panel="feedback"]', row); await wait(300); } // the panel already fills what the picture leaves
      await tap(page, '[data-ck="logo-2026-one"][data-v="fail"]', row); await wait(150);
      await tap(page, '[data-ck="colors-from-summer-palette"][data-v="pass"]', row); await wait(150);
    } else {
      await page.keyboard.down('Shift'); await page.keyboard.press('KeyC'); await page.keyboard.up('Shift');
      await page.keyboard.press('n'); await wait(100);
      await page.keyboard.type('Still the one from 2025');
      await page.keyboard.press('Enter'); await page.keyboard.press('y'); await wait(150);
    }
    want(await S(() => JSON.stringify(Object.values(window.ReviewKit.state.checks).map((x) => x.v))) === '["fail","pass"]', `answers: ${await S(() => JSON.stringify(window.ReviewKit.state.checks))}`);
    await shot(page, `checklist-${size.name}-answered`);
    row.auditAfterTips.push(...((await audit(page)) || []));
    if (size.mobile) {
      await tap(page, '[data-tool="pin"]', row); await wait(200);
      want(await S(() => document.querySelector('.rk').classList.contains('rk-ismarking')), 'Note did not enter marking mode');
    }
    await tap(page, '.rk-top [data-act="send"]', row); await wait(400);
    want(await S(() => getComputedStyle(document.querySelector('.rk-panel')).visibility === 'visible'), 'marking hid the checklist');
    want(await visible(page, '.rk-ckask'), 'Send did not ask about the open required checks');
    want(await S(() => { const a = document.querySelector('.rk-ckask').getBoundingClientRect(), b = document.querySelector('.rk-pbody').getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; }), 'the question is out of sight');
    want(await shell() === 0, `the page moved by ${await shell()} px`);
    await shot(page, `checklist-${size.name}-asks`);
    row.auditAfterTips.push(...((await audit(page)) || []));
    await tap(page, '[data-act="check-go"]', row); await wait(200);
    want(await S(() => document.activeElement?.dataset.ck) === 'dates-weekdays-match-calendar', 'Answer them did not go to the first open one');
    await tap(page, '[data-ckshow="dates-weekdays-match-calendar"]', row); await wait(300);
    want(await S(() => { const r = document.querySelector('.rk-ckring')?.getBoundingClientRect(), p = document.querySelector('.rk-stages [data-part="date"]').getBoundingClientRect(); return !!r && r.left <= p.left && r.right >= p.right && r.top <= p.top && r.bottom >= p.bottom; }), 'Show me did not frame the date');
    await shot(page, `checklist-${size.name}-show`);
    row.digest = await S(() => window.ReviewKit.digest());
    want(/CHECKLIST 6 checks: 1 failed, 1 passed, 4 not answered/.test(row.digest), 'the checklist is not in the digest');
    await S(() => { document.documentElement.dataset.theme = 'dark'; document.querySelector('.rk-ckb button').focus({ preventScroll: true }); });
    if (size.mobile) await S(() => document.querySelector('.rk-grip').click());
    await wait(300);
    await shot(page, `checklist-${size.name}-dark`);
  } catch (e) { row.errors.push('checklist stopped: ' + String(e?.message || e).split('\n')[0]); try { await shot(page, `checklist-${size.name}-stopped`); } catch {} }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}

// A leaflet for print: what is wrong on the sheet, the marks, a note in mm, and its real size once the screen is set.
async function printReview(url, size) {
  const row = { page: 'print', size: size.name, flow: 'print', errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await open(url, size);
  const want = (ok, what) => { if (!ok) row.errors.push(`print: ${what}`); };
  const S = (f, a) => page.evaluate(f, a);
  try {
    await ready(page);
    await wait(700);
    for (let n = 0; n < 3 && await page.$('.rk-coach:not([hidden]) .rk-primary'); n++) { await tap(page, '.rk-coach:not([hidden]) .rk-primary', row); await wait(200); }
    want(await S(() => [...document.querySelectorAll('.rk-cpr')].map((x) => x.textContent).join()) === '76 dpi,no bleed', 'the sheet does not say what a printer would send back');
    await shot(page, `print-${size.name}-sheet`);
    await tap(page, '.rk-cpic[data-item="outside"]', row); await wait(500);
    const lines = await S(() => { const pic = document.querySelector('.rk-setpic').getBoundingClientRect(), k = pic.width / 303, mid = (r) => ((r.left + r.right) / 2 - pic.left) / k, t = document.querySelector('.rk-prl.rk-prc').getBoundingClientRect(); return { f: [...document.querySelectorAll('.rk-prl.rk-prf')].map((x) => mid(x.getBoundingClientRect())), t: [mid(t), t.width / k] }; }); // Firefox counts the thickness of a line
    want(Math.abs(lines.t[0] - 151.5) < 0.6 && Math.abs(lines.t[1] - 297) < 2 && Math.abs(lines.f[0] - 102) < 0.6 && Math.abs(lines.f[1] - 201) < 0.6, `the lines are off: ${JSON.stringify(lines)}`);
    if (!size.mobile) {
      await tap(page, '.rk-prsec [data-act="guides"]', row); await wait(150);
      for (const g of ['bleed', 'margin', 'cut']) { await tap(page, `[data-guide="${g}"]`, row); await wait(80); }
      await shot(page, `print-${size.name}-menu`);
      await page.keyboard.press('Escape');
      await page.keyboard.press('p');
      const r = await S(() => { const b = document.querySelector('.rk-setpic').getBoundingClientRect(); return { x: b.left, y: b.top, k: b.width / 303 }; });
      await page.mouse.click(r.x + 23 * r.k, r.y + 103 * r.k); // 20 mm, 100 mm on the cut page
      await page.waitForSelector('.rk-pop:not([hidden]) textarea', { timeout: 3000 });
      await page.type('.rk-pop:not([hidden]) textarea', 'move this in');
      await page.keyboard.press('Enter'); await wait(150); await page.keyboard.press('h');
      row.digest = await S(() => window.ReviewKit.digest());
      const m = /at ([\d.]+) mm, ([\d.]+) mm.*"move this in"/.exec(row.digest);
      want(m && Math.abs(m[1] - 20) < 0.7 && Math.abs(m[2] - 100) < 0.7, `the pin is at ${m ? m.slice(1) : 'no place in mm'}`);
      want(/LOW RESOLUTION inside\.png/.test(row.digest), 'the low picture is not in the digest');
    }
    await shot(page, `print-${size.name}-marks`);
    row.auditAfterTips.push(...((await audit(page)) || []));
    await S(() => [...document.querySelectorAll('[data-setgo="1"]')].pop().click()); await wait(200);
    await S(() => [...document.querySelectorAll('[data-setgo="1"]')].pop().click()); await wait(400);
    want(await S(() => /No bleed in the picture/.test(document.querySelector('.rk-prsec').textContent)), 'the card does not say that it has no bleed');
    await S(() => document.querySelector('.rk-prsec [data-act="real"]').click()); await wait(300);
    want(await visible(page, '.rk-cal .rk-calcard'), 'Real size did not ask how large the screen is');
    await S(() => { const i = document.querySelector('.rk-cal input'); i.value = 600; i.dispatchEvent(new Event('input', { bubbles: true })); }); // 14 ^ 0.6 = 4.87 px to a mm
    await wait(100);
    await shot(page, `print-${size.name}-screen`);
    row.auditAfterTips.push(...((await audit(page)) || []));
    await tap(page, '[data-act="real-ok"]', row); await wait(400);
    const w = await S(() => document.querySelector('.rk-setpic').getBoundingClientRect().width);
    want(Math.abs(w - 85 * 14 ** 0.6) < 3, `the card is ${Math.round(w)} px wide, not ${Math.round(85 * 14 ** 0.6)}`);
    await shot(page, `print-${size.name}-real`);
    await page.keyboard.press('0'); await wait(200);
    want(await S(() => !window.ReviewKit.state.real), '0 did not go back from Real size');
  } catch (e) { row.errors.push('print stopped: ' + String(e?.message || e).split('\n')[0]); try { await shot(page, `print-${size.name}-stopped`); } catch {} }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}

// One flyer in two versions: each picture is the page, standing up in every layout, with its marks and its resolution.
async function flyerReview(url, size) {
  const row = { page: 'print-flyer', size: size.name, flow: 'print', errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await open(url, size);
  const want = (ok, what) => { if (!ok) row.errors.push(`print-flyer: ${what}`); };
  try {
    await ready(page);
    await wait(900);
    for (let n = 0; n < 3 && await page.$('.rk-coach:not([hidden]) .rk-primary'); n++) { await tap(page, '.rk-coach:not([hidden]) .rk-primary', row); await wait(200); }
    const look = () => page.evaluate(() => { const v = document.querySelector('.rk-vp').getBoundingClientRect(), i = document.querySelector('.rk-prpage img').getBoundingClientRect(), t = document.querySelector('.rk-prl.rk-prc').getBoundingClientRect(); return { in: i.left >= v.left - 1 && i.right <= v.right + 1 && i.bottom <= v.bottom + 1, shape: i.width / i.height, h: Math.round(i.height), trim: ((t.left - i.left) / i.width) * 216 }; });
    const a = await look();
    want(a.in && Math.abs(a.shape - 216 / 303) < 0.01 && a.h > 150 && Math.abs(a.trim - 3) < 0.8, `the flyer is cut or out of shape: ${JSON.stringify(a)}`);
    want(await page.evaluate(() => /[a-z]+\.png: 1080 × 1515 px is 127 dpi/.test(document.querySelector('.rk-prsec').textContent)), 'its resolution is not said');
    await shot(page, `print-flyer-${size.name}`);
    row.auditAfterTips.push(...((await audit(page)) || []));
    if (!size.mobile) { await page.keyboard.press('s'); await wait(300); await shot(page, `print-flyer-${size.name}-side`); }
  } catch (e) { row.errors.push('print-flyer stopped: ' + String(e?.message || e).split('\n')[0]); }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}

async function gallery(size) {
  const row = { page: 'gallery', size: size.name, errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await open(pathToFileURL(join(site, 'index.html')).href, size);
  await wait(500);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (over > 1) row.errors.push(`gallery is ${over} px wider than the window`);
  await shot(page, `gallery-${size.name}`, true);
  row.errors.push(...errors);
  await ctx.close();
  return row;
}

for (const size of SIZES) report.pages.push(await gallery(size));
for (const d of pages) for (const size of SIZES) {
  const row = await checkPage(d, size);
  report.pages.push(row);
  const a = row.audit.length, b = row.auditAfterTips.length;
  console.log(`${row.errors.length ? 'FAIL' : 'ok  '} ${d} ${size.name}: ${row.errors.length} errors, audit ${a} on open, ${b} after tips, ${row.covered.length} covered`);
  for (const e of [...row.errors, ...row.covered, ...row.audit.map((f) => `audit: ${f.kind}, ${f.where}: “${f.text}”${f.detail ? ' ' + f.detail : ''}`)]) console.log('     ' + e);
}
// The Content Security Policy in docs/TRUST.md, for studios that host pages themselves. It goes in as a <meta> tag,
// which ignores frame-ancestors (and says so), so that part is left out here. Served over http: 'self' means little on file://.
const csp = readFileSync(join(root, 'docs/TRUST.md'), 'utf8').match(/```\n(default-src[\s\S]*?)\n```/)[1]
  .replace(/\s+/g, ' ').split(';').map((x) => x.trim()).filter((x) => x && !x.startsWith('frame-ancestors')).join('; ');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.css': 'text/css' };
const server = createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  // not tools/serve.mjs: the kit asks for it on localhost and then saves in the browser; and no favicon
  if (u.pathname === '/__review/ping') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{}'); }
  if (u.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
  let file = resolve(join(site, decodeURIComponent(u.pathname)));
  if (!file.startsWith(site + sep) || !existsSync(file)) { res.writeHead(404); return res.end(); }
  if (statSync(file).isDirectory()) file = join(file, 'index.html');
  let body = readFileSync(file);
  if (u.searchParams.has('csp') && file.endsWith('.html')) body = String(body).replace(/<head[^>]*>/i, (h) => `${h}<meta http-equiv="Content-Security-Policy" content="${csp}">`);
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(body);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
async function withPolicy(d) {
  const row = { page: d, size: 'desktop, with the policy', errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await open(`http://127.0.0.1:${server.address().port}/examples/${d}/?csp`, SIZES[0]);
  try {
    await readyExample(page, d, row);
    await wait(1200);
    for (const k of ['2', '3', '1']) { await page.keyboard.press(k); await wait(120); }
    await wait(300);
  } catch (e) { row.errors.push('check stopped: ' + String(e?.message || e).split('\n')[0]); }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}
for (const d of pages) {
  const row = await withPolicy(d);
  report.pages.push(row);
  console.log(`${row.errors.length ? 'FAIL' : 'ok  '} ${d} with the policy: ${row.errors.length} errors`);
  for (const e of row.errors) console.log('     ' + e);
}
server.close();
const hand = await handReview();
if (hand) { report.pages.push(hand); console.log(`${hand.errors.length ? 'FAIL' : 'ok  '} unity-hud hand review`); for (const e of [...hand.errors, ...hand.covered]) console.log('     ' + e); }
const keys = await keyReview();
if (keys) { report.pages.push(keys); console.log(`${keys.errors.length ? 'FAIL' : 'ok  '} unity-hud review by keyboard`); for (const e of keys.errors) console.log('     ' + e); }
const thumb = await phoneReview();
if (thumb) { report.pages.push(thumb); console.log(`${thumb.errors.length ? 'FAIL' : 'ok  '} unity-hud hand review by touch`); for (const e of [...thumb.errors, ...thumb.covered]) console.log('     ' + e); }
const trail = await trailReview();
if (trail) { report.pages.push(trail); console.log(`${trail.errors.length ? 'FAIL' : 'ok  '} bullet-trail frames and views`); for (const e of [...trail.errors, ...trail.auditAfterTips, ...trail.covered].map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))) console.log('     ' + e); }
const timing = await timingReview();
if (timing) { report.pages.push(timing); console.log(`${timing.errors.length ? 'FAIL' : 'ok  '} dash-clips timing`); for (const e of [...timing.errors, ...timing.auditAfterTips, ...timing.covered, ...(timing.skipped ? ['not checked: ' + timing.skipped] : [])]) console.log('     ' + e); }
if (!only.length || only.some((x) => x.startsWith('set-'))) {
  const made = testPages(mkdtempSync(join(tmpdir(), 'ba-pages-')));
  for (const [kind, file] of Object.entries(made)) for (const size of SIZES) {
    if (only.length && !only.includes(`set-${kind}`)) continue;
    const row = await (kind === 'pages' ? pagesReview(pathToFileURL(file).href, size) : kind === 'outlines' ? outlinesReview(pathToFileURL(file).href, size) : setReview(kind, pathToFileURL(file).href, size));
    report.pages.push(row); console.log(`${row.errors.length ? 'FAIL' : 'ok  '} set-${kind} ${size.name}`);
    for (const e of [...row.errors, ...row.covered, ...row.audit, ...row.auditAfterTips].map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))) console.log('     ' + e);
  }
}
for (const [name, make, go] of [['checklist', checklistPage, checklistReview], ['print', printPage, printReview], ['print-flyer', flyerPage, flyerReview]]) if (!only.length || only.includes(name)) {
  const url = pathToFileURL(make(mkdtempSync(join(tmpdir(), 'ba-pages-')))).href;
  for (const size of SIZES) {
    const row = await go(url, size);
    report.pages.push(row); console.log(`${row.errors.length ? 'FAIL' : 'ok  '} ${name} ${size.name}`);
    for (const e of [...row.errors, ...row.covered, ...row.auditAfterTips].map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))) console.log('     ' + e);
  }
}
for (const [group, build, review] of [['measure', measurePages, measureReview], ['widths', widthPages, widthReview]]) {
  if (only.length && !only.some((x) => x.startsWith(group + '-'))) continue;
  const made = build(mkdtempSync(join(tmpdir(), `ba-${group}-`))), tools = { open, ready, wait, tap, shot, audit, browserName, isWebkit };
  for (const [kind, url] of Object.entries(made)) for (const size of SIZES) {
    if (only.length && !only.includes(`${group}-${kind}`)) continue;
    const row = await review(tools, kind, url, size);
    report.pages.push(row); console.log(`${row.errors.length ? 'FAIL' : 'ok  '} ${group}-${kind} ${size.name}${row.closed ? ' (pixels closed)' : ''}`);
    for (const e of [...row.errors, ...row.covered, ...row.auditAfterTips].map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))) console.log('     ' + e);
  }
}
for (const [name, make, go] of [['words', wordsPage, wordsReview], ['text', textPage, textReview]]) if (!only.length || only.includes(name)) {
  const file = make(mkdtempSync(join(tmpdir(), `ba-${name}-`)));
  for (const size of SIZES) {
    const row = await go(file, size, { open, ready, tap, shot, audit, wait, isWebkit, firefox: browserName === 'firefox' });
    report.pages.push(row); console.log(`${row.errors.length ? 'FAIL' : 'ok  '} ${name} ${size.name}`);
    for (const e of [...row.errors, ...row.covered, ...row.auditAfterTips].map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))) console.log('     ' + e);
  }
}
const drawn = await notePictures();
report.pages.push(drawn); console.log(`${drawn.errors.length ? 'FAIL' : 'ok  '} pictures with notes`); for (const e of drawn.errors) console.log('     ' + e);
await browser.close();

const bad = report.pages.filter((r) => r.errors.length);
const audited = report.pages.filter((r) => r.auditAfterTips.length);
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
const md = [`### ${browserName} ${version}`, '',
  `${report.pages.length} checks, ${bad.length} with errors, ${audited.length} with layout audit findings after the tips card.`, '',
  ...(bad.length ? ['**Errors**', '', ...bad.flatMap((r) => r.errors.map((e) => `- ${r.page} (${r.size}): ${e}`)), ''] : []),
  ...(report.pages.some((r) => r.covered?.length) ? ['**Covered controls** (something else sits on the middle of the control)', '', ...report.pages.flatMap((r) => (r.covered || []).map((c) => `- ${r.page} (${r.size}): ${c}`)), ''] : []),
  ...report.pages.filter((r) => r.skipped).map((r) => `Not checked, ${r.page}: ${r.skipped}.\n`),
  ...(audited.length ? ['**Layout audit** (after the tips card closes)', '', ...audited.flatMap((r) => r.auditAfterTips.map((f) => `- ${r.page} (${r.size}): ${f.kind}, ${f.where}: “${f.text}”${f.detail ? ' ' + f.detail : ''}`)), ''] : []),
].join('\n');
writeFileSync(join(out, 'report.md'), md + '\n');
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n', { flag: 'a' });
console.log(`\npictures and report in ${out}`);
process.exit(bad.length || (strict && audited.length) ? 1 : 0);

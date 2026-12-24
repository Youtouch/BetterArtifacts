#!/usr/bin/env node
// The page maker (maker/) in a real browser, the way a newcomer uses it: drop files, get a page, open it, send feedback,
// drop both back, make round 2. Opened from disk, like someone who downloaded it. Also a picture of each view at desktop,
// tablet and phone size, light and dark, with a check for text that runs out of its box.
//   node test/browser/maker.mjs --browser chrome --exe /usr/bin/google-chrome --out shots/maker-chrome
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { bundle, makerHtml } from '../../tools/maker.mjs';
import { deskHtml, vaultHtml } from '../../tools/audio.mjs';
import { readPage } from '../../maker/page.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : dflt; };
const name = arg('browser', 'chrome'), exe = arg('exe', process.env.BROWSER_EXE), out = arg('out', join(root, 'shots', `maker-${name}`)), webkit = name === 'webkit';
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'ba-maker-')), maker = join(dir, 'review-maker.html');
writeFileSync(maker, await makerHtml());
const browser = webkit
  ? await (await import('playwright-core')).webkit.launch({ headless: true })
  : await (await import('puppeteer-core')).default.launch({ browser: name === 'firefox' ? 'firefox' : 'chrome', executablePath: exe, headless: true, args: name === 'firefox' ? [] : ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader'] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const report = [];
const SIZES = { desktop: { width: 1366, height: 820 }, wide: { width: 1720, height: 1000 }, tablet: { width: 820, height: 1100, touch: true }, phone: { width: 390, height: 844, touch: true } };

async function open(file, size = 'desktop', dark = false) {
  const s = SIZES[size], errors = [];
  const ctx = webkit ? await browser.newContext({ viewport: { width: s.width, height: s.height }, colorScheme: dark ? 'dark' : 'light', hasTouch: !!s.touch }) : await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('script error: ' + (e?.message || e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|AudioContext/i.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', (d) => d.accept().catch(() => {}));
  if (!webkit) {
    try { await page.setViewport({ ...s, deviceScaleFactor: 1, hasTouch: !!s.touch }); } catch { await page.setViewport({ width: s.width, height: s.height }); }
    try { await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }]); } catch {}
  }
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 30000 });
  // what the page saves, kept here instead of the browser's downloads folder
  await page.evaluate(() => { window.__saved = []; const blobs = new Map(), make = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { const u = make(b); blobs.set(u, b); return u; }; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download && /^(blob|data):/.test(this.href)) { const n = this.download; (blobs.has(this.href) ? blobs.get(this.href).text() : fetch(this.href).then((r) => r.text())).then((t) => window.__saved.push([n, t])); } else click.call(this); }; });
  return { page, errors, close: () => ctx.close() };
}
const shot = (page, n) => page.screenshot({ path: join(out, n + '.jpg'), type: 'jpeg', quality: 82 });
// Files dropped on an element, as real File objects.
const MIME = { png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', mkv: '', wav: 'audio/wav', obj: '', glb: '', json: 'application/json', html: 'text/html', psd: '' };
const drop = (page, sel, list) => page.evaluate(([s, fs]) => {
  const dt = new DataTransfer();
  for (const [n, type, b64] of fs) dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], n, { type }));
  const el = s === 'window' ? document.body : document.querySelector(s);
  el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
}, [sel, list.map((f) => (Array.isArray(f) ? [f[0], MIME[f[0].split('.').pop()] || '', Buffer.from(f[1]).toString('base64')] : [basename(f), MIME[f.split('.').pop()] || '', readFileSync(join(root, f)).toString('base64')]))]);
const until = (page, fn, a, ms = 15000) => (webkit ? page.waitForFunction(fn, a, { timeout: ms }) : page.waitForFunction(fn, { timeout: ms }, a));
const quiet = (page) => until(page, () => !document.querySelector('.busy.on'));
const click = (page, sel, words) => page.evaluate(([s, w]) => { const el = [...document.querySelectorAll(s)].find((e) => !w || e.textContent.includes(w)); if (!el) throw new Error(`no ${s} ${w || ''}`); el.scrollIntoView({ block: 'center' }); el.click(); }, [sel, words || '']);
const type = async (page, sel, t) => { await page.focus(sel); await page.keyboard.type(t); };
const saved = async (page, n = 1) => { await until(page, (k) => window.__saved.length >= k, n, 20000).catch(async () => { throw new Error(`nothing was saved; the page says: ${await page.evaluate(() => (document.querySelector('.toast.on, .rk-toast')?.textContent || 'nothing'))}`); }); return page.evaluate(() => window.__saved[window.__saved.length - 1]); };
// Text cut off or running out of its box, and things wider than the window.
const cut = (page) => page.evaluate(() => {
  const bad = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push(`the page is ${document.documentElement.scrollWidth} px wide in a ${innerWidth} px window`);
  for (const el of document.querySelectorAll('button,h1,h2,b,span,p,summary,label,li,.chip')) {
    if (el.closest('.th,.toast,.busy,.veil,dialog:not([open])') || !el.getClientRects().length || el.closest('details:not([open])') && !el.closest('summary')) continue;
    const r = el.getBoundingClientRect();
    if (r.width && el.scrollWidth > el.clientWidth + 2 && el.clientWidth && getComputedStyle(el).display !== 'inline' && getComputedStyle(el).overflow !== 'visible') bad.push(`cut: "${el.textContent.trim().slice(0, 50)}"`);
    if (r.right > innerWidth + 1 && r.width && !el.closest('.pv')) bad.push(`off the side: "${el.textContent.trim().slice(0, 50)}"`);
  }
  return [...new Set(bad)];
});
async function step(title, fn) {
  const row = { title, errors: [] };
  try { await fn(row); } catch (e) { row.errors.push('stopped: ' + String(e?.message || e).split('\n')[0]); }
  report.push(row);
  console.log(`${row.errors.length ? 'FAIL' : 'ok'}  ${title}${row.errors.map((e) => `\n      ${e}`).join('')}`);
}

// Exercise the shipped offline bundle, including its module exports and decoded waveforms.
for (const vault of [true, false]) await step(vault ? 'Vault 09' : 'Audio Desk with two tracks', async (row) => {
  const file = join(dir, vault ? 'vault.html' : 'desk.html');
  writeFileSync(file, vault ? vaultHtml() : deskHtml());
  const {page, errors, close} = await open(file);
  try {
    if (webkit && await page.evaluate(() => !window.AudioContext || !window.OfflineAudioContext)) {
      const supported = await page.evaluate((demo) => demo
        ? document.querySelectorAll('#source-tracks audio[controls]').length === 5 && !!document.querySelector('#source-tracks a[download]')
        : document.querySelector('#mix:disabled') && document.querySelector('#mix-status').textContent.includes('Web Audio') && !document.querySelector('#build').disabled, vault);
      if (!supported) row.errors.push('missing Web Audio guidance or fallback');
      row.errors.push(...errors);
      return;
    }
    if (!vault) {
      await drop(page, '#drop', ['examples/pickup-sound/sounds/bright.wav', 'examples/pickup-sound/sounds/soft.wav']);
      await click(page, '#mix-tools summary');
      await click(page, '#mix');
    }
    await until(page, (demo) => {
      const d = demo ? document : document.querySelector('#studio iframe')?.contentDocument;
      return d?.querySelector('#play:enabled') && d.querySelector('#wave0')?.width > 300;
    }, vault);
    const result = await page.evaluate((demo) => {
      const d = demo ? document : document.querySelector('#studio iframe').contentDocument;
      d.querySelector('#presets button:last-child').click();
      d.querySelector('#solo0').click();
      d.querySelector('#flip').click();
      return [d.querySelectorAll('.track').length, d.querySelector('#solo0').getAttribute('aria-pressed'),
        d.querySelector('#flip').getAttribute('aria-pressed'), +d.querySelector('#offset').value];
    }, vault);
    if (result[0] !== (vault ? 5 : 2) || result[1] !== 'true' || result[2] !== 'true' || result[3] < 0)
      row.errors.push('mixer controls did not respond');
    await shot(page, vault ? 'vault-09' : 'audio-desk');
    row.errors.push(...errors);
  } finally { await close(); }
});

// 1. every view, every size
for (const [size, dark] of [['desktop', false], ['desktop', true], ['tablet', false], ['phone', false], ['phone', true]]) await step(`looks: ${size}${dark ? ' dark' : ''}`, async (row) => {
  const { page, errors, close } = await open(maker, size, dark), tag = `${size}${dark ? '-dark' : ''}`;
  await wait(300);
  await shot(page, `1-start-${tag}`);
  row.errors.push(...(await cut(page)).map((x) => 'start: ' + x));
  await page.evaluate(() => scrollTo(0, 700)); await wait(150);
  await shot(page, `2-starts-${tag}`);
  await click(page, '.start .try');
  await until(page, () => document.querySelectorAll('.opt').length === 3); await quiet(page);
  if (size === 'desktop') await until(page, () => document.querySelector('.pv-frame iframe.on'));
  await wait(1200);
  const broken = () => page.evaluate(() => { const d = document.querySelector('.pv-frame iframe.on')?.contentDocument; return d ? [...d.querySelectorAll('.rk-screen img')].filter((x) => !x.naturalWidth).length : 0; });
  if (await broken()) row.errors.push('the preview does not show its pictures');
  await shot(page, `3-work-${tag}`);
  row.errors.push(...(await cut(page)).map((x) => 'work: ' + x));
  if (!(await page.evaluate(() => document.querySelector('.size').textContent))) row.errors.push('no size shown');
  if (size !== 'desktop') { await click(page, '.pv-btn'); await until(page, () => document.querySelector('.pv-frame iframe.on')); await wait(1200); await shot(page, `4-preview-${tag}`); await click(page, '.pv-close'); }
  await click(page, '.foot .main'); await until(page, () => document.querySelector('dialog[open]')); await wait(300);
  await shot(page, `5-done-${tag}`);
  row.errors.push(...(await cut(page)).map((x) => 'done: ' + x), ...errors);
  await close();
});

// 2. the samples: each makes a page that opens and says nothing went wrong
for (const id of ['screen', 'page', 'doc', 'change', 'clip', 'sound', 'model', 'words', 'one']) await step(`sample: ${id}`, async (row) => {
  const { page, errors, close } = await open(maker);
  const { STARTS } = await import('../../maker/starts.js'), i = STARTS.findIndex((x) => x.id === id);
  await page.evaluate((n) => document.querySelectorAll('.start .try')[n].click(), i);
  await until(page, () => document.querySelector('.opt, .doc, .bad')); await quiet(page); await wait(400);
  const bad = await page.evaluate(() => document.querySelector('.bad')?.textContent || '');
  if (bad && !(name === 'firefox' && id === 'clip')) row.errors.push(bad);
  if (bad) { row.skipped = bad; await close(); return; }
  await until(page, () => document.querySelector('.pv-frame iframe.on')); await wait(1200);
  await shot(page, `6-sample-${id}`);
  await click(page, '.foot .main');
  const [file, html] = await saved(page), f = join(dir, file);
  writeFileSync(f, html);
  const p = await open(f);
  await until(p.page, () => document.querySelector('.rk .rk-top')); await wait(1500);
  await shot(p.page, `7-page-${id}`);
  const seen = await p.page.evaluate(() => ({ opts: window.ReviewKit.state.opts.length, pics: [...document.querySelectorAll('.rk-screen img')].every((x) => x.naturalWidth > 0), clips: [...document.querySelectorAll('.rk-screen video')].map((v) => v.readyState), audit: window.ReviewKit.audit().map((x) => (typeof x === 'string' ? x : JSON.stringify(x))) }));
  if (!seen.pics) row.errors.push('a picture on the page did not load');
  if (seen.clips.some((x) => x < 2)) row.errors.push(`a clip on the page did not load (${seen.clips})`);
  row.audit = seen.audit;
  row.errors.push(...errors, ...p.errors);
  await p.close(); await close();
});

// PDF files, made here: every page a big number on a colour of its own
const pdf = (word, n) => {
  const obj = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Count ${n}/Kids[${Array.from({ length: n }, (_, i) => `${4 + i * 2} 0 R`).join(' ')}]>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold>>'];
  for (let i = 0; i < n; i++) { const c = `0.${i + 5} 0.8 0.9 rg 0 0 420 595 re f 0 g BT /F 60 Tf 40 400 Td (${word}) Tj 0 -90 Td (Page ${i + 1}) Tj ET`; obj.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 420 595]/Resources<</Font<</F 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`, `<</Length ${c.length}>>stream\n${c}\nendstream`); }
  let out = '%PDF-1.4\n'; const at = obj.map((o, i) => { const x = out.length; out += `${i + 1} 0 obj${o}endobj\n`; return x; }), x = out.length;
  return `${out}xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${obj.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
};
await step('a PDF, version against version', async (row) => {
  const { page, errors, close } = await open(maker);
  await drop(page, 'window', [['leaflet calm.pdf', pdf('Calm', 3)], ['leaflet loud.pdf', pdf('Loud', 2)]]);
  await until(page, () => document.querySelectorAll('.doc').length === 2 || document.querySelector('.bad')); await quiet(page);
  const bad = await page.evaluate(() => document.querySelector('.bad')?.textContent || ''); if (bad) { row.errors.push(bad); return close(); }
  const got = await page.evaluate(() => [...document.querySelectorAll('.doc')].map((d) => `${d.querySelector('.name').value} ${d.querySelectorAll('.sheet li').length}`).join());
  if (got !== 'Calm 3,Loud 2') row.errors.push(`it reads: ${got}`);
  await until(page, () => document.querySelector('.pv-frame iframe.on')); await wait(1200); await shot(page, '25-pdf'); row.errors.push(...(await cut(page)).map((x) => 'pdf: ' + x));
  await type(page, '.two .field:nth-child(1) input', 'Leaflet');
  await click(page, '.foot .main'); const [file, html] = await saved(page), at = join(dir, file); writeFileSync(at, html);
  const p = await open(at); await until(p.page, () => document.querySelector('.rk .rk-top')); await wait(1000); await shot(p.page, '25-pdf-page');
  for (let n = 0; n < 3; n++) { await p.page.evaluate(() => document.querySelector('.rk-coach:not([hidden]) :is([data-act="coach-ok"],[data-act="news-ok"])')?.click()); await wait(120); }
  await p.page.evaluate(() => { document.querySelector('[data-panel="feedback"]')?.click(); const el = document.querySelector('[data-reviewer]'); if (el) { el.value = 'Sam'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } document.activeElement?.blur(); });
  await p.page.evaluate(() => [...document.querySelectorAll('[data-item]')][1]?.click()); await wait(900);
  await p.page.keyboard.press('p'); await wait(200);
  const b = await p.page.evaluate(() => { const r = [...document.querySelectorAll('.rk-screen img')].map((x) => x.getBoundingClientRect()).find((x) => x.width > 80); return r && { x: r.x + r.width * 0.4, y: r.y + r.height * 0.4 }; });
  if (!b) row.errors.push('page 2 is not on the stage'); else { await p.page.mouse.click(b.x, b.y); await wait(400); await p.page.keyboard.type('Smaller words'); await p.page.keyboard.press('Enter'); await wait(700); await p.page.keyboard.press('Escape'); }
  await wait(300); await shot(p.page, '25-pdf-note');
  await p.page.evaluate(() => document.querySelector('[data-act="send"]').click());
  const said = await saved(p.page); row.errors.push(...p.errors); await p.close();
  await page.evaluate(() => document.querySelector('dialog')?.close()); await click(page, '.top .again'); await wait(200);
  await drop(page, 'window', [[file, html], said]);
  await until(page, () => document.querySelector('.said h1')); await quiet(page); await wait(500); await shot(page, '25-pdf-answers');
  const text = await page.evaluate(() => document.querySelector('.said').textContent);
  if (!/Smaller words/.test(text)) row.errors.push(`the note is not in the answers: ${text.slice(0, 200)}`);
  await drop(page, 'window', [['leaflet calm.pdf', pdf('Calmer', 3)]]); await quiet(page); await wait(400);
  if ((await page.evaluate(() => document.querySelectorAll('.doc').length)) !== 2) row.errors.push('a corrected file came in as one more version');
  row.errors.push(...errors); await close();
});

// web pages: dropped with the styles beside them, live on the page, scrolled together, and a note knows what it points at
await step('web pages', async (row) => {
  const { page, errors, close } = await open(maker), one = (h1, more) => `<!doctype html><link rel="stylesheet" href="look.css"><h1>${h1}</h1><button id="buy" onclick="this.textContent='Bought'">${more}</button><p style="height:2400px">Long</p><a href="https://example.com">out</a>`;
  await drop(page, 'window', [['shop-calm.html', one('Calm', 'Buy now')], ['shop-loud.html', one('Loud', 'BUY!')], ['look.css', 'body{margin:0;background:rgb(1,2,3);color:#fff}button{display:block;width:600px;height:200px;font-size:60px}']]);
  await until(page, () => document.querySelectorAll('.opt').length === 2); await quiet(page);
  const bad = await page.evaluate(() => document.querySelector('.bad')?.textContent || ''); if (bad) row.errors.push(bad);
  await until(page, () => document.querySelector('.pv-frame iframe.on')); await wait(1200); await shot(page, '18-web'); row.errors.push(...(await cut(page)).map((x) => 'web: ' + x));
  await click(page, '.foot .main'); const [file, html] = await saved(page), at = join(dir, file); writeFileSync(at, html);
  const p = await open(at); await until(p.page, () => { const w = [...document.querySelectorAll('.rk-screen [data-block="page"]')].map((e) => e._w); return w.length === 2 && w.every((x) => x.ready); }); await wait(700);
  for (let n = 0; n < 3; n++) { await p.page.evaluate(() => document.querySelector('.rk-coach:not([hidden]) :is([data-act="coach-ok"],[data-act="news-ok"])')?.click()); await wait(150); }
  await shot(p.page, '18-web-page');
  const spot = (n, y) => p.page.evaluate(([i, d]) => { const e = document.querySelectorAll('.rk-screen [data-block="page"]')[i], r = e.getBoundingClientRect(), f = e._w.f * r.width / e.offsetWidth; return { x: r.x + 100 * f, y: r.y + d * f }; }, [n, y]);
  let b = await spot(0, 150); await p.page.mouse.click(b.x, b.y); // the page itself answers
  await p.page.evaluate(() => { document.querySelectorAll('.rk-screen [data-block="page"]')[0]._w.by(120); }); await wait(700);
  const ys = await p.page.evaluate(() => [...document.querySelectorAll('.rk-screen [data-block="page"]')].map((e) => Math.round(e._w.y)));
  if (ys.join() !== '120,120') row.errors.push(`the two do not scroll together: ${ys}`);
  await p.page.evaluate(() => { window.focus(); document.activeElement?.blur(); }); await p.page.keyboard.press('p'); await wait(200);
  b = await spot(0, 60); await p.page.mouse.click(b.x, b.y); await wait(400); await p.page.keyboard.type('Say what it costs'); await p.page.keyboard.press('Enter'); await wait(900);
  await p.page.keyboard.press('Escape'); await shot(p.page, '18-web-note');
  const web = await p.page.evaluate(() => Object.values(window.ReviewKit.feedback().options).flatMap((o) => o.marks || []).map((m) => m.web)[0]);
  if (web?.selector !== '#buy' || web.text !== 'Bought' || web.y !== 120) row.errors.push(`the note points at ${JSON.stringify(web)}`);
  row.errors.push(...p.errors.filter((x) => !/example\.com/.test(x)), ...errors);
  await p.close(); await close();
});

// a small game in a folder: modules, and a level, a picture and a worker its scripts load by themselves
await step('a web game folder', async (row) => {
  const { page, errors, close } = await open(maker), svg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/>';
  const main = `import { size } from './lib/size.js'; const out = document.querySelector('#out'), say = (t) => { out.textContent += t + ' '; };
    say(size); const l = await (await fetch('levels/one.json')).json(); say(l.name); const x = new XMLHttpRequest(); x.open('GET', './levels/one.json'); x.onload = () => { say('xhr' + JSON.parse(x.responseText).name); };  x.send();
    const im = new Image(); im.onload = () => say('pic' + im.width); im.src = new URL('./art/a.svg', import.meta.url); const w = new Worker('work.js'); w.onmessage = (e) => say('work' + e.data);`;
  const game = (n) => [[`g${n}/index.html`, `<!doctype html><title>g</title><h1 id="out"></h1><script type="module" src="main.js"></script>`], [`g${n}/main.js`, main], [`g${n}/lib/size.js`, `import { unit } from './unit.js'; export const size = 'size' + unit * ${n};`], [`g${n}/lib/unit.js`, 'export const unit = 2;'], [`g${n}/levels/one.json`, `{"name":"cave${n}"}`], [`g${n}/art/a.svg`, svg], [`g${n}/work.js`, 'postMessage(7)']];
  await page.evaluate((list) => { // a folder chosen in the file window: each file knows its path
    document.querySelectorAll('.start .go')[2].click(); const files = list.map(([p, t]) => { const f = new File([t], p.split('/').pop()); Object.defineProperty(f, 'webkitRelativePath', { value: p }); return f; }), input = document.querySelector('.add input[webkitdirectory]');
    Object.defineProperty(input, 'files', { value: files, configurable: true }); input.dispatchEvent(new Event('change'));
  }, [...game(1), ...game(2)].map(([p, t]) => [`builds/${p}`, t]));
  await until(page, () => document.querySelectorAll('.opt').length === 2); await quiet(page);
  const names = await page.evaluate(() => [[...document.querySelectorAll('.opt .name')].map((x) => x.value).join(), document.querySelector('.bad, .opt .note')?.textContent || '']); if (names[0] !== 'G1,G2' || names[1]) row.errors.push(`names and notes: ${names}`);
  await click(page, '.foot .main'); const [file, html] = await saved(page), at = join(dir, `game-${file}`); writeFileSync(at, html);
  const p = await open(at); await until(p.page, () => { const w = [...document.querySelectorAll('.rk-screen [data-block="page"]')].map((e) => e._w); return w.length === 2 && w.every((x) => x.ready); }); await wait(1500); await shot(p.page, '22-game');
  const says = []; for (const f of p.page.frames()) { const t = await f.evaluate(() => document.querySelector('#out')?.textContent).catch(() => null); if (t != null) says.push(t); }
  for (const n of [1, 2]) { const t = says.find((x) => x.includes(`size${n * 2} `)) || ''; for (const want of [`cave${n}`, `xhrcave${n}`, 'pic40', 'work7']) if (!t.includes(want)) row.errors.push(`game ${n} lacks ${want}: ${says.join(' | ')}`); }
  row.errors.push(...p.errors, ...errors); await p.close(); await close();
});

// a big clip: cut to a part, at a smaller size, in the browser
await step('a clip made smaller', async (row) => {
  const { page, errors, close } = await open(maker), kit = bundle('maker/video.js').replace(/\}\)\(\);\s*$/, 'return m0;\n})()');
  // Use the same seekable H.264 input on every browser. The cutter still decodes, trims,
  // resizes and encodes it, without holding a second encoder open during import.
  const supported = await page.evaluate(async (js) => {
    if (!(0, eval)(js).canShrink()) return false;
    const how = { codec: 'avc1.42002a', width: 854, height: 446, bitrate: 1200000, framerate: 24, avc: { format: 'avc' } };
    return (await VideoEncoder.isConfigSupported(how).catch(() => ({}))).supported;
  }, kit);
  if (!supported) { row.skipped = 'this browser cannot write H.264'; console.log(`      skipped: ${row.skipped}`); await close(); return; }
  await drop(page, 'window', ['examples/lowlight/show.mp4']);
  await until(page, () => document.querySelector('.opt, .bad'), undefined, 40000);
  await quiet(page);
  if (!await page.$('.opt')) throw new Error('clip import: ' + await page.evaluate(() => document.querySelector('.bad')?.textContent));
  await click(page, '.opt .menu .btn', 'Shorten or shrink');
  await until(page, () => {
    const v = document.querySelector('.cutter video');
    if (v?.error) throw new Error('clip preview: ' + v.error.message);
    return v?.readyState >= 2;
  }, undefined, 40000);
  await wait(300);
  await page.evaluate(() => { const [a, b] = document.querySelectorAll('.cutbar input'); for (const [el, v] of [[a, 0.5], [b, 1.5]]) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } document.querySelectorAll('.cutter .seg button')[1].click(); });
  await wait(300); await shot(page, '20-cut'); await click(page, '.cutter .main');
  await until(page, () => !document.querySelector('.cutter') || document.querySelector('.toast.on'), undefined, 60000); await wait(300);
  const now = await page.evaluate(() => ({ tag: document.querySelector('.opt .tag')?.textContent, note: document.querySelector('.opt .note')?.textContent, toast: document.querySelector('.toast.on')?.textContent }));
  if (now.toast || !/^(1\.0|0\.9|1\.1) s$/.test(now.tag) || !/is now/.test(now.note)) row.errors.push(JSON.stringify(now));
  await until(page, () => document.querySelector('.pv-frame iframe.on')); await wait(1500); await shot(page, '20-cut-done');
  row.errors.push(...errors); await close();
});

await step('iPhone photos', async (row) => { // the reader comes from the internet, as for a PDF
  const { page, errors, close } = await open(maker);
  await drop(page, 'window', ['test/files/raster/phone.heic', 'test/files/raster/phone-turned.heic']);
  await until(page, () => document.querySelectorAll('.opt').length === 2 || document.querySelector('.bad'), null, 40000); await quiet(page);
  const bad = await page.evaluate(() => document.querySelector('.bad')?.textContent || ''); if (bad) row.errors.push(bad);
  const wide = await page.evaluate(() => [...document.querySelectorAll('.opt .th img')].map((x) => `${x.naturalWidth}x${x.naturalHeight}`).sort().join()); if (wide !== '600x900,900x600') row.errors.push(`they read as ${wide}`);
  await shot(page, '30-heic'); row.errors.push(...errors); await close();
});
await step('Word and Markdown', async (row) => {
  const { page, errors, close } = await open(maker);
  await drop(page, 'window', ['test/files/text/scene.docx', ['draft two.md', '# The Lighthouse Keeper\n\nThe door **bursts** open.\n\n- A lamp\n- A key\n']]);
  await until(page, () => document.querySelectorAll('.opt').length === 2 || document.querySelector('.bad')); await quiet(page);
  const bad = await page.evaluate(() => document.querySelector('.bad')?.textContent || ''); if (bad) row.errors.push(bad);
  await until(page, () => document.querySelector('.pv-frame iframe.on')); await wait(1500); await shot(page, '29-texts');
  row.errors.push(...errors); await close();
});
await step('FBX models', async (row) => {
  const { page, errors, close } = await open(maker);
  await drop(page, 'window', ['test/files/models/parts.fbx', 'test/files/models/arm.fbx']);
  await until(page, () => document.querySelectorAll('.opt').length === 2 || document.querySelector('.bad')); await quiet(page);
  const bad = await page.evaluate(() => document.querySelector('.bad')?.textContent || ''); if (bad) row.errors.push(bad);
  await until(page, () => document.querySelector('.pv-frame iframe.on')); await wait(1500); await shot(page, '28-fbx');
  row.errors.push(...errors); await close();
});
// OBS's own files
await step('TIFF, EXR and a zip', async (row) => {
  const { page, errors, close } = await open(maker);
  await drop(page, 'window', ['test/files/raster/deep.tif', 'test/files/raster/render.exr', 'test/files/raster/print.tif']);
  await until(page, () => document.querySelectorAll('.opt').length === 3 || document.querySelector('.bad')); await quiet(page);
  const bad = await page.evaluate(() => document.querySelector('.bad')?.textContent || ''); if (bad) row.errors.push(bad);
  const wide = await page.evaluate(() => [...document.querySelectorAll('.opt .th img')].map((x) => x.naturalWidth).join()); if (wide !== '48,48,48') row.errors.push(`they read as ${wide}`);
  if (!/CMYK/.test(await page.evaluate(() => document.querySelector('.form').textContent))) row.errors.push('nothing says print colors are only close');
  await shot(page, '26-raster'); await click(page, '.top .again'); await wait(200); await page.evaluate(() => document.querySelector('dialog')?.close());
  await drop(page, 'window', ['test/files/web-build.zip']); await until(page, () => document.querySelector('.opt, .bad')); await quiet(page);
  if ((await page.evaluate(() => document.querySelector('.opt .tag')?.textContent)) !== 'Live') row.errors.push('the page in the zip did not open');
  row.errors.push(...errors); await close();
});
await step('nothing usable was dropped', async (row) => {
  const { page, errors, close } = await open(maker);
  await drop(page, 'window', [['menu.sketch', 'x']]); await until(page, () => document.querySelector('.bad')); await shot(page, '23-nothing');
  if (!/Export the artboards/.test(await page.evaluate(() => document.querySelector('.bad').textContent))) row.errors.push('no advice');
  row.errors.push(...errors); await close();
});
await step('an .mkv clip', async (row) => {
  const { page, errors, close } = await open(maker);
  await drop(page, 'window', ['test/files/video/obs.mkv', 'test/files/video/obs.mkv']);
  await until(page, () => document.querySelectorAll('.opt').length === 2 || document.querySelector('.bad')); await quiet(page);
  const bad = await page.evaluate(() => document.querySelector('.bad')?.textContent || '');
  if (bad && name === 'chrome') row.errors.push(bad); else if (bad) { row.skipped = bad; console.log(`      skipped: ${bad}`); }
  else if ((await page.evaluate(() => document.querySelector('.opt .tag').textContent)) !== '1.0 s') row.errors.push('its length is wrong');
  row.errors.push(...errors); await close();
});

// a take from the screen: the screen is a drawing here, the rest is real
await step('record the screen', async (row) => {
  const { page, errors, close } = await open(maker), { STARTS } = await import('../../maker/starts.js');
  const can = await page.evaluate(() => {
    if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder !== 'function') return false;
    navigator.mediaDevices.getDisplayMedia = async () => { const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d'); let i = 0; setInterval(() => { g.fillStyle = `hsl(${i * 7} 70% 50%)`; g.fillRect(0, 0, 640, 360); g.fillStyle = '#fff'; g.fillRect((i++ * 9) % 600, 150, 40, 40); }, 33); return c.captureStream(30); };
    return true;
  });
  if (!can) { row.skipped = 'this browser cannot record'; console.log(`      skipped: ${row.skipped}`); await close(); return; }
  await page.evaluate((n) => document.querySelectorAll('.start .go')[n].click(), STARTS.findIndex((x) => x.id === 'clip')); await wait(200);
  await click(page, '.add .btn', 'Record the screen'); await until(page, () => document.querySelector('.recbar')); await wait(2300); await shot(page, '21-recording');
  await click(page, '.recbar .btn'); await until(page, () => document.querySelector('.opt')); await quiet(page); await wait(800);
  const now = await page.evaluate(() => ({ name: document.querySelector('.opt .name').value, tag: document.querySelector('.opt .tag')?.textContent, cutter: !!document.querySelector('.cutter'), type: MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.42E02A,mp4a.40.2') && typeof VideoEncoder === 'function' }));
  await shot(page, '21-recorded');
  if (now.name !== 'Take 1' || !(parseFloat(now.tag) > 1) || now.cutter !== now.type) row.errors.push(JSON.stringify(now));
  if (now.cutter) { // and cut: a recording is written in pieces
    await page.evaluate(() => { const b = document.querySelectorAll('.cutbar input')[1]; b.value = 1; b.dispatchEvent(new Event('input', { bubbles: true })); }); await click(page, '.cutter .main');
    await until(page, () => !document.querySelector('.cutter') || document.querySelector('.toast.on'), undefined, 40000);
    const t = await page.evaluate(() => [document.querySelector('.opt .tag')?.textContent, document.querySelector('.toast.on')?.textContent || '']);
    if (t[1] ? !/would not be any smaller/.test(t[1]) : !/^(0\.9|1\.0|1\.1) s$/.test(t[0])) row.errors.push(`cut: ${t}`);
  }
  row.errors.push(...errors); await close();
});

// drawing apps' own files, dropped as they are
await step('Photoshop and Aseprite files', async (row) => {
  const { page, errors, close } = await open(maker), art = 'test/files/art';
  await drop(page, 'window', [`${art}/hidden-groups.psd`, `${art}/masks3.psd`, `${art}/linked_cels.aseprite`]);
  await until(page, () => document.querySelectorAll('.opt').length === 3); await quiet(page);
  await until(page, () => document.querySelector('.pv-frame iframe.on')); await wait(1200); await shot(page, '19-art');
  const bad = await page.evaluate(() => document.querySelector('.bad')?.textContent || ''); if (bad) row.errors.push(bad);
  if (!(await page.evaluate(() => [...document.querySelectorAll('.opt .th img')].length === 3 && [...document.querySelectorAll('.opt .th img')].every((x) => x.naturalWidth)))) row.errors.push('a card has no picture');
  row.errors.push(...errors); await close();
});

// 3. the whole way round: my own files, the page, two people's feedback, round 2 and its page
await step('there and back', async (row) => {
  const { page, errors, close } = await open(maker), icons = ['today', 'bold', 'big'].map((n) => `examples/item-icons/icons/${n}.png`);
  await drop(page, 'window', [...icons, ['sketch.psb', '8BPS']]);
  await until(page, () => document.querySelectorAll('.opt').length === 3); await quiet(page);
  const names = await page.evaluate(() => [...document.querySelectorAll('.opt .name')].map((x) => x.value));
  if (names.join() !== 'Big,Bold,Today') row.errors.push(`names: ${names}`);
  if (!/Save it from Photoshop/.test(await page.evaluate(() => document.querySelector('.bad')?.textContent || ''))) row.errors.push('a .psb gets no advice');
  const labeled = await page.evaluate(() => ['textarea[rows="3"]', 'select#paper'].every((sel) => {
    const control = document.querySelector('details ' + sel);
    return control?.labels?.[0]?.textContent.trim();
  }));
  if (!labeled) row.errors.push('Checklist and paper size need labels');
  await type(page, '.q', 'Which potion reads best when it is small?');
  await type(page, '.two .field:nth-child(1) input', 'Potion icon');
  await type(page, '.two .field:nth-child(2) input', 'Mia');
  await click(page, '.opt:nth-child(3) .menu .btn', 'This is what we have now');
  if ((await page.evaluate(() => document.querySelector('.opt .name').value)) !== 'Today') row.errors.push('what we have now does not come first');
  await click(page, '.foot .main');
  let [file, html] = await saved(page);
  if (file !== 'potion-icon.html') row.errors.push(`file name ${file}`);
  const first = join(dir, file); writeFileSync(first, html);
  if (name !== 'firefox') { // where nothing runs, like an iPhone's file preview (Firefox's driver can't switch scripts off): the question and the options as plain pictures
    const ctx = webkit ? await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false }) : await browser.createBrowserContext(), p = await ctx.newPage();
    if (!webkit) { await p.setViewport({ width: 390, height: 844 }); await p.setJavaScriptEnabled(false); }
    await p.goto(pathToFileURL(first).href, { waitUntil: 'load' }); await wait(300); await shot(p, '8-asleep');
    const seen = (webkit ? await p.content() : await (await p.$('#rk-asleep')).evaluate((e) => e.outerHTML)).split('<img src="data:image/jpeg').length - 1;
    if (seen !== 3) row.errors.push(`a preview that can't run the page shows ${seen} of 3 options`);
    await ctx.close();
  }
  const said = [];
  for (const [who, pick, note] of [['Sam', '3', 'Reads well, but the cork gets lost'], ['Lee', '3', 'This one']]) {
    const p = await open(first);
    await until(p.page, () => document.querySelector('.rk .rk-top')); await wait(700);
    for (let n = 0; n < 3; n++) { await p.page.evaluate(() => document.querySelector('.rk-coach:not([hidden]) :is([data-act="coach-ok"],[data-act="news-ok"])')?.click()); await wait(150); }
    if (who === 'Sam') await shot(p.page, '8-page');
    await p.page.keyboard.press(pick); await wait(200);
    await p.page.evaluate(([w, t]) => {
      const S = window.ReviewKit.state, id = S.cur, set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      if (document.querySelector('[data-panel="feedback"]')) document.querySelector('[data-panel="feedback"]').click();
      set(document.querySelector('[data-reviewer]'), w); set(document.querySelector(`textarea[data-note="${id}"]`), t);
      document.querySelector(`[data-pick="${id}"]`).click(); document.querySelector(`[data-rate="${id}"][data-n="4"]`).click();
    }, [who, note]);
    if (who === 'Sam') { // and a pin on the picture
      await p.page.keyboard.press('1'); await wait(150); await p.page.evaluate(() => document.activeElement?.blur()); await p.page.keyboard.press('p');
      const b = await p.page.evaluate(() => { const r = document.querySelector('.rk-frame[data-opt="today"] .rk-stage, .rk-stage')?.getBoundingClientRect(); return { x: r.x + r.width * 0.5, y: r.y + r.height * 0.3 }; });
      await p.page.mouse.click(b.x, b.y); await wait(300); await p.page.keyboard.type('thin here'); await p.page.keyboard.press('Enter'); await wait(200);
    }
    await p.page.evaluate(() => document.querySelector('[data-act="send"]').click());
    const [n, t] = await saved(p.page); said.push([n, t]); row.errors.push(...p.errors); await p.close();
  }
  const d = JSON.parse(said[0][1]);
  if (d.pick !== 'b' || d.reviewer !== 'Sam') row.errors.push(`feedback: pick ${d.pick} by ${d.reviewer}`);
  await page.evaluate(() => { document.querySelector('dialog')?.close(); });
  await click(page, '.top .again'); await wait(200);
  await until(page, () => document.querySelector('.made li'));
  await shot(page, '9-back-to-start');
  // the page made here is found by itself: one answer alone, sent from a phone as .txt
  if (!/Potion icon.*No answers yet/.test(await page.evaluate(() => document.querySelector('.made li').textContent))) row.errors.push('the page made here is not listed');
  await drop(page, '.back .drop', [[said[1][0].replace('.json', '.txt'), said[1][1]]]);
  await until(page, () => document.body.dataset.at === 'round'); await quiet(page);
  await click(page, '.top .again'); await until(page, () => document.querySelector('.made li'));
  if (!/1 answer/.test(await page.evaluate(() => document.querySelector('.made li').textContent))) row.errors.push('the answer is not counted in the list');
  await drop(page, '.back .drop', [[file, html], ...said]);
  await until(page, () => document.body.dataset.at === 'round'); await quiet(page); await wait(1500);
  await shot(page, '10-answers');
  await click(page, '.said .btn', 'Type in an answer'); await wait(200); await page.keyboard.type('Ana'); await click(page, '.typed .picks button', '2.'); await page.focus('.typed textarea'); await page.keyboard.type('The second one, on the phone'); await shot(page, '10-type-in');
  await click(page, '.typed .main'); await until(page, () => /3 people/.test(document.querySelector('.said .eyebrow')?.textContent || '')); await quiet(page);
  if (!/on the phone/.test(await page.evaluate(() => document.querySelector('main').textContent))) row.errors.push('a typed answer does not show');
  row.errors.push(...(await cut(page)).map((x) => 'answers: ' + x));
  const lead = await page.evaluate(() => document.querySelector('.said h1').textContent);
  if (!/Bold has the most votes: 2 of 3/.test(lead)) row.errors.push(`lead: ${lead}`);
  const notes = await page.evaluate(() => [...document.querySelectorAll('.opt .notes p')].map((x) => x.textContent));
  if (!notes.some((x) => /cork gets lost/.test(x)) || !notes.some((x) => /thin here/.test(x))) row.errors.push(`notes: ${notes.join(' | ')}`);
  await click(page, '.opt .ans button', 'Done');
  await drop(page, '.opt:nth-child(2)', ['examples/item-icons/icons/rim.png']);
  await until(page, () => document.querySelector('.opt .chip.new')); await quiet(page);
  await click(page, '.foot .main');
  [file, html] = await saved(page, 2);
  if (file !== 'potion-icon-round-2.html') row.errors.push(`round 2 file name ${file}`);
  await wait(400); await shot(page, '11-round-2-ready');
  const second = join(dir, file); writeFileSync(second, html);
  const p = await open(second);
  await until(p.page, () => document.querySelector('.rk .rk-top')); await wait(900);
  await shot(p.page, '12-page-round-2');
  const cfg = await p.page.evaluate(() => JSON.parse(document.getElementById('rk-config').textContent));
  if (cfg.round !== 2 || !cfg.lastRound?.items.some((x) => x.status === 'done') || !Object.values(cfg.options[1].was || {}).length) row.errors.push('round 2 has no checklist, or nothing to hold for last round');
  await p.page.evaluate(() => {
    document.querySelector('[data-panel="history"]').click();
    document.querySelector('[data-revision="1"]').click();
    const view = document.querySelector('.rk-revisions [data-person]');
    view.selectedIndex = [...view.options].findIndex((o) => o.text === 'Sam');
    view.dispatchEvent(new Event('change'));
  });
  const frame = await (await p.page.$('.rk-revisions iframe')).contentFrame();
  await until(frame, () => document.querySelector('.rk-past .rk-pbody')?.textContent.includes('thin here'));
  if (!await frame.evaluate(() => ReviewKit.state.opts.length === 3 && ReviewKit.state.pick === 'b' && ReviewKit.state.marks.length === 1)) row.errors.push('the saved options, pick or drawing changed');
  await shot(p.page, '13-round-1-feedback');
  await p.page.evaluate(() => document.querySelector('.rk-revisions [data-download]').click());
  if (JSON.stringify(JSON.parse((await saved(p.page))[1])) !== JSON.stringify(d)) row.errors.push('the saved submission changed');
  await frame.click('.rk-tabs button');
  await p.page.keyboard.press('Escape');
  await until(p.page, () => !document.querySelector('.rk-revisions') && document.activeElement.matches('[data-revision="1"]'));
  row.errors.push(...p.errors, ...errors);
  await p.close(); await close();

  // Editing the current round can add a new picture without reusing an older option's filename.
  const edit = await open(maker);
  await drop(edit.page, '.back .drop', [[file, html]]);
  await until(edit.page, () => document.querySelector('main').textContent.includes('Change the page instead'));
  await click(edit.page, 'main button', 'Change the page instead');
  await until(edit.page, () => document.querySelectorAll('.opt').length === 3);
  await drop(edit.page, 'window', [icons[0]]);
  await until(edit.page, () => document.querySelectorAll('.opt').length === 4);
  await click(edit.page, '.foot .main');
  const before = readPage(html), after = readPage((await saved(edit.page))[1]);
  if (!after.revisions.length || Object.keys(after.files).length <= Object.keys(before.files).length ||
      Object.entries(before.files).some(([k, v]) => after.files[k] !== v)) row.errors.push('editing round 2 replaced an old picture or dropped its history');
  row.errors.push(...edit.errors);
  await edit.close();
});

// 4. a closed tab loses nothing
await step('the draft is kept', async (row) => {
  const { page, errors, close } = await open(maker);
  await drop(page, 'window', ['examples/item-icons/icons/bold.png', 'examples/item-icons/icons/big.png']);
  await until(page, () => document.querySelectorAll('.opt').length === 2); await wait(2000);
  if (webkit || name === 'chrome') await page.evaluate(() => { window.onbeforeunload = null; });
  await page.reload({ waitUntil: 'load' }).catch(() => {}); await wait(800);
  const kept = await page.evaluate(() => !document.querySelector('.saved')?.hidden);
  if (!kept) row.errors.push('nothing offered after a reload');
  else { await shot(page, '13-draft'); await click(page, '.saved .main'); await until(page, () => document.querySelectorAll('.opt').length === 2); await wait(800); if (!(await page.evaluate(() => [...document.querySelectorAll('.opt .th img')].every((x) => x.naturalWidth > 0)))) row.errors.push('its pictures are gone'); }
  row.errors.push(...errors); await close();
});

// many pictures: one page to keep some, two people, and the next round; then two sides of a change, paired by name
await step('many pictures', async (row) => {
  const { page, errors, close } = await open(maker), stills = ['wide', 'hero', 'path', 'reveal', 'falling', 'handoff', 'title'].map((n) => `examples/cutscene-timing/stills/${n}.webp`), icons = ['today', 'bold', 'big'].map((n) => `examples/item-icons/icons/${n}.png`);
  await drop(page, 'window', [...stills, ...icons]);
  await until(page, () => document.querySelectorAll('.sheet li').length === 10); await quiet(page);
  if (!/one by one/.test(await page.evaluate(() => document.querySelector('.lots')?.textContent || ''))) row.errors.push('nothing says why they are not side by side');
  await page.evaluate(() => { const l = document.querySelector('.lim'); l.value = '3'; l.dispatchEvent(new Event('input', { bubbles: true })); });
  await until(page, () => document.querySelector('.pv-frame iframe.on')); await wait(1500); await shot(page, '14-many');
  row.errors.push(...(await cut(page)).map((x) => 'many: ' + x));
  await type(page, '.two .field:nth-child(1) input', 'Store page');
  await click(page, '.foot .main'); const [file, html] = await saved(page), at = join(dir, file); writeFileSync(at, html);
  const said = [];
  for (const [who, keys] of [['Sam', 'yyny'], ['Lee', 'yjnn']]) {
    const p = await open(at); await until(p.page, () => document.querySelector('.rk .rk-top')); await wait(900);
    if (who === 'Sam') await shot(p.page, '14-many-page');
    for (let n = 0; n < 3; n++) { await p.page.evaluate(() => document.querySelector('.rk-coach:not([hidden]) :is([data-act="coach-ok"],[data-act="news-ok"])')?.click()); await wait(120); }
    await p.page.evaluate((w) => { document.querySelector('[data-panel="feedback"]')?.click(); const el = document.querySelector('[data-reviewer]'); if (el) { el.value = w; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur(); } document.querySelector('.rk-sheet [data-item], [data-item]')?.click(); }, who);
    await wait(400);
    for (const k of keys) { await p.page.keyboard.press(k); await wait(180); }
    if (who === 'Sam') await shot(p.page, '14-many-one');
    await p.page.evaluate(() => document.querySelector('[data-act="send"]').click());
    const got = await saved(p.page); said.push(got); row.errors.push(...p.errors); await p.close();
  }
  const d = JSON.parse(said[0][1]);
  if (d.set?.items?.filter((x) => x.verdict === 'keep').length !== 3) row.errors.push(`Sam's verdicts: ${JSON.stringify(d.set?.items?.map((x) => x.verdict))}`);
  await page.evaluate(() => document.querySelector('dialog')?.close()); await click(page, '.top .again'); await wait(200);
  await drop(page, 'window', [[file, html], ...said]);
  await until(page, () => document.querySelector('.said h1')); await quiet(page); await wait(500); await shot(page, '14-many-answers');
  const line = await page.evaluate(() => document.querySelector('.said h1').textContent);
  if (!/not agreed/.test(line)) row.errors.push(`the answer reads: ${line}`);
  if ((await page.evaluate(() => document.querySelectorAll('.grp .sheet li').length)) !== 9) row.errors.push('the one both said no to is still in round 2');
  await page.evaluate(() => { window.__saved.length = 0; }); await click(page, '.foot .main'); const [f2] = await saved(page);
  if (f2 !== 'store-page-round-2.html') row.errors.push(`round 2 is ${f2}`);
  row.errors.push(...errors); await close();
});
await step('before and after', async (row) => {
  const { page, errors, close } = await open(maker);
  await page.evaluate(() => [...document.querySelectorAll('.start')].find((x) => /before and after/.test(x.textContent) && /Two folders/.test(x.textContent)).querySelector('.try').click());
  await until(page, () => document.querySelectorAll('.pair').length === 3); await quiet(page);
  const again = (n) => [n, readFileSync(join(root, 'examples/item-icons/icons/rim.png'))];
  await drop(page, 'window', [again('rim-before.png'), again('rim-after.png'), ['fresh-after.png', readFileSync(join(root, 'examples/item-icons/icons/big.png'))]]);
  await until(page, () => document.querySelectorAll('.pair').length === 4); await quiet(page);
  if (!/1 more picture is the same/.test(await page.evaluate(() => document.querySelector('.form').textContent))) row.errors.push('two files that are the same are not left out');
  await wait(1800); await shot(page, '15-changes'); row.errors.push(...(await cut(page)).map((x) => 'changes: ' + x));
  await click(page, '.foot .main'); const [file, html] = await saved(page), at = join(dir, file); writeFileSync(at, html);
  const p = await open(at); await until(p.page, () => document.querySelector('.rk .rk-top')); await wait(900); await shot(p.page, '15-changes-page'); row.errors.push(...p.errors); await p.close();
  row.errors.push(...errors); await close();
});

await step('feedback on a page an agent made', async (row) => {
  const { page, errors, close } = await open(maker), site = join(dir, 'site-one'); execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(root, 'examples/health-bar/review.json'), site], { stdio: 'ignore' });
  const html = readFileSync(join(site, 'index.html')), spec = JSON.parse(readFileSync(join(root, 'examples/health-bar/review.json'), 'utf8')), ids = spec.options.map((o) => o.id);
  const said = (who, pick, label) => [`${who}.feedback.json`, JSON.stringify({ review: spec.review, round: spec.round || 1, reviewer: who, pick, status: 'sent', sentAt: '2026-12-23T10:00:00Z', overall: 'Close', options: Object.fromEntries(ids.map((id) => [id, { label: spec.options.find((o) => o.id === id).label, ...(id === pick ? { rating: 4, marks: [{ n: 1, kind: 'pin', at: [0.4, 0.4], meaning: 'change', label, t: 0.5 }] } : {}) }])) })];
  await drop(page, 'window', [['health.html', html]]); await until(page, () => /Now drop the feedback/.test(document.querySelector('main').textContent));
  await drop(page, 'window', [said('Sam', ids[1], 'too fast'), said('Lee', ids[1], 'nice red')]);
  await until(page, () => document.querySelector('.read h1')); await wait(200); await shot(page, '17-agent-answers');
  const text = await page.evaluate(() => document.querySelector('.read').textContent);
  for (const w of ['has the most votes: 2 of 2', 'Sam: too fast', 'Lee: nice red', 'comes from there']) if (!text.includes(w)) row.errors.push(`it does not say "${w}"`);
  await click(page, '.acts .btn', 'Save it as one file'); const [n, t] = await saved(page); if (!/\.merged\.json$/.test(n) || JSON.parse(t).status !== 'merged') row.errors.push(`saved ${n}`);
  row.errors.push(...(await cut(page)), ...errors); await close();
});

await step('a page in another language', async (row) => {
  const { page, errors, close } = await open(maker);
  await page.evaluate(() => [...document.querySelectorAll('.start .try')][0].click());
  await until(page, () => document.querySelector('.opt')); await quiet(page);
  await page.evaluate(() => { const l = document.querySelector('#lang'); l.value = 'fr'; l.dispatchEvent(new Event('input', { bubbles: true })); l.dispatchEvent(new Event('change', { bubbles: true })); });
  await wait(1500); await click(page, '.foot .main'); const [file, html] = await saved(page), at = join(dir, 'fr-' + file); writeFileSync(at, html);
  const msg = await page.evaluate(() => document.querySelector('textarea[readonly]')?.value || '');
  if (!/Pouvez-vous/.test(msg) || /\b(please|browser|file)\b/.test(msg)) row.errors.push('the message to send: ' + msg);
  for (const size of ['desktop', 'phone']) {
    const p = await open(at, size); await until(p.page, () => document.querySelector('.rk .rk-top')); await wait(900); await shot(p.page, `16-french-${size}`);
    const [lang, seen, text] = await p.page.evaluate(() => [document.documentElement.lang, document.querySelector('.rk').innerText, window.ReviewKit.digest?.() || '']);
    if (lang !== 'fr' || !/Envoyer/.test(seen) || !/Première visite/.test(seen)) row.errors.push(`${size}: not in French: ${seen.slice(0, 200)}`);
    const left = seen.match(/\b(Send|Feedback|Which|Look|Draw|Undo|Pick)\b/g); if (left) row.errors.push(`${size}: still in English: ${left}`);
    if (!/^REVIEW /.test(text)) row.errors.push('what comes back is not in English: ' + text.slice(0, 100));
    row.errors.push(...p.errors); await p.close();
  }
  row.errors.push(...errors); await close();
});
await step('a locked page', async (row) => {
  const { page, errors, close } = await open(maker);
  await click(page, '.start .try'); await until(page, () => document.querySelectorAll('.opt').length === 3); await quiet(page);
  await page.evaluate(() => { document.querySelector('.opt-more').open = true; }); await click(page, '.lockf .btn');
  const pass = await page.evaluate(() => document.querySelector('.lockf input').value);
  if (!/^([a-z]{4}-){3}[a-z]{4}$/.test(pass)) row.errors.push(`passphrase: ${pass}`);
  await shot(page, '16-lock'); await click(page, '.foot .main'); const [file, html] = await saved(page), at = join(dir, `locked-${file}`); writeFileSync(at, html);
  await wait(300); await shot(page, '16-lock-done');
  if (/rk-config/.test(html)) row.errors.push('the page is not encrypted');
  const p = await open(at); await p.page.focus('#ba-pass'); await p.page.keyboard.type(pass); await p.page.keyboard.press('Enter');
  await until(p.page, () => document.querySelector('.rk .rk-top')); row.errors.push(...p.errors); await p.close();
  await page.evaluate(() => document.querySelector('dialog')?.close()); await click(page, '.top .again'); await wait(200);
  await drop(page, 'window', [[file, html]]); await until(page, () => document.querySelector('dialog form'));
  await page.keyboard.type(pass); await shot(page, '16-unlock'); await page.keyboard.press('Enter');
  await until(page, () => /Now drop the feedback/.test(document.querySelector('main').textContent));
  row.errors.push(...errors); await close();
});

// the gallery's front page: every size, and finding an example with the search box and the chips
const site = join(dir, 'site');
execFileSync(process.execPath, [join(root, 'tools/site.mjs'), site], { stdio: 'ignore' });
for (const [size, dark] of [['desktop', false], ['desktop', true], ['tablet', false], ['phone', false]]) await step(`front page: ${size}${dark ? ' dark' : ''}`, async (row) => {
  const { page, errors, close } = await open(join(site, 'index.html'), size, dark), n = `20-front-${size}${dark ? '-dark' : ''}`;
  await wait(400); await shot(page, n); row.audit = await cut(page);
  await page.evaluate(() => document.querySelector('.doors').scrollIntoView()); await wait(200); await shot(page, `${n}-doors`);
  await page.evaluate(() => document.querySelector('#examples').scrollIntoView()); await wait(900); await shot(page, `${n}-examples`);
  await page.evaluate(() => document.querySelector('.agent').scrollIntoView({ block: 'center' })); await wait(300); await shot(page, `${n}-agent`);
  if (size === 'desktop' && !dark) {
    await type(page, '.find input', 'sound');
    const seen = () => page.evaluate(() => [...document.querySelectorAll('.card')].filter((c) => c.getClientRects().length).map((c) => c.querySelector('h3').textContent));
    const found = await seen(); if (!found.length || found.length > 12) row.errors.push(`"sound" finds ${found.length} pages`);
    await page.evaluate(() => { const q = document.querySelector('.find input'); q.value = ''; q.dispatchEvent(new Event('input')); });
    await click(page, '.chips button', '3D'); const three = await seen(); if (three.length !== 2) row.errors.push(`3D models shows ${three.length} pages`);
    await shot(page, `${n}-3d`);
  }
  row.errors.push(...errors, ...row.audit.filter((x) => /px wide/.test(x))); await close();
});

await browser.close();
const bad = report.filter((r) => r.errors.length);
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
writeFileSync(join(out, 'report.md'), `## Page maker in ${name}\n\n${report.length - bad.length} of ${report.length} passed.\n\n${report.map((r) => `- ${r.errors.length ? '**FAIL**' : r.skipped ? 'skipped' : 'ok'} ${r.title}${r.errors.map((e) => `\n  - ${e}`).join('')}${r.audit?.length ? `\n  - on the page: ${r.audit.join('; ')}` : ''}`).join('\n')}\n`);
process.exit(bad.length ? 1 : 0);

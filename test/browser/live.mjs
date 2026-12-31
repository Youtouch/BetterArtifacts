#!/usr/bin/env node
// Live review between two real browser windows that share nothing (two browser contexts: their own storage, like two
// people's browsers), joined by real WebRTC the way people do it: one invites, the other pastes the code and sends an
// answer back. Then each review feature is done on one side and looked for on the other:
//   notes, marks (and their labels), pick, stars and decision, replies, resolve, reactions, assigning, a link's note,
//   who has answered, a private note that must not cross, and what a presenter tweaks.
// It also joins two windows that share one browser's storage and one reviewer name (two tabs of one browser), which
// must still keep the two people apart.
// Writes report.md and report.json next to the pictures. Exit code 1 when anything does not cross.
//
//   node test/browser/live.mjs --browser chrome --exe /usr/bin/google-chrome --out shots/live-chrome
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, extname, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : dflt; };
const browserName = arg('browser', 'chrome');
const exe = arg('exe', process.env.BROWSER_EXE);
const out = arg('out', join(root, 'shots', 'live-' + browserName));
if (!exe) { console.error('--exe <path to the browser> is needed'); process.exit(2); }
mkdirSync(out, { recursive: true });

const site = mkdtempSync(join(tmpdir(), 'ba-live-'));
execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(root, 'examples/team-review/review.json'), join(site, 'team')], { stdio: 'pipe' });
const server = createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  // the kit asks for this on localhost, to save beside the page when tools/serve.mjs serves it; here it saves in the browser
  if (u.pathname === '/__review/ping') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{}'); }
  if (u.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
  let file = resolve(join(site, decodeURIComponent(u.pathname)));
  if (!file.startsWith(site + sep) || !existsSync(file)) { res.writeHead(404); return res.end(); }
  if (statSync(file).isDirectory()) file = join(file, 'index.html');
  res.writeHead(200, { 'content-type': extname(file) === '.html' ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${server.address().port}/team/`;

const puppeteer = (await import('puppeteer-core')).default;
const browser = await puppeteer.launch({
  browser: browserName === 'firefox' ? 'firefox' : 'chrome',
  executablePath: exe,
  headless: true,
  // without the mDNS names, two windows on one machine find each other by 127.0.0.1, as no network is needed
  args: browserName === 'firefox' ? [] : ['--no-sandbox', '--disable-features=WebRtcHideLocalIpsWithMdns'],
  ...(browserName === 'firefox' ? { extraPrefsFirefox: { 'media.peerconnection.ice.obfuscate_host_addresses': false, 'media.peerconnection.ice.loopback': true } } : {}),
});
const version = await browser.version();
console.log(`${browserName}: ${version}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
const errors = [];

async function open(ctx, who) {
  const page = await ctx.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  page.on('pageerror', (e) => errors.push(`${who}: script error: ${e?.message || e}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/i.test(m.text())) errors.push(`${who}: console: ${m.text()}`); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.ReviewKit && document.querySelector('.rk .rk-top'), { timeout: 20000, polling: 100 });
  await wait(400);
  return page;
}
const until = async (page, f, arg, ms = 8000) => { try { await page.waitForFunction(f, { timeout: ms, polling: 100 }, arg); return true; } catch { return false; } };
async function check(name, page, f, arg, ms) {
  const ok = await until(page, f, arg, ms);
  rows.push({ name, ok });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  return ok;
}
// The live box: name, invite or join, and the two codes swapped by hand.
const box = (p, f, a) => p.evaluate(f, a);
async function connect(a, an, b, bn) {
  for (const [p, n] of [[a, an], [b, bn]]) await box(p, (n) => {
    document.querySelector('[data-act="live"]').click();
    const i = document.querySelector('.rk-livebox [data-livename]');
    if (i) { i.value = n; i.dispatchEvent(new Event('change', { bubbles: true })); }
  }, n);
  await box(a, () => document.querySelector('.rk-livebox [data-live="invite"]').click());
  await a.waitForFunction(() => document.querySelector('.rk-livebox [data-livecode]')?.value, { timeout: 20000, polling: 100 });
  const invite = await box(a, () => document.querySelector('.rk-livebox [data-livecode]').value);
  await box(b, (code) => {
    document.querySelector('.rk-livebox [data-live="join"]').click();
    document.querySelector('.rk-livebox [data-livein]').value = code;
    document.querySelector('.rk-livebox [data-live="answer"]').click();
  }, invite);
  await b.waitForFunction(() => document.querySelector('.rk-livebox [data-livecode]')?.value, { timeout: 20000, polling: 100 });
  const answer = await box(b, () => document.querySelector('.rk-livebox [data-livecode]').value);
  await box(a, (code) => {
    document.querySelector('.rk-livebox [data-livein]').value = code;
    document.querySelector('.rk-livebox [data-live="accept"]').click();
  }, answer);
  const on = (p) => until(p, () => window.ReviewKit.live().on, null, 25000);
  return (await on(a)) && (await on(b));
}
const feedbackTab = (p) => p.evaluate(() => document.querySelector('[data-panel="feedback"]').click());
// A pin, made as a person makes one: the pin tool, a click on the picture, words, Enter.
async function pin(p, text, x = 640, y = 380) {
  await p.keyboard.press('p');
  const cur = await p.evaluate(() => window.ReviewKit.state.cur);
  const st = await p.$(`.rk-frame[data-opt="${cur}"] .rk-stage`);
  const r = await st.boundingBox();
  await p.mouse.click(r.x + Math.min(r.width - 10, x - r.x + r.width / 4), r.y + r.height / 2);
  await p.waitForSelector('.rk-pop:not([hidden]) textarea', { timeout: 5000 });
  await p.type('.rk-pop textarea', text);
  await p.keyboard.press('Enter');
  await wait(200);
  await p.keyboard.press('h');
}
// A button in someone's note row in Other reviewers (or in your own marks list when who is '').
const inNote = (p, who, label, sel) => p.evaluate((who, label, sel) => {
  const li = who
    ? [...document.querySelectorAll('.rk-olist li')].find((x) => x.textContent.includes(label) && x.closest('.rk-olist > li')?.querySelector('.rk-ohead b')?.textContent === who)
    : [...document.querySelectorAll('.rk-marklist li, .rk-mlist li')].find((x) => x.querySelector('[data-mlabel]')?.value === label);
  const el = li?.querySelector(sel);
  if (!el) return false;
  el.click();
  return true;
}, who, label, sel);

let failed = false;
try {
  // ---- two people, two browsers ----
  const A = await browser.createBrowserContext(), B = await browser.createBrowserContext();
  const a = await open(A, 'Kim'), b = await open(B, 'Lou');
  const joined = await connect(a, 'Kim', b, 'Lou');
  rows.push({ name: 'two browsers join', ok: joined });
  console.log(`${joined ? 'ok  ' : 'FAIL'} two browsers join`);
  if (!joined) throw new Error('not joined');
  for (const p of [a, b]) { await p.keyboard.press('3'); await p.evaluate(() => document.querySelector('[data-view="single"]')?.click()); }
  await feedbackTab(a); await feedbackTab(b);

  // a note on the whole question
  await b.evaluate(() => { const t = document.querySelector('textarea[data-note="*"]'); t.value = 'Lou: the bar needs a frame'; t.dispatchEvent(new Event('input', { bubbles: true })); });
  await check('overall note crosses', a, () => /the bar needs a frame/.test(document.querySelector('.rk-others')?.textContent || ''));
  // a note on one option
  await b.evaluate(() => { const t = document.querySelector('textarea[data-note="b"]'); if (t) { t.value = 'Chunky reads well'; t.dispatchEvent(new Event('input', { bubbles: true })); } });
  await check('option note crosses', a, () => window.ReviewKit.others().find((r) => r.name === 'Lou')?.notes?.b === 'Chunky reads well');
  // a mark with words
  await pin(b, 'move it lower');
  await check('mark crosses', a, () => window.ReviewKit.others().find((r) => r.name === 'Lou')?.labels?.includes('move it lower'));
  await check('mark shows on the picture', a, () => [...document.querySelectorAll('.rk-frame[data-opt="b"] svg text, .rk-frame[data-opt="b"] .rk-olabel')].some((t) => /move it lower/.test(t.textContent)));
  await check('mark listed under Lou', a, () => [...document.querySelectorAll('.rk-olist li')].some((li) => /move it lower/.test(li.textContent)));
  // pick, stars, decision
  await b.evaluate(() => { document.querySelector('[data-pick="b"]').click(); document.querySelector('[data-rate="b"][data-n="4"]').click(); document.querySelector('[data-approval="changes-required"]')?.click(); });
  await check('pick crosses', a, () => window.ReviewKit.others().find((r) => r.name === 'Lou')?.pick === 'b');
  await check('stars cross', a, () => +window.ReviewKit.others().find((r) => r.name === 'Lou')?.ratings?.b === 4);
  await check('decision crosses', a, () => window.ReviewKit.others().find((r) => r.name === 'Lou')?.approval === 'changes-required');
  await check('votes count Lou', a, () => window.ReviewKit.votes().some((v) => v.id === 'b' && v.by.includes('Lou')));
  // Kim answers Lou's mark: a reply, a reaction, assigns it to Lou, resolves it
  await a.evaluate(() => document.querySelector('[data-panel="feedback"]').click());
  const replied = await inNote(a, 'Lou', 'move it lower', '[data-replyopen]');
  if (replied) {
    await a.waitForSelector('[data-replyin]', { timeout: 3000 }).catch(() => {});
    await a.type('[data-replyin]', 'how much lower?');
    await a.keyboard.press('Enter');
  }
  await check('reply crosses', b, () => window.ReviewKit.thread('', 'b#1')?.replies?.some((r) => r.by === 'Kim' && r.text === 'how much lower?'));
  await check('reply shows under the mark', b, () => /how much lower\?/.test(document.querySelector('.rk-panel, .rk-pbody, aside')?.textContent || document.body.textContent));
  await inNote(a, 'Lou', 'move it lower', '[data-react][data-rx="👍"]');
  await check('reaction crosses', b, () => (window.ReviewKit.thread('', 'b#1')?.reactions?.['👍'] || []).includes('Kim'));
  if (await inNote(a, 'Lou', 'move it lower', '[data-assignopen]')) await a.evaluate(() => [...document.querySelectorAll('[data-assign][data-to]')].find((x) => x.dataset.to === 'Lou')?.click());
  await check('assign crosses', b, () => window.ReviewKit.thread('', 'b#1')?.assigned?.to === 'Lou');
  await check('For me shows on Lou’s page', b, () => !!document.querySelector('[data-mfme]'));
  await inNote(a, 'Lou', 'move it lower', '[data-resolve]');
  await check('resolve crosses', b, () => window.ReviewKit.thread('', 'b#1')?.resolved?.by === 'Kim');
  // Lou replies back
  await b.evaluate(() => document.querySelector('[data-panel="feedback"]').click());
  await check('Kim’s mark-free feedback still listed on Lou’s page', b, () => window.ReviewKit.others().some((r) => r.name === 'Kim'));
  // a private note stays put
  await pin(b, 'only for me');
  await b.evaluate(() => { const li = [...document.querySelectorAll('[data-mlabel]')].find((x) => x.value === 'only for me')?.closest('li'); li?.querySelector('[data-private]')?.click(); });
  await wait(2500);
  const leaked = await a.evaluate(() => JSON.stringify(window.ReviewKit.others().find((r) => r.name === 'Lou') || {}).includes('only for me') || document.querySelector('.rk-others')?.textContent.includes('only for me'));
  rows.push({ name: 'private note stays on Lou’s page', ok: !leaked });
  console.log(`${!leaked ? 'ok  ' : 'FAIL'} private note stays on Lou’s page`);
  // a page full of drawing is more than one message can carry
  await b.evaluate(() => { const S = window.ReviewKit.state; for (let i = 0; i < 60; i++) S.marks.push({ id: 'big' + i, kind: 'pen', opt: 'b', color: '#ff3b30', label: 'stroke ' + i, pts: Array.from({ length: 400 }, (_, k) => [k + 0.25, (k * 7) % 700 + 0.5]) }); const t = document.querySelector('textarea[data-note="*"]'); t.value = 'Lou: with many drawings'; t.dispatchEvent(new Event('input', { bubbles: true })); });
  await check('sixty drawings cross', a, () => window.ReviewKit.others().find((r) => r.name === 'Lou')?.labels?.includes('stroke 59'));
  await b.evaluate(() => { const S = window.ReviewKit.state; S.marks = S.marks.filter((m) => !m.id.startsWith('big')); const t = document.querySelector('textarea[data-note="*"]'); t.value = 'Lou: fewer'; t.dispatchEvent(new Event('input', { bubbles: true })); });
  await check('and go again', a, () => !window.ReviewKit.others().find((r) => r.name === 'Lou')?.labels?.includes('stroke 59'));
  // who has answered: Lou is counted with a decision
  await check('who has answered counts Lou', a, () => window.ReviewKit.answered().some((t) => /Lou/.test(t) && /Changes required/.test(t)));
  // the presenter's tweaks reach the one following
  await box(a, () => document.querySelector('.rk-livebox [data-live="present"]')?.click() || (document.querySelector('[data-act="live"]').click(), document.querySelector('.rk-livebox [data-live="present"]')?.click()));
  await check('presenting reaches Lou', b, () => window.ReviewKit.live().presenter === 'Kim');
  const tok = await a.evaluate(() => { const s = document.querySelector('[data-panel="tweak"]'); s?.click(); const i = document.querySelector('.rk-pbody input[type="range"][data-k]:not([data-alpha])'); if (!i) return null; i.value = String(+i.min + (+i.max - +i.min) * 0.9); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return { k: i.dataset.k, v: +i.value }; });
  rows.push({ name: 'presenter has a slider to move', ok: !!tok });
  if (tok?.k) {
    await check('presenter’s tweak shows on Lou’s picture', b, (t) => {
      const s = window.ReviewKit.state, sc = document.querySelector(`.rk-frame[data-opt="${s.cur}"] .rk-screen`);
      return Math.abs(parseFloat(sc?.style.getPropertyValue('--' + t.k)) - t.v) < 1e-6;
    }, tok);
    await check('Lou’s own value is untouched', b, (t) => { const s = window.ReviewKit.state; return +s.opts.find((x) => x.id === s.cur).tokens[t.k] !== t.v; }, tok);
  }
  // the presenter makes a version of her own: the follower gets it as a tab while following
  await a.evaluate(() => document.querySelector('[data-act="dup"]')?.click());
  await check('presenter’s own version reaches Lou as a tab', b, () => { const g = window.ReviewKit.state.opts.find((o) => o.guest === 'Kim'); return !!g && window.ReviewKit.state.cur === g.id; });
  await check('and is not in Lou’s feedback', b, () => !Object.keys(window.ReviewKit.feedback().options || {}).some((k) => k.startsWith('live-')));
  await a.screenshot({ path: join(out, 'kim.jpg'), type: 'jpeg', quality: 75 });
  await b.screenshot({ path: join(out, 'lou.jpg'), type: 'jpeg', quality: 75 });
  await A.close(); await B.close();

  // ---- two tabs of one browser, one name ----
  const C = await browser.createBrowserContext();
  const c1 = await open(C, 'tab 1'), c2 = await open(C, 'tab 2');
  for (const [p, n] of [[c1, 'Ada'], [c2, 'Ada']]) await box(p, (n) => {
    document.querySelector('[data-act="live"]').click();
    const i = document.querySelector('.rk-livebox [data-livename]'); i.value = n; i.dispatchEvent(new Event('change', { bubbles: true }));
  }, n);
  // tabs behind another tab run their timers slowly and draw nothing: each comes to the front when it acts
  await c1.bringToFront();
  await box(c1, () => document.querySelector('.rk-livebox [data-live="invite"]').click());
  await c1.waitForFunction(() => document.querySelector('.rk-livebox [data-livecode]')?.value, { timeout: 20000, polling: 100 });
  const inv = await box(c1, () => document.querySelector('.rk-livebox [data-livecode]').value);
  await c2.bringToFront();
  await box(c2, (code) => { document.querySelector('.rk-livebox [data-live="join"]').click(); document.querySelector('.rk-livebox [data-livein]').value = code; document.querySelector('.rk-livebox [data-live="answer"]').click(); }, inv);
  await check('one name in two tabs is caught, with what to do', c2, () => /Put another name in this window/.test(document.querySelector('.rk-livebox .rk-lerr')?.textContent || ''));
  await box(c2, () => { const i = document.querySelector('.rk-livebox [data-livename]'); i.value = 'Ada 2'; i.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('.rk-livebox [data-live="answer"]').click(); });
  await c2.waitForFunction(() => document.querySelector('.rk-livebox [data-livecode]')?.value, { timeout: 20000, polling: 100 });
  const ans = await box(c2, () => document.querySelector('.rk-livebox [data-livecode]').value);
  await c1.bringToFront();
  await box(c1, (code) => { document.querySelector('.rk-livebox [data-livein]').value = code; document.querySelector('.rk-livebox [data-live="accept"]').click(); }, ans);
  const joined2 = (await until(c1, () => window.ReviewKit.live().on, null, 25000)) && (await until(c2, () => window.ReviewKit.live().on, null, 25000));
  rows.push({ name: 'two tabs join once the second has its own name', ok: joined2 });
  console.log(`${joined2 ? 'ok  ' : 'FAIL'} two tabs join once the second has its own name`);
  if (joined2) {
    for (const p of [c1, c2]) { await p.keyboard.press('3'); await p.evaluate(() => document.querySelector('[data-view="single"]')?.click()); }
    await feedbackTab(c1); await feedbackTab(c2);
    await c2.bringToFront();
    await pin(c2, 'from the second tab');
    await c1.bringToFront();
    await check('a mark from the other tab crosses', c1, () => window.ReviewKit.others().some((r) => r.name === 'Ada 2' && r.labels.includes('from the second tab')));
    await check('and is listed under Ada 2', c1, () => [...document.querySelectorAll('.rk-olist li')].some((li) => /from the second tab/.test(li.textContent)));
    await check('the first tab keeps its own name', c1, () => window.ReviewKit.live().with.includes('Ada 2') && !window.ReviewKit.live().with.includes('Ada'));
  }
  await C.close();
  // a colleague's note brings a picture, as a file does, and the picture is still there after a reload
  const D = await browser.createBrowserContext(), d1 = await D.newPage();
  await d1.setViewport({ width: 1280, height: 800 }); await d1.goto(url, { waitUntil: 'load' }); await d1.waitForSelector('.rk .rk-top');
  await d1.evaluate(() => {
    const c = document.createElement('canvas'); c.width = c.height = 400; const g = c.getContext('2d');
    for (let i = 0; i < 4000; i++) { g.fillStyle = `hsl(${i * 7 % 360} 80% 50%)`; g.fillRect(i * 13 % 400, i * 29 % 400, 9, 9); }
    const f = window.ReviewKit.feedback(), id = window.ReviewKit.state.cur;
    window.ReviewKit.open({ ...f, reviewer: 'Mo', state: { ...f.state, marks: [{ id: 'm1', opt: id, kind: 'pin', x: 20, y: 20, color: '#e0352b', label: 'as I saw it', images: [{ name: 'seen.png', type: 'image/png', width: 400, height: 400, data: c.toDataURL() }] }] } });
  });
  const seen = () => { document.querySelector('[data-panel="feedback"]')?.click(); return [...document.querySelectorAll('.rk-omarks .rk-thumb img')].some((x) => x.alt === 'seen.png' && x.naturalWidth === 400); };
  await check('a colleague’s note shows its picture', d1, seen);
  await wait(500); await d1.reload({ waitUntil: 'load' }); await d1.waitForSelector('.rk .rk-top');
  await check('and still does after a reload', d1, seen);
  await D.close();
} catch (e) {
  errors.push('run: ' + (e?.stack || e));
} finally {
  await browser.close();
  server.close();
}
failed = rows.some((r) => !r.ok) || errors.length > 0;
const md = [`## Live review, ${browserName} (${version})`, '', ...rows.map((r) => `- ${r.ok ? '✓' : '✗'} ${r.name}`), ...(errors.length ? ['', 'Errors:', ...errors.map((e) => `- ${e.split('\n')[0]}`)] : [])].join('\n');
writeFileSync(join(out, 'report.md'), md + '\n');
writeFileSync(join(out, 'report.json'), JSON.stringify({ browser: browserName, version, rows, errors }, null, 1));
console.log('\n' + md);
process.exit(failed ? 1 : 0);

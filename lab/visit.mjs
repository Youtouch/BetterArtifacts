import { launch, site, log, ok, wait, OUT } from './lib.mjs';
import { join } from 'node:path'; import { readFileSync, writeFileSync } from 'node:fs';
writeFileSync('lab/serve2.mjs', readFileSync('lab/serve.js')); const { serve } = await import('./serve2.mjs');
const base = 'https://youtouch.github.io/BetterArtifacts';
const EX = ['emberwing', 'sunward', 'tap-to-pay', 'lowlight'];
// what a page is allowed to be: cut storage, no 3D, the in-app browser
const NOSTORE = () => { for (const k of ['localStorage', 'sessionStorage', 'indexedDB', 'caches']) Object.defineProperty(window, k, { get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } }); };
const NOGL = () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl|webgpu/.test(t) ? null : g.call(this, t, ...a); }; };
const NOCLIP = () => { Object.defineProperty(navigator, 'clipboard', { value: undefined }); document.execCommand = () => false; window.open = () => null; };
const UA_LI_I = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [LinkedInApp]/9.30.1234';
const UA_LI_A = 'Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 [LinkedInApp]/4.1';
const wide = () => { const w = innerWidth, over = document.documentElement.scrollWidth - w; const el = over > 1 ? [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > w + 1 && r.width && getComputedStyle(e).position !== 'fixed'; }).slice(0, 4).map((e) => e.className || e.tagName) : []; return { over, el }; };
const small = () => [...document.querySelectorAll('button, a.btn, input, select, [role=button]')].filter((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && r.top < innerHeight && r.bottom > 0 && (r.width < 32 || r.height < 32); }).map((e) => `${(e.getAttribute('aria-label') || e.title || e.textContent || e.className).trim().slice(0, 24)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
async function ctxOf(b, o) { const ctx = await b.newContext({ viewport: { width: o.w, height: o.h }, hasTouch: !!o.touch, isMobile: o.touch && b.browserType().name() !== 'firefox' ? true : undefined, userAgent: o.ua, deviceScaleFactor: o.touch ? 2 : 1, acceptDownloads: o.down !== false }); for (const f of o.init || []) await ctx.addInitScript(f); const errors = []; ctx.on('page', (p) => { p.on('pageerror', (e) => errors.push('ERROR ' + e.message + ' ' + String(e.stack).split('\n').slice(1, 3).join(' | '))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push('console ' + m.text().slice(0, 240)); }); p.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); }); }); return { ctx, errors }; }
const tap = (p, o, sel) => (o.touch ? p.locator(sel).first().tap({ timeout: 4000 }) : p.locator(sel).first().click({ timeout: 4000 }));
async function visit(b, name, o) {
  const { ctx, errors } = await ctxOf(b, o); const T = (s) => `${name}: ${s}`;
  try {
    const p = await ctx.newPage(); await p.goto(base + '/'); await wait(500);
    const w = await p.evaluate(wide); ok(w.over <= 1, T('front page no sideways scroll'), w);
    if (o.touch) { const s = await p.evaluate(small); if (s.length) log(T('small targets, front'), s); }
    await p.screenshot({ path: join(OUT, `${name}-front.jpg`), type: 'jpeg', quality: 70 });
    // the small review on the page
    await p.locator('.pic').evaluate((e) => e.scrollIntoView({ block: 'center' })); await wait(200); const box = await p.locator('.pic').boundingBox(); await (o.touch ? p.touchscreen.tap(box.x + box.width * 0.3, box.y + box.height * 0.3) : p.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3)); await wait(200);
    await tap(p, o, '.quick button'); await wait(100); await tap(p, o, '.picks .btn'); await wait(600);
    ok(/is the pick/.test(await p.locator('.say1').innerText()), T('front: try it')); await p.evaluate(() => scrollTo(0, 0));
    await Promise.all([p.waitForURL(/examples\//, { timeout: 15000, waitUntil: 'commit' }), tap(p, o, '.say1 a.btn.main')]); await p.waitForSelector('.rk .rk-top', { timeout: 15000 }); ok(true, T('front leads to a demo'));
    for (const e of o.ex || EX) {
      const q = await ctx.newPage();
      try {
        await q.goto(`${base}/examples/${e}/index.html`); await q.waitForSelector('.rk .rk-top', { timeout: 15000 }); await wait(700);
        const N = (s) => T(`${e} ${s}`);
        await q.screenshot({ path: join(OUT, `${name}-${e}-1.jpg`), type: 'jpeg', quality: 65 });
        const coach = await q.evaluate(() => { const c = document.querySelector('.rk-coach, [class*=coach]'); return c && !c.hidden ? c.innerText.slice(0, 160) : ''; }); if (coach && e === EX[0]) log(N('first words'), coach);
        const w2 = await q.evaluate(wide); ok(w2.over <= 1, N('no sideways scroll'), w2);
        if (o.touch) { const s = await q.evaluate(small); if (s.length) log(N('small targets'), s.slice(0, 12)); }
        const spot = async (fx, fy) => { const bb = await q.locator('.rk-frame.rk-on .rk-vp:visible, .rk-vp:visible').first().boundingBox(); return [bb.x + bb.width * fx, bb.y + bb.height * fy]; };
        // draw
        const pen = q.locator('[data-tool="pen"]:visible, .rk-tools button:has-text("Draw"):visible').first(), pin = q.locator('[data-tool="pin"]:visible').first();
        const close = q.locator('[data-act="coach-ok"]').first(); if (await close.isVisible().catch(() => false)) await close.click().catch(() => {});
        ok(await pin.isVisible().catch(() => false), N('note tool in sight'));
        if (await pen.isVisible().catch(() => false)) { await (o.touch ? pen.tap() : pen.click()); await wait(150); const [x, y] = await spot(0.3, 0.35);
          if (o.touch && b.browserType().name() === 'chromium') { const cdp = await ctx.newCDPSession(q); const pt = (X, Y) => [{ x: X, y: Y }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x, y) }); for (let i = 1; i < 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x + i * 8, y + i * 4) }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
          else { await q.mouse.move(x, y); await q.mouse.down(); await q.mouse.move(x + 50, y + 25, { steps: 6 }); await q.mouse.up(); }
          await wait(250); const inp = q.locator('.rk-pop input:visible, .rk-pop textarea:visible').first(); if (await inp.isVisible().catch(() => false)) { await inp.fill('a line'); await q.keyboard.press('Enter'); } await wait(150); }
        else log(N('no pen in sight'));
        if (await pin.isVisible().catch(() => false)) { await (o.touch ? pin.tap() : pin.click()); await wait(150); const [x, y] = await spot(0.6, 0.6); await (o.touch ? q.touchscreen.tap(x, y) : q.mouse.click(x, y)); await wait(350);
          const inp = q.locator('.rk-pop input:visible, .rk-pop textarea:visible').first(); if (await inp.isVisible().catch(() => false)) { await inp.fill('make it brighter'); if (e === EX[0]) await q.screenshot({ path: join(OUT, `${name}-${e}-note.jpg`), type: 'jpeg', quality: 65 }); await q.keyboard.press('Enter'); } else ok(false, N('note box opens')); await wait(200); }
        // pick, by what a person can see
        const look = q.locator('[data-tool="look"]:visible').first(); if (await look.isVisible().catch(() => false)) await (o.touch ? look.tap() : look.click()); await wait(300); let pick = q.locator('label:has([data-pick]):visible, button[data-pick]:visible').first(); if (!(await pick.isVisible().catch(() => false))) { const fb = q.locator('.rk-peekq:visible, [data-panel="feedback"]:visible, [data-act="feedback"]:visible').first(); if (await fb.isVisible().catch(() => false)) { await (o.touch ? fb.tap() : fb.click()); await wait(300); } }
        ok(await pick.isVisible().catch(() => false), N('a Pick button in sight')); if (await pick.isVisible().catch(() => false)) { await (o.touch ? pick.tap({ timeout: 4000 }) : pick.click({ timeout: 4000 })); await wait(250); }
        const d = await q.evaluate(() => window.ReviewKit.digest()); ok(/make it brighter/.test(d) && /PICK/.test(d), N('note and pick are in the feedback'), d.slice(0, 200));
        // send
        const sent = []; q.on('download', (x) => sent.push(x.suggestedFilename()));
        const send = q.locator('.rk-send:visible, [data-act="send"]:visible, [data-send]:visible').first(); if (await send.isVisible().catch(() => false)) { await (o.touch ? send.tap() : send.click()); await wait(900); await q.screenshot({ path: join(OUT, `${name}-${e}-sent.jpg`), type: 'jpeg', quality: 65 }); if (e === EX[0]) log(N('after Send'), { sent, says: (await q.evaluate(() => (document.querySelector('.rk-dialog:not([hidden]), dialog[open], .rk-sentcard, .rk-modal') || document.querySelector('.rk-toast'))?.innerText || '')).slice(0, 500) }); } else ok(false, N('a Send button in sight'));
        if (!(o.init || []).includes(NOSTORE)) { await q.reload(); await q.waitForSelector('.rk .rk-top'); await wait(700); const d2 = await q.evaluate(() => window.ReviewKit.digest()); ok(/make it brighter/.test(d2), N('kept after a reload'), d2.slice(0, 200)); }
      } catch (er) { ok(false, T(e), er.message.slice(0, 300)); await q.screenshot({ path: join(OUT, `${name}-${e}-broke.jpg`), type: 'jpeg', quality: 65 }).catch(() => {}); }
      await q.close();
    }
  } catch (er) { ok(false, T('visit'), er.message.slice(0, 400)); }
  ok(!errors.length, T('no errors'), [...new Set(errors)].slice(0, 6)); await ctx.close();
}
const run = async (n, list) => { const b = await launch(n); await Promise.all(list.map(([name, o]) => visit(b, `${n}-${name}`, o))); await b.close(); };
const phone = { w: 390, h: 760, touch: true };
await Promise.all([run('chrome', [['desk', { w: 1440, h: 900 }], ['phone', phone], ['nogl', { w: 1280, h: 800, init: [NOGL] }], ['nostore', { w: 1280, h: 800, init: [NOSTORE] }], ['linkedin-android', { ...phone, ua: UA_LI_A, init: [NOCLIP], down: false }]]), run('firefox', [['desk', { w: 1440, h: 900 }]])]);
// the makers, the older demos, every link on the front page
const b = await launch('chrome'), c = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await c.newPage(); let bytes = 0; const cd = await c.newCDPSession(p); await cd.send('Network.enable'); cd.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
await p.goto(base + '/', { waitUntil: 'networkidle' }); log('front page KB before scrolling', Math.round(bytes / 1024)); const h = await p.evaluate(() => document.body.scrollHeight); for (let y = 0; y < h; y += 500) { await p.evaluate((v) => scrollTo(0, v), y); await wait(250); } await wait(2500); log('front page KB after scrolling all of it', Math.round(bytes / 1024));
const links = await p.evaluate(() => [...new Set([...document.querySelectorAll('a[href]')].map((a) => a.href.split('#')[0]))].filter((x) => x.startsWith(location.origin))); const bad = []; for (const l of links) { const r = await c.request.get(l, { maxRedirects: 5 }).catch((e) => ({ status: () => e.message.slice(0, 60) })); if (r.status() !== 200) bad.push(l + ' ' + r.status()); } ok(!bad.length, `${links.length} links on the front page open`, bad);
const og = await p.evaluate(() => document.querySelector('meta[property="og:image"]').content), r = await c.request.get(og); ok(r.status() === 200, 'the link picture is there', r.status()); log('link picture', r.headers()['content-type'], (await r.body()).length);
for (const u of ['/make/', '/connect/', '/examples/jump-feel/', '/examples/team-review/', '/nothing-here']) { const q = await c.newPage(), er = []; q.on('pageerror', (e) => er.push(e.message)); const s = await q.goto(base + u); await wait(1500); await q.screenshot({ path: join(OUT, 'live' + u.replace(/\W+/g, '-') + '.jpg'), type: 'jpeg', quality: 65 }); ok(!er.length && s.status() === (u.includes('nothing') ? 404 : 200), 'live ' + u, [s.status(), ...er]); await q.close(); }
process.exit(0);

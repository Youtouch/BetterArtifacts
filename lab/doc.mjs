import { launch, log, ok, wait, OUT } from './lib.mjs'; import { join } from 'node:path';
const url = 'https://youtouch.github.io/BetterArtifacts/examples/design-doc/';
const run = async (br) => { const b = await launch(br);
  for (const [kind, w, h, touch] of [['desk', 1440, 900, false], ['phone', 390, 780, true], ['small', 320, 640, true]]) {
    const T = (s) => `${br} ${kind}: ${s}`, c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, acceptDownloads: true, deviceScaleFactor: touch ? 2 : 1, ...(br === 'firefox' ? {} : { isMobile: touch }) }), p = await c.newPage(), er = [];
    p.on('pageerror', (e) => er.push(e.message)); p.on('response', (r) => r.status() >= 400 && er.push(r.status() + ' ' + r.url())); const files = []; p.on('download', (x) => files.push(x.suggestedFilename()));
    const shot = (n) => p.screenshot({ path: join(OUT, `${br}-${kind}-${n}.jpg`), type: 'jpeg', quality: 70 }), press = (l) => (touch ? l.tap({ timeout: 4000 }) : l.click({ timeout: 4000 }));
    try {
      const t0 = Date.now(); await p.goto(url); await p.waitForSelector('.rk-doc'); log(T('open after'), Date.now() - t0); await wait(700); await shot('1');
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), T('no wider than the screen'));
      ok(/dash/i.test(await p.locator('.rk-doc').innerText()), T('the text shows'));
      log(T('marks of what changed'), await p.evaluate(() => [document.querySelectorAll('.rk-doc .rk-tadd').length, document.querySelectorAll('.rk-doc .rk-tcut').length]));
      for (let n = 0; n < 3; n++) { const k = p.locator('.rk-coach:not([hidden]) [data-act$="-ok"]:visible').first(); if (await k.isVisible().catch(() => false)) { await press(k); await wait(200); } }
      const audit = await p.evaluate(() => window.ReviewKit.audit?.() || []); ok(!audit.length, T('nothing cut off or covered'), JSON.stringify(audit).slice(0, 500));
      const words = await p.evaluate(() => { const l = [...document.querySelectorAll('.rk-doc p[data-u], .rk-doc [data-u] p, .rk-doc [data-u]')].filter((e) => e.textContent.trim().length > 60); return l.slice(0, 6).map((e) => { const w = document.createTreeWalker(e, 4); let n; while ((n = w.nextNode())) { if (n.parentElement.closest('.rk-tn,.rk-ti,.rk-tcut')) continue; const m = /\b\w{4,}\s\w{2,}\s\w{4,}\b/.exec(n.data); if (m) return m[0]; } return ''; }).filter(Boolean); });
      const uniq = [...new Set(words)]; log(T('words'), uniq);
      const select = async (wd) => { const q = await p.evaluate((wd) => { const w = document.createTreeWalker(document.querySelector('.rk-doc'), 4); let n; while ((n = w.nextNode())) { const i = n.data.indexOf(wd); if (i < 0) continue; const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + wd.length); n.parentElement.scrollIntoView({ block: 'center' }); const l = [...r.getClientRects()], a = l[0], z = l[l.length - 1]; return { x: a.left + 1, y: a.top + a.height / 2, x2: z.right - .5, y2: z.top + z.height / 2 }; } }, wd);
        if (touch) await p.evaluate((wd) => { const w = document.createTreeWalker(document.querySelector('.rk-doc'), 4); let n; while ((n = w.nextNode())) { const i = n.data.indexOf(wd); if (i < 0) continue; const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + wd.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return; } }, wd);
        else { await p.mouse.move(q.x, q.y); await p.mouse.down(); await p.mouse.move((q.x + q.x2) / 2, q.y2, { steps: 3 }); await p.mouse.move(q.x2, q.y2, { steps: 3 }); await p.mouse.up(); } await wait(450); };
      const inside = async (sel, what) => { const r = await p.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: innerWidth, h: innerHeight }; }, sel); ok(r && r.r > r.l && r.l >= -1 && r.r <= r.w + 1 && r.t >= -1 && r.b <= r.h + 1, T(what), JSON.stringify(r)); };
      const act = (k) => press(p.locator(`[data-tact="${k}"]:visible`).first()), type = async (s) => { await p.waitForSelector('.rk-tpop:not([hidden]) textarea', { timeout: 3000 }); await wait(100); await p.keyboard.type(s); };
      const did = [];
      for (const [i, a] of ['strike', 'replace', 'comment', 'insert', 'keep'].entries()) { if (!uniq[i]) break; await select(uniq[i]); if (!i) { await inside('.rk-tsel', 'the bar of actions is on the screen'); await shot('2-bar'); } await act(a); if (['replace', 'comment', 'insert'].includes(a)) { await type('visit ' + a); if (a === 'replace') { await inside('.rk-tpop', 'the box to type in is on the screen'); await shot('3-box'); } await p.keyboard.press('Enter'); } await wait(250); did.push([a, uniq[i]]); }
      await shot('4-marked'); let d = await p.evaluate(() => window.ReviewKit.digest());
      for (const [a, w] of did) ok(d.includes(w) && (a === 'strike' || a === 'keep' || d.includes('visit ' + a)), T(`${a} is in the feedback`), d.slice(0, 900));
      await press(p.locator('[data-tresult="1"]:visible').first()); await wait(300); const read = await p.locator('.rk-doc').innerText(); if (did[1]) ok(read.includes('visit replace') && !read.includes(did[0][1]), T('reads with the edits in')); await shot('5-result'); await press(p.locator('[data-tresult=""]:visible').first()); await wait(200);
      if (touch) { const g = p.locator('.rk-peekq:visible, .rk-grip:visible').first(); if (await g.isVisible()) await press(g); await wait(400); await shot('6-panel'); }
      await press(p.locator('.rk-send:visible, [data-act="send"]:visible').first()); await wait(1000); await shot('7-sent'); log(T('files saved'), files); ok(files.length > 0 || await p.locator('.rk-sentcard, .rk-dialog').count() > 0, T('Send hands it over'));
      await p.reload(); await p.waitForSelector('.rk-doc'); await wait(800); d = await p.evaluate(() => window.ReviewKit.digest()); ok(did.every(([, w]) => d.includes(w)), T('kept after a reload'), d.slice(0, 300));
      if (!touch) { await p.keyboard.press('Escape'); await p.keyboard.press('j'); await p.keyboard.press('j'); await p.keyboard.press('c'); await wait(300); ok(await p.locator('.rk-tpop:not([hidden]) textarea').isVisible().catch(() => false), T('by keyboard alone: next paragraph, comment')); await shot('8-keys'); }
    } catch (e) { ok(false, T('stopped'), e.message.split('\n').slice(0, 3).join(' ')); await shot('broke').catch(() => {}); }
    ok(!er.length, T('no errors'), [...new Set(er)].slice(0, 5).join(' | ')); await c.close();
  } await b.close(); };
for (const x of ['chrome', 'firefox', 'webkit']) await run(x);
process.exit(0);

import { launch, log, ok, wait, OUT } from './lib.mjs'; import { join } from 'node:path';
const base = 'https://youtouch.github.io/BetterArtifacts';
const pages = ['/audio/', '/examples/vault-09/', '/examples/music-loop/', '/examples/unity-hud/', '/examples/web-checkout/', '/examples/torch-vfx/', '/examples/color-grade/', '/examples/dash-clips/', '/make/', '/connect/'];
const wide = () => { const w = innerWidth; if (document.documentElement.scrollWidth <= w + 1) return ''; return document.documentElement.scrollWidth + '>' + w; };
for (const br of ['chrome', 'firefox', 'webkit']) {
  const b = await launch(br);
  for (const [kind, o] of [['desk', { viewport: { width: 1366, height: 820 } }], ['phone', { viewport: { width: 390, height: 780 }, hasTouch: true, ...(br === 'firefox' ? {} : { isMobile: true }) }]]) {
    for (const u of pages) {
      const ctx = await b.newContext(o), p = await ctx.newPage(), er = []; let kb = 0;
      p.on('pageerror', (e) => er.push(e.message)); p.on('console', (m) => m.type() === 'error' && er.push('console: ' + m.text().slice(0, 160)));
      p.on('requestfailed', (r) => er.push('failed ' + r.url().slice(-60))); p.on('response', async (r) => { if (r.status() >= 400) er.push(r.status() + ' ' + r.url().slice(-60)); try { kb += (await r.body()).length / 1024; } catch {} });
      const t = Date.now();
      try {
        const r = await p.goto(base + u, { waitUntil: 'load', timeout: 40000 }); const loaded = Date.now() - t; await wait(1500);
        if (u.includes('vault')) {
          for (const id of ['play', 'loop', 'flip', 'mono', 'ear']) { const e = p.locator('#' + id); if (await e.isVisible() && await e.isEnabled()) { await e.click({ timeout: 4000 }); await wait(500); } else log(br, kind, 'vault', id, 'not to be pressed'); }
          log(br, kind, 'vault clock', await p.evaluate(() => document.querySelector('#clock')?.textContent), '| msg', await p.evaluate(() => document.querySelector('#msg')?.textContent));
        }
        ok(r.status() === 200 && !er.length, `${br} ${kind} ${u}: opens, ${loaded} ms, ${Math.round(kb)} KB, title "${await p.title()}"`, er.slice(0, 4).join(' | ')); const w = await p.evaluate(wide); ok(!w, `${br} ${kind} ${u}: nothing wider than the screen`, w);
        if (br !== 'firefox' && /audio|vault/.test(u)) await p.screenshot({ path: join(OUT, `${br}-${kind}-${u.replace(/\W+/g, '')}.png`) });
      } catch (e) { ok(false, `${br} ${kind} ${u}`, e.message.split('\n')[0] + ' ' + er.join(' | ')); }
      await ctx.close();
    }
  }
  await b.close();
}
process.exit(0);

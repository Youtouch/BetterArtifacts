// A live page at several widths, done by hand: its own @media rules at each, the edge dragged, all widths beside each
// other, a note that keeps its width, and the checkout example's page given widths. Called by check.mjs.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const css = `.shop{font:16px/1.5 Arial,sans-serif;color:#1d2330;background:#fff;min-height:100vh;box-sizing:border-box}.shop header{display:flex;align-items:center;gap:20px;padding:14px 24px;background:#1d2330;color:#fff}.shop nav{display:flex;gap:18px;margin-left:auto}.shop .menu{display:none;margin-left:auto}
.hero{padding:7vw 24px;background:#eef1fb;text-align:center}.hero h1{font-size:clamp(28px,5vw,56px);line-height:1.15;margin:0 0 8px}.cards{display:grid;grid-template-columns:repeat(var(--cols),1fr);gap:16px;padding:24px}.card{border:1px solid #cfd5e1;border-radius:10px;padding:16px}.card i{display:block;height:120px;border-radius:6px;background:var(--accent);opacity:.85;margin-bottom:10px}.card p{margin:4px 0 0}.btn{display:inline-block;background:var(--accent);color:#fff;padding:10px 18px;border-radius:8px;font-weight:700}
@media (max-width: 900px){.cards{grid-template-columns:repeat(2,1fr)}}
@media screen and (max-width: 37.5em){.shop nav{display:none}.shop .menu{display:block}.cards{grid-template-columns:1fr;padding:16px}.hero{padding:40px 16px}}`;
const html = `<div class="shop"><header data-part="bar"><b>Harbor Coffee</b><nav><span>Shop</span><span>Beans</span><span>About</span><span>Cart</span></nav><span class="menu">Menu</span></header><section class="hero" data-part="hero"><h1>Roasted on the pier</h1><p>Small batches, sent the same day.</p><span class="btn" data-part="buy">Shop the beans</span></section><div class="cards">${['Morning', 'Harbor', 'Night', 'Decaf'].map((n) => `<div class="card" data-part="card-${n.toLowerCase()}"><i></i><b>${n}</b><p>Chocolate, orange, a long finish.</p></div>`).join('')}</div></div>`;
export function widthPages(dir) {
  const live = (c) => `<!doctype html><meta name="viewport" content="width=device-width"><title>Shop</title><style>body{margin:0;font:18px Arial}header{background:${c};color:#fff;padding:20px;height:40vh}nav{float:right}@media(max-width:600px){nav{display:none}header{background:#0b7285}}</style><header><nav>Shop, Beans, Cart</nav><h1>Harbor Coffee</h1></header><p>Small batches.</p><div style="height:1600px"></div>`;
  const page = (name, spec, files = {}) => {
    const at = join(dir, name); mkdirSync(at, { recursive: true });
    writeFileSync(join(at, 'review.json'), JSON.stringify(spec));
    for (const [f, text] of Object.entries(files)) writeFileSync(join(at, f), text);
    execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(at, 'review.json'), join(at, 'out')], { stdio: 'pipe' });
    return pathToFileURL(join(at, 'out', 'index.html')).href;
  };
  const dirCo = join(root, 'examples/web-checkout');
  const co = JSON.parse(readFileSync(join(dirCo, 'review.json'), 'utf8'));
  const photos = Object.fromEntries(readdirSync(dirCo).filter(f => f.startsWith('lamp-') && f.endsWith('.webp')).map(f => [f, readFileSync(join(dirCo, f))]));
  // The example positions desktop and phone side by side. Give the single panel its own responsive layout.
  co.css += '\n[data-part=desktop]{inset:0;width:auto;height:auto}@media(max-width:600px){.co .side{display:none}.co .form{padding:16px}.co{font-size:15px}}';
  return {
    shop: page('widths-shop', { format: 'betterartifacts.review/1.3', review: 'widths-shop', round: 1, title: 'Coffee shop front page', question: 'Which front page works at every size?', view: 'side', widths: [390, 768, 1280], tokens: { cols: '2..4 =4 ?Cards in a row', accent: 'color =#3b5bdb ?Main color' }, css, panels: [{ html }], options: [{ id: 'today', label: 'Today', summary: 'Four in a row.' }, { id: 'a', label: 'Three wide', summary: 'Fewer, larger cards.', tokens: { cols: 3, accent: '#0b7285' } }] }),
    checkout: page('widths-checkout', { ...co, format: 'betterartifacts.review/1.3', review: 'widths-checkout', view: 'single', widths: [{ name: 'Phone', width: 390, height: 700 }, { name: 'Laptop', width: 1100, height: 700 }], panels: [{ ...co.panels[0], span: undefined, rows: undefined, title: 'Checkout' }] }, photos),
    live: page('widths-live', { format: 'betterartifacts.review/1.3', review: 'widths-live', round: 1, title: 'Front page, live', question: 'Which page works at every size?', view: 'single', widths: [390, 1280], tokens: { page: 'page =one.html' }, panels: [{ page: '{page}', part: 'web-page' }], options: [{ id: 'today', label: 'One', summary: 'As it is.' }, { id: 'a', label: 'Two', summary: 'In pink.', tokens: { page: 'two.html' } }] }, { 'one.html': live('#3b5bdb'), 'two.html': live('#c2255c') }),
  };
}

export async function widthReview(t, kind, url, size) {
  const row = { page: `widths-${kind}`, size: size.name, flow: 'widths', errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await t.open(url, size);
  const want = (ok, what) => { if (!ok) row.errors.push(`widths-${kind} ${size.name}: ${what}`); };
  const S = (f, a) => page.evaluate(f, a), name = (n) => `widths-${kind}-${size.name}-${n}`;
  const laid = () => S(() => { const st = [...document.querySelectorAll('.rk-stage')].at(-1), v = st.parentElement.getBoundingClientRect(), r = st.getBoundingClientRect(), q = (s) => st.querySelector(s), k = window.ReviewKit.state;
    return { width: k.width, stage: st.offsetWidth, high: st.offsetHeight, page: st.querySelector('.rk-p-body > *').offsetWidth, frame: q('iframe') ? [q('iframe').offsetWidth, q('iframe').offsetHeight - st.offsetHeight, q('[data-block="page"]')._w.f] : null, top: Math.round(r.top - v.top), cols: q('.cards') ? getComputedStyle(q('.cards')).gridTemplateColumns.split(' ').length : 0, nav: q('nav') ? getComputedStyle(q('nav')).display : '', h1: q('h1') ? getComputedStyle(q('h1')).fontSize : '', cut: q('.rk-p-body').scrollHeight - st.offsetHeight }; });
  const go = async (w) => { await t.tap(page, `.rk-widths [data-width="${w}"]`, row); await t.wait(400); return laid(); };
  try {
    await t.ready(page); await t.wait(800);
    for (let n = 0; n < 3 && await page.$('.rk-coach:not([hidden]) .rk-primary'); n++) { await t.tap(page, '.rk-coach:not([hidden]) .rk-primary', row); await t.wait(200); }
    const a = await laid();
    want(a.width === 390 && a.stage === 390 && a.page === 390 && a.cut <= 0 && a.top >= 0 && a.top < 40, `the phone width is not laid out 390 px wide from its top (${JSON.stringify(a)})`);
    await t.shot(page, name('phone'));
    if (kind === 'shop') {
      want(a.cols === 1 && a.nav === 'none' && a.h1 === '28px', `the page's phone rules are not on at 390 (${JSON.stringify(a)})`);
      const b = await go(768); await t.shot(page, name('tablet'));
      want(b.stage === 768 && b.page === 768 && b.cols === 2 && b.nav === 'flex' && Math.abs(parseFloat(b.h1) - 38.4) < 0.1, `the tablet layout is wrong (${JSON.stringify(b)})`);
      const c = await go(1280); await t.shot(page, name('desktop'));
      want(c.stage === 1280 && c.cols === 3 && c.h1 === '56px', `the desktop layout is wrong (${JSON.stringify(c)})`);
      row.auditAfterTips.push(...((await t.audit(page)) || []));
      await go(768);
      if (!size.mobile) { // the edge, by hand: narrower than 600, where the phone rules begin
        await t.tap(page, '[data-view="single"]', row); await t.wait(400);
        const e = await S(() => { const r = document.querySelector('.rk-edge').getBoundingClientRect(), st = document.querySelector('.rk-stage'); return { x: r.x + r.width / 2, y: r.y + r.height / 2, s: +st.dataset.scale }; });
        await page.mouse.move(e.x, e.y); await page.mouse.down(); await page.mouse.move(e.x - 40, e.y, { steps: 4 }); await page.mouse.move(e.x - 100 * e.s, e.y, { steps: 6 }); await t.wait(150);
        const d = await laid(); await t.shot(page, name('edge')); await page.mouse.up(); await t.wait(400);
        const f = await laid();
        want(Math.abs(d.width - 568) <= 3 && d.stage === d.width && d.cols === 1 && d.nav === 'none', `the dragged edge gave ${JSON.stringify(d)}`);
        want(f.width === d.width && f.cols === 1 && f.top >= 0 && f.top < 40, `after the drag it is ${JSON.stringify(f)}`);
      }
      await go(390); // a note at this width, on what is under it, and gone at the others
      await t.tap(page, '[data-tool="pin"]', row); await t.wait(300);
      const b1 = await S(() => { const r = [...document.querySelectorAll('.rk-screen .btn')].at(-1).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      if (size.mobile && t.browserName !== 'firefox') await page.touchscreen.tap(...b1); else await page.mouse.click(...b1);
      await page.waitForSelector('.rk-pop:not([hidden]) textarea', { timeout: 3000 });
      await page.type('.rk-pop:not([hidden]) textarea', 'bigger here'); await page.keyboard.press('Enter'); await t.wait(200);
      await t.tap(page, '[data-tool="look"]', row); await t.wait(200);
      await t.shot(page, name('note'));
      const marks = () => S(() => document.querySelectorAll('.rk-marks .rk-mark').length);
      want(await marks() === 1, 'the note does not show where it was made');
      await go(1280);
      want(await marks() === 0, 'the note shows at another width');
      row.digest = await S(() => window.ReviewKit.digest());
      want(/1\. dislike pin \[buy\] "bigger here" \[at 390 px, Phone, \d+ px down\]/.test(row.digest), 'the digest does not say the width: ' + row.digest);
      await t.tap(page, '[data-act="all-widths"]', row); await t.wait(500);
      const all = await S(() => [...document.querySelectorAll('.rk-frame')].map((f) => { const s = f.querySelector('.rk-stage'), r = f.getBoundingClientRect(); return { w: s.offsetWidth, cols: getComputedStyle(s.querySelector('.cards')).gridTemplateColumns.split(' ').length, marks: f.querySelectorAll('.rk-mark').length, scale: +(+s.dataset.scale).toFixed(2), top: Math.round(r.top), bottom: Math.round(r.bottom) }; }));
      want(all.map((x) => `${x.w}:${x.cols}:${x.marks}`).join() === '390:1:1,768:2:0,1280:3:0', `all widths: ${JSON.stringify(all)}`);
      if (size.mobile) want(all.every((x, i) => !i || x.top >= all[i - 1].bottom), `the widths lie over each other: ${JSON.stringify(all)}`);
      else want(all.every((x) => Math.abs(x.scale - all[0].scale) < 0.03), `the widths are not at one scale: ${JSON.stringify(all)}`);
      await t.shot(page, name('all'));
      row.auditAfterTips.push(...((await t.audit(page)) || []));
      if (!size.mobile) {
        const p = await S(() => { const r = document.querySelector('.rk-frame[data-width="768"] .rk-vp').getBoundingClientRect(); return [r.x + r.width / 2, r.y + 60]; });
        await page.mouse.click(...p); await t.wait(400);
        want((await laid()).width === 768, 'a press on one width did not go there');
        await t.tap(page, '[data-view="grid"]', row); await t.wait(500); await t.shot(page, name('grid'));
        const files = await S(async () => { const { files, failed } = await window.ReviewKit.pictures(); return { n: files.length, failed, name: files[0]?.name }; });
        want(files.n === 1 && !files.failed, `pictures with notes: ${JSON.stringify(files)}`);
        await page.reload({ waitUntil: 'load' }); await t.ready(page); await t.wait(500);
        want((await laid()).width === 768, 'the width is gone after a reload');
      }
    } else if (kind === 'live') { // a whole page in its own frame: the frame is what gets the width
      want(a.frame?.join() === '390,0,1', `the live page's frame at 390: ${JSON.stringify(a.frame)}`);
      const b = await go(1280); await t.shot(page, name('desktop'));
      want(b.frame?.join() === '1280,0,1', `the live page's frame at 1280: ${JSON.stringify(b.frame)}`);
      await t.tap(page, '[data-act="all-widths"]', row); await t.wait(900); await t.shot(page, name('all'));
      const all = await S(() => [...document.querySelectorAll('.rk-frame iframe')].map((f) => f.offsetWidth).join());
      want(all === '390,1280', `all widths of a live page: ${all}`);
      row.auditAfterTips.push(...((await t.audit(page)) || []));
    } else {
      const b = await go(1100); await t.shot(page, name('laptop'));
      want(b.stage === 1100 && b.page === 1100 && b.cut <= 0, `the checkout at 1100 is wrong (${JSON.stringify(b)})`);
      row.auditAfterTips.push(...((await t.audit(page)) || []));
    }
  } catch (e) { row.errors.push('widths stopped: ' + String(e?.message || e).split('\n')[0]); try { await t.shot(page, name('stopped')); } catch {} }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}

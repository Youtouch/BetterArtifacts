// Measuring on the picture, done by hand: a gap between two boxes in two screenshots, live markup, colors and contrast,
// a picture the browser won't let the page read, and what comes back. Called by check.mjs with its own helpers.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { png } from './pages.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
// A 1600 x 900 screenshot: a blue and an orange card `gap` apart, and words in `ink` further down.
const shotOf = (gap, ink) => png(1600, 900, (x, y) => (y < 70 ? [29, 35, 48] : x >= 200 && x < 600 && y >= 200 && y < 440 ? [59, 91, 219] : x >= 600 + gap && x < 1000 + gap && y >= 200 && y < 440 ? [230, 120, 40]
  : y >= 520 && y < 560 && x >= 200 && x < 720 && x % 26 < 14 ? ink : [245, 246, 250]));
let seed = 7; const noise = () => (seed = (seed * 16807) % 2147483647) & 255;
const CARD = '<div class="card"><h4>Sign in</h4><p class="hint">We never share your address.</p><div class="f">Email</div><div class="f">Password</div><div class="btn">Continue</div></div>';
export function measurePages(dir) {
  const page = (name, files, spec) => {
    const at = join(dir, name); mkdirSync(at, { recursive: true });
    for (const [f, b] of Object.entries(files)) writeFileSync(join(at, f), b);
    writeFileSync(join(at, 'review.json'), JSON.stringify({ format: 'betterartifacts.review/1.3', review: name, round: 1, view: 'side', columns: 1, ...spec }));
    execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(at, 'review.json'), join(at, 'out')], { stdio: 'pipe' });
    return pathToFileURL(join(at, 'out', 'index.html')).href;
  };
  const two = (o) => [{ id: 'today', label: 'Design', summary: 'As it was drawn.' }, { id: 'a', label: 'Build', summary: 'As it was built.', tokens: o }];
  return {
    pictures: page('measure-pictures', { 'design.png': shotOf(24, [60, 64, 72]), 'build.png': shotOf(40, [150, 155, 165]) }, { title: 'The page as built', question: 'Does it match the design?', stage: { width: 1280, height: 720 }, tokens: { shot: 'image =design.png' }, panels: [{ image: '{shot}' }], options: two({ shot: 'build.png' }) }),
    layout: page('measure-layout', {}, { title: 'Sign-in form', question: 'Is the spacing right?', stage: { width: 480, height: 400 }, tokens: { gap: 'px 4..40 =16 ?Space above the button', hint: 'color =#5b6270 ?Color of the small print' },
      css: '.card{font:16px/1.4 Arial,sans-serif;color:#1d2330;background:#fff;height:100%;box-sizing:border-box;padding:24px}.card h4{margin:0 0 4px;font-size:22px}.hint{margin:0 0 16px;font-size:14px;color:var(--hint)}.f{border:1px solid #cfd5e1;border-radius:6px;padding:10px;margin:0 0 8px;color:#5b6270}.btn{background:#3b5bdb;color:#fff;border-radius:6px;padding:12px;text-align:center;font-weight:700;margin-top:var(--gap)}', panels: [{ html: CARD }], options: two({ gap: 23, hint: '#9aa1ad' }) }),
    // too heavy to go inside the page: it stays beside it, and a page opened from disk may show it but not read it
    beside: page('measure-beside', { 'big.png': png(1300, 950, () => [noise(), noise(), noise()]) }, { title: 'A picture beside the page', question: 'What is it?', view: 'single', stage: { width: 1300, height: 950 }, tokens: { shot: 'image =big.png' }, panels: [{ image: '{shot}' }], options: two({}) }),
  };
}

export async function measureReview(t, kind, url, size) {
  const row = { page: `measure-${kind}`, size: size.name, flow: 'measuring', errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await t.open(url, size);
  const want = (ok, what) => { if (!ok) row.errors.push(`measure-${kind} ${size.name}: ${what}`); };
  const S = (f, a) => page.evaluate(f, a), read = () => S(() => document.querySelector('.rk-mread').innerText.replace(/\s+/g, ' ').trim());
  const pills = () => S(() => [...document.querySelectorAll('.rk-mm')].map((g) => [...g.querySelectorAll('text')].map((x) => x.textContent).join('|')));
  // a spot in the last option's stage, in stage pixels, as a place on the screen
  const at = (x, y) => S(([u, v]) => { const st = [...document.querySelectorAll('.rk-stage')].at(-1), r = st.getBoundingClientRect(), s = +st.dataset.scale; return [r.left + u * s, r.top + v * s]; }, [x, y]);
  const mid = (sel) => S((q) => { const r = [...document.querySelectorAll(q)].at(-1).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
  const touch = size.mobile && t.browserName !== 'firefox';
  const press = async ([x, y]) => { if (touch) await page.touchscreen.tap(x, y); else { await page.mouse.move(x - 3, y - 2); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up(); } await t.wait(150); };
  const drag = async (a, b, name) => {
    if (touch && !t.isWebkit) { const f = await page.touchscreen.touchStart(...a); for (let i = 1; i <= 8; i++) await f.move(a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8); if (name) { await t.wait(120); await t.shot(page, name); } await f.end(); }
    else { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 8 }); if (name) { await t.wait(120); await t.shot(page, name); } await page.mouse.up(); }
    await t.wait(150);
  };
  const keep = async (words) => { await t.tap(page, '[data-act="meas-keep"]', row); await page.waitForSelector('.rk-pop:not([hidden]) textarea', { timeout: 3000 }); await page.type('.rk-pop:not([hidden]) textarea', words); await page.keyboard.press('Enter'); await t.wait(200); };
  try {
    await t.ready(page); await t.wait(800);
    for (let n = 0; n < 3 && await page.$('.rk-coach:not([hidden]) .rk-primary'); n++) { await t.tap(page, '.rk-coach:not([hidden]) .rk-primary', row); await t.wait(200); }
    await t.tap(page, size.mobile ? '.rk-railview' : '.rk-viewb', row); await t.wait(250);
    await t.shot(page, `measure-${kind}-${size.name}-menu`);
    await t.tap(page, '.rk-fly [data-tool="measure"]', row); await t.wait(400);
    if (kind === 'pictures') {
      const k = 1280 / 1600, y = 300 * k, off = await S(() => { const st = [...document.querySelectorAll('.rk-stage')].at(-1), i = st.querySelector('img'), a = st.getBoundingClientRect(), b = i.getBoundingClientRect(), s = +st.dataset.scale; return { x: (b.left - a.left) / s, y: (b.top - a.top) / s, w: b.width / s, h: b.height / s, fit: getComputedStyle(i).objectFit }; });
      const f = Math.min(off.w / 1600, off.h / 900), ox = off.x + (off.w - 1600 * f) / 2, oy = off.y + (off.h - 900 * f) / 2, own = (x, v) => at(ox + x * f, oy + v * f); // the picture's own pixels
      await drag(await own(597, 320), await own(644, 321), `measure-pictures-${size.name}-drag`);
      const p = await pills();
      want(p.length === 2 && p[0] === '24 px' && p[1] === '40 px', `the gap is not 24 px in the design and 40 px in the build (${JSON.stringify(p)})`);
      await t.shot(page, `measure-pictures-${size.name}-gap`);
      await keep('make this 24');
      await press(await own(1300, 320)); // a flat area, with no drag: the room around it
      const room = await read();
      want(/560 × 830 px/.test(room), `the room around a spot is ${room}`);
      await t.tap(page, '[data-measmode="color"]', row);
      await press(await own(214, 540)); await press(await own(1200, 600));
      const c = await read();
      want(/^2\.5:1/.test(c) && /#969ba5 on #f5f6fa, too low for text/.test(c), `the contrast reads ${c}`);
      await t.shot(page, `measure-pictures-${size.name}-contrast`);
      row.auditAfterTips.push(...((await t.audit(page)) || []));
      await keep('darker');
      row.digest = await S(() => window.ReviewKit.digest());
      want(/1\. change measurement on \[[^\]]+\] "make this 24" \[measured 40 px wide in the picture’s own pixels; today 24 px\]/.test(row.digest), 'the kept length is not in the digest: ' + row.digest);
      want(/2\. change pin .*"darker" \[contrast 2\.5:1 \(#969ba5 on #f5f6fa\), too low for text; today /.test(row.digest), 'the kept contrast is not in the digest: ' + row.digest);
      if (!size.mobile) {
        await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
        await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control'); await t.wait(150);
        want(await S(() => window.ReviewKit.state.marks.length) === 1, 'Undo did not take the last kept one off');
        await t.shot(page, `measure-pictures-${size.name}-kept`);
        await page.reload({ waitUntil: 'load' }); await t.ready(page); await t.wait(500);
        want(await S(() => window.ReviewKit.state.marks[0]?.measure?.px) === 40, 'the measurement is gone after a reload');
        want(/40 px wide/.test(await S(() => window.ReviewKit.summary())), 'the printed summary leaves the measurement out');
        const files = await S(async () => { const { files, failed } = await window.ReviewKit.pictures(); return { n: files.length, failed }; });
        want(files.n === 1 && !files.failed, `pictures with notes: ${JSON.stringify(files)}`);
      }
    } else if (kind === 'layout') {
      await press(await mid('.rk-screen .btn'));
      const own = await read();
      want(/× 4\d(\.\d)? px padding 12, text 16 px/.test(own), `the button reads ${own}`);
      if (!size.mobile) { await page.mouse.move(...(await mid('.rk-screen .f:nth-of-type(2)'))); await t.wait(200); await t.shot(page, `measure-layout-${size.name}-hover`); }
      await press(await mid('.rk-screen .f:nth-of-type(2)'));
      const p = await pills();
      want(p[0] === '16 px' && p[1] === '23 px', `the space above the button is not 16 px and 23 px (${JSON.stringify(p)})`);
      await t.shot(page, `measure-layout-${size.name}-distance`);
      await keep('make this 16');
      await t.tap(page, '[data-measmode="color"]', row);
      const words = await S(() => { const g = document.createRange(); g.selectNodeContents([...document.querySelectorAll('.rk-screen .hint')].at(-1)); const r = g.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      await press(words);
      const c = await read();
      want(/^2\.6:1 #9aa1ad on #ffffff, too low for 14 px text: needs 4\.5:1/.test(c), `the small print reads ${c}`);
      await t.shot(page, `measure-layout-${size.name}-contrast`);
      row.auditAfterTips.push(...((await t.audit(page)) || []));
      await keep('');
      row.digest = await S(() => window.ReviewKit.digest());
      want(/\[measured 23 px between div\.btn "Continue" and div\.f "Password"; today 16 px\]/.test(row.digest), 'the distance is not in the digest: ' + row.digest);
      if (!size.mobile) { // the same number of one option under a wipe, and one page in dark
        await S(() => { document.documentElement.dataset.theme = 'dark'; });
        await t.tap(page, '[data-measmode="length"]', row); await t.tap(page, '[data-view="wipe"]', row); await t.wait(400);
        const b = await mid('.rk-over .btn'); await press([b[0] + 120, b[1]]);
        await t.shot(page, `measure-layout-${size.name}-wipe-dark`);
      }
    } else {
      await drag(await at(300, 400), await at(700, 402));
      want(/^4\d\d px/.test(await read()), `a length on a picture that can't be read is ${await read()}`);
      await t.tap(page, '[data-measmode="color"]', row);
      await press(await at(500, 500));
      const c = await read(), closed = await S(() => { const c2 = document.createElement('canvas'); c2.width = c2.height = 1; const g = c2.getContext('2d'); g.drawImage(document.querySelector('.rk-screen img'), 0, 0); try { g.getImageData(0, 0, 1, 1); return false; } catch { return true; } });
      row.closed = closed;
      want(closed ? /won’t let this page read/.test(c) : /^#[0-9a-f]{6}/.test(c), `a color there says ${c} (the browser ${closed ? 'keeps' : 'gives'} its pixels)`);
      await t.shot(page, `measure-beside-${size.name}-color`);
    }
  } catch (e) { row.errors.push('measuring stopped: ' + String(e?.message || e).split('\n')[0]); try { await t.shot(page, `measure-${kind}-${size.name}-stopped`); } catch {} }
  row.errors.push(...errors.filter((e) => !(row.closed && /tainted/.test(e)))); // WebKit says so in the console; the page says so in its bar
  await ctx.close();
  return row;
}

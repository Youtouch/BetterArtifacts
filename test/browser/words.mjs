// Changing words on the page and pointing at things, by hand: a small page of real text made for the check, and the flow that goes through it.
// Used by check.mjs (page name: words) and by test/words.test.mjs, which boots the same page without a browser.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
export const wordsSpec = {
  review: 'plans', title: 'Plans page', question: 'Which page should we ship?', view: 'single', stage: { width: 960, height: 640 },
  tokens: { cta: 'text =Buy_now @Words :Button', seats: '1..9 =3 @Plan :Seats', style: 'quiet|loud =quiet @Look :Style', accent: 'color =#3b5bdb @Look :Accent' },
  css: '.pl{font:18px/1.4 system-ui,sans-serif;color:#1d2330;background:#fff;height:100%;padding:28px 32px;box-sizing:border-box}.pl h1{font-size:34px;margin:0 0 6px}.pl p{margin:0 0 14px;max-width:620px}.pl .row{display:flex;gap:16px}.pl .card{flex:1;border:1px solid #cfd5e1;border-radius:10px;padding:16px}.pl .card b{display:block;font-size:20px}.pl .more{color:var(--accent);font-size:16px}.pl .btn{display:inline-block;margin-top:18px;background:var(--accent);color:#fff;border-radius:8px;padding:12px 26px;font-weight:600}.pl .tag{display:block;width:92px;overflow:hidden;white-space:nowrap;background:#eef1f8;border-radius:6px;padding:2px 8px;font-size:14px;margin-top:8px}',
  panels: [{ title: 'Page', part: 'plans', html: '<div class="pl"><h1 data-part="headline" data-component="Headline">Plans for evryone</h1><p>Start small. Press <b>Try it</b> to see it work.</p><div class="row"><div class="card" data-part="solo"><b>Solo</b><span>For one person</span><span class="tag">New price</span><span class="more">Learn more</span></div><div class="card" data-part="team" data-src="src/plans/Team.tsx#Team"><b>Team</b><span data-text="{seats} seats"></span><br><span data-text="{style == \'loud\' ? \'The one to get\' : \'Most picked\'}"></span><br><span class="more">Learn more</span></div></div><a class="btn" data-part="buy" data-testid="buy-button" role="button" data-text="{cta}"></a></div>' }],
  options: [{ id: 'today', label: 'Today', summary: 'What ships now.' }, { id: 'a', label: 'Loud', summary: 'A louder team plan.', tokens: { style: 'loud', accent: '#c2255c' } }, { id: 'b', label: 'Green', summary: 'A green button.', tokens: { accent: '#0b7a5a' } }],
};
export function wordsPage(dir, spec = wordsSpec) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'review.json'), JSON.stringify(spec));
  execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(dir, 'review.json'), join(dir, 'out')], { stdio: 'pipe' });
  return join(dir, 'out', 'index.html');
}

// t: what check.mjs gives: { open, ready, tap, touchAt, shot, audit, wait, isWebkit, firefox }
export async function wordsReview(file, size, t) {
  const row = { page: 'words', size: size.name, flow: 'change words', errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await t.open(pathToFileURL(file).href, size);
  const want = (ok, what) => { if (!ok) row.errors.push(`words: ${what}`); };
  const S = (f, a) => page.evaluate(f, a);
  const touch = size.mobile && !t.firefox;
  // the middle of a piece of text on the picture, as the person sees it
  const spot = (words, n = 0) => S(([w, i]) => {
    const all = [], walk = document.createTreeWalker(document.querySelector('.rk-stage:not(.rk-under) .rk-screen'), 4);
    while (walk.nextNode()) if (walk.currentNode.data.trim() === w) { const r = document.createRange(); r.selectNodeContents(walk.currentNode); const b = r.getBoundingClientRect(); if (b.width) all.push({ x: b.x + b.width / 2, y: b.y + b.height / 2, h: b.height }); }
    return all[i] || null;
  }, [words, n]);
  const press = async (words, n) => { const p = await spot(words, n); if (!p) throw new Error(`"${words}" is not on the picture`); if (touch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y); await t.wait(250); };
  const box = '.rk-reword:not([hidden]) textarea', clear = () => S((s) => document.querySelector(s).select(), box);
  const say = async (words) => { await page.waitForSelector(box, { timeout: 3000 }); await clear(); await page.keyboard.type(words); await t.wait(120); };
  try {
    await t.ready(page);
    await t.wait(700);
    for (let n = 0; n < 3 && await page.$('.rk-coach:not([hidden]) .rk-primary'); n++) { await t.tap(page, '.rk-coach:not([hidden]) .rk-primary', row); await t.wait(200); }
    await t.tap(page, '[data-act="draw"]', row); await t.wait(200);
    await t.tap(page, '.rk-marking [data-tool="words"]', row); await t.wait(250);
    await t.shot(page, `words-${size.name}-tool`);
    await press('Plans for evryone');
    await say('Plans for everyone, and for every team');
    await t.shot(page, `words-${size.name}-typing`);
    const seen = await spot('Plans for everyone, and for every team');
    want(!!seen, 'the page does not show the new words while typing');
    const at = await S(() => { const f = document.querySelector('.rk-reword').getBoundingClientRect(); return { top: f.top, bottom: f.bottom, right: f.right, w: innerWidth, h: innerHeight }; });
    want(at.right <= at.w && at.bottom <= at.h + 1 && at.top >= 0, `the box is off the screen (${JSON.stringify(at)})`);
    want(seen && (seen.y + seen.h / 2 < at.top || seen.y - seen.h / 2 > at.bottom), 'the box covers the words');
    row.auditAfterTips.push(...((await t.audit(page)) || []));
    await t.tap(page, '.rk-reword [data-w="was"]', row); await t.wait(100);
    want(!!(await spot('Plans for evryone')), 'Show the original does not show it');
    await t.tap(page, '.rk-reword [data-w="was"]', row);
    await t.tap(page, '.rk-reword .rk-btn:not([data-w])', row); await t.wait(200);
    await press('New price');
    await say('New price for everybody');
    want(/Too long/.test(await S(() => document.querySelector('.rk-rwfit').textContent)), `cut off words are not told: ${await S(() => document.querySelector('.rk-rwfit').textContent)}`);
    await page.keyboard.press('Escape'); await t.wait(150);
    want(!!(await spot('New price')), 'Esc did not put the words back');
    await press('Learn more', 1);
    await say('See what is in it');
    await t.tap(page, '.rk-reword label:has([data-w="everywhere"])', row); await t.wait(150);
    await t.tap(page, '.rk-reword label:has([data-w="all"])', row); await t.wait(150);
    await t.shot(page, `words-${size.name}-everywhere`);
    await page.keyboard.press('Enter'); await t.wait(200);
    const twice = [await spot('See what is in it'), await spot('See what is in it', 1)];
    want(twice.every(Boolean), 'everywhere it says this: only one changed');
    await press('Try it'); // a piece of a line: the agent gets the whole line with it
    await say('Give it a go'); await page.keyboard.press('Enter'); await t.wait(150);
    await press('Buy now');
    await say('Pay $24');
    await t.shot(page, `words-${size.name}-value`);
    await page.keyboard.press('Enter'); await t.wait(200);
    await press('3 seats'); // worked out: it says so and opens nothing
    want(await S(() => document.querySelector('.rk-reword').hidden && /Seats/.test(document.querySelector('.rk-toast').textContent)), 'words worked out from a value: nothing says so');
    if (!size.mobile) { // double click while looking
      await page.keyboard.press('h');
      const p = await spot('Solo');
      if (t.isWebkit) await page.mouse.dblclick(p.x, p.y); else await page.mouse.click(p.x, p.y, { count: 2 });
      await t.wait(200);
      await say('Just me'); await page.keyboard.press('Enter'); await t.wait(200);
      want(!!(await spot('Just me')), 'a double click while looking did not open the box');
      await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control'); await t.wait(300);
      want(!!(await spot('Solo')), 'undo did not take the words back');
    } else await t.tap(page, '[data-tool="look"]', row);
    // a note on the button: with a mouse, what is under it is outlined first; the agent gets the element
    await t.tap(page, '[data-tool="pin"]', row); await t.wait(200);
    const b = await spot('Pay $24');
    if (!size.mobile) {
      await page.mouse.move(b.x - 6, b.y); await page.mouse.move(b.x, b.y); await t.wait(150);
      want(/Button\s+\d+ × \d+/.test(await S(() => document.querySelector('.rk-elhov')?.textContent || '')), 'nothing shows what the pointer is on');
      await t.shot(page, `words-${size.name}-point`);
    }
    if (touch) await page.touchscreen.tap(b.x, b.y); else await page.mouse.click(b.x, b.y);
    await page.waitForSelector('.rk-pop:not(.rk-reword):not([hidden]) textarea', { timeout: 3000 });
    await t.wait(200); await t.shot(page, `words-${size.name}-note`);
    await page.keyboard.type('bigger'); await page.keyboard.press('Enter'); await t.wait(200);
    await t.tap(page, '[data-tool="look"]', row);
    await t.wait(300);
    await t.tap(page, '[data-panel="feedback"]', row); await t.wait(300);
    await S(() => document.querySelector('.rk-markssec')?.scrollIntoView({ block: 'start' })); await t.wait(200);
    await t.shot(page, `words-${size.name}-list`);
    row.auditAfterTips.push(...((await t.audit(page)) || []));
    row.digest = await S(() => window.ReviewKit.digest());
    want(/1\. change words \[headline\] "Plans for evryone" → "Plans for everyone, and for every team"/.test(row.digest), `the headline is not in the digest:\n${row.digest}`);
    want(/2\. change words \[team\] "Learn more" → "See what is in it" everywhere it says this .*\[the same note also on today "Today", b "Green"\]/.test(row.digest), 'the repeated words are not in the digest');
    want(/3\. change words \[plans\] "Try it" → "Give it a go" \(in "Start small\. Press Try it to see it work\."\)/.test(row.digest), 'the piece of a line does not say its line');
    want(/4\. \w+ pin \[buy\] "bigger"\n     on <\[data-testid="buy-button"\] "Pay \$24"> \d+×\d+, 18px #ffffff on #c2255c, padding 12 26/.test(row.digest), `the note does not say its element:\n${row.digest}`);
    want(/cta Buy now→Pay \$24/.test(row.digest), 'the button is not a changed value');
    await page.reload({ waitUntil: 'load' }); await t.ready(page); await t.wait(600);
    want(!!(await spot('Plans for everyone, and for every team')), 'the words are gone after a reload');
    if (!size.mobile) { await page.keyboard.press('g'); await t.wait(500); await t.shot(page, `words-${size.name}-all`); }
  } catch (e) { row.errors.push('words stopped: ' + String(e?.message || e).split('\n')[0]); try { await t.shot(page, `words-${size.name}-stopped`); } catch {} }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}

// A text review by hand: words selected with the mouse, or by tap and with the phone's own selection, then commented on, struck, replaced, added to and
// kept, and read with the edits in. Used by check.mjs (page name: text). test/text-review.test.mjs checks what comes back in more detail.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const DASH = `# Dash: how it should feel

Draft 2, for the movement team. Everything here can still change.

## What the player gets

The dash moves the player **4.5 metres** in 180 ms. It costs 25 stamina and can be used in the air once. It feels very fast and extremely responsive to the player at all times.

- Works from idle, run and jump
- Cancels the recovery of light attacks
- Does not cancel heavy attacks
- Leaves a short trail, see [the trail notes](trail.md)

## Numbers

| Value | Today | Proposed |
|---|---:|---:|
| Distance | 4 m | 4.5 m |
| Cooldown | 0.9 s | 0.6 s |

> Playtesters asked for a shorter cooldown in 9 of 12 sessions.

## How it is triggered

1. Press the dash button
2. Direction comes from the left stick

\`\`\`json
{ "dash": { "distance": 4.5, "time": 0.18 }, "cooldown": 0.6, "stamina": 25, "inAir": 1, "cancels": ["light"] }
\`\`\`
`;
/** Round 2 of two files, so that what changed and the row of files are on the page. */
export function textPage(dir) {
  mkdirSync(join(dir, 'docs'), { recursive: true }); mkdirSync(join(dir, 'text.r1'), { recursive: true });
  writeFileSync(join(dir, 'docs/dash.md'), DASH); writeFileSync(join(dir, 'docs/trail.md'), '# Trail\n\nA short trail of light behind the player.\n');
  writeFileSync(join(dir, 'text.r1/dash.md'), DASH.replace('4.5 metres', '4 metres').replace('- Cancels the recovery of light attacks\n', ''));
  writeFileSync(join(dir, 'review.json'), JSON.stringify({ review: 'dash-spec', round: 2, title: 'Dash spec', question: 'Is this ready to build? Mark what should change.', search: 'A design document to mark up.', text: ['docs/dash.md', 'docs/trail.md'] }));
  execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(dir, 'review.json'), join(dir, 'out')], { stdio: 'pipe', cwd: dir });
  return join(dir, 'out', 'index.html');
}

// t: what check.mjs gives: { open, ready, tap, shot, audit, wait, isWebkit, firefox }
export async function textReview(file, size, t) {
  const row = { page: 'text', size: size.name, flow: 'review a text', errors: [], audit: [], auditAfterTips: [], covered: [] };
  const { ctx, page, errors } = await t.open(pathToFileURL(file).href, size);
  const want = (ok, what) => { if (!ok) row.errors.push(`text: ${what}`); };
  const S = (f, a) => page.evaluate(f, a), touch = size.mobile && !t.firefox;
  // where some words are on the screen, once they are in sight: their first and last letters
  const spot = (words) => S((w) => {
    const ns = []; let all = ''; const walk = document.createTreeWalker(document.querySelector('.rk-doc'), 4);
    while (walk.nextNode()) { const n = walk.currentNode; if (n.parentElement.closest('.rk-tn,.rk-ti,.rk-tcut')) continue; ns.push([n, all.length]); all += n.data; }
    const i = all.indexOf(w); if (i < 0) return null;
    const at = (p, end) => { const [n, s] = [...ns].reverse().find((x) => (end ? x[1] < p : x[1] <= p)); return [n, p - s]; }, r = document.createRange();
    r.setStart(...at(i)); r.setEnd(...at(i + w.length, true)); r.startContainer.parentElement.scrollIntoView({ block: 'center' });
    const l = [...r.getClientRects()].filter((x) => x.width > 0), a = l[0], z = l[l.length - 1];
    return { x: a.left + 1, y: a.top + a.height / 2, x2: z.right - 0.5, y2: z.top + z.height / 2 };
  }, words);
  const select = async (words) => {
    const p = await spot(words); if (!p) throw new Error(`"${words}" is not on the page`);
    if (touch) await S((w) => { const all = [...document.querySelectorAll('.rk-doc .rk-m')].find((e) => e.textContent.includes(w)), n = all.firstChild, i = n.data.indexOf(w), r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, words); // what a long press and the two handles leave
    else { await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move((p.x + p.x2) / 2, p.y2, { steps: 3 }); await page.mouse.move(p.x2, p.y2, { steps: 3 }); await page.mouse.up(); }
    await t.wait(450);
  };
  const act = (k) => t.tap(page, `[data-tact="${k}"]`, row), type = async (words) => { await page.waitForSelector('.rk-tpop:not([hidden]) textarea', { timeout: 3000 }); await t.wait(100); await page.keyboard.type(words); };
  try {
    await t.ready(page); await t.wait(600);
    for (let n = 0; n < 3 && await page.$('.rk-coach:not([hidden]) .rk-primary'); n++) { await t.tap(page, '.rk-coach:not([hidden]) .rk-primary', row); await t.wait(200); }
    row.auditAfterTips.push(...((await t.audit(page)) || []));
    await t.shot(page, `text-${size.name}-open`);
    want(await S(() => document.querySelector('.rk-doc .rk-tadd')?.textContent === '4.5' && document.querySelectorAll('.rk-doc .rk-tcut').length === 1), 'what changed since round 1 is not marked');
    await select('extremely responsive');
    await t.shot(page, `text-${size.name}-bar`);
    const bar = await S(() => { const b = document.querySelector('.rk-tsel').getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: innerWidth, h: innerHeight }; });
    want(bar.r > bar.l && bar.l >= 0 && bar.r <= bar.w && bar.t >= 0 && bar.b <= bar.h, `the bar is off the screen (${JSON.stringify(bar)})`);
    await act('strike'); await t.wait(200);
    await select('25 stamina'); await act('replace'); await type('20 stamina');
    await t.shot(page, `text-${size.name}-replace`);
    const box = await S(() => { const b = document.querySelector('.rk-tpop').getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: innerWidth, h: innerHeight }; });
    want(box.l >= 0 && box.r <= box.w && box.t >= 0 && box.b <= box.h + 1, `the box is off the screen (${JSON.stringify(box)})`);
    await page.keyboard.press('Enter'); await t.wait(250);
    await select('in the air once'); await act('comment'); await type('Once per jump, or until landing?'); await page.keyboard.press('Enter'); await t.wait(250);
    await select('Leaves a short trail'); await act('insert'); await type('of light'); await page.keyboard.press('Enter'); await t.wait(250);
    await select('Playtesters asked'); await act('keep'); await t.wait(250);
    // a whole bullet: a tap on a phone, its line number with a mouse
    const li = await S(() => { const e = [...document.querySelectorAll('.rk-doc [data-u]')].find((x) => x.textContent.startsWith('Does not cancel')); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(), d = document.querySelector('.rk-doc').getBoundingClientRect(); return { x: b.left + 40, y: b.top + b.height / 2, num: d.left + (innerWidth < 700 ? 14 : 38) }; });
    if (touch) await page.touchscreen.tap(li.x, li.y); else { await page.mouse.move(li.num, li.y); await t.wait(150); await page.mouse.click(li.num, li.y); } // the + comes up under the pointer: a hand rests there before it presses
    await t.wait(350); await act('strike'); await t.wait(250);
    // every button of the text's own bar is in sight, with nothing to scroll sideways for
    const out = await S(() => { const bar = document.querySelector('.rk-tbar'); return [...bar.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return r.left < 0 || r.right > innerWidth + 0.5 || !b.contains(document.elementFromPoint(x, y)); }).map((b) => b.textContent.trim() || b.title).concat(bar.scrollWidth > bar.clientWidth + 1 ? ['the bar scrolls sideways'] : []); });
    want(!out.length, `the bar of the text has buttons out of sight: ${out.join(', ')}`);
    await t.tap(page, '[data-tresult="1"]', row); await t.wait(250);
    const read = await S(() => document.querySelector('.rk-doc').textContent);
    want(read.includes('It costs 20 stamina and') && read.includes('very fast and to the player') && read.includes('a short trail of light, see') && !read.includes('heavy attacks'), `with the edits in it reads:\n${read.slice(0, 700)}`);
    await t.shot(page, `text-${size.name}-edited`);
    await t.tap(page, '[data-tresult=""]', row); await t.wait(200);
    await t.tap(page, '.rk-screens [data-screenpick]:not([aria-pressed="true"])', row); await t.wait(300);
    want(await S(() => /^Trail/.test(document.querySelector('.rk-doc').textContent)), 'the second file does not open');
    if (size.mobile) await t.tap(page, '.rk-grip', row); else await t.tap(page, '[data-panel="feedback"]', row);
    await t.wait(450); await t.shot(page, `text-${size.name}-list`);
    row.auditAfterTips.push(...((await t.audit(page)) || []));
    row.digest = await S(() => window.ReviewKit.digest());
    for (const line of ['TEXT docs/dash.md: 4 edits to write in, 2 notes', '1. docs/dash.md L7 take out "extremely responsive"', '2. docs/dash.md L7 "25 stamina" → "20 stamina"', '3. docs/dash.md L7 change on "in the air once": "Once per jump, or until landing?"', '4. docs/dash.md L12 after "Leaves a short trail" add "of light"', '5. docs/dash.md L21 like on "Playtesters asked"', '6. docs/dash.md L11 take out "'])
      want(row.digest.includes(line), `not in the digest: ${line}\n${row.digest}`);
    await page.reload({ waitUntil: 'load' }); await t.ready(page); await t.wait(600);
    want(await S(() => document.querySelectorAll('.rk-doc .rk-tdel').length >= 2 || document.querySelector('.rk-screens small')), 'the marks are gone after a reload');
  } catch (e) { row.errors.push('text stopped: ' + String(e?.message || e).split('\n')[0]); try { await t.shot(page, `text-${size.name}-stopped`); } catch {} }
  row.errors.push(...errors);
  await ctx.close();
  return row;
}

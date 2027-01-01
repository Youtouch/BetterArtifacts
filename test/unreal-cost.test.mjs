// How many particles an effect has on each frame (engines/window/review_kit_core/cost.py): the page says it for the frame it is on, where the most
// are and in which part, and the studio's limit counts when somebody checks it or hands it over.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { skip, Editor, openEffect, slide, stopAt } from './py/window/editor.mjs';

const badge = (e) => { const b = e.d.querySelector('.ue-cost'); return b.hidden ? '' : b.textContent; };
const table = (e) => [...e.d.querySelectorAll('.ue-costs tbody tr')].map((r) => [...r.children].map((c) => c.textContent));

test('an effect under review: its particles by frame and part, the frame with the most, other values beside it, and the limit of the studio', { skip, timeout: 90000 }, async () => {
  const e = new Editor('cost'); mkdirSync(join(e.project, 'ReviewKit'), { recursive: true });
  const limit = (n) => writeFileSync(join(e.project, 'ReviewKit/settings.json'), JSON.stringify({ folders: { '/Game/FX': { limits: { particles: n } } } }));
  limit(60); await openEffect(e);
  await stopAt(e, 20); await e.until(() => badge(e) === '32 particles', 'the particles of frame 20');
  e.click('[data-ue="cost"]');
  assert.match(e.d.querySelector('.ue-sheet').textContent, /At most 32 particles, on frame 20\. The limit is 60\./); assert.match(e.d.querySelector('.ue-sheet .ue-hint').textContent, /^Counted on 21 of \d+ frames so far\.$/);
  assert.deepEqual(table(e), [['Sparks', '20', '20', 'Frame 20'], ['Smoke', '12', '12', 'Frame 10'], ['All of it', '32', '32', 'Frame 20']]);
  // the rest of it, without waiting until it has played
  e.click('.ue-all'); await e.until(() => /Counted on every frame/.test(e.d.querySelector('.ue-sheet .ue-hint')?.textContent), 'that every frame is counted');
  assert.match(e.d.querySelector('.ue-sheet').textContent, /At most 52 particles, on frame 40/); assert.equal(e.d.querySelector('.ue-all').hidden, true);
  assert.deepEqual(table(e)[2], ['All of it', '32', '52', 'Frame 40']); assert.equal(badge(e), '32 particles');
  // a press on it goes there
  e.d.querySelector('.ue-costs .ue-sum button').click(); await e.until(() => badge(e) === '52 particles', 'the frame with the most'); assert.equal(e.d.querySelector('.ue-cost').dataset.bad, '');
  await e.until(async () => (await e.py('out = W.session.stage.source.frame')) === 40, 'the viewport there');
  // other values: counted anew, above the limit
  const key = e.w.ReviewKit.versions()[0].tokens; slide(e, Object.keys(key).find((k) => /width/i.test(k)), 9);
  await e.until(() => badge(e) === '132 particles', 'three times the sparks'); assert.equal(e.d.querySelector('.ue-cost').dataset.bad, '1');
  e.click('[data-ue="cost"]'); assert.match(e.d.querySelector('.ue-over').textContent, /^More particles than your studio allows: 132 on frame 40, and the limit is 60\.$/); e.click('.ue-cancel');
  // what the project has is within the limit, and the check says so; then it isn't
  const check = async () => { e.click('[data-ue="check"]'); const s = await e.until(() => e.d.querySelector('.ue-sheet .ue-checked'), 'what the check says'); const t = s.textContent; e.click('.ue-cancel'); return t; };
  assert.doesNotMatch(await check(), /particles/); await e.until(() => badge(e) === '132 particles', 'the values that are being tried, after it');
  limit(50); assert.match(await check(), /NS_Trail has 52 particles on one frame\. The limit is 50\./);
  await e.until(async () => (await e.py('out = [W.session.stage.source.frame, W.session.stage.source.parts[0].values["User.Width"]]')).join() === '40,9', 'the viewport, back where it was');
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('an engine that can\'t count says nothing, and nothing of it is on the page', { skip, timeout: 60000 }, async () => {
  const e = new Editor('uncounted'); await e.py('import unreal; unreal.STATE["no_cache"] = True'); await openEffect(e);
  await stopAt(e, 5); assert.equal(badge(e), ''); assert.deepEqual(e.pageErrors, []); await e.end();
});

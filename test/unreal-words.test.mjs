// The review window in the language of the editor (engines/window/words.txt, review_kit_core/speak.py), in a whole editor from
// test/py/window/editor.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { skip, Editor, openEffect } from './py/window/editor.mjs';

/** What a person still reads in English: texts with letters that no translation touched. */
const english = (e, within) => {
  const out = new Set(), w = e.w.document.createTreeWalker(within, 4);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (/[A-Za-z]{3}/.test(n.data) && !/[ぁ-んァ-ヶ一-龯]/.test(n.data) && !n.parentElement.closest('script,style,textarea,[hidden],[data-verbatim],.rk-stage')) out.add(n.data.replace(/\s+/g, ' ').trim());
  return [...out];
};
const settle = () => new Promise((r) => setTimeout(r, 60));

test('an editor in Japanese has the window in Japanese, says who translated it, and goes back to English', { skip, timeout: 120000 }, async () => {
  const e = new Editor('words');
  await e.py('S["language"] = "ja"');
  await e.py('S["selected_assets"] = []\nimport review_window; review_window.open_window()');
  await e.until(() => e.d.getElementById('sel-text')?.textContent && !e.d.getElementById('speaks').hidden, 'the first page'); await settle();
  assert.equal(e.d.documentElement.lang, 'ja'); assert.equal(e.d.querySelector('h1').textContent, 'レビュー');
  assert.match(e.d.getElementById('speaks').textContent, /機械翻訳/);
  assert.deepEqual(english(e, e.d.body).filter((x) => !/^(RKU|English)/.test(x)), [], 'nothing of the first page is left in English');
  // a review
  await openEffect(e, /ビューポートでライブ表示中/); await settle();
  assert.equal(e.d.querySelector('[data-ue="settings"]').textContent, '設定'); assert.equal(e.d.querySelector('[data-ue="apply"]').textContent, '適用');
  const left = {}; e.click('[data-ue="ways"]'); await settle(); assert.deepEqual(english(e, e.d.querySelector('.ue-way')), []); e.click('[data-ue="ways"]');
  for (const id of ['hand', 'settings', 'cost', 'share', 'line']) {
    if (id !== 'settings' && id !== 'cost') e.click('[data-ue="menu"]'); await settle(); left.menu ||= id === 'settings' || id === 'cost' ? null : english(e, e.d.querySelector('[data-ue="menu"] + .ue-menu'));
    if (id === 'share') { e.click('[data-ue="menu"]'); continue; }
    e.click(`[data-ue="${id}"]`); const f = await e.until(() => e.d.querySelector('.ue-sheet form'), id); await settle(); left[id] = english(e, f); e.click('.ue-sheet .ue-cancel'); await settle();
  }
  if (process.env.SHOW) { console.log(english(e, e.d.body)); for (const x of e.d.querySelectorAll('[title],[aria-label],[placeholder]')) if (!x.closest('.rk-stage')) for (const a of ['title', 'aria-label', 'placeholder']) { const v = x.getAttribute(a); if (v && /[A-Za-z]{3}/.test(v) && !/[ぁ-んァ-ヶ一-龯]/.test(v)) console.log(a, v); } }
  if (process.env.SHOW) console.log(left, english(e, e.d.querySelector('.ue-bar')));
  assert.deepEqual(left, { menu: [], hand: [], settings: [], cost: [], line: [] });
  // what goes out is as it always was
  e.w.ReviewKit.config && assert.equal(e.w.ReviewKit.feedback().format.split('/')[0], 'betterartifacts.feedback');
  e.click('[data-ue="home"]'); await e.until(() => e.d.querySelector('#speaks button')?.textContent === 'English', 'the way back');
  const loads = e.loads; e.click('#speaks button');
  await e.until(() => e.loads > loads && e.d.querySelector('h1')?.textContent === 'Reviews' && e.d.querySelector('#speaks button')?.textContent === '日本語', 'English');
  assert.deepEqual(e.pageErrors, []);
  await e.end();
});

test('a language that the window does not have is English, and nothing is said about it', { skip, timeout: 30000 }, async () => {
  const e = new Editor('words-ko');
  await e.py('S["language"] = "zh-Hant"\nS["selected_assets"] = []\nimport review_window; review_window.open_window()');
  await e.until(() => e.d.getElementById('sel-text')?.textContent, 'the first page');
  assert.equal(e.d.querySelector('h1').textContent, 'Reviews'); assert.ok(e.d.getElementById('speaks').hidden); assert.equal(e.d.getElementById('rk-words'), null);
  await e.end();
});

test('the browser version of the window answers all that the window asks', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), editor = read('tools/unreal-try/editor.js');
  const asked = new Set(['window.js', 'home.html'].flatMap((f) => [...read(`engines/window/review_kit_core/${f}`).matchAll(/\btell\('([a-z]+)'/g)].map((m) => m[1])));
  const only = ['bring', 'task', 'thing', 'way']; // it never offers these: no files come, and it has no tracker, no level and no view modes
  assert.ok(asked.size > 30); assert.deepEqual([...asked].filter((k) => !only.includes(k) && !new RegExp(`^    (?:'home:)?${k}'?: `, 'm').test(editor)), []);
});

test('no two functions of the window have one name: the later one would take the place of the other without a word', () => {
  const names = [...readFileSync(new URL('../engines/window/review_kit_core/window.js', import.meta.url), 'utf8').matchAll(/^ {2}(?:async )?function (\w+)/gm)].map((m) => m[1]);
  assert.ok(names.length > 30); assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
});

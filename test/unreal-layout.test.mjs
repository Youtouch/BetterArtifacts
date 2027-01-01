// How a model lies in its texture, as a view of its review: its parts, how dense the texture is on them, the studio's limits for it, and a
// colleague who sees it without having the model (engines/window/review_kit_core/layout.py and layout.js, engines/unreal/review_window/driver.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { skip, Editor } from './py/window/editor.mjs';

// a face of one meter across half of a texture with 1,024 points: 5.12 on a centimeter. The handles are small in theirs, and the second one has four times as much on the same meter
const CRATE = `
def face(size, u, v, part, far=0.0):
    return [(0, 0, far), (size, 0, far), (size, size, far), (0, size, far)], [(u, v), (u + part, v), (u + part, v + part), (u, v + part)]
WOOD, IRON = unreal.Material("/Game/Props/M_Wood", {}), unreal.Material("/Game/Props/M_Iron", {})
WOOD.textures = [unreal.Texture2D("/Game/Props/T_Mask", 256, 256), unreal.Texture2D("/Game/Props/T_Wood", 1024, 1024)]
CRATE = unreal.StaticMesh("/Game/Props/SM_Crate")
CRATE.laid = [("Body", WOOD, [face(100.0, 0.0, 0.0, 0.5), face(100.0, 0.5, 0.0, 0.5), face(100.0, 0.0, 0.5, 0.5)]), ("Handles", IRON, [face(20.0, 0.6, 0.6, 0.1)])]
unreal.save(CRATE)
`;
const side = (e) => [...e.d.querySelectorAll('.ue-lside li')].map((li) => li.textContent);
async function open(e, more = '') {
  await e.py(`${CRATE}${more}\nS["selected_assets"] = [CRATE]\nreview_window.open_window()`);
  await e.until(() => e.d.getElementById('sel-name')?.textContent === 'Review SM_Crate', 'the first page'); e.click('#sel');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review');
}

test('a model: its parts in the texture, and how many points of it there are on a centimeter', { skip, timeout: 60000 }, async () => {
  const e = new Editor('layout'); await open(e);
  assert.deepEqual([...e.d.querySelectorAll('.rk-screens [data-screenpick]')].map((b) => b.textContent), ['Front', 'Side', 'Above', 'Close', 'Texture layout', 'All']);
  e.click('[data-screenpick="texture-layout"]');
  await e.until(() => side(e).length === 2, 'its parts');
  assert.match(side(e)[0], /^Body5\.12 px\/cm6 trianglesT_Wood, 1024 × 1024$/); assert.match(side(e)[1], /^HandlesNo texture2 triangles$/);
  await e.until(async () => await e.py('out = W.session.on_graph') === 'texture-layout', 'that the editor knows where they are');
  const b = [...e.d.querySelectorAll('.ue-lrow button')]; b[1].click(); assert.equal(e.d.querySelector('.ue-lrow .ue-lon').textContent, 'By density');
  const off = () => [...e.d.querySelectorAll('.ue-lside li')].map((x) => x.classList.contains('ue-loff')); assert.deepEqual(off(), [false, true], 'the handles are on no texture of the body');
  e.d.querySelectorAll('.ue-lside li button')[1].click(); assert.deepEqual(off(), [true, false]); e.d.querySelector('.ue-lside li button').click(); assert.deepEqual(off(), [false, true]); e.d.querySelector('.ue-lside li button').click(); assert.deepEqual(off(), [true, true], 'out of the way');
  // somebody works on it: the next look has what it is now
  await e.py('WOOD.textures[1].size = (2048, 2048)'); e.click('[data-screenpick="front"]'); await e.until(async () => await e.py('out = W.session.on_graph') === null, 'another view'); const n = e.loads; e.click('[data-screenpick="texture-layout"]');
  await e.until(() => e.loads > n && /^Body10\.2 px\/cm/.test(side(e)[0] || ''), 'the other density', 15000);
  assert.equal(e.d.querySelector('.rk-screens [aria-pressed="true"]').textContent, 'Texture layout', 'still on it'); assert.deepEqual(e.pageErrors, []);
  await e.end();
});

test('one without triangles to read has no such view, and the studio says how dense it should be', { skip, timeout: 60000 }, async () => {
  const e = new Editor('layout-limits'); mkdirSync(e.project + '/ReviewKit', { recursive: true });
  writeFileSync(e.project + '/ReviewKit/settings.json', JSON.stringify({ folders: { '/Game/Props': { limits: { density: [8, 12] } } } }));
  await open(e);
  assert.match(await e.py('from review_kit_core import studio\nout = studio.look_over(["/Game/Props/SM_Crate"])["bad"]').then(String), /SM_Crate: Body has 5\.12 px\/cm of texture\. It should be 8 to 12\./);
  await e.end();
});

test('a model as it is made: its form without its textures, its surface by part, and what collides', { skip, timeout: 60000 }, async () => {
  const e = new Editor('layout-ways'); await open(e); const mode = () => e.py('out = unreal.STATE.get("view mode")'), button = () => e.d.querySelector('[data-ue="ways"]');
  const pick = (name) => { e.click('[data-ue="ways"]'); [...e.d.querySelectorAll('.ue-ways button')].find((b) => b.firstChild.textContent === name).click(); };
  e.click('[data-ue="ways"]'); assert.deepEqual([...button().parentNode.querySelectorAll('b')].map((b) => b.textContent).slice(5), ['Form only', 'Surface by part', 'Collision for shots', 'Collision for characters']); e.click('[data-ue="ways"]');
  for (const [name, n] of [['Form only', 4], ['Surface by part', 14], ['Collision for shots', 21], ['Collision for characters', 20], ['As in the game', 3]]) { pick(name); await e.until(async () => await mode() === n, name); }
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('handed over: a colleague whose project has another one sees the layout that was meant', { skip, timeout: 90000 }, async () => {
  const quick = 'from review_kit_core import team, session\nteam.EVERY = 0.2; session.SAME_EVERY = 0.2\nfrom review_kit_core.together import LIVE; LIVE.called("', pill = (e) => { const p = e.d.querySelector('.ue-team'); return p && !p.hidden ? p.textContent : ''; };
  const a = new Editor('layout-ada'), b = new Editor('layout-kim'); await a.py(`${quick}Ada")`); await b.py(`${quick}Kim")\n${CRATE}\nWOOD.textures[1].size = (512, 512)`);
  await open(a); a.click('[data-ue="hand"]'); const form = await a.until(() => a.d.querySelector('.ue-sheet form'), 'the form');
  for (const [k, v] of [['to', 'Kim'], ['note', 'Dense enough?']]) { form.elements[k].value = v; for (const t of ['input', 'change']) form.elements[k].dispatchEvent(new a.w.Event(t, { bubbles: true })); }
  const n = a.loads; form.dispatchEvent(new a.w.Event('submit', { bubbles: true, cancelable: true })); await a.until(() => a.loads > n && /Waiting for Kim/.test(pill(a)), 'that it is out', 20000);
  cpSync(a.project + '/ReviewKit/team', b.project + '/ReviewKit/team', { recursive: true }); await b.py('S["selected_assets"] = []\nreview_window.open_window()');
  const row = () => [...b.d.querySelectorAll('#todo button')].find((x) => /SM_Crate/.test(x.textContent));
  (await b.until(row, 'it in the list', 15000)).click(); await b.until(() => pill(b) === 'From Ada' && b.d.querySelector('[data-screenpick="texture-layout"]'), 'the review');
  b.click('[data-screenpick="texture-layout"]'); await b.until(() => side(b).length === 2, 'its parts'); assert.match(side(b)[0], /^Body5\.12 px\/cm6 trianglesT_Wood, 1024/); assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  await a.end(); await b.end();
});

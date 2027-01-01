// A reference beside the work (on_reference in engines/window/review_kit_core/kept.py): a picture or a clip from elsewhere is a version like a kept
// look, with one picture for every camera. How the page reads a file is tested in a real browser (test/browser/unreal.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skip, Editor, openEffect, stopAt } from './py/window/editor.mjs';

const JPG = (n) => `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('frame ' + n)]).toString('base64')}`;
const again = async (e, f, what) => { const n = e.loads; await f(); await e.until(() => e.loads > n && e.bar && !/Connecting/.test(e.bar), what, 20000); };
const send = (e, m) => e.py(`W.session.on_reference(${JSON.stringify(m).replace(/\btrue\b/g, 'True')})`);
const tabs = (e) => [...e.w.ReviewKit.versions()].map((v) => v.label);

test('a clip beside an effect: a version of its own, on the same frame for every camera, and it goes along to others', { skip, timeout: 90000 }, async () => {
  const e = new Editor('reference'); await openEffect(e); await stopAt(e, 20);
  assert.deepEqual([...e.d.querySelectorAll('[data-ue="compare"] + .ue-menu b')].map((b) => b.textContent), ['Keep this look', 'Earlier ones', 'A reference', 'See it here too', 'In even light']);
  e.click('[data-ue="compare"]'); assert.equal(e.d.querySelector('[data-ue="compare"] + .ue-menu').hidden, false); e.click('[data-ue="menu"]'); assert.equal(e.d.querySelector('[data-ue="compare"] + .ue-menu').hidden, true, 'one menu at a time'); e.click('[data-ue="menu"]');
  e.click('[data-ue="compare"]'); e.click('[data-ue="reference"]'); const form = e.d.querySelector('.ue-sheet form'); assert.ok(form.elements.file && form.querySelector('.ue-selected')); assert.equal(form.querySelector('.ue-begins').hidden, true);
  form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true })); assert.match(form.textContent, /Choose a picture or a clip first/); e.click('.ue-cancel');
  const now = e.w.ReviewKit.versions()[0], tokens = now.tokens;
  await send(e, { version: now.id, tokens, label: 'Range, 240 fps', at: 0, of: 3, data: JPG(0) }); await send(e, { at: 1, of: 3, label: 'Range, 240 fps', version: now.id, tokens, data: JPG(1) });
  assert.equal(tabs(e).length, 1, 'not before it is whole');
  await again(e, () => send(e, { at: 2, of: 3, label: 'Range, 240 fps', version: now.id, tokens, data: JPG(2) }), 'the page with it');
  assert.deepEqual(tabs(e), ['Today', 'Range, 240 fps']); assert.equal(e.w.ReviewKit.state.cur, now.id, 'the person is where they were');
  assert.deepEqual(await e.py('import os\nx = W.session.setup["shots"][-1]\nout = [x["files"], x["frames"], x["reference"], open(os.path.join(W.session.dir, x["id"], "reference-002.jpg"), "rb").read()[4:].decode()]'),
    [{ 'reference-000': 'reference-000.jpg', 'reference-001': 'reference-001.jpg', 'reference-002': 'reference-002.jpg' }, 3, true, 'frame 2']);
  assert.equal(await e.py('from review_kit_core import setup as S\nimport json\nout = S.from_other(json.loads(json.dumps(S.for_others(W.session.setup, W.session.stage.view_of))))["shots"][-1]["reference"]'), true);
  // what is no picture, or didn't come whole, changes nothing
  for (const [m, why] of [[{ at: 0, of: 1, data: 'data:image/jpeg;base64,aGVsbG8=' }, /no picture/], [{ at: 0, of: 1, data: 'x' }, /no picture/], [{ at: 2, of: 3, data: JPG(2) }, /didn't come whole/]])
    assert.match(await e.py(`try:\n    W.session.on_reference(${JSON.stringify(m)}); out = "taken"\nexcept Exception as error:\n    out = str(error)`), why);
  assert.equal(await e.py('out = len(W.session.setup["shots"])'), 1);
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('the selected texture as a reference', { skip, timeout: 60000 }, async () => {
  const e = new Editor('reference-texture'); await openEffect(e);
  await e.py('unreal.Texture2D("/Game/Concept/T_Trail"); S["selected_assets"] = [unreal.ASSETS["/Game/Concept/T_Trail"]]'); const now = e.w.ReviewKit.versions()[0];
  await again(e, () => send(e, { selected: true, version: now.id, tokens: now.tokens, label: '' }), 'the page with it'); assert.deepEqual(tabs(e), ['Today', 'Reference']);
  assert.equal(await e.py('out = [W.session.setup["source"], list(W.session.setup["shots"][-1]["files"])]').then(JSON.stringify), '["effect",["reference-000"]]');
  await e.py('S["selected_assets"] = []'); assert.match(await e.py('try:\n    W.session.on_reference({"selected": True}); out = "taken"\nexcept Exception as error:\n    out = str(error)'), /Select one texture/);
  assert.deepEqual(e.pageErrors, []); await e.end();
});

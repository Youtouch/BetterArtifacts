// A project that Perforce keeps, on Windows: after a submit or a sync every file is read-only, and a read-only file can't be replaced
// or removed there (test/py/window/readonly.py).
process.env.RK_READONLY = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { skip, Editor, openEffect } from './py/window/editor.mjs';

const said = (e, re) => e.said.filter((m) => m.is === 'say' && re.test(m.text)).length;
async function send(e, words) {
  e.click('[data-panel="feedback"]');
  const overall = e.d.querySelector('.rk-pbody textarea'); overall.value = words;
  for (const t of ['input', 'change']) overall.dispatchEvent(new e.w.Event(t, { bubbles: true }));
  const n = said(e, /feedback\.json/);
  e.click('[data-act="send"]'); const whom = await e.until(() => e.d.querySelectorAll('.ue-sheet .ue-file')[1], 'whom to send it to'); whom.click();
  await e.until(() => said(e, /feedback\.json/) > n, 'that it is sent');
}

test('feedback and a page that were submitted: the next one is checked out, or kept beside it', { skip, timeout: 120000 }, async () => {
  const e = new Editor('locked'), feedback = () => e.files().filter((f) => f.endsWith('.feedback.json')).sort();
  const words = (f) => readFileSync(join(e.project, 'ReviewKit', f), 'utf8');
  await openEffect(e);
  await send(e, 'Too thin at the end');
  const [one] = feedback(); assert.ok(one);
  await e.ask({ tick: 2 }); assert.equal(statSync(join(e.project, 'ReviewKit', one)).mode & 0o200, 0, 'read-only after the submit');

  await send(e, 'And too long');
  assert.deepEqual(feedback(), [one], 'the same file, as it could be checked out'); assert.match(words(one), /And too long/);
  assert.ok((await e.py('out = S["checked_out"]')).some((f) => f.endsWith(one)));

  await e.py('unreal.SourceControl.is_enabled = staticmethod(lambda: False)');
  await e.ask({ tick: 2 });
  await send(e, 'Better now');
  const both = feedback(); assert.equal(both.length, 2, both.join()); const two = both.find((f) => f !== one);
  assert.equal(two, one.replace('.', '-2.')); assert.match(words(two), /Better now/); assert.match(words(one), /And too long/, 'nobody writes over what is not checked out');

  const pages = () => e.files().filter((f) => f.endsWith('.html'));
  for (const n of [1, 2]) { e.click('[data-ue="share"]'); await e.until(() => pages().length === n && e.said.some((m) => m.is === 'capture' && m.done), `page ${n}`, 30000); await e.ask({ tick: 2 }); e.said = []; }
  assert.deepEqual(e.pageErrors, []); await e.end();
});

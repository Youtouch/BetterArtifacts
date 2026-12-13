import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../src/server/store.js';
import { validateProposal, digest, applyFeedback } from '../src/server/proposals.js';

function tmpGame() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ba-'));
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'assets/a.wav'), 'x');
  const store = new Store(dir);
  store.saveRegistry({
    'player.jump': { type: 'number', default: 11, min: 4, max: 20 },
    'ui.bg': { type: 'color', default: '#000000' },
    'ui.hud': { type: 'choice', default: 'top', options: ['top', 'bottom'] },
    'fx.shake': { type: 'bool', default: true },
    'sfx.jump': { type: 'audio', default: 'assets/a.wav' },
  });
  return store;
}

test('valid proposal is normalized', () => {
  const store = tmpGame();
  const { proposal, errors, warnings } = validateProposal(
    { id: 'jump', variants: [{ id: 'A', set: {} }, { set: { 'player.jump': 25 } }] },
    store,
  );
  assert.deepEqual(errors, []);
  assert.equal(proposal.mode, 'swap');
  assert.equal(proposal.variants[1].id, 'B');
  assert.match(warnings[0], /above max 20/);
});

test('media-only proposals default to gallery', () => {
  const store = tmpGame();
  const { proposal } = validateProposal({ id: 'sfx', variants: [{ set: { 'sfx.jump': 'assets/a.wav' } }, { set: {} }] }, store);
  assert.equal(proposal.mode, 'gallery');
});

test('errors are short and suggest fixes', () => {
  const store = tmpGame();
  const { errors } = validateProposal(
    {
      id: 'Bad Id',
      variants: [
        { id: 'A', set: { 'player.jmp': 3, 'ui.bg': 'red', 'ui.hud': 'left', 'fx.shake': 1 } },
        { id: 'A', set: { 'sfx.jump': 'assets/missing.wav' } },
      ],
    },
    store,
  );
  assert.ok(errors.some((e) => e.startsWith('id:')));
  assert.ok(errors.includes('variant A: unknown knob player.jmp (did you mean player.jump?)'));
  assert.ok(errors.some((e) => /ui.bg: expected #rrggbb/.test(e)));
  assert.ok(errors.some((e) => /"left" not in \[top, bottom\]/.test(e)));
  assert.ok(errors.some((e) => /fx.shake: expected true\/false/.test(e)));
  assert.ok(errors.some((e) => /duplicate id/.test(e)));
  assert.ok(errors.some((e) => /missing file assets\/missing.wav/.test(e)));
});

test('media paths cannot escape the game folder', () => {
  const store = tmpGame();
  const { errors } = validateProposal({ id: 'x', variants: [{ set: { 'sfx.jump': '../../etc/passwd' } }, { set: {} }] }, store);
  assert.ok(errors.some((e) => /escapes the game folder/.test(e)));
});

test('digest is one compact line', () => {
  const line = digest({
    proposal: 'jump',
    pick: 'B',
    ratings: { A: 2, B: 5 },
    tweaks: { B: { 'player.jump': 13 } },
    notes: { A: 'sluggish' },
    counters: { B: { death: 2 } },
    note: 'more air control',
  });
  assert.equal(line, 'jump: pick B | B5 A2 | tweak B player.jump=13 | A "sluggish" | B played death:2 | "more air control"');
  assert.equal(digest({ id: 's1', kind: 'session', tweaks: { _: { 'ui.bg': '#111111' } } }), 's1: sandbox | tweaks ui.bg=#111111');
});

test('apply merges the pick and the tweaks into tuning', () => {
  const store = tmpGame();
  store.saveTuning({ 'ui.bg': '#222222' });
  const { proposal } = validateProposal(
    { id: 'jump', variants: [{ id: 'A', set: {} }, { id: 'B', set: { 'player.jump': 14, 'fx.shake': false } }] },
    store,
  );
  store.saveProposal(proposal);
  store.saveFeedback({ id: 'jump', proposal: 'jump', pick: 'B', tweaks: { B: { 'player.jump': 15 } }, consumed: false });
  const { changed, tuning } = applyFeedback(store, 'jump');
  assert.deepEqual(changed, { 'player.jump': 15, 'fx.shake': false });
  assert.deepEqual(tuning, { 'fx.shake': false, 'player.jump': 15, 'ui.bg': '#222222' });
  assert.equal(store.feedback('jump').consumed, true);
  assert.ok(store.feedback('jump').appliedAt);
});

test('unconsumed feedback works as an inbox', () => {
  const store = tmpGame();
  store.saveFeedback({ id: 'a', proposal: 'a', at: '1', consumed: false });
  store.saveFeedback({ id: 'b', proposal: 'b', at: '2', consumed: false });
  assert.deepEqual(store.unconsumed().map((f) => f.id), ['a', 'b']);
  store.markConsumed(['a']);
  assert.deepEqual(store.unconsumed().map((f) => f.id), ['b']);
});

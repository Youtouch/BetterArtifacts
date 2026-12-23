// The code the page maker shares with the command line must run in a browser: no Node module, no Buffer needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextRound, lastRoundOf, roundEntry, specPage, mergeFeedback } from '../tools/rounds.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('the shared modules import nothing from Node', () => {
  for (const f of ['tools/rounds.mjs', 'tools/gltf-pack.mjs', 'tools/lut-pack.mjs']) {
    const from = [...read(f).matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]);
    assert.ok(from.every((x) => x.startsWith('./')), `${f} imports ${from.join(', ')}`);
    assert.doesNotMatch(read(f), /\bprocess\.|\brequire\(/);
  }
});

test('a round made with no files: next round, checklist, decision log and page', () => {
  const spec = { review: 'logo', round: 1, title: 'Logo', question: 'Which one?', tokens: { shot: 'image =pictures/a.png' }, panels: [{ image: '{shot}' }],
    options: [{ id: 'a', label: 'Fox' }, { id: 'b', label: 'Owl', tokens: { shot: 'pictures/b.png' } }] };
  const fb = { review: 'logo', round: 1, reviewer: 'Sam', pick: 'b', overall: 'Owl, but calmer.', options: { b: { label: 'Owl', rating: 4, marks: [{ n: 1, kind: 'pin', meaning: 'change', on: ['shot'], label: 'softer eyes' }] } } };
  const { spec: next, reply } = nextRound(spec, fb);
  assert.equal(next.round, 2);
  assert.deepEqual(Object.keys(reply.replies), ['b#1', 'overall']);
  const list = lastRoundOf(fb, { replies: { 'b#1': 'done: rounder now' } }, 1);
  assert.deepEqual(list.items.map((x) => x.status), ['done', 'open']);
  const h = roundEntry(1, { spec, fb, after: next });
  assert.equal(h.pickLabel, 'Owl');
  assert.equal(h.values.shot, 'pictures/b.png');
  const html = specPage({ ...next, lastRound: list, history: [h] }, { kitTag: '<script src="kit.js"></script>', pictures: { 'pictures/a.png': 'data:image/png;base64,AA==' } });
  assert.match(html, /id="rk-files"/);
  assert.match(html, /<title>Logo<\/title>/);
});

test('a merged file keeps what a note points to in the game, and says who left a spoken note', () => {
  const doc = (reviewer, o = {}) => ({ format: 'review-feedback', version: '1.3', review: 'hud', round: 1, reviewer, options: { a: { label: 'A', marks: [{ n: 1, id: 'm1', kind: 'pin', meaning: 'change', at: [0.5, 0.5], on: [reviewer] }], where: { [reviewer]: `Hud/${reviewer}` } } }, ...o });
  const m = mergeFeedback([doc('Ana'), doc('Bo', { overall: 'Close', voice: { audio: 'data:audio/webm;base64,AA==', seconds: 12.4 } })]);
  assert.deepEqual(m.options.a.where, { Ana: 'Hud/Ana', Bo: 'Hud/Bo' });
  assert.equal(m.overall, 'Bo: Close\nBo: (a spoken note of 12 s, in their own file)');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeBrowser, RUNTIME_SRC } from './fake-browser.js';

test('value order: overrides > tuning > default', () => {
  const b = fakeBrowser({ boot: { tuning: { 'p.jump': 12, 'p.speed': 5 }, overrides: { 'p.jump': 15 } } });
  b.run(RUNTIME_SRC);
  const { ba } = b.win;
  const jump = ba.knob('p.jump', 10, { min: 0, max: 20 });
  const speed = ba.knob('p.speed', 3);
  const size = ba.knob('p.size', 30);
  assert.equal(jump.v, 15);
  assert.equal(speed.v, 5);
  assert.equal(size.v, 30);
  assert.equal(ba.registry()['p.jump'].type, 'number');
  assert.equal(ba.registry()['p.jump'].group, 'p');
});

test('group shorthand infers types', () => {
  const b = fakeBrowser({ boot: {} });
  b.run(RUNTIME_SRC);
  const k = b.win.ba.knobs('ui', { bg: '#112233', hud: { default: 'top', options: ['top', 'bottom'] }, shake: true, scale: [1, 0.5, 2] });
  const reg = b.win.ba.registry();
  assert.equal(reg['ui.bg'].type, 'color');
  assert.equal(reg['ui.hud'].type, 'choice');
  assert.equal(reg['ui.shake'].type, 'bool');
  assert.deepEqual([reg['ui.scale'].min, reg['ui.scale'].max], [0.5, 2]);
  assert.equal(k.scale.v, 1);
});

test('Studio messages swap variants live and notify listeners', () => {
  const b = fakeBrowser({ boot: { tuning: { 'p.jump': 12 } }, inFrame: true });
  b.run(RUNTIME_SRC);
  const { ba } = b.win;
  const jump = ba.knob('p.jump', 10);
  const seen = [];
  jump.on((v, prev) => seen.push([prev, v]));
  b.dispatch('message', { data: { ba: 'overrides', overrides: { 'p.jump': 18 } } });
  assert.equal(jump.v, 18);
  b.dispatch('message', { data: { ba: 'overrides', overrides: {} } });
  assert.equal(jump.v, 12);
  b.dispatch('message', { data: { ba: 'tuning', tuning: {} } });
  assert.equal(jump.v, 10);
  assert.deepEqual(seen, [[12, 18], [18, 12], [12, 10]]);
});

test('media knobs swap their sources', () => {
  const b = fakeBrowser({ boot: {}, inFrame: true });
  b.run(RUNTIME_SRC);
  const { ba } = b.win;
  const hero = ba.image('sprite.hero', 'a.png');
  const sfx = ba.sound('sfx.jump', 'a.wav');
  assert.equal(hero.img.src, 'a.png');
  b.dispatch('message', { data: { ba: 'overrides', overrides: { 'sprite.hero': 'b.png', 'sfx.jump': 'b.wav' } } });
  assert.equal(hero.img.src, 'b.png');
  sfx.play();
  assert.equal(ba.get('sfx.jump'), 'b.wav');
});

test('track and digit keys are forwarded to the Studio', () => {
  const b = fakeBrowser({ boot: {}, inFrame: true });
  b.run(RUNTIME_SRC);
  b.win.ba.track('death');
  b.dispatch('keydown', { code: 'Digit2', repeat: false, target: {} });
  b.dispatch('keydown', { code: 'KeyA', repeat: false, target: {} });
  const posted = JSON.parse(JSON.stringify(b.posted)); // plain objects from the vm realm
  const msgs = posted.map((m) => m.ba);
  assert.ok(msgs.includes('hello'));
  assert.deepEqual(posted.find((m) => m.ba === 'track'), { ba: 'track', name: 'death', n: 1 });
  assert.deepEqual(posted.filter((m) => m.ba === 'key'), [{ ba: 'key', digit: 2 }]);
});

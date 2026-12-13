import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createDevServer, injectBoot } from '../src/server/dev-server.js';

let dev;
let base;
let dir;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ba-srv-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><head><title>t</title></head><body></body></html>');
  dev = createDevServer({ root: dir, log: () => {} });
  const addr = await dev.listen(0);
  base = `http://127.0.0.1:${addr.port}`;
});
after(() => dev.close());

const post = (route, data) =>
  fetch(`${base}/__ba/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

test('injects boot values and the runtime into HTML', () => {
  const out = injectBoot('<html><head></head></html>', { tuning: { a: '</script>' } });
  assert.match(out, /<head>\n<script>window.__BA_BOOT__=/);
  assert.ok(!out.includes('"</script>"'));
});

test('full loop over HTTP: registry, proposal, feedback, apply', async () => {
  await post('registry', { knobs: { 'p.jump': { type: 'number', default: 10, min: 0, max: 20 } } });
  let res = await post('proposals', { proposal: { id: 'jump', variants: [{ id: 'A', set: {} }, { id: 'B', set: { 'p.jump': 14 } }] } });
  assert.equal(res.status, 200);
  res = await post('proposals', { proposal: { id: 'bad', variants: [{ set: { 'p.jmp': 1 } }, { set: {} }] } });
  assert.equal(res.status, 422);

  const html = await (await fetch(`${base}/?ba=jump:B`)).text();
  assert.match(html, /"overrides":\{"p.jump":14\}/);
  assert.match(html, /\/__ba\/runtime.js/);

  res = await post('feedback', { feedback: { kind: 'proposal', proposal: 'jump', pick: 'B', tweaks: { B: { 'p.jump': 15 } } }, apply: true });
  const body = await res.json();
  assert.equal(body.digest, 'jump: pick B | tweak B p.jump=15');
  assert.deepEqual(body.applied, { 'p.jump': 15 });
  const tuning = JSON.parse(fs.readFileSync(path.join(dir, 'ba.tuning.json'), 'utf8'));
  assert.deepEqual(tuning, { 'p.jump': 15 });
  const fb = JSON.parse(fs.readFileSync(path.join(dir, '.ba/feedback/jump.json'), 'utf8'));
  assert.equal(fb.consumed, false, 'the agent still gets the verdict as news');

  const state = await (await fetch(`${base}/__ba/api/state`)).json();
  assert.equal(state.proposals.length, 1);
});

test('serves the Studio and refuses paths outside the game', async () => {
  assert.equal((await fetch(`${base}/__ba/`)).status, 200);
  assert.equal((await fetch(`${base}/__ba/runtime.js`)).status, 200);
  const status = await new Promise((resolve) => {
    http.get(`${base}/..%2f..%2f..%2fetc%2fpasswd`, (res) => { res.resume(); resolve(res.statusCode); });
  });
  assert.equal(status, 403);
});

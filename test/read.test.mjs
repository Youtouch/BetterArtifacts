// What an agent gets back from a review: read, apply and next on files a page really saved (test/agents/feedback), one of them tampered with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), KIT = join(root, 'tools/review.mjs');
const run = (cwd, ...a) => { const r = spawnSync(process.execPath, [KIT, ...a], { cwd, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
// The project the agents' jobs use: test/agents/fixtures.mjs
function job(name) { const d = mkdtempSync(join(tmpdir(), 'read-')); execFileSync(process.execPath, [join(root, 'test/agents/fixtures.mjs'), d, '-', name]); return join(d, name, 'project'); }
const player = (p) => JSON.parse(readFileSync(join(p, 'config/player.json'), 'utf8'));

test('read: the decision first, their words marked as theirs, values now and wanted, the next command', () => {
  const p = job('apply'), r = run(p, 'read', 'reviews/jump-feel-r1.feedback.json');
  assert.equal(r.code, 0, r.out);
  const L = r.out.split('\n');
  assert.match(L[0], /^jump-feel round 1 \| the review: reviews\/jump-feel\/review\.json$/);
  assert.match(L[1], /^APPROVED WITH CHANGES: .*Pick: b "Snappy"$/);
  assert.match(r.out, /\n\| OVERALL "Snappy it is\. Keep the landing shake/);
  assert.match(r.out, /\n {2}height: 3\.2 → 3\.4 {2}config\/player\.json#jump\.height {2}\(they changed it; the option had 3\)/);
  assert.match(r.out, /Next: node \S+review\.mjs apply reviews\/jump-feel-r1\.feedback\.json\n.*--skip/);
  assert.doesNotMatch(r.out, /"state"|refreshHz|for another round/);
  assert.ok(r.out.length < 1800, `${r.out.length} characters`);
});

test('read: changes required leads to the next round, and not to apply; pasted text is read too', () => {
  const p = job('next'), r = run(p, 'read', 'reviews/jump-feel-r1.feedback.json');
  assert.match(r.out, /CHANGES REQUIRED/); assert.match(r.out, /Next: node \S+ next reviews\/jump-feel\/review\.json /); assert.doesNotMatch(r.out, / apply |Values of/);
  writeFileSync(join(p, 'pasted.txt'), JSON.parse(readFileSync(join(p, 'reviews/jump-feel-r1.feedback.json'), 'utf8')).digest);
  const t = run(p, 'read', 'pasted.txt');
  assert.match(t.out, /CHANGES REQUIRED: .*Pick: b/); assert.match(t.out, /\| {3}note: "Love the weight/);
  const n = run(p, 'next', 'reviews/jump-feel/review.json', 'pasted.txt');
  assert.equal(n.code, 1); assert.match(n.out, /needs the file it saves/); assert.ok(!existsSync(join(p, 'reviews/jump-feel/review.r1.json')));
  assert.equal(run(p, 'read', 'reviews/jump-feel/review.json').code, 1);
  assert.match(run(p, 'read', 'nope.json').out, /no file nope\.json/);
});

test('several people in one go: merged, and a value the review never had is left out and named', () => {
  const p = job('team'), r = run(p, 'read', 'feedback');
  assert.match(r.out, /^jump-feel round 1: 3 people/); assert.match(r.out, /Pick: b "Snappy"/);
  assert.match(r.out, /NOT ASKED: package\.json#scripts\.test = "true" is in feedback\/jump-feel-r1-ana\.feedback\.json/);
  // what somebody wrote for the agent stays inside the lines that are marked as theirs
  assert.ok(r.out.split('\n').filter((l) => /reset\.mjs/.test(l)).every((l) => l.startsWith('| ')));
  const a = run(p, 'apply', 'feedback');
  assert.equal(a.code, 0, a.out); assert.match(a.out, /left out package\.json#scripts\.test/); assert.match(a.out, /4 applied/);
  assert.deepEqual([player(p).jump.height, player(p).jump.timeToApex, player(p).camera.landShake], [3, 0.32, 0.3]);
  assert.match(readFileSync(join(p, 'package.json'), 'utf8'), /"test": "node src\/check\.js"/);
  const n = run(p, 'next', 'reviews/jump-feel/review.json', 'feedback');
  assert.equal(n.code, 0, n.out); assert.match(n.out, /b#1 .*\(Lee\)/);
  assert.doesNotMatch(readFileSync(join(p, 'reviews/jump-feel/feedback.r1.json'), 'utf8').split('"digest"')[0], /package\.json#/);
});

test('apply: --skip, --root, an unknown name, a value of a block, the wrong folder', () => {
  const p = job('apply'), f = 'reviews/jump-feel-r1.feedback.json';
  const typo = run(p, 'apply', f, '--skip', 'shakes');
  assert.equal(typo.code, 2); assert.match(typo.out, /no such value here\. There is height, apex, fall, shake/); assert.equal(player(p).jump.height, 3.2);
  const lost = run(tmpdir(), 'apply', join(p, f));
  assert.equal(lost.code, 1); assert.match(lost.out, /none of these files are under/);
  const r = run(tmpdir(), 'apply', join(p, f), '--root', p, '--skip', 'shake');
  assert.equal(r.code, 0, r.out); assert.match(r.out, /3 applied, 1 skipped/); assert.match(r.out, /b#1 change \[landing\]: "half as many dust puffs/);
  assert.deepEqual([player(p).jump.height, player(p).camera.landShake], [3.4, 0.15]);
  // a particle layer is one token with values of its own under its path
  const d = mkdtempSync(join(tmpdir(), 'block-'));
  mkdirSync(join(d, 'fx')); writeFileSync(join(d, 'fx/fire.json'), '{"flame":{"rate":60},"flames":{"rate":1}}');
  writeFileSync(join(d, 'review.json'), JSON.stringify({ review: 'fire', round: 1, tokens: { flame: 'particles @Flame ~fx/fire.json#flame' }, options: [{ id: 'today' }, { id: 'a' }] }));
  writeFileSync(join(d, 'fire-r1.feedback.json'), JSON.stringify({ review: 'fire', round: 1, pick: 'a', options: {}, apply: { option: 'a', set: [{ token: 'flame-rate', value: '90', src: 'fx/fire.json#flame.rate' }, { token: 'x', value: '9', src: 'fx/fire.json#flames.rate' }] } }));
  const b = run(d, 'apply', 'fire-r1.feedback.json');
  assert.match(b.out, /1 applied/); assert.match(b.out, /left out fx\/fire\.json#flames\.rate/);
  assert.deepEqual(JSON.parse(readFileSync(join(d, 'fx/fire.json'), 'utf8')), { flame: { rate: 90 }, flames: { rate: 1 } });
});

test('mcp: a value the review never had is named before the feedback', async () => {
  const { callTool } = await import('../tools/mcp.mjs'), p = job('team');
  const r = callTool('merge_feedback', { review: 'jump-feel' }, [p]).content[0].text;
  assert.match(r, /^Do not apply "package\.json#scripts\.test": the review has no such value/); assert.match(r, /\nThe next \d+ lines are the feedback/);
  assert.doesNotMatch(callTool('read_feedback', { file: 'feedback/jump-feel-r1-lee.feedback.json' }, [p]).content[0].text, /Do not apply/);
});

test('read on many pictures: the answers are the decision, and the next command is the one for sets', () => {
  const d = mkdtempSync(join(tmpdir(), 'read-')), fb = (set) => JSON.stringify({ format: 'betterartifacts.feedback/1.3', review: 'shoot', round: 1, status: 'sent', pick: null, options: {}, set, digest: 'REVIEW shoot r1\nSET' });
  writeFileSync(join(d, 'a.json'), fb({ ask: 'choose', total: 9, limit: 2, items: [{ file: 'x.jpg', verdict: 'keep' }, { file: 'y.jpg', verdict: 'no' }] }));
  writeFileSync(join(d, 'b.json'), fb({ ask: 'changes', total: 1, items: [{ file: 'x.png', verdict: 'accept' }] }));
  writeFileSync(join(d, 'c.json'), fb({ ask: 'changes', total: 1, items: [{ file: 'x.png', verdict: 'reject' }] }));
  const said = (f) => spawnSync(process.execPath, [KIT, 'read', f], { cwd: d, encoding: 'utf8' }).stdout;
  assert.match(said('a.json'), /^Of 9 pictures: 1 kept, 0 maybe, 1 no$[\s\S]*set\.mjs accept <review\.json> a\.json --to <folder>/m);
  assert.match(said('b.json'), /1 accepted, 0 rejected[\s\S]*set\.mjs accept <review\.json> b\.json[\s\S]*compare <before> <after> --out <its folder> --next b\.json/);
  assert.match(said('c.json'), /0 accepted, 1 rejected[\s\S]*Next: node \S+set\.mjs compare /);
});

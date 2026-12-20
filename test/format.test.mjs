// Review Format 1.0: the schemas, the validator, the "format" field every writer puts in, and migrate.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { validate } from '../tools/schema.mjs';
import { check as formatCheck, kindOf, migrate, migrateText, parseFormat, schemas } from '../tools/format.mjs';
import { mergeFeedback, nextRound, starter } from '../tools/review.mjs';
import { check } from '../tools/check.mjs';

const require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));
const jsonFiles = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? jsonFiles(join(dir, n)) : n.endsWith('.json') ? [join(dir, n)] : []));

test('every example file is a valid Review Format 1.x document and says which one it is', () => {
  const files = jsonFiles(join(root, 'examples'));
  const kinds = {};
  for (const f of files) {
    const doc = JSON.parse(readFileSync(f, 'utf8'));
    const r = formatCheck(doc);
    assert.deepEqual(r.errors, [], f);
    assert.deepEqual(r.warnings, [], `${f} has a format field`);
    assert.equal(parseFormat(doc.format).kind, kindOf({ ...doc, format: undefined }), `${f}: the shape and the format field agree`);
    kinds[r.kind] = (kinds[r.kind] || 0) + 1;
  }
  assert.ok(kinds.review >= 10 && kinds.feedback >= 4 && kinds.reply >= 2, JSON.stringify(kinds));
});

test('the schemas are JSON Schema 2020-12 documents with their published address', () => {
  for (const [k, s] of Object.entries(schemas())) {
    assert.equal(s.$schema, 'https://json-schema.org/draft/2020-12/schema');
    assert.equal(s.$id, `https://youtouch.github.io/BetterArtifacts/schemas/1.0/${k}.schema.json`);
    assert.equal(s.properties.format.pattern, `^betterartifacts\\.${k}/1\\.[0-9]+$`);
  }
});

test('the validator says what is wrong and where', () => {
  const s = schemas().review;
  const errs = validate(s, { review: 'x', options: [{ id: 'today' }, { label: 'no id' }], view: 'zoom', round: 0, loop: 'later' }).map((e) => `${e.path} ${e.message}`);
  assert.ok(errs.includes('/options/1 needs "id"'), errs.join('\n'));
  assert.ok(errs.some((e) => e.startsWith('/view should be one of')));
  assert.ok(errs.includes('/round should be at least 1'));
  assert.ok(errs.some((e) => e.startsWith('/loop ')));
  assert.deepEqual(validate(s, { review: 'x', panels: [{ text: 'hi' }], options: [{ id: 'a' }, { id: 'b' }], somethingNew: { any: 1 } }), [], 'fields a reader does not know are allowed');
  const fb = schemas().feedback;
  const bad = validate(fb, { review: 'x', round: 1, options: { a: { rating: 6, marks: [{ kind: 'pin' }] } }, apply: { option: 'a', set: [{ token: 'w', value: 6 }] } }).map((e) => `${e.path} ${e.message}`);
  assert.ok(bad.includes('/options/a/rating should be at most 5'), bad.join('\n'));
  assert.ok(bad.includes('/options/a/marks/0 needs "n"'));
  assert.ok(bad.includes('/apply/set/0/value should be string, got number'));
  assert.equal(validate(schemas().reply, { review: 'x' }).length, 1, 'a reply says something');
});

test('readers accept 1.x, warn on a newer minor, refuse another major', () => {
  const doc = { review: 'x', round: 1, options: {} };
  assert.deepEqual(formatCheck({ format: 'betterartifacts.feedback/1.0', ...doc }), { kind: 'feedback', version: '1.0', errors: [], warnings: [] });
  const newer = formatCheck({ format: 'betterartifacts.feedback/1.9', ...doc, futureField: true });
  assert.deepEqual(newer.errors, []);
  assert.match(newer.warnings[0], /newer than 1\.3/);
  assert.deepEqual(formatCheck({ format: 'betterartifacts.feedback/1.1', ...doc }).warnings, [], '1.1 is known');
  assert.match(formatCheck({ format: 'betterartifacts.feedback/2.0', ...doc }).errors[0], /reads version 1 only/);
  assert.match(formatCheck({ format: 'feedback-v1', ...doc }).errors[0], /is not betterartifacts/);
  assert.match(formatCheck(doc).warnings[0], /no "format" field/);
  assert.equal(kindOf({ data: { format: 'betterartifacts.reply/1.0', round: 1, message: 'hi' } }), 'reply', 'a wrapped document is unwrapped');
});

test('migrate puts "format" first and leaves every other byte alone', () => {
  const compact = '{"review":"x","round":1,"options":[{"id":"a"},{"id":"b"}]}';
  assert.equal(migrateText(compact, 'betterartifacts.review/1.0'), '{"format":"betterartifacts.review/1.0","review":"x","round":1,"options":[{"id":"a"},{"id":"b"}]}');
  const pretty = '{\n  "review": "x",\n  "round": 1,\n  "message": "ok"\n}\n';
  assert.equal(migrateText(pretty, 'betterartifacts.reply/1.0'), '{\n  "format": "betterartifacts.reply/1.0",\n  "review": "x",\n  "round": 1,\n  "message": "ok"\n}\n');
  assert.equal(Object.keys(migrate({ review: 'x', round: 1, options: {} }))[0], 'format');
  assert.throws(() => migrate({ format: 'betterartifacts.review/2.0', review: 'x', options: [] }), /not one this tool can migrate/);
  const dir = mkdtempSync(join(tmpdir(), 'ba-fmt-'));
  writeFileSync(join(dir, 'reply.r1.json'), pretty);
  const said = execFileSync(process.execPath, [join(root, 'tools/format.mjs'), 'migrate', join(dir, 'reply.r1.json')], { encoding: 'utf8' });
  assert.match(said, /added format betterartifacts\.reply\/1\.0/);
  assert.match(execFileSync(process.execPath, [join(root, 'tools/format.mjs'), 'validate', dir], { encoding: 'utf8' }), /ok \(reply 1\.0\)/);
});

test('review.mjs writes the format field: starter, reply skeleton and merged feedback', () => {
  const s = starter('inv', { cols: '4..12 =6' });
  assert.equal(Object.keys(s)[0], 'format');
  assert.deepEqual(formatCheck(s).errors, []);
  const spec = read('examples/boss-bar-rounds/review.r1.json'), fb = read('examples/boss-bar-rounds/feedback.r1.json');
  const { reply } = nextRound(spec, fb);
  assert.equal(reply.format, 'betterartifacts.reply/1.0');
  assert.deepEqual(formatCheck(reply).errors, []);
  const dir = join(root, 'examples/team-review/feedback');
  const merged = mergeFeedback(readdirSync(dir).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))));
  assert.equal(merged.format, 'betterartifacts.feedback/1.3');
  assert.deepEqual(formatCheck(merged).errors, []);
});

test('a review.json in a newer major is refused at build, with what to do', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ba-fmt-'));
  writeFileSync(join(dir, 'review.json'), JSON.stringify({ ...starter('x'), format: 'betterartifacts.review/2.0' }));
  let out = '';
  try { execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(dir, 'review.json'), join(dir, 'out')], { encoding: 'utf8' }); }
  catch (e) { out = String(e.stdout); }
  assert.match(out, /error: format "betterartifacts\.review\/2\.0": this kit builds betterartifacts\.review\/1\.x/);
});

test('check.mjs accepts the overlay view the format lists', () => {
  const html = `<!DOCTYPE html><title>t</title><script type="application/json" id="rk-config">${JSON.stringify({ review: 'x', view: 'overlay', panels: [{ text: 'hi' }], options: [{ id: 'today' }, { id: 'a' }] })}</script><script src="review-kit.js"></script>`;
  assert.ok(!check(html).errors.some((e) => /view/.test(e)), check(html).errors.join('\n'));
});

const opened = [];
after(() => { for (const w of opened) w.close(); });
test('the kit writes "format" in its feedback, and refuses a file in another major', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const kit = readFileSync(join(root, 'kit/review-kit.js'), 'utf8');
  const html = execFileSync(process.execPath, ['-e', `import('${join(root, 'tools/review.mjs').replace(/\\/g, '/')}').then((m) => process.stdout.write(m.specToHtml(JSON.parse(process.argv[1]), 'review-kit.js')))`, JSON.stringify(read('examples/boss-bar-rounds/review.json'))], { encoding: 'utf8' });
  const errs = [];
  const dom = new JSDOM(html.replace(/<script src="[^"]*review-kit\.js"><\/script>/, () => '<script>' + kit.replace(/<\/script/g, '<\\/script') + '</script>'), {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/',
    beforeParse(w) {
      w.ResizeObserver = class { observe() {} disconnect() {} };
      w.Element.prototype.setPointerCapture = () => {};
      if (!w.CSS) w.CSS = {};
      w.CSS.escape ||= (s) => String(s).replace(/["\\]/g, '\\$&');
      w.addEventListener('error', (e) => errs.push(e.message));
    },
  });
  const w = dom.window;
  opened.push(w);
  await new Promise((r) => setTimeout(r, 50));
  const fb = w.ReviewKit.feedback();
  assert.equal(Object.keys(fb)[0], 'format');
  assert.equal(fb.format, 'betterartifacts.feedback/1.3');
  assert.deepEqual(formatCheck(JSON.parse(JSON.stringify(fb))).errors, []);
  assert.match(w.ReviewKit.open({ format: 'betterartifacts.reply/2.0', review: fb.review, round: 1, message: 'from the future' }), /Review Format 2\.0; this page reads version 1/);
  assert.match(w.ReviewKit.open({ format: 'betterartifacts.reply/1.3', review: fb.review, round: fb.round, message: 'a newer minor is read' }), /reply is on the page/);
  assert.deepEqual(errs, []);
});

test('the conformance suite passes with the reference reader, and catches a reader that gets one wrong', () => {
  const run = (args) => { try { return { code: 0, out: execFileSync(process.execPath, [join(root, 'conformance/run.mjs'), ...args], { encoding: 'utf8' }) }; } catch (e) { return { code: e.status, out: String(e.stdout) }; } };
  const ok = run([]);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /cases pass: this reader conforms/);
  // a reader that accepts everything
  const dir = mkdtempSync(join(tmpdir(), 'ba-conf-'));
  writeFileSync(join(dir, 'lax.mjs'), "console.log(JSON.stringify({ kind: 'review', version: '1.0', valid: true }))");
  const lax = run(['--', process.execPath, join(dir, 'lax.mjs')]);
  assert.equal(lax.code, 1);
  assert.match(lax.out, /FAIL invalid\/review-one-option\.json: needs at least two options\n  valid: expected false, got true/);
  const { cases } = read('conformance/manifest.json');
  for (const c of cases) assert.equal(formatCheck(read(join('conformance', c.file))).errors.length === 0, c.valid, c.file);
});

test('the Python reader, written separately, passes the same conformance suite', { skip: (() => { try { execFileSync('python3', ['--version']); return false; } catch { return 'python3 not installed'; } })() }, () => {
  const out = execFileSync(process.execPath, [join(root, 'conformance/run.mjs'), '--', 'python3', join(root, 'readers/python/betterartifacts_format.py'), 'summary'], { encoding: 'utf8' });
  assert.match(out, /cases pass: this reader conforms/);
  const ex = jsonFiles(join(root, 'examples'));
  const v = execFileSync('python3', [join(root, 'readers/python/betterartifacts_format.py'), 'validate', ...ex], { encoding: 'utf8' });
  assert.equal(v.trim().split('\n').filter((l) => / ok \(/.test(l)).length, ex.length, v);
});

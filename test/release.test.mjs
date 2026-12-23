// Releases: one version for the kit, npm and the Unity package; the CLI; doctor with the Unity package installed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, copyFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));

test('release: the kit version is the npm and Unity package version', async () => {
  const { kitVersion } = await import('../tools/version.mjs');
  const v = kitVersion();
  assert.match(v, /^\d+\.\d+\.\d+$/);
  // A kit change that bumps VERSION runs `node tools/version.mjs` too, so any commit on main can be released.
  const off = Object.entries((await import('../tools/version.mjs')).versions()).filter(([, x]) => x !== v);
  assert.deepEqual(off, [], `the kit is ${v}: run node tools/version.mjs to bring package.json and the Unity package along`);
  assert.equal(read('engines/unity/package.json').version, read('package.json').version);
  assert.equal(read('engines/unity/package.json').name, 'io.github.youtouch.betterartifacts');
  assert.throws(() => execFileSync(process.execPath, [join(root, 'tools/version.mjs'), '--check', 'v0.0.1'], { stdio: 'pipe' }));
});

test('release: the betterartifacts command', () => {
  const cli = join(root, 'bin/betterartifacts.mjs');
  const run = (...a) => execFileSync(process.execPath, [cli, ...a], { encoding: 'utf8', cwd: root });
  assert.equal(run('--version').trim(), kit());
  assert.match(run('help'), /validate/);
  assert.match(run('validate', 'examples/boss-bar-rounds'), /ok|valid/i);
});
function kit() { return readFileSync(join(root, 'kit/review-kit.js'), 'utf8').match(/const VERSION = '([^']+)'/)[1]; }

test('doctor: a Unity project with the bridge installed as a package', async () => {
  const { doctor, formatDoctor } = await import('../tools/doctor.mjs');
  const p = mkdtempSync(join(tmpdir(), 'upm-'));
  mkdirSync(join(p, 'Assets'), { recursive: true }); mkdirSync(join(p, 'ProjectSettings')); mkdirSync(join(p, 'Packages'));
  writeFileSync(join(p, 'Packages/manifest.json'), JSON.stringify({ dependencies: { 'io.github.youtouch.betterartifacts': 'https://github.com/Youtouch/BetterArtifacts.git?path=/engines/unity#v1.0.0' } }));
  let t = formatDoctor(await doctor({ root: p, ping: 0, fixIt: true }));
  assert.match(t, /bridge installed as the Unity package io\.github\.youtouch\.betterartifacts/);
  assert.doesNotMatch(t, /bridge missing|installed Assets\/Editor/, '--fix copies no second bridge into Assets');
  mkdirSync(join(p, 'Assets/Editor'));
  copyFileSync(join(root, 'engines/unity/Editor/ReviewKitBridge.cs'), join(p, 'Assets/Editor/ReviewKitBridge.cs'));
  t = formatDoctor(await doctor({ root: p, ping: 0 }));
  assert.match(t, /remove Assets\/Editor\/ReviewKitBridge\.cs \(Unity won't compile two\)/);
});

test('provenance: every built page names the kit and the official repository', async () => {
  const { specToHtml } = await import('../tools/review.mjs');
  const { generator, CANONICAL, generatorTag } = await import('../tools/version.mjs');
  assert.equal(CANONICAL, 'https://github.com/Youtouch/BetterArtifacts');
  const html = specToHtml(read('examples/boss-bar-rounds/review.json'));
  assert.ok(html.includes(`<meta name="generator" content="${generator()}">`));
  assert.match(html, /\/\*! BetterArtifacts review kit \| Copyright the BetterArtifacts authors \| Apache-2\.0[^\n]*\n[^\n]*https:\/\/github\.com\/Youtouch\/BetterArtifacts/);
  assert.equal(generatorTag(html), html, 'a page that has the mark gets no second one');
  assert.match(generatorTag('<html><head><meta charset="utf-8"><title>x</title></head></html>'), /<meta charset="utf-8">\n<meta name="generator" content="BetterArtifacts \d+\.\d+\.\d+ \(https:\/\/github\.com\/Youtouch\/BetterArtifacts\)">/);
  // build.mjs adds the mark to hand-written pages
  const out = mkdtempSync(join(tmpdir(), 'prov-'));
  execFileSync(process.execPath, [join(root, 'tools/build.mjs'), join(root, 'kit/starter.html'), out], { stdio: 'pipe' });
  assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /<meta name="generator" content="BetterArtifacts /);
  for (const f of ['NOTICE', 'TRADEMARKS.md']) assert.ok(read('package.json').files.includes(f), f + ' ships in the package');
  assert.match(readFileSync(join(root, 'NOTICE'), 'utf8'), /Youtouch\/BetterArtifacts/);
});

test('--help answers and does nothing else: no file, no server, no question', () => {
  const cli = join(root, 'bin/betterartifacts.mjs'), d = mkdtempSync(join(tmpdir(), 'help-'));
  for (const c of ['lock', 'session', 'serve', 'site', 'mcp', 'hook', 'conformance', 'validate', 'migrate', 'summary', 'shots', 'pr', 'export', 'import', 'figma', 'file-issues', 'setup']) {
    const r = spawnSync(process.execPath, [cli, c, '--help'], { cwd: d, encoding: 'utf8', timeout: 20000, input: '' });
    assert.equal(r.status, 0, `${c}: ${r.stderr}`);
    assert.match(r.stdout, /^usage:/, c);
    assert.match(r.stdout, new RegExp(`betterartifacts ${c}`), c);
  }
  assert.deepEqual(readdirSync(d), []);
});

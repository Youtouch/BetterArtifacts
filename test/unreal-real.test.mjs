// What runs the review window in a real Unreal (.github/workflows/unreal.yml), as far as that can be tried without one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stageUnrealPython } from '../tools/engines.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), linux = process.platform === 'linux';
const run = (file, ...args) => execFileSync('python3', [join(root, 'test/py', file), ...args], { encoding: 'utf8', timeout: 60000 });

test('real Unreal: the image is unpacked as it arrives, and only the registry sees the token', { skip: !linux && 'made for Linux' }, () => {
  assert.match(run('test_unreal_image.py'), /unreal image ok/);
});

test('real Unreal: the check runs by itself in an editor, says how far it came, and ends it', { skip: !linux && 'made for Linux' }, () => {
  const out = mkdtempSync(join(tmpdir(), 'rk-real-'));
  try { assert.match(run('test_unreal_start.py', join(stageUnrealPython(out), 'BetterArtifacts/Content/Python')), /\d+ ok, .*\nunreal start ok/); } finally { rmSync(out, { recursive: true, force: true }); }
});

test('real Unreal: started by hand only, one step reads the secret, nothing of Epic\'s is kept', () => {
  const y = readFileSync(join(root, '.github/workflows/unreal.yml'), 'utf8'), code = y.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.match(code, /^on:\n {2}workflow_dispatch:/m);
  assert.doesNotMatch(code, /pull_request|^ {2}push:|schedule:|actions\/cache|docker (login|push)/m);
  assert.equal(code.match(/secrets\./g).length, 1);
  assert.match(code, /path: \$\{\{ runner\.temp \}\}\/out\/\n/);
  const sh = readFileSync(join(root, 'tools/unreal-real/run.sh'), 'utf8');
  assert.match(sh, /--network none/);
  assert.match(sh, /cp "\$work"\/out\/\*\.txt/, 'only our own words come out of the editor');
});

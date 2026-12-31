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

test('two pictures of one moment, where one of them lost a color: other colors, the same shapes', { skip: !linux && 'made for Linux' }, () => {
  const out = execFileSync('python3', ['-c', `
import sys, zlib, struct; sys.path.insert(0, ${JSON.stringify(join(root, 'engines/window/review_kit_core'))})
import pictures as P
part = lambda k, d: struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d))
def png(color, at, w=16, h=9):
    rows = b"".join(b"\\0" + b"".join(bytes(color if x >= at else (0, 0, 0)) for x in range(w)) for y in range(h))
    return b"\\x89PNG\\r\\n\\x1a\\n" + part(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + part(b"IDAT", zlib.compress(rows)) + part(b"IEND", b"")
whole, lost, moved = png((200, 200, 200), 8), png((200, 0, 200), 8), png((200, 200, 200), 4)
print([[round(n, 1) for n in P.apart(whole, x)] for x in (whole, png((200, 200, 200), 8), lost, moved)], P.brightness(whole), P.brightness(lost))`], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  assert.equal(out.trim(), '[[0.0, 0.0], [0.0, 0.0], [33.3, 0.0], [50.0, 50.0]] 100.0 0.0');
});

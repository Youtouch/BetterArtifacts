// Asks a real Godot editor for the review window's contract (docs/ENGINE-CONTRACT.md): GODOT=<path> node engines/godot/tests/contract_check.mjs
// The editor draws, so it needs a screen: on a machine without one, run it under xvfb-run.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), godot = process.env.GODOT || 'godot';
const work = mkdtempSync(join(tmpdir(), 'rk-contract-')), project = join(work, 'project');
cpSync(join(here, 'contract'), project, { recursive: true });
try {
  spawnSync(godot, ['--headless', '--path', project, '--import'], { stdio: 'ignore', timeout: 120000 });
  const r = spawnSync('python3', ['-B', '-m', 'review_kit_core.wire', join(work, 'pictures'), godot, '--editor', '--path', project, '--rendering-driver', 'opengl3', '--audio-driver', 'Dummy'],
    { cwd: join(here, '../../window'), encoding: 'utf8', timeout: 300000 });
  const lines = r.stdout.split('\n').filter((l) => /^(ok|NO|skipped) /.test(l)), errors = (r.stdout + r.stderr).split('\n').filter((l) => /SCRIPT ERROR|Traceback|^\w*Error/.test(l));
  console.log(lines.join('\n'));
  const ok = lines.filter((l) => l.startsWith('ok')).length, no = lines.filter((l) => l.startsWith('NO')).length;
  if (r.status || no || errors.length || ok < 45) { console.error(r.stdout.slice(-3000) + r.stderr.slice(-3000)); throw new Error(`${ok} ok, ${no} not, ${errors.length} errors`); }
  console.log(`Godot keeps to the contract: ${ok} lines ok`);
} finally { rmSync(work, { recursive: true, force: true }); }

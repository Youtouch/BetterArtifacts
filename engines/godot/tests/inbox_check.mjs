#!/usr/bin/env node
// Runs the add-on in a real Godot editor, headless, and talks to it through the inbox, the way an agent does:
//   GODOT=/path/to/godot node engines/godot/tests/inbox_check.mjs
// Works on a copy of engines/godot, so the repository's demo scene is never changed. Exits 1 on the first failure.
// Used by .github/workflows/engines.yml; not part of the add-on.
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { askEditor } from '../../../tools/doctor.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const godot = process.env.GODOT || 'godot';
const project = mkdtempSync(join(tmpdir(), 'ba-godot-'));
cpSync(join(here, '..'), project, { recursive: true, filter: (p) => !/[\\/](\.godot|tests)([\\/]|$)/.test(p.slice(join(here, '..').length)) });
const HUD = 'addons/betterartifacts/demo/hud.tscn';

// First open: Godot imports the project and quits.
const first = spawnSync(godot, ['--headless', '--path', project, '--editor', '--quit'], { encoding: 'utf8', timeout: 180000 });
const firstLog = (first.stdout || '') + (first.stderr || '');
assert.doesNotMatch(firstLog, /SCRIPT ERROR|Parse Error|Failed to load script/, firstLog);

mkdirSync(join(project, 'ReviewKit/inbox'), { recursive: true });
const editor = spawn(godot, ['--headless', '--path', project, '--editor'], { stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
editor.stdout.on('data', (d) => { log += d; });
editor.stderr.on('data', (d) => { log += d; });
const ask = async (cmd, name, timeout = 30000) => {
  const r = await askEditor({ root: project, cmd, name, timeout });
  assert.ok(r.answer, `no answer to ${name}${r.unread ? ' (the editor never read it)' : ''}\n${log}`);
  console.log(`${name}: ${r.answer.summary || r.answer.error}`);
  return r.answer;
};

try {
  const ping = await ask({ cmd: 'ping' }, 'ping', 120000);
  assert.ok(ping.ok && /^\d+\.\d+/.test(ping.godot), JSON.stringify(ping));

  const ex = await ask({ cmd: 'export', target: `${HUD}#Health/Bar` }, 'export');
  assert.ok(ex.ok, JSON.stringify(ex));
  assert.match(ex.tokens['bar-color'], new RegExp(`^color =#e23e3e @Bar ~${HUD}#Health/Bar:color$`));

  const all = await ask({ cmd: 'export', target: HUD }, 'export-scene');
  assert.ok(all.ok && all.tokens.health?.endsWith(`~${HUD}#.:health`), JSON.stringify(all));

  const set = (src, value) => ({ token: src, value, src: `${HUD}#${src}` });
  const fb = { review: 'godot-hud', apply: { option: 'b', set: [
    set('.:warn_below', 0.5), set('Health/Bar:color', '#ff2020'), set('StyleBoxFlat_frame:bg_color', '#203040'),
    set('Nope:visible', 'false'), { token: 'loose', value: 3 },
  ] } };
  const ap = await ask({ cmd: 'apply', scene: `res://${HUD}`, confirm: false, feedback: fb }, 'apply');
  assert.ok(ap.ok, JSON.stringify(ap));
  assert.deepEqual(ap.applied.map((a) => a.src).sort(), [`${HUD}#.:warn_below`, `${HUD}#Health/Bar:color`, `${HUD}#StyleBoxFlat_frame:bg_color`].sort(), JSON.stringify(ap));
  assert.ok(ap.skipped.some((s) => s.src === `${HUD}#Nope:visible`), JSON.stringify(ap));
  const saved = readFileSync(join(project, HUD), 'utf8');
  assert.match(saved, /warn_below = 0\.5/, saved);
  assert.match(saved, /\ncolor = Color\(1, 0\.12549\d*, 0\.12549\d*, 1\)/, saved);
  assert.match(saved, /bg_color = Color\(0\.12549\d*, 0\.18823\d*, 0\.2509\d*, 0\.9\)/, 'the alpha of the frame is kept\n' + saved);

  const digest = `REVIEW godot-hud r1: x\nAPPLY c: ${HUD}#.:pulse_speed=4; #Health/Label:text=LOW`;
  const ap2 = await ask({ cmd: 'apply', confirm: false, feedback: digest }, 'apply-digest');
  assert.ok(ap2.ok && ap2.applied.length === 2, JSON.stringify(ap2));
  assert.match(readFileSync(join(project, HUD), 'utf8'), /text = "LOW"/);

  // Headless Godot draws nothing, so a capture may fail here: it must still answer.
  const cap = await ask({ cmd: 'capture', scene: `res://${HUD}`, out: 'ReviewKit/captures', width: 320, height: 180, options: { today: {} } }, 'capture', 60000);
  assert.ok(cap.ok || /headless/.test(cap.error), JSON.stringify(cap));

  assert.doesNotMatch(log, /SCRIPT ERROR|Parse Error/, log);
  console.log('godot inbox ok');
} finally {
  editor.kill();
  rmSync(project, { recursive: true, force: true });
}

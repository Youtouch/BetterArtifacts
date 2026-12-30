// The part of the review window that every engine shares (engines/window/review_kit_core) stays free of any one engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const core = join(dirname(fileURLToPath(import.meta.url)), '../engines/window/review_kit_core');

test('the shared part of the review window imports no engine', () => {
  const files = readdirSync(core).filter((f) => f.endsWith('.py'));
  assert.ok(files.length > 5);
  for (const f of files) {
    const text = readFileSync(join(core, f), 'utf8');
    assert.doesNotMatch(text, /^\s*(import|from)\s+(unreal|review_window|review_kit_bridge|bpy|hou|maya)\b/m, f);
    assert.doesNotMatch(text, /\bunreal\.\w/, `${f} calls Unreal`);
  }
});

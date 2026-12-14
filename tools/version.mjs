#!/usr/bin/env node
// One version for a release: the kit's VERSION (kit/review-kit.js) is the source; package.json and the Unity
// package follow it. The Review Format has its own version (spec/), which changes far less often.
//   node tools/version.mjs              copy the kit's version into package.json and engines/unity/package.json
//   node tools/version.mjs --check [v]  exit 1 if they differ (and, with v or vX.Y.Z, if the kit is not that version)
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['package.json', 'engines/unity/package.json'];
export function kitVersion() {
  const m = /const VERSION = '(\d+\.\d+\.\d+)';/.exec(readFileSync(join(root, 'kit/review-kit.js'), 'utf8'));
  if (!m) throw new Error('no VERSION in kit/review-kit.js');
  return m[1];
}
export function versions() { return Object.fromEntries(FILES.map((f) => [f, JSON.parse(readFileSync(join(root, f), 'utf8')).version])); }

const main = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
const args = main ? process.argv.slice(2) : null, v = main ? kitVersion() : null;
if (!main) { /* imported */ } else if (args[0] === '--check') {
  const want = args[1]?.replace(/^v/, ''), off = Object.entries(versions()).filter(([, x]) => x !== v);
  for (const [f, x] of off) console.log(`${f} is ${x}, the kit is ${v}: run node tools/version.mjs`);
  if (want && want !== v) console.log(`the tag says ${want}, the kit is ${v}`);
  if (off.length || (want && want !== v)) process.exit(1);
  console.log(`all at ${v}`);
} else {
  for (const f of FILES) {
    const text = readFileSync(join(root, f), 'utf8');
    const next = text.replace(/("version":\s*")[^"]*(")/, `$1${v}$2`);
    if (next !== text) { writeFileSync(join(root, f), next); console.log(`${f}: ${v}`); }
  }
}

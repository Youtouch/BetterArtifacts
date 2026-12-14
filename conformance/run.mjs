#!/usr/bin/env node
// Runs the Review Format 1.0 conformance suite against a reader.
//   node conformance/run.mjs                               the reference reader (node tools/format.mjs summary)
//   node conformance/run.mjs -- python3 readers/python/betterartifacts_format.py summary
// The reader is run once per case as `<command> <file>` and prints one JSON line: its summary of the file
// (see README.md). The suite compares the fields each case lists and prints one line per case.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const dd = process.argv.indexOf('--');
const cmd = dd >= 0 ? process.argv.slice(dd + 1) : [process.execPath, join(here, '..', 'tools', 'format.mjs'), 'summary'];
if (!cmd.length) { console.error('usage: node conformance/run.mjs [-- <reader command>]'); process.exit(2); }
const { cases } = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));
const same = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
const sortKeys = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : Array.isArray(v) ? v.map(sortKeys) : v);
let failed = 0;
for (const c of cases) {
  let got;
  try {
    const out = execFileSync(cmd[0], [...cmd.slice(1), join(here, c.file)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    got = JSON.parse(out.trim().split('\n').pop());
  } catch (e) {
    try { got = JSON.parse(String(e.stdout || '').trim().split('\n').pop()); } catch { got = { error: String(e.stderr || e.message).trim().split('\n')[0] }; }
  }
  const wrong = Object.keys(c).filter((k) => k !== 'file' && k !== 'why' && !same(got[k] ?? null, c[k]));
  if (wrong.length) {
    failed++;
    console.log(`FAIL ${c.file}: ${c.why}`);
    for (const k of wrong) console.log(`  ${k}: expected ${JSON.stringify(c[k])}, got ${JSON.stringify(got[k] ?? null)}`);
  } else console.log(`ok   ${c.file}`);
}
console.log(`${cases.length - failed} of ${cases.length} cases pass${failed ? '' : ': this reader conforms to Review Format 1.0'}`);
process.exit(failed ? 1 : 0);

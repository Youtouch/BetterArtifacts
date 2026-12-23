#!/usr/bin/env node
// npm test: every test file, with the long one (kit.test.mjs) split over a few processes, so the whole suite takes
// as long as its slowest part. One file on its own: node --test test/kit.test.mjs
//   node test/run.mjs [words]   only the tests whose name has these words
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { availableParallelism, cpus } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cores = availableParallelism?.() || cpus().length || 2, parts = Math.max(2, Math.min(6, cores + 1));
const words = process.argv.slice(2).join(' ');
const only = words ? ['--test-name-pattern', words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')] : [];
const files = readdirSync(root + 'test').filter((f) => f.endsWith('.test.mjs')).sort();
const jobs = files.flatMap((f) => (f === 'kit.test.mjs' ? Array.from({ length: parts }, (_, i) => ({ f, part: `${i}/${parts}` })) : [{ f }]));
jobs.sort((a, b) => !!b.part - !!a.part || (b.f === 'site.test.mjs') - (a.f === 'site.test.mjs')); // the long ones first

// --test-force-exit ends each process once its tests have reported. The pages stay open until then (KIT_KEEP): one closed while
// it still had work under way failed the run after every test had passed.
const t0 = Date.now(), sum = { tests: 0, pass: 0, fail: 0, skipped: 0 }, bad = [];
const one = (j) => new Promise((done) => {
  const p = spawn(process.execPath, ['--test', '--test-force-exit', '--test-reporter=spec', ...only, 'test/' + j.f], { cwd: root, env: { ...process.env, KIT_KEEP: '1', ...(j.part ? { KIT_PART: j.part } : {}) } });
  let out = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => {
    const name = j.f + (j.part ? ` part ${j.part}` : '');
    for (const k of Object.keys(sum)) sum[k] += +(new RegExp(`^\\S+ ${k} (\\d+)$`, 'm').exec(out)?.[1] || 0);
    if (code) bad.push(name);
    // what passed needs its lines, not its totals
    console.log(`\n${code ? '✖' : '✔'} ${name}`);
    console.log(code ? out : out.split('\n').filter((l) => l && !/^\S+ (tests|suites|pass|fail|cancelled|skipped|todo|duration_ms) /.test(l)).map((l) => '  ' + l).join('\n'));
    done();
  });
});
await Promise.all(Array.from({ length: cores + 1 }, async () => { while (jobs.length) await one(jobs.shift()); }));
console.log(`\n${sum.tests} tests, ${sum.pass} passed, ${sum.fail} failed, ${sum.skipped} skipped, in ${Math.round((Date.now() - t0) / 1000)} s${bad.length ? `. Failed: ${bad.join(', ')}` : ''}`);
process.exit(bad.length ? 1 : 0);

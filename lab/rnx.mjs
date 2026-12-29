import { execFileSync, spawn } from 'node:child_process';
execFileSync('node', ['tools/site.mjs', '/tmp/dist1'], { stdio: 'ignore' });
const go = (seed, b) => new Promise((k) => { const c = spawn('node', ['test/browser/random.mjs', '--site', '/tmp/dist1', '--browser', b, '--minutes', '6.5', '--seed', seed]); let o = ''; c.stdout.on('data', (d) => o += d); c.stderr.on('data', (d) => o += d); c.on('close', () => { console.log('=== ' + seed + ' ' + b + '\n' + o); k(); }); });
await Promise.all([go(process.env.SEED || '9000', 'chrome'), go('9500', 'firefox'), go('9800', 'webkit')]);

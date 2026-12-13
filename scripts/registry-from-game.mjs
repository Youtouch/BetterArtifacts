// Runs a simple canvas game in a stand-in browser to write .ba/registry.json without opening it.
// Usage: node scripts/registry-from-game.mjs examples/jumper [game.js]
import fs from 'node:fs';
import path from 'node:path';
import { fakeBrowser, RUNTIME_SRC } from '../test/fake-browser.js';
import { Store } from '../src/server/store.js';

const dir = path.resolve(process.argv[2] || '.');
const entry = process.argv[3] || 'game.js';
const store = new Store(dir);
const b = fakeBrowser({ boot: { tuning: store.tuning() } });
b.run(RUNTIME_SRC, 'runtime.js');
b.run(fs.readFileSync(path.join(dir, entry), 'utf8'), entry);
const reg = store.saveRegistry(b.win.ba.registry());
console.log(`${Object.keys(reg.knobs).length} knobs -> ${path.relative(process.cwd(), store.p.registry)}`);

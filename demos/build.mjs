#!/usr/bin/env node
// Bundles a demo's scene (demos/<name>/main.js and the shared demos/lib) into examples/<name>/scene.js, one file that its
// page loads and tools/build.mjs puts inside the page.   node demos/build.mjs [name …]      (npm install first)
import * as esbuild from 'esbuild';
import { readdirSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), names = process.argv.slice(2);
for (const d of names.length ? names : readdirSync(here).filter((d) => existsSync(join(here, d, 'main.js')))) {
  const outfile = join(here, '..', 'examples', d, 'scene.js'); mkdirSync(dirname(outfile), { recursive: true });
  await esbuild.build({ entryPoints: [join(here, d, 'main.js')], bundle: true, minify: true, format: 'iife', target: ['chrome100', 'safari15.4', 'firefox110'], outfile, legalComments: 'inline', loader: { '.woff2': 'dataurl', '.webp': 'dataurl', '.jpg': 'dataurl', '.glsl': 'text' }, logLevel: 'warning' });
  console.log(`${d}: ${Math.round(statSync(outfile).size / 1024)} KB`);
}

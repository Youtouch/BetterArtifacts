#!/usr/bin/env node
// Builds the Blender add-on, one zip for Blender 4.0 and newer: engines/blender/betterartifacts with the kit's version, the page
// maker and the notes reader from connect/apps, the empty review page (tools/connect.mjs template) and the licence files.
//   betterartifacts-blender-X.Y.Z.zip   Preferences > Add-ons > Install from Disk, or drop it on Blender's window
// Usage: node tools/blender-addon.mjs [out=dist] [--no-zip]     --no-zip leaves the folder, out/blender/betterartifacts
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { licenseText } from './engines.mjs';
import { pageTemplate } from './connect.mjs';
import { kitVersion } from './version.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const BLENDER_ADDON = join(root, 'engines/blender/betterartifacts');

export function stageBlender(out) {
  const dir = join(out, 'blender/betterartifacts'), v = kitVersion();
  rmSync(dirname(dir), { recursive: true, force: true });
  cpSync(BLENDER_ADDON, dir, { recursive: true, filter: (f) => !/(^|[\\/])(__pycache__|\.DS_Store)([\\/]|$)/.test(relative(BLENDER_ADDON, f)) });
  const set = (file, from, to) => {
    const was = readFileSync(join(dir, file), 'utf8'), now = was.replace(from, to);
    if (now === was) throw new Error(`${file}: no version to set`);
    writeFileSync(join(dir, file), now);
  };
  set('blender_manifest.toml', /^version = .*$/m, `version = "${v}"`);
  set('__init__.py', /"version": \(0, 0, 0\).*$/m, `"version": (${v.split('.').join(', ')}),`);
  for (const f of ['review_page.py', 'review_notes.py']) cpSync(join(root, 'connect/apps', f), join(dir, f));
  writeFileSync(join(dir, 'template.html'), pageTemplate());
  writeFileSync(join(dir, 'LICENSE.txt'), licenseText());
  writeFileSync(join(dir, 'NOTICE.txt'), readFileSync(join(root, 'NOTICE'), 'utf8'));
  writeFileSync(join(dir, 'README.md'), readFileSync(join(root, 'engines/blender/README.md'), 'utf8'));
  return dir;
}

export function buildBlender({ out = join(root, 'dist'), zip = true } = {}) {
  out = resolve(out); // zip runs in another folder
  mkdirSync(out, { recursive: true });
  const dir = stageBlender(out);
  if (!zip) return dir;
  const file = join(out, `betterartifacts-blender-${kitVersion()}.zip`);
  rmSync(file, { force: true });
  execFileSync('zip', ['-qrX', file, 'betterartifacts'], { cwd: dirname(dir) }); // one folder in the zip: 4.0 and 4.1 need it, 4.2 takes it
  return file;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = process.argv.slice(2), out = args.find((a) => !a.startsWith('--'));
  console.log(relative(process.cwd(), buildBlender({ out: out ? resolve(out) : undefined, zip: !args.includes('--no-zip') })));
}

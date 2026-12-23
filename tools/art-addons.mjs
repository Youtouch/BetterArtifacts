#!/usr/bin/env node
// Builds the add-ons for art apps, ready for the release:
//   betterartifacts-krita-X.Y.Z.zip       for Krita's Tools > Scripts > Import Python Plugin from File
// Usage: node tools/art-addons.mjs [out=dist] [--no-zip]
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { kitVersion } from './version.mjs';
import { licenseText } from './engines.mjs';
import { pageTemplate } from './connect.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const copy = (from, to) => cpSync(from, to, { recursive: true, filter: (src) => !/(__pycache__|\.DS_Store|Thumbs\.db)$/.test(src) });
function zip(dir, file) { // with entries for the folders: Krita looks for the plugin's own
  rmSync(file, { force: true });
  execFileSync('zip', ['-qrX', file, '.'], { cwd: dir });
  return file;
}
/** Krita's plugin folder as it's installed: betterartifacts.desktop and betterartifacts/, with the empty page and what fills it. */
export function stageKrita(dir) {
  rmSync(dir, { recursive: true, force: true });
  copy(join(root, 'engines/krita/betterartifacts'), join(dir, 'betterartifacts'));
  copy(join(root, 'engines/krita/betterartifacts.desktop'), join(dir, 'betterartifacts.desktop'));
  copy(join(root, 'connect/apps/review_page.py'), join(dir, 'betterartifacts/review_page.py'));
  writeFileSync(join(dir, 'betterartifacts/template.html'), pageTemplate());
  writeFileSync(join(dir, 'betterartifacts/LICENSE.txt'), licenseText());
  writeFileSync(join(dir, 'betterartifacts/NOTICE.txt'), readFileSync(join(root, 'NOTICE'), 'utf8'));
  return dir;
}
export function buildArtAddons({ out = join(root, 'dist'), zips = true } = {}) {
  const v = kitVersion(), made = [];
  mkdirSync(out, { recursive: true });
  const krita = stageKrita(join(out, 'krita'));
  made.push(zips ? zip(krita, join(out, `betterartifacts-krita-${v}.zip`)) : krita);
  if (zips) rmSync(krita, { recursive: true, force: true });
  return made;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), zips = !args.includes('--no-zip'), out = args.find((a) => !a.startsWith('--'));
  for (const p of buildArtAddons({ out: out ? resolve(out) : undefined, zips })) console.log(relative(process.cwd(), p));
}

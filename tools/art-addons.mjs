#!/usr/bin/env node
// Builds the add-ons for art apps, ready for the release:
//   betterartifacts-krita-X.Y.Z.zip                  for Krita's Tools > Scripts > Import Python Plugin from File
//   betterartifacts-aseprite-X.Y.Z.aseprite-extension  double-click, or Edit > Preferences > Extensions > Add Extension
//   betterartifacts-photoshop-X.Y.Z.zip              a script and its empty page, for File > Scripts > Browse
//   betterartifacts-after-effects-X.Y.Z.zip          a panel and its empty page, for After Effects' ScriptUI Panels folder
//   betterartifacts-nuke-X.Y.Z.zip                   a folder for ~/.nuke
//   betterartifacts-maya-X.Y.Z.zip                   a Python package for Maya's scripts folder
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
  for (const f of ['review_page.py', 'review_notes.py']) copy(join(root, 'connect/apps', f), join(dir, 'betterartifacts', f));
  writeFileSync(join(dir, 'betterartifacts/template.html'), pageTemplate());
  writeFileSync(join(dir, 'betterartifacts/LICENSE.txt'), licenseText());
  writeFileSync(join(dir, 'betterartifacts/NOTICE.txt'), readFileSync(join(root, 'NOTICE'), 'utf8'));
  return dir;
}
/** The Aseprite extension: package.json with this version, the script and the empty page. */
export function stageAseprite(dir) {
  rmSync(dir, { recursive: true, force: true });
  copy(join(root, 'engines/aseprite'), dir);
  writeFileSync(join(dir, 'package.json'), readFileSync(join(root, 'engines/aseprite/package.json'), 'utf8').replace('"version": "0.0.0"', `"version": "${kitVersion()}"`));
  writeFileSync(join(dir, 'template.html'), pageTemplate());
  writeFileSync(join(dir, 'LICENSE.txt'), licenseText());
  return dir;
}
export function stagePhotoshop(dir) {
  rmSync(dir, { recursive: true, force: true });
  const to = join(dir, 'BetterArtifacts for Photoshop');
  copy(join(root, 'engines/photoshop'), to);
  writeFileSync(join(to, 'Review page.html'), pageTemplate());
  writeFileSync(join(to, 'LICENSE.txt'), licenseText());
  return dir;
}
export function stageAfterEffects(dir) {
  rmSync(dir, { recursive: true, force: true });
  const to = join(dir, 'BetterArtifacts for After Effects');
  copy(join(root, 'engines/after-effects'), to);
  writeFileSync(join(to, 'BetterArtifacts Review.html'), pageTemplate());
  writeFileSync(join(to, 'LICENSE.txt'), licenseText());
  return dir;
}
/** Nuke and Maya: the app's own few files, the window and the lists they share (connect/apps) and the empty page. */
function stagePython(from, dir, pack) {
  rmSync(dir, { recursive: true, force: true });
  copy(join(root, from), dir);
  const to = join(dir, pack);
  for (const f of ['review_desk.py', 'review_window.py', 'review_notes.py', 'review_page.py']) copy(join(root, 'connect/apps', f), join(to, f));
  writeFileSync(join(to, 'template.html'), pageTemplate());
  writeFileSync(join(to, 'LICENSE.txt'), licenseText());
  writeFileSync(join(to, 'NOTICE.txt'), readFileSync(join(root, 'NOTICE'), 'utf8'));
  return to;
}
export function stageNuke(dir) { stagePython('engines/nuke', join(dir, 'betterartifacts'), 'betterartifacts_nuke'); return dir; }
export function stageMaya(dir) { stagePython('engines/maya', dir, 'betterartifacts_maya'); return dir; }
export function buildArtAddons({ out = join(root, 'dist'), zips = true } = {}) {
  out = resolve(out); // zip runs in another folder
  const v = kitVersion(), made = [];
  mkdirSync(out, { recursive: true });
  for (const [name, stage, ext] of [['krita', stageKrita, 'zip'], ['aseprite', stageAseprite, 'aseprite-extension'], ['photoshop', stagePhotoshop, 'zip'],
    ['after-effects', stageAfterEffects, 'zip'], ['nuke', stageNuke, 'zip'], ['maya', stageMaya, 'zip']]) {
    const dir = stage(join(out, name));
    made.push(zips ? zip(dir, join(out, `betterartifacts-${name}-${v}.${ext}`)) : dir);
    if (zips) rmSync(dir, { recursive: true, force: true });
  }
  return made;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), zips = !args.includes('--no-zip'), out = args.find((a) => !a.startsWith('--'));
  for (const p of buildArtAddons({ out: out ? resolve(out) : undefined, zips })) console.log(relative(process.cwd(), p));
}

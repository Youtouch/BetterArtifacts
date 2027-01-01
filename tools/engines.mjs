#!/usr/bin/env node
// Builds the engine packages from engines/, ready for the stores and the release:
//   godot-addon/                     what the Godot Asset Library downloads (the godot-addon branch): addons/betterartifacts,
//                                    LICENSE.md with the copyright line the Asset Library asks for, and a .gitattributes
//                                    that keeps everything else out of the download
//   betterartifacts-godot-X.Y.Z.zip   addons/betterartifacts, to unzip into a Godot project
//   betterartifacts-unreal-X.Y.Z-UE5.8.zip  one per engine version (Fab takes one plugin per zip, one zip per engine
//                                    version): BetterArtifacts.uplugin at the root, Source, Content, Config, Resources,
//                                    no Binaries or Intermediate
//   betterartifacts-unity-X.Y.Z.tgz   the Unity package with the empty review page in it, for the Package Manager's
//                                    "Install package from tarball"
//   betterartifacts-unreal-python-X.Y.Z.zip  the Unreal plugin without its C++ menu: Python only, so it needs no compiler and
//                                    fits every Unreal 5. BetterArtifacts/ at the root, to unzip into Plugins
// Usage: node tools/engines.mjs [out=dist] [--unreal 5.6,5.7,5.8,5.9] [--no-zip]
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { kitVersion } from './version.mjs';
import { pageTemplate } from './connect.mjs';
import { readWords, speakScript } from './words.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const GODOT_ADDON = join(root, 'engines/godot/addons/betterartifacts');
export const UNITY_PACKAGE = join(root, 'engines/unity');
export const UNREAL_PLUGIN = join(root, 'engines/unreal/BetterArtifacts');
// Files an engine makes on its own, and clutter the stores reject.
const SKIP = /(^|[\\/])(__pycache__|\.DS_Store|Thumbs\.db|Binaries|Intermediate|Saved|DerivedDataCache|\.godot|\.import)([\\/]|$)/;

/** "Copyright 2026 the BetterArtifacts authors", from NOTICE. */
export function copyrightLine() {
  const m = /^Copyright .+$/m.exec(readFileSync(join(root, 'NOTICE'), 'utf8'));
  if (!m) throw new Error('NOTICE has no Copyright line');
  return m[0];
}
/** The Apache license with the copyright statement on top (the Godot stores ask for one with the year and holder). */
export function licenseText() {
  return `${copyrightLine()}\n\nLicensed under the Apache License, Version 2.0 (below). See NOTICE.txt.\n\n${readFileSync(join(root, 'LICENSE'), 'utf8')}`;
}
const copy = (from, to) => cpSync(from, to, { recursive: true, filter: (src) => !SKIP.test(relative(from, src)) });

/** Every file under dir, as forward-slash paths relative to it. */
export function listFiles(dir, base = dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    statSync(p).isDirectory() ? listFiles(p, base, out) : out.push(relative(base, p).split('\\').join('/'));
  }
  return out;
}

export function stageGodot(out) {
  const dir = join(out, 'godot-addon'), addon = join(dir, 'addons/betterartifacts');
  rmSync(dir, { recursive: true, force: true });
  copy(GODOT_ADDON, addon);
  writeFileSync(join(addon, 'LICENSE.md'), licenseText());
  writeFileSync(join(addon, 'NOTICE.txt'), readFileSync(join(root, 'NOTICE'), 'utf8'));
  writeFileSync(join(addon, 'README.md'), readFileSync(join(root, 'engines/godot/README.md'), 'utf8'));
  writeFileSync(join(addon, 'template.html'), pageTemplate()); // the empty review page the Review dock fills in
  writeFileSync(join(dir, 'LICENSE.md'), licenseText());
  writeFileSync(join(dir, 'README.md'), readFileSync(join(root, 'engines/godot/README.md'), 'utf8'));
  // The Asset Library downloads the commit as a zip: only addons/ goes in it.
  writeFileSync(join(dir, '.gitattributes'), '/** export-ignore\n/addons !export-ignore\n/addons/** !export-ignore\n');
  return dir;
}

/** The Unity package as npm packs one (what Unity's "Install package from tarball" reads): everything under package/. */
export function stageUnity(out) {
  const dir = join(out, 'unity'), to = join(dir, 'package');
  rmSync(dir, { recursive: true, force: true });
  copy(UNITY_PACKAGE, to);
  const meta = (guid, importer) => `fileFormatVersion: 2\nguid: ${guid}\n${importer}:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`;
  // Unity ignores a file without a .meta in an installed package
  for (const [name, text, guid] of [['Editor/template.html', pageTemplate(), 'b2f1c6a94d0e4f7c8a53d9e07c41b6f2'], ['LICENSE.md', licenseText(), '5d0c7be1f3a24986b0e27a9d64c8f135'], ['NOTICE.md', readFileSync(join(root, 'NOTICE'), 'utf8'), 'c93e5a10b7d84e2f96f1408b3ad27e6c']]) {
    writeFileSync(join(to, name), text);
    writeFileSync(join(to, `${name}.meta`), meta(guid, 'TextScriptImporter'));
  }
  return dir;
}

/** The Review menu's folder for Unreal's Content/Python: the menu, the notes reader, the page maker and the empty page. */
export function addUnrealPanel(python) {
  const dir = join(python, 'review_kit_panel');
  copy(join(root, 'engines/unreal/review_kit_panel'), dir);
  for (const f of ['review_notes.py', 'review_page.py']) writeFileSync(join(dir, f), readFileSync(join(root, 'connect/apps', f), 'utf8'));
  writeFileSync(join(dir, 'template.html'), pageTemplate());
  return dir;
}

/** What the review window is made of, by its folder in Unreal's Content/Python: Unreal's own part, and the one every engine shares. */
export const UNREAL_WINDOW = { review_window: 'engines/unreal/review_window', review_kit_core: 'engines/window/review_kit_core' };
/** The words of the review and of its window in other languages. */
export function windowWords() {
  const [kit, own] = ['kit/words.txt', 'engines/window/words.txt'].map((f, i) => readWords((i ? readFileSync(join(root, 'kit/words.txt'), 'utf8').match(/^@ .+$/gm).join('\n') + '\n\n' : '') + readFileSync(join(root, f), 'utf8')));
  return { names: kit.names, lines: Object.fromEntries(Object.keys(kit.names).map((l) => [l, { ...kit.lines[l], ...own.lines[l] }])) };
}
/** Puts the review window in a Content/Python, with the empty page it fills in. */
export function addUnrealWindow(python) {
  for (const [name, from] of Object.entries(UNREAL_WINDOW)) copy(join(root, from), join(python, name));
  writeFileSync(join(python, 'review_kit_core/template.html'), pageTemplate());
  writeFileSync(join(python, 'review_kit_core/words.json'), JSON.stringify(windowWords()));
  writeFileSync(join(python, 'review_kit_core/speak.js'), speakScript());
  rmSync(join(python, 'review_window/template.html'), { force: true }); // where it was up to 0.39
  return join(python, 'review_window');
}

/** The plugin with no Source: Unreal loads a plugin that has only content, and runs its Content/Python/init_unreal.py. */
export function stageUnrealPython(out) {
  const top = join(out, 'unreal-python'), dir = join(top, 'BetterArtifacts');
  rmSync(top, { recursive: true, force: true });
  copy(UNREAL_PLUGIN, dir);
  rmSync(join(dir, 'Source'), { recursive: true });
  addUnrealPanel(join(dir, 'Content/Python'));
  addUnrealWindow(join(dir, 'Content/Python'));
  copy(join(root, 'engines/unreal/examples'), join(dir, 'Examples')); // outside of Content/Python, or Unreal would run them
  const file = join(dir, 'BetterArtifacts.uplugin'), p = JSON.parse(readFileSync(file, 'utf8'));
  delete p.Modules;
  delete p.EngineVersion; // it fits them all: with one, other versions would ask about it
  writeFileSync(file, JSON.stringify(p, null, '\t') + '\n');
  writeFileSync(join(dir, 'LICENSE.txt'), licenseText());
  writeFileSync(join(dir, 'NOTICE.txt'), readFileSync(join(root, 'NOTICE'), 'utf8'));
  return top;
}

export function stageUnreal(out, engineVersion) {
  const dir = join(out, `unreal-${engineVersion}/BetterArtifacts`);
  rmSync(dirname(dir), { recursive: true, force: true });
  copy(UNREAL_PLUGIN, dir);
  addUnrealPanel(join(dir, 'Content/Python'));
  addUnrealWindow(join(dir, 'Content/Python'));
  copy(join(root, 'engines/unreal/examples'), join(dir, 'Examples'));
  const file = join(dir, 'BetterArtifacts.uplugin');
  writeFileSync(file, readFileSync(file, 'utf8').replace(/("EngineVersion":\s*")[^"]*(")/, `$1${fullEngineVersion(engineVersion)}$2`));
  writeFileSync(join(dir, 'LICENSE.txt'), licenseText());
  writeFileSync(join(dir, 'NOTICE.txt'), readFileSync(join(root, 'NOTICE'), 'utf8'));
  return dir;
}
export const fullEngineVersion = (v) => (String(v).split('.').length === 2 ? `${v}.0` : String(v));
export function pluginEngineVersion() { return JSON.parse(readFileSync(join(UNREAL_PLUGIN, 'BetterArtifacts.uplugin'), 'utf8')).EngineVersion.split('.').slice(0, 2).join('.'); }

function zip(dir, file) {
  rmSync(file, { force: true });
  execFileSync('zip', ['-qrX', resolve(file), '.'], { cwd: dir }); // zip runs in another folder, so the name can't be relative
  return file;
}

/** Stages (and zips) every engine package. Returns the paths it made. */
export function buildEngines({ out = join(root, 'dist'), unreal = [pluginEngineVersion()], zips = true } = {}) {
  const v = kitVersion(), made = [];
  mkdirSync(out, { recursive: true });
  const work = join(out, 'engines');
  const godot = stageGodot(work);
  made.push(godot);
  if (zips) {
    const only = join(work, 'godot-zip');
    rmSync(only, { recursive: true, force: true });
    copy(join(godot, 'addons'), join(only, 'addons'));
    made.push(zip(only, join(out, `betterartifacts-godot-${v}.zip`)));
  }
  for (const ev of unreal) {
    const dir = stageUnreal(work, ev);
    made.push(zips ? zip(dir, join(out, `betterartifacts-unreal-${v}-UE${ev}.zip`)) : dir);
  }
  return made;
}

/** The downloads for people without an agent or Node: the Unity package and the Unreal plugin that needs no compiler. */
export function buildEditorAddons({ out = join(root, 'dist'), zips = true } = {}) {
  const v = kitVersion(), work = join(out, 'engines');
  mkdirSync(out, { recursive: true });
  const unity = stageUnity(work), unreal = stageUnrealPython(work);
  if (!zips) return [unity, unreal];
  const tgz = join(out, `betterartifacts-unity-${v}.tgz`);
  rmSync(tgz, { force: true });
  execFileSync('tar', ['-czf', resolve(tgz), 'package'], { cwd: unity });
  return [tgz, zip(unreal, resolve(out, `betterartifacts-unreal-python-${v}.zip`))];
}

const main = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (main) {
  const args = process.argv.slice(2), flag = (f) => args.indexOf(f);
  const u = flag('--unreal'), unreal = u >= 0 ? args[u + 1].split(',').map((s) => s.trim()).filter(Boolean) : undefined;
  const out = args.find((a, i) => !a.startsWith('--') && !(u >= 0 && i === u + 1));
  const to = { out: out ? resolve(out) : undefined, zips: flag('--no-zip') < 0 };
  for (const p of [...buildEngines({ ...to, unreal }), ...buildEditorAddons(to)]) {
    console.log(relative(process.cwd(), p) || basename(p));
  }
}

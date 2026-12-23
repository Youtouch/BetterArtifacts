#!/usr/bin/env node
// Builds the engine packages from engines/, ready for the stores and the release:
//   godot-addon/                     what the Godot Asset Library downloads (the godot-addon branch): addons/betterartifacts,
//                                    LICENSE.md with the copyright line the Asset Library asks for, and a .gitattributes
//                                    that keeps everything else out of the download
//   betterartifacts-godot-X.Y.Z.zip   addons/betterartifacts, to unzip into a Godot project
//   betterartifacts-unreal-X.Y.Z-UE5.8.zip  one per engine version (Fab takes one plugin per zip, one zip per engine
//                                    version): BetterArtifacts.uplugin at the root, Source, Content, Config, Resources,
//                                    no Binaries or Intermediate
// Usage: node tools/engines.mjs [out=dist] [--unreal 5.6,5.7,5.8] [--no-zip]
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { kitVersion } from './version.mjs';
import { pageTemplate } from './connect.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const GODOT_ADDON = join(root, 'engines/godot/addons/betterartifacts');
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

export function stageUnreal(out, engineVersion) {
  const dir = join(out, `unreal-${engineVersion}/BetterArtifacts`);
  rmSync(dirname(dir), { recursive: true, force: true });
  copy(UNREAL_PLUGIN, dir);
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
  execFileSync('zip', ['-qrX', file, '.'], { cwd: dir });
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

const main = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (main) {
  const args = process.argv.slice(2), flag = (f) => args.indexOf(f);
  const u = flag('--unreal'), unreal = u >= 0 ? args[u + 1].split(',').map((s) => s.trim()).filter(Boolean) : undefined;
  const out = args.find((a, i) => !a.startsWith('--') && !(u >= 0 && i === u + 1));
  for (const p of buildEngines({ out: out ? resolve(out) : undefined, unreal, zips: flag('--no-zip') < 0 })) {
    console.log(relative(process.cwd(), p) || basename(p));
  }
}

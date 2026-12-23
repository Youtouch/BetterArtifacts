#!/usr/bin/env node
// One version for a release: the kit's VERSION (kit/review-kit.js) is the source; package.json, the Unity package,
// the Godot add-on and the Unreal plugin follow it. The Review Format has its own version (spec/), which changes far
// less often.
//   node tools/version.mjs              copy the kit's version into every package, and the Unreal bridge into the plugin
//   node tools/version.mjs --check [v]  exit 1 if they differ (and, with v or vX.Y.Z, if the kit is not that version)
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Each package file: how to read its version and how to write one.
const json = { read: (t) => JSON.parse(t).version, write: (t, v) => t.replace(/("version":\s*")[^"]*(")/, `$1${v}$2`) };
const FILES = {
  'package.json': json,
  'engines/unity/package.json': json,
  '.claude-plugin/plugin.json': json, // Claude Code offers people an update only when this changes
  'plugin.json': json,
  'gemini-extension.json': json,
  'engines/godot/addons/betterartifacts/plugin.cfg': {
    read: (t) => /^version="([^"]*)"/m.exec(t)?.[1], write: (t, v) => t.replace(/^version="[^"]*"/m, `version="${v}"`) },
  // Unreal wants a whole number that grows with each release too: 0.27.4 -> 2704 (major * 10000 + minor * 100 + patch).
  'engines/unreal/BetterArtifacts/BetterArtifacts.uplugin': {
    read: (t) => { const p = JSON.parse(t); return p.Version === pluginNumber(p.VersionName) ? p.VersionName : `${p.VersionName} (Version ${p.Version})`; },
    write: (t, v) => t.replace(/("VersionName":\s*")[^"]*(")/, `$1${v}$2`).replace(/("Version":\s*)\d+/, `$1${pluginNumber(v)}`) },
};
export function pluginNumber(v) { const [a, b, c] = String(v).split('.').map(Number); return a * 10000 + b * 100 + c; }
// The plugin carries the Unreal bridge in its Content/Python: the copy follows engines/unreal/review_kit_bridge.py.
const COPIES = [['engines/unreal/review_kit_bridge.py', 'engines/unreal/BetterArtifacts/Content/Python/review_kit_bridge.py']];
const text = (f) => readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n');
export function staleCopies() { return COPIES.filter(([a, b]) => { try { return text(a) !== text(b); } catch { return true; } }).map(([, b]) => b); }
export function kitVersion() {
  const m = /const VERSION = '(\d+\.\d+\.\d+)';/.exec(readFileSync(join(root, 'kit/review-kit.js'), 'utf8'));
  if (!m) throw new Error('no VERSION in kit/review-kit.js');
  return m[1];
}
export const CANONICAL = 'https://github.com/Youtouch/BetterArtifacts';
// The provenance mark every built page carries: which kit made it and where the official one lives.
export function generator() { return `BetterArtifacts ${kitVersion()} (${CANONICAL})`; }
export function generatorTag(html) {
  if (/<meta\s+name=["']generator["']/i.test(html)) return html;
  const tag = `<meta name="generator" content="${generator()}">`;
  return /<meta\s+charset[^>]*>/i.test(html) ? html.replace(/<meta\s+charset[^>]*>/i, (m) => `${m}\n${tag}`)
    : /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => `${m}\n${tag}`) : html;
}
export function versions() { return Object.fromEntries(Object.entries(FILES).map(([f, x]) => [f, x.read(readFileSync(join(root, f), 'utf8'))])); }

const main = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
const args = main ? process.argv.slice(2) : null, v = main ? kitVersion() : null;
if (!main) { /* imported */ } else if (args[0] === '--check') {
  const want = args[1]?.replace(/^v/, ''), off = Object.entries(versions()).filter(([, x]) => x !== v);
  for (const [f, x] of off) console.log(`${f} is ${x}, the kit is ${v}: run node tools/version.mjs`);
  for (const f of staleCopies()) console.log(`${f} is not the current Unreal bridge: run node tools/version.mjs`);
  if (want && want !== v) console.log(`the tag says ${want}, the kit is ${v}`);
  if (off.length || staleCopies().length || (want && want !== v)) process.exit(1);
  console.log(`all at ${v}`);
} else {
  for (const [f, x] of Object.entries(FILES)) {
    const was = readFileSync(join(root, f), 'utf8'), next = x.write(was, v);
    if (next !== was) { writeFileSync(join(root, f), next); console.log(`${f}: ${v}`); }
  }
  for (const f of staleCopies()) { copyFileSync(join(root, COPIES.find(([, b]) => b === f)[0]), join(root, f)); console.log(`${f}: copied from the Unreal bridge`); }
}

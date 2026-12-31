#!/usr/bin/env node
// The Unreal review window to try in a browser, in one file: node tools/unreal-try.mjs [out.html]
// The window is the real one (engines/window/review_kit_core); a stand-in answers it in Unreal's place, with the frames of the
// bullet trail example. Needs Python, which makes the window's pages as it does inside Unreal.
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { addUnrealWindow, windowWords } from './engines.mjs';
import { speakScript } from './words.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), here = join(root, 'tools/unreal-try'), read = (...p) => readFileSync(join(...p), 'utf8');
/** The Python there is, or null. */
export const findPython = () => ['python3', 'python'].find((p) => { try { execFileSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 9))'], { stdio: 'ignore' }); return true; } catch { return false; } }) || null;

export function tryPage(python = findPython()) {
  if (!python) throw Object.assign(new Error('no Python 3.9 or newer here'), { code: 'NO_PYTHON' });
  const work = mkdtempSync(join(tmpdir(), 'rk-try-'));
  let pages;
  try {
    addUnrealWindow(work);
    pages = JSON.parse(execFileSync(python, [join(here, 'pages.py'), work], { encoding: 'utf8', maxBuffer: 1 << 27, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }));
  } finally { rmSync(work, { recursive: true, force: true }); }
  // the kit is in both review pages: once in the file is enough
  const from = pages.effect.lastIndexOf('<script>', pages.effect.indexOf('(function reviewKit() {')), at = from + '<script>'.length, end = pages.effect.indexOf('</script>', at), kit = pages.effect.slice(at, end);
  if (from < 0 || !kit.includes('ReviewKit') || !pages.game.includes(kit)) throw new Error('the kit is not where it was in the review page');
  for (const k of Object.keys(pages.setups)) pages[k] = pages[k].replace(kit, () => '/*RK-KIT*/');
  const example = read(root, 'examples/bullet-trail/index.html'), config = /<script type="application\/json" id="rk-config">[\s\S]*?<\/script>/.exec(example)[0];
  const inert = (id, text) => `<script type="text/plain" id="${id}">${text}</script>\n`;
  const json = (id, x) => `<script type="application/json" id="${id}">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>\n`;
  const data = inert('kit', kit) + json('words', { ...windowWords(), script: speakScript() }) + `<script type="application/json" id="pages">${JSON.stringify(pages).replace(/</g, '\\u003c')}</script>\n` + config
    + `\n<script>const MOUNTS={};window.ReviewKit={mount:(n,f)=>{MOUNTS[n]=f}};</script>\n<script>\n${read(root, 'examples/bullet-trail/shots.js')}\n</script>\n<script>\n${read(root, 'examples/bullet-trail/trail.js')}\n</script>\n<script>\n${read(root, 'engines/window/review_kit_core/join.js').replaceAll('RK-ENGINE', 'Unreal')}\n</script>\n<script>\n${read(here, 'things.js')}\n</script>\n<script>\n${read(here, 'screens.js')}\n</script>\n<script>\n${read(here, 'editor.js')}\n</script>`;
  return read(here, 'page.html').replace('<!--DATA-->', () => data);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const out = resolve(process.argv[2] || 'unreal-try.html');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, tryPage());
  console.log(`built ${out} (${(readFileSync(out).length / 1048576).toFixed(1)} MB, one file)`);
}

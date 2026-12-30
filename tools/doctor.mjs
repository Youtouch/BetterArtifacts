// `node tools/review.mjs doctor` : one command that tells an agent what's missing before a review.
// Run it from the game project's root. Each line starts with ok, fix or note; a fix line says what to run.
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync, writeFileSync, renameSync, unlinkSync, copyFileSync, appendFileSync, cpSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..');
const UNITY_PACKAGE = 'io.github.youtouch.betterartifacts'; // engines/unity/package.json
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GODOT_ADDON = join(KIT, 'engines/godot/addons/betterartifacts'); // the Godot add-on, as the Asset Library ships it
const UNREAL_PLUGIN = join(KIT, 'engines/unreal/BetterArtifacts'); // the Unreal plugin, as Fab ships it
const UNITY_WINDOW = ['ReviewNotes.cs', 'ReviewNotesWindow.cs']; // Tools > Review Kit > Review Notes, beside ReviewKitBridge.cs
const cfgVersion = (file) => { try { return readFileSync(file, 'utf8').match(/^version="([^"]*)"/m)?.[1] ?? null; } catch { return null; } };
const same = (a, b) => { try { return readFileSync(a, 'utf8').replace(/\r\n/g, '\n') === readFileSync(b, 'utf8').replace(/\r\n/g, '\n'); } catch { return false; } };

/** Which engine the folder holds: unity, unreal, godot or web. */
export function detectEngine(root) {
  if (existsSync(join(root, 'Assets')) && existsSync(join(root, 'ProjectSettings'))) return 'unity';
  try { if (readdirSync(root).some((f) => f.endsWith('.uproject'))) return 'unreal'; } catch {}
  if (existsSync(join(root, 'project.godot'))) return 'godot';
  return 'web';
}

/** Writes the empty review page an editor panel fills in, unless this one is there already. True when it did. */
async function putTemplate(file) {
  const { pageTemplate } = await import('./connect.mjs'), html = pageTemplate();
  try { if (readFileSync(file, 'utf8') === html) return false; } catch {}
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  return true;
}

/** Every file called `name` under dir, skipping folders an engine rebuilds (Library, Intermediate...). */
function findAll(dir, name, depth = 8, out = []) {
  if (depth < 0) return out;
  let list = [];
  try { list = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of list) {
    if (e.isDirectory()) {
      if (!/^(\.|Library|Temp|Logs|obj|Intermediate|Saved|Binaries|DerivedDataCache|node_modules)/.test(e.name)) findAll(join(dir, e.name), name, depth - 1, out);
    } else if (e.name === name) out.push(join(dir, e.name));
  }
  return out;
}

/**
 * Sends one JSON command to the editor through ReviewKit/inbox and waits for ReviewKit/outbox/<name>.json.
 * Returns { answer } or { timeout: true, unread } (unread: the command is still in the inbox, so nothing read it;
 * it is taken back so the editor doesn't run it later).
 */
export async function askEditor({ root = process.cwd(), cmd, name = cmd?.cmd || 'command', timeout = 30000, keepAnswer = true } = {}) {
  const inbox = join(root, 'ReviewKit/inbox'), outbox = join(root, 'ReviewKit/outbox');
  const file = name.replace(/\.json$/, '').replace(/[^\w.-]/g, '_') + '.json', ans = join(outbox, file), cmdFile = join(inbox, file);
  mkdirSync(inbox, { recursive: true });
  try { unlinkSync(ans); } catch {}
  writeFileSync(cmdFile.replace(/\.json$/, '.tmp'), JSON.stringify(cmd));
  renameSync(cmdFile.replace(/\.json$/, '.tmp'), cmdFile);
  for (let t = 0; t < timeout; t += 250) {
    await sleep(250);
    let answer = null;
    try { answer = JSON.parse(readFileSync(ans, 'utf8')); } catch {}
    if (answer) { if (!keepAnswer) try { unlinkSync(ans); } catch {} return { answer, file: ans }; }
  }
  const unread = existsSync(cmdFile);
  if (unread) try { unlinkSync(cmdFile); } catch {}
  return { timeout: true, unread };
}

const NO_ANSWER = {
  unity: (unread) => unread
    ? 'Unity did not read the command: is the editor open on this project? Ask the developer to click into the Unity window once (it compiles new scripts only with focus), then read the Console for a red compile error naming ReviewKitBridge.cs. In Play mode it waits for Edit mode. Answers only while Unity is in front: Preferences > General > Interaction Mode: No Throttling. Editor closed: use batch mode (quickstart step 6).'
    : 'Unity took the command but wrote no answer yet: read the Unity Console for an error, or wait longer (--timeout)',
  unreal: (unread) => unread
    ? 'Unreal did not read the command: in the Output Log (Python) run  import review_kit_bridge as rk; rk.start_inbox()  (Python Editor Script Plugin must be on), or with the BetterArtifacts plugin pick Tools > Feedback and Pages > Let programs use this editor. Editor closed: use the command line (quickstart step 6).'
    : 'Unreal took the command but wrote no answer yet: read the Output Log for a Python error, or wait longer (--timeout)',
  godot: (unread) => unread
    ? 'Godot did not read the command: is the editor open on this project, with BetterArtifacts Review Bridge on in Project > Project Settings > Plugins? Read the Output panel for an error. Editor closed: review.mjs new --from and apply work on the files without it.'
    : 'Godot took the command but wrote no answer yet: read the Output panel for an error, or wait longer (--timeout)',
};
export const noAnswer = (engine, unread) => (NO_ANSWER[engine] || NO_ANSWER.unity)(unread);

/**
 * Checks the project at `root`. ping: milliseconds to wait for the editor (0 skips it).
 * Returns { engine, lines: [{kind:'ok'|'fix'|'note', text}], ready }.
 */
export async function doctor({ root = process.cwd(), ping = 6000, now = Date.now(), fixIt = false } = {}) {
  const lines = [], ok = (t) => lines.push({ kind: 'ok', text: t }), fix = (t) => lines.push({ kind: 'fix', text: t }), note = (t) => lines.push({ kind: 'note', text: t });
  const at = (p) => relative(root, p).split('\\').join('/'); // forward slashes on Windows too, as the quickstarts write them
  const rel = at(KIT) || '.', kit = (rel.match(/\.\.\//g) || []).length > 2 ? KIT.split('\\').join('/') : rel;
  const major = +process.versions.node.split('.')[0];
  major >= 18 ? ok(`node ${process.versions.node}`) : fix(`node ${process.versions.node} is too old: install Node 18 or newer`);
  const engine = detectEngine(root);
  ok(`engine: ${engine}${engine === 'web' ? ' (no Unity, Unreal or Godot project here; run from the project root if that is wrong)' : ''}`);

  let bridge = false;
  if (engine === 'unity') {
    const repo = join(KIT, 'engines/unity/Editor/ReviewKitBridge.cs'), want = join(root, 'Assets/Editor/ReviewKitBridge.cs');
    const copies = findAll(join(root, 'Assets'), 'ReviewKitBridge.cs');
    const inEditor = (p) => /[\\/]Editor[\\/]/.test(p);
    let pkg = null; // installed as a Unity package (engines/unity, by git URL or OpenUPM) instead of a copy in Assets
    try { pkg = JSON.parse(readFileSync(join(root, 'Packages/manifest.json'), 'utf8')).dependencies?.[UNITY_PACKAGE] ?? null; } catch {}
    if (pkg != null) {
      bridge = true;
      ok(`bridge installed as the Unity package ${UNITY_PACKAGE} (${pkg})`);
      if (copies.length) fix(`the package already has the bridge: remove ${copies.map(at).join(', ')} (Unity won't compile two)`);
    } else if (!copies.length && fixIt) { mkdirSync(dirname(want), { recursive: true }); copyFileSync(repo, want); copies.push(want); ok('installed Assets/Editor/ReviewKitBridge.cs (Unity compiles it when its window gets focus)'); }
    else if (copies.length === 1 && fixIt && inEditor(copies[0]) && !same(copies[0], repo)) { copyFileSync(repo, copies[0]); ok(`updated ${at(copies[0])} to the current bridge`); }
    if (pkg != null) { /* done above */ } else if (!copies.length) fix(`bridge missing: run doctor --fix, or: mkdir -p Assets/Editor && cp ${kit}/engines/unity/Editor/ReviewKitBridge.cs Assets/Editor/`);
    else if (copies.length > 1) fix(`${copies.length} copies of ReviewKitBridge.cs (Unity won't compile two): keep only Assets/Editor/ReviewKitBridge.cs, remove ${copies.map(at).filter((c) => c !== 'Assets/Editor/ReviewKitBridge.cs').join(', ')}`);
    else if (!inEditor(copies[0])) fix(`ReviewKitBridge.cs must sit in a folder named Editor (it is at ${at(copies[0])})`);
    else { bridge = true; same(copies[0], repo) ? ok('bridge installed and current') : fix(`bridge is an older copy: run doctor --fix, or: cp ${kit}/engines/unity/Editor/ReviewKitBridge.cs ${at(copies[0])}`); }
    if (pkg == null && copies.length === 1 && inEditor(copies[0])) {
      // the window for people: optional, and always from the same version as the bridge it calls
      const dir = dirname(copies[0]), here = (f) => join(KIT, 'engines/unity/Editor', f), old = UNITY_WINDOW.filter((f) => !same(join(dir, f), here(f)));
      if (old.length && fixIt) { for (const f of old) copyFileSync(here(f), join(dir, f)); ok(`installed the Review window (Tools > Review Kit > Review Notes): ${old.join(', ')}`); }
      if (fixIt && await putTemplate(join(root, 'ReviewKit/template.html'))) ok('put the empty review page in ReviewKit/template.html, for the window to fill in');
      else if (old.some((f) => existsSync(join(dir, f)))) fix('the Review window is an older copy: run doctor --fix');
      else if (old.length) note('for a window with the notes and a page maker (Tools > Review Kit > Review Notes), run doctor --fix');
    }
    if (pkg == null && !existsSync(want) && copies.length === 1) note(`bridge found at ${at(copies[0])}`);
  } else if (engine === 'unreal') {
    const repo = join(KIT, 'engines/unreal/review_kit_bridge.py'), have = join(root, 'Content/Python/review_kit_bridge.py');
    const plugins = findAll(join(root, 'Plugins'), 'BetterArtifacts.uplugin');
    if (plugins.length) {
      // The plugin ships the bridge in its own Content/Python, adds entries to the Tools menu and starts the inbox itself.
      const dir = dirname(plugins[0]), theirs = join(dir, 'Content/Python/review_kit_bridge.py');
      bridge = true;
      if (fixIt && !same(theirs, repo)) { cpSync(UNREAL_PLUGIN, dir, { recursive: true }); ok(`updated the BetterArtifacts plugin at ${at(dir)} (the editor rebuilds it when it opens)`); }
      same(theirs, repo) ? ok(`BetterArtifacts plugin at ${at(dir)}, current; it starts the inbox when the editor opens`)
        : fix(`the BetterArtifacts plugin at ${at(dir)} is an older version: run doctor --fix, or copy ${kit}/engines/unreal/BetterArtifacts over it`);
      if (plugins.length > 1) fix(`${plugins.length} copies of the BetterArtifacts plugin: keep one, remove ${plugins.slice(1).map((p) => at(dirname(p))).join(', ')}`);
      if (existsSync(have)) fix('remove Content/Python/review_kit_bridge.py: the plugin ships its own, and with two on the Python path the first one found wins');
    } else {
      if (fixIt && !same(have, repo)) { const was = existsSync(have); mkdirSync(dirname(have), { recursive: true }); copyFileSync(repo, have); ok(`${was ? 'updated' : 'installed'} Content/Python/review_kit_bridge.py`); }
      if (!existsSync(have)) fix(`bridge missing: run doctor --fix, or: mkdir -p Content/Python && cp ${kit}/engines/unreal/review_kit_bridge.py Content/Python/`);
      else { bridge = true; same(have, repo) ? ok('bridge installed and current') : fix(`bridge is an older copy: run doctor --fix, or: cp ${kit}/engines/unreal/review_kit_bridge.py Content/Python/`); }
      const init = join(root, 'Content/Python/init_unreal.py');
      existsSync(init) && /start_inbox/.test(readFileSync(init, 'utf8')) ? ok('init_unreal.py starts the inbox')
        : note('the inbox starts only by hand: in the Output Log (Python) run  import review_kit_bridge as rk; rk.start_inbox()  or add that line to Content/Python/init_unreal.py');
      note(`for entries in the Tools menu that apply from the clipboard, copy ${kit}/engines/unreal/BetterArtifacts into Plugins/ instead (it is C++: the project needs a compiler) and remove Content/Python/review_kit_bridge.py`);
    }
    // the Review menu for people: a folder of Python beside the bridge
    const python = plugins.length ? join(dirname(plugins[0]), 'Content/Python') : join(root, 'Content/Python'), menu = join(python, 'review_kit_panel');
    const mine = [['__init__.py', 'engines/unreal/review_kit_panel/__init__.py'], ['review_notes.py', 'connect/apps/review_notes.py'], ['review_page.py', 'connect/apps/review_page.py']];
    const stale = mine.some(([f, from]) => !same(join(menu, f), join(KIT, from)));
    if (fixIt) {
      const { addUnrealPanel, addUnrealWindow, UNREAL_WINDOW } = await import('./engines.mjs');
      const windowAt = join(python, 'review_window'), files = Object.entries(UNREAL_WINDOW).flatMap(([name, from]) => readdirSync(join(KIT, from)).filter((f) => /\.(py|js|css|html)$/.test(f)).map((f) => [join(python, name, f), join(KIT, from, f)]));
      if (files.some(([have, ours]) => !same(have, ours))) { addUnrealWindow(python); ok(`installed the review window for effects (${at(windowAt)})${plugins.length ? '' : '; add  import review_window; review_window.start()  to Content/Python/init_unreal.py'}`); }
      if (stale) { addUnrealPanel(python); ok(`installed Tools > Feedback and Pages (${at(menu)})${plugins.length ? '' : '; add  import review_kit_panel; review_kit_panel.start()  to Content/Python/init_unreal.py'}`); }
      else if (await putTemplate(join(menu, 'template.html'))) ok(`updated ${at(menu)}/template.html`);
    } else if (existsSync(menu) && stale) fix(`the Feedback and Pages menu at ${at(menu)} is an older copy: run doctor --fix`);
    else if (stale) note('for a menu with the notes and a page maker, run doctor --fix');
  } else if (engine === 'godot') {
    // Optional: review.mjs reads and writes .tscn/.tres on its own. The add-on adds captures, the inbox and a menu.
    const cfg = join(root, 'addons/betterartifacts/plugin.cfg'), want = cfgVersion(join(GODOT_ADDON, 'plugin.cfg'));
    if (fixIt && cfgVersion(cfg) !== want) { const was = existsSync(cfg); cpSync(GODOT_ADDON, dirname(cfg), { recursive: true }); ok(`${was ? 'updated' : 'installed'} addons/betterartifacts (version ${want})`); }
    if (fixIt && await putTemplate(join(dirname(cfg), 'template.html'))) ok('put the empty review page in the add-on, for the Review dock to fill in');
    if (!existsSync(cfg)) ok('Godot works without an add-on: review.mjs reads and writes .tscn/.tres files. For captures, the inbox and an editor menu, run doctor --fix (installs addons/betterartifacts)');
    else {
      const have = cfgVersion(cfg);
      have === want ? ok(`add-on addons/betterartifacts installed and current (${have})`) : fix(`add-on addons/betterartifacts is version ${have}, this kit has ${want}: run doctor --fix`);
      let on = false;
      try { on = /^enabled=.*res:\/\/addons\/betterartifacts\/plugin\.cfg/m.test(readFileSync(join(root, 'project.godot'), 'utf8')); } catch {}
      if (on) bridge = true;
      else fix('turn the add-on on: in Godot, Project > Project Settings > Plugins, tick BetterArtifacts Review Bridge');
    }
  } else ok('no engine bridge needed: review.mjs reads and writes .json config files');

  const gi = join(root, '.gitignore');
  if (existsSync(join(root, '.git')) || existsSync(gi)) {
    const has = existsSync(gi) && /^\/?ReviewKit\/?\s*$/m.test(readFileSync(gi, 'utf8'));
    if (!has && fixIt) { const t = existsSync(gi) ? readFileSync(gi, 'utf8') : ''; appendFileSync(gi, (t && !t.endsWith('\n') ? '\n' : '') + 'ReviewKit/\n'); ok('added ReviewKit/ to .gitignore'); }
    else has ? ok('ReviewKit/ is in .gitignore') : note('add ReviewKit/ to .gitignore (pages, captures and feedback stay local), or run doctor --fix');
  }

  if (bridge) {
    const inbox = join(root, 'ReviewKit/inbox'), outbox = join(root, 'ReviewKit/outbox');
    if (!existsSync(inbox)) { mkdirSync(inbox, { recursive: true }); ok('made ReviewKit/inbox (the editor reads commands there)'); }
    const stale = readdirSync(inbox).filter((f) => f.endsWith('.json') && now - statSync(join(inbox, f)).mtimeMs > 10000);
    if (stale.length) note(`${stale.length} command(s) waiting in ReviewKit/inbox for more than 10 s (${stale.slice(0, 3).join(', ')}): the editor isn't reading the inbox`);
    if (ping > 0) {
      const r = await askEditor({ root, cmd: { cmd: 'ping' }, name: 'doctor-ping', timeout: ping, keepAnswer: false });
      const got = r.answer;
      if (got && got.ok) ok(`editor answered: ${engine === 'unity' ? 'Unity ' + (got.unity || '?') : engine === 'godot' ? 'Godot ' + (got.godot || '?') : 'Unreal ' + (got.unreal || '?')}${got.scene ? ', scene ' + got.scene : ''}`);
      else if (got) fix(`editor answered with an error: ${got.error || JSON.stringify(got).slice(0, 200)}`);
      else fix(noAnswer(engine, r.unread));
    } else note('ping skipped');
  }
  const ready = !lines.some((l) => l.kind === 'fix');
  return { engine, lines, ready };
}

export function formatDoctor(r) {
  const fixes = r.lines.filter((l) => l.kind === 'fix').length;
  return r.lines.map((l) => `${l.kind.padEnd(4)} ${l.text}`).join('\n') + '\n' + (r.ready ? `ready: next, quickstart step ${r.engine === 'unity' || r.engine === 'unreal' ? 2 : 1}` : `${fixes} thing${fixes > 1 ? 's' : ''} to fix, then run doctor again`);
}

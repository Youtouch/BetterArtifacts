// betterartifacts setup: what it writes into real-looking config files, that a second run changes nothing, and that
// --remove gives every file back byte for byte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, statSync, symlinkSync, chmodSync, lstatSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { jsonAdd, jsonGet, jsonRemove, jsonReplace, tomlHasServer, blockAdd, blockRemove } from '../tools/config-edit.mjs';
import { plan, applyPlan, describe, findAgents, launcher, skillFiles, AGENTS, SPEC } from '../tools/setup.mjs';

const KIT = fileURLToPath(new URL('..', import.meta.url)), ALL = Object.keys(AGENTS);
const temp = (n = 'setup-') => mkdtempSync(join(tmpdir(), n));
const put = (root, files) => { for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); } };
const all = (dir, rel = '', out = {}) => { for (const n of readdirSync(join(dir, rel))) { const p = rel ? `${rel}/${n}` : n; statSync(join(dir, p)).isDirectory() ? all(dir, p, out) : (out[p] = readFileSync(join(dir, p), 'utf8')); } return out; };
const run = (root, agents, o = {}) => { const home = o.home || join(root, '..', `home-${Math.random().toString(36).slice(2)}`), p = plan({ agents, root, home, env: {}, os: 'linux', ...o }); applyPlan(p); return p; };
const undo = (text, ins) => [...ins].reverse().reduce((t, [a, n]) => t.slice(0, a) + t.slice(a + n), text);

// The kind of files people have: comments, trailing commas, tabs, Windows line ends, one line, a byte order mark.
const REAL = {
  '.mcp.json': '{\n  "mcpServers": {\n    "github": {\n      "type": "http",\n      "url": "https://example.com/mcp"\n    }\n  }\n}\n',
  '.cursor/mcp.json': '{\r\n\t// my own servers — käse 🧀\r\n\t"mcpServers": {\r\n\t\t"db": { "command": "npx", "args": ["-y", "db"] }, // keep\r\n\t},\r\n}\r\n',
  '.codex/config.toml': 'model = "gpt-5"\napproval_policy = "on-request"\nnotes = """\n[mcp_servers.betterartifacts] is only words here\n"""\n\n[mcp_servers.other]\ncommand = "npx"\nargs = [\n  "-y", # the ] sign\n  "thing",\n]',
  '.gemini/settings.json': '{"ui":{"theme":"GitHub"},"mcpServers":{}}',
  '.zed/settings.json': '\uFEFF// Zed settings\n//\n{\n  "tab_size": 2, /* two */\n  "languages": { "Python": { "tab_size": 4 } }\n  // the end\n}\n',
  'opencode.json': '{\n    "$schema": "https://opencode.ai/config.json",\n    "mcp": {\n        "docs": { "type": "remote", "url": "https://example.com" }\n    }\n}',
  '.claude/settings.json': '{\n  "permissions": { "allow": ["Bash(npm test)"] },\n  "hooks": {\n    "Stop": [\n      { "hooks": [{ "type": "command", "command": "say done" }] }\n    ]\n  }\n}\n',
  'AGENTS.md': '# My game\n\nTabs, not spaces.\n',
  'CLAUDE.md': '@AGENTS.md\n',
};

test('config-edit: an entry goes in and comes out of any JSON without touching another byte', () => {
  const v = { command: 'node', args: ['a b', '--root', '.'], env: {} };
  for (const t of ['{}', '{\n}', '{ }', '{"a":1}', '{\n  "a": 1\n}\n', '{\n\t"a": 1, // note\n\t/* z */\n}', '{\n  "a": 1 // note\n}', '{"mcpServers":{}}', '{"mcpServers":{"q":{}}, "z":2}', '\uFEFF// top\n{\n  // only a comment\n}\n', '{"a":1 // c\n}', '{ "a": 1, }', '{"mcpServers":{"q":1,}}', ...Object.entries(REAL).filter(([f]) => /json$/.test(f)).map(([, x]) => x)]) {
    const path = ['mcpServers', 'x'], r = jsonAdd(t, path, v);
    assert.deepEqual(jsonGet(r.text, path), v, t);
    assert.equal(undo(r.text, r.ins), t, 'taking the inserted pieces out gives the file back');
    assert.equal(jsonGet(jsonRemove(r.text, path), path), undefined);
    assert.deepEqual(jsonGet(jsonReplace(r.text, path, { n: [1, { b: 2 }] }), path), { n: [1, { b: 2 }] });
    if (/\r\n/.test(t)) assert.doesNotMatch(r.text, /[^\r]\n/, 'Windows line ends stay');
  }
  for (const [t, why] of [['{"a":1', /too early/], ['[1]', /not a \{ \} block/], ['{"mcpServers":[]}', /"mcpServers" is not a \{ \} block/], ['{"mcpServers":{"a":1},"mcpServers":{}}', /there twice/], ["{a:1}", /line 1: expected a "name"/], ['{"a":1}}', /after the end/]]) assert.throws(() => jsonAdd(t, ['mcpServers', 'x'], v), why);
});

test('config-edit: finds a server in TOML however it is written, and refuses what it can\'t add to', () => {
  assert.equal(tomlHasServer(REAL['.codex/config.toml'], 'betterartifacts'), false, 'words in a text are not a table');
  for (const t of ['[mcp_servers.betterartifacts]\ncommand="x"', '[ mcp_servers . "betterartifacts" ]', '[mcp_servers.betterartifacts.env]\nA="1"', '[mcp_servers]\nbetterartifacts = { command = "x" }', 'mcp_servers.betterartifacts.command = "x"']) assert.equal(tomlHasServer(t, 'betterartifacts'), true, t);
  assert.throws(() => tomlHasServer('mcp_servers = { a = { command = "x" } }', 'betterartifacts'), /can't be added to/);
  assert.throws(() => tomlHasServer('a = """never closed', 'x'), /no closing quote/);
  for (const t of ['', 'a = 1', 'a = 1\n', 'a = 1\r\nb = 2\r\n']) assert.equal(blockRemove(blockAdd(t, '# s\nx\n# e').text, '# s', '# e').replace(/\r?\n$/, ''), t.replace(/\r?\n$/, ''));
});

test('setup: every agent at once, over existing files; twice changes nothing; --remove is exact', () => {
  const root = join(temp(), 'my game'), home = temp('home-');
  put(root, REAL);
  const p = run(root, ALL, { home, hook: true, agentsMd: true });
  assert.deepEqual(p.says, []);
  const now = all(root), entry = (f, ...path) => jsonGet(now[f], path);
  // each agent's own shape
  assert.equal(entry('.mcp.json', 'mcpServers', 'betterartifacts').type, 'stdio');
  assert.deepEqual(entry('.cursor/mcp.json', 'mcpServers', 'betterartifacts').args.slice(1), ['--root', '${workspaceFolder}', '--root', '~/Downloads']);
  assert.equal(entry('.gemini/settings.json', 'mcpServers', 'betterartifacts').args[2], root.split('\\').join('/'));
  assert.equal(entry('.zed/settings.json', 'context_servers', 'betterartifacts').command, 'node');
  assert.equal(entry('.devin/mcp_config.json', 'mcpServers', 'betterartifacts').command, 'node');
  assert.deepEqual([entry('opencode.json', 'mcp', 'betterartifacts').type, entry('opencode.json', 'mcp', 'betterartifacts').command[0]], ['local', 'node']);
  assert.equal(entry('.claude/settings.json', 'hooks', 'Stop').length, 2, 'the other hook stays');
  assert.equal(entry('.claude/settings.json', 'hooks', 'Stop')[1].hooks[0].asyncRewake, true);
  assert.match(now['.codex/config.toml'], /\n\n# betterartifacts: added[^\n]*\n\[mcp_servers\.betterartifacts\]\ncommand = "node"\nargs = \["[^"]*tools\/mcp\.mjs", "--root", "[^"]*my game", "--root", "~\/Downloads"\]\n/);
  for (const [f, t] of Object.entries(REAL)) if (/CLAUDE\.md/.test(f)) assert.equal(now[f], t); else assert.notEqual(now[f], t, f);
  assert.match(now['AGENTS.md'], /^# My game\n\nTabs, not spaces\.\n\n<!-- betterartifacts: start -->/);
  assert.ok(now['.claude/skills/game-review-page/SKILL.md'] && now['.agents/skills/game-review-feedback/references/more.md']);
  assert.ok(!Object.keys(now).some((f) => f.endsWith('.ba-tmp')));
  assert.deepEqual(all(home), {}, 'nothing in the home folder');
  assert.deepEqual(run(root, ALL, { home, hook: true, agentsMd: true }).changes, [], 'twice changes nothing');
  assert.deepEqual(run(root, ['cursor', 'claude'], { home }).changes, [], 'nor does a run for some of them');
  run(root, ALL, { home, remove: true });
  assert.deepEqual(all(root), REAL);
  assert.deepEqual(readdirSync(root).sort(), ['.claude', '.codex', '.cursor', '.gemini', '.mcp.json', '.zed', 'AGENTS.md', 'CLAUDE.md', 'opencode.json'], 'no empty folders left');
});

test('setup: what somebody changed since stays', () => {
  const root = temp(), home = temp('home-');
  run(root, ['claude', 'cursor', 'codex'], { home, agentsMd: true });
  // the person adds a server, a table and a line, and edits one skill
  writeFileSync(join(root, '.mcp.json'), jsonAdd(readFileSync(join(root, '.mcp.json'), 'utf8'), ['mcpServers', 'mine'], { command: 'x' }).text);
  writeFileSync(join(root, '.codex/config.toml'), `${readFileSync(join(root, '.codex/config.toml'), 'utf8')}\n[tui]\ntheme = "x"\n`);
  writeFileSync(join(root, '.claude/skills/game-review-page/SKILL.md'), 'mine now\n');
  let p = run(root, ['claude'], { home });
  assert.deepEqual(p.changes, []);
  assert.match(p.says.join('\n'), /left as it is: \.claude\/skills\/game-review-page\/SKILL\.md/);
  // --write later: only our entry changes, and stays on for the next run
  run(root, ['claude'], { home, write: true });
  const mcp = () => jsonGet(readFileSync(join(root, '.mcp.json'), 'utf8'), ['mcpServers']);
  assert.ok(mcp().betterartifacts.args.includes('--write') && mcp().mine);
  assert.deepEqual(run(root, ['claude'], { home }).changes, []);
  p = run(root, ['cursor'], { home, remove: true });
  assert.match(p.says.join('\n'), /\.agents\/skills stays: OpenAI Codex reads it too/);
  assert.ok(!existsSync(join(root, '.cursor')) && existsSync(join(root, '.agents/skills/game-review-page/SKILL.md')) && existsSync(join(root, 'AGENTS.md')));
  p = run(root, ALL, { home, remove: true });
  assert.deepEqual(all(root), { '.mcp.json': '{\n  "mcpServers": {\n    "mine": {\n      "command": "x"\n    }\n  }\n}\n', '.codex/config.toml': '\n[tui]\ntheme = "x"\n', '.claude/skills/game-review-page/SKILL.md': 'mine now\n' });
});

test('setup: other people\'s entries and broken files are left alone, with the lines to paste', () => {
  const root = temp(), home = temp('home-'), files = {
    '.mcp.json': '{ "mcpServers": { "betterartifacts": { "command": "my-own" } } }',
    '.cursor/mcp.json': '{ "mcpServers": { oops } }',
    '.codex/config.toml': 'mcp_servers = { a = { command = "x" } }\n',
    '.gemini/settings.json': '["not", "this"]',
    '.agents/skills/game-review-page/SKILL.md': 'somebody\'s own\n',
  };
  put(root, files);
  const p = run(root, ['claude', 'cursor', 'codex', 'gemini'], { home }), says = p.says.join('\n'), now = all(root);
  for (const [f, t] of Object.entries(files)) assert.equal(now[f], t, f);
  assert.match(says, /\.mcp\.json has its own betterartifacts entry; it stays/);
  assert.match(says, /\.cursor\/mcp\.json is left alone: line 1: expected a "name", found o\. Put this in by hand:\n\{\n  "mcpServers"/);
  assert.match(says, /\.codex\/config\.toml is left alone: line 1: mcp_servers is written as one/);
  assert.match(says, /\.gemini\/settings\.json is left alone: the file is not a/);
  assert.match(says, /\.agents\/skills\/game-review-page is there already and setup did not write it/);
  run(root, ALL, { home, remove: true });
  assert.deepEqual(all(root), files, 'removing touches none of them either');
});

test('setup: Claude Code and Copilot share .mcp.json', () => {
  const root = temp(), home = temp('home-');
  run(root, ['claude', 'copilot'], { home });
  assert.match(run(root, ['claude'], { home, remove: true }).says.join('\n'), /The entry in \.mcp\.json stays: GitHub Copilot reads it too/);
  assert.ok(existsSync(join(root, '.mcp.json')) && !existsSync(join(root, '.claude')));
  run(root, ['copilot'], { home, remove: true });
  assert.deepEqual(readdirSync(root), []);
  run(root, ['claude', 'cursor'], { home });
  run(root, ['cursor'], { home, remove: true });
  assert.deepEqual(readdirSync(root).sort(), ['.claude', '.mcp.json'], '.agents goes when only Claude Code is left');
});

test('setup: opencode in the layout the file already has', () => {
  const root = temp(), home = temp('home-');
  put(root, { 'opencode.jsonc': '{\n  "mcp": { "servers": { "a": { "type": "local", "command": ["x"] } } } // v2\n}\n' });
  run(root, ['opencode'], { home });
  const e = jsonGet(readFileSync(join(root, 'opencode.jsonc'), 'utf8'), ['mcp', 'servers', 'betterartifacts']);
  assert.equal(e.type, 'local'); assert.ok(!('enabled' in e)); assert.ok(!existsSync(join(root, 'opencode.json')));
});

test('setup: --global writes in the home folder only, and leaves Claude Code\'s own file to Claude Code', () => {
  const root = temp(), home = temp('home-');
  put(home, { '.codex/config.toml': 'model = "x"\n' });
  const p = run(root, ALL, { home, global: true }), now = all(home);
  assert.deepEqual(all(root), {});
  for (const f of ['.cursor/mcp.json', '.codex/config.toml', '.gemini/settings.json', '.copilot/mcp-config.json', '.config/devin/mcp_config.json', '.config/zed/settings.json', '.config/opencode/opencode.json', '.claude/skills/game-review-page/SKILL.md', '.agents/skills/game-review-page/SKILL.md']) assert.ok(now[f], f);
  assert.ok(!now['.claude.json']);
  assert.match(p.says.join('\n'), /claude mcp add --scope user betterartifacts -- node \S*tools\/mcp\.mjs --root \. --root ~\/Downloads/);
  assert.deepEqual(jsonGet(now['.cursor/mcp.json'], ['mcpServers', 'betterartifacts', 'args']).slice(1, 3), ['--root', '.']);
  run(root, ALL, { home, global: true, remove: true });
  assert.deepEqual(all(home), { '.codex/config.toml': 'model = "x"\n' });
});

test('setup: finds agents, and says where the kit is', () => {
  const root = temp(), home = temp('home-'), bin = temp('bin-');
  put(root, { 'CLAUDE.md': '', '.cursor/rules/a.mdc': '' }); put(home, { '.gemini/x': '' }); writeFileSync(join(bin, 'codex'), '');
  assert.deepEqual(findAgents({ root, home, env: { PATH: bin } }), { project: ['claude', 'cursor'], computer: ['codex', 'gemini'] });
  mkdirSync(join(root, 'game')); mkdirSync(join(root, 'BetterArtifacts/tools'), { recursive: true });
  const near = launcher({ root: join(root, 'game'), kit: join(root, 'BetterArtifacts') });
  assert.deepEqual(near.start('.').args, ['../BetterArtifacts/tools/mcp.mjs']);
  assert.deepEqual(near.start('${workspaceFolder}').args, ['${workspaceFolder}/../BetterArtifacts/tools/mcp.mjs']);
  assert.match(near.start(null).args[0], /^(\/|[A-Z]:).*BetterArtifacts\/tools\/mcp\.mjs$/, 'the whole path where the agent does not say what relative means');
  const npx = launcher({ root, kit: '/home/x/.npm/_npx/f3/node_modules/betterartifacts' });
  assert.deepEqual(npx.start('.'), { command: 'npx', args: ['-y', SPEC, 'mcp'] });
  for (const from of [near, npx]) for (const s of ['game-review-page', 'game-review-feedback', 'game-review-from-engine']) {
    const files = skillFiles(s, from);
    assert.doesNotMatch(Object.values(files).join('\n'), /\]\((\.\.\/)+(docs|spec)|two folders above/, 'no link that leads nowhere');
    assert.equal(files['SKILL.md'].match(/`<kit>` is /g).length, 1);
    for (const [, f] of files['SKILL.md'].matchAll(/`<kit>\/((?:docs|spec)\/[\w./-]+)/g)) assert.ok(existsSync(join(KIT, f)), f);
  }
  const p = plan({ agents: ALL, root: join(root, 'game'), home, env: {}, os: 'linux', npx: true });
  assert.ok(!p.changes.some((c) => c.after.includes(root) || c.after.includes(KIT)), '--npx: no path of this computer');
});

test('setup: a linked config file stays a link and keeps its mode', { skip: process.platform === 'win32' && 'links need rights on Windows' }, () => {
  const root = temp(), home = temp('home-');
  put(root, { 'dotfiles/mcp.json': '{}\n' }); mkdirSync(join(root, '.cursor')); chmodSync(join(root, 'dotfiles/mcp.json'), 0o600);
  symlinkSync('../dotfiles/mcp.json', join(root, '.cursor/mcp.json'));
  run(root, ['cursor'], { home });
  assert.ok(lstatSync(join(root, '.cursor/mcp.json')).isSymbolicLink());
  assert.equal(statSync(join(root, 'dotfiles/mcp.json')).mode & 0o777, 0o600);
  assert.ok(jsonGet(readFileSync(join(root, 'dotfiles/mcp.json'), 'utf8'), ['mcpServers', 'betterartifacts']));
  // but never through a link that leaves the project
  const out = temp('out-');
  symlinkSync(out, join(root, '.gemini')); symlinkSync(out, join(root, '.claude'));
  const p = run(root, ['gemini', 'claude'], { home });
  assert.deepEqual(readdirSync(out), []);
  assert.match(p.says.join('\n'), /\.gemini\/settings\.json is left alone: it is a link to somewhere outside/); assert.match(p.says.join('\n'), /\.claude\/skills is left alone/);
});

test('setup: the command shows first and writes only when told to', () => {
  const root = temp(), home = temp('home-'), cli = join(KIT, 'bin/betterartifacts.mjs');
  const go = (...a) => spawnSync(process.execPath, [cli, 'setup', ...a], { cwd: root, encoding: 'utf8', input: '', env: { ...process.env, HOME: home, USERPROFILE: home, PATH: '' } });
  let r = go('claude', '--dry');
  assert.match(r.stdout, /new    \.mcp\.json \(MCP server\)\n       \+ \{/); assert.match(r.stdout, /Nothing written \(--dry\)/); assert.equal(r.status, 0);
  r = go('claude'); assert.match(r.stdout, /nobody is here to ask/); assert.equal(r.status, 1);
  assert.deepEqual(all(root), {});
  r = go(); assert.equal(r.status, 1); assert.match(r.stderr, /No coding agent found/);
  r = go('emacs'); assert.equal(r.status, 2); assert.match(r.stderr, /unknown agent "emacs"[\s\S]*cursor/);
  r = go('claude', '--frobnicate'); assert.equal(r.status, 2);
  r = go('claude', '--yes'); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Done\./);
  r = go('--yes'); assert.match(r.stdout, /Found Claude Code in this project/); assert.match(r.stdout, /nothing to change/);
  r = go('--remove', '--yes'); assert.match(r.stdout, /Taken out/); assert.deepEqual(readdirSync(root), []);
  assert.match(describe({ changes: [] }, { remove: true }), /Nothing of setup's is here/);
  assert.equal(execFileSync(process.execPath, [cli, 'where'], { encoding: 'utf8' }).trim(), join(KIT).replace(/[\\/]$/, ''));
});

test('plugins: the manifests name real files, and claude accepts them when it is here', (t) => {
  const read = (f) => JSON.parse(readFileSync(join(KIT, f), 'utf8'));
  const plug = read('.claude-plugin/plugin.json'), ext = read('gemini-extension.json'), market = read('.claude-plugin/marketplace.json'), codex = read('.agents/plugins/marketplace.json');
  for (const m of [plug, ext, read('plugin.json')]) { assert.equal(m.name, 'betterartifacts'); assert.equal(m.version, read('package.json').version); }
  for (const [m, dir] of [[plug, '${CLAUDE_PLUGIN_ROOT}/'], [ext, '${extensionPath}/']]) { const [f] = m.mcpServers.betterartifacts.args; assert.ok(f.startsWith(dir) && existsSync(join(KIT, f.slice(dir.length)))); }
  assert.deepEqual([market.plugins[0].name, market.plugins[0].source, codex.plugins[0].name], ['betterartifacts', './', 'betterartifacts']);
  const r = spawnSync('claude', ['plugin', 'validate', '--strict', KIT], { encoding: 'utf8', timeout: 50000 });
  if (r.error || r.status === null) return t.diagnostic('no claude here: its own check was skipped');
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

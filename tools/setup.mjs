#!/usr/bin/env node
// Makes BetterArtifacts work in the coding agent somebody uses: the skills where that agent looks for them, and the
// MCP server's entry in that agent's own config file. For this project only, unless --global.
//   betterartifacts setup [agent...] [--dry] [--yes] [--remove] [--global]
//                         [--write] [--hook] [--agents-md] [--npx]
//   agents: claude cursor codex gemini copilot windsurf zed opencode; with none named, the ones this project or
//   computer uses. It shows everything it will write and asks first (--yes: don't ask, --dry: only show).
//   --write      the MCP server may build pages and write replies inside the project
//   --hook       Claude Code: wake the session when somebody presses Send (tools/hook.mjs)
//   --agents-md  a short paragraph in AGENTS.md
//   --npx        start it through npx from GitHub, so the files hold no path of this computer
//   --remove     takes out what it added, and nothing else
// It keeps what it did in .betterartifacts.json beside the skills, so a second run changes nothing and --remove is exact.
//
// Where each agent reads what, as its own documentation said on 2026-12-23:
//   Claude Code  .claude/skills, .mcp.json      https://code.claude.com/docs/en/skills  https://code.claude.com/docs/en/mcp
//   Cursor       .agents/skills, .cursor/mcp.json   https://cursor.com/docs/skills  https://cursor.com/docs/mcp
//   Codex        .agents/skills, .codex/config.toml (trusted projects)
//                https://learn.chatgpt.com/docs/build-skills  https://learn.chatgpt.com/docs/extend/mcp
//   Gemini CLI   .agents/skills, .gemini/settings.json
//                https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/skills.md  …/docs/tools/mcp-server.md
//   Copilot      .agents/skills, .mcp.json (VS Code calls .vscode/mcp.json deprecated), ~/.copilot/mcp-config.json
//                https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills
//                https://code.visualstudio.com/docs/agents/reference/mcp-configuration
//   Windsurf     now Devin Desktop: .agents/skills, .devin/mcp_config.json
//                https://docs.devin.ai/desktop/devin-local/customizations  https://docs.devin.ai/cli/extensibility/mcp/configuration
//   Zed          .agents/skills, .zed/settings.json (trusted projects)
//                https://zed.dev/docs/ai/skills  https://zed.dev/docs/ai/mcp  https://zed.dev/docs/worktree-trust
//   opencode     .agents/skills, opencode.json: servers go straight under "mcp", which version 1 needs and version 2
//                still reads; under "mcp.servers" when the file has that already (version 2 only)
//                https://opencode.ai/docs/skills  https://opencode.ai/docs/mcp-servers  https://opencode.ai/docs/migrate-v1
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync, renameSync, unlinkSync, rmdirSync, realpathSync } from 'node:fs';
import { join, dirname, relative, resolve, isAbsolute, delimiter } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { inside, jsonGet, jsonAdd, jsonRemove, jsonReplace, parseJsonc, blockAdd, blockAt, blockRemove, blockReplace, tomlHasServer, pretty } from './config-edit.mjs';
import { ME, guide, ran } from './say.mjs';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(join(KIT, 'package.json'), 'utf8')).version;
export const SPEC = 'github:Youtouch/BetterArtifacts'; // nothing is published on npm: npx reads the repository itself
const NAME = 'betterartifacts', STATE = '.betterartifacts.json', DOWNLOADS = '~/Downloads';
const slashed = (p) => p.split('\\').join('/');
const sha = (t) => createHash('sha256').update(t).digest('hex');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* The agents. files: where the MCP entry goes, in the project and in the home folder; here: how that file names the
 * project folder, when the agent's documentation says so (else the full path is written); seen: what tells that a
 * project, or a computer, uses it. */
const std = ({ command, args }) => ({ command, args }), typed = ({ command, args }) => ({ type: 'stdio', command, args });
const configHome = (env) => env.XDG_CONFIG_HOME || join('~', '.config');
export const AGENTS = {
  claude: { name: 'Claude Code', skills: '.claude/skills', at: ['mcpServers'], entry: typed, here: '.',
    file: () => '.mcp.json', // ~/.claude.json is Claude Code's own and changes while it runs, so its own command does that one
    seen: ['.claude', 'CLAUDE.md', 'CLAUDE.local.md'], home: ['~/.claude'], bin: ['claude'],
    then: 'Start claude in this folder and allow the betterartifacts server when it asks.' },
  cursor: { name: 'Cursor', skills: '.agents/skills', at: ['mcpServers'], entry: typed, here: '${workspaceFolder}',
    file: () => '.cursor/mcp.json', global: () => '~/.cursor/mcp.json', seen: ['.cursor', '.cursorrules'], home: ['~/.cursor'], bin: ['cursor', 'cursor-agent'],
    then: 'Open this folder in Cursor and turn the betterartifacts server on in its MCP settings if it is off.' },
  codex: { name: 'OpenAI Codex', skills: '.agents/skills', toml: true,
    file: () => '.codex/config.toml', global: (env) => `${env.CODEX_HOME || '~/.codex'}/config.toml`, seen: ['.codex'], home: ['~/.codex'], bin: ['codex'],
    then: 'Codex reads a project\'s config only once you trust the project; it asks when you start codex here.' },
  gemini: { name: 'Gemini CLI', skills: '.agents/skills', at: ['mcpServers'], entry: std,
    file: () => '.gemini/settings.json', global: () => '~/.gemini/settings.json', seen: ['.gemini', 'GEMINI.md'], home: ['~/.gemini'], bin: ['gemini'],
    then: 'Restart gemini; /mcp and /skills list show what it found.' },
  copilot: { name: 'GitHub Copilot', skills: '.agents/skills', at: ['mcpServers'], entry: typed, here: '.',
    file: () => '.mcp.json', global: (env) => `${env.COPILOT_HOME || '~/.copilot'}/mcp-config.json`, seen: ['.github/copilot-instructions.md', '.github/skills', '.github/mcp.json', '.vscode/mcp.json'], home: ['~/.copilot'], bin: ['copilot'],
    then: 'In VS Code, run Chat: Open Customizations and check that betterartifacts is under MCP Servers.' },
  windsurf: { name: 'Windsurf (Devin Desktop)', skills: '.agents/skills', at: ['mcpServers'], entry: std,
    file: () => '.devin/mcp_config.json', global: (env, os) => (os === 'win32' ? `${env.APPDATA || '~/AppData/Roaming'}/devin/mcp_config.json` : `${configHome(env)}/devin/mcp_config.json`),
    seen: ['.devin', '.windsurf', '.windsurfrules'], home: ['~/.config/devin', '~/.codeium/windsurf'], bin: ['devin', 'windsurf'],
    then: 'Refresh the MCP servers in its settings.' },
  zed: { name: 'Zed', skills: '.agents/skills', at: ['context_servers'], entry: std,
    file: () => '.zed/settings.json', global: (env, os) => (os === 'win32' ? `${env.APPDATA || '~/AppData/Roaming'}/Zed/settings.json` : `${configHome(env)}/zed/settings.json`),
    seen: ['.zed'], home: ['~/.config/zed'], bin: ['zed', 'zeditor'],
    then: 'Zed uses a project\'s settings and skills only once you trust the folder; it asks when you open it.' },
  opencode: { name: 'opencode', skills: '.agents/skills', here: '.',
    at: (now) => (now && now.mcp && typeof now.mcp === 'object' && now.mcp.servers && !now.mcp.servers.type ? ['mcp', 'servers'] : ['mcp']),
    entry: ({ command, args }, at) => ({ type: 'local', command: [command, ...args], ...(at.length > 1 ? {} : { enabled: true }) }),
    file: (is) => ['.opencode/opencode.jsonc', '.opencode/opencode.json', 'opencode.jsonc', 'opencode.json'].find(is) || 'opencode.json',
    global: (env, os, is) => ['opencode.jsonc', 'opencode.json'].map((f) => `${configHome(env)}/opencode/${f}`).find(is) || `${configHome(env)}/opencode/opencode.json`,
    seen: ['opencode.json', 'opencode.jsonc', '.opencode'], home: ['~/.config/opencode'], bin: ['opencode'],
    then: 'Restart opencode; opencode mcp list shows it.' },
};
const ALIAS = { 'claude-code': 'claude', devin: 'windsurf', vscode: 'copilot', 'github-copilot': 'copilot', 'gemini-cli': 'gemini', openai: 'codex' };
const SKILLS = ['game-review-page', 'game-review-feedback', 'game-review-from-engine'];

const HOW = '# betterartifacts: added by "betterartifacts setup"', HOW_END = '# betterartifacts: end';
const MD = '<!-- betterartifacts: start -->', MD_END = '<!-- betterartifacts: end -->';
const tomlText = (s) => (/^[^'\n\r]*$/.test(s) ? (/[\\"]/.test(s) ? `'${s}'` : `"${s}"`) : JSON.stringify(s));

/** Which agents the project shows, and which this computer has. */
export function findAgents({ root = process.cwd(), home = homedir(), env = process.env } = {}) {
  const at = (p) => (p.startsWith('~') ? join(home, p.slice(1)) : p), dirs = (env.PATH || '').split(delimiter).filter(Boolean);
  const onPath = (b) => dirs.some((d) => ['', '.exe', '.cmd'].some((x) => existsSync(join(d, b + x))));
  const project = [], computer = [];
  for (const [id, a] of Object.entries(AGENTS)) {
    if (resolve(root) !== resolve(home) && a.seen.some((p) => existsSync(join(root, p)))) project.push(id);
    if (a.home.some((p) => existsSync(at(p))) || a.bin.some(onPath)) computer.push(id);
  }
  return { project, computer };
}

/** How to start things from this copy of BetterArtifacts: by path (as the project sees it) or through npx. */
export function launcher({ root, npx, global: everywhere, kit = KIT }) {
  if (npx || /[\\/]_npx[\\/]/.test(kit)) return { npx: true, kit: `the folder that \`npx -y ${SPEC} where\` prints`, start: () => ({ command: 'npx', args: ['-y', SPEC, 'mcp'] }), hook: () => ({ command: 'npx', args: ['-y', SPEC, 'hook'] }) };
  const real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };
  const rel = slashed(relative(real(root), real(kit))) || '.', near = !everywhere && !isAbsolute(rel) && (rel.match(/\.\.\//g) || []).length + (rel === '..' ? 1 : 0) <= 2;
  const full = slashed(real(kit)), path = (here, tool) => (near && here ? `${here === '.' ? '' : `${here}/`}${rel === '.' ? '' : `${rel}/`}tools/${tool}` : `${full}/tools/${tool}`);
  return { npx: false, near, kit: near ? (rel === '.' ? 'this project' : `\`${rel}\`, from the project folder`) : `\`${full}\``,
    start: (here) => ({ command: 'node', args: [path(here, 'mcp.mjs')] }), hook: () => ({ command: 'node', args: [near ? `\${CLAUDE_PROJECT_DIR}/${rel === '.' ? '' : `${rel}/`}tools/hook.mjs` : `${full}/tools/hook.mjs`] }) };
}

/** A skill's files as they are written into a project: the kit is somewhere else there, so they say where. */
export function skillFiles(name, from) {
  const out = {}, dir = join(KIT, 'skills', name);
  const walk = (d, rel) => { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(join(d, e.name), `${rel}${e.name}/`) : (out[rel + e.name] = readFileSync(join(d, e.name), 'utf8').replace(/\r\n/g, '\n')); };
  walk(dir, '');
  const where = `\`<kit>\` is ${from.kit}. \`tools/\`, \`docs/\`, \`kit/\`, \`engines/\`, \`examples/\` and \`spec/\` below are inside it${from.npx ? `, and \`npx -y ${SPEC} <command>\` runs its tools from anywhere` : ''}.`;
  for (const f of Object.keys(out)) {
    out[f] = out[f].replace(/\[(?:[^\]]*)\]\((?:\.\.\/)+((?:docs|spec)\/[^)]*)\)/g, '`<kit>/$1`').replace(/(["'(])(?:\.\.\/)+(kit\/)/g, '$1<kit>/$2');
    if (f === 'SKILL.md') out[f] = out[f].replace(/^`<kit>` is the BetterArtifacts checkout[\s\S]*?are inside it\.\n\n?/m, '').replace(/^(# .*\n)/m, `$1\n${where}\n`);
  }
  return out;
}
const paragraph = (from) => `${MD}
## Reviews with BetterArtifacts

When the developer has to see, hear or play options to decide (a look, a layout, a feel, a sound), don't describe them
in text: build a review page with the \`game-review-page\` skill, Today beside your proposals. When they say they sent
feedback, or paste a block that starts with \`REVIEW\`, read it with the \`game-review-feedback\` skill. The
\`betterartifacts\` MCP server finds what they sent (\`wait_for_feedback\`, \`read_feedback\`). Apply nothing before they pick.
The kit is ${from.kit}.
${MD_END}`;

const undo = (text, ins) => [...ins].reverse().reduce((t, [a, n]) => t.slice(0, a) + t.slice(a + n), text);

/**
 * Works out everything a run would do, and does none of it: { changes: [{ file, before, after, what }], says, tips }.
 * after null means the file goes away; says: what was left alone and why; tips: worth knowing when something is written.
 */
export function plan({ agents, root = process.cwd(), home = homedir(), env = process.env, os = process.platform, remove = false, global: everywhere = false, write = false, hook = false, agentsMd = false, npx = false, kit = KIT }) {
  const base = everywhere ? home : resolve(root), says = [], tips = [], changes = new Map();
  const full = (p) => (p.startsWith('~') ? join(home, p.slice(1)) : isAbsolute(p) ? p : join(base, p));
  const nice = (p) => { const r = relative(base, p), h = relative(home, p); return !r.startsWith('..') && !everywhere ? slashed(r) : !h.startsWith('..') && !isAbsolute(h) ? `~/${slashed(h)}` : slashed(p); };
  const read = (f) => { const c = changes.get(f); if (c) return c.after; try { return readFileSync(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; } };
  const set = (f, after, what) => { const c = changes.get(f), before = c ? c.before : read(f); if (before === after) changes.delete(f); else changes.set(f, { file: f, name: nice(f), before, after, what: what || c?.what }); };
  const away = (f) => (everywhere || inside(base, f) ? null : { why: 'it is a link to somewhere outside this project' });
  const from = launcher({ root: base, npx, global: everywhere, kit });

  // what earlier runs did, from beside the skills
  const dirs = [...new Set(Object.values(AGENTS).map((a) => full(a.skills)))], states = {};
  for (const d of dirs) { const t = read(join(d, STATE)); try { states[d] = (t && JSON.parse(t)) || {}; } catch { states[d] = {}; says.push(`${nice(join(d, STATE))} can't be read, so what was added before is not known; it is written again.`); } }
  const record = (key) => { for (const d of dirs) if (states[d].files?.[key]) return states[d].files[key]; return null; };
  const keep = (key, d, r) => { for (const x of dirs) if (states[x].files?.[key]) { if (r) states[x].files[key] = r; else delete states[x].files[key]; return; } if (r) (states[d].files ||= {})[key] = r; };

  /* One entry in one config file. at: its path; mine(value): whether what is there is what an earlier run put in. */
  const putJson = (agent, file, id, value, { find, what }) => {
    if (away(file)) return away(file);
    const key = `${nice(file)}${id ? `#${id}` : ''}`, r = record(key), text = read(file);
    let now;
    try { now = text?.trim() ? parseJsonc(text).value : {}; } catch (e) { return { why: e.message }; }
    if (!now || typeof now !== 'object' || Array.isArray(now)) return { why: 'the file is not a { } block' };
    const { path, at } = find(now, r);
    const there = at ? at.reduce((v, k) => v?.[k], now) : undefined;
    if (remove) {
      if (there === undefined) { keep(key, null, null); return {}; }
      const users = (r?.for || []).filter((x) => !agents.includes(x));
      if (users.length) { keep(key, null, null); keep(key, full(AGENTS[users[0]].skills), { ...r, for: users }); return { left: `The entry in ${nice(file)} stays: ${users.map((x) => AGENTS[x].name).join(', ')} reads it too.` }; }
      if (!r && !same(there, value(now))) return { left: `${nice(file)} has a ${NAME} entry that setup did not write; it stays.` };
      if (r && !same(there, r.entry)) return { left: `The ${NAME} entry in ${nice(file)} was changed after setup wrote it; it stays. Take it out by hand if you don't want it.` };
      let after;
      if (r && sha(text) === r.sha) after = undo(text, r.ins);
      else { // the file changed since: cut the entry, and the blocks made for it if nothing else moved in
        let cutAt = at;
        for (let n = r?.made || 0; n > 0 && cutAt.length > 1; n--) { const up = cutAt.slice(0, -1), v = up.reduce((x, k) => x?.[k], now); if (Object.keys(v).length > 1) break; cutAt = up; }
        after = jsonRemove(text, cutAt);
      }
      if (r?.created && (!after.trim() || same(jsonGet(after, []), {}) && !/\/[/*]/.test(after))) after = null;
      set(file, after, what); keep(key, null, null);
      return {};
    }
    const want = value(now, r);
    if (there !== undefined) {
      if (same(there, want)) { if (r && !r.for?.includes(agent)) keep(key, null, { ...r, for: [...(r.for || []), agent] }); if (!r) says.push(`${nice(file)} already has this ${what}.`); return {}; }
      if (!r || !same(there, r.entry)) return { left: `${nice(file)} has its own ${NAME} entry; it stays as it is. Take it out and run setup again to use this one:\n${pretty(want)}` };
      set(file, jsonReplace(text, at, want), what); keep(key, null, { ...r, entry: want, sha: '', ins: [], for: [...new Set([...(r.for || []), agent])] });
      return {};
    }
    let out, made = 0;
    try {
      if (!text?.trim()) { const v = path.reduceRight((x, k) => (k === null ? [x] : { [k]: x }), want), t = `${pretty(v)}\n`; out = { text: (text || '') + t, ins: [[(text || '').length, t.length]] }; made = path.length - 1; } else {
        let v = now; for (const k of path.slice(0, -1)) { v = v?.[k]; if (v === undefined) made++; }
        out = jsonAdd(text, path, want);
      }
    } catch (e) { return { why: e.message }; }
    set(file, out.text, what);
    keep(key, null, null); keepIn(key, { for: [agent], created: text === null, made, entry: want, sha: sha(out.text), ins: out.ins });
    return {};
  };
  /* A block of lines at the end of a TOML or Markdown file. */
  const putBlock = (file, block, [first, last], what, clash = () => false) => {
    if (away(file)) return away(file);
    const key = nice(file), r = record(key), text = read(file) ?? '';
    let at;
    try { at = blockAt(text, first, last); } catch (e) { return { why: e.message }; }
    if (remove) {
      if (!at) { keep(key, null, null); return {}; }
      const after = r && sha(text) === r.sha ? undo(text, r.ins) : blockRemove(text, first, last);
      set(file, r?.created && !after.trim() ? null : after, what); keep(key, null, null);
      return {};
    }
    const eol = block.split('\n').join(/\r\n/.test(text) ? '\r\n' : '\n');
    if (at) { if (text.slice(...at) !== eol) { set(file, blockReplace(text, first, last, block), what); if (r) keep(key, null, { ...r, sha: '', ins: [] }); } return {}; }
    try { if (clash(text)) return { left: `${key} has its own ${NAME} entry; it stays as it is. Take it out and run setup again to use this one:\n${block}` }; } catch (e) { return { why: e.message }; }
    const out = blockAdd(text, block);
    set(file, out.text, what); keepIn(key, { created: read(file) === null || !existsSync(file), sha: sha(out.text), ins: out.ins });
    return {};
  };
  let keepIn = () => {};
  const told = (r, file, lines) => {
    if (r.left) says.push(r.left);
    if (r.why) says.push(`${nice(file)} is left alone: ${r.why}. ${remove ? `Take the ${NAME} entry out by hand.` : `Put this in by hand:\n${lines}`}`);
  };

  const mcpFile = (a) => { const is = (p) => existsSync(full(p)), f = everywhere ? a.global?.(env, os, is) : a.file(is); return f ? full(f) : null; };
    const started = (a, sticky) => { const s = from.start(everywhere ? null : a.here); return { command: s.command, args: [...s.args, '--root', everywhere ? '.' : a.here || (from.npx ? '.' : slashed(resolve(root))), '--root', DOWNLOADS, ...(write || sticky ? ['--write'] : [])] }; };
  const hasWrite = (e) => [e?.args, e?.command].some((x) => Array.isArray(x) && x.includes('--write'));

  for (const id of agents) {
    const a = AGENTS[id], dir = full(a.skills), file = mcpFile(a);
    keepIn = (key, r) => keep(key, dir, r);
    if (a.toml) {
      const was = /["']--write["']/.test((read(file) || '').split(HOW)[1]?.split(HOW_END)[0] || '');
      const s = started(a, was), block = [HOW, `[mcp_servers.${NAME}]`, `command = ${tomlText(s.command)}`, `args = [${s.args.map(tomlText).join(', ')}]`, ...(from.npx ? ['startup_timeout_sec = 60 # npx may have to fetch it first'] : []), 'tool_timeout_sec = 1800 # wait_for_feedback waits for a person', HOW_END].join('\n');
      told(putBlock(file, block, [HOW, HOW_END], 'MCP server', (t) => tomlHasServer(t, NAME)), file, block);
    } else if (file) {
      const at = (now) => (typeof a.at === 'function' ? a.at(now) : a.at);
      const value = (now, r) => a.entry(started(a, hasWrite(r?.entry)), at(now));
      told(putJson(id, file, '', value, { what: 'MCP server', find: (now) => { const p = [...at(now), NAME]; return { path: p, at: p }; } }), file, pretty(at({}).reduceRight((x, k) => ({ [k]: x }), { [NAME]: value({}) })));
    } else {
      const s = started(a); // Claude Code, for every project
      says.push(`${a.name} keeps its list for every project itself. Run: ${remove ? `claude mcp remove --scope user ${NAME}` : `claude mcp add --scope user ${NAME} -- ${[s.command, ...s.args].map((x) => (/[^\w@%+=:,./~-]/.test(x) ? JSON.stringify(x) : x)).join(' ')}`}`);
    }
    if (id === 'claude' && (hook || remove)) {
      const f = full('.claude/settings.json'), h = from.hook();
      // npx is a script on Windows, which a command with "args" can't start (hooks docs, "Exec form and shell form"): one line works in every shell
      const run = from.npx ? { command: [h.command, ...h.args, '--root', '.', '--root', DOWNLOADS].join(' ') } : { command: h.command, args: [...h.args, '--root', '${CLAUDE_PROJECT_DIR}', '--root', DOWNLOADS] };
      const one = { hooks: [{ type: 'command', ...run, asyncRewake: true, timeout: 3600 }] };
      const mine = (x) => /tools\/hook\.mjs|BetterArtifacts("?,"| )hook\b/.test(JSON.stringify(x));
      const find = (now) => { const n = Array.isArray(now.hooks?.Stop) ? now.hooks.Stop.findIndex(mine) : -1; return { path: ['hooks', 'Stop', null], at: n >= 0 ? ['hooks', 'Stop', n] : null }; };
      told(putJson(id, f, 'hook', () => one, { what: 'hook', find }), f, pretty({ hooks: { Stop: [one] } }));
    }
  }

  // The skills. A shared folder goes only when no other agent set up here is left that reads it.
  const others = (dir) => Object.entries(AGENTS).filter(([id, a]) => !agents.includes(id) && full(a.skills) === dir && ((f) => f && ((r) => r && (!r.for || r.for.includes(id)))(record(nice(f))))(mcpFile(a))).map(([, a]) => a.name);
  for (const dir of [...new Set(agents.map((id) => full(AGENTS[id].skills)))]) {
    // the list comes with the project, so a cloned one may name any file: only what setup itself writes counts
    const st = states[dir], had = Object.fromEntries(Object.entries(st.skills || {}).filter(([f, h]) => /^game-review-[\w-]+\/[\w./-]+$/.test(f) && !f.split('/').includes('..') && typeof h === 'string' && h)), left = [];
    if (remove && others(dir).length) { says.push(`${nice(dir)} stays: ${others(dir).join(', ')} read${others(dir).length > 1 ? '' : 's'} it too.`); continue; }
    if (away(dir)) { says.push(`${nice(dir)} is left alone: ${away(dir).why}.`); continue; }
    const want = {};
    if (!remove) for (const s of SKILLS) {
      if (!Object.keys(had).some((f) => f.startsWith(`${s}/`)) && existsSync(join(dir, s))) {
        const mine = skillFiles(s, from);
        if (Object.entries(mine).some(([f, t]) => read(join(dir, s, f)) !== t)) { says.push(`${nice(join(dir, s))} is there already and setup did not write it; it stays as it is.`); continue; }
      }
      for (const [f, t] of Object.entries(skillFiles(s, from))) want[`${s}/${f}`] = t;
    }
    const now = {};
    for (const f of new Set([...Object.keys(had), ...Object.keys(want)])) {
      const p = join(dir, f), t = read(p), edited = t !== null && had[f] && sha(t.replace(/\r\n/g, '\n')) !== had[f];
      if (edited && t !== want[f]) { left.push(f); now[f] = had[f]; continue; }
      if (want[f] === undefined) { if (t !== null) set(p, null, 'skill'); continue; }
      if (t?.replace(/\r\n/g, '\n') !== want[f]) set(p, want[f], 'skill'); // git on Windows may have changed the line ends
      now[f] = sha(want[f]);
    }
    if (left.length) says.push(`Changed since setup wrote ${left.length > 1 ? 'them' : 'it'}, so left as ${left.length > 1 ? 'they are' : 'it is'}: ${left.map((f) => nice(join(dir, f))).join(', ')}.`);
    st.skills = remove ? {} : now;
  }

  if (!everywhere && (agentsMd || remove)) {
    const f = full('AGENTS.md'), dir = full(AGENTS[agents[0]].skills), rest = Object.keys(AGENTS).filter((id) => !agents.includes(id) && record(nice(mcpFile(AGENTS[id]) || '')));
    keepIn = (key, r) => keep(key, dir, r);
    if (!remove || !rest.length) told(putBlock(f, paragraph(from), [MD, MD_END], 'paragraph'), f, paragraph(from));
    if (agentsMd && !remove && agents.includes('claude') && !/AGENTS\.md/.test(read(full('CLAUDE.md')) || '')) tips.push('Claude Code reads CLAUDE.md, not AGENTS.md: put a line with @AGENTS.md in it.');
  }

  for (const d of dirs) {
    const st = states[d], any = Object.keys(st.skills || {}).length || Object.keys(st.files || {}).length;
    const f = join(d, STATE), t = any ? `${JSON.stringify({ by: 'betterartifacts setup', ...(st.skills ? { skills: st.skills } : {}), ...(st.files && Object.keys(st.files).length ? { files: st.files } : {}) }, null, 1)}\n` : null;
    const was = read(f);
    if (t !== was && !away(f) && !(was && any && same(JSON.parse(t), (() => { try { return JSON.parse(was); } catch { return null; } })()))) set(f, t, 'what setup did');
  }
  if (!remove && !from.npx && !everywhere) {
    const local = agents.filter((id) => !(from.near && AGENTS[id].here));
    if (local.length) tips.push(`${[...new Set(local.map((id) => nice(mcpFile(AGENTS[id]))))].join(', ')}: ${local.length > 1 ? 'these hold' : 'this holds'} a path of this computer. If your team shares ${local.length > 1 ? 'them' : 'it'}, everyone runs setup, or use --npx.`);
  }
  return { changes: [...changes.values()], says: [...new Set(says)], tips, from, base };
}

/** Writes a plan. Folders it empties go too, up to the project folder. */
export function applyPlan({ changes, base }) {
  for (const { file, before, after } of changes) {
    if (after === null) {
      unlinkSync(file);
      for (let d = dirname(file); d !== base && relative(base, d) && !relative(base, d).startsWith('..'); d = dirname(d)) { try { rmdirSync(d); } catch { break; } }
      continue;
    }
    mkdirSync(dirname(file), { recursive: true });
    const real = before === null ? file : realpathSync(file), mode = before === null ? undefined : statSync(real).mode; // a link stays a link
    writeFileSync(`${real}.ba-tmp`, after, mode === undefined ? undefined : { mode });
    renameSync(`${real}.ba-tmp`, real);
  }
}

/** What a plan would do, for a person: config files with their new lines, skills by name. */
export function describe({ changes }, { remove } = {}) {
  const out = [], quiet = (c) => c.what === 'what setup did' || c.what === 'skill', groups = {};
  for (const c of changes.filter((x) => !quiet(x))) {
    out.push(`${c.after === null ? 'delete' : c.before === null ? 'new   ' : 'change'} ${c.name} (${c.what})`);
    if (c.after === null) continue;
    const a = (c.before || '').split(/\r?\n/), b = c.after.split(/\r?\n/);
    let i = 0, j = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    // What is on a changed line besides the change is not shown: a key or a password may well be there
    let was = a.slice(i, a.length - j), now = b.slice(i, b.length - j);
    if (was.length && now.length && was[0].replace(/,$/, '') === now[0].replace(/,$/, '')) { was = was.slice(1); now = now.slice(1); } // only a comma
    else if (was.length && now.length && was.at(-1).replace(/,$/, '') === now.at(-1).replace(/,$/, '')) { was = was.slice(0, -1); now = now.slice(0, -1); }
    if (was.length === 1 && now.length === 1) {
      const [x] = was, [y] = now, most = Math.min(x.length, y.length);
      let p = 0, q = 0;
      while (p < most && x[p] === y[p]) p++;
      while (q < most - p && x[x.length - 1 - q] === y[y.length - 1 - q]) q++;
      const part = (t) => (t.length > p + q ? [`${p ? '…' : ''}${t.slice(p, t.length - q)}${q ? '…' : ''}`] : []);
      was = part(x); now = part(y);
    }
    for (const l of was) if (l.trim()) out.push(`       - ${l}`);
    for (const l of now) if (l.trim()) out.push(`       + ${l}`);
  }
  for (const c of changes.filter((x) => x.what === 'skill')) { const [, dir, s] = /^(.*)\/(game-review-[\w-]+)\//.exec(c.name); ((groups[dir] ||= {})[c.after === null ? 'delete' : c.before === null ? 'new   ' : 'change'] ||= new Set()).add(s); }
  for (const [dir, g] of Object.entries(groups)) for (const [how, s] of Object.entries(g)) out.push(`${how} ${dir}/ (skill${s.size > 1 ? 's' : ''} ${[...s].join(', ')})`);
  for (const c of changes.filter((x) => x.what === 'what setup did')) out.push(`${c.after === null ? 'delete' : c.before === null ? 'new   ' : 'change'} ${c.name} (what setup did, so --remove is exact)`);
  return out.length ? out.join('\n') : remove ? 'Nothing of setup\'s is here.' : 'Everything is set up already; nothing to change.';
}

async function main(argv) {
  const flags = new Set(argv.filter((a) => a.startsWith('-'))), names = argv.filter((a) => !a.startsWith('-')).map((a) => ALIAS[a.toLowerCase()] || a.toLowerCase());
  const has = (...f) => f.some((x) => flags.has(x)), list = Object.entries(AGENTS).map(([id, a]) => `  ${id.padEnd(10)}${a.name}`).join('\n');
  const known = ['--dry', '--dry-run', '--yes', '-y', '--remove', '--global', '--write', '--hook', '--agents-md', '--npx', '--help', '-h'], odd = [...flags].find((f) => !known.includes(f)), who = names.find((n) => n !== 'all' && !AGENTS[n]);
  const usage = `usage: betterartifacts setup [agent...] [--dry] [--yes] [--remove] [--global] [--write] [--hook] [--agents-md] [--npx]\n${list}`;
  if (has('--help', '-h')) return console.log(`${usage}\n\nThe skills and the MCP server's entry, where each agent reads them. It shows what it will write and asks first.\n  --write      the server may build pages and write replies, inside the project only\n  --hook       Claude Code is told when somebody presses Send\n  --agents-md  a short paragraph in AGENTS.md\n  --npx        no path of this computer in the files\n  --global     for every project of yours, in your home folder\n  --remove     take out what setup added\nGuide: ${guide('connect/agents.md')}`);
  if (odd || who) { console.error(`${odd ? `unknown option ${odd}` : `unknown agent "${who}"`}\n${usage}`); process.exit(2); }
  const remove = has('--remove'), everywhere = has('--global'), root = process.cwd();
  if (!everywhere && resolve(root) === resolve(homedir())) { console.error('This is your home folder, not a project. Go to the project\'s folder first, or use --global for every project.'); process.exit(2); }
  const found = findAgents({ root });
  let agents = names.includes('all') || (remove && !names.length) ? Object.keys(AGENTS) : [...new Set(names)];
  if (!agents.length) {
    agents = found.project.length && !everywhere ? found.project : found.computer;
    if (!agents.length) { console.error(`No coding agent found here or on this computer. Name yours:\n${list}\nlike: ${ME} setup claude`); process.exit(1); }
    const more = found.computer.filter((id) => !agents.includes(id));
    console.log(`Found ${agents.map((id) => AGENTS[id].name).join(', ')}${found.project.length && !everywhere ? ' in this project' : ' on this computer'}.${more.length ? ` Also on this computer: ${more.join(', ')} (name one to set it up here).` : ''}`);
  }
  if (has('--hook') && !agents.includes('claude') && !remove) { console.error('--hook is for Claude Code only: add claude.'); process.exit(2); }
  const p = plan({ agents, root, remove, global: everywhere, write: has('--write'), hook: has('--hook'), agentsMd: has('--agents-md'), npx: has('--npx') });
  console.log(`\n${describe(p, { remove })}`);
  for (const s of [...p.says, ...(p.changes.length ? p.tips : [])]) console.log(`note: ${s}`);
  if (!p.changes.length) return;
  if (has('--dry', '--dry-run')) return console.log('\nNothing written (--dry).');
  if (!has('--yes', '-y')) {
    if (!process.stdin.isTTY) { console.log('\nNothing written: nobody is here to ask. Look at it, then run it again with --yes.'); process.exit(1); }
    const ask = createInterface({ input: process.stdin, output: process.stdout }), a = await ask.question(`\n${remove ? 'Take this out' : 'Write this'}? [Y/n] `);
    ask.close();
    if (!/^\s*(y|yes)?\s*$/i.test(a)) return console.log('Nothing written.');
  }
  try { applyPlan(p); } catch (e) { console.error(`Stopped: ${e.message}. Run it again once that is fixed; what was written stays right.`); process.exit(1); }
  console.log(remove ? '\nTaken out.' : '\nDone.');
  if (remove) return;
  for (const id of agents) console.log(`${AGENTS[id].name}: ${AGENTS[id].then}`);
  console.log('Then ask it for something you have to see, like "show me three looks for the health bar as a review page".');
  if (!has('--write')) console.log('The server only reads. With --write it can also build pages and answer on them, inside this project.');
  if (!has('--agents-md') && !everywhere) console.log('With --agents-md it also puts a short paragraph about reviews in AGENTS.md.');
}
if (ran(import.meta.url)) await main(process.argv.slice(2));

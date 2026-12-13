// The optional MCP server: a separate stdio process that reads feedback files from disk for an agent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));

function server(args) {
  const p = spawn(process.execPath, [join(root, 'tools/mcp.mjs'), ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting = new Map();
  let buf = '';
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); }
  });
  let n = 0;
  const call = (method, params) => new Promise((r) => { const id = ++n; waiting.set(id, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  return { call, note: (method) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n'), close: () => p.kill() };
}

test('mcp.mjs: lists, reads, merges and turns feedback into issues, over stdio', { timeout: 20000 }, async () => {
  const s = server(['--root', join(root, 'examples')]);
  try {
    const init = await s.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    assert.equal(init.result.serverInfo.name, 'betterartifacts');
    assert.ok(init.result.capabilities.tools);
    s.note('notifications/initialized');
    const tools = (await s.call('tools/list')).result.tools.map((t) => t.name);
    assert.deepEqual(tools, ['list_feedback', 'read_feedback', 'merge_feedback', 'feedback_issues', 'review_format']);
    const text = async (name, args) => { const r = (await s.call('tools/call', { name, arguments: args })).result; return { text: r.content[0].text, err: !!r.isError }; };
    const list = JSON.parse((await text('list_feedback', { review: 'boss-bar-team' })).text);
    assert.equal(list.length, 4, 'the merged file and three reviewers');
    assert.ok(list.some((x) => x.reviewer === 'Sam' && x.file === join('team-review', 'feedback', 'boss-bar-team-r1-sam.feedback.json')));
    const merged = await text('merge_feedback', { review: 'boss-bar-team' });
    assert.match(merged.text, /^REVIEW boss-bar-team r1: .*\(3 reviewers: Ana, Lee, Sam\)\n/);
    assert.match(merged.text, /\nPICK b "Chunky" \(most votes\)/);
    const read = await text('read_feedback', { file: join('team-review', 'boss-bar-team-r1.merged.json') });
    assert.match(read.text, /VOTES b "Chunky" 2/);
    const issues = await text('feedback_issues', { review: 'boss-bar-team', format: 'github' });
    assert.ok(JSON.parse(issues.text).length >= 1);
    assert.equal((await text('read_feedback', { review: 'nope' })).err, true);
    assert.match((await text('review_format', {})).text, /review\.json/i);
    const bad = await s.call('resources/list');
    assert.equal(bad.error.code, -32601);
  } finally { s.close(); }
});

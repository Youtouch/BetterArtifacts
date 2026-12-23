// Nothing private in the repository: keys, home folders, people's e-mail addresses, links into someone's own account,
// and pictures that still carry their camera's notes (place, device). It names the file and the line, never the value,
// because the log is public too. Made-up addresses belong at example.com, made-up folders under /home/you.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const anyName = '(?:you|your-?name|name|me|user|username|x|runner|someone|dev|\\.\\.\\.|…)\\b';

const KINDS = [
  ['a private key', /-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----/g],
  ['a GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/g],
  ['a cloud key', /\b(?:(?:AKIA|ASIA)[0-9A-Z]{16}\b|AIza[0-9A-Za-z_-]{35}|ya29\.[\w-]{30,})/g],
  ['an API key', /\b(?:sk-[A-Za-z0-9_-]{24,}|[rs]k_(?:live|test)_\w{16,}|npm_[A-Za-z0-9]{36}|glpat-[\w-]{20}|lin_api_\w{30,}|hf_[A-Za-z]{34}|figd_[\w-]{30,}|ATATT3[\w-]{30,}|pypi-[\w-]{50,})/g],
  ['a chat token or webhook', /\bxox[abeprs]-[A-Za-z0-9-]{12,}|hooks\.slack\.com\/services\/T\w{6,}|discord(?:app)?\.com\/api\/webhooks\/\d{12,}/g],
  ['a sign-in token', /\beyJ[A-Za-z0-9_-]{16,}\.eyJ[A-Za-z0-9_-]{16,}\.[\w-]{16,}/g],
  ['a password in an address', /\bhttps?:\/\/[^\s/:@"'`<>${}]+:[^\s/:@"'`<>${}]{6,}@[\w.-]+/g],
  ['a home folder', new RegExp(`(?:\\/Users\\/|\\/home\\/|\\b[A-Z]:\\\\{1,2}Users\\\\{1,2})(?!${anyName})[A-Za-z][\\w.-]*[\\\\/]`, 'g'), 'text'],
  ['a link or id from someone\'s own account', /\bclaude\.ai\/(?:(?:public\/)?artifacts?|chat|share|project|code)\/(?=[\w-]*\d)[\w-]{12,}|\b(?:cmsg|cse|session|chan|trig)_01[A-Za-z0-9]{16,}/g],
  ['an e-mail address', /\b[A-Za-z0-9._%+-]+@(?!(?:[\w-]+\.)*example\.|users\.noreply\.github\.com|anthropic\.com|github\.com\b)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?:com|org|net|io|dev|app|co|me|gg|studio|games|fr|ca|uk|de|eu)\b/g, 'text'],
  ['camera or author notes in a picture', /Exif\0\0|eXIf(?=MM\0|II\*)|http:\/\/ns\.adobe\.com\/xap/g, 'picture'],
];

/** What stands in a file that shouldn't: [{ line, what }], with no value. */
function privateIn(buf) {
  const head = buf.subarray(0, 4000), bin = head.includes(0) || (head[0] === 0xff && head[1] === 0xd8), s = buf.toString(bin ? 'latin1' : 'utf8'), out = [];
  for (const [what, re, only] of KINDS) {
    if (only && (only === 'picture') !== bin) continue;
    for (const m of s.matchAll(re)) out.push({ line: bin ? 0 : s.slice(0, m.index).split('\n').length, what });
  }
  return out;
}

test('nothing private is in the repository', (t) => {
  let files;
  try { files = execFileSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean); } catch { return t.skip('not a git checkout'); }
  const bad = [];
  for (const f of files) {
    if (/^test\/files\/art\/[\w-]+\.psd$/.test(f)) continue; // published by another project as they are (LICENSES.txt beside them)
    let buf; try { if (!statSync(root + f).isFile()) continue; buf = readFileSync(root + f); } catch { continue; } // deleted, not committed yet
    for (const x of privateIn(buf)) bad.push(`${f}${x.line ? ':' + x.line : ''}: ${x.what}`);
  }
  assert.deepEqual(bad, [], 'take these out before they are pushed; a key that was pushed has to be replaced too');
});

test('the check for private things knows them, and leaves made-up ones alone', () => {
  // put together here, so that this file passes its own check
  const j = (...a) => a.join(''), n = (k) => '0a1B2c3D4e5F6g7H8i9J'.repeat(4).slice(0, k), kinds = (s) => privateIn(Buffer.from(s)).map((x) => x.what);
  for (const [s, what] of [
    [j('-----BEGIN RSA PRIV', 'ATE KEY-----'), 'a private key'], [j('gh', 'p_', n(36)), 'a GitHub token'], [j('AK', 'IA', 'ABCDEFGH12345678'), 'a cloud key'],
    [j('s', 'k-', n(40)), 'an API key'], [j('xo', 'xb-', n(24)), 'a chat token or webhook'], [j('ey', 'J', n(20), '.ey', 'J', n(20), '.', n(20)), 'a sign-in token'],
    [j('https://bo:', 'hunter2x', '@host.test/'), 'a password in an address'], [j('/Us', 'ers/bo.lee/Games'), 'a home folder'], [j('C:', '\\Users\\', 'bo\\Games'), 'a home folder'],
    [j('https://claude.', 'ai/artifact/', n(22)), 'a link or id from someone\'s own account'], [j('bo.lee', '@', 'mail.com'), 'an e-mail address'],
  ]) assert.deepEqual(kinds('a line\n' + s), [what], what);
  assert.deepEqual(privateIn(Buffer.from('one\ntwo ' + j('gh', 'p_', n(36)))), [{ line: 2, what: 'a GitHub token' }]);
  assert.deepEqual(privateIn(Buffer.from('\xff\xd8\xff\xe1\0\x10Exif\0\0', 'latin1')).map((x) => x.what), ['camera or author notes in a picture']);
  for (const s of ['mia@example.com', '/home/you/game', '/home/runner/work/shop', 'C:\\Users\\you\\game', 'https://claude.ai/artifact/<id>', 'git@github.com:Youtouch/BetterArtifacts.git', 'icon@2x.png', 'https://x-access-token:${TOKEN}@github.com/a/b']) assert.deepEqual(kinds(s), [], s);
});

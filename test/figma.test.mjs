// Figma (tools/figma.mjs, connect/figma-notes.mjs, connect/from/figma.mjs) against a stand-in for its API on this machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { figma } from '../tools/figma.mjs';
import { figmaLink, commentsFeedback, framesReview, notesToPost, threads } from '../connect/figma-notes.mjs';
import from from '../connect/from/figma.mjs';
import { connections, exportNotes } from '../tools/connect.mjs';
import { allNotes } from '../connect/notes.mjs';
import { check as formatCheck } from '../tools/format.mjs';
import { fakeFigma, comments, nodes, FRAMES } from './figma/fake.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), cli = join(root, 'bin/betterartifacts.mjs');
const LINK = 'https://www.figma.com/design/KeyWebShop123/Web-shop', sam = join(root, 'test/figma/which-checkout-r1-sam.feedback.json');
const dir = () => mkdtempSync(join(tmpdir(), 'figma-'));
const json = (f) => JSON.parse(readFileSync(f, 'utf8'));
/** Runs a command against the stand-in: { out, err, s, waits }. */
async function run(args, { fail, token = 'figd_test', ask } = {}) {
  const s = await fakeFigma({ fail }), said = [], waits = [];
  let err = '';
  try { await figma(args, { api: s.api, token, log: (x) => said.push(x), sleep: async (n) => { waits.push(n); }, ask: ask || (async () => 'y') }); } catch (e) { err = e.message; } finally { s.close(); }
  assert.ok(!`${said.join()}${err}`.includes('figd_'), 'the token is never printed');
  assert.ok(s.seen.every((x) => !x.url.includes('figd_') && (x.host === 'api') === ('x-figma-token' in x.headers)), 'the token goes to the API as a header, and nowhere else');
  return { out: said.join('\n'), err, s, waits };
}

test('links: files, frames, branches, FigJam, old and embedded ones', () => {
  const l = (s) => { const { kind, key, node, main } = figmaLink(s); return [kind, key, node, main]; };
  assert.deepEqual(l(`${LINK}?node-id=1-2&t=abc-1`), ['design', 'KeyWebShop123', '1:2', undefined]);
  assert.deepEqual(l('figma.com/file/KeyWebShop123/x?node-id=1%3A2'), ['file', 'KeyWebShop123', '1:2', undefined]);
  assert.deepEqual(l('https://www.figma.com/design/KeyWebShop123/branch/BranchKey456/Web-shop?node-id=I1-2%3B3-4'), ['design', 'BranchKey456', 'I1:2;3:4', 'KeyWebShop123']);
  assert.deepEqual(l('https://www.figma.com/board/KeyWebShop123/Jam'), ['board', 'KeyWebShop123', '', undefined]);
  assert.deepEqual(l(`https://www.figma.com/embed?embed_host=x&url=${encodeURIComponent(`${LINK}?node-id=3-1`)}`).slice(1, 3), ['KeyWebShop123', '3:1']);
  assert.throws(() => figmaLink('https://www.figma.com/community/file/123456789'), /Community/);
  assert.throws(() => figmaLink('https://figma.com.example.org/design/KeyWebShop123/x'), /is not figma\.com/);
  assert.throws(() => figmaLink('my file'), /not a Figma link/);
  assert.throws(() => figmaLink('https://www.figma.com/files/recent'), /names no file/);
});

test('comments: a digest an agent can act on, and a feedback file every connection takes', async () => {
  const out = dir(), r = await run(['comments', LINK, '--out', out]);
  assert.equal(r.err, '');
  assert.match(r.out, /comments on "Web shop" in Figma \(5 open, from Ana, Lee, 美咲; 1 resolved left out\)/);
  assert.match(r.out, /\[checkout\] "Checkout" 800×600 https:\/\/www\.figma\.com\/design\/KeyWebShop123\?node-id=1-1\n {2}12\. pin \[Pay now\] at 190,495px "Too small on a phone, make it 56 px high" \(Ana, 2026-12-20\)\n {5}↳ Lee, 2026-12-21: "Agree, and "Pay" is enough"\n {5}👍 Lee/, 'numbered as in Figma, on the layer under the pin');
  assert.match(r.out, /13\. box around \[Card form\] at 400,220px/, 'a hidden layer on top is not what they pointed at');
  assert.match(r.out, /15\. pin \[支払う\][^\n]*ボタンの色を変えて 🙂/);
  assert.match(r.out, /"Frame 7:7" \(no longer in the file\)/);
  assert.match(r.out, /16\. pin at 640,-80 on the canvas/);
  assert.doesNotMatch(r.out, /wrong font/);
  const doc = json(join(out, 'figma-web-shop.feedback.json'));
  assert.deepEqual(formatCheck(doc).errors, []);
  assert.deepEqual(doc.options.checkout.marks[0].at, [0.24, 0.83]);
  assert.equal(allNotes([doc]).length, 5);
  for (const c of (await connections('to')).filter((x) => x.takes === 'notes')) { const w = exportNotes(c, [doc]); assert.ok((w.text ?? w.bytes).length > 20, c.id); }
  const all = await run(['comments', LINK, '--resolved', '--out', out]);
  assert.match(all.out, /6 in all[\s\S]*3\. pin [^\n]*wrong font[^\n]*\n {5}✓ resolved 2026-12-02/);
});

test('comments: still useful without the frames, and with odd input', async () => {
  const big = { status: 400, err: 'Request too large' }, r = await run(['comments', LINK, '--out', dir()], { fail: { '/nodes': [big] } });
  assert.match(r.out, /\[Pay now\]/, 'a frame too big for one answer is asked for again, shallower');
  assert.ok(r.s.seen.some((x) => /depth=2/.test(x.url)));
  const none = await run(['comments', LINK, '--out', dir()], { fail: { '/nodes': [{ status: 429, headers: { 'retry-after': '400000', 'x-figma-rate-limit-type': 'low' } }] } });
  assert.match(none.out, /no names for the frames and layers: .*try again in 5 days\. A View or Collab seat/);
  assert.match(none.out, /\[frame-1-1\] "Frame 1:1" https[^\n]*\n {2}12\. pin at 190,495px/);
  assert.deepEqual(threads([{ id: '2', parent_id: '1', message: 'left over', created_at: '' }]).map((t) => [t.n, t.c.id]), [[1, '2']], 'a reply whose comment was deleted');
  const odd = commentsFeedback({ comments: [{ id: '1', message: 'x'.repeat(9000), user: null, client_meta: null }] });
  assert.equal(odd.doc.options.canvas.marks[0].by, 'someone');
  assert.deepEqual(formatCheck(odd.doc).errors, []);
  assert.throws(() => threads({ status: 403 }), /it needs the JSON/);
});

test('a limit is waited out when it is short; refusals say what to do', async () => {
  const slow = await run(['comments', LINK, '--out', dir()], { fail: { '/comments': [{ status: 429, headers: { 'retry-after': '7' } }] } });
  assert.deepEqual([slow.err, slow.waits], ['', [7]]);
  assert.match((await run(['comments', LINK], { token: 'figd_wrong' })).err, /Invalid token.*file_comments:read and file_content:read/);
  assert.match((await run(['comments', LINK], { token: '' })).err, /FIGMA_TOKEN.*file_comments:read[\s\S]*import figma/);
  assert.match((await run(['comments', LINK], { token: 'figd_a\nb' })).err, /odd characters/);
  assert.match((await run(['comments', 'https://www.figma.com/design/NoSuchFile99/x'])).err, /no such file, or this token's account can't open it/);
  assert.match((await run(['comments', LINK, '--token', 'figd_x'])).err, /keep the token off the command line/);
  assert.match((await run(['comments', LINK, '--all'])).err, /figma comments takes --out, --resolved/);
  assert.match(spawnSync(process.execPath, [cli, 'figma'], { encoding: 'utf8' }).stderr, /^usage:/);
  const { FIGMA_TOKEN, ...env } = process.env;
  assert.match(spawnSync(process.execPath, [cli, 'figma', 'comments', LINK], { encoding: 'utf8', env }).stderr, /^error: Figma needs your own token/);
});

test('review: frames become options at one scale, with their layers named and their open comments shown', async () => {
  const out = join(dir(), 'r'), r = await run(['review', `${LINK}?node-id=1-1`, `${LINK}?node-id=5-1`, '--title', 'Which checkout', '--out', out], { fail: { pictures: [403] } });
  assert.equal(r.err, '');
  assert.equal(r.s.seen.filter((x) => x.url.includes('/v1/images/')).length, 2, 'an expired picture link is asked for again, once');
  assert.ok(r.s.seen.some((x) => /use_absolute_bounds=true/.test(x.url)));
  const spec = json(join(out, 'review.json'));
  assert.deepEqual(formatCheck(spec).errors, []);
  assert.deepEqual(spec.stage, { width: 800, height: 844 });
  assert.deepEqual(spec.options.map((o) => [o.id, o.label, o.figma.node, o.figma.box]), [['today', 'Checkout', '1:1', [0, 0, 800, 600]], ['a', 'Checkout v2', '2:1', [0, 0, 800, 600]], ['b', '支払い画面', '3:1', [205, 0, 390, 844]]]);
  assert.equal(spec.where['place-order'], 'https://www.figma.com/design/KeyWebShop123?node-id=I2-6%3B4-2 (in frame 2:1, 800×600)');
  assert.ok(spec.where['pay-button'] && spec.where['pay-button-a'], 'the same layer name on two frames');
  assert.ok(!Object.keys(spec.where).some((k) => /rectangle|hidden/.test(k)), 'names Figma gave by itself, and hidden layers, are left out');
  assert.deepEqual(spec.others, ['feedback/ana-figma.feedback.json', 'feedback/lee-figma.feedback.json', 'feedback/figma.feedback.json']);
  const ana = json(join(out, spec.others[0])), lee = json(join(out, spec.others[1]));
  assert.deepEqual([ana.reviewer, ana.options.today.marks[0].on, ana.options.today.marks[0].at], ['Ana (Figma)', ['pay-now'], [0.238, 0.586]]);
  assert.deepEqual([lee.team[0].on, lee.team[0].replies[0].text], ['Ana (Figma):today#1', 'Agree, and "Pay" is enough']);
  const b = spawnSync(process.execPath, [cli, 'build', join(out, 'review.json'), join(out, 'out')], { encoding: 'utf8' });
  assert.match(b.stdout, /built .*parts .*place-order/);
  assert.doesNotMatch(b.stdout, /warn|error/);
  assert.match((await run(['review', `${LINK}?node-id=1-1`, `${LINK}?node-id=2-1`, '--out', out])).err, /exists/);
});

test('review: a branch beside its file, and what it can\'t do in words', async () => {
  const out = join(dir(), 'r'), branch = 'https://www.figma.com/design/KeyWebShop123/branch/BranchKey456/Web-shop?node-id=1-1';
  const r = await run(['review', `${LINK}?node-id=1-1`, branch, '--out', out]);
  assert.equal(r.err, '');
  const spec = json(join(out, 'review.json'));
  assert.deepEqual(spec.options.map((o) => [o.label, o.figma.key]), [['Checkout', 'KeyWebShop123'], ['Checkout (a)', 'BranchKey456']]);
  assert.match(spec.options[1].summary, /in the branch "New checkout"/);
  const err = async (...a) => (await run(['review', ...a, '--out', join(dir(), 'n')])).err;
  assert.match(await err(`${LINK}?node-id=1-1`), /at least two frames/);
  assert.match(await err(LINK), /names no frame/);
  assert.match(await err(`${LINK}?node-id=1-1`, '7:7'), /no layer 7:7 in "Web shop"/);
  assert.match(await err(`${LINK}?node-id=1-1`, '2:1', '--scale', '9'), /0\.01 to 4/);
  const gone = join(dir(), 'n');
  assert.match((await run(['review', `${LINK}?node-id=1-1`, '2:1', '--out', gone], { fail: { pictures: [403, 403] } })).err, /could not be downloaded/);
  assert.ok(!existsSync(gone), 'nothing half made is left');
});

test('send: a note of several lines is one comment', () => {
  const doc = (reviewer, note) => ({ review: 'r', round: 1, reviewer, options: { a: { label: 'A', note } } }), spec = { options: [{ id: 'a', figma: { key: 'K', node: '1:1', w: 9, h: 9, box: [0, 0, 9, 9] } }] };
  const { posts } = notesToPost([doc('Sam', 'One\n- two\n- three'), doc('Mia', 'Other')], { spec });
  assert.deepEqual(posts.map((p) => p.message), ['One\n- two\n- three\n\nSam (r r1 Sam:a:note)', 'Other\n\nMia (r r1 Mia:a:note)']);
});
test('send: the notes land on the frames at their spots, once, after a yes', async () => {
  const no = await run(['send', sam], { ask: async () => 'n' });
  assert.match(no.out, /4 comments to post, in your name:[\s\S]*nothing was posted/);
  assert.equal(no.s.posted.length, 0);
  const s = await fakeFigma(), said = [], o = { api: s.api, token: 'figd_test', log: (x) => said.push(x), ask: async () => { throw new Error('asked'); } };
  try {
    await figma(['send', sam, LINK, '--yes'], o);
    assert.deepEqual(s.posted[0], { message: 'Make it green, "brand" green\n\nProblem, Sam (which-checkout r1 Sam:a#1)', client_meta: { node_id: '2:1', node_offset: { x: 200, y: 498 } } });
    // drawn at 180,20 of a frame that starts 205 px into the stage; marks are kept to a hundredth of the stage
    assert.deepEqual(s.posted[1].client_meta, { node_id: '3:1', node_offset: { x: 179, y: 17 } });
    assert.deepEqual(s.posted[2], { message: 'The phone comes first\n\nSam (which-checkout r1 Sam:b:note)', client_meta: { node_id: '3:1', node_offset: { x: 0, y: 0 } } });
    assert.deepEqual(s.posted[3], { message: 'Then we keep it\n\nSam (which-checkout r1 Sam:re 801)', comment_id: '801' }, 'a reply written on the page goes under the comment it answers');
    await figma(['send', sam], o);
    assert.equal(s.posted.length, 4);
    assert.match(said.at(-2) + said.at(-1), /4 already in Figma.*nothing new to post/);
  } finally { s.close(); }
});

test('send: stops in the middle without losing its place, and says when it can\'t', async () => {
  const half = await run(['send', sam, '--yes'], { fail: { '/comments': [{ status: 429, headers: { 'retry-after': '1' } }] } });
  assert.deepEqual([half.err, half.s.posted.length, half.waits], ['', 4, [1]]);
  const f = join(dir(), 'x.feedback.json'), put = (d) => { writeFileSync(f, JSON.stringify(d)); return f; };
  const doc = json(sam), bare = { ...doc, team: [], options: { a: { label: 'Checkout v2', note: 'no spot' } } };
  assert.match((await run(['send', put(bare), '--yes'])).err, /name no Figma frame.*--review/);
  const { spec } = framesReview({ frames: [{ key: 'KeyWebShop123', kind: 'design', node: FRAMES['1:1'] }, { key: 'KeyWebShop123', kind: 'design', node: FRAMES['2:1'] }], title: 'Which checkout' });
  writeFileSync(join(f, '../review.json'), JSON.stringify(spec));
  const told = await run(['send', f, '--yes']);
  assert.deepEqual([told.err, told.s.posted[0]?.client_meta.node_id], ['', '2:1'], 'the review.json beside it knows the frame');
  assert.match((await run(['send', join(root, 'examples/team-review/feedback'), '--yes'])).err, /name no Figma frame/);
  assert.match((await run(['send', put(commentsFeedback({ comments: comments(), nodes: nodes(['1:1']) }).doc)])).err, /came from Figma/);
  assert.match((await run(['send', sam, 'https://www.figma.com/design/BranchKey456/x', '--yes'])).err, /none of these notes is on a frame of that file/);
  assert.equal(notesToPost([{ ...doc, reviewer: '', team: [] }]).posts[0].message.split('\n').at(-1), 'Problem (which-checkout r1 a#1)');
});

test('from saved answers, with no token and no network, as the web page does it', async () => {
  const file = (name, d) => ({ name, text: JSON.stringify(d) }), opt = { link: '', resolved: 'leave out' };
  const r = from.read({ files: [file('nodes.json', nodes(['1:1', '2:1', '3:1'])), file('comments.json', comments())], options: opt });
  assert.deepEqual(r.files.map((f) => f.name), ['figma-web-shop.feedback.json', 'figma-web-shop.txt']);
  assert.match(r.files[1].text, /12\. pin \[Pay now\]/);
  assert.match(from.read({ files: [file('c.json', comments())], options: { ...opt, link: LINK } }).say.join(), /frames go by their ids/);
  assert.throws(() => from.read({ files: [file('n.json', nodes(['1:1']))], options: opt }), /no comments file/);
  assert.throws(() => from.read({ files: [file('n.json', { status: 403, err: 'Invalid token' })], options: opt }), /answered with an error: Invalid token/);
  assert.throws(() => from.read({ files: [{ name: 'a.json', text: '<html>' }], options: opt }), /not JSON/);
});

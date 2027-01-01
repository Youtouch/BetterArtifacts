// A review handed from one person to another, who looks at it later (engines/unreal/review_window/team.py): two whole editors
// from test/py/window/editor.mjs that have nothing in common but the files source control brings, or a shared folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { skip, py, root, EFFECT, Editor, openEffect, slide, stopAt } from './py/window/editor.mjs';

const type = (e, el, v) => { el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new e.w.Event(t, { bubbles: true })); };
const submit = (e, form = e.d.querySelector('.ue-sheet form')) => form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
const said = (e, re) => e.said.some((m) => m.is === 'say' && re.test(m.text));
const pill = (e) => { const p = e.d.querySelector('.ue-team'); return p && !p.hidden ? p.textContent : ''; };
const row = (e, list, re) => [...e.d.querySelectorAll(`#${list} button`)].find((b) => re.test(b.textContent));
async function hand(e, to, note, me) {
  e.click('[data-ue="hand"]');
  const form = await e.until(() => e.d.querySelector('.ue-sheet form'), 'the form');
  type(e, form.elements.to, to); type(e, form.elements.note, note); if (me) type(e, form.elements.me, me);
  const how = form.textContent, loads = e.loads; submit(e, form);
  await e.until(() => e.loads > loads && pill(e), 'the review after it was handed over');
  return how;
}
async function answer(e, say) {
  e.click('[data-ue="answer"]');
  const form = e.d.querySelector('.ue-sheet form');
  assert.equal(form.querySelector('.ue-main').disabled, true, 'nothing is decided for them'); assert.doesNotMatch(e.d.querySelector('.rk').textContent, /saves a small file/, 'one way to send is told, not two');
  form.querySelector(`input[value="${say}"]`).click(); assert.equal(form.querySelector('.ue-main').disabled, false); submit(e, form);
  await e.until(() => /^You /.test(pill(e)), 'that the answer is out');
}
/** An editor that looks often, so a test doesn't have to wait. */
async function editor(name_, more = '') {
  const e = new Editor(name_);
  await e.py('from review_kit_core import team, session, pages\nteam.EVERY = 0.2; session.SAME_EVERY = pages.SAME_EVERY = 0.2\n' + more);
  return e;
}
const pages = (e) => e.files('team').map((id) => [id, e.files('team', id)]);
const name = (e, n) => e.py(`from review_kit_core.together import LIVE; LIVE.called("${n}"); S["user"] = "${n.toLowerCase()}.lee"`);

test('a review that an older version of the plugin wrote goes on in this one, as a studio updates one computer after the other', { skip, timeout: 60000 }, async () => {
  const id = 'ns-trail-20270101-15a72c', from = join(root, 'test/fixtures/unreal-team-0.42.2', id), all = readdirSync(from);  // as 0.42.2 wrote it: handed over by Ada, answered by Kim
  const bring = (e, files) => { const to = join(e.project, 'ReviewKit/team', id); mkdirSync(to, { recursive: true }); for (const f of files) cpSync(join(from, f), join(to, f)); };
  const first = async (e, who, list) => {
    await name(e, who); await e.py(EFFECT + 'S["selected_assets"] = []\nreview_window.open_window()');
    (await e.until(() => row(e, list, /NS_Trail/), `the review in ${who}'s list`, 15000)).click();
    await e.until(() => /Live in the viewport/.test(e.bar) && pill(e), 'the review');
  };
  const b = await editor('older-lead'), a = await editor('older-artist');
  bring(b, all.filter((f) => /-handed\./.test(f))); await first(b, 'Kim', 'todo');
  assert.equal(pill(b), 'From Ada'); assert.equal(b.w.ReviewKit.config.question, 'Too long?');
  b.w.ReviewKit.open({ format: 'betterartifacts.feedback/1.3', review: b.w.ReviewKit.config.review, round: 1, reviewer: 'Kim', comments: { overall: 'Shorter' } });
  await answer(b, 'changes-required');
  bring(a, all); await first(a, 'Ada', 'todo');
  assert.equal(pill(a), 'Kim asks for changes');
  await a.until(() => a.w.ReviewKit.others().some((o) => o.name === 'Kim'), 'the notes of an answer that the older one wrote');
  for (const e of [a, b]) { assert.deepEqual(e.pageErrors, []); await e.end(); }
});

test('an artist hands an effect over, the lead asks for changes later, and approves the next round', { skip, timeout: 90000 }, async () => {
  const a = await editor('team-artist'), b = await editor('team-lead'), depot = join(a.project, '..', 'depot-1');
  // p4 knows who submitted what (test/py/window/bin/p4), as the server does
  const perforce = `\nimport os\nS["depot"] = ${JSON.stringify(depot)}\nos.environ["P4_KEPT"] = ${JSON.stringify(depot + '.json')}\nos.environ["PATH"] = ${JSON.stringify(join(root, 'test/py/window/bin'))} + os.pathsep + os.environ["PATH"]\n`;
  await a.py(perforce); await b.py(perforce); await name(b, 'Kim');
  await openEffect(a);
  assert.equal(pill(a), '', 'nobody has it yet');
  assert.ok(a.d.querySelector('[data-ue="menu"] + .ue-menu').hidden); a.click('[data-ue="menu"]'); assert.ok(!a.d.querySelector('[data-ue="menu"] + .ue-menu').hidden);
  const how = await hand(a, 'kim, Sam, KIM', 'Is the tail too long up close?', 'Ada');
  assert.match(how, /Submit the review to Perforce now/);
  assert.equal(pill(a), 'Waiting for kim and Sam');
  assert.ok(said(a, /Handed over to kim and Sam\. It's submitted to Perforce\./));
  const [words, files] = (await a.py('out = S["submitted"]'))[0];
  assert.match(words, /^Review: NS_Trail, round 1, for kim and Sam$/);
  assert.ok(files.every((f) => f.startsWith('ReviewKit/team/ns-trail-')), files.join());
  assert.ok(files.some((f) => /-ada-handed\.json$/.test(f)) && files.some((f) => /-ada-handed\.setup\.json$/.test(f)));

  const lists = (e) => e.py('out = {k: sorted(v[1]) for k, v in S.get("collections", {}).items()}'), NS = ['/Game/FX/NS_Trail'];
  await a.until(async () => JSON.stringify(await lists(a)) === JSON.stringify({ 'Review - in review': NS }), 'where it stands, in a list of the Content Browser');

  // the lead, later, on another computer
  await b.py(EFFECT + 'S["selected_assets"] = []\nreview_window.open_window()');
  await b.until(() => b.d.getElementById('latest') && !b.d.getElementById('latest').hidden, 'a way to get the latest');
  assert.match(b.d.getElementById('todo').textContent, /Nothing now/);
  b.click('#latest');
  const mine = await b.until(() => row(b, 'todo', /NS_Trail/), 'what waits for Kim', 15000);
  assert.match(mine.textContent, /from Ada.*Is the tail too long up close\?.*Your turn/);
  await b.until(async () => JSON.stringify(await lists(b)) === JSON.stringify({ 'Review - waits for you': NS }), 'the lead\'s own list'); assert.equal(await b.py('out = S["collections"]["Review - waits for you"][0]'), 1, 'which nobody else has');
  mine.click();
  await b.until(() => /Live in the viewport/.test(b.bar) && pill(b), 'the review in the lead\'s own viewport');
  assert.equal(pill(b), 'From Ada');
  assert.equal(b.w.ReviewKit.config.question, 'Is the tail too long up close?');
  for (const no of ['hand', 'settings', 'apply']) assert.equal(b.d.querySelector(`[data-ue="${no}"]`), null, no + ' is the author\'s');
  await stopAt(b, 9); b.click('[data-screenpick="side"]');
  await b.until(() => b.shows('side')?.effects[0]?.frame === 9, 'the same frame in it');
  assert.ok(!said(b, /another version/), 'both have the same files');
  await b.w.ReviewKit.open({ format: 'betterartifacts.feedback/1.3', review: 'ns-trail', round: 1, reviewer: 'Kim', state: { v: 1, marks: [{ id: 'm1', kind: 'pin', opt: 'today', x: 300, y: 200, label: 'Too long here', t: 0.15, screen: 'side', color: '#ffb020' }], overall: 'Close, but not yet' }, options: {} });
  await answer(b, 'changes-required');
  assert.equal(pill(b), 'You asked for changes');
  assert.ok(said(b, /Sent your changes to Ada\. It's submitted to Perforce\./));

  // the artist gets the project's latest while the review is still open
  await a.py('from review_kit_core import team; team.get_latest()');
  await a.until(() => /Kim asks for changes/.test(pill(a)), 'what the lead said', 15000);
  await a.until(() => a.w.ReviewKit.others().some((o) => o.name === 'Kim'), 'the lead\'s notes on the page');
  assert.ok(said(a, /Kim asks for changes, with 2 notes/));
  await a.until(async () => JSON.stringify(await lists(a)) === JSON.stringify({ 'Review - in review': [], 'Review - waits for you': NS }), 'that it is the artist\'s turn');
  slide(a, 'width', 2);
  // answers under the note, and hands over the next round
  const doc = a.w.ReviewKit.feedback();
  doc.team = [{ on: 'Kim:today#1', id: 'm1', resolved: { done: true, at: '2026-12-30T10:00:00Z' }, replies: [{ text: 'Shorter now', at: '2026-12-30T10:00:00Z' }] }];
  a.w.ReviewKit.feedback = () => doc;
  await hand(a, 'Kim', 'Half as long, and thinner');
  assert.equal(a.w.ReviewKit.config.round, 2);
  assert.equal(pill(a), 'Waiting for Kim');
  assert.equal(a.w.ReviewKit.config.history[0].approval, 'changes-required');

  await b.until(async () => { await b.py('from review_kit_core import team; team.get_latest()'); return said(b, /Ada handed over round 2/); }, 'that there is another round', 15000);
  b.click('[data-ue="home"]');
  (await b.until(() => row(b, 'todo', /round 2/), 'round 2 in the list', 15000)).click();
  await b.until(() => b.w.ReviewKit?.config?.round === 2 && pill(b) === 'From Ada', 'round 2');
  const last = b.w.ReviewKit.config.lastRound;
  assert.deepEqual([...last.items].map((x) => [x.key, x.said, x.status, x.reply]), [['today#1', 'Too long here', 'done', 'Shorter now'], ['overall', 'Close, but not yet', 'answered', 'Half as long, and thinner']]);
  assert.match(b.d.body.textContent, /Ada answered 2 of 2/);
  await answer(b, 'approved');
  await a.py('from review_kit_core import team; team.get_latest()');
  await a.until(() => pill(a) === 'Approved by Kim', 'the approval', 15000);
  // who really submitted it, from the server and not from what is in the file
  const sent = async (e) => { e.click('[data-ue="menu"]'); e.click('[data-ue="line"]'); return e.until(() => /submitted|could not/.test(e.d.querySelector('.ue-sent')?.textContent.replace(/^Asking.*/, '') || '') && e.d.querySelector('.ue-sent').textContent, 'who submitted it', 15000); };
  assert.equal(await sent(a), "Kim's answer was submitted to Perforce by kim.lee."); assert.match(a.d.querySelector('.ue-sheet textarea').value, /^NS_Trail: approved by Kim on /); a.click('.ue-cancel');
  await a.py('os.environ["P4_KEPT"] = ""'); assert.match(await sent(a), /^Perforce could not be asked who submitted it\. It needs the p4 command/); a.click('.ue-cancel');
  await a.py(perforce);
  // changed after it was approved
  await a.py('unreal.TRAIL.users["User.Width"] = 5.0; unreal.save(unreal.TRAIL)');
  await a.until(() => pill(a) === 'Changed since Kim approved it', 'that it is another one now', 15000);
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  a.click('[data-ue="home"]');
  await a.until(() => row(a, 'handed', /NS_Trail.*Changed since it was approved/), 'where it stands, on the first page', 15000);
  assert.match(a.d.getElementById('which').textContent, /Open 1Yours 1Approved 0All 1/);
  type(a, a.d.getElementById('find'), 'kim'); assert.ok(row(a, 'handed', /NS_Trail/), 'found by who it went to');
  type(a, a.d.getElementById('find'), 'sam'); assert.equal(row(a, 'handed', /./), undefined); assert.match(a.d.getElementById('more').textContent, /None with that/);
  // the page for producers, and the same one made without Unreal
  a.click('#overview'); await a.until(() => a.files().includes('reviews.html'), 'the page');
  const page = readFileSync(join(a.project, 'ReviewKit/reviews.html'), 'utf8');
  assert.match(page, /<b>NS_Trail<\/b><small>Effect, round 2<\/small>/); assert.match(page, /Approved by Kim, and changed since/); assert.match(page, /Nothing waits for anybody\./);
  assert.match(page, /kim\.lee.*was submitted to Perforce by kim\.lee/);
  execFileSync(py, [join(root, 'engines/window/review_kit_core/overview.py'), join(a.project, 'ReviewKit/team'), join(a.project, 'made.html')], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  assert.match(readFileSync(join(a.project, 'made.html'), 'utf8'), /Approved by Kim<\/span>/);
  assert.equal(a.d.querySelectorAll('#list button').length, 0, 'it is not in the list twice');
  await a.end(); await b.end();
});

test('the overview says how long an approval took, for whoever plans', { skip }, () => {
  const out = execFileSync(py, ['-c', `
import sys; sys.path.insert(0, ${JSON.stringify(join(root, 'engines/window/review_kit_core'))})
import rounds as R, overview as O
def item(n, *steps):
    ev = [R.clean_event(dict({"v": 1, "who": w, "at": "", "round": r, "name": n, "to": ["Kim"], "source": "model"}, **({"verdict": v} if v else {})), "%s-%s-%s.json" % (at, w.lower(), "answer" if v else "handed")) for at, w, r, v in steps]
    return R.state_of(n, ev)
print(O.page([item("Crate", ("20261228T090000000Z", "Ada", 1, None), ("20261228T100000000Z", "Kim", 1, "changes-required"), ("20261229T090000000Z", "Ada", 2, None), ("20261231T090000000Z", "Kim", 2, "approved")),
              item("Lamp", ("20261230T090000000Z", "Ada", 1, None), ("20261230T093000000Z", "Kim", 1, "approved")), item("Rock", ("20261230T090000000Z", "Ada", 1, None), ("20261230T140000000Z", "Kim", 1, "approved")),
              item("Tree", ("20261230T090000000Z", "Ada", 1, None))]))`], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  assert.match(out, /<p>It is the turn of Kim \(1\)\. 3 are approved\. Half of them took no more than 5 hours, and 2 were right in the first round\. Made on/);
  assert.match(out, /took 3 days and 2 rounds/); assert.match(out, /took 30 minutes and 1 round</); assert.equal(out.match(/, took /g).length, 3);
});

test('what the others would not have is said before it goes out; a server that is away loses nothing', { skip, timeout: 60000 }, async () => {
  const a = await editor('team-warn', 'S["mine"] = {"/Game/FX/NS_Trail"}');
  await openEffect(a); a.click('[data-ue="hand"]');
  const form = await a.until(() => a.d.querySelector('.ue-sheet form'), 'the form');
  assert.match(form.querySelector('.ue-carry').textContent, /Send the asset itself along \(0\.1 MB\), so they see it live before you submit it/);
  assert.ok(form.elements.carry.checked && !form.elements.along.checked, 'so the asset goes along, and pictures aren\'t needed');
  assert.ok(!form.querySelector('.ue-main').disabled);
  a.click('.ue-cancel');
  await a.py('S["dirty"].add("/Game/FX/NS_Trail"); S["mine"] = set(); a = 1'); a.click('[data-ue="hand"]');
  await a.until(() => /NS_Trail has changes that nobody saved\. Send pictures along, or save first/.test(a.d.querySelector('.ue-warn')?.textContent), 'that it is not saved');
  a.d.querySelector('.ue-sheet form').elements.along.click();
  assert.ok(a.d.querySelector('.ue-sheet .ue-main').disabled, 'without pictures it has to be saved');
  a.click('.ue-cancel');
  await a.py('S["dirty"].clear(); S["offline"] = True');
  a.click('[data-ue="hand"]'); await a.until(() => a.d.querySelector('.ue-sheet form'), 'the form');
  type(a, a.d.querySelector('.ue-sheet form').elements.to, 'Ada'); type(a, a.d.querySelector('.ue-sheet form').elements.me, 'Ada'); submit(a);
  await a.until(() => said(a, /Write the name of someone else/), 'that it is yourself');
  await hand(a, 'Kim', '', 'Ada');
  assert.ok(said(a, /Perforce did not submit it: the server is not there\. The files are marked for add, so submit ReviewKit\/team yourself\./));
  assert.equal(pages(a).length, 1);
  await a.end();
});

test('in another level it stands in front of the lead, with its cameras; another version of it is said; without it, too', { skip, timeout: 60000 }, async () => {
  const a = await editor('team-level-a'), shared = join(a.project, '..', 'shared reviews'), use = (e) => { mkdirSync(join(e.project, 'ReviewKit'), { recursive: true }); writeFileSync(join(e.project, 'ReviewKit/settings.json'), JSON.stringify({ team: shared })); };
  const b = await editor('team-level-b'); for (const e of [a, b]) use(e);
  await name(b, 'Kim'); await openEffect(a);
  assert.doesNotMatch(await hand(a, 'Kim', '', 'Ada'), /Submit the review to \w/, 'a shared folder needs no source control');
  assert.ok(said(a, /It's in the shared folder/)); assert.deepEqual(await a.py('out = S["submitted"] + S["added"]'), []);
  assert.deepEqual(a.files('team'), []);
  await b.py('review_window.open_window()');
  (await b.until(() => row(b, 'todo', /NS_Trail/), 'it in the list')).click();
  await b.until(() => said(b, /NS_Trail isn't in your project yet\. Get the project's latest/), 'that it is not here');
  await b.py(EFFECT + 'S["selected_assets"] = []\nunreal.TRAIL.users["User.Width"] = 8.0\nunreal.EDITOR.name_ = "L_Other"\nunreal.UnrealEditorSubsystem.view = (unreal.Vector(5000, 0, 100), unreal.Rotator(yaw=90))');
  row(b, 'todo', /NS_Trail/).click();
  await b.until(() => pill(b) === 'From Ada', 'the review');
  await b.until(() => said(b, /another version of NS_Trail than Ada handed over/) && said(b, /Ada made this in .*Here it stands in the level you have open/), 'both of it');
  const far = await b.py('s = W.session.setup; import math; out = [math.dist(c["view"]["at"], s["at"]) for c in s["cameras"]] + [s["at"], s["turn"]]'), was = await a.py('s = W.session.setup; import math; out = [math.dist(c["view"]["at"], s["at"]) for c in s["cameras"]] + [s["at"], s["turn"]]');
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(far[i] - was[i]) < 0.01, 'the cameras are as far from it as they were');
  assert.notDeepEqual(far[4], was[4]);
  await b.end(); await a.end();
});

test('a text goes round: the reader gets the words as they were handed over, and what is new in the next round', { skip, timeout: 60000 }, async () => {
  const depot = (e) => `\nS["depot"] = ${JSON.stringify(join(e.project, '..', 'depot-text'))}\n`, a = await editor('team-text-a'), b = await editor('team-text-b');
  await a.py(depot(a)); await b.py(depot(a)); await name(b, 'Kim');
  mkdirSync(join(a.project, 'Docs')); writeFileSync(join(a.project, 'Docs/dash.md'), '# Dash\n\nA dash costs 25 stamina.\n\nIt has no cooldown.\n');
  await a.py('review_window.open_window()'); await a.until(() => a.d.getElementById('path'), 'the first page');
  type(a, a.d.getElementById('path'), 'Docs/dash.md'); submit(a, a.d.getElementById('text'));
  await a.until(() => a.d.querySelector('.rk-doc'), 'the text');
  await hand(a, 'Kim', 'Is the cost right?', 'Ada');
  const open = async (round) => {
    await b.py('from review_kit_core import team; team.get_latest(); team.SHELF.all(); review_window.open_window()');
    (await b.until(() => row(b, 'todo', new RegExp(round > 1 ? 'round ' + round : 'Dash|dash')), 'it waits for Kim', 15000)).click();
    await b.until(() => b.d.querySelector('.rk-doc') && pill(b), 'the text on the other computer');
  };
  await open(1);
  assert.match(b.d.querySelector('.rk-doc').textContent, /costs 25 stamina/);
  await answer(b, 'approved-with-changes');
  await a.py('team.get_latest()');
  await a.until(() => /Approved with changes by Kim/.test(pill(a)), 'the answer', 15000);
  writeFileSync(join(a.project, 'Docs/dash.md'), '# Dash\n\nA dash costs 20 stamina.\n\nIt has no cooldown.\n');
  await hand(a, 'Kim', '20 it is');
  await open(2);
  assert.match(b.d.querySelector('.rk-doc').textContent, /costs 2520 stamina/, 'the old number struck, the new one after it');
  assert.match(b.w.ReviewKit.config.text.files[0].was, /costs 25 stamina/);
  assert.equal(b.w.ReviewKit.config.round, 2);
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  await a.end(); await b.end();
});

test('a shot from the game goes with its pictures, two people answer at once, and a page for outsiders says nothing of it', { skip, timeout: 60000 }, async () => {
  const a = await editor('team-game-a', EFFECT + 'S["selected_assets"] = []\nreview_window.open_window()'), depot = join(a.project, '..', 'depot-game');
  await a.py(`S["depot"] = ${JSON.stringify(depot)}`);
  await a.until(() => a.d.getElementById('catch'), 'the first page'); a.click('#catch');
  await a.until(async () => (await a.py('out = S["play"]')) === 'asked', 'the game asked to start');
  await a.py('unreal.WORLDS[:] = [unreal.World("Server", "server"), unreal.World("Game", "client")]');
  await a.until(async () => (await a.py('c = W.session.catcher; out = bool(c and c.watch.on is not None)')), 'waiting for a shot');
  await a.py('unreal.fire(unreal.WORLDS[1], unreal.TRAIL, (100, 0, 150), life=0.1)');
  await a.until(() => /Shots from the game/.test(a.bar), 'the review of the shot', 20000);
  assert.match(await hand(a, 'Kim, Sam', 'From the client', 'Ada'), /the pictures of the shots/);
  const readers = [];
  for (const who of ['Kim', 'Sam']) {
    const e = await editor('team-game-' + who); readers.push(e);
    await name(e, who); await e.py(`S["depot"] = ${JSON.stringify(depot)}; team.get_latest(); review_window.open_window()`);
    (await e.until(() => row(e, 'todo', /NS_Trail/), 'it waits for ' + who)).click();
    await e.until(() => pill(e) === 'From Ada' && /Shots from the game/.test(e.bar), 'the shot');
    const cam = e.w.ReviewKit.config && e.d.querySelector('.rk-stage .ue-cam').dataset.cam;
    await e.until(() => [...e.d.querySelectorAll('.rk-stage .ue-cam')].some((c) => e.shows(c.dataset.cam)), 'its pictures, without the effect in the project ' + cam);
  }
  await Promise.all([answer(readers[0], 'approved'), answer(readers[1], '')]);
  await a.py('team.get_latest()');
  await a.until(() => pill(a) === 'Sam sent notes', 'both answers', 15000);
  a.click('[data-ue="share"]');
  await a.until(() => a.files().some((f) => f.endsWith('.html')), 'the page for others');
  const page = readFileSync(join(a.project, 'ReviewKit', a.files().find((f) => f.endsWith('.html'))), 'utf8'), config = JSON.parse(/id="rk-config">([\s\S]*?)<\/script>/.exec(page)[1]);
  assert.deepEqual([config.history, config.from, config.lastRound], [undefined, undefined, undefined]);
  // someone without Unreal answers on that page, and their file comes back by mail
  writeFileSync(join(a.project, 'ReviewKit', 'from-lee.feedback.json'), JSON.stringify({ format: 'betterartifacts.feedback/1.3', review: a.w.ReviewKit.config.review, round: 1, reviewer: 'Lee', approval: 'changes-required', overall: 'Too bright', options: { 'shot-1': { label: 'Shot 1', marks: [] } } }));
  a.click('[data-ue="came"]'); const files = await a.until(() => a.d.querySelectorAll('.ue-file').length && a.d.querySelectorAll('.ue-file'), 'the file');
  assert.equal(files.length, 1); assert.match(files[0].textContent, /Lee.*1 note/); files[0].click();
  await a.until(() => pill(a) === 'Lee asks for changes' && a.w.ReviewKit.others().some((o) => o.name === 'Lee'), 'what Lee said');
  a.click('[data-ue="hand"]'); await a.until(() => a.d.querySelector('.ue-closeit'), 'the form'); a.click('.ue-closeit');
  await a.until(() => pill(a) === 'Closed by Ada', 'that it is over');
  await a.end(); for (const e of readers) await e.end();
});

test('files that are half there, made by hand or by a later version do no harm', { skip, timeout: 60000 }, async () => {
  const a = await editor('team-odd'), at = join(a.project, 'ReviewKit/team/ns-x-20261230-aaaaaa'); mkdirSync(at, { recursive: true });
  const put = (n, x) => writeFileSync(join(at, n), typeof x === 'string' ? x : JSON.stringify(x));
  put('20261230T100000000Z-ada-handed.json', '{"v": 1, "kind": "han');
  put('20261230T100000001Z-ada-handed.json', { v: 2, who: 'Ada', to: ['Kim'] });
  put('20261230T100000002Z-kim-answer.json', { v: 1, who: 'Kim', round: 1, verdict: 'maybe' });
  put('notes.txt', 'not ours'); mkdirSync(join(a.project, 'ReviewKit/team/.hidden'));
  await a.py('review_window.open_window()'); await a.until(() => a.d.getElementById('todo'), 'the first page');
  assert.deepEqual(await a.py('out = list(team.SHELF.all())'), []);
  await a.py('W.session.last = None'); await a.until(() => !a.d.getElementById('later').hidden, 'that somebody has a later version');
  put('20261230T100000000Z-ada-handed.json', { v: 1, who: '<b>Ada</b>', to: ['Kim', 7], round: 'x', name: '<img src=x onerror=alert(1)>', source: 'virus', note: 5 });
  await name(a, 'Kim'); await a.py('W.session.last = None');
  const it = await a.until(() => row(a, 'handed', /img src/) || row(a, 'todo', /img src/), 'it, once it is whole');
  assert.equal(a.d.querySelector('#team img'), null);
  it.click(); await a.until(() => said(a, /not complete here yet/), 'that something is missing');
  a.click('#todo button, #handed button');
  await a.py('W.session.got({"is": "team", "id": "../../Saved"})'); await a.until(() => said(a, /not in the project any more/), 'that there is none');
  await a.end();
});

test('who submitted an answer: from Perforce, from Git, and signed in Git', { skip, timeout: 60000 }, async () => {
  assert.match(execFileSync(py, [join(root, 'test/py/proof.py'), join(root, 'engines/window')], { encoding: 'utf8', timeout: 50000 }), /all good/);
  // p4 is told what the person typed into Unreal's own source control window
  const e = await editor('team-reach');
  const reach = () => e.py('from review_kit_core.engine import ENGINE\nout = ENGINE.control().reach()');
  assert.deepEqual([...await reach()], []);
  const at = join(e.project, 'Saved/Config/WindowsEditor'); mkdirSync(at, { recursive: true });
  const ini = (more) => writeFileSync(join(at, 'SourceControlSettings.ini'), `[SourceControl.SourceControlSettings]\nProvider=Perforce\n\n[PerforceSourceControl.PerforceSourceControlSettings]\n${more}Port=ssl:p4.example:1666\nUserName=ada.b\nWorkspace=\n`);
  ini(''); assert.deepEqual([...await reach()], ['-p', 'ssl:p4.example:1666', '-u', 'ada.b']);
  ini('UseP4Config=True\n'); assert.deepEqual([...await reach()], []);
  await e.end();
});

test('one after the other: the art director is asked once the lead has approved it', { skip, timeout: 60000 }, async () => {
  // whose turn it is, from the files alone
  const out = JSON.parse(execFileSync(py, ['-c', `
import sys, json; sys.path.insert(0, ${JSON.stringify(join(root, 'engines/window/review_kit_core'))})
import rounds as R
T = "202612%02dT090000000Z"
def ev(day, who, verdict="", kind="answer", round=1, **more):
    return R.clean_event(dict({"v": 1, "who": who, "round": round, "to": ["Kim", "Lee", "Sam"], "steps": [["Kim", "Lee"], ["Sam"]], "verdict": verdict or None}, **more), "%s-%s-%s.json" % (T % day, who.lower(), kind))
def of(*events):
    i = R.state_of("x", [ev(1, "Ada", kind="handed")] + list(events)); return [i["words"], R.waits_for(i), i["since"][:8]]
print(json.dumps([of(), of(ev(2, "Kim", "approved")), of(ev(2, "Kim", "approved"), ev(4, "Lee", "approved-with-changes")), of(ev(2, "Kim", "approved"), ev(4, "Lee")), of(ev(2, "Kim", "changes-required")),
    of(ev(2, "Sam", "approved")), of(ev(2, "Kim", "approved"), ev(3, "Lee", "approved"), ev(5, "Sam", "approved")),
    of(ev(2, "Kim", "changes-required"), ev(3, "Ada", kind="handed", round=2)), R.in_steps(["Kim", "> Sam", "kim; Lee"], "Lee"), R.in_steps("Kim、Lee＞Sam"), R.in_steps(" > ,")]))`], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }));
  assert.deepEqual(out, [['Waiting for Kim and Lee, then Sam', ['Kim', 'Lee'], '20261201'], ['Waiting for Lee, then Sam', ['Lee'], '20261201'], ['Waiting for Sam', ['Sam'], '20261204'], ['Lee sent notes', ['Ada'], '20261204'], ['Kim asks for changes', ['Ada'], '20261202'],
    ['Waiting for Kim and Lee', ['Kim', 'Lee'], '20261201'], ['Approved by Kim, Lee and Sam', [], '20261205'], ['Waiting for Kim and Lee, then Sam', ['Kim', 'Lee'], '20261203'], [['Kim'], ['Sam']], [['Kim', 'Lee'], ['Sam']], []]);

  // in the window: suggested by the studio's file, and Sam's list is empty until Kim approved
  const lines = [], events = [], chat = createServer((q, a) => { let t = ''; q.on('data', (x) => { t += x; }); q.on('end', () => { const m = JSON.parse(t); if (q.url === '/events') events.push(m); else lines.push(m.text); a.end('ok'); }); });
  await new Promise((ok) => chat.listen(0, '127.0.0.1', ok));
  const settings = (e) => { mkdirSync(join(e.project, 'ReviewKit'), { recursive: true }); writeFileSync(join(e.project, 'ReviewKit/settings.json'), JSON.stringify({ notify: `http://127.0.0.1:${chat.address().port}/hook`, events: `http://127.0.0.1:${chat.address().port}/events`, tracker: 'https://tracker.example.com/browse/{task}', folders: { '/Game': { reviewers: ['Kim', '> Sam'] } } })); };
  const [a, b, c] = [await editor('steps-artist'), await editor('steps-lead'), await editor('steps-director')], depot = join(a.project, '..', 'depot-steps');
  for (const e of [a, b, c]) { settings(e); await e.py(`S["depot"] = ${JSON.stringify(depot)}`); }
  await name(a, 'Ada'); await name(b, 'Kim'); await name(c, 'Sam');
  await openEffect(a);
  a.click('[data-ue="menu"]'); a.click('[data-ue="hand"]');
  const form = await a.until(() => a.d.querySelector('.ue-sheet form'), 'the form');
  assert.equal(form.elements.to.value, 'Kim > Sam'); assert.match(form.textContent, /Kim, Sam: both at once\. Kim > Sam: Sam once Kim has approved it\./);
  type(a, form.elements.task, 'FX-12'); type(a, form.elements.note, 'Not a word of this goes there');
  const loads = a.loads; submit(a, form); await a.until(() => a.loads > loads && pill(a), 'the review after it was handed over');
  assert.equal(pill(a), 'Waiting for Kim, then Sam'); assert.ok(said(a, /Handed over to Kim, then Sam\./));
  const look = async (e) => { await e.py(EFFECT + 'S["selected_assets"] = []\nfrom review_kit_core import team; team.get_latest(); review_window.open_window()'); await e.until(() => /NS_Trail/.test(e.d.getElementById('team')?.textContent), 'the review in the list', 15000); };
  await look(c); assert.match(c.d.getElementById('todo').textContent, /Nothing now/, 'not Sam\'s turn yet');
  await look(b); row(b, 'todo', /NS_Trail/).click();
  await b.until(() => /Live in the viewport/.test(b.bar) && pill(b), 'the review');
  await answer(b, 'approved');
  await b.until(() => lines.length > 1, 'the line in the chat');
  assert.deepEqual(lines, ['Ada would like Kim to review NS_Trail (FX-12)', "Kim approved it: NS_Trail (FX-12). It is Sam's turn now."]);
  await c.py('team.get_latest()'); await c.until(() => row(c, 'todo', /NS_Trail/), 'Sam\'s turn', 15000);
  row(c, 'todo', /NS_Trail/).click(); await c.until(() => /Live in the viewport/.test(c.bar) && pill(c), 'the review'); await answer(c, 'approved');
  // the studio's own tracker hears what became of it, so its automation can move the task
  await c.until(() => events.length > 2, 'what the tracker is told');
  assert.deepEqual(events.map((x) => [x.event, x.task, x.task_state, x.state, x.who, x.answer, x.waits_for.join(), x.round]), [['handed', 'FX-12', 'waiting', 'waiting', 'Ada', '', 'Kim', 1], ['answered', 'FX-12', 'waiting', 'waiting', 'Kim', 'approved', 'Sam', 1], ['answered', 'FX-12', 'approved', 'approved', 'Sam', 'approved', '', 1]]);
  assert.deepEqual([events[0].name, events[0].asset, events[0].kind, events[0].from], ['NS_Trail', '/Game/FX/NS_Trail', 'effect', 'Ada']); assert.doesNotMatch(JSON.stringify(events), /Not a word/);
  for (const e of [a, b, c]) { assert.deepEqual(e.pageErrors, []); await e.end(); }
  chat.close();
});

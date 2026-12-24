// Issue trackers, both ways: the files each one imports, gh with a stand-in for it, and closed issues as the next round's answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, chmodSync, existsSync, readdirSync, cpSync } from 'node:fs';
import { join, delimiter, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { connections, exportNotes } from '../tools/connect.mjs';
import { check } from '../tools/format.mjs';
import { mergeFeedback, lastRoundOf } from '../tools/rounds.mjs';
import { trackerNotes, readRef, sameNote, marker, mdBody, csvRows, stateWord, accounts } from '../connect/trackers.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), cli = join(root, 'bin/betterartifacts.mjs');
const team = readdirSync(join(root, 'examples/team-review/feedback')).sort().map((f) => JSON.parse(readFileSync(join(root, 'examples/team-review/feedback', f), 'utf8')));
const to = Object.fromEntries((await connections('to')).filter((c) => c.group === 'Trackers').map((c) => [c.id, c]));
const from = Object.fromEntries((await connections('from')).filter((c) => c.group === 'Trackers').map((c) => [c.id, c]));
const mark = (n, label, more = {}) => ({ n, id: `mlq${n}x8k2ab${n}`, kind: 'pin', on: ['boss-name'], region: 'top-center', at: [0.5, 0.1], meaning: 'change', label, ...more });
// everything that breaks a careless CSV: commas, quotes, new lines, a formula, Japanese, emoji, a mention, a command
const HARD = ['He said "bigger", twice, 100%', 'first line\nsecond, line\r\n/close\n@octocat see #12 <b>now</b>', '=SUM(A1) ボスの名前が小さすぎる、もっと大きく 🐉', "-10px; and 'that'\tis it"];
const hard = {
  format: 'betterartifacts.feedback/1.3', review: 'boss-bar', round: 2, title: 'Boss "bar", 大ボス', status: 'sent', reviewer: 'Zoë', pick: 'b', overall: 'Nice',
  options: {
    b: { label: 'Chunky, gold', note: 'Too wide.\nAnd "loud"', where: { 'boss-name': 'Assets/UI/Boss_Bar.prefab#Canvas/Name' }, marks: [
      mark(1, HARD[0], { priority: 'high', tags: ['bug', 'UI, text'], assigned: { to: 'Mia', by: 'Zoë' } }), mark(2, HARD[1], { priority: 'low' }), mark(3, HARD[2]), mark(4, HARD[3]), mark(5, 'love it', { meaning: 'like' }),
    ] },
  },
  lastRound: { 'b#1': { ok: false, text: 'still small' } },
};
const issue = (o = {}) => exportNotes(to[o.app], o.docs || [hard], o);

test('an issue says which note it is about, in a form that comes back from every tracker', () => {
  const notes = trackerNotes([hard]);
  assert.deepEqual(notes.map((x) => x.ref), ['b#1', 'b#2', 'b#3', 'b#4', 'b#note', 'b#note2', 'again/b#1']);
  for (const id of Object.keys(to)) {
    const r = issue({ app: id }), chunks = { csv: () => csvRows(r.text).slice(1).map((c) => c.join('\n')), txt: () => r.text.trim().split('\n'), json: () => JSON.parse(r.text).map((x) => x.body), md: () => r.text.split('\n- [ ] ').slice(1) }[to[id].ext]();
    assert.deepEqual(chunks.map((c) => readRef(c)).map((x) => x && [x.review, x.round, x.ref]), notes.map((x) => ['boss-bar', 2, x.ref]), id);
  }
  // text that a tracker turned to HTML, escaped, or put on one line
  for (const s of ['<p>x</p><p>Review reference: boss-bar r2 b#1</p>', 'Review reference: `boss\\-bar r2 b\\#1`', 'a Review reference: boss-bar r2 b#1 and more', 'Title [boss-bar r2 b#1]', 'From the review "x" (boss-bar, round 2), option b.\nReference: b#1 (answer it as b#1 in the reply file).']) {
    const r = readRef(s); assert.deepEqual([r?.review, r?.round, r?.ref], ['boss-bar', 2, 'b#1'], s);
  }
  assert.equal(readRef('Reference: b#1'), null); assert.equal(readRef(''), null);
  const odd = { review: 'ボス --> x', round: 1, ref: 'my option#3', by: 'A -- B', mark: 'm1' };
  assert.deepEqual(readRef(marker(odd)), odd, 'nothing in a name can end the hidden marker early');
});

test('each CSV has the columns its tracker reads, and Python reads the same words back', (t) => {
  const HEAD = {
    linear: ['Title', 'Description', 'Priority', 'Assignee', 'Labels'], jira: ['Summary', 'Issue Type', 'Priority', 'Description'], gitlab: ['title', 'description'],
    'azure-devops': ['Work Item Type', 'Title', 'Description', 'Priority', 'Tags'], codecks: ['Title', 'Content', 'Owner', 'Priority', 'Tags'],
    asana: ['Name', 'Description', 'Assignee', 'Priority', 'Labels'], clickup: ['Task Name', 'Description', 'Priority', 'Tags', 'Task assignee'], notion: ['Name', 'Status', 'Priority', 'Labels'],
  };
  const dir = mkdtempSync(join(tmpdir(), 'trackers-')), py = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
  const read = {};
  for (const [id, head] of Object.entries(HEAD)) {
    const text = issue({ app: id }).text, rows = csvRows(text);
    assert.deepEqual(rows[0].slice(0, head.length), head, id);
    assert.ok(rows.length === 8 && rows.every((r) => r.length === rows[0].length), `${id}: a row for each note, as wide as the heading`);
    writeFileSync(join(dir, `${id}.csv`), text);
    read[id] = rows;
  }
  const cell = (id, row, name) => read[id][row][read[id][0].indexOf(name)];
  assert.deepEqual(['linear', 'jira', 'azure-devops', 'codecks', 'asana', 'clickup'].map((id) => cell(id, 1, 'Priority')), ['High', 'High', '1', 'High', 'High', '2']);
  assert.equal(cell('linear', 1, 'Labels'), 'review, change, bug, ui--text'); assert.equal(cell('clickup', 1, 'Tags'), 'review,change,bug,ui--text'); assert.equal(cell('azure-devops', 1, 'Tags'), 'review; change; bug; ui--text');
  assert.equal(cell('linear', 1, 'Assignee'), 'Mia'); assert.equal(cell('asana', 1, 'Assignee'), '', 'Asana takes addresses only');
  for (const id of ['linear', 'codecks', 'asana', 'clickup', 'notion', 'jira']) {
    const col = id === 'codecks' ? 'Content' : 'Description';
    for (const w of ['"bigger", twice', 'Zoë', 'Assets/UI/Boss_Bar.prefab#Canvas/Name', 'For Mia']) assert.ok(cell(id, 1, col).includes(w), `${id}: ${w}`);
    assert.ok(cell(id, 3, col).includes('ボスの名前が小さすぎる、もっと大きく 🐉'), id);
  }
  assert.match(cell('gitlab', 1, 'description'), /\n\n\/label ~review ~change ~bug ~"ui,-text" ~priority-high$/);
  assert.match(cell('gitlab', 2, 'description'), /\n\n\\\/close/, 'a note can\'t run a GitLab command');
  assert.match(cell('azure-devops', 2, 'Description'), /<p>@octocat see #12 &lt;b&gt;now&lt;\/b&gt;" \(Zoë\)<\/p>/);
  const bug = csvRows(issue({ app: 'azure-devops', options: { bug: 'Bug' } }).text);
  assert.deepEqual([bug[0][3], bug[1][0], bug[1][2], /bigger/.test(bug[1][3]), bug[2][0], bug[2][3]], ['Repro Steps', 'Bug', '', true, 'Task', '']);
  const people = { people: 'mia = mia@example.com, Bo=bo' };
  assert.equal(csvRows(issue({ app: 'asana', options: people }).text)[1][2], 'mia@example.com');
  assert.deepEqual(csvRows(issue({ app: 'jira', options: people }).text).slice(0, 2).map((r) => r[4]), ['Assignee', 'mia@example.com']);
  assert.match(csvRows(issue({ app: 'gitlab', options: { people: 'Mia=@mia.dev' } }).text)[1][1], /\n\/assign @mia\.dev$/);
  assert.equal(accounts('')('Mia'), '');
  if (!py) return t.skip('no Python');
  const r = spawnSync(py, ['-c', 'import csv,json,sys,os\nprint(json.dumps({f[:-4]: list(csv.reader(open(os.path.join(sys.argv[1],f),encoding="utf-8",newline=""))) for f in os.listdir(sys.argv[1])}))', dir], { encoding: 'utf8', maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), read);
});

test('Trello: one line per note with all of it, since a card is only its title', () => {
  const lines = issue({ app: 'trello' }).text.split('\n');
  assert.equal(lines.length, 8); assert.equal(lines[7], '');
  assert.match(lines[0], /^He said "bigger", twice, 100% · option Chunky, gold · Change pin on boss-name .* · In the game: Assets\/UI\/Boss_Bar\.prefab#Canvas\/Name · For Mia .* · from Zoë · priority high · labels: .* \[boss-bar r2 b#1\]$/);
  assert.match(lines[1], /^First line second, line \/close @octocat/);
  assert.equal(lines[1].split('octocat').length, 2, 'the words are there once');
});

test('on GitHub a note notifies nobody, links no issue and runs no HTML', () => {
  const b = mdBody(trackerNotes([hard])[1]);
  assert.match(b, /@&#8203;octocat see #&#8203;12 &lt;b>now&lt;\/b>/); assert.match(b, /In the game: `Assets\/UI\/Boss_Bar\.prefab#Canvas\/Name`/);
  assert.match(b, /Review reference: `boss-bar r2 b#2`\n<!-- betterartifacts:boss-bar:2:b#2 by:Zoë id:mlq2x8k2ab2 -->$/);
  assert.match(mdBody({ ...trackerNotes([hard])[0], lines: ['see https://x.dev/a#1@b'] }), /https:\/\/x\.dev\/a#1@b/, 'links stay links');
});

test('several people\'s files are one list, numbered as the merged file is, whatever order they come in', () => {
  const merged = mergeFeedback(team), a = trackerNotes(team), b = trackerNotes([...team].reverse());
  assert.deepEqual(a.map((x) => [x.ref, x.by, x.title]), b.map((x) => [x.ref, x.by, x.title]));
  assert.deepEqual(a.map((x) => x.ref), trackerNotes([merged]).map((x) => x.ref));
  for (const x of a.filter((n) => /#\d+$/.test(n.ref))) assert.equal(merged.options[x.option].marks.find((m) => `${x.option}#${m.n}` === x.ref).by, x.by);
  assert.ok(a.some((x) => x.lines.some((l) => /^Replies: Ana/.test(l))), 'replies come along');
  assert.deepEqual(trackerNotes([merged, team[0]]).length, a.length, 'a merged file beside one it has is not counted twice');
  assert.throws(() => trackerNotes([{ ...merged, reviewers: ['Ana'] }, team[1]]), /doesn't have Lee's notes/);
  assert.equal(trackerNotes([hard, team[0]]).filter((x) => x.review === 'boss-bar').length, 7, 'two reviews stay apart');
  // a later line of someone's note is still theirs
  const two = trackerNotes([{ ...hard, reviewer: 'Sam' }, { ...hard, reviewer: 'Ana', lastRound: undefined }]).filter((x) => /#note/.test(x.ref));
  assert.deepEqual(two.map((x) => [x.ref, x.by]), [['b#note', 'Ana'], ['b#note2', 'Ana'], ['b#note3', 'Sam'], ['b#note4', 'Sam']]);
  const timed = { review: 't', round: 1, options: { a: { label: 'A', retime: { edits: [{ do: 'hold', at: 1, seconds: 0.1 }] } } } };
  assert.deepEqual(trackerNotes([{ ...timed, reviewer: 'A' }, { ...timed, reviewer: 'B' }]).map((x) => x.ref), ['a#timing', 'a#timing2']);
  assert.deepEqual(trackerNotes([{ ...timed, options: {} }]), []);
  assert.equal(trackerNotes([{ ...hard, reviewer: undefined }, { ...hard, reviewer: undefined, options: { b: { marks: [mark(1, 'x')] } } }]).length > 7, true, 'files with no name');
});

test('the same note is known again after a merge gave it another number', () => {
  const own = trackerNotes([{ ...hard, reviewer: 'Zoë' }])[0], late = trackerNotes([{ ...hard, reviewer: 'Zoë' }, { ...hard, reviewer: 'Ana', options: { b: { label: 'x', marks: [mark(1, 'other', { id: 'mzz9zz9zz9zz' })] } } }]);
  assert.equal(late[0].by, 'Ana'); assert.equal(late[1].ref, 'b#2');
  const f = readRef(mdBody(own));
  assert.equal(sameNote(f, late[1]), true); assert.equal(sameNote(f, late[0]), false, 'the same number, another note');
  assert.equal(sameNote({ ...f, mark: '' }, { ...own, by: '' }), true); assert.equal(sameNote({ ...f, round: 1 }, own), false);
});

const file = (name, text) => ({ name, text, bytes: new TextEncoder().encode(text) });
const reply = (r, i = 0) => JSON.parse(r.files[i].text);
const ghIssue = (n, x, more = {}) => ({ number: n, title: x.title, body: mdBody(x), state: 'OPEN', stateReason: '', comments: [], url: `https://github.com/a/b/issues/${n}`, ...more });
const said = (body, login = 'mia') => ({ author: { login }, body });

test('GitHub issues come back as the reply file for the next round', () => {
  const n = trackerNotes([hard]), list = [
    ghIssue(1, n[0], { state: 'CLOSED', stateReason: 'COMPLETED', comments: [said('Looking'), said('> bigger?\n\nThe name is 24 px now.'), said('Closing as stale', 'github-actions')] }),
    ghIssue(2, n[1], { state: 'CLOSED', stateReason: 'NOT_PLANNED', comments: [said('Won\'t do: it hides the map')] }),
    ghIssue(3, n[2], { comments: [said('Which size do you want？')] }), ghIssue(4, n[3], { comments: [said('On it.')] }),
    ghIssue(5, n[4], { state: 'CLOSED', stateReason: 'COMPLETED', closedByPullRequestsReferences: [{ number: 40 }] }), ghIssue(6, n[5], { state: 'CLOSED', stateReason: 'COMPLETED' }),
    ghIssue(7, n[6], { state: 'CLOSED', stateReason: 'COMPLETED' }), { number: 8, title: 'Crash', body: 'on start', state: 'CLOSED' },
  ];
  const r = from['github-issues'].read({ files: [file('issues.json', JSON.stringify(list))], options: {} }), d = reply(r);
  assert.equal(r.files[0].name, 'reply.r2.json');
  assert.deepEqual(check(d).errors, []);
  assert.deepEqual([d.review, d.round, d.replies], ['boss-bar', 2, { 'b#1': 'done: The name is 24 px now.', 'b#2': 'won\'t do: it hides the map', 'b#3': { status: 'question', text: 'Which size do you want？' }, 'b#note': 'done: closed by #40; closed in #6' }]);
  assert.match(r.say.join('\n'), /4 done, 1 won't do, 1 asking something, 1 still open \(#4\)[\s\S]*b#1 \(closed in #7\)[\s\S]*1 other issue has no review reference/);
  assert.deepEqual(lastRoundOf(hard, d, 2).items.map((x) => [x.key, x.status]), [['b#1', 'done'], ['b#2', 'wontdo'], ['b#3', 'question'], ['b#4', 'open'], ['b#5', 'open'], ['b#note', 'done'], ['overall', 'open']]);
  // the skeleton `next` wrote is filled in, and an answer already there stays
  const own = { format: 'betterartifacts.reply/1.0', review: 'boss-bar', round: 2, message: 'Hi', replies: { 'b#1': 'done: mine', 'b#2': '', 'b#4': '', overall: '' }, notes: {}, decision: '' };
  const f = from['github-issues'].read({ files: [file('issues.json', JSON.stringify(list)), file('reply.r2.json', JSON.stringify(own))], options: {} }), e = reply(f);
  assert.deepEqual([e.message, e.replies['b#1'], e.replies['b#2'], e.replies['b#4']], ['Hi', 'done: mine', 'won\'t do: it hides the map', '']); assert.match(f.say.join(' '), /Kept your own answer on b#1/);
  assert.equal(f.files[0].fresh, undefined); assert.equal(r.files[0].fresh, true);
  // Windows PowerShell's > writes UTF-16; GitHub's own API has other names for the same things
  const wide = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify(list), 'utf16le')]);
  assert.deepEqual(reply(from['github-issues'].read({ files: [{ name: 'i.json', bytes: new Uint8Array(wide), text: wide.toString('utf8') }], options: {} })).replies, d.replies);
  const rest = from['github-issues'].read({ files: [file('i.json', JSON.stringify([{ number: 9, title: 'x', body: mdBody(n[0]), state: 'closed', state_reason: 'not_planned', comments: 3 }]))], options: {} });
  assert.equal(reply(rest).replies['b#1'], 'won\'t do: closed as not planned (#9)');
  const bad = (x, re) => assert.throws(() => from['github-issues'].read({ files: [file('i.json', x)], options: {} }), re);
  bad('[]', /--state all/); bad('nope', /not JSON/); bad(JSON.stringify([{ number: 1, title: 'x', state: 'OPEN' }]), /--json number,title,body/); bad(JSON.stringify([list[7]]), /none of these 1 issues/); bad(JSON.stringify([list[3]]), /1 still open \(#4\)[\s\S]*Nothing to answer yet/);
  assert.throws(() => from['github-issues'].read({ files: [file('reply.r2.json', JSON.stringify(own))], options: {} }), /add the file/);
  // two rounds, two files; two reviews, two folders
  const other = trackerNotes([{ ...hard, round: 3 }])[0], third = trackerNotes([{ ...hard, review: 'hud', round: 3 }])[0], done = { state: 'CLOSED', stateReason: 'COMPLETED' };
  assert.deepEqual(from['github-issues'].read({ files: [file('i.json', JSON.stringify([ghIssue(1, n[0], done), ghIssue(2, other, done)]))], options: {} }).files.map((x) => x.name), ['reply.r2.json', 'reply.r3.json']);
  assert.deepEqual(from['github-issues'].read({ files: [file('i.json', JSON.stringify([ghIssue(1, n[0], done), ghIssue(2, third, done)]))], options: {} }).files.map((x) => x.name), ['boss-bar/reply.r2.json', 'hud/reply.r3.json']);
  assert.deepEqual(from['github-issues'].read({ files: [file('i.json', JSON.stringify([ghIssue(1, n[0], done), ghIssue(2, third, done)]))], options: { review: 'hud' } }).files.map((x) => x.name), ['reply.r3.json']);
});

test('CSV exports come back: Jira, Linear, GitLab, Asana, Notion, a sheet', () => {
  const n = trackerNotes([hard]), body = (i) => [...n[i].lines, `Review reference: boss-bar r2 ${n[i].ref}`].join('\n');
  const csv = (rows, sep = ',') => rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(sep)).join('\r\n');
  const run = (id, text, options = {}) => { const r = from[id].read({ files: [file(`${id}.csv`, text)], options }), d = reply(r); assert.deepEqual(check(d).errors, [], id); return { ...d.replies, say: r.say.join(' ') }; };
  const jira = run('jira', csv([['Summary', 'Issue key', 'Status', 'Resolution', 'Description', 'Comment', 'Comment', 'Status Category'],
    ['a', 'UI-1', 'Done', 'Done', body(0), '05/Mar/26 3:12 PM;712020:ab-c;Trying', '06/Mar/26 9:00 AM;712020:ab-c;24 px, "bold"; and moved', 'Done'],
    ['b', 'UI-2', 'Done', 'Won\'t Do', body(1), '', '', 'Done'], ['c', 'UI-3', 'In Progress', '', body(2), '05/Mar/26 3:12 PM;x;Gold or red?', '', 'In Progress'], ['d', 'UI-4', 'To Do', '', body(3), '', '', 'To Do']]));
  assert.deepEqual([jira['b#1'], jira['b#2'], jira['b#3'], jira['b#4']], ['done: 24 px, "bold"; and moved', 'won\'t do: closed as not planned (UI-2)', { status: 'question', text: 'Gold or red?' }, undefined]);
  const linear = run('linear', csv([['ID', 'Title', 'Description', 'Status', 'Completed', 'Canceled'], ['UI-1', 'a', body(0), 'Shipped it', '2026-12-20T10:00:00Z', ''], ['UI-2', 'b', body(1), 'Canceled', '', '2026-12-20T10:00:00Z'], ['UI-3', 'c', body(2), 'Backlog', '', '']]));
  assert.deepEqual([linear['b#1'], linear['b#2'], linear['b#3']], ['done: closed in UI-1', 'won\'t do: closed as not planned (UI-2)', undefined]);
  const gitlab = run('csv', csv([['ID', 'IID', 'Title', 'Description', 'State', 'Closed At (UTC)'], ['9001', '7', 'a', mdBody(n[0], { gap: '\n\n' }), 'Closed', '2026-12-20 10:00:00'], ['9002', '8', 'b', body(1), 'Open', '']]));
  assert.deepEqual([gitlab['b#1'], gitlab['b#2']], ['done: closed in #7', undefined]);
  assert.equal(run('csv', csv([['Task ID', 'Created At', 'Completed At', 'Name', 'Notes'], ['12', '2026-12-01', '2026-12-20', 'a', body(0)], ['13', '2026-12-01', '', 'b', body(1)]]))['b#1'], 'done: closed in #12', 'Asana');
  const azure = csvRows(issue({ app: 'azure-devops' }).text);
  assert.equal(run('csv', csv([['ID', 'Work Item Type', 'Title', 'State'], ['41', 'Task', azure[1][1], 'Closed']]))['b#1'], 'done: closed in #41', 'the title is enough');
  const sheet = csv([['Name', 'Zustand', 'Ref'], ['a', 'Erledigt', '[boss-bar r2 b#1]'], ['b', 'Verworfen', '[boss-bar r2 b#2]']], ';');
  assert.throws(() => run('csv', sheet, { status: '' }), /no Status or State column[\s\S]*--status/); assert.throws(() => run('csv', sheet, { status: 'Stand' }), /no column "Stand"; there is Name, Zustand, Ref/);
  assert.throws(() => run('csv', sheet, { status: 'Zustand' }), /"Erledigt", "Verworfen"[\s\S]*--done "Erledigt"/);
  const de = run('csv', `\ufeff${sheet}`, { status: 'Zustand', done: 'fertig, erledigt', wontdo: 'Verworfen' });
  assert.deepEqual([de['b#1'], de['b#2']], ['done: closed', 'won\'t do: closed as not planned']);
  assert.throws(() => run('csv', 'a,b\n'), /no rows/); assert.throws(() => from.csv.read({ files: [{ name: 'x.csv', bytes: new Uint8Array([0x50, 0x4b, 3, 4]), text: 'PK' }], options: {} }), /Excel file/);
  assert.deepEqual(['Won’t do', 'Cancelled', 'DONE', 'To do', 'Waiting'].map((s) => stateWord(s)), ['wontdo', 'wontdo', 'done', 'open', '']);
  // an option's note stays open until every line of it is closed
  const half = run('csv', csv([['Key', 'Description', 'Status'], ['A-1', body(0), 'Done'], ['A-5', body(4), 'Done'], ['A-6', body(5), 'Open']]));
  assert.equal(half['b#note'], undefined); assert.match(half.say, /1 still open \(A-6\)/);
  // the same note filed twice: closing the duplicate doesn't answer it
  assert.equal(run('csv', csv([['Key', 'Description', 'Status'], ['A-1', body(0), 'Duplicate'], ['A-2', body(0), 'Open'], ['A-3', body(1), 'Done']]))['b#1'], undefined);
});

test('a Trello board comes back: complete cards, a Done list, the last comment', () => {
  const lines = issue({ app: 'trello' }).text.trim().split('\n'), card = (i, more) => ({ id: `c${i}`, idShort: i + 1, name: lines[i], desc: '', closed: false, idList: 'l1', dueComplete: false, ...more });
  const board = { name: 'x', lists: [{ id: 'l1', name: 'Doing' }, { id: 'l2', name: 'Done' }, { id: 'l3', name: 'Won\'t do' }], cards: [card(0, { dueComplete: true }), card(1, { idList: 'l2' }), card(2, { idList: 'l3' }), card(3)],
    actions: [{ type: 'commentCard', date: '2026-12-20T10:00:00Z', data: { card: { id: 'c0' }, text: '24 px now' } }, { type: 'commentCard', date: '2026-12-19T10:00:00Z', data: { card: { id: 'c0' }, text: 'on it' } }, { type: 'updateCard', date: '2026-12-21T10:00:00Z', data: {} }] };
  assert.deepEqual(reply(from.trello.read({ files: [file('b.json', JSON.stringify(board))], options: {} })).replies, { 'b#1': 'done: 24 px now', 'b#2': 'done: closed in card 2', 'b#3': 'won\'t do: closed as not planned (card 3)' });
  assert.throws(() => from.trello.read({ files: [file('b.json', '{}')], options: {} }), /Export as JSON/);
});

test('from the command line: next, then the answers go into its reply file, and the page builds', () => {
  const dir = mkdtempSync(join(tmpdir(), 'trackers-')), src = join(root, 'examples/team-review'), run = (...a) => spawnSync(process.execPath, [cli, ...a], { encoding: 'utf8', cwd: dir });
  cpSync(join(src, 'stills'), join(dir, 'stills'), { recursive: true });
  cpSync(join(src, 'review.json'), join(dir, 'review.json')); cpSync(join(src, 'feedback'), join(dir, 'feedback'), { recursive: true });
  const spec = JSON.parse(readFileSync(join(dir, 'review.json'), 'utf8')); delete spec.others; writeFileSync(join(dir, 'review.json'), JSON.stringify(spec));
  const n = trackerNotes(team);
  writeFileSync(join(dir, 'issues.json'), JSON.stringify(n.map((x, i) => ghIssue(i + 1, x, { state: 'CLOSED', stateReason: 'COMPLETED' }))));
  assert.equal(run('merge', 'feedback', '--out', 'm.json').status, 0);
  assert.equal(run('next', 'review.json', 'm.json').status, 0);
  const no = run('import', 'github-issues', 'issues.json');
  assert.equal(no.status, 1); assert.match(no.stderr, /reply\.r1\.json is already there\. Give it with the other files/);
  const ok = run('import', 'github-issues', 'issues.json', 'reply.r1.json');
  assert.equal(ok.status, 0, ok.stderr); assert.match(ok.stdout, /wrote reply\.r1\.json[\s\S]*6 done/);
  const d = JSON.parse(readFileSync(join(dir, 'reply.r1.json'), 'utf8'));
  assert.equal(d.replies['b#1'], 'done: closed in #2'); assert.equal(d.replies['c#note'], 'done: closed in #5; closed in #6'); assert.ok('b#3' in d.replies, 'what nobody filed still waits for an answer');
  const built = run('build', 'review.json', 'out'); assert.equal(built.status, 0, built.stderr + built.stdout);
  assert.match(readFileSync(join(dir, 'out/index.html'), 'utf8'), /"key": "b#1"[\s\S]{0,400}"status": "done"/);
  assert.match(ok.stdout, /write the \d+ that are still empty[\s\S]*betterartifacts build/, 'and what comes next, not what came before');

  // the reply file is filled in where it is, also when that is not here
  mkdirSync(join(dir, 'reviews'));
  writeFileSync(join(dir, 'reviews/reply.r1.json'), JSON.stringify({ format: 'betterartifacts.reply/1.0', review: d.review, round: 1, message: 'Hi', replies: { 'b#1': '' } }));
  assert.match(run('import', 'github-issues', 'issues.json', 'reviews/reply.r1.json').stdout, /wrote reviews.reply\.r1\.json/);
  assert.match(JSON.parse(readFileSync(join(dir, 'reviews/reply.r1.json'), 'utf8')).replies['b#1'], /^done/);

  // round 2: "a#1 isn't settled" says nothing to somebody in a tracker, so the note's own words and the answer come along
  const two = { review: d.review, round: 2, options: {}, lastRound: { 'b#1': { ok: false }, 'b#2': { ok: true } } }, was = JSON.parse(readFileSync(join(dir, 'feedback.r1.json'), 'utf8')).options.b.marks[0].label;
  writeFileSync(join(dir, 'two.feedback.json'), JSON.stringify({ ...two, reviewer: 'Ana' }));
  const again = JSON.parse(run('export', 'two.feedback.json', '--to', 'github', '--out', '-').stdout);
  assert.equal(again.length, 1); assert.equal(again[0].title, `Not settled yet: ${was}`); assert.match(again[0].body, /The answer was: done: closed in #&#8203;2/);
  mkdirSync(join(dir, 'both'));
  for (const who of ['Ana', 'Mia']) writeFileSync(join(dir, `both/${who}.feedback.json`), JSON.stringify({ ...two, reviewer: who }));
  assert.match(run('export', 'both', '--to', 'jira', '--out', '-').stdout, new RegExp(`Not settled yet: ${was}[\\s\\S]*Ana, Mia says`));
});
test('who is who: says when it did nothing', async () => {
  const { peopleSay } = await import('../connect/trackers.mjs');
  assert.deepEqual(peopleSay([{ assignee: '' }], ''), []);
  assert.match(peopleSay([{ assignee: '' }], 'Mia=m')[0], /Nobody is assigned/);
  assert.match(peopleSay([{ assignee: 'Ana' }, { assignee: 'Mia' }], 'mia=m')[0], /No account given for Ana, who has/);
});

// A stand-in for gh: answers the calls the tool makes from a small file, writes down every one, creates nothing anywhere.
const FAKE = `#!${process.execPath}
const fs = require('fs'), path = require('path'), dir = __dirname, S = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'))), a = process.argv.slice(2);
const input = a.includes('--input') ? fs.readFileSync(0, 'utf8') : '';
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ args: a, input }) + '\\n');
const out = (l) => l.forEach((x) => console.log(JSON.stringify(x))), no = (m) => { console.error('gh: ' + m); process.exit(1); };
if (a[0] !== 'api') no('unknown command');
const url = a.find((x) => x.startsWith('repos/')).replace(/\\?.*/, ''), post = a.includes('POST');
if (S.fail && post && S.issues.length >= S.fail) no('was submitted too quickly (HTTP 403)');
if (!url.startsWith('repos/studio/game')) no('Not Found (HTTP 404)');
if (/\\/assignees\\//.test(url)) { if (!S.people.includes(url.split('/').pop())) no('Not Found (HTTP 404)'); }
else if (post && url.endsWith('/issues')) { const x = JSON.parse(input), n = S.issues.length + 1; S.issues.push({ number: n, body: x.body, url: 'https://github.com/studio/game/issues/' + n, state: 'open' }); fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(S)); console.log(S.issues[n - 1].url); }
else if (post && url.endsWith('/labels')) S.labels.push(JSON.parse(input).name), fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(S));
else if (url.endsWith('/labels')) out(S.labels);
else if (url.endsWith('/issues')) out(S.issues);
else out([S.about]);
`;
test('file-issues: shows, asks, files each note once, and survives missing labels and people', { skip: process.platform === 'win32' && 'the stand-in for gh is a script' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'gh-')), bin = join(dir, 'bin'), feedback = join(dir, 'f.json');
  mkdirSync(bin); writeFileSync(join(bin, 'gh'), FAKE); chmodSync(join(bin, 'gh'), 0o755); writeFileSync(feedback, JSON.stringify(hard));
  const set = (s) => { writeFileSync(join(bin, 'state.json'), JSON.stringify({ about: { private: false, has_issues: true, archived: false }, labels: ['Bug', 'review'], people: ['mia-dev'], issues: [], ...s })); writeFileSync(join(bin, 'calls.jsonl'), ''); };
  const state = () => JSON.parse(readFileSync(join(bin, 'state.json'), 'utf8')), writes = () => readFileSync(join(bin, 'calls.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((c) => c.args.includes('POST'));
  const run = (input, ...a) => spawnSync(process.execPath, [cli, 'file-issues', ...a], { encoding: 'utf8', input, env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` } });
  const args = [feedback, '--repo', 'studio/game', '--people', 'Mia=mia-dev'];
  set({});
  const dry = run('y\n', ...args, '--dry');
  assert.equal(dry.status, 0, dry.stderr); assert.match(dry.stdout, /1\. He said "bigger"[\s\S]*labels: review, Bug {2}for mia-dev[\s\S]*7 issues would be created[\s\S]*Nothing was created/); assert.equal(writes().length, 0);
  for (const answer of ['', 'n\n', '\n', 'what\n']) { const r = run(answer, ...args); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /studio\/game is public[\s\S]*Create 7 issues in studio\/game\? \[y\/N\][\s\S]*Nothing was created/); }
  assert.equal(writes().length, 0, 'nothing is written without a yes');
  const yes = run('y\n', ...args);
  assert.equal(yes.status, 0, yes.stderr); assert.match(yes.stdout, /b#1: https:\/\/github\.com\/studio\/game\/issues\/1[\s\S]*Created 7 issues[\s\S]*reply\.r2\.json/);
  const w = writes(), one = JSON.parse(w[0].input);
  assert.equal(w.length, 7); assert.deepEqual(w[0].args, ['api', '--method', 'POST', 'repos/studio/game/issues', '--input', '-', '--jq', '.html_url']);
  assert.deepEqual([one.labels, one.assignees], [['review', 'Bug'], ['mia-dev']]); assert.match(one.body, /\nLabels: change, ui,-text, priority-high\n/);
  // again: nothing new; one more note: only that one
  const again = run('y\n', ...args); assert.match(again.stdout, /already filed: b#1 is #1 \(open\)[\s\S]*nothing to do/); assert.equal(writes().length, 7);
  writeFileSync(feedback, JSON.stringify({ ...hard, options: { b: { ...hard.options.b, marks: [...hard.options.b.marks, mark(6, 'One more')] } } }));
  assert.match(run('', ...args, '--yes').stdout, /Created 1 issue\./); assert.equal(writes().length, 8);
  // labels on request, a person who can't be assigned, and a stop half way
  set({ people: [] });
  const made = run('', ...args, '--yes', '--labels'); assert.equal(made.status, 0, made.stderr); assert.match(made.stdout, /mia-dev can't be assigned/); assert.ok(state().labels.includes('priority-high')); assert.equal(JSON.parse(writes().find((c) => /issues$/.test(c.args[3])).input).assignees, undefined);
  set({ fail: 3 });
  const stop = run('', ...args, '--yes'); assert.equal(stop.status, 1); assert.match(stop.stderr, /too quickly[\s\S]*3 of 8 issues created\. Run it again/);
  writeFileSync(join(bin, 'state.json'), JSON.stringify({ ...state(), fail: 0 })); assert.match(run('', ...args, '--yes').stdout, /Created 5 issues/); assert.equal(state().issues.length, 8);
  // what goes wrong, in words
  assert.match(run('', feedback, '--repo', 'studio/other').stderr, /no such place[\s\S]*Check --repo/); assert.match(run('', feedback).stderr, /^error: say which repository.*\nusage/); assert.match(run('', feedback, '--repo', 'nope').stderr, /owner\/name/);
  set({ about: { private: true, has_issues: false } }); assert.match(run('', ...args).stderr, /issues turned off/);
  const bare = { ...process.env, PATH: dirname(process.execPath) };
  if (!existsSync(join(dirname(process.execPath), 'gh'))) assert.match(spawnSync(process.execPath, [cli, 'file-issues', ...args], { encoding: 'utf8', env: bare }).stderr, /cli\.github\.com/);
});

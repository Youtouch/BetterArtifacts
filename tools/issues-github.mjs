#!/usr/bin/env node
// Files a review's notes as GitHub issues, with the person's own signed-in gh (https://cli.github.com):
//   node tools/issues-github.mjs <feedback.json | folder ...> --repo owner/name [--dry] [--yes] [--all] [--labels] [--people "Mia=mia-dev"]
// It shows the list and asks before anything is created. Each issue carries a hidden marker with the note it is about
// (<!-- betterartifacts:review:round:ref … -->); every issue in the repository, open or closed, is looked at first, so a
// note is never filed twice. The way back: betterartifacts import github-issues issues.json (connect/from/).
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { ME, guide, ran } from './say.mjs';
import { withLast } from './last-round.mjs';
import { trackerNotes, accounts, peopleSay, mdBody, readRef, sameNote } from '../connect/trackers.mjs';

const MAX = 60000; // GitHub takes 65,536 characters in a body
/** gh with these arguments: its output, or an error that says what gh said. */
export function gh(args, input) {
  const r = spawnSync('gh', args, { encoding: 'utf8', input: input ?? '', maxBuffer: 1 << 30, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } });
  if (r.error?.code === 'ENOENT') throw Object.assign(new Error('GitHub\'s command line tool isn\'t here. Install gh from https://cli.github.com, sign in with "gh auth login", and run this again'), { missing: true });
  if (r.error) throw r.error;
  if (r.status !== 0) {
    const said = (r.stderr || r.stdout || '').trim().split('\n')[0].replace(/^gh: /, '') || `it stopped with code ${r.status}`;
    throw new Error(/auth login|HTTP 401/.test(r.stderr) ? `gh isn't signed in to GitHub (${said}). Run "gh auth login" first` : /HTTP 404/.test(said) ? `GitHub has no such place, or your account can't see it (${said}). Check --repo` : `GitHub said: ${said}`);
  }
  return r.stdout;
}
// REST throughout: it takes the issue as one piece of JSON, and works where gh's own commands (GraphQL) are blocked.
// --jq gives one JSON value to a line, whatever the number of pages.
const api = (at, path, jq, ...more) => gh(['api', ...at.host, ...more, `repos/${at.path}${path}`, '--jq', jq]).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
const place = (repo) => { const p = repo.split('/'); return { host: p.length === 3 ? ['--hostname', p[0]] : [], path: p.slice(-2).join('/') }; };
/** What a repository has already: is it public, its labels by lower-case name, and the review notes its issues are about. */
export function look(repo) {
  const at = place(repo), [about] = api(at, '', '{private, has_issues, archived} | tojson');
  if (about.archived) throw new Error(`${repo} is archived: nothing can be added to it`);
  if (about.has_issues === false) throw new Error(`${repo} has issues turned off (the repository's Settings > General > Features)`);
  const labels = new Map(api(at, '/labels?per_page=100', '.[].name | tojson', '--paginate').map((l) => [l.toLowerCase(), l]));
  // all of them, not a search: GitHub's search index lags behind, and a note must not be filed twice
  const filed = api(at, '/issues?state=all&per_page=100', '.[] | select(.pull_request | not) | select((.body // "") | test("betterartifacts:|eference:")) | {number, body, url: .html_url, state} | tojson', '--paginate')
    .map((x) => ({ ...x, about: readRef(x.body) })).filter((x) => x.about);
  return { about, labels, filed };
}
/** What to create and what is there already: { create: [{ note, title, body, labels, missing }], skip: [{ note, issue }] }. */
export function plan(notes, { labels = new Map(), filed = [], make = false } = {}) {
  const create = [], skip = [];
  for (const x of notes) {
    const issue = filed.find((f) => sameNote(f.about, { ...x, by: x.by || '', mark: x.mark || '' }));
    if (issue) { skip.push({ note: x, issue }); continue; }
    const have = x.labels.map((l) => labels.get(l.toLowerCase()) || (make ? l : '')).filter(Boolean), missing = x.labels.filter((l) => !labels.has(l.toLowerCase()));
    // a label the repository doesn't have is written in the text instead
    const written = make ? [] : missing, long = x.lines.join('\n').length > MAX, y = long ? { ...x, lines: [`${x.lines.join('\n').slice(0, MAX - 2000)}… (cut here: the note is longer than an issue can be)`] } : x;
    create.push({ note: x, title: x.title, body: mdBody(y, { labels: written }), labels: have, missing });
  }
  return { create, skip };
}

export async function fileIssues(argv, { log = console.log, input = process.stdin, output = process.stdout } = {}) {
  const args = [...argv], flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args.splice(i, 2)[1] : undefined; }, on = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 && !!args.splice(i, 1); };
  const repo = flag('repo')?.replace(/^https?:\/\//, '').replace(/^(www\.)?github\.com\//, '').replace(/(\.git)?\/*$/, ''), people = flag('people'), dry = on('dry'), yes = on('yes'), all = on('all'), make = on('labels');
  const odd = args.find((a) => a.startsWith('--')), usage = `usage: ${ME} file-issues <feedback.json... | folder> --repo owner/name [--dry] [--yes] [--all] [--labels] [--people "Mia=mia-dev"]
  --dry     show what would be filed, create nothing
  --yes     don't ask (for scripts)
  --labels  also make the labels the repository doesn't have
  --all     likes and the overall note too
  --people  the GitHub names of the people notes were assigned to on the page
It uses gh, signed in as you (gh auth login). A note that has an issue already is not filed again.
Guide: ${guide('connect/github.md')}`;
  if (/^(--help|-h)$/.test(odd ?? args[0])) return log(usage);
  if (odd) throw new Error(`${odd}: not something this takes\n${usage}`);
  if (!args.length || !repo) throw new Error(`${args.length ? 'say which repository the issues go to: --repo owner/name' : 'give the feedback file, or a folder of them'}\n${usage}`);
  if (!/^([\w.-]+\/)?[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`--repo ${repo}: write it as owner/name`);
  const lost = args.find((f) => !existsSync(f));
  if (lost) throw new Error(`no file or folder ${lost}`);
  const docs = args.flatMap((f) => (statSync(f).isDirectory() ? readdirSync(f).filter((n) => /\.feedback\.json$/i.test(n)).sort().map((n) => join(f, n)) : [f]))
    .map((f) => { try { return withLast(JSON.parse(readFileSync(f, 'utf8')), f); } catch (e) { throw new Error(`${f}: ${e.message}`); } });
  if (!docs.length) throw new Error(`no feedback file in ${args.join(', ')}`);
  const notes = trackerNotes(docs, { all });
  if (!notes.length) { log('Nothing to file: no note here asks for a change.'); return { created: [], skip: [] }; }

  let there = null;
  try { there = look(repo); } catch (e) { if (!dry || !e.missing) throw e; log(`${e.message}.\nWithout it this can't tell what is filed already; here is everything.\n`); }
  const { create, skip } = plan(notes, { ...there, make }), who = accounts(people);
  for (const { note, issue } of skip) log(`already filed: ${note.ref} is #${issue.number} (${String(issue.state).toLowerCase()})`);
  if (skip.length) log('');
  // only people who can be assigned there: GitHub refuses the whole issue otherwise
  const can = new Map(), at = place(repo);
  for (const c of create) {
    const login = who(c.note.assignee).replace(/^@/, '');
    if (!login) continue;
    if (there && !can.has(login)) { try { gh(['api', ...at.host, `repos/${at.path}/assignees/${encodeURIComponent(login)}`, '--silent']); can.set(login, true); } catch { can.set(login, false); log(`${login} can't be assigned in ${repo}: their name stays in the text.`); } }
    if (!there || can.get(login)) c.assignee = login;
  }
  create.forEach((c, i) => log(`${String(i + 1).padStart(3)}. ${c.title}\n     ${c.note.ref}${c.note.by ? ` from ${c.note.by}` : ''}${c.labels.length ? `  labels: ${c.labels.join(', ')}` : ''}${c.assignee ? `  for ${c.assignee}` : ''}`));
  for (const m of peopleSay(create.map((c) => c.note), people)) log(`\nnote: ${m}`);
  const missing = [...new Set(create.flatMap((c) => c.missing))];
  if (create.length && there && missing.length) log(`\n${make ? 'Labels to make' : 'Labels the repository doesn\'t have, so they go in the text (--labels makes them)'}: ${missing.join(', ')}`);
  if (!create.length) { log('Every note here is filed already: nothing to do.'); return { created: [], skip }; }
  const n = `${create.length} issue${create.length > 1 ? 's' : ''}`;
  if (dry) { log(`\n${n} would be created in ${repo}. Nothing was created (--dry).`); return { created: [], skip, create }; }
  if (there.about.private === false) log(`\n${repo} is public: anyone can read these notes, and who wrote them.`);
  if (!yes) {
    const rl = createInterface({ input, output, terminal: false }), closed = new Promise((r) => rl.once('close', () => r('')));
    const a = await Promise.race([rl.question(`\nCreate ${n} in ${repo}? [y/N] `), closed]);
    rl.close();
    if (!/^y(es)?$/i.test(a.trim())) { log('\nNothing was created.'); return { created: [], skip, create }; }
  }
  const created = [];
  try {
    if (make) for (const l of missing) gh(['api', ...at.host, '--method', 'POST', `repos/${at.path}/labels`, '--input', '-', '--silent'], JSON.stringify({ name: l, description: 'From a BetterArtifacts review' }));
    for (const c of create) {
      const url = gh(['api', ...at.host, '--method', 'POST', `repos/${at.path}/issues`, '--input', '-', '--jq', '.html_url'], JSON.stringify({ title: c.title, body: c.body, labels: c.labels, ...(c.assignee ? { assignees: [c.assignee] } : {}) })).trim();
      created.push({ ref: c.note.ref, url });
      log(`${c.note.ref}: ${url}`);
      if (create.length > 20) await new Promise((r) => setTimeout(r, 1000)); // GitHub asks for a second between writes
    }
  } catch (e) { throw new Error(`${e.message}\n${created.length} of ${n} created. Run it again once that is fixed: those are skipped`); }
  log(`\nCreated ${n}. When they are closed, their answers go to the next round:\n  gh issue list --repo ${repo} --state all --limit 1000 --json number,title,body,state,stateReason,labels,comments,url,closedByPullRequestsReferences > issues.json\n  ${ME} import github-issues issues.json <reply.r${create[0].note.round}.json>`);
  return { created, skip };
}
if (ran(import.meta.url)) {
  try { await fileIssues(process.argv.slice(2)); } catch (e) { console.error(/^usage/.test(e.message) ? e.message : `error: ${e.message}`); process.exit(1); }
}
